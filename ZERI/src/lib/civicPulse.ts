import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Report } from '../types';
import { KOSOVO_MUNICIPALITIES } from './constants';
import { isAcceptedForPublic } from './publicReportsApi';

export type CivicActionKind = 'view' | 'boost' | 'share' | 'poll' | 'report' | 'scope';

export interface CivicRank {
  id: 'observer' | 'voice' | 'guardian' | 'champion' | 'ambassador';
  title: string;
  minXp: number;
  badgeEmoji: string;
  accent: string;
}

export const CIVIC_RANKS: readonly CivicRank[] = [
  { id: 'observer', title: 'Vëzhgues Qytetar', minXp: 0, badgeEmoji: 'I', accent: 'from-slate-700 to-slate-900' },
  { id: 'voice', title: 'Zëri i Lagjes', minXp: 25, badgeEmoji: 'II', accent: 'from-sky-700 to-blue-900' },
  { id: 'guardian', title: 'Mbrojtës i Komunës', minXp: 80, badgeEmoji: 'III', accent: 'from-blue-800 to-[#0b1f3a]' },
  { id: 'champion', title: 'Kampion Qytetar', minXp: 200, badgeEmoji: 'IV', accent: 'from-[#0b1f3a] to-indigo-950' },
  { id: 'ambassador', title: 'Ambasador i Kosovës', minXp: 450, badgeEmoji: 'V', accent: 'from-[#0b1f3a] to-emerald-950' },
];

export interface CivicPulseStorage {
  localXp: number;
  streakDays: number;
  bestStreak: number;
  lastActiveDay: string;
  activeDays: string[];
  boostedIds: string[];
  viewedTotal: number;
  boostedTotal: number;
  sharedTotal: number;
  pollsTotal: number;
  todayKey: string;
  todayCounts: {
    view: number;
    boost: number;
    share: number;
    poll: number;
    scope: number;
    report: number;
  };
  todaySeenKeys: string[];
  bonusClaimedDay: string;
}

export interface DailyMission {
  id: string;
  title: string;
  progress: number;
  target: number;
  done: boolean;
  xpReward: number;
}

export interface CivicBadge {
  id: string;
  title: string;
  description: string;
  emoji: string;
  unlocked: boolean;
}

export interface MunicipalityStanding {
  municipality: string;
  rank: number;
  total: number;
  resolved: number;
  open: number;
  urgent: number;
  upvotes: number;
  resolutionRate: number;
  civicScore: number;
}

const STORAGE_KEY = 'zeri_civic_pulse_v1';
const PULSE_EVENT = 'zeri:civic-pulse-updated';

const XP_BY_ACTION: Record<CivicActionKind, number> = {
  view: 2,
  scope: 3,
  boost: 5,
  share: 6,
  poll: 8,
  report: 15,
};

export function isoLocalDay(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function previousIsoDay(dayKey: string): string {
  const [y, m, d] = dayKey.split('-').map(Number);
  if (!y || !m || !d) return '';
  const prev = new Date(y, m - 1, d - 1);
  return isoLocalDay(prev);
}

const EMPTY_COUNTS = () => ({ view: 0, boost: 0, share: 0, poll: 0, scope: 0, report: 0 });

function defaultStorage(today = isoLocalDay()): CivicPulseStorage {
  return {
    localXp: 0,
    streakDays: 0,
    bestStreak: 0,
    lastActiveDay: '',
    activeDays: [],
    boostedIds: [],
    viewedTotal: 0,
    boostedTotal: 0,
    sharedTotal: 0,
    pollsTotal: 0,
    todayKey: today,
    todayCounts: EMPTY_COUNTS(),
    todaySeenKeys: [],
    bonusClaimedDay: '',
  };
}

export function readCivicPulseStorage(now: Date = new Date()): CivicPulseStorage {
  const today = isoLocalDay(now);
  if (typeof window === 'undefined') return defaultStorage(today);
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultStorage(today);
    const parsed = JSON.parse(raw) as Partial<CivicPulseStorage>;
    const base: CivicPulseStorage = {
      ...defaultStorage(today),
      ...parsed,
      activeDays: Array.isArray(parsed.activeDays) ? parsed.activeDays.slice(-14) : [],
      boostedIds: Array.isArray(parsed.boostedIds) ? parsed.boostedIds.slice(-150) : [],
      todayCounts: { ...EMPTY_COUNTS(), ...(parsed.todayCounts ?? {}) },
      todaySeenKeys: Array.isArray(parsed.todaySeenKeys) ? parsed.todaySeenKeys.slice(-80) : [],
    };
    if (base.todayKey !== today) {
      base.todayKey = today;
      base.todayCounts = EMPTY_COUNTS();
      base.todaySeenKeys = [];
    }
    // If more than 1 day passed since lastActiveDay, streak resets to 0 until next action.
    if (base.lastActiveDay && base.lastActiveDay !== today && base.lastActiveDay !== previousIsoDay(today)) {
      base.streakDays = 0;
    }
    return base;
  } catch {
    return defaultStorage(today);
  }
}

function writeCivicPulseStorage(next: CivicPulseStorage): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage full or private mode; keep functioning in-session.
  }
  window.dispatchEvent(new Event(PULSE_EVENT));
}

export function triggerHaptic(kind: 'light' | 'success' = 'light'): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(kind === 'success' ? [12, 28, 18] : 10);
    }
  } catch {
    // Unsupported browser; ignore silently.
  }
}

export function computeDailyMissions(state: CivicPulseStorage): DailyMission[] {
  const c = state.todayCounts;
  return [
    {
      id: 'explore_3',
      title: 'Shfleto 3 çështje në Pulsin Live',
      progress: Math.min(3, c.view),
      target: 3,
      done: c.view >= 3,
      xpReward: 10,
    },
    {
      id: 'boost_1',
      title: 'Mbështet ose ndaj 1 çështje të qytetarëve',
      progress: Math.min(1, c.boost + c.share),
      target: 1,
      done: c.boost + c.share >= 1,
      xpReward: 10,
    },
    {
      id: 'participate_1',
      title: 'Zgjidh komunën ose voto në 1 sondazh',
      progress: Math.min(1, c.scope + c.poll + c.report),
      target: 1,
      done: c.scope + c.poll + c.report >= 1,
      xpReward: 10,
    },
  ];
}

export function recordCivicMicroAction(
  kind: CivicActionKind,
  targetId = 'global',
  now: Date = new Date(),
): { xpEarned: number; missionBonusEarned: number; state: CivicPulseStorage } {
  const today = isoLocalDay(now);
  const state = readCivicPulseStorage(now);
  const dedupeKey = `${kind}:${targetId}`;
  if (state.todaySeenKeys.includes(dedupeKey)) {
    return { xpEarned: 0, missionBonusEarned: 0, state };
  }

  // Cap passive view XP at 8 cards/day so XP reflects genuine engagement.
  const canAwardXp =
    kind === 'view' ? state.todayCounts.view < 8 : kind === 'scope' ? state.todayCounts.scope < 1 : true;
  const xpEarned = canAwardXp ? XP_BY_ACTION[kind] : 0;

  state.todaySeenKeys = [...state.todaySeenKeys.slice(-79), dedupeKey];
  state.todayCounts = {
    ...state.todayCounts,
    [kind]: (state.todayCounts[kind] ?? 0) + 1,
  };
  state.localXp += xpEarned;

  if (kind === 'view') state.viewedTotal += 1;
  if (kind === 'boost') {
    state.boostedTotal += 1;
    if (targetId && !state.boostedIds.includes(targetId)) {
      state.boostedIds = [...state.boostedIds.slice(-149), targetId];
    }
  }
  if (kind === 'share') state.sharedTotal += 1;
  if (kind === 'poll') state.pollsTotal += 1;

  // Update daily streak
  if (state.lastActiveDay !== today) {
    if (state.lastActiveDay === previousIsoDay(today)) {
      state.streakDays += 1;
    } else {
      state.streakDays = 1;
    }
    state.lastActiveDay = today;
    if (!state.activeDays.includes(today)) {
      state.activeDays = [...state.activeDays.slice(-13), today];
    }
    if (state.streakDays > state.bestStreak) {
      state.bestStreak = state.streakDays;
    }
  }

  // Check 3/3 daily mission completion bonus (+15 XP once per day)
  let missionBonusEarned = 0;
  const missions = computeDailyMissions(state);
  if (missions.every((m) => m.done) && state.bonusClaimedDay !== today) {
    missionBonusEarned = 15;
    state.localXp += missionBonusEarned;
    state.bonusClaimedDay = today;
  }

  writeCivicPulseStorage(state);
  return { xpEarned, missionBonusEarned, state };
}

export function resolveCivicRank(totalXp: number): {
  current: CivicRank;
  next: CivicRank | null;
  progressPct: number;
  xpToNext: number;
} {
  const safeXp = Math.max(0, Math.floor(totalXp));
  let currentIndex = 0;
  for (let i = 0; i < CIVIC_RANKS.length; i++) {
    if (safeXp >= CIVIC_RANKS[i].minXp) currentIndex = i;
  }
  const current = CIVIC_RANKS[currentIndex];
  const next = CIVIC_RANKS[currentIndex + 1] ?? null;
  if (!next) {
    return { current, next: null, progressPct: 100, xpToNext: 0 };
  }
  const span = Math.max(1, next.minXp - current.minXp);
  const gained = safeXp - current.minXp;
  const progressPct = Math.min(100, Math.max(0, Math.round((gained / span) * 100)));
  return {
    current,
    next,
    progressPct,
    xpToNext: Math.max(0, next.minXp - safeXp),
  };
}

export function computeCivicBadges(state: CivicPulseStorage, hasChosenScope: boolean): CivicBadge[] {
  const missions = computeDailyMissions(state);
  const allMissionsDone = missions.every((m) => m.done);
  return [
    {
      id: 'first_spark',
      title: 'Hapi i Parë Qytetar',
      description: 'Kreu veprimin e parë të verifikuar',
      emoji: '01',
      unlocked: state.localXp > 0,
    },
    {
      id: 'neighborhood_eye',
      title: 'Vëzhgues Aktiv',
      description: 'Shqyrtoi 5+ dëshmi publike në terren',
      emoji: '02',
      unlocked: state.viewedTotal >= 5,
    },
    {
      id: 'voice_booster',
      title: 'Zëri Mbështetës',
      description: 'Konfirmoi 3+ raportime qytetare',
      emoji: '03',
      unlocked: state.boostedTotal >= 3,
    },
    {
      id: 'town_proud',
      title: 'Fokus Komunal',
      description: 'Lidhur drejtpërdrejt me komunën e vet',
      emoji: '04',
      unlocked: hasChosenScope,
    },
    {
      id: 'daily_hero',
      title: 'Misioni Ditor 3/3',
      description: 'Përmbushi të 3 objektivat e ditës',
      emoji: '05',
      unlocked: allMissionsDone || Boolean(state.bonusClaimedDay),
    },
    {
      id: 'streak_3',
      title: 'Vazhdimësi 3-Ditore',
      description: '3 ditë radhazi aktiv për Kosovën',
      emoji: '06',
      unlocked: state.bestStreak >= 3,
    },
  ];
}

export function computeMunicipalityLeague(reports: Report[]): MunicipalityStanding[] {
  const map = new Map<string, Omit<MunicipalityStanding, 'rank' | 'resolutionRate' | 'civicScore'>>();
  for (const name of KOSOVO_MUNICIPALITIES) {
    map.set(name, { municipality: name, total: 0, resolved: 0, open: 0, urgent: 0, upvotes: 0 });
  }

  for (const r of reports) {
    if (!isAcceptedForPublic(r.status)) continue;
    const muni = r.location?.municipality;
    if (!muni) continue;
    const row = map.get(muni) ?? { municipality: muni, total: 0, resolved: 0, open: 0, urgent: 0, upvotes: 0 };
    row.total += 1;
    if (r.status === 'Resolved' || r.status === 'Closed') row.resolved += 1;
    else row.open += 1;
    if (r.urgency === 'Kritike' || r.urgency === 'E lartë') row.urgent += 1;
    row.upvotes += r.upvotes || 0;
    map.set(muni, row);
  }

  const standings = Array.from(map.values())
    .map((row) => {
      const resolutionRate = row.total > 0 ? Math.round((row.resolved / row.total) * 100) : 0;
      const civicScore = row.resolved * 15 + row.total * 4 + row.upvotes * 2;
      return {
        ...row,
        resolutionRate,
        civicScore,
        rank: 0,
      };
    })
    .sort((a, b) => b.civicScore - a.civicScore || b.resolutionRate - a.resolutionRate || a.municipality.localeCompare(b.municipality, 'sq'));

  standings.forEach((s, i) => {
    s.rank = i + 1;
  });
  return standings;
}

export function buildLast7DaysStrip(activeDays: string[], now: Date = new Date()): Array<{ key: string; label: string; active: boolean; isToday: boolean }> {
  const labels = ['Die', 'Hën', 'Mar', 'Mër', 'Enj', 'Pre', 'Sht'];
  const activeSet = new Set(activeDays);
  const todayKey = isoLocalDay(now);
  const out: Array<{ key: string; label: string; active: boolean; isToday: boolean }> = [];
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
    const key = isoLocalDay(d);
    out.push({
      key,
      label: labels[d.getDay()],
      active: activeSet.has(key),
      isToday: key === todayKey,
    });
  }
  return out;
}

export function useCivicPulse(accountPoints = 0, hasChosenScope = false) {
  const [storage, setStorage] = useState<CivicPulseStorage>(() => readCivicPulseStorage());

  useEffect(() => {
    const sync = () => setStorage(readCivicPulseStorage());
    window.addEventListener(PULSE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(PULSE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const totalXp = Math.max(0, (accountPoints || 0) + storage.localXp);
  const rankInfo = useMemo(() => resolveCivicRank(totalXp), [totalXp]);
  const missions = useMemo(() => computeDailyMissions(storage), [storage]);
  const badges = useMemo(() => computeCivicBadges(storage, hasChosenScope), [storage, hasChosenScope]);
  const weekStrip = useMemo(() => buildLast7DaysStrip(storage.activeDays), [storage.activeDays]);

  const act = useCallback((kind: CivicActionKind, targetId?: string) => {
    return recordCivicMicroAction(kind, targetId);
  }, []);

  return {
    storage,
    totalXp,
    rankInfo,
    missions,
    completedMissionsCount: missions.filter((m) => m.done).length,
    badges,
    weekStrip,
    act,
  };
}
