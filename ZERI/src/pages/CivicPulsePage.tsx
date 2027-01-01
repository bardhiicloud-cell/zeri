import React, { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Building2,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Layers,
  MapPin,
  PenSquare,
  Search,
  Share2,
  ShieldCheck,
  Vote,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import toast from 'react-hot-toast';
import { useStore } from '../lib/store';
import type { Report } from '../types';
import { isAcceptedForPublic } from '../lib/publicReportsApi';
import { ALL_SCOPE, isSpecificScope, recordMatchesScope, scopeKey } from '../lib/municipalityScope';
import { statusLabel } from '../lib/reportStatus';
import { getMunicipalityPhoto } from '../lib/municipalityPhotos';
import { computeMunicipalityLeague, triggerHaptic, useCivicPulse } from '../lib/civicPulse';
import {
  CIVIC_FLASH_POLLS,
  computeFlashOptionShare,
  useCivicFlashVotes,
} from '../lib/civicFlashPolls';
import { KOSOVO_MUNICIPALITIES } from '../lib/constants';
import { MunicipalityShield } from '../components/MunicipalityShield';
import { CivicEndorseSeal, PulseRadarMark } from '../components/CivicIcons';
import ReportDetailModal from '../components/ReportDetailModal';
import AdBanner from '../components/AdBanner';
import { cn } from '../lib/utils';

type PulseTab = 'feed' | 'polls' | 'league';
type FeedFilter = 'all' | 'mine' | 'urgent' | 'resolved';
type FeedSort = 'urgent' | 'recent' | 'supported';

const PRIORITY_THRESHOLD = 10;

function parseTabParam(raw: string | null): PulseTab {
  if (raw === 'komunat' || raw === 'league') return 'league';
  if (raw === 'sondazhe' || raw === 'polls') return 'polls';
  return 'feed';
}

export default function CivicPulsePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<PulseTab>(() => parseTabParam(searchParams.get('tab')));
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('all');
  const [feedSort, setFeedSort] = useState<FeedSort>('urgent');
  const [leagueSearch, setLeagueSearch] = useState('');
  const [pollViewMode, setPollViewMode] = useState<'focus' | 'grid'>('focus');
  const [pollCategory, setPollCategory] = useState<string>('Të gjitha');
  const [pollIndex, setPollIndex] = useState<number>(0);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(searchParams.get('report'));

  const reports = useStore((s) => s.reports || []);
  const polls = useStore((s) => s.polls || []);
  const currentUser = useStore((s) => s.currentUser);
  const userMunicipality = useStore((s) => s.userMunicipality);
  const setUserMunicipality = useStore((s) => s.setUserMunicipality);
  const upvoteReport = useStore((s) => s.upvoteReport);

  const scoped = isSpecificScope(userMunicipality);
  const activeCity = scoped ? scopeKey(userMunicipality) : '';

  const { storage, act } = useCivicPulse(currentUser?.points ?? 0, scoped);
  const { votes: flashVotes, votedCount: flashVotedCount, castFlashVote } = useCivicFlashVotes();

  const publicReports = useMemo(
    () => reports.filter((r) => isAcceptedForPublic(r.status)),
    [reports],
  );

  const league = useMemo(() => computeMunicipalityLeague(publicReports), [publicReports]);

  const filteredLeague = useMemo(() => {
    const q = leagueSearch.trim().toLocaleLowerCase('sq-AL');
    if (!q) return league;
    return league.filter((row) => row.municipality.toLocaleLowerCase('sq-AL').includes(q));
  }, [league, leagueSearch]);

  const feedSummary = useMemo(() => {
    const scopedBase = activeCity
      ? publicReports.filter((r) => recordMatchesScope(r, activeCity))
      : publicReports;
    const urgent = scopedBase.filter((r) => r.urgency === 'Kritike' || r.urgency === 'E lartë').length;
    const resolved = scopedBase.filter((r) => r.status === 'Resolved' || r.status === 'Closed').length;
    return { total: scopedBase.length, urgent, resolved };
  }, [publicReports, activeCity]);

  const filteredReports = useMemo(() => {
    let list = [...publicReports];
    if (feedFilter === 'mine' && activeCity) {
      list = list.filter((r) => recordMatchesScope(r, activeCity));
    } else if (feedFilter === 'urgent') {
      list = list.filter((r) => r.urgency === 'Kritike' || r.urgency === 'E lartë');
    } else if (feedFilter === 'resolved') {
      list = list.filter((r) => r.status === 'Resolved' || r.status === 'Closed');
    }
    list.sort((a, b) => {
      if (feedSort === 'supported') {
        return (b.upvotes || 0) - (a.upvotes || 0) || Date.parse(b.createdAt || '') - Date.parse(a.createdAt || '');
      }
      if (feedSort === 'recent') {
        return Date.parse(b.createdAt || '') - Date.parse(a.createdAt || '');
      }
      const aUrg = a.urgency === 'Kritike' ? 2 : a.urgency === 'E lartë' ? 1 : 0;
      const bUrg = b.urgency === 'Kritike' ? 2 : b.urgency === 'E lartë' ? 1 : 0;
      if (bUrg !== aUrg) return bUrg - aUrg;
      return Date.parse(b.createdAt || '') - Date.parse(a.createdAt || '');
    });
    return list;
  }, [publicReports, feedFilter, feedSort, activeCity]);

  const activeOfficialPolls = useMemo(
    () => polls.filter((p) => new Date(p.expiresAt).getTime() > Date.now()),
    [polls],
  );

  const pollCategories = useMemo(
    () => ['Të gjitha', ...Array.from(new Set(CIVIC_FLASH_POLLS.map((p) => p.category)))],
    [],
  );

  const visibleFlashPolls = useMemo(
    () =>
      pollCategory === 'Të gjitha'
        ? CIVIC_FLASH_POLLS
        : CIVIC_FLASH_POLLS.filter((p) => p.category === pollCategory),
    [pollCategory],
  );

  const safePollIndex = Math.min(pollIndex, Math.max(0, visibleFlashPolls.length - 1));
  const currentPoll = visibleFlashPolls[safePollIndex] ?? CIVIC_FLASH_POLLS[0];

  const switchTab = (tab: PulseTab) => {
    triggerHaptic('light');
    setActiveTab(tab);
    const next = new URLSearchParams(searchParams);
    if (tab === 'feed') next.delete('tab');
    else if (tab === 'polls') next.set('tab', 'sondazhe');
    else next.set('tab', 'komunat');
    setSearchParams(next, { replace: true });
  };

  const handleToggleMunicipalityFocus = (municipality: string) => {
    triggerHaptic('light');
    if (activeCity === municipality) {
      setUserMunicipality(ALL_SCOPE);
      toast.success('Fokusimi u hoq — po shfaqet Gjithë Kosova (38 komuna).');
    } else {
      setUserMunicipality(municipality);
      toast.success(`Komuna aktive u caktua: ${municipality}`);
    }
  };

  const handleEndorse = (report: Report) => {
    triggerHaptic('success');
    const already = storage.boostedIds.includes(report.id);
    if (!already && currentUser && currentUser.role !== 'guest') {
      upvoteReport(report.id);
    }
    act('boost', report.id);
    toast.success(already ? 'E keni mbështetur tashmë këtë çështje.' : 'Mbështetja juaj u regjistrua.');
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
    } catch {
      /* user cancelled share */
    }
  };

  const selectedReport = selectedReportId ? reports.find((r) => r.id === selectedReportId) : null;
  const barometerProgressPct = Math.round((flashVotedCount / Math.max(1, CIVIC_FLASH_POLLS.length)) * 100);

  return (
    <div className="page-shell mx-auto w-full max-w-6xl space-y-6 px-4 pb-20 pt-4 sm:px-6 lg:px-8">
      {/* Light Institutional Header — Clean Zëri Qytetarëve Identity */}
      <header className="overflow-hidden rounded-[26px] border border-slate-200/85 bg-white shadow-[0_10px_32px_-16px_rgba(15,23,42,0.1)] dark:border-white/10 dark:bg-slate-900">
        <div className="bg-gradient-to-r from-blue-50/75 via-white to-slate-50/70 p-5 sm:p-6 dark:from-slate-900 dark:via-slate-900 dark:to-blue-950/25">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-3.5">
              <Link
                to="/"
                aria-label="Kthehu te Ballina"
                className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200/90 bg-white text-slate-700 shadow-2xs transition hover:border-blue-300 hover:text-blue-700 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </Link>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-[0.14em] text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                    <PulseRadarMark className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-300" live />
                    Pulsi Qytetar Live
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">
                    <MunicipalityShield name={activeCity || 'Gjithë Kosova'} size="xs" />
                    <span>{activeCity ? `Komuna e ${activeCity}` : '38 Komunat e Kosovës'}</span>
                  </span>
                  {activeCity && (
                    <button
                      type="button"
                      onClick={() => handleToggleMunicipalityFocus(activeCity)}
                      className="inline-flex min-h-6 items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-bold text-slate-600 transition hover:border-rose-300 hover:text-rose-700 dark:border-white/15 dark:bg-slate-800 dark:text-slate-300"
                    >
                      <span>Hiq fokusimin</span>
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  )}
                </div>
                <h1 className="mt-1.5 text-xl font-black tracking-tight text-slate-900 sm:text-2xl dark:text-white">
                  Qendra e Monitorimit dhe Opinionit Qytetar
                </h1>
                <p className="mt-1 max-w-2xl text-xs sm:text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  Ndiq çështjet e verifikuara në terren, shpreh qëndrimin tënd në Barometrin e Ditës me 1 klik dhe krahaso transparencën e 38 komunave.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
              <select
                aria-label="Zgjidh komunën"
                value={activeCity}
                onChange={(e) => {
                  const next = e.target.value;
                  setUserMunicipality(next || ALL_SCOPE);
                  toast.success(next ? `Fokus: Komuna e ${next}` : 'Fokus: Gjithë Kosova (38)');
                }}
                className="min-h-10 rounded-xl border border-slate-200/90 bg-white px-3 text-xs font-bold text-slate-800 outline-none transition focus:border-blue-500 dark:border-white/15 dark:bg-slate-800 dark:text-white"
              >
                <option value="">Gjithë Kosova (38)</option>
                {KOSOVO_MUNICIPALITIES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>

              <Link
                to={activeCity ? `/raporto?komuna=${encodeURIComponent(activeCity)}` : '/raporto'}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-blue-600 px-4 text-xs font-black text-white shadow-xs transition hover:bg-blue-700 active:scale-[0.98]"
              >
                <PenSquare className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Raporto Problem</span>
              </Link>
            </div>
          </div>
        </div>

        {/* 3 Clear Mobile-Safe Navigation Tabs */}
        <div className="border-t border-slate-100 bg-slate-50/70 px-3 py-2.5 sm:px-6 dark:border-white/10 dark:bg-slate-800/50">
          <div className="hide-scrollbar flex items-center gap-1.5 overflow-x-auto sm:grid sm:grid-cols-3 sm:gap-2" role="tablist" aria-label="Seksionet e Pulsit Qytetar">
            {([
              {
                id: 'feed' as PulseTab,
                label: 'Raportet Live',
                badge: publicReports.length,
                icon: Layers,
              },
              {
                id: 'polls' as PulseTab,
                label: 'Votime 1-Klik',
                badge: CIVIC_FLASH_POLLS.length + activeOfficialPolls.length,
                icon: Vote,
              },
              {
                id: 'league' as PulseTab,
                label: 'Renditja 38',
                badge: 38,
                icon: BarChart3,
              },
            ]).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => switchTab(tab.id)}
                  className={cn(
                    'flex min-h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-xs font-extrabold transition',
                    active
                      ? 'bg-white text-slate-950 shadow-xs ring-1 ring-slate-200/80 dark:bg-slate-900 dark:text-white dark:ring-white/10'
                      : 'text-slate-600 hover:bg-white/60 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/5',
                  )}
                >
                  <Icon className={cn('h-3.5 w-3.5 shrink-0', active ? 'text-blue-600 dark:text-cyan-400' : '')} aria-hidden="true" />
                  <span>{tab.label}</span>
                  <span className="rounded-full bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-black text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {tab.badge}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* TAB 1: RRJEDHA LIVE (Professional Editorial Stream) */}
      {activeTab === 'feed' && (
        <section aria-label="Rrjedha e raportimeve publike" className="space-y-4">
          {/* Compact Live Status & Sort Bar */}
          <div className="grid grid-cols-3 gap-2.5">
            {[
              { label: 'Çështje Publike', value: feedSummary.total, tone: 'text-blue-700 dark:text-cyan-300' },
              { label: 'Prioritet i Lartë', value: feedSummary.urgent, tone: 'text-rose-700 dark:text-rose-300' },
              { label: 'Të Zgjidhura', value: feedSummary.resolved, tone: 'text-emerald-700 dark:text-emerald-300' },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-2xs dark:border-white/10 dark:bg-slate-900"
              >
                <span className={cn('block text-lg font-black tabular-nums leading-none sm:text-xl', item.tone)}>
                  {item.value}
                </span>
                <span className="mt-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {item.label}
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-white/10 dark:bg-slate-900">
            <div className="hide-scrollbar flex items-center gap-1.5 overflow-x-auto">
              {(
                [
                  { id: 'all' as FeedFilter, label: 'Të gjitha' },
                  ...(activeCity ? [{ id: 'mine' as FeedFilter, label: activeCity }] : []),
                  { id: 'urgent' as FeedFilter, label: 'Urgjente' },
                  { id: 'resolved' as FeedFilter, label: 'Të zgjidhura' },
                ] satisfies Array<{ id: FeedFilter; label: string }>
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFeedFilter(f.id)}
                  className={cn(
                    'min-h-8 shrink-0 rounded-full px-3.5 text-xs font-bold transition',
                    feedFilter === f.id
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-slate-800 dark:text-slate-300',
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Rendit:</span>
              <select
                aria-label="Rendit raportimet"
                value={feedSort}
                onChange={(e) => setFeedSort(e.target.value as FeedSort)}
                className="min-h-8 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-bold text-slate-800 outline-none focus:border-blue-500 dark:border-white/10 dark:bg-slate-800 dark:text-white"
              >
                <option value="urgent">Më urgjentet</option>
                <option value="recent">Më të rejat</option>
                <option value="supported">Më të mbështeturat</option>
              </select>
            </div>
          </div>

          {filteredReports.length === 0 ? (
            <div className="rounded-[26px] border border-slate-200/85 bg-white p-7 text-center shadow-2xs dark:border-white/10 dark:bg-slate-900 sm:p-10">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-cyan-400">
                <ShieldCheck className="h-6 w-6" aria-hidden="true" />
              </div>
              <h3 className="mt-3.5 text-lg font-black text-slate-900 dark:text-white">
                {feedFilter === 'all'
                  ? 'Nuk ka ende çështje publike të publikuara'
                  : 'Nuk u gjetën çështje në këtë filtër'}
              </h3>
              <p className="mx-auto mt-1.5 max-w-lg text-xs sm:text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Çdo raportim i miratuar shfaqet këtu me fotografi, lokacion në hartë, pëlqime, komente dhe shpërndarje. Ndërkohë mund të raportosh një rast të ri ose të votosh me 1 klik.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                {feedFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setFeedFilter('all')}
                    className="inline-flex min-h-10 items-center rounded-xl border border-slate-200 px-4 text-xs font-extrabold text-slate-800 hover:bg-slate-50 dark:border-white/15 dark:text-white"
                  >
                    Shfaq të gjitha
                  </button>
                )}
                <Link
                  to={activeCity ? `/raporto?komuna=${encodeURIComponent(activeCity)}` : '/raporto'}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-blue-600 px-4 text-xs font-black text-white hover:bg-blue-700"
                >
                  <PenSquare className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Raporto një problem</span>
                </Link>
                <button
                  type="button"
                  onClick={() => switchTab('polls')}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 text-xs font-extrabold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                >
                  <Vote className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Hap Barometrin e Ditës</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {filteredReports.map((report) => {
                const muni = report.location?.municipality || 'Kosovë';
                const cover = report.images?.[0] || getMunicipalityPhoto(muni, 'day');
                const boosted = storage.boostedIds.includes(report.id);
                const supportCount = (report.upvotes || 0) + (boosted ? 1 : 0);
                const progressPct = Math.min(100, Math.round((supportCount / PRIORITY_THRESHOLD) * 100));
                const daysOpen = report.createdAt
                  ? Math.max(1, Math.floor((Date.now() - Date.parse(report.createdAt)) / 86_400_000))
                  : null;
                const isResolved = report.status === 'Resolved' || report.status === 'Closed';

                return (
                  <article
                    key={report.id}
                    className="group flex flex-col justify-between overflow-hidden rounded-[24px] border border-slate-200/85 bg-white shadow-2xs transition hover:-translate-y-0.5 hover:shadow-md dark:border-white/10 dark:bg-slate-900"
                  >
                    <div>
                      <div className="relative aspect-[16/9] overflow-hidden bg-slate-100 dark:bg-slate-800">
                        {cover && (
                          <img
                            src={cover}
                            alt={report.title}
                            loading="lazy"
                            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                          />
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/65 via-transparent to-transparent" />
                        <div className="absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-0.5 text-[11px] font-extrabold text-slate-900 shadow-xs">
                            <MunicipalityShield name={muni} size="xs" />
                            <span>{muni}</span>
                          </span>
                          <span
                            className={cn(
                              'rounded-full px-2.5 py-0.5 text-[11px] font-extrabold text-white shadow-xs',
                              report.urgency === 'Kritike'
                                ? 'bg-red-600'
                                : report.urgency === 'E lartë'
                                  ? 'bg-orange-500'
                                  : 'bg-blue-600',
                            )}
                          >
                            {report.urgency || 'Raportim'}
                          </span>
                        </div>
                        <span
                          className={cn(
                            'absolute bottom-3 left-3 rounded-full px-2.5 py-0.5 text-[11px] font-bold backdrop-blur-md',
                            isResolved ? 'bg-emerald-500/90 text-white' : 'bg-slate-900/75 text-white',
                          )}
                        >
                          {statusLabel(report.status)}
                        </span>
                        {daysOpen !== null && !isResolved && (
                          <span className="absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-full bg-slate-900/75 px-2.5 py-0.5 text-[11px] font-bold text-white backdrop-blur-md">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {daysOpen} ditë
                          </span>
                        )}
                      </div>

                      <div className="p-4 sm:p-5">
                        <h3 className="line-clamp-2 text-base font-black leading-snug text-slate-900 dark:text-white">
                          {report.title}
                        </h3>
                        {report.description && (
                          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                            {report.description}
                          </p>
                        )}
                        {report.location?.address && report.location.address !== 'Nuk ka adresë' && (
                          <p className="mt-2 flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            <MapPin className="h-3.5 w-3.5 text-blue-600 shrink-0 dark:text-cyan-400" aria-hidden="true" />
                            <span className="truncate">{report.location.address}</span>
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="space-y-3 border-t border-slate-100 px-4 py-3.5 sm:px-5 dark:border-white/10">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400">
                          <span>Pragu i prioritetit publik</span>
                          <span className="font-mono text-slate-800 dark:text-slate-200">
                            {supportCount}/{PRIORITY_THRESHOLD} mbështetje
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-blue-600 to-cyan-500 transition-[width] duration-500"
                            style={{ width: `${Math.max(8, progressPct)}%` }}
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleEndorse(report)}
                          className={cn(
                            'inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-black transition active:scale-95',
                            boosted
                              ? 'bg-emerald-600 text-white'
                              : 'border border-slate-200 bg-slate-50 text-slate-900 hover:border-blue-300 hover:bg-blue-50 dark:border-white/15 dark:bg-slate-800 dark:text-white',
                          )}
                        >
                          <CivicEndorseSeal className="h-4 w-4" active={boosted} />
                          <span>{boosted ? `Mbështetur (${supportCount})` : `Mbështet (${supportCount})`}</span>
                        </button>
                        <Link
                          to={`/harta?report=${encodeURIComponent(report.id)}`}
                          aria-label="Shiko në hartë"
                          title="Shiko në hartë"
                          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:text-blue-700 dark:border-white/15 dark:bg-slate-800 dark:text-slate-200"
                        >
                          <MapPin className="h-4 w-4" aria-hidden="true" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => void handleShare(report.title, report.id)}
                          aria-label="Shpërndaj raportimin"
                          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-slate-800 dark:text-slate-200"
                        >
                          <Share2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedReportId(report.id)}
                          className="inline-flex min-h-9 items-center gap-1 rounded-xl bg-slate-900 px-3 text-xs font-extrabold text-white hover:bg-blue-700 dark:bg-white dark:text-slate-950"
                        >
                          <span>Detaje</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: BAROMETRI QYTETAR — INTERACTIVE STEP-BY-STEP FOCUS DECK + GRID TOGGLE */}
      {activeTab === 'polls' && (
        <section aria-label="Barometri Qytetar — Sondazhe 1-Klik" className="space-y-4">
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-white/10 dark:bg-slate-900">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-black text-slate-900 dark:text-white">
                  Barometri Qytetar · Këshilli i Ditës
                </h2>
                <span className="rounded-full bg-blue-50 px-2.5 py-0.5 font-mono text-[11px] font-black text-blue-700 dark:bg-blue-500/15 dark:text-cyan-300">
                  {flashVotedCount}/{CIVIC_FLASH_POLLS.length}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                Përgjigju pyetje pas pyetjeje me 1 klik pa regjistrim dhe krahaso menjëherë mendimin tënd me konsensusin qytetar.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setPollViewMode('focus')}
                  className={cn(
                    'min-h-8 rounded-lg px-3 transition',
                    pollViewMode === 'focus'
                      ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-300',
                  )}
                >
                  Fokus 1-nga-1
                </button>
                <button
                  type="button"
                  onClick={() => setPollViewMode('grid')}
                  className={cn(
                    'min-h-8 rounded-lg px-3 transition',
                    pollViewMode === 'grid'
                      ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-300',
                  )}
                >
                  Të gjitha ({visibleFlashPolls.length})
                </button>
              </div>
              <Link
                to="/sondazhet"
                className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-extrabold text-slate-700 hover:border-blue-300 hover:text-blue-700 dark:border-white/15 dark:bg-slate-800 dark:text-slate-200"
              >
                <span>Sondazhet Zyrtare</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>

          {/* Progress Bar across Daily Civic Barometer */}
          <div className="rounded-2xl border border-slate-200/80 bg-white px-4 py-3 dark:border-white/10 dark:bg-slate-900">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-600 dark:text-slate-300">
              <span>Progresi i Barometrit të Ditës</span>
              <span className="font-mono font-black text-blue-700 dark:text-cyan-300">{barometerProgressPct}%</span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-blue-600 to-emerald-500 transition-[width] duration-500"
                style={{ width: `${Math.max(4, barometerProgressPct)}%` }}
              />
            </div>
          </div>

          {/* Interactive Focus Deck Mode (1 Question at a Time — High Focus, Instant Reward) */}
          {pollViewMode === 'focus' && currentPoll && (
            <div className="mx-auto max-w-2xl space-y-4">
              <AnimatePresence mode="wait">
                {(() => {
                  const picked = flashVotes[currentPoll.id];
                  const hasNext = safePollIndex < visibleFlashPolls.length - 1;
                  return (
                    <motion.article
                      key={currentPoll.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      transition={{ duration: 0.22 }}
                      className="rounded-[28px] border border-slate-200/90 bg-white p-6 shadow-[0_16px_44px_-20px_rgba(15,23,42,0.16)] sm:p-7 dark:border-white/10 dark:bg-slate-900"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-blue-700 dark:bg-blue-500/15 dark:text-cyan-300">
                          <Vote className="h-3.5 w-3.5" aria-hidden="true" />
                          {currentPoll.category}
                        </span>
                        <span className="font-mono text-xs font-black text-slate-500 dark:text-slate-400">
                          Pyetja {safePollIndex + 1} / {visibleFlashPolls.length}
                        </span>
                      </div>

                      <h3 className="mt-4 text-xl font-black leading-snug tracking-tight text-slate-900 sm:text-2xl dark:text-white">
                        {currentPoll.question}
                      </h3>
                      {currentPoll.context && (
                        <p className="mt-2 text-xs sm:text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                          {currentPoll.context}
                        </p>
                      )}

                      <div className="mt-5 space-y-2.5">
                        {currentPoll.options.map((opt) => {
                          const isSelected = picked === opt.id;
                          const pct = picked ? computeFlashOptionShare(currentPoll, opt.id, picked) : null;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={Boolean(picked)}
                              onClick={() => {
                                triggerHaptic('success');
                                castFlashVote(currentPoll.id, opt.id);
                                act('poll', currentPoll.id);
                                toast.success('Qëndrimi juaj u regjistrua në Barometër.');
                              }}
                              className={cn(
                                'relative flex min-h-12 w-full items-center justify-between gap-3 overflow-hidden rounded-2xl border px-4 py-3 text-left text-sm font-bold transition active:scale-[0.99]',
                                isSelected
                                  ? 'border-blue-600 bg-blue-50/70 text-blue-950 dark:border-cyan-400 dark:bg-blue-950/40 dark:text-white'
                                  : picked
                                    ? 'border-slate-200/80 bg-slate-50/60 text-slate-700 dark:border-white/10 dark:bg-slate-800/40 dark:text-slate-300'
                                    : 'border-slate-200 bg-white text-slate-900 hover:border-blue-400 hover:bg-blue-50/40 dark:border-white/15 dark:bg-slate-800/70 dark:text-slate-100',
                              )}
                            >
                              {pct !== null && (
                                <span
                                  aria-hidden="true"
                                  className={cn(
                                    'pointer-events-none absolute inset-y-0 left-0 transition-all duration-500',
                                    isSelected ? 'bg-blue-600/15 dark:bg-cyan-400/20' : 'bg-slate-200/55 dark:bg-white/5',
                                  )}
                                  style={{ width: `${pct}%` }}
                                />
                              )}
                              <span className="relative z-10 flex items-center gap-2">
                                {isSelected && <CheckCircle2 className="h-4 w-4 text-blue-600 dark:text-cyan-300 shrink-0" aria-hidden="true" />}
                                <span>{opt.label}</span>
                              </span>
                              {pct !== null && (
                                <span className="relative z-10 font-mono text-sm font-black tabular-nums text-slate-900 dark:text-white">
                                  {pct}%
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>

                      <div className="mt-6 flex items-center justify-between gap-2 border-t border-slate-100 pt-4 dark:border-white/10">
                        <button
                          type="button"
                          disabled={safePollIndex <= 0}
                          onClick={() => setPollIndex((i) => Math.max(0, i - 1))}
                          className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-slate-200 px-3.5 text-xs font-extrabold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40 dark:border-white/15 dark:text-slate-200"
                        >
                          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                          <span>E mëparshmja</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            if (hasNext) setPollIndex((i) => i + 1);
                            else setPollViewMode('grid');
                          }}
                          className={cn(
                            'inline-flex min-h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-black transition',
                            picked
                              ? 'bg-blue-600 text-white hover:bg-blue-700 shadow-xs'
                              : 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-white dark:text-slate-950',
                          )}
                        >
                          <span>{hasNext ? 'Pyetja tjetër' : 'Shiko përmbledhjen e 8 pyetjeve'}</span>
                          <ChevronRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </motion.article>
                  );
                })()}
              </AnimatePresence>

              {/* Quick Stepper Dots */}
              <div className="flex items-center justify-center gap-1.5">
                {visibleFlashPolls.map((fp, idx) => {
                  const isCurrent = idx === safePollIndex;
                  const isDone = Boolean(flashVotes[fp.id]);
                  return (
                    <button
                      key={fp.id}
                      type="button"
                      aria-label={`Shko te pyetja ${idx + 1}`}
                      onClick={() => setPollIndex(idx)}
                      className={cn(
                        'min-h-6 flex items-center justify-center px-1',
                      )}
                    >
                      <span
                        className={cn(
                          'block h-2 rounded-full transition-all',
                          isCurrent
                            ? 'w-7 bg-blue-600 dark:bg-cyan-400'
                            : isDone
                              ? 'w-2.5 bg-emerald-500'
                              : 'w-2.5 bg-slate-300 dark:bg-slate-700',
                        )}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Grid Mode (All Polls with Category Filter) */}
          {pollViewMode === 'grid' && (
            <>
              <div className="hide-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
                {pollCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setPollCategory(cat)}
                    className={cn(
                      'min-h-8 shrink-0 rounded-full px-3.5 text-xs font-bold transition',
                      pollCategory === cat
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-slate-900 dark:text-slate-300',
                    )}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {visibleFlashPolls.map((fp) => {
                  const picked = flashVotes[fp.id];
                  return (
                    <article
                      key={fp.id}
                      className="flex flex-col justify-between rounded-[24px] border border-slate-200/85 bg-white p-5 shadow-2xs transition hover:border-blue-200 dark:border-white/10 dark:bg-slate-900"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-extrabold text-blue-700 dark:bg-blue-500/15 dark:text-cyan-300">
                            <Vote className="h-3 w-3" aria-hidden="true" />
                            {fp.category}
                          </span>
                          {picked && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              U votua
                            </span>
                          )}
                        </div>
                        <h3 className="mt-2.5 text-base font-black leading-snug text-slate-900 dark:text-white">
                          {fp.question}
                        </h3>
                        {fp.context && (
                          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                            {fp.context}
                          </p>
                        )}
                      </div>

                      <div className="mt-4 space-y-2">
                        {fp.options.map((opt) => {
                          const isSelected = picked === opt.id;
                          const pct = picked ? computeFlashOptionShare(fp, opt.id, picked) : null;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={Boolean(picked)}
                              onClick={() => {
                                triggerHaptic('success');
                                castFlashVote(fp.id, opt.id);
                                act('poll', fp.id);
                                toast.success('Vota juaj u regjistrua!');
                              }}
                              className={cn(
                                'relative flex min-h-11 w-full items-center justify-between gap-3 overflow-hidden rounded-xl border px-3.5 py-2 text-left text-xs font-bold transition',
                                isSelected
                                  ? 'border-blue-500 bg-blue-50/70 text-blue-950 dark:border-cyan-400 dark:bg-blue-950/40 dark:text-white'
                                  : picked
                                    ? 'border-slate-200/80 bg-slate-50/60 text-slate-700 dark:border-white/10 dark:bg-slate-800/40 dark:text-slate-300'
                                    : 'border-slate-200 bg-white text-slate-800 hover:border-blue-400 hover:bg-blue-50/40 dark:border-white/10 dark:bg-slate-800/70 dark:text-slate-100',
                              )}
                            >
                              {pct !== null && (
                                <span
                                  aria-hidden="true"
                                  className={cn(
                                    'pointer-events-none absolute inset-y-0 left-0 transition-all duration-500',
                                    isSelected ? 'bg-blue-500/15 dark:bg-cyan-400/20' : 'bg-slate-200/50 dark:bg-white/5',
                                  )}
                                  style={{ width: `${pct}%` }}
                                />
                              )}
                              <span className="relative z-10 flex items-center gap-2">
                                {isSelected && <Check className="h-3.5 w-3.5 text-blue-600 dark:text-cyan-300 shrink-0" aria-hidden="true" />}
                                <span>{opt.label}</span>
                              </span>
                              {pct !== null && (
                                <span className="relative z-10 font-mono text-xs font-black tabular-nums text-slate-900 dark:text-white">
                                  {pct}%
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </section>
      )}

      {/* TAB 3: INDEKSI I 38 KOMUNAVE (With Toggle ON/OFF Focus!) */}
      {activeTab === 'league' && (
        <section aria-label="Indeksi i 38 komunave të Kosovës" className="space-y-4">
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-white/10 dark:bg-slate-900">
            <div>
              <h2 className="text-sm font-black text-slate-900 dark:text-white">
                Indeksi i Transparencës dhe Reagimit (38 Komunat)
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                Kliko <strong>Fokuso</strong> për ta caktuar komunën tënde kryesore, ose <strong>Hiq fokusimin</strong> për t’u kthyer në pamjen e Gjithë Kosovës.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {activeCity && (
                <button
                  type="button"
                  onClick={() => handleToggleMunicipalityFocus(activeCity)}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-extrabold text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Hiq fokusimin ({activeCity})</span>
                </button>
              )}
              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  type="search"
                  value={leagueSearch}
                  onChange={(e) => setLeagueSearch(e.target.value)}
                  placeholder="Kërko komunën..."
                  aria-label="Kërko komunën"
                  className="min-h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs font-semibold text-slate-900 outline-none focus:border-blue-500 dark:border-white/10 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filteredLeague.map((row) => {
              const isFocused = activeCity === row.municipality;
              return (
                <article
                  key={row.municipality}
                  className={cn(
                    'flex flex-col justify-between rounded-2xl border bg-white p-4 shadow-2xs transition hover:shadow-sm dark:bg-slate-900',
                    isFocused
                      ? 'border-blue-500 ring-2 ring-blue-500/15'
                      : 'border-slate-200/85 dark:border-white/10',
                  )}
                >
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 font-mono text-xs font-black text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        #{row.rank}
                      </span>
                      <MunicipalityShield name={row.municipality} size="sm" />
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-black text-slate-900 dark:text-white">
                          {row.municipality}
                        </h3>
                        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {row.total > 0
                            ? `${row.resolved}/${row.total} të zgjidhura (${row.resolutionRate}%)`
                            : 'Gati për raportimin e parë'}
                        </p>
                      </div>
                    </div>
                    <Building2 className="h-4 w-4 shrink-0 text-slate-300 dark:text-slate-600" aria-hidden="true" />
                  </div>

                  <div className="mt-3.5 flex items-center gap-2 border-t border-slate-100 pt-3 dark:border-white/10">
                    <button
                      type="button"
                      onClick={() => handleToggleMunicipalityFocus(row.municipality)}
                      className={cn(
                        'inline-flex min-h-8 flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-extrabold transition',
                        isFocused
                          ? 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200',
                      )}
                    >
                      {isFocused ? <X className="h-3.5 w-3.5" aria-hidden="true" /> : <MapPin className="h-3.5 w-3.5 text-blue-600 dark:text-cyan-400" aria-hidden="true" />}
                      <span>{isFocused ? 'Hiq fokusimin' : 'Fokuso'}</span>
                    </button>
                    <Link
                      to={`/raporto?komuna=${encodeURIComponent(row.municipality)}`}
                      className="inline-flex min-h-8 items-center justify-center rounded-lg bg-blue-600 px-3 text-xs font-extrabold text-white hover:bg-blue-700"
                    >
                      Raporto
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Single Clean Strategic Partner Slot at Footer */}
      <AdBanner
        position="banner"
        slotIndex={0}
        slotLabel="Pulsi Qytetar · Partneritet"
        municipality={activeCity || undefined}
        className="max-w-none"
      />

      {selectedReport && (
        <ReportDetailModal report={selectedReport} onClose={() => setSelectedReportId(null)} />
      )}
    </div>
  );
}
