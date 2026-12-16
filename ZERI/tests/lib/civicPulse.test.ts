// @vitest-environment jsdom
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { renderHook, act as reactAct } from '@testing-library/react';
import {
  CIVIC_RANKS,
  isoLocalDay,
  readCivicPulseStorage,
  recordCivicMicroAction,
  computeDailyMissions,
  resolveCivicRank,
  computeCivicBadges,
  computeMunicipalityLeague,
  buildLast7DaysStrip,
  triggerHaptic,
  useCivicPulse,
} from '../../src/lib/civicPulse';
import type { Report } from '../../src/types';

const makeReport = (overrides: Partial<Report> = {}): Report => ({
  id: 'rep-1',
  trackingId: 'ZQ-20261216-PULSE1',
  title: 'Gropë në rrugë',
  description: 'Dëmtim i asfaltit',
  category: 'Infrastrukturë',
  urgency: 'Kritike',
  status: 'Approved',
  createdAt: '2026-12-16T09:00:00.000Z',
  images: [],
  upvotes: 4,
  comments: [],
  commentsCount: 0,
  timeline: [],
  authorId: 'u-1',
  authorName: 'Qytetar',
  isAnonymous: false,
  location: {
    municipality: 'Prishtinë',
    neighborhood: 'Qendër',
    address: 'Rruga Agim Ramadani',
    lat: 42.6629,
    lng: 21.1655,
  },
  ...overrides,
});

describe('civicPulse engine', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('formats local ISO day strings cleanly', () => {
    const d = new Date(2026, 11, 5, 14, 30, 0);
    expect(isoLocalDay(d)).toBe('2026-12-05');
  });

  it('reads default storage, handles corrupt JSON, rolls over daily counters and resets stale streaks', () => {
    const day1 = new Date(2026, 11, 10, 12, 0, 0);
    expect(readCivicPulseStorage(day1).streakDays).toBe(0);

    // Corrupt JSON falls back safely
    window.localStorage.setItem('zeri_civic_pulse_v1', '{not-json');
    expect(readCivicPulseStorage(day1).localXp).toBe(0);

    // Non-array fields fall back to empty arrays
    window.localStorage.setItem(
      'zeri_civic_pulse_v1',
      JSON.stringify({
        localXp: 40,
        streakDays: 3,
        bestStreak: 3,
        lastActiveDay: '2026-12-09',
        activeDays: 'bad',
        boostedIds: null,
        todayKey: '2026-12-09',
        todayCounts: { view: 5 },
        todaySeenKeys: 'bad',
      }),
    );

    // Next consecutive day keeps streakDays = 3 while resetting todayCounts
    const consecutive = readCivicPulseStorage(day1);
    expect(consecutive.streakDays).toBe(3);
    expect(consecutive.todayCounts.view).toBe(0);
    expect(consecutive.activeDays).toEqual([]);
    expect(consecutive.boostedIds).toEqual([]);

    // Skipping a day resets streakDays to 0 while keeping bestStreak
    const skipped = readCivicPulseStorage(new Date(2026, 11, 12, 12, 0, 0));
    expect(skipped.streakDays).toBe(0);
    expect(skipped.bestStreak).toBe(3);
  });

  it('records micro-actions, deduplicates per day, caps view/scope XP, tracks streaks, and awards 3/3 mission bonus once', () => {
    const day1 = new Date(2026, 11, 14, 10, 0, 0);

    // 1. View 3 distinct items -> completes explore_3 mission
    const v1 = recordCivicMicroAction('view', 'card-1', day1);
    expect(v1.xpEarned).toBe(2);
    expect(v1.state.streakDays).toBe(1);

    // Duplicate on same day returns 0 XP
    const v1Dup = recordCivicMicroAction('view', 'card-1', day1);
    expect(v1Dup.xpEarned).toBe(0);

    recordCivicMicroAction('view', 'card-2', day1);
    recordCivicMicroAction('view', 'card-3', day1);

    // Cap view XP after 8 distinct views
    for (let i = 4; i <= 9; i++) {
      const res = recordCivicMicroAction('view', `card-${i}`, day1);
      expect(res.xpEarned).toBe(i <= 8 ? 2 : 0);
    }

    // 2. Boost item -> completes boost_1 mission & tracks boostedIds
    const b1 = recordCivicMicroAction('boost', 'rep-100', day1);
    expect(b1.xpEarned).toBe(5);
    expect(b1.missionBonusEarned).toBe(0);
    expect(b1.state.boostedIds).toContain('rep-100');

    // Share & report actions
    const sh = recordCivicMicroAction('share', 'rep-100', day1);
    expect(sh.xpEarned).toBe(6);
    expect(sh.state.sharedTotal).toBe(1);

    // 3. Scope selection -> completes 3rd mission (participate_1) & triggers +15 XP daily bonus!
    const sc1 = recordCivicMicroAction('scope', 'Prishtinë', day1);
    expect(sc1.xpEarned).toBe(3);
    expect(sc1.missionBonusEarned).toBe(15);

    // Second scope selection on same day awards 0 XP and does NOT re-trigger mission bonus
    const sc2 = recordCivicMicroAction('scope', 'Prizren', day1);
    expect(sc2.xpEarned).toBe(0);
    expect(sc2.missionBonusEarned).toBe(0);

    // Poll & report actions also increment counters
    const pl = recordCivicMicroAction('poll', 'poll-1', day1);
    expect(pl.xpEarned).toBe(8);
    expect(pl.state.pollsTotal).toBe(1);

    const rp = recordCivicMicroAction('report', 'rep-new', day1);
    expect(rp.xpEarned).toBe(15);

    // Consecutive day increments streakDays to 2 -> 3
    const day2 = new Date(2026, 11, 15, 10, 0, 0);
    const d2Res = recordCivicMicroAction('boost', 'rep-100', day2);
    expect(d2Res.state.streakDays).toBe(2);
    // Already in boostedIds -> not duplicated
    expect(d2Res.state.boostedIds.filter((id) => id === 'rep-100')).toHaveLength(1);

    const day3 = new Date(2026, 11, 16, 10, 0, 0);
    const d3Res = recordCivicMicroAction('view', 'card-day3', day3);
    expect(d3Res.state.streakDays).toBe(3);
    expect(d3Res.state.bestStreak).toBe(3);

    // Non-consecutive day resets streak back to 1 while preserving bestStreak = 3
    const day6 = new Date(2026, 11, 19, 10, 0, 0);
    const d6Res = recordCivicMicroAction('view', 'card-day6', day6);
    expect(d6Res.state.streakDays).toBe(1);
    expect(d6Res.state.bestStreak).toBe(3);
  });

  it('resolves civic ranks from 0 XP to top Ambassador rank', () => {
    const r0 = resolveCivicRank(-10);
    expect(r0.current.id).toBe('observer');
    expect(r0.next?.id).toBe('voice');
    expect(r0.progressPct).toBe(0);
    expect(r0.xpToNext).toBe(25);

    const rMid = resolveCivicRank(50);
    expect(rMid.current.id).toBe('voice');
    expect(rMid.next?.id).toBe('guardian');
    expect(rMid.progressPct).toBeGreaterThan(0);

    const topXp = CIVIC_RANKS[CIVIC_RANKS.length - 1].minXp + 100;
    const rTop = resolveCivicRank(topXp);
    expect(rTop.current.id).toBe('ambassador');
    expect(rTop.next).toBeNull();
    expect(rTop.progressPct).toBe(100);
    expect(rTop.xpToNext).toBe(0);
  });

  it('computes daily missions and badges accurately', () => {
    const day = new Date(2026, 11, 16, 11, 0, 0);
    const initial = readCivicPulseStorage(day);
    const initialBadges = computeCivicBadges(initial, false);
    expect(initialBadges.every((b) => !b.unlocked)).toBe(true);

    for (let i = 1; i <= 5; i++) recordCivicMicroAction('view', `v-${i}`, day);
    for (let i = 1; i <= 3; i++) recordCivicMicroAction('boost', `b-${i}`, day);
    const after = recordCivicMicroAction('scope', 'Pejë', day).state;
    after.bestStreak = 3;

    const missions = computeDailyMissions(after);
    expect(missions.every((m) => m.done)).toBe(true);

    const unlockedBadges = computeCivicBadges(after, true);
    expect(unlockedBadges.every((b) => b.unlocked)).toBe(true);
  });

  it('computes 38-municipality championship standings from accepted public reports only', () => {
    const standings = computeMunicipalityLeague([
      makeReport({ id: 'r1', status: 'Resolved', upvotes: 10, location: { municipality: 'Prizren', address: 'Qendër', lat: 42.2, lng: 20.7 } }),
      makeReport({ id: 'r2', status: 'Approved', urgency: 'E lartë', upvotes: 2, location: { municipality: 'Prizren', address: 'Bazhdarhane', lat: 42.2, lng: 20.7 } }),
      makeReport({ id: 'r3', status: 'Pending Review', upvotes: 99, location: { municipality: 'Prishtinë', address: 'Ulpianë', lat: 42.6, lng: 21.1 } }),
      makeReport({ id: 'r4', status: 'Closed', urgency: 'E ulët', upvotes: 0, location: { municipality: 'Gjakovë', address: 'Çarshia', lat: 42.38, lng: 20.43 } }),
      makeReport({ id: 'r5', status: 'Approved', location: { municipality: '', address: '', lat: 0, lng: 0 } }),
    ]);

    expect(standings.length).toBeGreaterThanOrEqual(38);
    expect(standings[0].municipality).toBe('Prizren');
    expect(standings[0].rank).toBe(1);
    expect(standings[0].total).toBe(2);
    expect(standings[0].resolved).toBe(1);
    expect(standings[0].open).toBe(1);
    expect(standings[0].urgent).toBe(2);
    expect(standings[0].resolutionRate).toBe(50);
    // 1*15 + 2*4 + 12*2 = 47
    expect(standings[0].civicScore).toBe(47);

    // Pending Review report in Prishtinë was ignored
    const prishtina = standings.find((s) => s.municipality === 'Prishtinë');
    expect(prishtina?.total).toBe(0);
  });

  it('builds last-7-days strip and triggers haptics safely', () => {
    const now = new Date(2026, 11, 16, 12, 0, 0);
    const strip = buildLast7DaysStrip(['2026-12-14', '2026-12-16'], now);
    expect(strip).toHaveLength(7);
    expect(strip[6].isToday).toBe(true);
    expect(strip[6].active).toBe(true);
    expect(strip[4].active).toBe(true);
    expect(strip[5].active).toBe(false);

    const vibrateSpy = vi.fn(() => true);
    Object.defineProperty(window.navigator, 'vibrate', {
      value: vibrateSpy,
      configurable: true,
    });
    triggerHaptic('light');
    triggerHaptic('success');
    expect(vibrateSpy).toHaveBeenCalledWith(10);
    expect(vibrateSpy).toHaveBeenCalledWith([12, 28, 18]);
  });

  it('reactively updates useCivicPulse hook when actions are recorded', () => {
    const { result, unmount } = renderHook(() => useCivicPulse(20, true));
    expect(result.current.totalXp).toBe(20);

    reactAct(() => {
      result.current.act('boost', 'rep-hook-1');
    });

    expect(result.current.totalXp).toBe(25);
    expect(result.current.rankInfo.current.id).toBe('voice');
    expect(result.current.completedMissionsCount).toBe(1);
    unmount();
  });
});
