import { createHash } from 'node:crypto';

/**
 * Deterministic, zero-latency Anti-Spam, Anti-Bot, Profanity/Hate, URL Safety,
 * Duplicate-Hash & Burst-Flood Protection layer for all citizen submission routes.
 *
 * Always runs BEFORE any external AI call and continues to enforce hard blocks
 * even if GEMINI_API_KEY is missing or Gemini is degraded.
 */

export interface SpamHeuristicOptions {
  /** Optional donation / external URL to validate strictly against shorteners & dummy domains. */
  donationUrl?: string;
  /** If true, reject even a single blocked URL pattern strictly. */
  strictUrls?: boolean;
  /** If true, short comments (e.g. "hi", "ok", "Pajtohem") skip length-based gibberish heuristics. */
  allowShort?: boolean;
}

export interface SpamHeuristicResult {
  blocked: boolean;
  code: string;
  reasonSq: string;
  flags: string[];
}

export interface DuplicateBurstInput {
  scope: string;
  identityKey: string;
  text: string;
  duplicateWindowMs?: number;
  maxBurst?: number;
  burstWindowMs?: number;
}

export type DuplicateBurstResult =
  | { ok: true }
  | {
      ok: false;
      status: 409 | 429;
      code: 'DUPLICATE_SUBMISSION' | 'BURST_RATE_LIMIT';
      reasonSq: string;
    };

/**
 * Hidden honeypot field check. Real citizens never populate hidden `website` or `_hp` inputs.
 */
export function isHoneypotTripped(body: unknown): boolean {
  if (!body || typeof body !== 'object') return false;
  const b = body as Record<string, unknown>;
  const website = typeof b.website === 'string' ? b.website.trim() : '';
  const hp = typeof b._hp === 'string' ? b._hp.trim() : '';
  return website.length > 0 || hp.length > 0;
}

/**
 * Optional bot-speed check on `formLoadedAt` (Unix epoch ms).
 * If omitted by older clients or automated unit tests, this returns `false` (do NOT reject).
 */
export function isTooFastSubmission(body: unknown, minMs = 1000, nowMs: number = Date.now()): boolean {
  if (!body || typeof body !== 'object') return false;
  const raw = (body as Record<string, unknown>).formLoadedAt;
  if (raw === undefined || raw === null || raw === '') return false;
  const loadedAt = Number(raw);
  if (!Number.isFinite(loadedAt) || loadedAt <= 0) return false;
  const elapsed = nowMs - loadedAt;
  // Reject implausibly fast submits (< minMs). Ignore minor client clock skew only if > 5 min in the future.
  if (elapsed < minMs && elapsed > -5 * 60_000) {
    return true;
  }
  return false;
}

const BLOCKED_DOMAINS = [
  'example.com',
  'example.org',
  'example.net',
  'test.com',
  'bit.ly',
  'tinyurl.com',
  't.co',
  'goo.gl',
  'ow.ly',
  'is.gd',
  'cutt.ly',
  'rb.gy',
  'shorturl.at',
  'rebrand.ly',
  'tiny.cc',
] as const;

const DANGEROUS_SCHEME_RE = /\b(?:javascript|vbscript|data)\s*:/i;
const URL_EXTRACT_RE = /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi;

export function isBlockedDomainHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^www\./, '');
  return BLOCKED_DOMAINS.some((blocked) => host === blocked || host.endsWith(`.${blocked}`));
}

export function checkExternalUrlSafety(rawUrl: string): { blocked: boolean; code: string; reasonSq: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { blocked: false, code: 'NONE', reasonSq: '' };
  if (DANGEROUS_SCHEME_RE.test(trimmed)) {
    return {
      blocked: true,
      code: 'DANGEROUS_URL',
      reasonSq: 'Lidhja e futur përmban protokoll të pasigurt dhe u bllokua.',
    };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return {
        blocked: true,
        code: 'INVALID_URL_PROTOCOL',
        reasonSq: 'Lejohen vetëm lidhje të vlefshme që fillojnë me https://.',
      };
    }
    if (isBlockedDomainHost(parsed.hostname)) {
      return {
        blocked: true,
        code: 'BLOCKED_URL_DOMAIN',
        reasonSq: 'Lidhjet e shkurtuara ose të rreme (p.sh. bit.ly, tinyurl.com, example.com) nuk lejohen.',
      };
    }
  } catch {
    return {
      blocked: true,
      code: 'INVALID_URL',
      reasonSq: 'Lidhja (URL) nuk është e vlefshme.',
    };
  }
  return { blocked: false, code: 'NONE', reasonSq: '' };
}

/**
 * Normalizes text for profanity/slur matching:
 *  - lowercases & strips diacritics (ë -> e, ç -> c)
 *  - decodes basic leetspeak (0->o, 1->i, 3->e, 4->a, 5->s, 7->t, @->a, $->s)
 *  - collapses 3+ repeated characters down to 1 (e.g. "qiiiiifsha" -> "qifsha")
 */
function normalizeForLexicon(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/@/g, 'a')
    .replace(/\$/g, 's')
    .replace(/(.)\1{2,}/g, '$1');
}

// Carefully scoped word-boundary profanity, hate speech & severe abuse terms
// (Albanian Gheg/Tosk + English) designed to avoid false positives on civic vocabulary.
const PROFANITY_AND_HATE_PATTERNS: RegExp[] = [
  // Albanian (Gheg/Tosk) explicit profanity & severe slurs
  /\bqifsh[ae]?\b/i,
  /\bqij?\s+nan[ae]n?\b/i,
  /\bqij?\s+motr[ae]n?\b/i,
  /\bqij?\s+r?ropt\b/i,
  /\bta\s+qifsh[ae]?\b/i,
  /\bpidh(?:i|in|it|av?e?)?\b/i,
  /\bkarin\b/i,
  /\bha\s+mut\b/i,
  /\bhanger\s+mut\b/i,
  /\bmutin\b/i,
  /\bkurv[ae]s?\b/i,
  /\bbythqir[ae]?\b/i,
  /\bpederast\b/i,
  /\bshkij[ae]t?\b/i,
  /\bshkaut\b/i,
  /\bmagjup[ae]t?\b/i,
  /\bvdekje\s+(?:serb|shqiptar|rom|ashkali|boshnjak|turk)[a-z]*\b/i,
  // English severe profanity & hate slurs
  /\bfuck(?:ing|ed|er|s)?\b/i,
  /\bmotherfucker\b/i,
  /\bbitch(?:es|ing)?\b/i,
  /\bcunt(?:s)?\b/i,
  /\bwhore(?:s)?\b/i,
  /\bslut(?:s)?\b/i,
  /\bnigg(?:er|a)s?\b/i,
  /\bfaggot(?:s)?\b/i,
  /\bkike(?:s)?\b/i,
  /\bretard(?:ed|s)?\b/i,
  /\bkill\s+yourself\b/i,
  /\bgo\s+die\b/i,
];

const KEYBOARD_MASH_PATTERNS: RegExp[] = [
  /asdfgh/i,
  /sdfghj/i,
  /dfghjk/i,
  /fghjkl/i,
  /qwertyu/i,
  /wertyui/i,
  /ertyuio/i,
  /rtyuiop/i,
  /qwertzu/i,
  /zxcvbn/i,
  /xcvbnm/i,
  /poiuyt/i,
  /lkjhgf/i,
  /mnbvcx/i,
];

const EXCESSIVE_REPEAT_RE = /(.)\1{6,}/u;
const LONG_CONSONANT_MASH_RE = /\b[bcdfghjklmnpqrstvwxz]{10,}\b/i;

/**
 * Fast deterministic anti-spam, profanity, phishing URL, and gibberish filter.
 */
export function evaluateTextSpamHeuristics(
  text: string,
  options: SpamHeuristicOptions = {},
): SpamHeuristicResult {
  const flags: string[] = [];
  const raw = typeof text === 'string' ? text.trim() : '';

  // 1. Strict check on explicit donation/external URL
  if (options.donationUrl && options.donationUrl.trim()) {
    const urlCheck = checkExternalUrlSafety(options.donationUrl);
    if (urlCheck.blocked) {
      return {
        blocked: true,
        code: urlCheck.code,
        reasonSq: urlCheck.reasonSq,
        flags: [urlCheck.code.toLowerCase()],
      };
    }
  }

  if (!raw) {
    return { blocked: false, code: 'NONE', reasonSq: '', flags: [] };
  }

  // 2. Dangerous inline URI schemes (javascript:, data:, vbscript:)
  if (DANGEROUS_SCHEME_RE.test(raw)) {
    return {
      blocked: true,
      code: 'DANGEROUS_URL',
      reasonSq: 'Teksti përmban lidhje ose skript të pasigurt dhe u bllokua.',
      flags: ['dangerous_uri_scheme'],
    };
  }

  // 3. Inline URL inspection (blocked shorteners/dummy domains & excessive link count >= 3)
  const urls = raw.match(URL_EXTRACT_RE) ?? [];
  if (urls.length >= 3) {
    return {
      blocked: true,
      code: 'EXCESSIVE_LINKS',
      reasonSq: 'Teksti përmban shumë lidhje (URL) dhe u identifikua si spam.',
      flags: ['excessive_links'],
    };
  }
  for (const foundUrl of urls) {
    const candidate = /^https?:\/\//i.test(foundUrl) ? foundUrl : `https://${foundUrl}`;
    try {
      const parsed = new URL(candidate);
      if (isBlockedDomainHost(parsed.hostname)) {
        return {
          blocked: true,
          code: 'BLOCKED_URL_DOMAIN',
          reasonSq: 'Lidhjet e shkurtuara ose të dyshimta (p.sh. bit.ly, tinyurl.com, example.com) nuk lejohen.',
          flags: ['blocked_url_domain'],
        };
      }
    } catch {
      /* ignore unparseable match */
    }
  }

  // 4. Profanity / Hate speech / Slurs (Albanian Gheg/Tosk + English)
  const normalized = normalizeForLexicon(raw);
  for (const pattern of PROFANITY_AND_HATE_PATTERNS) {
    if (pattern.test(normalized)) {
      return {
        blocked: true,
        code: 'PROFANITY_OR_HATE',
        reasonSq: 'Përmbajtja përmban gjuhë fyese, të urrejtjes ose fjalor të papërshtatshëm dhe nuk mund të dërgohet.',
        flags: ['profanity_or_hate'],
      };
    }
  }

  // 5. Excessive character repetition (e.g. aaaaaaa, !!!!!!!)
  if (EXCESSIVE_REPEAT_RE.test(raw)) {
    return {
      blocked: true,
      code: 'CHAR_REPETITION',
      reasonSq: 'Teksti përmban përsëritje të tepruar karakteresh dhe u bllokua nga filtri anti-spam.',
      flags: ['excessive_repetition'],
    };
  }

  // 6. Gibberish & keyboard mash (strip URLs first so URLs don't trigger consonant checks)
  const textWithoutUrls = raw.replace(URL_EXTRACT_RE, ' ').trim();
  const lowerNoUrls = textWithoutUrls.toLowerCase();

  for (const mash of KEYBOARD_MASH_PATTERNS) {
    if (mash.test(lowerNoUrls)) {
      return {
        blocked: true,
        code: 'GIBBERISH_SPAM',
        reasonSq: 'Teksti duket si shkrim i pakuptimtë (spam). Ju lutem shkruani një përshkrim të qartë.',
        flags: ['keyboard_mash'],
      };
    }
  }

  if (LONG_CONSONANT_MASH_RE.test(lowerNoUrls.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))) {
    return {
      blocked: true,
      code: 'GIBBERISH_SPAM',
      reasonSq: 'Teksti duket si shkrim i pakuptimtë (spam). Ju lutem shkruani fjalë të qarta.',
      flags: ['consonant_mash'],
    };
  }

  if (!options.allowShort && textWithoutUrls.length >= 24) {
    const compact = textWithoutUrls.replace(/\s+/g, '');
    const alphaNum = compact.replace(/[^\p{L}\p{N}]/gu, '');
    if (compact.length >= 20 && alphaNum.length / compact.length < 0.45) {
      return {
        blocked: true,
        code: 'GIBBERISH_SPAM',
        reasonSq: 'Teksti përmban kryesisht simbole të pakuptimta. Ju lutem shkruani një mesazh të kuptueshëm.',
        flags: ['symbol_spam'],
      };
    }
  }

  return { blocked: false, code: 'NONE', reasonSq: '', flags };
}

/* -------------------------------------------------------------------------- */
/* Bounded in-memory Duplicate Hash & Burst Flood Guard                       */
/* -------------------------------------------------------------------------- */

const MAX_HASH_ENTRIES = 5_000;
const MAX_BURST_ENTRIES = 5_000;

const recentHashes = new Map<string, number>(); // key -> expiresAtMs
const burstHistory = new Map<string, number[]>(); // key -> timestamps within window

function evictOldestIfFull<K, V>(map: Map<K, V>, maxSize: number): void {
  while (map.size >= maxSize) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

/**
 * Checks for duplicate content hashes and rapid bursts per (scope, identityKey).
 * Bounded Maps guarantee constant memory ceiling under attack.
 */
export function checkDuplicateAndBurst(
  input: DuplicateBurstInput,
  nowMs: number = Date.now(),
): DuplicateBurstResult {
  const duplicateWindowMs = input.duplicateWindowMs ?? 5 * 60_000;
  const burstWindowMs = input.burstWindowMs ?? 60_000;
  const maxBurst = input.maxBurst ?? 4;

  const normalizedText = input.text.toLowerCase().replace(/\s+/g, ' ').trim();
  const textHash = createHash('sha256').update(normalizedText).digest('hex').slice(0, 32);
  const dupKey = `${input.scope}|${input.identityKey}|${textHash}`;

  const existingExpiry = recentHashes.get(dupKey);
  if (existingExpiry !== undefined) {
    if (existingExpiry > nowMs) {
      return {
        ok: false,
        status: 409,
        code: 'DUPLICATE_SUBMISSION',
        reasonSq: 'Kjo dërgesë është regjistruar tashmë pak më parë. Ju lutem prisni para se të dërgoni përsëri.',
      };
    }
    recentHashes.delete(dupKey);
  }

  const burstKey = `${input.scope}|${input.identityKey}`;
  const prevTimes = (burstHistory.get(burstKey) ?? []).filter((t) => nowMs - t < burstWindowMs);
  if (prevTimes.length >= maxBurst) {
    burstHistory.set(burstKey, prevTimes);
    return {
      ok: false,
      status: 429,
      code: 'BURST_RATE_LIMIT',
      reasonSq: 'Keni dërguar shumë kërkesa në një kohë shumë të shkurtër. Ju lutem prisni pak minuta.',
    };
  }

  // Record accepted submission
  evictOldestIfFull(recentHashes, MAX_HASH_ENTRIES);
  recentHashes.set(dupKey, nowMs + duplicateWindowMs);

  evictOldestIfFull(burstHistory, MAX_BURST_ENTRIES);
  prevTimes.push(nowMs);
  burstHistory.set(burstKey, prevTimes);

  return { ok: true };
}

/** Resets in-memory duplicate/burst tracking (for unit tests). */
export function clearAntiSpamStore(): void {
  recentHashes.clear();
  burstHistory.clear();
}

/**
 * Privacy-preserving salted SHA-256 hash of a client IP for per-poll IP capping
 * and deduplication. Raw IPs are never stored in vote counters.
 */
export function hashIpForRateLimit(ip: string, salt?: string): string {
  const effectiveSalt = salt ?? process.env.IP_HASH_SALT ?? 'zeri-ip-salt';
  return createHash('sha256')
    .update(`${effectiveSalt}|${String(ip || 'unknown').trim()}`)
    .digest('hex')
    .slice(0, 32);
}
