import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flame,
  Handshake,
  MapPin,
  Megaphone,
  PlusCircle,
  ShieldCheck,
  Sparkles,
  Trophy,
  Vote,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useStore } from '../../lib/store';
import type { Poll, Report } from '../../types';
import { isSpecificScope, scopeKey } from '../../lib/municipalityScope';
import {
  CIVIC_RANKS,
  computeMunicipalityLeague,
  triggerHaptic,
  useCivicPulse,
} from '../../lib/civicPulse';
import {
  CIVIC_FLASH_POLLS,
  computeFlashOptionShare,
  useCivicFlashVotes,
} from '../../lib/civicFlashPolls';
import { isAcceptedForPublic } from '../../lib/publicReportsApi';
import { statusLabel } from '../../lib/reportStatus';
import { getMunicipalityPhoto } from '../../lib/municipalityPhotos';
import { MunicipalityShield } from '../MunicipalityShield';
import { CivicEndorseSeal, CivicRankCrest, PulseRadarMark } from '../CivicIcons';
import { cn } from '../../lib/utils';

interface Props {
  reports: Report[];
  allReports?: Report[];
  polls: Poll[];
}

const PRIORITY_THRESHOLD = 10;

const NEIGHBOR_RIVAL: Record<string, string> = {
  Prishtinë: 'Prizren',
  Prizren: 'Prishtinë',
  Pejë: 'Gjakovë',
  Deçan: 'Pejë',
  Gjakovë: 'Pejë',
  Gjilan: 'Ferizaj',
  Ferizaj: 'Gjilan',
  Mitrovicë: 'Vushtrri',
  Podujevë: 'Prishtinë',
  Suharekë: 'Prizren',
  Rahovec: 'Gjakovë',
  Lipjan: 'Ferizaj',
  'Fushë Kosovë': 'Prishtinë',
};

function daysSince(iso?: string): number {
  if (!iso) return 0;
  const ms = Date.now() - Date.parse(iso);
  return Number.isFinite(ms) && ms > 0 ? Math.max(1, Math.floor(ms / 86_400_000)) : 1;
}

export function CivicPulseStrip({ reports, allReports: allReportsProp, polls }: Props) {
  const navigate = useNavigate();
  const storeReports = useStore((s) => s.reports || []);
  const ads = useStore((s) => s.ads || []);
  const incrementAdClick = useStore((s) => s.incrementAdClick);
  const allReports = allReportsProp ?? storeReports;
  const currentUser = useStore((s) => s.currentUser);
  const upvoteReport = useStore((s) => s.upvoteReport);
  const userMunicipality = useStore((s) => s.userMunicipality);

  const scoped = isSpecificScope(userMunicipality);
  const activeCity = scoped ? scopeKey(userMunicipality) : '';

  const {
    storage,
    totalXp,
    rankInfo,
    missions,
    completedMissionsCount,
    act,
  } = useCivicPulse(currentUser?.points ?? 0, scoped);

  const { votes: flashVotes, castFlashVote } = useCivicFlashVotes();

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);
  const [scrollPage, setScrollPage] = useState(0);
  const [pageDots, setPageDots] = useState(3);

  const updateScrollState = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    setCanScrollLeft(el.scrollLeft > 12);
    setCanScrollRight(el.scrollLeft < maxScroll - 12);
    const pages = Math.max(1, Math.ceil(el.scrollWidth / Math.max(280, el.clientWidth * 0.82)));
    setPageDots(Math.min(6, pages));
    const current = maxScroll > 0 ? Math.round((el.scrollLeft / maxScroll) * (Math.min(6, pages) - 1)) : 0;
    setScrollPage(current);
  }, []);

  useEffect(() => {
    updateScrollState();
    const el = scrollerRef.current;
    if (!el) return;
    el.addEventListener('scroll', updateScrollState, { passive: true });
    window.addEventListener('resize', updateScrollState);
    return () => {
      el.removeEventListener('scroll', updateScrollState);
      window.removeEventListener('resize', updateScrollState);
    };
  }, [updateScrollState, reports.length, allReports.length]);

  const scrollByStep = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    triggerHaptic('light');
    const step = Math.max(300, Math.round(el.clientWidth * 0.76));
    el.scrollBy({ left: dir * step, behavior: 'smooth' });
  };

  const league = React.useMemo(() => computeMunicipalityLeague(allReports), [allReports]);
  const myStanding = React.useMemo(
    () => (activeCity ? league.find((s) => s.municipality === activeCity) : league[0]),
    [league, activeCity],
  );

  const rivalCity = React.useMemo(() => {
    const base = activeCity || myStanding?.municipality || 'Prishtinë';
    return NEIGHBOR_RIVAL[base] || (base === 'Prishtinë' ? 'Prizren' : 'Prishtinë');
  }, [activeCity, myStanding]);

  const rivalStanding = React.useMemo(
    () => league.find((s) => s.municipality === rivalCity) ?? league[1],
    [league, rivalCity],
  );

  const nativeSponsor = React.useMemo(() => {
    const active = ads.filter(
      (a) => a.status === 'active' && a.mediaType !== 'html' && Boolean(a.mediaUrl),
    );
    if (activeCity) {
      const local = active.find((a) => a.target === activeCity);
      if (local) return local;
      return null;
    }
    return active.find((a) => !a.target || a.target === 'Nacionale') ?? active[0] ?? null;
  }, [ads, activeCity]);

  const featuredFlashPoll = React.useMemo(() => {
    const unvoted = CIVIC_FLASH_POLLS.find((p) => !flashVotes[p.id]);
    return unvoted ?? CIVIC_FLASH_POLLS[0];
  }, [flashVotes]);

  const secondFlashPoll = React.useMemo(() => {
    return CIVIC_FLASH_POLLS.find((p) => p.id !== featuredFlashPoll.id) ?? CIVIC_FLASH_POLLS[1];
  }, [featuredFlashPoll.id]);

  const sortByImpact = React.useCallback((list: Report[]) => {
    return [...list].sort((a, b) => {
      const aUrg = a.urgency === 'Kritike' ? 2 : a.urgency === 'E lartë' ? 1 : 0;
      const bUrg = b.urgency === 'Kritike' ? 2 : b.urgency === 'E lartë' ? 1 : 0;
      if (bUrg !== aUrg) return bUrg - aUrg;
      return Date.parse(b.createdAt || '') - Date.parse(a.createdAt || '');
    });
  }, []);

  const pulseCards = React.useMemo(() => {
    const localSorted = sortByImpact(reports).slice(0, 6);
    const localIds = new Set(localSorted.map((r) => r.id));

    const nationalBackfill =
      localSorted.length < 5
        ? sortByImpact(
            allReports.filter((r) => isAcceptedForPublic(r.status) && !localIds.has(r.id)),
          ).slice(0, 6 - localSorted.length)
        : [];

    const activePoll = polls.find((p) => new Date(p.expiresAt).getTime() > Date.now());
    return {
      localCount: localSorted.length,
      items: [
        ...localSorted.map((report) => ({ report, isNationalFallback: false })),
        ...nationalBackfill.map((report) => ({ report, isNationalFallback: Boolean(activeCity) })),
      ],
      activePoll,
    };
  }, [reports, allReports, polls, activeCity, sortByImpact]);

  const handleQuickEndorse = (e: React.MouseEvent, report: Report) => {
    e.preventDefault();
    e.stopPropagation();
    triggerHaptic('success');
    const alreadyBoosted = storage.boostedIds.includes(report.id);
    if (!alreadyBoosted && currentUser && currentUser.role !== 'guest') {
      upvoteReport(report.id);
    }
    const res = act('boost', report.id);
    if (res.xpEarned > 0) {
      toast.success(
        res.missionBonusEarned > 0
          ? `Mbështetur! +${res.xpEarned + res.missionBonusEarned} pikë qytetare (Bonus 3/3 misione).`
          : `Edhe ju e mbështetët! +${res.xpEarned} pikë qytetare.`,
      );
    } else {
      toast('Kjo çështje është mbështetur nga ju sot.');
    }
  };

  const handleFlashVote = (pollId: string, optionId: string) => {
    if (flashVotes[pollId]) return;
    triggerHaptic('success');
    castFlashVote(pollId, optionId);
    const res = act('poll', pollId);
    const totalEarned = res.xpEarned + res.missionBonusEarned;
    toast.success(
      totalEarned > 0
        ? `Mendimi juaj u regjistrua! +${totalEarned} pikë qytetare.`
        : 'Mendimi juaj u ruajt në Pulsin e Ditës.',
    );
  };

  const heroBackdrop = getMunicipalityPhoto(activeCity || myStanding?.municipality || 'Prishtinë', 'day');
  const currentRankIndex = CIVIC_RANKS.findIndex((r) => r.id === rankInfo.current.id);

  return (
    <section
      aria-label="Pulsi Qytetar Live dhe Pasaporta e Angazhimit"
      className="relative overflow-hidden rounded-[28px] border border-slate-200/80 bg-white shadow-[0_12px_36px_-18px_rgba(15,23,42,0.14)] dark:border-white/10 dark:bg-slate-900"
    >
      {/* Top Apple-Refined Civic Command Header */}
      <div className="relative isolate overflow-hidden border-b border-slate-200/70 bg-[#09172b] px-4 py-5 text-white sm:px-6 dark:border-white/10">
        {heroBackdrop && (
          <img
            src={heroBackdrop}
            alt=""
            aria-hidden="true"
            loading="lazy"
            decoding="async"
            className="pointer-events-none absolute inset-0 -z-20 h-full w-full object-cover opacity-20 mix-blend-luminosity"
          />
        )}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-r from-[#071324] via-[#0b1f3a]/95 to-[#102c52]/88"
        />

        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          {/* Left: Citizen Rank Crest & 5-Stage Journey */}
          <div className="flex min-w-0 items-start gap-3.5 sm:items-center sm:gap-4">
            <div className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-white/10 text-[#f0c75e] backdrop-blur-md sm:h-15 sm:w-15">
              <CivicRankCrest rankId={rankInfo.current.id} className="h-8 w-8" />
              <span className="absolute -bottom-1.5 -right-1.5 rounded-md border border-[#09172b] bg-[#f0c75e] px-1.5 py-0.5 font-mono text-[9px] font-black text-[#09172b]">
                {rankInfo.current.badgeEmoji}
              </span>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/25 bg-cyan-400/10 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-[0.15em] text-cyan-200">
                  <PulseRadarMark className="h-3.5 w-3.5" live />
                  Pulsi Qytetar Live
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 font-mono text-[11px] font-black tabular-nums text-[#f6d982]">
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  {totalXp} PIKË
                </span>
                {storage.streakDays > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-black tabular-nums text-amber-200">
                    <Flame className="h-3 w-3 text-amber-300" aria-hidden="true" />
                    {storage.streakDays} ditë seri
                  </span>
                )}
              </div>

              <div className="mt-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <h2 className="text-lg font-black tracking-tight text-white sm:text-xl">
                  {rankInfo.current.title}
                </h2>
                {rankInfo.next ? (
                  <span className="text-xs font-medium text-slate-300">
                    · Edhe <strong className="font-black text-[#f6d982]">{rankInfo.xpToNext} pikë</strong> për{' '}
                    <strong className="font-bold text-white">{rankInfo.next.title}</strong>
                  </span>
                ) : (
                  <span className="text-xs font-bold text-emerald-300">
                    · Grada më e lartë qytetare e Kosovës
                  </span>
                )}
              </div>

              {/* Sleek 5-Stage Progress Bar */}
              <div className="mt-2.5 max-w-xl">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/12">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-sky-400 via-cyan-300 to-[#f0c75e] transition-[width] duration-500 ease-out"
                    style={{ width: `${Math.max(8, rankInfo.progressPct)}%` }}
                  />
                </div>
                <ol className="mt-1.5 grid grid-cols-5 gap-1 text-[10px]" aria-label="Gradat qytetare">
                  {CIVIC_RANKS.map((r, idx) => {
                    const reached = idx <= currentRankIndex;
                    const isCurrent = idx === currentRankIndex;
                    return (
                      <li
                        key={r.id}
                        className={cn(
                          'flex items-center gap-1 truncate font-semibold',
                          isCurrent ? 'text-[#f6d982]' : reached ? 'text-cyan-200' : 'text-slate-400/75',
                        )}
                      >
                        <span
                          className={cn(
                            'inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full font-mono text-[9px] font-black',
                            isCurrent
                              ? 'bg-[#f0c75e] text-[#09172b]'
                              : reached
                                ? 'bg-cyan-400/20 text-cyan-200'
                                : 'bg-white/10 text-slate-400',
                          )}
                        >
                          {r.badgeEmoji}
                        </span>
                        <span className="hidden truncate sm:inline">{r.title.split(' ')[0]}</span>
                      </li>
                    );
                  })}
                </ol>
              </div>
            </div>
          </div>

          {/* Right: Municipality Scope + Champions + Full Radar CTA */}
          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            {myStanding && (
              <Link
                to={myStanding.total > 0 ? '/pulsi?tab=komunat' : '/raporto'}
                className="flex min-h-10 items-center gap-2.5 rounded-2xl border border-white/15 bg-white/10 px-3.5 py-1.5 text-left backdrop-blur-md transition hover:bg-white/16"
              >
                <MunicipalityShield name={myStanding.municipality} size="sm" />
                <div className="leading-tight">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-300">
                    {activeCity ? 'Komuna juaj' : 'Kryeson sot'}
                  </span>
                  {myStanding.total > 0 ? (
                    <span className="block text-xs font-black text-white">
                      #{myStanding.rank} {myStanding.municipality} · {myStanding.resolutionRate}%
                    </span>
                  ) : (
                    <span className="block text-xs font-black text-[#f6d982]">
                      {myStanding.municipality} · Nis raportimin
                    </span>
                  )}
                </div>
              </Link>
            )}

            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event('zeri:open-leaderboard'))}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-2xl border border-white/15 bg-white/8 px-3 text-xs font-bold text-white transition hover:bg-white/15"
            >
              <Trophy className="h-3.5 w-3.5 text-[#f0c75e]" aria-hidden="true" />
              <span>Kampionët</span>
            </button>

            <Link
              to="/pulsi"
              onClick={() => triggerHaptic('light')}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-2xl bg-white px-4 text-xs font-black text-[#09172b] shadow-sm transition hover:bg-slate-100 active:scale-[0.98]"
            >
              <span>Hap Pulsin e Plotë</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>

      {/* Body: Daily Micro-Missions + Full-Bleed Apple Horizontal Card Track with Arrows & Swipe */}
      <div className="space-y-4 bg-[#F8FAFC] p-4 sm:p-5 dark:bg-slate-900">
        {/* 3 Daily Civic Missions */}
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
          {missions.map((m, idx) => {
            const pct = Math.min(100, Math.round((m.progress / Math.max(1, m.target)) * 100));
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  if (m.id === 'explore_3' || m.id === 'boost_1') navigate('/pulsi');
                  else navigate('/sondazhet');
                }}
                className={cn(
                  'group flex flex-col justify-between gap-2 rounded-2xl border p-3 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm active:scale-[0.99]',
                  m.done
                    ? 'border-emerald-200 bg-emerald-50/80 dark:border-emerald-500/30 dark:bg-emerald-950/25'
                    : 'border-slate-200/80 bg-white hover:border-blue-300 dark:border-white/10 dark:bg-slate-800/70',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    {m.done ? (
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    ) : (
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-slate-900 font-mono text-[10px] font-black text-white dark:bg-blue-600">
                        0{idx + 1}
                      </span>
                    )}
                    <span className="truncate text-xs font-bold text-slate-900 dark:text-white">
                      {m.title}
                    </span>
                  </div>
                  <span
                    className={cn(
                      'shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-black',
                      m.done
                        ? 'bg-emerald-600 text-white'
                        : 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-cyan-300',
                    )}
                  >
                    {m.done ? 'KRYER' : `+${m.xpReward}P`}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
                    <div
                      className={cn(
                        'h-full rounded-full transition-[width] duration-300',
                        m.done ? 'bg-emerald-500' : 'bg-blue-600',
                      )}
                      style={{ width: `${Math.max(m.progress > 0 ? 18 : 6, pct)}%` }}
                    />
                  </div>
                  <span className="font-mono text-[10px] font-bold tabular-nums text-slate-500 dark:text-slate-400">
                    {m.progress}/{m.target}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Apple-Style Horizontal Deck Header + Left/Right Controls */}
        <div>
          <div className="mb-3 flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
              </span>
              <span className="truncate text-xs font-black uppercase tracking-[0.12em] text-slate-800 dark:text-slate-100">
                {activeCity
                  ? `Rrjedha Interaktive · Komuna e ${activeCity} & Kosova`
                  : 'Rrjedha Interaktive · Dëshmi, Votim 1-Klik & 38 Komunat'}
              </span>
              <span className="hidden rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-bold text-slate-600 md:inline-block dark:bg-slate-800 dark:text-slate-300">
                Rrëshqit ose përdor shigjetat · {completedMissionsCount}/3 misione
              </span>
            </div>

            {/* Apple Navigation Controls: Dots + < / > Arrows + View All */}
            <div className="flex shrink-0 items-center gap-2">
              <div className="hidden items-center gap-1 sm:flex" aria-hidden="true">
                {Array.from({ length: pageDots }).map((_, i) => (
                  <span
                    key={i}
                    className={cn(
                      'h-1.5 rounded-full transition-all duration-300',
                      i === scrollPage
                        ? 'w-5 bg-slate-900 dark:bg-white'
                        : 'w-1.5 bg-slate-300 dark:bg-slate-700',
                    )}
                  />
                ))}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => scrollByStep(-1)}
                  disabled={!canScrollLeft}
                  aria-label="Rrëshqit majtas"
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200/90 bg-white text-slate-800 shadow-2xs transition hover:bg-slate-50 active:scale-95 disabled:opacity-35 dark:border-white/15 dark:bg-slate-800 dark:text-white"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollByStep(1)}
                  disabled={!canScrollRight}
                  aria-label="Rrëshqit djathtas"
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200/90 bg-white text-slate-800 shadow-2xs transition hover:bg-slate-50 active:scale-95 disabled:opacity-35 dark:border-white/15 dark:bg-slate-800 dark:text-white"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <Link
                to="/pulsi"
                className="hidden items-center gap-1 text-xs font-black text-blue-600 hover:underline sm:inline-flex dark:text-sky-400"
              >
                <span>Të gjitha</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>

          {/* Touch-Friendly Full-Bleed Horizontal Track (8+ Rich Cards, Zero Blank Gap) */}
          <div className="relative">
            <div
              ref={scrollerRef}
              className="hide-scrollbar -mx-1 flex touch-pan-x snap-x snap-mandatory gap-3.5 overflow-x-auto scroll-smooth px-1 pb-2"
            >
              {/* CARD 1: Municipal Action / First-Voice Card */}
              <Link
                to="/raporto"
                onClick={() => triggerHaptic('light')}
                className="group relative flex min-h-[252px] w-[276px] shrink-0 snap-start flex-col justify-between overflow-hidden rounded-[22px] border border-slate-200/80 bg-[#09172b] p-4 text-white shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md active:scale-[0.98] sm:w-[288px] dark:border-white/10"
              >
                {heroBackdrop && (
                  <img
                    src={heroBackdrop}
                    alt={activeCity || 'Kosova'}
                    loading="lazy"
                    decoding="async"
                    className="absolute inset-0 h-full w-full object-cover opacity-50 transition-transform duration-700 group-hover:scale-105"
                  />
                )}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-[#061120] via-[#061120]/80 to-[#09172b]/30"
                />

                <div className="relative z-10 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-md">
                    <MunicipalityShield name={activeCity || 'Gjithë Kosova'} size="xs" />
                    <span>{activeCity || '38 Komunat'}</span>
                  </span>
                  <span className="rounded-full bg-[#f0c75e] px-2.5 py-0.5 font-mono text-[10px] font-black text-[#09172b]">
                    +15 PIKË
                  </span>
                </div>

                <div className="relative z-10 my-2 space-y-1.5">
                  <p className="text-[10px] font-black uppercase tracking-[0.14em] text-[#f6d982]">
                    Dëshmi nga Terreni
                  </p>
                  <h3 className="text-base font-black leading-snug text-white">
                    {activeCity
                      ? pulseCards.localCount === 0
                        ? `Nis raportimin e parë në Komunën e ${activeCity}`
                        : `Raporto një çështje të re në ${activeCity}`
                      : 'Fotografo dhe raporto në 30 sekonda'}
                  </h3>
                  <p className="text-xs leading-relaxed text-slate-200/90">
                    Rrugë, ndriçim, ujë apo mbeturina — merr kodin unik <span className="font-mono font-bold">ZQ-ID</span> dhe ndiq përgjigjen e komunës.
                  </p>
                </div>

                <span className="relative z-10 inline-flex min-h-10 items-center justify-between rounded-xl bg-white px-3.5 text-xs font-black text-[#09172b] shadow-2xs transition group-hover:bg-blue-50">
                  <span className="inline-flex items-center gap-1.5">
                    <PlusCircle className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                    {activeCity ? `Raporto nga ${activeCity}` : 'Dërgo raportim'}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </Link>

              {/* CARD 2: Interactive 1-Tap Flash Poll Card (Vote RIGHT HERE on Ballina!) */}
              {(() => {
                const chosen = flashVotes[featuredFlashPoll.id];
                return (
                  <article className="relative flex min-h-[252px] w-[286px] shrink-0 snap-start flex-col justify-between overflow-hidden rounded-[22px] border border-slate-200/90 bg-white p-4 text-slate-900 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md sm:w-[300px] dark:border-white/10 dark:bg-slate-800/90 dark:text-white">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-blue-700 dark:bg-blue-500/15 dark:text-sky-300">
                        <Vote className="h-3 w-3" aria-hidden="true" />
                        Pyetja e Ditës · 1-Klik
                      </span>
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-black text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                        {chosen ? 'VOTUAR ✓' : '+8 PIKË'}
                      </span>
                    </div>

                    <h3 className="mt-2 line-clamp-2 text-[14px] font-black leading-snug text-slate-900 dark:text-white">
                      {featuredFlashPoll.question}
                    </h3>

                    <div className="mt-2 space-y-1.5">
                      {featuredFlashPoll.options.slice(0, 3).map((opt) => {
                        const pct = computeFlashOptionShare(featuredFlashPoll, opt.id, chosen);
                        const isMine = chosen === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => handleFlashVote(featuredFlashPoll.id, opt.id)}
                            className={cn(
                              'relative w-full overflow-hidden rounded-xl border px-3 py-2 text-left text-xs font-bold transition active:scale-[0.99]',
                              isMine
                                ? 'border-blue-600 bg-blue-50/70 text-blue-950 dark:border-sky-400 dark:bg-sky-500/15 dark:text-white'
                                : 'border-slate-200/80 bg-slate-50/80 text-slate-800 hover:border-blue-300 dark:border-white/10 dark:bg-slate-900/60 dark:text-slate-200',
                            )}
                          >
                            {chosen && (
                              <span
                                aria-hidden="true"
                                className={cn(
                                  'pointer-events-none absolute inset-y-0 left-0 transition-[width] duration-500 ease-out',
                                  isMine ? 'bg-blue-500/18 dark:bg-sky-400/25' : 'bg-slate-200/70 dark:bg-white/8',
                                )}
                                style={{ width: `${pct}%` }}
                              />
                            )}
                            <span className="relative flex items-center justify-between gap-2">
                              <span className="truncate">{opt.label}</span>
                              {chosen && (
                                <span className="shrink-0 font-mono text-[11px] font-black tabular-nums">
                                  {pct}%
                                </span>
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="mt-2 flex items-center justify-between pt-1 text-[11px]">
                      <span className="font-semibold text-slate-500 dark:text-slate-400">
                        {chosen ? 'Rezultati live qytetar' : 'Prek një opsion për votim'}
                      </span>
                      <Link
                        to="/sondazhet"
                        className="font-black text-blue-600 hover:underline dark:text-sky-400"
                      >
                        Arena e plotë →
                      </Link>
                    </div>
                  </article>
                );
              })()}

              {/* VERIFIED REPORT DISPATCHES (Local + Kosovo Live) */}
              {pulseCards.items.map(({ report, isNationalFallback }) => {
                const muni = report.location?.municipality || 'Prishtinë';
                const photo = report.images?.[0] || getMunicipalityPhoto(muni, 'day');
                const boosted = storage.boostedIds.includes(report.id);
                const count = (report.upvotes || 0) + (boosted ? 1 : 0);
                const progressPct = Math.min(100, Math.round((count / PRIORITY_THRESHOLD) * 100));
                const remaining = Math.max(0, PRIORITY_THRESHOLD - count);
                const openDays = daysSince(report.createdAt);
                const isResolved = report.status === 'Resolved' || report.status === 'Closed';

                return (
                  <article
                    key={report.id}
                    onClick={() => navigate(`/pulsi?report=${encodeURIComponent(report.id)}`)}
                    className="group relative flex min-h-[252px] w-[276px] shrink-0 cursor-pointer snap-start flex-col justify-between overflow-hidden rounded-[22px] border border-slate-200/80 bg-slate-950 p-4 text-white shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md active:scale-[0.98] sm:w-[286px] dark:border-white/10"
                  >
                    {photo && (
                      <img
                        src={photo}
                        alt={report.title}
                        loading="lazy"
                        decoding="async"
                        className="absolute inset-0 h-full w-full object-cover opacity-55 transition-transform duration-700 group-hover:scale-105"
                      />
                    )}
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/80 to-slate-950/25"
                    />

                    <div className="relative z-10 flex items-center justify-between gap-1.5">
                      <span className="inline-flex min-w-0 items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-md">
                        <MunicipalityShield name={muni} size="xs" />
                        <span className="truncate">{muni}</span>
                      </span>
                      <span
                        className={cn(
                          'shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider',
                          report.urgency === 'Kritike'
                            ? 'bg-rose-600 text-white'
                            : isResolved
                              ? 'bg-emerald-600 text-white'
                              : 'bg-blue-600 text-white',
                        )}
                      >
                        {report.urgency === 'Kritike' ? 'Kritike' : statusLabel(report.status)}
                      </span>
                    </div>

                    <div className="relative z-10 mt-6 space-y-2.5">
                      <div>
                        <div className="flex items-center justify-between text-[10px] font-bold text-slate-300">
                          <span className="font-mono text-cyan-300">
                            {isNationalFallback ? 'KOSOVË · LIVE' : report.trackingId || 'DËSHMI PUBLIKE'}
                          </span>
                          {!isResolved && (
                            <span className="inline-flex items-center gap-1 text-amber-300">
                              <Clock className="h-3 w-3" aria-hidden="true" />
                              {openDays}d në pritje
                            </span>
                          )}
                        </div>
                        <h3 className="mt-1 line-clamp-2 text-sm font-black leading-snug text-white">
                          {report.title}
                        </h3>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[10px] font-bold text-slate-300">
                          <span>
                            {remaining === 0
                              ? 'Prioritet i Eskaluar Komunal'
                              : `Edhe ${remaining} mbështetje për eskalim`}
                          </span>
                          <span className="font-mono tabular-nums">
                            {count}/{PRIORITY_THRESHOLD}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                          <div
                            className={cn(
                              'h-full rounded-full transition-[width] duration-300',
                              remaining === 0 ? 'bg-emerald-400' : 'bg-[#f0c75e]',
                            )}
                            style={{ width: `${Math.max(12, progressPct)}%` }}
                          />
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => handleQuickEndorse(e, report)}
                        className={cn(
                          'inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-black transition active:scale-95',
                          boosted
                            ? 'bg-emerald-600 text-white'
                            : 'bg-white text-slate-950 hover:bg-blue-50',
                        )}
                      >
                        <CivicEndorseSeal className="h-4 w-4" active={boosted} />
                        <span>{boosted ? 'Mbështetur ✓' : 'Edhe mua më prek (+5p)'}</span>
                      </button>
                    </div>
                  </article>
                );
              })}

              {/* CARD: 1-on-1 Municipal Rivalry / Accountability Duel Card */}
              {myStanding && rivalStanding && (
                <Link
                  to="/statistikat"
                  onClick={() => triggerHaptic('light')}
                  className="group relative flex min-h-[252px] w-[276px] shrink-0 snap-start flex-col justify-between overflow-hidden rounded-[22px] border border-slate-200/90 bg-white p-4 text-slate-900 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md active:scale-[0.98] sm:w-[288px] dark:border-white/10 dark:bg-slate-800/90 dark:text-white"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                      <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
                      Krahasimi Komunal
                    </span>
                    <span className="font-mono text-[10px] font-bold text-slate-500 dark:text-slate-400">
                      LIVE 2026
                    </span>
                  </div>

                  <div className="my-2 space-y-2.5">
                    <h3 className="text-sm font-black leading-snug text-slate-900 dark:text-white">
                      {myStanding.municipality} përballë {rivalStanding.municipality}
                    </h3>

                    <div className="grid grid-cols-2 gap-2">
                      {[myStanding, rivalStanding].map((st) => (
                        <div
                          key={st.municipality}
                          className="rounded-2xl border border-slate-200/80 bg-slate-50/90 p-2.5 dark:border-white/10 dark:bg-slate-900/60"
                        >
                          <div className="flex items-center gap-1.5">
                            <MunicipalityShield name={st.municipality} size="xs" />
                            <span className="truncate text-xs font-black">{st.municipality}</span>
                          </div>
                          <div className="mt-2 flex items-baseline justify-between">
                            <span className="text-base font-black tabular-nums text-blue-700 dark:text-sky-400">
                              {st.resolutionRate}%
                            </span>
                            <span className="font-mono text-[10px] font-bold text-slate-500">
                              #{st.rank}
                            </span>
                          </div>
                          <span className="block text-[10px] font-medium text-slate-500 dark:text-slate-400">
                            {st.total > 0 ? `${st.resolved}/${st.total} zgjidhur` : 'Gati për matje'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <span className="inline-flex min-h-10 items-center justify-between rounded-xl bg-slate-900 px-3.5 text-xs font-black text-white transition group-hover:bg-blue-700 dark:bg-white dark:text-slate-900">
                    <span>Krahaso 38 komunat</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </Link>
              )}

              {/* CARD: Second Flash Poll OR Official Active Poll so citizens always have 2+ debates */}
              {pulseCards.activePoll ? (
                <Link
                  to="/sondazhet"
                  className="group relative flex min-h-[252px] w-[276px] shrink-0 snap-start flex-col justify-between overflow-hidden rounded-[22px] border border-slate-200/80 bg-gradient-to-br from-[#0b1f3a] via-[#12325e] to-[#0a1b34] p-4 text-white shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md active:scale-[0.98] sm:w-[286px] dark:border-white/10"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-cyan-400/20 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-cyan-200">
                      <Vote className="h-3 w-3" aria-hidden="true" />
                      Sondazh Zyrtar
                    </span>
                    <MunicipalityShield name={pulseCards.activePoll.municipality || 'Gjithë Kosova'} size="xs" />
                  </div>
                  <div className="my-2">
                    <p className="line-clamp-3 text-sm font-black leading-snug text-white">
                      {pulseCards.activePoll.question}
                    </p>
                    <p className="mt-2 text-xs font-medium text-cyan-200/85">
                      {pulseCards.activePoll.totalVotes || 0} vota të verifikuara
                    </p>
                  </div>
                  <span className="inline-flex min-h-10 items-center justify-between rounded-xl bg-white px-3.5 text-xs font-black text-[#0b1f3a]">
                    <span>Shpreh votën</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </Link>
              ) : (
                (() => {
                  const chosen2 = flashVotes[secondFlashPoll.id];
                  return (
                    <article className="relative flex min-h-[252px] w-[280px] shrink-0 snap-start flex-col justify-between overflow-hidden rounded-[22px] border border-slate-200/90 bg-white p-4 text-slate-900 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md sm:w-[292px] dark:border-white/10 dark:bg-slate-800/90 dark:text-white">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                          {secondFlashPoll.kicker}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-black text-slate-700 dark:bg-white/10 dark:text-slate-200">
                          {chosen2 ? 'VOTUAR ✓' : '+8 PIKË'}
                        </span>
                      </div>

                      <h3 className="mt-2 line-clamp-2 text-[14px] font-black leading-snug text-slate-900 dark:text-white">
                        {secondFlashPoll.question}
                      </h3>

                      <div className="mt-2 space-y-1.5">
                        {secondFlashPoll.options.slice(0, 3).map((opt) => {
                          const pct = computeFlashOptionShare(secondFlashPoll, opt.id, chosen2);
                          const isMine = chosen2 === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => handleFlashVote(secondFlashPoll.id, opt.id)}
                              className={cn(
                                'relative w-full overflow-hidden rounded-xl border px-3 py-2 text-left text-xs font-bold transition active:scale-[0.99]',
                                isMine
                                  ? 'border-blue-600 bg-blue-50/70 text-blue-950 dark:border-sky-400 dark:bg-sky-500/15 dark:text-white'
                                  : 'border-slate-200/80 bg-slate-50/80 text-slate-800 hover:border-blue-300 dark:border-white/10 dark:bg-slate-900/60 dark:text-slate-200',
                              )}
                            >
                              {chosen2 && (
                                <span
                                  aria-hidden="true"
                                  className="pointer-events-none absolute inset-y-0 left-0 bg-blue-500/15 transition-[width] duration-500 dark:bg-sky-400/20"
                                  style={{ width: `${pct}%` }}
                                />
                              )}
                              <span className="relative flex items-center justify-between gap-2">
                                <span className="truncate">{opt.label}</span>
                                {chosen2 && (
                                  <span className="shrink-0 font-mono text-[11px] font-black tabular-nums">
                                    {pct}%
                                  </span>
                                )}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="mt-2 flex items-center justify-between pt-1 text-[11px]">
                        <span className="font-semibold text-slate-500 dark:text-slate-400">
                          {secondFlashPoll.category}
                        </span>
                        <Link
                          to="/sondazhet"
                          className="font-black text-blue-600 hover:underline dark:text-sky-400"
                        >
                          8 pyetjet →
                        </Link>
                      </div>
                    </article>
                  );
                })()
              )}

              {/* CARD: Interactive Map Radar Pin Explorer */}
              <Link
                to={activeCity ? `/harta?municipality=${encodeURIComponent(activeCity)}` : '/harta'}
                onClick={() => triggerHaptic('light')}
                className="group relative flex min-h-[252px] w-[272px] shrink-0 snap-start flex-col justify-between overflow-hidden rounded-[22px] border border-slate-200/80 bg-[#081b2e] p-4 text-white shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md active:scale-[0.98] sm:w-[284px] dark:border-white/10"
              >
                {getMunicipalityPhoto(activeCity || 'Prizren', 'day') && (
                  <img
                    src={getMunicipalityPhoto(activeCity || 'Prizren', 'day')}
                    alt="Harta e Kosovës"
                    loading="lazy"
                    decoding="async"
                    className="absolute inset-0 h-full w-full object-cover opacity-38 transition-transform duration-700 group-hover:scale-105"
                  />
                )}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-[#061224] via-[#061224]/82 to-[#0b1f3a]/30"
                />
                <div className="relative z-10 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/20 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-emerald-200">
                    <MapPin className="h-3 w-3" aria-hidden="true" />
                    Harta sipas Lagjes
                  </span>
                  <MunicipalityShield name={activeCity || 'Prizren'} size="xs" />
                </div>
                <div className="relative z-10 my-2 space-y-1.5">
                  <h3 className="text-base font-black leading-snug text-white">
                    Fluturo direkt te lagjja jote në Hartën Live
                  </h3>
                  <p className="text-xs leading-relaxed text-slate-200/90">
                    Zgjidh lagjen, filtro rastet kritike me ngjyra të qarta dhe prek çdo pikë për detaje të menjëhershme.
                  </p>
                </div>
                <span className="relative z-10 inline-flex min-h-10 items-center justify-between rounded-xl border border-white/20 bg-white/12 px-3.5 text-xs font-black text-white backdrop-blur-xs transition group-hover:bg-white group-hover:text-slate-950">
                  <span>Hap Hartën Live</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </Link>

              {/* CARD: Subtle Editorial Native Sponsor / Partner Card (Refined Apple Prestige, Zero Pushiness) */}
              {nativeSponsor ? (
                <a
                  href={nativeSponsor.targetUrl || '/partneret'}
                  target={nativeSponsor.targetUrl && nativeSponsor.targetUrl !== '#' ? '_blank' : undefined}
                  rel="noopener noreferrer sponsored"
                  onClick={() => incrementAdClick(nativeSponsor.id)}
                  className="group relative flex min-h-[252px] w-[272px] shrink-0 snap-start flex-col justify-between overflow-hidden rounded-[22px] border border-slate-200/80 bg-white p-4 text-slate-900 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md sm:w-[284px] dark:border-white/10 dark:bg-slate-800/90 dark:text-white"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:border-white/10 dark:bg-white/10 dark:text-slate-300">
                      Mbështetës Lokal
                    </span>
                    <MunicipalityShield
                      name={nativeSponsor.target === 'Nacionale' ? 'Gjithë Kosova' : nativeSponsor.target || 'Gjithë Kosova'}
                      size="xs"
                    />
                  </div>
                  <div className="my-2 overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-900">
                    <img
                      src={nativeSponsor.mediaUrl}
                      alt={nativeSponsor.title}
                      loading="lazy"
                      decoding="async"
                      className="h-28 w-full object-cover transition duration-500 group-hover:scale-105"
                    />
                  </div>
                  <div>
                    <h3 className="truncate text-sm font-black">{nativeSponsor.title}</h3>
                    <span className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-blue-600 group-hover:underline dark:text-sky-400">
                      Shiko më shumë
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </div>
                </a>
              ) : (
                <Link
                  to="/partneret"
                  onClick={() => triggerHaptic('light')}
                  className="group relative flex min-h-[252px] w-[272px] shrink-0 snap-start flex-col justify-between overflow-hidden rounded-[22px] border border-slate-200/80 bg-gradient-to-b from-white to-slate-50/90 p-4 text-slate-900 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md sm:w-[284px] dark:border-white/10 dark:from-slate-800/90 dark:to-slate-900 dark:text-white"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-white px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:border-white/10 dark:bg-white/8 dark:text-slate-300">
                      <Handshake className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      Partneritet Komunal
                    </span>
                    <MunicipalityShield name={activeCity || 'Gjithë Kosova'} size="xs" />
                  </div>

                  <div className="my-2 space-y-1.5">
                    <h3 className="text-[15px] font-black leading-snug text-slate-900 dark:text-white">
                      Prezantoni biznesin ose nismën tuaj në {activeCity || 'Kosovë'}
                    </h3>
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      Prani e kuruar editoriale për bankat, shërbimet dhe bizneset lokale që mbështesin transparencën qytetare.
                    </p>
                  </div>

                  <span className="inline-flex min-h-10 items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-900 transition group-hover:border-slate-300 group-hover:bg-slate-50 dark:border-white/10 dark:bg-slate-800 dark:text-white">
                    <span>Njihuni me partneritetin</span>
                    <ArrowUpRight className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                  </span>
                </Link>
              )}

              {/* CARD: Lajmëro Redaksinë (Confidential Whistleblower Desk) */}
              <Link
                to="/lajmero"
                onClick={() => triggerHaptic('light')}
                className="group relative flex min-h-[252px] w-[272px] shrink-0 snap-start flex-col justify-between overflow-hidden rounded-[22px] border border-slate-200/80 bg-white p-4 text-slate-900 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md active:scale-[0.98] sm:w-[284px] dark:border-white/10 dark:bg-slate-800/90 dark:text-white"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                    <Megaphone className="h-3 w-3" aria-hidden="true" />
                    Sporteli i Redaksisë
                  </span>
                  <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                </div>

                <div className="my-2 space-y-1.5">
                  <h3 className="text-[15px] font-black leading-snug text-slate-900 dark:text-white">
                    Keni dëshmi për keqpërdorim apo propagandë?
                  </h3>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    Dërgojeni 100% anonimisht te redaksia me pastrim automatik të metadatave dhe kod ndjekjeje <span className="font-mono font-bold">LJ-ID</span>.
                  </p>
                </div>

                <span className="inline-flex min-h-10 items-center justify-between rounded-xl bg-emerald-600 px-3.5 text-xs font-black text-white transition group-hover:bg-emerald-700">
                  <span>Dërgo sinjalizim të sigurt</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </Link>

              {/* CARD: 38 Municipalities Accountability League */}
              <Link
                to="/pulsi?tab=komunat"
                onClick={() => triggerHaptic('light')}
                className="group relative flex min-h-[252px] w-[272px] shrink-0 snap-start flex-col justify-between overflow-hidden rounded-[22px] border border-slate-200/80 bg-gradient-to-b from-[#09172b] to-[#10294a] p-4 text-white shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md active:scale-[0.98] sm:w-[284px] dark:border-white/10"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-200">
                    <Trophy className="h-3 w-3" aria-hidden="true" />
                    Indeksi 38
                  </span>
                  <MunicipalityShield name="Gjithë Kosova" size="xs" />
                </div>

                <div className="my-2 space-y-2">
                  <h3 className="text-[15px] font-black leading-snug text-white">
                    Tabela Live e 38 Komunave të Kosovës
                  </h3>
                  <div className="space-y-1">
                    {league.slice(0, 3).map((row) => (
                      <div
                        key={row.municipality}
                        className="flex items-center justify-between rounded-lg bg-white/8 px-2.5 py-1 text-[11px]"
                      >
                        <span className="flex items-center gap-1.5 font-bold">
                          <span className="font-mono text-[10px] text-[#f6d982]">#{row.rank}</span>
                          <MunicipalityShield name={row.municipality} size="xs" />
                          <span className="truncate">{row.municipality}</span>
                        </span>
                        <span className="font-mono text-[10px] font-black text-cyan-200">
                          {row.resolutionRate}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <span className="inline-flex min-h-10 items-center justify-between rounded-xl border border-white/20 bg-white/10 px-3.5 text-xs font-black text-white transition group-hover:bg-white group-hover:text-[#09172b]">
                  <span>Shiko renditjen e plotë</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
