import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Heart,
  PenSquare,
  Search,
  Share2,
  ShieldCheck,
  Trophy,
  Vote,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import toast from 'react-hot-toast';
import { useStore, type DonationCause } from '../lib/store';
import type { Poll, Report } from '../types';
import { isAcceptedForPublic } from '../lib/publicReportsApi';
import { isSpecificScope, recordMatchesScope, scopeKey } from '../lib/municipalityScope';
import { statusLabel } from '../lib/reportStatus';
import { getMunicipalityPhoto } from '../lib/municipalityPhotos';
import {
  CIVIC_RANKS,
  computeMunicipalityLeague,
  triggerHaptic,
  useCivicPulse,
} from '../lib/civicPulse';
import { MunicipalityShield } from '../components/MunicipalityShield';
import {
  CivicEndorseSeal,
  CivicMedalGlyph,
  CivicRankCrest,
  PulseRadarMark,
} from '../components/CivicIcons';
import ReportDetailModal from '../components/ReportDetailModal';
import AdBanner from '../components/AdBanner';
import { cn } from '../lib/utils';

type PulseTab = 'feed' | 'passport' | 'league';
type FeedFilter = 'all' | 'mine' | 'urgent' | 'polls' | 'resolved';

type DeckItem =
  | { kind: 'report'; id: string; report: Report }
  | { kind: 'poll'; id: string; poll: Poll }
  | { kind: 'cause'; id: string; cause: DonationCause }
  | { kind: 'ad'; id: string; slotIndex: number };

const PRIORITY_THRESHOLD = 10;

export default function CivicPulsePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') === 'komunat'
    ? 'league'
    : searchParams.get('tab') === 'pasaporta'
      ? 'passport'
      : 'feed') as PulseTab;

  const reports = useStore((s) => s.reports || []);
  const polls = useStore((s) => s.polls || []);
  const donationCauses = useStore((s) => s.donationCauses || []);
  const currentUser = useStore((s) => s.currentUser);
  const userMunicipality = useStore((s) => s.userMunicipality);
  const setUserMunicipality = useStore((s) => s.setUserMunicipality);
  const upvoteReport = useStore((s) => s.upvoteReport);

  const scoped = isSpecificScope(userMunicipality);
  const activeCity = scoped ? scopeKey(userMunicipality) : '';

  const [activeTab, setActiveTab] = useState<PulseTab>(initialTab);
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('all');
  const [leagueSearch, setLeagueSearch] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [burstId, setBurstId] = useState<string | null>(null);
  const [votedPolls, setVotedPolls] = useState<Record<string, string>>({});

  const deckRef = useRef<HTMLDivElement | null>(null);
  const lastTapRef = useRef<{ id: string; time: number }>({ id: '', time: 0 });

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

  const publicReports = useMemo(
    () => reports.filter((r) => isAcceptedForPublic(r.status)),
    [reports],
  );

  const league = useMemo(
    () => computeMunicipalityLeague(publicReports),
    [publicReports],
  );

  const filteredLeague = useMemo(() => {
    const q = leagueSearch.trim().toLocaleLowerCase('sq-AL');
    if (!q) return league;
    return league.filter((row) => row.municipality.toLocaleLowerCase('sq-AL').includes(q));
  }, [league, leagueSearch]);

  const deckItems = useMemo<DeckItem[]>(() => {
    const requestedReportId = searchParams.get('report');
    let baseReports = [...publicReports];

    if (feedFilter === 'mine' && activeCity) {
      baseReports = baseReports.filter((r) => recordMatchesScope(r, activeCity));
    } else if (feedFilter === 'urgent') {
      baseReports = baseReports.filter((r) => r.urgency === 'Kritike' || r.urgency === 'E lartë');
    } else if (feedFilter === 'resolved') {
      baseReports = baseReports.filter((r) => r.status === 'Resolved' || r.status === 'Closed');
    }

    baseReports.sort((a, b) => {
      if (requestedReportId) {
        if (a.id === requestedReportId) return -1;
        if (b.id === requestedReportId) return 1;
      }
      const aUrg = a.urgency === 'Kritike' ? 2 : a.urgency === 'E lartë' ? 1 : 0;
      const bUrg = b.urgency === 'Kritike' ? 2 : b.urgency === 'E lartë' ? 1 : 0;
      if (bUrg !== aUrg) return bUrg - aUrg;
      return Date.parse(b.createdAt || '') - Date.parse(a.createdAt || '');
    });

    const activePolls = polls.filter((p) => new Date(p.expiresAt).getTime() > Date.now());
    const activeCauses = donationCauses.filter((c) => c.status === 'approved');

    if (feedFilter === 'polls') {
      return activePolls.map((poll) => ({ kind: 'poll', id: `poll-${poll.id}`, poll }));
    }

    const items: DeckItem[] = [];
    let pollIdx = 0;
    let causeIdx = 0;
    let adSlot = 0;
    const cappedReports = baseReports.slice(0, 24);

    cappedReports.forEach((report, idx) => {
      items.push({ kind: 'report', id: report.id, report });
      if ((idx + 1) % 3 === 0 && pollIdx < activePolls.length) {
        items.push({ kind: 'poll', id: `poll-${activePolls[pollIdx].id}`, poll: activePolls[pollIdx] });
        pollIdx += 1;
      } else if ((idx + 1) % 4 === 0 && adSlot < 2) {
        items.push({ kind: 'ad', id: `pulse-ad-${adSlot}`, slotIndex: adSlot });
        adSlot += 1;
      } else if ((idx + 1) % 5 === 0 && causeIdx < activeCauses.length) {
        items.push({ kind: 'cause', id: `cause-${activeCauses[causeIdx].id}`, cause: activeCauses[causeIdx] });
        causeIdx += 1;
      }
    });

    if (items.length === 0) {
      activePolls.slice(0, 3).forEach((poll) => items.push({ kind: 'poll', id: `poll-${poll.id}`, poll }));
      activeCauses.slice(0, 2).forEach((cause) => items.push({ kind: 'cause', id: `cause-${cause.id}`, cause }));
    }

    return items;
  }, [publicReports, polls, donationCauses, feedFilter, activeCity, searchParams]);

  // Track viewed card in vertical snap deck
  useEffect(() => {
    if (activeTab !== 'feed') return;
    const el = deckRef.current;
    if (!el) return;

    const onScroll = () => {
      const cardH = el.clientHeight || 1;
      const idx = Math.max(0, Math.min(deckItems.length - 1, Math.round(el.scrollTop / cardH)));
      setActiveIndex(idx);
    };

    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [activeTab, deckItems.length]);

  useEffect(() => {
    if (activeTab !== 'feed') return;
    const current = deckItems[activeIndex];
    if (!current || current.kind === 'ad') return;
    act('view', current.id);
  }, [activeTab, activeIndex, deckItems, act]);

  const scrollToIndex = useCallback((nextIdx: number) => {
    const el = deckRef.current;
    if (!el) return;
    const target = el.children[nextIdx] as HTMLElement | undefined;
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const triggerEndorse = useCallback(
    (report: Report) => {
      triggerHaptic('success');
      setBurstId(report.id);
      window.setTimeout(() => {
        setBurstId((cur) => (cur === report.id ? null : cur));
      }, 780);

      const alreadyBoosted = storage.boostedIds.includes(report.id);
      if (!alreadyBoosted && currentUser && currentUser.role !== 'guest') {
        upvoteReport(report.id);
      }
      const res = act('boost', report.id);
      if (res.xpEarned > 0) {
        toast.success(
          res.missionBonusEarned > 0
            ? `Konfirmuar. +${res.xpEarned + res.missionBonusEarned} pikë (3/3 objektiva ditore).`
            : `Çështja u konfirmua. +${res.xpEarned} pikë qytetare.`,
        );
      }
    },
    [storage.boostedIds, currentUser, upvoteReport, act],
  );

  const handleCardTap = (report: Report) => {
    const now = Date.now();
    if (lastTapRef.current.id === report.id && now - lastTapRef.current.time < 320) {
      lastTapRef.current = { id: '', time: 0 };
      triggerEndorse(report);
      return;
    }
    lastTapRef.current = { id: report.id, time: now };
  };

  const handleShare = async (title: string, id: string) => {
    triggerHaptic('light');
    const url = `${window.location.origin}/pulsi?report=${encodeURIComponent(id)}`;
    try {
      if (navigator.share) {
        await navigator.share({ title, text: `${title} — Zëri Qytetarëve`, url });
      } else {
        await navigator.clipboard.writeText(url);
        toast.success('Lidhja u kopjua.');
      }
      act('share', id);
    } catch {
      // User cancelled native share
    }
  };

  const switchTab = (tab: PulseTab) => {
    triggerHaptic('light');
    setActiveTab(tab);
    const next = new URLSearchParams(searchParams);
    if (tab === 'feed') next.delete('tab');
    else next.set('tab', tab === 'league' ? 'komunat' : 'pasaporta');
    setSearchParams(next, { replace: true });
  };

  const selectedReport = selectedReportId ? reports.find((r) => r.id === selectedReportId) : null;

  return (
    <div className="mx-auto w-full max-w-6xl px-3 pb-10 pt-3 sm:px-6 sm:pt-4">
      {/* Institutional Header */}
      <header className="mb-4 overflow-hidden rounded-[22px] border border-slate-200/90 bg-[#0b1f3a] text-white shadow-sm dark:border-white/10">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              to="/"
              aria-label="Kthehu te Ballina"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white transition hover:bg-white/20 active:scale-95"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </Link>
            <MunicipalityShield name={activeCity || 'Gjithë Kosova'} size="sm" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <PulseRadarMark className="h-4 w-4 text-cyan-300" live />
                <h1 className="truncate text-base font-black tracking-tight sm:text-lg">
                  Pulsi Qytetar Live
                </h1>
              </div>
              <p className="truncate text-[11px] font-medium text-slate-300">
                {activeCity ? `Fokus: Komuna e ${activeCity}` : 'Monitorim kombëtar · 38 Komunat e Kosovës'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-2.5 py-1.5 text-xs font-black tabular-nums text-white">
              <CivicRankCrest rankId={rankInfo.current.id} className="h-4 w-4 text-[#f0c75e]" />
              {totalXp} pikë
            </span>
            <Link
              to="/raporto"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-black text-[#0b1f3a] transition hover:bg-blue-50 active:scale-95"
            >
              <PenSquare className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Raporto</span>
            </Link>
          </div>
        </div>

        {/* 3 Mode Switcher Bar */}
        <div className="border-t border-white/10 bg-slate-950/35 px-3 py-2 sm:px-5">
          <div className="grid grid-cols-3 gap-1.5" role="tablist" aria-label="Pamjet e Pulsit Qytetar">
            {([
              { id: 'feed', label: 'Radari Live', count: deckItems.length },
              { id: 'league', label: '38 Komunat', count: 38 },
              { id: 'passport', label: 'Kartela Ime', count: `${completedMissionsCount}/3` },
            ] as const).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => switchTab(tab.id)}
                  className={cn(
                    'flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-black transition',
                    active
                      ? 'bg-white text-[#0b1f3a] shadow-sm'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white',
                  )}
                >
                  <span className="truncate">{tab.label}</span>
                  <span className={cn(
                    'hidden rounded-md px-1.5 py-0.5 font-mono text-[10px] font-black tabular-nums sm:inline',
                    active ? 'bg-slate-100 text-[#0b1f3a]' : 'bg-white/10 text-slate-200',
                  )}>
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* TAB 1: 120HZ VERTICAL SNAP-SCROLL CIVIC RADAR */}
      {activeTab === 'feed' && (
        <div className="space-y-3">
          {/* Quick Filter Rail */}
          <div className="hide-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
            {(
              [
                { id: 'all' as FeedFilter, label: 'Të gjitha' },
                ...(activeCity ? [{ id: 'mine' as FeedFilter, label: activeCity }] : []),
                { id: 'urgent' as FeedFilter, label: 'Urgjente' },
                { id: 'polls' as FeedFilter, label: 'Sondazhe Live' },
                { id: 'resolved' as FeedFilter, label: 'Të Zgjidhura' },
              ] satisfies Array<{ id: FeedFilter; label: string }>
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                data-tap-compact
                onClick={() => {
                  triggerHaptic('light');
                  setFeedFilter(f.id);
                  setActiveIndex(0);
                }}
                className={cn(
                  'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold transition',
                  feedFilter === f.id
                    ? 'border-[#0b1f3a] bg-[#0b1f3a] text-white dark:border-blue-500 dark:bg-blue-600'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 dark:border-white/10 dark:bg-slate-900 dark:text-slate-200',
                )}
              >
                {f.id === 'mine' && activeCity && <MunicipalityShield name={activeCity} size="xs" />}
                <span>{f.label}</span>
              </button>
            ))}
          </div>

          <div className="relative mx-auto max-w-2xl">
            {deckItems.length === 0 ? (
              <div className="rounded-[24px] border border-slate-200 bg-white p-8 text-center dark:border-white/10 dark:bg-slate-900">
                <PulseRadarMark className="mx-auto h-10 w-10 text-blue-700 dark:text-cyan-400" />
                <h2 className="mt-3 text-lg font-black text-slate-900 dark:text-white">
                  Nuk ka çështje në këtë filtër
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Zgjidhni "Të gjitha" ose raportoni një çështje të re nga terreni.
                </p>
                <div className="mt-4 flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFeedFilter('all')}
                    className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-black text-slate-800 dark:border-white/15 dark:text-white"
                  >
                    Shfaq të gjitha
                  </button>
                  <Link
                    to="/raporto"
                    className="rounded-xl bg-[#0b1f3a] px-4 py-2.5 text-xs font-black text-white"
                  >
                    Raporto një problem
                  </Link>
                </div>
              </div>
            ) : (
              <div className="relative">
                {/* Desktop Up/Down Stepper */}
                <div className="absolute -right-14 top-1/2 z-20 hidden -translate-y-1/2 flex-col gap-2 lg:flex">
                  <button
                    type="button"
                    disabled={activeIndex <= 0}
                    onClick={() => scrollToIndex(Math.max(0, activeIndex - 1))}
                    aria-label="Karta e mëparshme"
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-35 dark:border-white/15 dark:bg-slate-900 dark:text-white"
                  >
                    <ChevronUp className="h-5 w-5" />
                  </button>
                  <div className="text-center font-mono text-[11px] font-black tabular-nums text-slate-500">
                    {activeIndex + 1}/{deckItems.length}
                  </div>
                  <button
                    type="button"
                    disabled={activeIndex >= deckItems.length - 1}
                    onClick={() => scrollToIndex(Math.min(deckItems.length - 1, activeIndex + 1))}
                    aria-label="Karta tjetër"
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-35 dark:border-white/15 dark:bg-slate-900 dark:text-white"
                  >
                    <ChevronDown className="h-5 w-5" />
                  </button>
                </div>

                {/* Vertical Snap Deck */}
                <div
                  ref={deckRef}
                  className="pulse-snap-deck hide-scrollbar h-[calc(100dvh-16.5rem)] min-h-[470px] max-h-[680px] overflow-y-auto rounded-[24px] border border-slate-200/80 bg-slate-950 shadow-xl dark:border-white/10"
                >
                  {deckItems.map((item) => {
                    if (item.kind === 'ad') {
                      return (
                        <div
                          key={item.id}
                          className="pulse-snap-card flex h-full w-full flex-col justify-center bg-slate-950 p-5 sm:p-8"
                        >
                          <div className="mb-3 flex items-center justify-between text-xs font-bold text-slate-400">
                            <span className="inline-flex items-center gap-2">
                              <MunicipalityShield name={activeCity || 'Gjithë Kosova'} size="xs" />
                              Partner Zyrtar · {activeCity || 'Gjithë Kosova'}
                            </span>
                            <span className="uppercase tracking-wider">Hapësirë e dedikuar</span>
                          </div>
                          <AdBanner
                            position="inline"
                            slotIndex={item.slotIndex}
                            slotLabel={`Pulsi Live · Pozicioni ${item.slotIndex + 1}`}
                            municipality={activeCity || undefined}
                            className="max-w-none"
                          />
                          <p className="mt-4 text-center text-xs font-semibold text-slate-400">
                            Rrëshqit lart për dëshminë tjetër nga terreni
                          </p>
                        </div>
                      );
                    }

                    if (item.kind === 'poll') {
                      const poll = item.poll;
                      const picked = votedPolls[poll.id];
                      return (
                        <section
                          key={item.id}
                          className="pulse-snap-card relative flex h-full w-full flex-col justify-between overflow-hidden bg-gradient-to-br from-[#0b1f3a] via-[#0f294d] to-[#081529] p-5 text-white sm:p-7"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-black uppercase tracking-wider text-cyan-200">
                              <Vote className="h-3.5 w-3.5" aria-hidden="true" />
                              Sondazh Publik
                            </span>
                            <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-bold text-white">
                              <MunicipalityShield name={poll.municipality || 'Gjithë Kosova'} size="xs" />
                              {poll.municipality || 'Gjithë Kosova'}
                            </span>
                          </div>

                          <div className="my-auto space-y-4 py-4">
                            <h2 className="text-xl font-black leading-tight sm:text-2xl">
                              {poll.question}
                            </h2>
                            <div className="space-y-2">
                              {(poll.options || []).slice(0, 4).map((opt) => {
                                const isChosen = picked === opt.id;
                                const total = Math.max(1, (poll.totalVotes || 0) + (picked ? 1 : 0));
                                const votes = (opt.votes || 0) + (isChosen ? 1 : 0);
                                const pct = Math.round((votes / total) * 100);
                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => {
                                      if (picked) return;
                                      triggerHaptic('success');
                                      setVotedPolls((prev) => ({ ...prev, [poll.id]: opt.id }));
                                      const res = act('poll', poll.id);
                                      toast.success(`Vota u regjistrua. +${res.xpEarned + res.missionBonusEarned} pikë qytetare.`);
                                    }}
                                    className={cn(
                                      'relative w-full overflow-hidden rounded-xl border px-4 py-3 text-left transition active:scale-[0.99]',
                                      isChosen
                                        ? 'border-emerald-400 bg-emerald-500/20'
                                        : 'border-white/15 bg-white/10 hover:bg-white/15',
                                    )}
                                  >
                                    {picked && (
                                      <div
                                        className="absolute inset-y-0 left-0 bg-cyan-400/20 transition-[width] duration-500"
                                        style={{ width: `${pct}%` }}
                                      />
                                    )}
                                    <div className="relative flex items-center justify-between gap-2 text-sm font-bold">
                                      <span>{opt.text}</span>
                                      {picked && <span className="font-mono text-xs font-black tabular-nums">{pct}%</span>}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div className="flex items-center justify-between border-t border-white/10 pt-3">
                            <span className="text-xs font-semibold text-slate-300">
                              {poll.totalVotes || 0} pjesëmarrës të verifikuar
                            </span>
                            <Link
                              to="/sondazhet"
                              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-black text-[#0b1f3a]"
                            >
                              Të gjitha sondazhet
                              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                            </Link>
                          </div>
                        </section>
                      );
                    }

                    if (item.kind === 'cause') {
                      const cause = item.cause;
                      return (
                        <section
                          key={item.id}
                          className="pulse-snap-card relative flex h-full w-full flex-col justify-between overflow-hidden bg-gradient-to-br from-slate-900 via-[#102a4e] to-slate-950 p-5 text-white sm:p-7"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-black uppercase tracking-wider text-white">
                              <Heart className="h-3.5 w-3.5" aria-hidden="true" />
                              Kauzë e Verifikuar
                            </span>
                            <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-bold text-white">
                              <MunicipalityShield name={cause.municipality || 'Gjithë Kosova'} size="xs" />
                              {cause.municipality || 'Kosova'}
                            </span>
                          </div>

                          <div className="my-auto space-y-3 py-4">
                            <h2 className="text-xl font-black leading-tight sm:text-2xl">{cause.title}</h2>
                            <p className="line-clamp-4 text-sm leading-relaxed text-slate-200">
                              {cause.description}
                            </p>
                            {cause.targetAmountEur ? (
                              <div className="rounded-xl border border-white/15 bg-white/10 p-3.5">
                                <div className="flex items-center justify-between text-xs font-black tabular-nums">
                                  <span className="text-slate-300">Synimi i kauzës</span>
                                  <span className="text-emerald-300">€{cause.targetAmountEur.toLocaleString('de-DE')}</span>
                                </div>
                              </div>
                            ) : null}
                          </div>

                          <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-3">
                            <Link
                              to="/donacion"
                              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-white px-4 text-xs font-black text-[#0b1f3a]"
                            >
                              <Heart className="h-4 w-4 text-rose-600" aria-hidden="true" />
                              Mbështet Kauzën
                            </Link>
                          </div>
                        </section>
                      );
                    }

                    // REAL FIELD DISPATCH REPORT CARD
                    const report = item.report;
                    const muni = report.location?.municipality || 'Prishtinë';
                    const photo = report.images?.[0] || getMunicipalityPhoto(muni, 'day');
                    const boosted = storage.boostedIds.includes(report.id);
                    const totalVotes = (report.upvotes || 0) + (boosted ? 1 : 0);
                    const remaining = Math.max(0, PRIORITY_THRESHOLD - totalVotes);
                    const pct = Math.min(100, Math.round((totalVotes / PRIORITY_THRESHOLD) * 100));

                    return (
                      <article
                        key={item.id}
                        onClick={() => handleCardTap(report)}
                        className="pulse-snap-card relative flex h-full w-full select-none flex-col justify-between overflow-hidden bg-slate-950 text-white"
                      >
                        {photo && (
                          <img
                            src={photo}
                            alt={report.title}
                            loading="lazy"
                            decoding="async"
                            className="absolute inset-0 h-full w-full object-cover opacity-60"
                          />
                        )}
                        <div
                          aria-hidden="true"
                          className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/60 to-slate-950/35"
                        />

                        {/* Institutional Civic Endorsement Ripple on Double-Tap */}
                        <AnimatePresence>
                          {burstId === report.id && (
                            <motion.div
                              initial={{ scale: 0.5, opacity: 0 }}
                              animate={{ scale: 1.15, opacity: 1 }}
                              exit={{ scale: 1.45, opacity: 0 }}
                              transition={{ duration: 0.4 }}
                              className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center"
                            >
                              <div className="flex flex-col items-center gap-2 rounded-3xl border border-emerald-400/50 bg-[#0b1f3a]/90 px-6 py-4 text-emerald-300 shadow-2xl">
                                <CivicEndorseSeal className="h-12 w-12" active />
                                <span className="text-xs font-black uppercase tracking-widest text-white">
                                  Konfirmuar
                                </span>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>

                        {/* Top Bar: Official Coat of Arms + Tracking Code + Status */}
                        <div className="relative z-10 flex items-center justify-between gap-2 p-4">
                          <div className="flex min-w-0 items-center gap-2 rounded-xl border border-white/15 bg-slate-950/75 px-3 py-1.5 backdrop-blur-sm">
                            <MunicipalityShield name={muni} size="sm" />
                            <div className="min-w-0 leading-tight">
                              <span className="block truncate text-xs font-black text-white">{muni}</span>
                              <span className="block font-mono text-[10px] font-bold text-slate-300">
                                {report.trackingId || 'RAPORT PUBLIK'}
                              </span>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            {report.urgency === 'Kritike' && (
                              <span className="rounded-lg bg-rose-600 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-white">
                                Kritike
                              </span>
                            )}
                            <span className={cn(
                              'rounded-lg px-2.5 py-1 text-[10px] font-black uppercase tracking-wider',
                              report.status === 'Resolved' || report.status === 'Closed'
                                ? 'bg-emerald-600 text-white'
                                : 'bg-blue-700 text-white',
                            )}>
                              {statusLabel(report.status)}
                            </span>
                          </div>
                        </div>

                        {/* Bottom Dispatch Info + Right-Thumb Action Rail */}
                        <div className="relative z-10 mt-auto flex items-end justify-between gap-3 p-4 pb-5 sm:p-5">
                          <div className="min-w-0 flex-1 space-y-2.5">
                            <h2 className="line-clamp-3 text-lg font-black leading-snug text-white sm:text-2xl">
                              {report.title}
                            </h2>
                            {report.description && (
                              <p className="line-clamp-2 text-xs leading-relaxed text-slate-200 sm:text-sm">
                                {report.description}
                              </p>
                            )}

                            {/* Priority Progress Meter */}
                            <div className="max-w-sm rounded-xl border border-white/15 bg-slate-950/70 p-2.5 backdrop-blur-sm">
                              <div className="flex items-center justify-between text-[11px] font-bold">
                                <span className="inline-flex items-center gap-1.5 text-slate-200">
                                  <ShieldCheck className={cn('h-3.5 w-3.5', remaining === 0 ? 'text-emerald-400' : 'text-[#f0c75e]')} aria-hidden="true" />
                                  {remaining === 0
                                    ? 'Prioritet Komunal i Arritur'
                                    : `Edhe ${remaining} konfirmime për Prioritet Komunal`}
                                </span>
                                <span className="font-mono font-black tabular-nums text-white">{totalVotes}/{PRIORITY_THRESHOLD}</span>
                              </div>
                              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                                <div
                                  className={cn(
                                    'h-full rounded-full transition-[width] duration-300',
                                    remaining === 0 ? 'bg-emerald-400' : 'bg-[#f0c75e]',
                                  )}
                                  style={{ width: `${Math.max(10, pct)}%` }}
                                />
                              </div>
                            </div>

                            <p className="text-[11px] font-semibold text-slate-300">
                              Prek dy herë kudo për ta konfirmuar · Rrëshqit lart për tjetrën
                            </p>
                          </div>

                          {/* Right-Thumb Institutional Action Rail */}
                          <div className="flex shrink-0 flex-col items-center gap-2.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                triggerEndorse(report);
                              }}
                              aria-label="Konfirmo dhe mbështet çështjen"
                              className={cn(
                                'flex h-12 w-12 flex-col items-center justify-center rounded-2xl border shadow-lg transition active:scale-90',
                                boosted
                                  ? 'border-emerald-400 bg-emerald-600 text-white'
                                  : 'border-white/25 bg-white text-[#0b1f3a]',
                              )}
                            >
                              <CivicEndorseSeal className="h-5 w-5" active={boosted} />
                              <span className="font-mono text-[10px] font-black tabular-nums leading-none mt-0.5">{totalVotes}</span>
                            </button>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedReportId(report.id);
                              }}
                              aria-label="Hap dosjen e raportit"
                              className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/20 bg-slate-950/75 text-white backdrop-blur-sm transition active:scale-90"
                            >
                              <ExternalLink className="h-4 w-4" aria-hidden="true" />
                            </button>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleShare(report.title, report.id);
                              }}
                              aria-label="Shpërndaj raportin"
                              className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/20 bg-slate-950/75 text-white backdrop-blur-sm transition active:scale-90"
                            >
                              <Share2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: INDEKSI I 38 KOMUNAVE (LIVE ACCOUNTABILITY CHAMPIONSHIP) */}
      {activeTab === 'league' && (
        <div className="space-y-5">
          {/* Top 3 Podium with Real City Photography + Official Coats of Arms */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {league.slice(0, 3).map((m, idx) => {
              const cityPhoto = getMunicipalityPhoto(m.municipality, 'day');
              return (
                <button
                  key={m.municipality}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setUserMunicipality(m.municipality);
                    toast.success(`Platforma u fokusua në Komunën e ${m.municipality}`);
                  }}
                  className="group relative flex min-h-[190px] flex-col justify-between overflow-hidden rounded-[22px] border border-slate-200/90 bg-slate-950 p-4 text-left text-white shadow-sm transition hover:-translate-y-0.5 dark:border-white/10"
                >
                  {cityPhoto && (
                    <img
                      src={cityPhoto}
                      alt={m.municipality}
                      loading="lazy"
                      decoding="async"
                      className="absolute inset-0 h-full w-full object-cover opacity-45 transition-transform duration-500 group-hover:scale-105"
                    />
                  )}
                  <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/70 to-slate-950/30" />

                  <div className="relative z-10 flex items-center justify-between">
                    <span className={cn(
                      'inline-flex h-8 w-8 items-center justify-center rounded-xl font-mono text-sm font-black',
                      idx === 0
                        ? 'bg-[#c89b3c] text-slate-950'
                        : idx === 1
                          ? 'bg-slate-200 text-slate-900'
                          : 'bg-amber-800 text-white',
                    )}>
                      #{m.rank}
                    </span>
                    <MunicipalityShield name={m.municipality} size="lg" />
                  </div>

                  <div className="relative z-10 mt-6">
                    <h2 className="text-lg font-black tracking-tight text-white">{m.municipality}</h2>
                    <div className="mt-2 grid grid-cols-3 gap-2 rounded-xl border border-white/15 bg-slate-950/70 p-2 text-center backdrop-blur-sm">
                      <div>
                        <span className="block font-mono text-sm font-black tabular-nums text-[#f0c75e]">{m.civicScore}</span>
                        <span className="block text-[10px] font-bold text-slate-300">Indeksi</span>
                      </div>
                      <div>
                        <span className="block font-mono text-sm font-black tabular-nums text-emerald-400">{m.resolutionRate}%</span>
                        <span className="block text-[10px] font-bold text-slate-300">Zgjidhur</span>
                      </div>
                      <div>
                        <span className="block font-mono text-sm font-black tabular-nums text-white">{m.total}</span>
                        <span className="block text-[10px] font-bold text-slate-300">Raporte</span>
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <AdBanner
            position="inline"
            slotIndex={1}
            slotLabel="Indeksi i 38 Komunave · Partner Zyrtar"
            municipality={activeCity || undefined}
            className="max-w-none"
          />

          {/* Full 38 Municipalities Searchable Index */}
          <div className="rounded-[24px] border border-slate-200/90 bg-white p-4 shadow-sm sm:p-5 dark:border-white/10 dark:bg-slate-900">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-black text-slate-900 dark:text-white">
                  Tabela Zyrtare e 38 Komunave të Republikës së Kosovës
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Llogaritur drejtpërdrejt nga raportet publike të pranuara, zgjidhjet dhe konfirmimet qytetare.
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  type="search"
                  value={leagueSearch}
                  onChange={(e) => setLeagueSearch(e.target.value)}
                  placeholder="Kërko komunën..."
                  aria-label="Kërko komunën në renditje"
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs font-bold text-slate-900 outline-none focus:border-blue-500 dark:border-white/10 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-white/5">
              {filteredLeague.map((row) => {
                const isMine = activeCity === row.municipality;
                return (
                  <button
                    key={row.municipality}
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setUserMunicipality(row.municipality);
                      toast.success(`U zgjodh Komuna e ${row.municipality}`);
                    }}
                    className={cn(
                      'flex w-full items-center justify-between gap-3 px-2 py-3 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/60',
                      isMine && 'rounded-xl bg-blue-50/70 dark:bg-blue-950/30',
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="w-7 shrink-0 text-center font-mono text-xs font-black tabular-nums text-slate-500">
                        #{row.rank}
                      </span>
                      <MunicipalityShield name={row.municipality} size="sm" />
                      <div className="min-w-0">
                        <span className="block truncate text-sm font-black text-slate-900 dark:text-white">
                          {row.municipality}
                        </span>
                        <span className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          {row.resolved} zgjidhur · {row.open} aktive · {row.upvotes} konfirmime
                        </span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-3">
                      <div className="hidden w-24 sm:block">
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div
                            className="h-full rounded-full bg-emerald-500"
                            style={{ width: `${row.resolutionRate}%` }}
                          />
                        </div>
                        <span className="mt-0.5 block text-right font-mono text-[10px] font-bold text-slate-500">
                          {row.resolutionRate}% zgjidhje
                        </span>
                      </div>
                      <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs font-black tabular-nums text-slate-900 dark:bg-slate-800 dark:text-white">
                        {row.civicScore}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: KARTELA QYTETARE (OFFICIAL DIGITAL CREDENTIAL) */}
      {activeTab === 'passport' && (
        <div className="space-y-5">
          {/* Official Republic-Style Digital Credential Card */}
          <section className="relative overflow-hidden rounded-[26px] border border-blue-900/40 bg-gradient-to-br from-[#071426] via-[#0b1f3a] to-[#13325c] p-5 text-white shadow-xl sm:p-7">
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute -right-12 -top-12 h-64 w-64 text-white/[0.04]"
              viewBox="0 0 200 200"
              fill="none"
            >
              <circle cx="100" cy="100" r="90" stroke="currentColor" strokeWidth="1.5" />
              <circle cx="100" cy="100" r="65" stroke="currentColor" strokeWidth="1.5" />
              <circle cx="100" cy="100" r="40" stroke="currentColor" strokeWidth="1.5" />
            </svg>

            <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-4">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-[#c89b3c]/40 bg-white/10 text-[#f0c75e]">
                  <CivicRankCrest rankId={rankInfo.current.id} className="h-10 w-10" />
                </div>
                <div>
                  <p className="text-[11px] font-black uppercase tracking-[0.2em] text-[#f0c75e]">
                    Kartela Digjitale Qytetare · Zëri i Qytetarëve
                  </p>
                  <h2 className="mt-1 text-2xl font-black tracking-tight">
                    {rankInfo.current.title}
                  </h2>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-300">
                    <span className="inline-flex items-center gap-1.5">
                      <MunicipalityShield name={activeCity || 'Gjithë Kosova'} size="xs" />
                      {activeCity || 'Gjithë Kosova'}
                    </span>
                    <span>·</span>
                    <span className="font-mono font-bold text-white">{totalXp} pikë</span>
                    <span>·</span>
                    <span>Rekordi: {storage.bestStreak} ditë</span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => window.dispatchEvent(new Event('zeri:open-leaderboard'))}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-white px-4 text-xs font-black text-[#0b1f3a] shadow-sm transition hover:bg-blue-50"
              >
                <Trophy className="h-4 w-4 text-[#c89b3c]" aria-hidden="true" />
                Renditja Kombëtare
              </button>
            </div>

            {/* 7-Day Activity Cadence Strip */}
            <div className="relative mt-6 grid grid-cols-7 gap-2 rounded-2xl border border-white/10 bg-white/5 p-3">
              {weekStrip.map((day) => (
                <div
                  key={day.key}
                  className={cn(
                    'flex flex-col items-center gap-1.5 rounded-xl py-2 text-center',
                    day.active
                      ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/40'
                      : day.isToday
                        ? 'bg-white/10 text-white ring-1 ring-white/25'
                        : 'text-slate-400',
                  )}
                >
                  <span className="text-[10px] font-bold uppercase">{day.label}</span>
                  <span className={cn(
                    'h-2.5 w-2.5 rounded-full',
                    day.active ? 'bg-emerald-400' : day.isToday ? 'bg-[#f0c75e]' : 'bg-white/15',
                  )} />
                </div>
              ))}
            </div>

            {/* Rank Ladder */}
            <div className="relative mt-5 grid grid-cols-2 gap-2 sm:grid-cols-5">
              {CIVIC_RANKS.map((r) => {
                const reached = totalXp >= r.minXp;
                return (
                  <div
                    key={r.id}
                    className={cn(
                      'rounded-xl border p-2.5 text-center',
                      reached
                        ? 'border-[#c89b3c]/50 bg-white/10 text-white'
                        : 'border-white/10 bg-white/[0.03] text-slate-400',
                    )}
                  >
                    <CivicRankCrest rankId={r.id} className={cn('mx-auto h-6 w-6', reached ? 'text-[#f0c75e]' : 'text-slate-500')} />
                    <span className="mt-1 block truncate text-[11px] font-black">{r.title}</span>
                    <span className="block font-mono text-[10px] opacity-75">{r.minXp}+ pikë</span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Daily Objectives & 6 Engraved Civic Seals */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <section className="rounded-[22px] border border-slate-200/90 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-base font-black text-slate-900 dark:text-white">Objektivat e Ditës</h3>
                <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs font-black text-slate-800 dark:bg-slate-800 dark:text-white">
                  {completedMissionsCount} / 3
                </span>
              </div>
              <div className="space-y-2.5">
                {missions.map((m) => (
                  <div
                    key={m.id}
                    className={cn(
                      'flex items-center justify-between gap-3 rounded-xl border p-3',
                      m.done
                        ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/30 dark:bg-emerald-950/25'
                        : 'border-slate-200/80 bg-slate-50/70 dark:border-white/10 dark:bg-slate-800/50',
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <CheckCircle2 className={cn('h-4 w-4 shrink-0', m.done ? 'text-emerald-600' : 'text-slate-400')} aria-hidden="true" />
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-100">{m.title}</span>
                    </div>
                    <span className="shrink-0 font-mono text-xs font-black tabular-nums text-slate-600 dark:text-slate-300">
                      {m.progress}/{m.target}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-[22px] border border-slate-200/90 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-base font-black text-slate-900 dark:text-white">Vulat & Dekoratat Qytetare</h3>
                <Award className="h-4 w-4 text-[#c89b3c]" aria-hidden="true" />
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {badges.map((b) => (
                  <div
                    key={b.id}
                    className={cn(
                      'rounded-xl border p-3 text-center transition',
                      b.unlocked
                        ? 'border-blue-200 bg-blue-50/60 dark:border-blue-500/30 dark:bg-blue-950/30'
                        : 'border-slate-200/70 bg-slate-50/60 opacity-55 dark:border-white/10 dark:bg-slate-800/40',
                    )}
                  >
                    <CivicMedalGlyph
                      badgeId={b.id}
                      className={cn('mx-auto h-6 w-6', b.unlocked ? 'text-blue-700 dark:text-cyan-400' : 'text-slate-400')}
                    />
                    <span className="mt-1.5 block text-xs font-black text-slate-900 dark:text-white">{b.title}</span>
                    <span className="mt-0.5 block text-[11px] leading-tight text-slate-600 dark:text-slate-400">
                      {b.description}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <AdBanner
            position="banner"
            slotIndex={2}
            slotLabel="Kartela Qytetare · Partner Lokal"
            municipality={activeCity || undefined}
            className="max-w-none"
          />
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
