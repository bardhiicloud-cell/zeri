import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Flame,
  Heart,
  PenSquare,
  Share2,
  Sparkles,
  Trophy,
  Vote,
  Zap,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import toast from 'react-hot-toast';
import { useStore, type DonationCause } from '../lib/store';
import type { Poll, Report } from '../types';
import { isAcceptedForPublic } from '../lib/publicReportsApi';
import { isSpecificScope, recordMatchesScope, scopeKey } from '../lib/municipalityScope';
import { statusLabel } from '../lib/reportStatus';
import { getReportTopicLabel } from '../lib/reportTopics';
import { usePageMeta } from '../lib/usePageMeta';
import {
  computeMunicipalityLeague,
  triggerHaptic,
  useCivicPulse,
} from '../lib/civicPulse';
import ReportDetailModal from '../components/ReportDetailModal';
import { MunicipalityShield } from '../components/MunicipalityShield';
import { cn } from '../lib/utils';

type PulseTab = 'feed' | 'passport' | 'league';
type FeedFilter = 'all' | 'local' | 'urgent' | 'resolved';

type DeckItem =
  | { kind: 'report'; id: string; report: Report }
  | { kind: 'poll'; id: string; poll: Poll }
  | { kind: 'donation'; id: string; cause: DonationCause };

export default function CivicPulsePage() {
  usePageMeta(
    'Pulsi Qytetar Live',
    'Shfleto çështjet reale në kohë reale, mbështet raportimet e lagjes, rrit serinë ditore dhe ndiq Garën e 38 Komunave.',
  );

  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedCardId = searchParams.get('card');

  const reports = useStore((s) => s.reports || []);
  const polls = useStore((s) => s.polls || []);
  const donationCauses = useStore((s) => s.donationCauses || []);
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
    badges,
    weekStrip,
    act,
  } = useCivicPulse(currentUser?.points ?? 0, scoped);

  const [tab, setTab] = useState<PulseTab>('feed');
  const [filter, setFilter] = useState<FeedFilter>('all');
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [burstId, setBurstId] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [leagueSearch, setLeagueSearch] = useState('');

  const deckRef = useRef<HTMLDivElement>(null);
  const lastTapRef = useRef<{ id: string; time: number }>({ id: '', time: 0 });

  // Public accepted reports only
  const publicReports = useMemo(
    () => reports.filter((r) => isAcceptedForPublic(r.status)),
    [reports],
  );

  // Build interleaved addictive deck: Reports + Active Polls + Verified Solidarity Causes
  const deckItems = useMemo<DeckItem[]>(() => {
    let base = [...publicReports];
    if (filter === 'local' && activeCity) {
      base = base.filter((r) => recordMatchesScope(r, activeCity));
    } else if (filter === 'urgent') {
      base = base.filter((r) => r.urgency === 'Kritike' || r.urgency === 'E lartë');
    } else if (filter === 'resolved') {
      base = base.filter((r) => r.status === 'Resolved' || r.status === 'Closed');
    }

    base.sort((a, b) => {
      if (requestedCardId) {
        if (a.id === requestedCardId) return -1;
        if (b.id === requestedCardId) return 1;
      }
      const aHasPhoto = Boolean(a.images?.[0] || a.media?.some((m) => m.type === 'image'));
      const bHasPhoto = Boolean(b.images?.[0] || b.media?.some((m) => m.type === 'image'));
      if (aHasPhoto !== bHasPhoto) return bHasPhoto ? 1 : -1;
      return Date.parse(b.createdAt || '') - Date.parse(a.createdAt || '');
    });

    const activePolls = polls.filter((p) => new Date(p.expiresAt).getTime() > Date.now());
    const approvedCauses = donationCauses.filter((c) => c.status === 'approved');

    const mixed: DeckItem[] = [];
    let pollIdx = 0;
    let causeIdx = 0;

    base.slice(0, 40).forEach((rep, idx) => {
      mixed.push({ kind: 'report', id: rep.id, report: rep });
      if ((idx + 1) % 3 === 0 && pollIdx < activePolls.length) {
        const p = activePolls[pollIdx++];
        mixed.push({ kind: 'poll', id: `poll-${p.id}`, poll: p });
      } else if ((idx + 1) % 5 === 0 && causeIdx < approvedCauses.length) {
        const c = approvedCauses[causeIdx++];
        mixed.push({ kind: 'donation', id: `cause-${c.id}`, cause: c });
      }
    });

    if (mixed.length === 0) {
      activePolls.slice(0, 5).forEach((p) => mixed.push({ kind: 'poll', id: `poll-${p.id}`, poll: p }));
      approvedCauses.slice(0, 5).forEach((c) => mixed.push({ kind: 'donation', id: `cause-${c.id}`, cause: c }));
    }
    return mixed;
  }, [publicReports, polls, donationCauses, filter, activeCity, requestedCardId]);

  const league = useMemo(() => computeMunicipalityLeague(publicReports), [publicReports]);
  const filteredLeague = useMemo(() => {
    const q = leagueSearch.trim().toLocaleLowerCase('sq-AL');
    if (!q) return league;
    return league.filter((row) => row.municipality.toLocaleLowerCase('sq-AL').includes(q));
  }, [league, leagueSearch]);

  // Observe visible card in the snap deck to award passive exploration XP & track index
  useEffect(() => {
    if (tab !== 'feed') return;
    const container = deckRef.current;
    if (!container || typeof IntersectionObserver === 'undefined') return;
    const cards = Array.from(container.querySelectorAll<HTMLElement>('[data-pulse-card-id]'));
    if (cards.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            const id = entry.target.getAttribute('data-pulse-card-id') || '';
            const idx = Number(entry.target.getAttribute('data-pulse-index') || '0');
            setActiveIndex(idx);
            if (id) {
              const res = act('view', id);
              if (res.missionBonusEarned > 0) {
                triggerHaptic('success');
                toast.success('🎯 Të 3 Misionet e Ditës u përfunduan! +15 XP Bonus!');
              }
            }
          }
        }
      },
      { root: container, threshold: [0.65] },
    );

    cards.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [tab, deckItems, act]);

  const scrollToCard = useCallback((nextIdx: number) => {
    const container = deckRef.current;
    if (!container) return;
    const target = container.querySelector<HTMLElement>(`[data-pulse-index="${nextIdx}"]`);
    if (target) {
      triggerHaptic('light');
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const triggerBoost = useCallback(
    (report: Report) => {
      triggerHaptic('success');
      setBurstId(report.id);
      window.setTimeout(() => {
        setBurstId((cur) => (cur === report.id ? null : cur));
      }, 850);

      const alreadyBoosted = storage.boostedIds.includes(report.id);
      if (!alreadyBoosted && currentUser && currentUser.role !== 'guest') {
        upvoteReport(report.id);
      }
      const res = act('boost', report.id);
      if (res.xpEarned > 0) {
        toast.success(
          res.missionBonusEarned > 0
            ? `🔥 Mbështetur! +${res.xpEarned + res.missionBonusEarned} XP (Misioni 3/3!)`
            : `🔥 E mbështetët këtë çështje! +${res.xpEarned} XP`,
        );
      }
    },
    [storage.boostedIds, currentUser, upvoteReport, act],
  );

  const handleCardTap = (report: Report) => {
    const now = Date.now();
    if (lastTapRef.current.id === report.id && now - lastTapRef.current.time < 320) {
      lastTapRef.current = { id: '', time: 0 };
      triggerBoost(report);
      return;
    }
    lastTapRef.current = { id: report.id, time: now };
  };

  const handleShareItem = async (title: string, urlPath: string, itemId: string) => {
    triggerHaptic('light');
    const url = `${window.location.origin}${urlPath}`;
    try {
      if (navigator.share) {
        await navigator.share({ title, text: title, url });
      } else {
        await navigator.clipboard.writeText(url);
        toast.success('Lidhja u kopjua!');
      }
      const res = act('share', itemId);
      if (res.xpEarned > 0) {
        toast.success(`+${res.xpEarned} XP për shpërndarjen qytetare!`);
      }
    } catch {
      // User cancelled native share sheet
    }
  };

  const selectedReport = selectedReportId
    ? reports.find((r) => r.id === selectedReportId) ?? null
    : null;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col px-2.5 pt-2 pb-4 sm:px-5 sm:py-4">
      {/* Compact Sticky Top HUD */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white/95 p-2 shadow-xs dark:border-white/10 dark:bg-slate-900/95">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-tap-compact
            onClick={() => navigate('/')}
            aria-label="Kthehu në Ballinë"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 text-slate-700 hover:bg-slate-100 active:scale-95 dark:border-white/10 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          {/* 3-Mode Segmented Pill */}
          <div role="tablist" aria-label="Pamjet e Pulsit Qytetar" className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            {([
              ['feed', 'Rrjedha', Zap],
              ['passport', 'Pasaporta', Award],
              ['league', '38 Komunat', Trophy],
            ] as const).map(([id, label, Icon]) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  data-tap-compact
                  aria-selected={active}
                  onClick={() => {
                    triggerHaptic('light');
                    setTab(id);
                  }}
                  className={cn(
                    'inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-black transition',
                    active
                      ? 'bg-gradient-to-r from-orange-500 to-rose-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white',
                  )}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Live XP + Streak + Missions Ring */}
        <button
          type="button"
          data-tap-compact
          onClick={() => {
            triggerHaptic('light');
            setTab('passport');
          }}
          className="inline-flex h-9 items-center gap-2 rounded-xl border border-orange-200/80 bg-orange-50/80 px-2.5 text-xs font-black text-orange-800 transition active:scale-95 dark:border-orange-500/30 dark:bg-orange-950/40 dark:text-orange-200"
        >
          <span className="inline-flex items-center gap-1">
            <Flame className="h-3.5 w-3.5 text-orange-500" />
            {storage.streakDays}d
          </span>
          <span className="h-3 w-px bg-orange-300/60 dark:bg-orange-500/30" />
          <span className="tabular-nums">{totalXp} XP</span>
          <span className="rounded-md bg-orange-500 px-1.5 py-0.5 text-[10px] text-white tabular-nums">
            {completedMissionsCount}/3
          </span>
        </button>
      </div>

      {/* ===================================================================== */}
      {/* MODE 1: RRJEDHA LIVE (60/120Hz VERTICAL SNAP-SCROLL CIVIC REELS)       */}
      {/* ===================================================================== */}
      {tab === 'feed' && (
        <div className="flex flex-col gap-2">
          {/* Quick Filter Chips */}
          <div className="hide-scrollbar flex items-center justify-between gap-2 overflow-x-auto pb-0.5">
            <div className="flex items-center gap-1.5">
              {([
                ['all', 'Të gjitha'],
                ...(activeCity ? [['local', `📍 ${activeCity}`] as const] : []),
                ['urgent', '⚡ Urgjente'],
                ['resolved', '✓ Të zgjidhura'],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  data-tap-compact
                  onClick={() => {
                    triggerHaptic('light');
                    setFilter(id as FeedFilter);
                    setActiveIndex(0);
                    deckRef.current?.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
                  }}
                  className={cn(
                    'h-8 shrink-0 rounded-full px-3 text-xs font-black transition active:scale-95',
                    filter === id
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                      : 'border border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-slate-900 dark:text-slate-300',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            {deckItems.length > 1 && (
              <span className="shrink-0 pr-1 text-[11px] font-black tabular-nums text-slate-400">
                {Math.min(activeIndex + 1, deckItems.length)} / {deckItems.length}
              </span>
            )}
          </div>

          {deckItems.length === 0 ? (
            <div className="flex min-h-[55dvh] flex-col items-center justify-center rounded-3xl border border-slate-200 bg-white p-8 text-center dark:border-white/10 dark:bg-slate-900">
              <Sparkles className="h-10 w-10 text-orange-500" />
              <h2 className="mt-3 text-lg font-black text-slate-900 dark:text-white">
                Nuk u gjet asnjë çështje për këtë filtër
              </h2>
              <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                Provoni filtrin &ldquo;Të gjitha&rdquo; ose bëhuni i pari që raporton një çështje në lagjen tuaj (+15 XP).
              </p>
              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  onClick={() => setFilter('all')}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-black text-slate-700 dark:border-white/10 dark:text-slate-200"
                >
                  Shiko të gjitha
                </button>
                <Link
                  to="/raporto"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-black text-white"
                >
                  <PenSquare className="h-3.5 w-3.5" /> Raporto tani
                </Link>
              </div>
            </div>
          ) : (
            <div className="relative mx-auto w-full max-w-xl">
              {/* Hardware-accelerated Vertical Snap Deck */}
              <div
                ref={deckRef}
                className="pulse-snap-deck h-[calc(100dvh-13.75rem)] min-h-[420px] max-h-[760px] w-full overflow-y-auto rounded-[28px] bg-slate-950 shadow-2xl md:h-[calc(100dvh-11.5rem)]"
              >
                {deckItems.map((item, idx) => {
                  if (item.kind === 'report') {
                    const rep = item.report;
                    const photo =
                      rep.resolvedImage ||
                      rep.images?.[0] ||
                      rep.media?.find((m) => m.type === 'image')?.url ||
                      '';
                    const boosted = storage.boostedIds.includes(rep.id);
                    const isResolved = rep.status === 'Resolved' || rep.status === 'Closed';
                    const isCritical = rep.urgency === 'Kritike' || rep.urgency === 'E lartë';

                    return (
                      <article
                        key={item.id}
                        data-pulse-card-id={item.id}
                        data-pulse-index={idx}
                        onClick={() => handleCardTap(rep)}
                        className="pulse-snap-card relative flex h-full w-full select-none flex-col justify-between overflow-hidden p-4 text-white sm:p-6"
                      >
                        {/* Background Photo or Rich Civic Gradient */}
                        {photo ? (
                          <>
                            <img
                              src={photo}
                              alt={rep.title}
                              loading={idx < 2 ? 'eager' : 'lazy'}
                              decoding="async"
                              className="pointer-events-none absolute inset-0 h-full w-full object-cover"
                            />
                            <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/75 via-slate-950/25 to-slate-950/95" />
                          </>
                        ) : (
                          <div
                            aria-hidden="true"
                            className={cn(
                              'pointer-events-none absolute inset-0 bg-gradient-to-br',
                              isResolved
                                ? 'from-emerald-900 via-teal-950 to-slate-950'
                                : isCritical
                                  ? 'from-rose-900 via-slate-900 to-slate-950'
                                  : 'from-blue-900 via-indigo-950 to-slate-950',
                            )}
                          />
                        )}

                        {/* Double-tap Flame Burst Animation */}
                        <AnimatePresence>
                          {burstId === rep.id && (
                            <motion.div
                              initial={{ scale: 0.4, opacity: 0 }}
                              animate={{ scale: 1.25, opacity: 1 }}
                              exit={{ scale: 1.6, opacity: 0 }}
                              transition={{ duration: 0.42 }}
                              className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center"
                            >
                              <div className="flex flex-col items-center rounded-3xl bg-black/50 px-6 py-4 backdrop-blur-sm">
                                <Flame className="h-16 w-16 text-orange-400 drop-shadow-[0_0_24px_rgba(251,146,60,0.9)]" />
                                <span className="mt-1 text-xs font-black uppercase tracking-widest text-orange-200">
                                  Mbështetur!
                                </span>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>

                        {/* Top Bar inside Reel Card */}
                        <div className="relative z-10 flex items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-black/55 py-1 pl-1.5 pr-3 text-xs font-black backdrop-blur-sm">
                              <MunicipalityShield name={rep.location?.municipality || 'Prishtinë'} size="sm" />
                              {rep.location?.municipality || 'Kosovë'}
                            </span>
                            <span
                              className={cn(
                                'rounded-full px-2.5 py-1 text-[11px] font-black uppercase tracking-wider',
                                isResolved
                                  ? 'bg-emerald-500 text-white'
                                  : isCritical
                                    ? 'bg-rose-600 text-white'
                                    : 'bg-blue-600/90 text-white',
                              )}
                            >
                              {isResolved ? '✓ E Zgjidhur' : rep.urgency}
                            </span>
                          </div>

                          <span className="rounded-full bg-white/15 px-2.5 py-1 font-mono text-[10px] font-bold text-white/90">
                            {statusLabel(rep.status)}
                          </span>
                        </div>

                        {/* Bottom Content + Right-Thumb Action Rail */}
                        <div className="relative z-10 flex items-end justify-between gap-3">
                          <div className="min-w-0 flex-1 space-y-2 pr-1">
                            <span className="inline-block rounded-lg bg-white/15 px-2 py-0.5 text-[11px] font-bold text-cyan-200">
                              {getReportTopicLabel(rep)}
                            </span>
                            <h2 className="line-clamp-3 text-lg font-black leading-tight tracking-tight sm:text-2xl">
                              {rep.title}
                            </h2>
                            {rep.description && (
                              <p className="line-clamp-3 text-xs leading-relaxed text-slate-200/90 sm:text-sm">
                                {rep.description}
                              </p>
                            )}
                            <p className="text-[11px] font-semibold text-slate-300/80">
                              Prek dy herë kartelën për ta mbështetur · #{rep.trackingId || rep.id.slice(0, 8)}
                            </p>
                          </div>

                          {/* Right Thumb Rail */}
                          <div
                            className="flex shrink-0 flex-col items-center gap-2.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              data-tap-compact
                              onClick={() => triggerBoost(rep)}
                              aria-label="Mbështet çështjen"
                              className="flex flex-col items-center gap-1"
                            >
                              <span
                                className={cn(
                                  'flex h-12 w-12 items-center justify-center rounded-2xl border transition active:scale-90',
                                  boosted
                                    ? 'border-orange-300 bg-gradient-to-br from-orange-500 to-rose-600 text-white shadow-[0_0_20px_rgba(249,115,22,0.65)]'
                                    : 'border-white/25 bg-black/50 text-white hover:bg-black/70',
                                )}
                              >
                                <Flame className="h-5 w-5" />
                              </span>
                              <span className="text-[11px] font-black tabular-nums">
                                {(rep.upvotes || 0) + (boosted ? 1 : 0)}
                              </span>
                            </button>

                            <button
                              type="button"
                              data-tap-compact
                              onClick={() =>
                                void handleShareItem(
                                  rep.title,
                                  `/detailed-registry?report=${encodeURIComponent(rep.id)}`,
                                  rep.id,
                                )
                              }
                              aria-label="Shpërndaje"
                              className="flex flex-col items-center gap-1"
                            >
                              <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/25 bg-black/50 text-white transition active:scale-90">
                                <Share2 className="h-4 w-4" />
                              </span>
                              <span className="text-[10px] font-bold">Ndaj</span>
                            </button>

                            <button
                              type="button"
                              data-tap-compact
                              onClick={() => setSelectedReportId(rep.id)}
                              aria-label="Shiko detajet"
                              className="flex flex-col items-center gap-1"
                            >
                              <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/25 bg-black/50 text-white transition active:scale-90">
                                <ExternalLink className="h-4 w-4" />
                              </span>
                              <span className="text-[10px] font-bold">Detaje</span>
                            </button>

                            <Link
                              to={
                                rep.location?.municipality
                                  ? `/raporto?komuna=${encodeURIComponent(rep.location.municipality)}`
                                  : '/raporto'
                              }
                              aria-label="Raporto problem të ri"
                              className="flex flex-col items-center gap-1"
                            >
                              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-md transition active:scale-90">
                                <PenSquare className="h-4 w-4" />
                              </span>
                              <span className="text-[10px] font-bold">Raporto</span>
                            </Link>
                          </div>
                        </div>
                      </article>
                    );
                  }

                  if (item.kind === 'poll') {
                    const p = item.poll;
                    const totalVotes = (p.options || []).reduce((s, o) => s + (o.votes || 0), 0);
                    return (
                      <article
                        key={item.id}
                        data-pulse-card-id={item.id}
                        data-pulse-index={idx}
                        className="pulse-snap-card relative flex h-full w-full flex-col justify-between overflow-hidden bg-gradient-to-br from-indigo-900 via-blue-950 to-slate-950 p-5 text-white sm:p-7"
                      >
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-black uppercase tracking-wider text-amber-300">
                            <Vote className="h-3.5 w-3.5" /> Sondazh Qytetar Live
                          </span>
                          <span className="rounded-full bg-amber-500/20 px-2.5 py-1 text-xs font-black text-amber-300">
                            +8 XP
                          </span>
                        </div>

                        <div className="my-auto space-y-4">
                          <h2 className="text-xl font-black leading-snug sm:text-2xl">{p.question}</h2>
                          {p.description && (
                            <p className="line-clamp-2 text-xs text-blue-100/85 sm:text-sm">{p.description}</p>
                          )}
                          <div className="space-y-2">
                            {(p.options || []).slice(0, 4).map((opt) => {
                              const pct = totalVotes > 0 ? Math.round(((opt.votes || 0) / totalVotes) * 100) : 0;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => {
                                    triggerHaptic('success');
                                    act('poll', p.id);
                                    navigate('/sondazhet');
                                  }}
                                  className="relative flex min-h-11 w-full items-center justify-between overflow-hidden rounded-xl border border-white/20 bg-white/10 px-3.5 py-2.5 text-left text-xs font-bold transition hover:bg-white/20 active:scale-[0.99]"
                                >
                                  <span
                                    aria-hidden="true"
                                    className="pointer-events-none absolute inset-y-0 left-0 bg-cyan-400/20"
                                    style={{ width: `${pct}%` }}
                                  />
                                  <span className="relative truncate pr-2">{opt.text}</span>
                                  <span className="relative shrink-0 font-mono text-cyan-200">{pct}%</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-xs text-blue-200/80">
                          <span>{totalVotes.toLocaleString('sq-AL')} vota gjithsej</span>
                          <Link
                            to="/sondazhet"
                            onClick={() => act('poll', p.id)}
                            className="font-black text-amber-300 underline"
                          >
                            Hap sondazhin e plotë →
                          </Link>
                        </div>
                      </article>
                    );
                  }

                  const c = item.cause;
                  return (
                    <article
                      key={item.id}
                      data-pulse-card-id={item.id}
                      data-pulse-index={idx}
                      className="pulse-snap-card relative flex h-full w-full flex-col justify-between overflow-hidden bg-gradient-to-br from-rose-950 via-slate-900 to-slate-950 p-5 text-white sm:p-7"
                    >
                      {c.mediaType === 'image' && c.mediaUrl && (
                        <>
                          <img
                            src={c.mediaUrl}
                            alt={c.title}
                            loading="lazy"
                            decoding="async"
                            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-40"
                          />
                          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-rose-950/75 via-slate-950/55 to-slate-950/95" />
                        </>
                      )}

                      <div className="relative z-10 flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/25 px-3 py-1 text-xs font-black uppercase tracking-wider text-rose-200">
                          <Heart className="h-3.5 w-3.5 text-rose-400" /> Solidaritet i Verifikuar
                        </span>
                        {c.municipality && (
                          <span className="rounded-full bg-white/15 px-2.5 py-1 text-xs font-bold">
                            {c.municipality}
                          </span>
                        )}
                      </div>

                      <div className="relative z-10 mt-auto space-y-3">
                        <h2 className="text-xl font-black leading-tight sm:text-2xl">{c.title}</h2>
                        <p className="line-clamp-3 text-xs leading-relaxed text-slate-200 sm:text-sm">
                          {c.description}
                        </p>
                        <div className="flex flex-wrap gap-2 pt-1">
                          <Link
                            to="/donacion"
                            className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 text-xs font-black text-white shadow-lg transition hover:bg-rose-500 active:scale-[0.98]"
                          >
                            <Heart className="h-4 w-4" /> Ndihmo ose shiko rastin
                          </Link>
                          <button
                            type="button"
                            onClick={() => void handleShareItem(c.title, '/donacion', c.id)}
                            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-4 text-xs font-bold text-white"
                          >
                            <Share2 className="h-4 w-4" /> Ndaj
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* Desktop / Quick Up-Down Stepper Pills */}
              {deckItems.length > 1 && (
                <div className="hidden sm:flex flex-col gap-2 absolute -right-14 top-1/2 -translate-y-1/2">
                  <button
                    type="button"
                    disabled={activeIndex <= 0}
                    onClick={() => scrollToCard(Math.max(0, activeIndex - 1))}
                    aria-label="Kartela e mëparshme"
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-md disabled:opacity-35 dark:border-white/10 dark:bg-slate-900 dark:text-white"
                  >
                    <ChevronUp className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    disabled={activeIndex >= deckItems.length - 1}
                    onClick={() => scrollToCard(Math.min(deckItems.length - 1, activeIndex + 1))}
                    aria-label="Kartela tjetër"
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-md disabled:opacity-35 dark:border-white/10 dark:bg-slate-900 dark:text-white"
                  >
                    <ChevronDown className="h-5 w-5" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODE 2: PASAPORTA QYTETARE, SERIA 7-DITORE & MISIONET                  */}
      {/* ===================================================================== */}
      {tab === 'passport' && (
        <div className="space-y-4">
          {/* Hero Passport Card */}
          <section className="relative overflow-hidden rounded-3xl border border-slate-200 bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-950 p-5 text-white shadow-xl sm:p-7 dark:border-white/10">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-4">
                <div
                  className={cn(
                    'flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-3xl shadow-lg ring-2 ring-white/20',
                    rankInfo.current.accent,
                  )}
                >
                  {rankInfo.current.badgeEmoji}
                </div>
                <div>
                  <p className="text-[11px] font-black uppercase tracking-[0.2em] text-cyan-300">
                    Pasaporta Qytetare · Republika e Kosovës
                  </p>
                  <h1 className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">
                    {rankInfo.current.title}
                  </h1>
                  <p className="mt-0.5 text-xs text-blue-200">
                    {currentUser && currentUser.role !== 'guest'
                      ? currentUser.name
                      : 'Profili yt aktiv në këtë telefon (ruhet automatikisht)'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-2xl bg-white/10 p-3 text-center">
                <div>
                  <div className="text-xl font-black tabular-nums text-amber-300">{totalXp}</div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-blue-200">Pikë XP</div>
                </div>
                <div>
                  <div className="text-xl font-black tabular-nums text-orange-400">
                    🔥 {storage.streakDays}
                  </div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-blue-200">Ditë Seri</div>
                </div>
                <div>
                  <div className="text-xl font-black tabular-nums text-emerald-300">
                    {badges.filter((b) => b.unlocked).length}/{badges.length}
                  </div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-blue-200">Medalje</div>
                </div>
              </div>
            </div>

            <div className="mt-5">
              <div className="mb-1.5 flex items-center justify-between text-xs font-bold">
                <span className="text-cyan-200">Progresi i Gradës</span>
                <span>
                  {rankInfo.next
                    ? `Edhe ${rankInfo.xpToNext} XP deri te "${rankInfo.next.title}" ${rankInfo.next.badgeEmoji}`
                    : 'Grada më e lartë qytetare!'}
                </span>
              </div>
              <div className="h-3 w-full overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-blue-400 to-emerald-400 transition-all duration-500"
                  style={{ width: `${Math.max(6, rankInfo.progressPct)}%` }}
                />
              </div>
            </div>

            {/* 7-Day Streak Calendar */}
            <div className="mt-5 grid grid-cols-7 gap-1.5">
              {weekStrip.map((day) => (
                <div
                  key={day.key}
                  className={cn(
                    'flex flex-col items-center rounded-xl border py-2 text-xs font-black',
                    day.active
                      ? 'border-orange-400/60 bg-orange-500/25 text-orange-200'
                      : day.isToday
                        ? 'border-white/30 bg-white/10 text-white'
                        : 'border-white/10 bg-white/5 text-slate-400',
                  )}
                >
                  <span className="text-[10px] uppercase">{day.label}</span>
                  <span className="mt-1 text-sm">{day.active ? '🔥' : day.isToday ? '•' : '—'}</span>
                </div>
              ))}
            </div>
          </section>

          {/* Daily Missions */}
          <section className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-base font-black text-slate-900 dark:text-white">
                  Misionet e Ditës (+15 XP Bonus për 3/3)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Rifreskohen çdo ditë për ta mbajtur serinë tuaj aktive.
                </p>
              </div>
              <span className="rounded-full bg-orange-100 px-3 py-1 text-xs font-black text-orange-700 dark:bg-orange-500/20 dark:text-orange-300">
                {completedMissionsCount} / 3 Kryer
              </span>
            </div>

            <div className="space-y-2.5">
              {missions.map((m) => (
                <div
                  key={m.id}
                  className={cn(
                    'flex items-center justify-between gap-3 rounded-2xl border p-3.5',
                    m.done
                      ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/30 dark:bg-emerald-950/25'
                      : 'border-slate-200/80 bg-slate-50 dark:border-white/10 dark:bg-slate-800/60',
                  )}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {m.done ? (
                      <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Zap className="h-5 w-5 shrink-0 text-orange-500" />
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900 dark:text-white">{m.title}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Progresi: {m.progress}/{m.target} · Shpërblimi +{m.xpReward} XP
                      </p>
                    </div>
                  </div>
                  {!m.done && (
                    <button
                      type="button"
                      data-tap-compact
                      onClick={() => setTab('feed')}
                      className="shrink-0 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-black text-white"
                    >
                      Kryej →
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Badges Grid + Global Leaderboard Button */}
          <section className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-black text-slate-900 dark:text-white">Medaljet Qytetare</h2>
              <button
                type="button"
                onClick={() => window.dispatchEvent(new Event('zeri:open-leaderboard'))}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-black text-white shadow-xs transition hover:bg-amber-600 active:scale-95"
              >
                <Trophy className="h-3.5 w-3.5" /> Tabela Kombëtare e Liderëve
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {badges.map((b) => (
                <div
                  key={b.id}
                  className={cn(
                    'rounded-2xl border p-3.5 transition',
                    b.unlocked
                      ? 'border-blue-200 bg-blue-50/60 dark:border-blue-500/30 dark:bg-blue-950/30'
                      : 'border-slate-200/70 bg-slate-50/60 opacity-55 grayscale dark:border-white/10 dark:bg-slate-800/40',
                  )}
                >
                  <div className="text-2xl">{b.emoji}</div>
                  <p className="mt-1.5 text-xs font-black text-slate-900 dark:text-white">{b.title}</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-600 dark:text-slate-400">
                    {b.description}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODE 3: GARA LIVE E 38 KOMUNAVE TË KOSOVËS                             */}
      {/* ===================================================================== */}
      {tab === 'league' && (
        <div className="space-y-4">
          <section className="rounded-3xl border border-slate-200 bg-gradient-to-br from-amber-500 via-orange-600 to-rose-700 p-5 text-white shadow-lg sm:p-6 dark:border-white/10">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[11px] font-black uppercase tracking-[0.2em] text-amber-100">
                  Liga Qytetare në Kohë Reale
                </p>
                <h1 className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">
                  Gara e 38 Komunave të Kosovës
                </h1>
                <p className="mt-1 max-w-xl text-xs text-amber-50/90 sm:text-sm">
                  Renditja llogaritet drejtpërdrejt nga çështjet e zgjidhura (+15p), raportimet publike (+4p) dhe mbështetjet e qytetarëve (+2p).
                </p>
              </div>
              <Link
                to={activeCity ? `/raporto?komuna=${encodeURIComponent(activeCity)}` : '/raporto'}
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-4 text-xs font-black text-rose-700 shadow-md transition active:scale-95"
              >
                <PenSquare className="h-4 w-4" />
                {activeCity ? `Ngrite ${activeCity}` : 'Raporto për komunën tënde'}
              </Link>
            </div>
          </section>

          <div className="rounded-3xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900 sm:p-5">
            <input
              type="search"
              value={leagueSearch}
              onChange={(e) => setLeagueSearch(e.target.value)}
              placeholder="Kërko komunën tënde në tabelë..."
              aria-label="Kërko komunën në ligë"
              className="mb-3 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-orange-500 dark:border-white/10 dark:bg-slate-950 dark:text-white"
            />

            <div className="space-y-2">
              {filteredLeague.map((row) => {
                const isMine = activeCity && row.municipality === activeCity;
                const medal = row.rank === 1 ? '🥇' : row.rank === 2 ? '🥈' : row.rank === 3 ? '🥉' : `#${row.rank}`;
                return (
                  <div
                    key={row.municipality}
                    className={cn(
                      'flex items-center justify-between gap-3 rounded-2xl border p-3 transition',
                      isMine
                        ? 'border-orange-400 bg-orange-50/70 dark:border-orange-500/50 dark:bg-orange-950/30'
                        : 'border-slate-200/70 bg-slate-50/70 dark:border-white/10 dark:bg-slate-800/60',
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="w-8 shrink-0 text-center font-mono text-sm font-black text-slate-700 dark:text-slate-200">
                        {medal}
                      </span>
                      <MunicipalityShield name={row.municipality} size="sm" />
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 truncate text-sm font-black text-slate-900 dark:text-white">
                          <span>{row.municipality}</span>
                          {isMine && (
                            <span className="rounded-full bg-orange-500 px-2 py-0.5 text-[10px] font-black text-white">
                              Komuna jote
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          {row.total} raporte · {row.resolved} të zgjidhura ({row.resolutionRate}%) · 🔥 {row.upvotes}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <div className="font-mono text-sm font-black text-orange-600 dark:text-orange-400">
                        {row.civicScore} pikë
                      </div>
                      <Link
                        to={`/detailed-registry?komuna=${encodeURIComponent(row.municipality)}`}
                        className="text-[11px] font-bold text-blue-600 hover:underline dark:text-cyan-400"
                      >
                        Shiko →
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {selectedReport && (
        <ReportDetailModal
          report={selectedReport}
          onClose={() => setSelectedReportId(null)}
        />
      )}
    </div>
  );
}
