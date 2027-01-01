/**
 * Enterprise Civic-Tech 3-Strike AI Moderation, Auto-Polish & Cooldown Guard.
 *
 * Shared across all Track-ID citizen submission flows:
 *   /raporto, /shendetesia, /donacione, /lajmero, /idea, /sondazhet
 *
 * Behavior:
 *   - Strike 1/3: Polite professional warning + invalid item removed/rejected.
 *   - Strike 2/3: Final warning before temporary cooldown.
 *   - Strike 3/3: 15-minute cooldown persisted locally (auto-clears after expiry).
 */

export const MAX_CIVIC_STRIKES = 3;
export const COOLDOWN_DURATION_MS = 15 * 60 * 1000; // 15 minutes
const STRIKE_RESET_WINDOW_MS = 24 * 60 * 60 * 1000; // 24 hours
const STORAGE_KEY = 'zeri_ai_strikes_v1';

export interface StrikeRecord {
  strikes: number;
  lastStrikeAt: number;
  cooldownUntil: number;
  lastReason?: string;
}

export interface CooldownStatus {
  strikes: number;
  maxStrikes: number;
  inCooldown: boolean;
  remainingMs: number;
  remainingLabel: string;
  lastReason?: string;
}

export interface StrikeOutcome {
  strikes: number;
  maxStrikes: number;
  inCooldown: boolean;
  remainingLabel: string;
  messageSq: string;
}

const OBVIOUS_ABUSE_PATTERNS: readonly RegExp[] = [
  /\b(pldh|p\.l\.d\.h|pidh|kari|karin|qifsha|muti|ropt|bylth|kurv)\b/i,
  /^(asdf|qwer|zxcv|test+|blabla|hahaha|lol+|xxx+|123456+)+$/i,
  /(.)\1{6,}/, // 7+ repeated identical characters (e.g. "aaaaaaa")
];

export function formatRemainingCooldown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins <= 0) return `${secs} sekonda`;
  return secs > 0 ? `${mins} min ${secs} sek` : `${mins} minuta`;
}

const memoryFallback = new Map<string, StrikeRecord>();

function readRecord(scope = 'global'): StrikeRecord {
  const key = `${STORAGE_KEY}:${scope}`;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<StrikeRecord>;
        return {
          strikes: Number(parsed.strikes) || 0,
          lastStrikeAt: Number(parsed.lastStrikeAt) || 0,
          cooldownUntil: Number(parsed.cooldownUntil) || 0,
          lastReason: typeof parsed.lastReason === 'string' ? parsed.lastReason : undefined,
        };
      }
    }
  } catch {
    /* fall through to in-memory store */
  }
  return memoryFallback.get(key) ?? { strikes: 0, lastStrikeAt: 0, cooldownUntil: 0 };
}

function writeRecord(record: StrikeRecord, scope = 'global'): void {
  const key = `${STORAGE_KEY}:${scope}`;
  memoryFallback.set(key, record);
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, JSON.stringify(record));
  } catch {
    /* in-memory fallback already persisted for this session */
  }
}

export function getCooldownStatus(scope = 'global', now = Date.now()): CooldownStatus {
  const rec = readRecord(scope);
  // Reset strikes cleanly after 24h without incidents and after any cooldown has expired.
  if (rec.lastStrikeAt > 0 && now - rec.lastStrikeAt > STRIKE_RESET_WINDOW_MS && now >= rec.cooldownUntil) {
    writeRecord({ strikes: 0, lastStrikeAt: 0, cooldownUntil: 0 }, scope);
    return {
      strikes: 0,
      maxStrikes: MAX_CIVIC_STRIKES,
      inCooldown: false,
      remainingMs: 0,
      remainingLabel: '',
    };
  }
  const remainingMs = Math.max(0, rec.cooldownUntil - now);
  return {
    strikes: rec.strikes,
    maxStrikes: MAX_CIVIC_STRIKES,
    inCooldown: remainingMs > 0,
    remainingMs,
    remainingLabel: remainingMs > 0 ? formatRemainingCooldown(remainingMs) : '',
    lastReason: rec.lastReason,
  };
}

export function recordAbuseStrike(reason: string, scope = 'global', now = Date.now()): StrikeOutcome {
  const current = getCooldownStatus(scope, now);
  const nextStrikes = Math.min(MAX_CIVIC_STRIKES, current.strikes + 1);
  const triggeredCooldown = nextStrikes >= MAX_CIVIC_STRIKES;
  const cooldownUntil = triggeredCooldown ? now + COOLDOWN_DURATION_MS : 0;

  writeRecord(
    {
      strikes: nextStrikes,
      lastStrikeAt: now,
      cooldownUntil,
      lastReason: reason,
    },
    scope,
  );

  const remainingLabel = triggeredCooldown ? formatRemainingCooldown(COOLDOWN_DURATION_MS) : '';
  const cleanReason = reason.trim() || 'Përmbajtje e pavlefshme ose jo-serioze.';

  let messageSq: string;
  if (triggeredCooldown) {
    messageSq = `Bllokim i përkohshëm (${remainingLabel}) · Vërejtja 3/3: ${cleanReason} Platforma mbron raportimet reale të qytetarëve.`;
  } else if (nextStrikes === 2) {
    messageSq = `Vërejtja 2/3 (Paralajmërim final): ${cleanReason} Edhe një tentativë e pavlefshme aktivizon bllokimin 15-minutësh.`;
  } else {
    messageSq = `Vërejtja 1/3: ${cleanReason} Ju lutem dërgoni vetëm dëshmi dhe përshkrime reale qytetare.`;
  }

  return {
    strikes: nextStrikes,
    maxStrikes: MAX_CIVIC_STRIKES,
    inCooldown: triggeredCooldown,
    remainingLabel,
    messageSq,
  };
}

export function clearCivicStrikes(scope = 'global'): void {
  writeRecord({ strikes: 0, lastStrikeAt: 0, cooldownUntil: 0 }, scope);
}

/**
 * Fast, deterministic pre-flight content quality check (catches obvious spam,
 * profanity, keyboard mash, or "pldh" noise even when Gemini API is offline).
 */
export function evaluateSubmissionQuality(input: {
  title?: string;
  body?: string;
}): { ok: boolean; reasonSq?: string } {
  const combined = `${input.title || ''} ${input.body || ''}`.trim();
  if (!combined) return { ok: true };

  for (const rx of OBVIOUS_ABUSE_PATTERNS) {
    if (rx.test(combined)) {
      return {
        ok: false,
        reasonSq: 'Teksti përmban fjalor të papërshtatshëm, spam ose karaktere të rastësishme.',
      };
    }
  }

  // Check for keyboard-mash / non-letter noise ratio
  const letters = (combined.match(/[a-zA-ZëËçÇ]/g) || []).length;
  if (combined.length >= 12 && letters / combined.length < 0.35) {
    return {
      ok: false,
      reasonSq: 'Përshkrimi nuk duket si tekst i qartë qytetar. Shkruani detaje reale të problemit.',
    };
  }

  return { ok: true };
}

/**
 * Gently polishes citizen Albanian text (normalizes whitespace, capitalizes
 * first letter, adds closing period on description) without altering meaning.
 */
export function polishCitizenText(raw: {
  title: string;
  description: string;
}): { title: string; description: string; changed: boolean } {
  const cleanSpace = (s: string) => s.replace(/\s+/g, ' ').trim();
  const capFirst = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

  const nextTitle = capFirst(cleanSpace(raw.title));
  let nextDesc = capFirst(cleanSpace(raw.description));
  if (nextDesc.length >= 15 && !/[.!?…]$/.test(nextDesc)) {
    nextDesc = `${nextDesc}.`;
  }

  const changed = nextTitle !== raw.title || nextDesc !== raw.description;
  return { title: nextTitle, description: nextDesc, changed };
}
