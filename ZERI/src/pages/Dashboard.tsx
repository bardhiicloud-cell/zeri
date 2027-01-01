import { dt } from '@/src/lib/dt';
import { BrandMark } from '@/src/components/BrandLogo';
import { NationalHero } from '@/src/components/NationalHero';
import React, { useState, useMemo, useEffect } from 'react';
import { useStore } from '../lib/store';
import { statusLabel, statusMeta, TONE_CLASSES } from '../lib/reportStatus';
import { 
  Search, MapPin, Clock, ArrowRight, CheckCircle2, AlertTriangle, 
  Layers, Heart, Share2, Lightbulb, Filter, SlidersHorizontal,
  ThumbsUp, MessageCircle, Phone, ArrowUpRight, Check, Eye,
  Building2, Users, FileText, Vote, Shield, ShieldCheck,
  ChevronRight, Calendar, ArrowUp, ExternalLink, X, Activity,
  Zap, Droplets, Leaf, PenSquare, Newspaper, Info, HeartPulse, Handshake, UserPlus,
  Sun, Moon, Globe2
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { cn } from '../lib/utils';
import { KOSOVO_MUNICIPALITIES } from '../lib/constants';
import ReportDetailModal from '../components/ReportDetailModal.tsx';
import { Report } from '../types';
const KosovoDashboardMap = React.lazy(() => import('../components/KosovoDashboardMap').then((m) => ({ default: m.KosovoDashboardMap })));
import { useLanguage } from '../lib/LanguageContext';
import toast from 'react-hot-toast';
import { MunicipalityShield } from '../components/MunicipalityShield';
import { getMunicipalityHeroImage } from '../lib/municipalityHeroImages';
import {
  getMunicipalityPhoto,
  getMunicipalityPhotoGrade,
  getMunicipalityPhotoPosition,
} from '../lib/municipalityPhotos';
import { ALL_SCOPE, isSpecificScope, recordMatchesScope, scopeKey } from '../lib/municipalityScope';
import { normalizeSearch } from '../lib/adminNav';
import { resolveCivicIntent } from '../lib/civicIntentRouter';
import { recordAffinitySignal } from '../lib/civicAffinity';
import AdBanner from '../components/AdBanner.tsx';
import { CitizenRightsStrip } from '../components/CitizenRightsStrip';
import { QuickAccessGrid } from '../components/dashboard/QuickAccessGrid';
import { CivicPulseStrip } from '../components/dashboard/CivicPulseStrip';
import { CIVIC_FLASH_POLLS } from '../lib/civicFlashPolls';
import { DashboardEngagementBlock } from '../components/dashboard/DashboardEngagementBlock.tsx';
import { SocialFollowBlock } from '../components/SocialFollowBlock';
import { getReportTopicLabel } from '../lib/reportTopics';

const HeritageHomeBand = React.lazy(() => import('@/src/components/heritage/HomeBand').then((m) => ({ default: m.HeritageHomeBand })));

/**
 * Do not download below-the-fold modules until the visitor approaches them.
 * A fixed minimum height reserves layout space, avoiding a blank-to-content CLS jump.
 */
function DeferredSection({
  children,
  className = '',
  rootMargin = '250px 0px',
}: {
  children: React.ReactNode;
  className?: string;
  rootMargin?: string;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [visible, setVisible] = React.useState(false);

  React.useEffect(() => {
    const node = ref.current;
    if (!node || visible) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin });
    observer.observe(node);
    return () => observer.disconnect();
  }, [visible, rootMargin]);

  return (
    <div ref={ref} className={className}>
      {visible ? children : <div aria-hidden="true" />}
    </div>
  );
}

export default function Dashboard() {
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const reports = useStore((state) => state.reports || []);
  const polls = useStore((state) => state.polls || []);
  const reportsStatus = useStore((state) => state.reportsStatus);
  const userMunicipality = useStore((state) => state.userMunicipality);
  const setUserMunicipality = useStore((state) => state.setUserMunicipality);

  const hasMoreReports = useStore((state) => state.hasMoreReports);
  const currentUser = useStore((state) => state.currentUser);
  const isGuest = !currentUser || currentUser.role === 'guest';

  const [topSearchQuery, setTopSearchQuery] = useState('');
  const [selectedMunicipality, setSelectedMunicipality] = useState(
    isSpecificScope(userMunicipality) ? scopeKey(userMunicipality) : ''
  );
  const [muniSearchQuery, setMuniSearchQuery] = useState('');
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);

  useEffect(() => {
    // The page mirrors the global scope; the state below is no longer a second
    // copy that the hero and the cards could disagree about.
    setSelectedMunicipality(isSpecificScope(userMunicipality) ? scopeKey(userMunicipality) : '');
  }, [userMunicipality]);

  // Real-time live counts + baseline
  const publicReports = reports.filter(r => !['Pending Review', 'Rejected', 'Draft'].includes(r.status));
  // Only real, public reports. Demo/sample rows used to fill this page when none had loaded.
  const dashboardReports = publicReports;
  /**
   * The page-level scope is the global one. It used to fall back to a private
   * `selectedMunicipality` state, which meant the hero and the cards could
   * disagree: clicking a municipality chip changed only the cards, while the
   * sidebar and every other page still pointed somewhere else. There is now no
   * second copy to fall out of step.
   */
  const activeMunicipality = isSpecificScope(userMunicipality) ? scopeKey(userMunicipality) : '';
  const heroMunicipality = activeMunicipality || 'Prishtinë';
  const fallbackHero = getMunicipalityHeroImage(heroMunicipality);
  const [heroPhotoOverride, setHeroPhotoOverride] = useState<'auto' | 'day' | 'night'>('auto');
  const isNationalScope = !activeMunicipality;
  const heroImageDay = getMunicipalityPhoto(heroMunicipality, 'day') ?? fallbackHero;
  const heroImageNight = getMunicipalityPhoto(heroMunicipality, 'night') ?? fallbackHero;
  const heroDayPos = getMunicipalityPhotoPosition(heroMunicipality, 'day');
  const heroNightPos = getMunicipalityPhotoPosition(heroMunicipality, 'night');
  const handleMunicipalityChange = (municipality: string) => {
    // The store setter persists; the page no longer writes localStorage itself.
    setUserMunicipality(municipality || ALL_SCOPE);
  };
  const scopedReports = activeMunicipality
    ? dashboardReports.filter((report) => recordMatchesScope(report, activeMunicipality))
    : dashboardReports;
  const activeReports = scopedReports.filter(r => r.status !== 'Resolved' && r.status !== 'Closed');
  const resolvedReports = scopedReports.filter(r => r.status === 'Resolved' || r.status === 'Closed');

  const totalReportsCount = scopedReports.length;
  const inTreatmentCount = activeReports.length;
  const resolvedCount = resolvedReports.length;
  /** True until real reports are on screen: numbers are then shown as "—", never as invented figures. */
  const countsUnavailable = reportsStatus !== 'ready' && publicReports.length === 0;

  const now = new Date();
  const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const previousMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
  const reportsCreatedInRange = (start: number, end: number) => scopedReports.filter((report) => {
    const createdAt = new Date(report.createdAt || 0).getTime();
    return createdAt >= start && createdAt < end;
  });
  const currentMonthReports = reportsCreatedInRange(currentMonthStart, now.getTime());
  const previousMonthReports = reportsCreatedInRange(previousMonthStart, currentMonthStart);
  const currentMonthInTreatment = currentMonthReports.filter(r => r.status !== 'Resolved').length;
  const previousMonthInTreatment = previousMonthReports.filter(r => r.status !== 'Resolved').length;
  const currentMonthResolved = currentMonthReports.filter(r => r.status === 'Resolved').length;
  const previousMonthResolved = previousMonthReports.filter(r => r.status === 'Resolved').length;
  const getPercentageChange = (current: number, previous: number) => {
    if (previous === 0) return null;
    return Math.round(((current - previous) / previous) * 100);
  };
  const totalChange = getPercentageChange(currentMonthReports.length, previousMonthReports.length);
  const inTreatmentChange = getPercentageChange(currentMonthInTreatment, previousMonthInTreatment);
  const resolvedChange = getPercentageChange(currentMonthResolved, previousMonthResolved);
  const activeMunicipalitiesCount = new Set(
    dashboardReports.map(report => report.location?.municipality).filter(Boolean)
  ).size;
  const activePollsCount = polls.filter((poll) => new Date(poll.expiresAt).getTime() > Date.now()).length + CIVIC_FLASH_POLLS.length;
  const urgentReportsCount = scopedReports.filter(report => report.urgency === 'Kritike' || report.urgency === 'E lartë').length;
  const renderChange = (change: number | null) => (
    <div className={cn(
      "flex items-start gap-1 text-xs leading-tight font-bold mt-2",
      change === null ? "text-slate-600 dark:text-slate-400" : change >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
    )}>
      {change === null ? <Activity className="w-3 h-3 shrink-0" /> : <ArrowUp className={cn("w-3 h-3 shrink-0", change < 0 && "rotate-180")} />}
      <span>{change === null ? 'Pa bazë krahasimi' : `${change > 0 ? '+' : ''}${change}% krahasuar me muajin e kaluar`}</span>
    </div>
  );

  // Dynamic reports from store formatted to table rows
  const storeTableRows = scopedReports.map((r) => {
    return {
      id: r.id,
      code: r.trackingId || r.id,
      category: getReportTopicLabel(r),
      municipality: r.location?.municipality || 'Prishtinë',
      date: new Date(r.createdAt || Date.now()).toLocaleDateString('de-DE'),
      status: statusLabel(r.status),
      tone: statusMeta(r.status).tone,
      rawReport: r
    };
  });

  // Combined reports (store first so latest reports update live)
  const combinedRecentReports = storeTableRows.slice(0, 6);

  // Filter municipalities for the quick badge grid (searches all 38 when typing)
  const DEFAULT_KEY_MUNICIPALITIES = [
    { name: 'Prishtinë', code: 'PR' },
    { name: 'Pejë', code: 'PE' },
    { name: 'Prizren', code: 'PZ' },
    { name: 'Gjilan', code: 'GJ' },
    { name: 'Ferizaj', code: 'FE' },
    { name: 'Mitrovicë', code: 'MI' },
    { name: 'Gjakovë', code: 'GJA' },
    { name: 'Vushtrri', code: 'VU' }
  ];
  const keyMunicipalities = muniSearchQuery.trim()
    ? KOSOVO_MUNICIPALITIES
        .filter(name => normalizeSearch(name).includes(normalizeSearch(muniSearchQuery)))
        .slice(0, 12)
        .map(name => ({
          name,
          code: DEFAULT_KEY_MUNICIPALITIES.find(m => m.name === name)?.code || name.slice(0, 2).toUpperCase(),
        }))
    : DEFAULT_KEY_MUNICIPALITIES;

  const liveIntent = useMemo(() => resolveCivicIntent(topSearchQuery), [topSearchQuery]);

  // One lookup through dt() for every supported language, instead of a table
  // that only knew six of them and showed Albanian to the other fourteen.
  const headerLabels = {
    report: dt('Raporto', language),
    track: dt('Gjej raportimin tim', language),
    search: dt('Kërko ndihmë, komunë ose raportim...', language),
    action: dt('Kërko', language),
  };

  return (
    <div className="w-full min-h-screen bg-(--color-page) dark:bg-(--color-page) text-slate-900 dark:text-white flex flex-col font-sans transition-colors duration-200">


      {/* MAIN CONTENT WRAPPER */}
      {/*
        `py-3` on mobile, `py-4` from sm. The previous `py-4 sm:py-6` stacked
        under the layout's own top padding, so the hero started ~40px below the
        bar and the top of the fold was empty on a 900px-tall screen. The search
        form, hero and metrics now start immediately below the navigation.
      */}
      <div className="max-w-[1600px] mx-auto w-full px-3 sm:px-5 lg:px-8 2xl:px-10 py-3 sm:py-4 space-y-4 sm:space-y-5">
        <div className="mx-auto w-full max-w-3xl space-y-2">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (topSearchQuery.trim()) recordAffinitySignal(topSearchQuery.trim(), 3);
              if (liveIntent) {
                navigate(liveIntent.to);
              } else if (topSearchQuery.trim()) {
                navigate(`/detailed-registry?q=${encodeURIComponent(topSearchQuery.trim())}`);
              }
            }}
            className="luxury-search flex w-full items-center gap-2 rounded-[24px] p-1.5 dark:border-white/10"
          >
            <div className="relative flex-1 min-w-0">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-blue-600" />
              <input
                type="search"
                placeholder={headerLabels.search}
                value={topSearchQuery}
                onChange={(event) => setTopSearchQuery(event.target.value)}
                className="w-full pl-10 pr-3 py-2.5 bg-transparent text-base text-slate-800 dark:text-slate-200 placeholder-slate-400 focus:outline-none"
                aria-label={headerLabels.search}
              />
            </div>
            <button type="submit" disabled={!topSearchQuery.trim()} aria-label={headerLabels.action} className="luxury-cta inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-700 to-blue-900 px-4 py-2.5 text-xs font-black text-white transition duration-200 hover:brightness-110 disabled:opacity-40 disabled:hover:brightness-100">
              <Search className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{headerLabels.action}</span>
            </button>
          </form>

          {liveIntent && (
            <div
              role="region"
              aria-label={dt('Veprim i shpejtë Zëri 1-Klik')}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-2xl border border-blue-200/80 bg-white/95 px-4 py-3 shadow-sm dark:border-blue-500/30 dark:bg-slate-900/95"
            >
              <button
                type="button"
                onClick={() => navigate(liveIntent.to)}
                className="flex items-start gap-2.5 text-left min-w-0 flex-1 group"
              >
                <span className="mt-0.5 shrink-0 rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-black text-blue-800 dark:bg-blue-950/70 dark:text-blue-300">
                  {dt(liveIntent.badge)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-black text-slate-900 group-hover:text-blue-700 dark:text-white dark:group-hover:text-blue-300">
                    {dt(liveIntent.title)}
                  </span>
                  <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                    {dt(liveIntent.subtitle)}
                  </span>
                </span>
                <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-blue-600 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </button>
              {liveIntent.secondary && (
                <button
                  type="button"
                  onClick={() => navigate(liveIntent.secondary!.to)}
                  className="shrink-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  {dt(liveIntent.secondary.label)}
                </button>
              )}
            </div>
          )}
        </div>

        {isNationalScope ? (
          <NationalHero
            onReport={() => navigate('/raporto')}
            onViewReports={() => document.getElementById('recent-reports-table')?.scrollIntoView({ behavior: 'smooth' })}
          />
        ) : (
        <div className="luxury-hero relative w-full min-h-[240px] sm:min-h-[268px] lg:min-h-[292px] rounded-[28px] overflow-hidden text-white flex flex-col justify-between p-4 sm:p-6 lg:p-7 shadow-[0_20px_50px_-24px_rgba(7,19,40,0.65)]">

          {/* Crisp real municipality Day & Night photography with smart skyline framing */}
          <img
            src={heroImageDay}
            alt={`Pamje e ditës — Komuna e ${heroMunicipality}`}
            loading="eager"
            decoding="async"
            className={cn(
              'absolute inset-0 h-full w-full object-cover transition-opacity duration-700',
              heroDayPos,
              getMunicipalityPhotoGrade('day'),
              heroPhotoOverride === 'day'
                ? 'opacity-100'
                : heroPhotoOverride === 'night'
                  ? 'opacity-0'
                  : 'opacity-100 dark:opacity-0',
            )}
          />
          <img
            src={heroImageNight}
            alt={`Pamje e natës — Komuna e ${heroMunicipality}`}
            loading="eager"
            decoding="async"
            className={cn(
              'absolute inset-0 h-full w-full object-cover transition-opacity duration-700',
              heroNightPos,
              getMunicipalityPhotoGrade('night'),
              heroPhotoOverride === 'night'
                ? 'opacity-100'
                : heroPhotoOverride === 'day'
                  ? 'opacity-0'
                  : 'opacity-0 dark:opacity-100',
            )}
          />
          {/* Directional Apple scrim: crisp readability on left, vibrant full-clarity city panorama on right */}
          <div className="absolute inset-0 bg-gradient-to-r from-[#061124]/72 via-[#091830]/28 to-transparent dark:from-[#061124]/76 dark:via-[#091830]/30 dark:to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#061124]/42 via-transparent to-transparent" />

          {/* Top Bar inside Hero: Badge + National Reset + Day/Night City Switcher */}
          <div className="relative z-10 mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="luxury-pill inline-flex items-center gap-1.5 px-3 py-1 text-blue-100 text-xs font-black rounded-full uppercase tracking-[0.16em] backdrop-blur-md">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                <span>{dt('Shërbime për qytetarët')}</span>
              </div>
              <button
                type="button"
                onClick={() => handleMunicipalityChange('')}
                className="inline-flex min-h-7 items-center gap-1.5 rounded-full border border-white/25 bg-slate-950/45 px-3 py-1 text-[11px] font-bold text-white/90 backdrop-blur-md transition hover:bg-slate-950/65"
              >
                <Globe2 className="h-3 w-3 text-cyan-300" aria-hidden="true" />
                <span>Gjithë Kosova (38)</span>
              </button>
            </div>
            <div
              role="group"
              aria-label="Pamja e qytetit ditë ose natë"
              className="inline-flex items-center gap-0.5 rounded-full border border-white/25 bg-slate-950/55 p-0.5 text-[11px] font-bold backdrop-blur-md"
            >
              {([
                { id: 'day', label: 'Ditë', icon: Sun },
                { id: 'night', label: 'Natë', icon: Moon },
              ] as const).map((m) => {
                const MIcon = m.icon;
                const isSelected = heroPhotoOverride === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setHeroPhotoOverride((cur) => (cur === m.id ? 'auto' : m.id))}
                    className={cn(
                      'inline-flex min-h-7 items-center gap-1 rounded-full px-2.5 py-1 transition',
                      isSelected
                        ? 'bg-white text-slate-950 shadow-xs'
                        : 'text-white/85 hover:text-white',
                    )}
                  >
                    <MIcon className="h-3 w-3" aria-hidden="true" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Hero Middle Content: Left Crest+Text & Right 3 Badges (No Desktop Collision) */}
          <div className="relative z-10 flex flex-col xl:flex-row items-start xl:items-center justify-between gap-4 sm:gap-8">

            {/* Left Content */}
            <div className="max-w-2xl">
              <div className="mb-2.5 flex items-center gap-3.5">
                <div className="shrink-0 rounded-2xl border border-white/30 bg-white/95 p-1.5 shadow-lg backdrop-blur-md dark:bg-slate-900/90">
                  <MunicipalityShield name={heroMunicipality} size="lg" />
                </div>
                <h1 className="luxury-hero-title text-2xl sm:text-4xl lg:text-[3.1rem] font-black text-white tracking-[-0.05em] leading-[0.95] title-serif drop-shadow-sm">
                  Zëri Qytetarëve {heroMunicipality}
                </h1>
              </div>

              <p className="text-xs sm:text-sm text-slate-100/95 leading-snug mb-3.5 max-w-xl font-medium drop-shadow-2xs">
                {dt('Raportoni probleme, merrni pjesë në vendimmarrje dhe ndihmoni në përmirësimin e shërbimeve në komunën tuaj.')}
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => navigate(`/raporto?komuna=${encodeURIComponent(heroMunicipality)}`)}
                  className="luxury-cta inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-blue-800 px-4 py-2 text-xs font-extrabold text-white shadow-lg transition hover:brightness-110 active:scale-[0.98]"
                >
                  <PenSquare className="w-3.5 h-3.5" />
                  <span>{dt('Raporto një problem')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    document.getElementById('recent-reports-table')?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="luxury-pill inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/25 bg-slate-950/35 px-4 py-2 text-xs font-bold text-white backdrop-blur-md transition hover:bg-white/15 active:scale-[0.98]"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>{dt('Shiko raportimet')}</span>
                </button>
              </div>
            </div>

            {/* Right Side: 3 Stacked Glass Cards — cleanly aligned in flex row, zero collision with top bar */}
            <div className="flex flex-wrap xl:flex-col gap-2 w-full sm:w-auto shrink-0">

              <div className="luxury-stat-card bg-slate-950/55 hover:bg-slate-900/80 border border-white/15 backdrop-blur-md rounded-xl px-3 py-2 flex items-center gap-2 text-white shadow-xs transition min-w-[185px]">
                <div className="w-6 h-6 rounded-lg bg-blue-500/25 text-blue-200 flex items-center justify-center shrink-0">
                  <Users className="w-3.5 h-3.5" />
                </div>
                <span className="text-xs font-bold">{dt('Qytetarët raportojnë')}</span>
              </div>

              <div className="luxury-stat-card bg-slate-950/55 hover:bg-slate-900/80 border border-white/15 backdrop-blur-md rounded-xl px-3 py-2 flex items-center gap-2 text-white shadow-xs transition min-w-[185px]">
                <div className="w-6 h-6 rounded-lg bg-emerald-500/25 text-emerald-200 flex items-center justify-center shrink-0">
                  <Building2 className="w-3.5 h-3.5" />
                </div>
                <span className="text-xs font-bold">{dt('Institucionet veprojnë')}</span>
              </div>

              <div className="luxury-stat-card bg-slate-950/55 hover:bg-slate-900/80 border border-white/15 backdrop-blur-md rounded-xl px-3 py-2 flex items-center gap-2 text-white shadow-xs transition min-w-[185px]">
                <div className="w-6 h-6 rounded-lg bg-rose-500/25 text-rose-200 flex items-center justify-center shrink-0">
                  <Heart className="w-3.5 h-3.5" />
                </div>
                <span className="text-xs font-bold">{dt('Komuniteti përmirësohet')}</span>
              </div>

            </div>

          </div>

        </div>
        )}

        {/* 1. Kosova (Histori & Turizëm) → 2. Historia e UÇK-së → 3. Zëri i Qytetarëve */}
        <React.Suspense
          fallback={
            <div className="grid min-h-[220px] grid-cols-1 gap-3 md:grid-cols-3 md:gap-4" aria-hidden="true">
              <div className="min-h-[210px] rounded-2xl bg-slate-100 dark:bg-slate-900" />
              <div className="min-h-[210px] rounded-2xl bg-slate-100 dark:bg-slate-900" />
              <div className="min-h-[210px] rounded-2xl bg-slate-100 dark:bg-slate-900" />
            </div>
          }
        >
          <HeritageHomeBand />
        </React.Suspense>

        {/* Live Civic Pulse Hub: Citizen Passport, Daily Missions & Live Civic Dispatches */}
        <CivicPulseStrip reports={scopedReports} allReports={reports} polls={polls} />

        {/* Primary actions replaced the four KPI counters: those numbers now live on /statistikat. */}
        <QuickAccessGrid />

        <AdBanner
          position="top"
          slotIndex={0}
          slotLabel="Pozicioni 1 · Krye"
          municipality={activeMunicipality || undefined}
          className="max-w-none"
        />

        <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4">
          {(totalReportsCount > 0 || countsUnavailable
            ? [
                { label: dt('Raporte publike'), value: countsUnavailable ? '—' : `${totalReportsCount.toLocaleString('de-DE')}${hasMoreReports ? '+' : ''}`, tone: 'blue', icon: FileText, to: '/detailed-registry' },
                { label: dt('Jo ende të zgjidhura'), value: countsUnavailable ? '—' : inTreatmentCount.toLocaleString('de-DE'), tone: 'amber', icon: Activity, to: '/detailed-registry?st=open' },
                { label: dt('Urgjente'), value: countsUnavailable ? '—' : urgentReportsCount.toLocaleString('de-DE'), tone: 'rose', icon: AlertTriangle, to: '/harta' },
                { label: dt('Sondazhe aktive'), value: activePollsCount.toLocaleString('de-DE'), tone: 'emerald', icon: Vote, to: '/sondazhet' },
              ]
            : [
                { label: 'Komuna të Mbuluara Live', value: '38', tone: 'blue', icon: Building2, to: '/komunat' },
                { label: 'Raportim me GPS & Foto', value: '< 15s', tone: 'amber', icon: Zap, to: '/raporto' },
                { label: 'Anonimitet & Pa EXIF', value: '100%', tone: 'rose', icon: ShieldCheck, to: '/privatesia' },
                { label: dt('Sondazhe aktive'), value: activePollsCount.toLocaleString('de-DE'), tone: 'emerald', icon: Vote, to: '/sondazhet' },
              ]
          ).map((metric) => {
            const Icon = metric.icon as React.ComponentType<{ className?: string }>;
            return (
              <Link
                key={metric.label}
                to={metric.to}
                className={cn(
                  'group relative overflow-hidden rounded-[24px] border border-slate-200/80 bg-white dark:border-white/10 dark:bg-slate-900 p-3.5 sm:p-5 shadow-[0_8px_28px_-14px_rgba(15,23,42,0.08)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_34px_-14px_rgba(15,23,42,0.14)]',
                  metric.tone === 'blue' && 'bg-gradient-to-b from-blue-50/65 via-white to-white dark:from-blue-950/25 dark:via-slate-900 dark:to-slate-900 hover:border-blue-300/80',
                  metric.tone === 'amber' && 'bg-gradient-to-b from-amber-50/65 via-white to-white dark:from-amber-950/25 dark:via-slate-900 dark:to-slate-900 hover:border-amber-300/80',
                  metric.tone === 'rose' && 'bg-gradient-to-b from-rose-50/65 via-white to-white dark:from-rose-950/25 dark:via-slate-900 dark:to-slate-900 hover:border-rose-300/80',
                  metric.tone === 'emerald' && 'bg-gradient-to-b from-emerald-50/65 via-white to-white dark:from-emerald-950/25 dark:via-slate-900 dark:to-slate-900 hover:border-emerald-300/80',
                )}
              >
                <div className="flex items-center justify-between">
                  <div className={cn(
                    'inline-flex rounded-xl p-2 shadow-2xs',
                    metric.tone === 'blue' && 'bg-blue-100/90 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300',
                    metric.tone === 'amber' && 'bg-amber-100/90 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
                    metric.tone === 'rose' && 'bg-rose-100/90 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
                    metric.tone === 'emerald' && 'bg-emerald-100/90 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  )}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <span className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-200/80 bg-white/90 text-slate-500 transition group-hover:border-slate-300 group-hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-slate-400 dark:group-hover:text-white">
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </div>
                <div className="mt-3 sm:mt-4 text-xl sm:text-2xl font-black tracking-tight leading-none text-slate-900 dark:text-white">{metric.value}</div>
                <div className="mt-1.5 text-[11px] sm:text-xs font-bold uppercase leading-tight tracking-[0.09em] sm:tracking-[0.12em] text-slate-600 dark:text-slate-400">{metric.label}</div>
              </Link>
            );
          })}
        </div>

        {/* Compact live status notice ONLY when loading/error — zero noise when healthy */}
        {(reportsStatus === 'error' || countsUnavailable) && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-100 bg-amber-50/80 px-3 py-2 text-xs font-semibold text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/20 dark:text-amber-300">
            <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
            <span role="status">
              {reportsStatus === 'error'
                ? dt("Raportet nuk u ngarkuan. Rifreskoni faqen për të provuar përsëri.")
                : dt("Raportet po ngarkohen.")}
            </span>
          </div>
        )}

        {/* 4. SPLIT SECTION: RAPORTIMET NË HARTË (LEFT) & RAPORTIMET MË TË FUNDIT (RIGHT) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">

          {/* Left Column (7 cols): Raportimet në hartë (Accurate Kosovo Map) */}
          <div className="lg:col-span-7 flex flex-col">
            <DeferredSection className="min-h-[520px]" rootMargin="250px 0px">
              <React.Suspense fallback={<div className="min-h-[520px] rounded-2xl border border-slate-200 bg-slate-100 dark:border-white/10 dark:bg-slate-900" aria-hidden="true" />}>
                <KosovoDashboardMap
                  reports={scopedReports}
                  selectedMunicipality={activeMunicipality}
                  onMunicipalityChange={handleMunicipalityChange}
                  /**
                   * The link carries the *active* scope, never the hero fallback.
                   * `heroMunicipality` defaults to Prishtinë when nothing is chosen,
                   * so a citizen who had never picked a municipality used to be
                   * handed `/harta?municipality=Prishtinë` — a map filtered to a
                   * city they had not chosen. When the scope is the whole country,
                   * the query string is omitted entirely so the map opens on all 38.
                   */
                  onNavigateToMap={() => navigate(
                    activeMunicipality
                      ? `/harta?municipality=${encodeURIComponent(activeMunicipality)}`
                      : '/harta'
                  )}
                />
              </React.Suspense>
            </DeferredSection>
          </div>

          {/* Right Column (5 cols): Raportimet më të fundit Table */}
          <div id="recent-reports-table" className="luxury-card lg:col-span-5 rounded-[28px] border border-slate-200/80 p-5 flex flex-col justify-between transition-transform duration-300 hover:-translate-y-1 dark:border-white/10">

            <div>

              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-black text-slate-900 dark:text-white title-serif tracking-tight">
                  {dt('Raportimet më të fundit')}
                </h3>

                <Link
                  to="/detailed-registry"
                  className="min-h-10 md:min-h-0 text-xs font-bold text-blue-600 hover:text-blue-700 dark:text-blue-400 flex items-center gap-1 group transition-colors"
                >
                  <span>{dt('Shiko të gjitha')}</span>
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                </Link>
              </div>

              {/* Mobile card list (320px–639px): crisp tap-ready rows without horizontal overflow */}
              <div className="space-y-2 sm:hidden" role="region" aria-label={dt('Tabela e raportimeve')}>
                {combinedRecentReports.length === 0 && (
                  <p className="py-6 text-center text-xs font-semibold text-slate-600 dark:text-slate-400">
                    {countsUnavailable ? dt('Raportet po ngarkohen.') : dt('Nuk ka ende raporte publike për këtë zonë.')}
                  </p>
                )}
                {combinedRecentReports.map((row) => (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => {
                      if (row.rawReport) {
                        setSelectedReportId(row.rawReport.id);
                      } else {
                        navigate('/detailed-registry');
                      }
                    }}
                    className="flex w-full items-center justify-between gap-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 px-3 py-2.5 text-left transition-colors active:bg-slate-100 dark:border-white/10 dark:bg-slate-800/50 dark:active:bg-slate-800"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] font-bold text-blue-600 dark:text-blue-400">{row.code}</span>
                        <span className="text-[11px] text-slate-400">·</span>
                        <span className="truncate text-[11px] font-semibold text-slate-500 dark:text-slate-400">{row.municipality}</span>
                      </div>
                      <p className="mt-0.5 truncate text-xs font-black text-slate-900 dark:text-white">{row.category}</p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className={cn("inline-block rounded-full border px-2 py-0.5 text-[11px] font-bold", TONE_CLASSES[row.tone].badge)}>
                        {row.status}
                      </span>
                      <span className="text-[10px] font-medium text-slate-400">{row.date}</span>
                    </div>
                  </button>
                ))}
              </div>

              {/* Desktop / Tablet Table */}
              <div className="hidden overflow-x-auto sm:block" tabIndex={0} role="region" aria-label={dt('Tabela e raportimeve')}>
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-white/5 text-xs font-bold uppercase tracking-wider text-slate-400">
                      <th className="py-2.5 pr-2">#</th>
                      <th className="py-2.5 px-2">{dt('Kategoria')}</th>
                      <th className="py-2.5 px-2">{dt('Komuna')}</th>
                      <th className="py-2.5 px-2">{dt('Data')}</th>
                      <th className="py-2.5 pl-2 text-right">{dt('Statusi')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/5 text-xs font-medium">
                    {combinedRecentReports.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-xs font-semibold text-slate-600 dark:text-slate-400">
                          {countsUnavailable ? dt('Raportet po ngarkohen.') : dt('Nuk ka ende raporte publike për këtë zonë.')}
                        </td>
                      </tr>
                    )}
                    {combinedRecentReports.map((row) => (
                      <tr
                        key={row.id}
                        onClick={() => {
                          if (row.rawReport) {
                            setSelectedReportId(row.rawReport.id);
                          } else {
                            navigate('/detailed-registry');
                          }
                        }}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer group"
                      >
                        {/* Code */}
                        <td className="py-3 pr-2 font-mono font-bold text-slate-500 group-hover:text-blue-600">
                          {row.code}
                        </td>

                        {/* Category */}
                        <td className="py-3 px-2 font-bold text-slate-900 dark:text-white truncate max-w-[120px]">
                          {row.category}
                        </td>

                        {/* Municipality */}
                        <td className="py-3 px-2 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {row.municipality}
                        </td>

                        {/* Date */}
                        <td className="py-3 px-2 text-slate-400 whitespace-nowrap text-xs">
                          {row.date}
                        </td>

                        {/* Status Badge */}
                        <td className="py-3 pl-2 text-right whitespace-nowrap">
                          <span className={cn("inline-block px-2.5 py-0.5 rounded-full border text-xs font-bold", TONE_CLASSES[row.tone].badge)}>
                            {row.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

          </div>

         </div>

         {/* Two-level engagement block: sponsorship strip plus the Track ID and
             Ideas Bank widgets, directly under the map and reports table. */}
         <AdBanner
           position="inline"
           slotIndex={1}
           slotLabel="Pozicioni 2 · Harta & Raportet"
           municipality={activeMunicipality || undefined}
           className="max-w-none"
         />

         <DashboardEngagementBlock municipality={activeMunicipality || undefined} />

        {/* 6. SECTION: PJESËMARRJA QYTETARE, KOMUNAT & SHËRBIMET */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          
          {/* Card 1: Pjesëmarrja qytetare (lg:col-span-5) */}
          <div className="luxury-card lg:col-span-5 flex flex-col justify-between rounded-[26px] border border-slate-200/80 p-5 transition-transform duration-300 hover:-translate-y-1 dark:border-white/10">
            <div>
              <h3 className="title-serif text-lg font-black tracking-tight text-slate-900 dark:text-white">
                {dt('Pjesëmarrja qytetare')}
              </h3>
              <p className="mt-1 mb-4 text-xs text-slate-600 dark:text-slate-400">
                {dt('Merr pjesë, jep mendimin dhe kontribuo në vendimmarrje.')}
              </p>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                
                {/* 1. Sondazhe publike */}
                <Link 
                  to="/sondazhet"
                  className="group flex min-h-[130px] flex-col justify-between rounded-[18px] border border-slate-100 bg-slate-50/80 p-3 transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-200 hover:bg-blue-50 dark:border-white/5 dark:bg-slate-800/60 dark:hover:border-blue-500/40 dark:hover:bg-slate-800"
                >
                  <div>
                    <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-xl bg-blue-100 text-blue-600 dark:bg-blue-900/60 dark:text-blue-300">
                      <Vote className="w-4 h-4" />
                    </div>
                    <h4 className="text-xs font-black leading-tight text-slate-900 transition-colors group-hover:text-blue-600 dark:text-white">
                      {dt('Sondazhe publike')}
                    </h4>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                      {dt('Shpreh mendimin tënd për çështje të rëndësishme.')}
                    </p>
                  </div>
                  <span className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-blue-600 transition group-hover:gap-1.5">
                    <span>{dt('Shiko')}</span>
                    <ArrowRight className="w-3 h-3" />
                  </span>
                </Link>

                {/* 2. Idetë qytetare */}
                <Link 
                  to="/Idea"
                  className="group flex min-h-[130px] flex-col justify-between rounded-[18px] border border-slate-100 bg-slate-50/80 p-3 transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-200 hover:bg-emerald-50 dark:border-white/5 dark:bg-slate-800/60 dark:hover:border-emerald-500/40 dark:hover:bg-slate-800"
                >
                  <div>
                    <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-100 text-emerald-600 dark:bg-emerald-900/60 dark:text-emerald-300">
                      <Lightbulb className="w-4 h-4" />
                    </div>
                    <h4 className="text-xs font-black leading-tight text-slate-900 transition-colors group-hover:text-emerald-600 dark:text-white">
                      {dt('Idetë Qytetare')}
                    </h4>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                      {dt('Propozo ide dhe projekte për komunën tënde.')}
                    </p>
                  </div>
                  <span className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-emerald-600 transition group-hover:gap-1.5">
                    <span>{dt('Shiko')}</span>
                    <ArrowRight className="w-3 h-3" />
                  </span>
                </Link>

                {/* 3. Debate publike */}
                <Link 
                  to="/trackid"
                  className="group flex min-h-[130px] flex-col justify-between rounded-[18px] border border-slate-100 bg-slate-50/80 p-3 transition-all duration-200 hover:-translate-y-0.5 hover:border-indigo-200 hover:bg-indigo-50 dark:border-white/5 dark:bg-slate-800/60 dark:hover:border-indigo-500/40 dark:hover:bg-slate-800"
                >
                  <div>
                    <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-100 text-indigo-600 dark:bg-indigo-900/60 dark:text-indigo-300">
                      <Search className="w-4 h-4" />
                    </div>
                    <h4 className="text-xs font-black leading-tight text-slate-900 transition-colors group-hover:text-indigo-600 dark:text-white">
                      {dt('Gjej raportin tim')}
                    </h4>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                      {dt('Ndiq statusin e rastit me Track ID.')}
                    </p>
                  </div>
                  <span className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-indigo-600 transition group-hover:gap-1.5">
                    <span>{dt('Shiko')}</span>
                    <ArrowRight className="w-3 h-3" />
                  </span>
                </Link>

                {/* 4. Raste sociale & ndihmë */}
                <Link 
                  to="/donacion"
                  className="group flex min-h-[130px] flex-col justify-between rounded-[18px] border border-slate-100 bg-slate-50/80 p-3 transition-all duration-200 hover:-translate-y-0.5 hover:border-rose-200 hover:bg-rose-50 dark:border-white/5 dark:bg-slate-800/60 dark:hover:border-rose-500/40 dark:hover:bg-slate-800"
                >
                  <div>
                    <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-xl bg-rose-100 text-rose-600 dark:bg-rose-900/60 dark:text-rose-300">
                      <Heart className="w-4 h-4" />
                    </div>
                    <h4 className="text-xs font-black leading-tight text-slate-900 transition-colors group-hover:text-rose-600 dark:text-white">
                      {dt('Raste sociale & ndihmë')}
                    </h4>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                      {dt('Ndihmo në rastet ku nevojitet mbështetje.')}
                    </p>
                  </div>
                  <span className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-rose-600 transition group-hover:gap-1.5">
                    <span>{dt('Shiko')}</span>
                    <ArrowRight className="w-3 h-3" />
                  </span>
                </Link>

              </div>
            </div>
          </div>

          {/* Card 2: Komunat e Kosovës (lg:col-span-3) */}
          <div id="komunat-section" className="luxury-card lg:col-span-3 flex flex-col justify-between rounded-[26px] border border-slate-200/80 p-5 transition-transform duration-300 hover:-translate-y-1 dark:border-white/10">
            <div>
              <h3 className="title-serif text-lg font-black tracking-tight text-slate-900 dark:text-white">
                {dt('Komunat e Kosovës')}
              </h3>
              <p className="mt-1 mb-3 text-xs text-slate-600 dark:text-slate-400">
                {dt('Gjej komunën tënde dhe informohu për shërbimet lokale.')}
              </p>

              {/* Search Municipalities */}
              <div className="relative mb-3">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                <input 
                  type="text" 
                  placeholder={dt('Kërko komunën...')}
                  value={muniSearchQuery}
                  onChange={(e) => setMuniSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-xl text-xs text-slate-800 dark:text-slate-200 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>

              {/* 8 Municipalities Grid (4x2) with Authentic Shields */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {keyMunicipalities.map((muni) => (
                  <button
                    key={muni.name}
                    type="button"
                    onClick={() => {
                      handleMunicipalityChange(muni.name);
                      document.getElementById('recent-reports-table')?.scrollIntoView({ behavior: 'smooth' });
                      toast.success(`U zgjodh Komuna e ${muni.name}`);
                    }}
                    className="p-2 bg-slate-50 dark:bg-slate-800/80 hover:bg-blue-50 dark:hover:bg-slate-700/80 rounded-xl border border-slate-100 dark:border-white/5 transition text-center flex flex-col items-center gap-1 cursor-pointer group"
                  >
                    <div className="w-7 h-7 flex items-center justify-center group-hover:scale-110 transition-transform">
                      <MunicipalityShield name={muni.name} code={muni.code} />
                    </div>
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200 group-hover:text-blue-600 truncate w-full">
                      {muni.name}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-white/5 mt-3">
              <Link to="/komunat" className="min-h-10 md:min-h-0 text-xs font-bold text-blue-600 hover:underline flex items-center gap-1">
                <span>{dt('Të gjitha 38 komunat')}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          {/* Card 3: Shërbimet dhe kontaktet e institucioneve (lg:col-span-4) */}
          <div id="sherbimet-section" className="luxury-card lg:col-span-4 flex flex-col justify-between rounded-[26px] border border-slate-200/80 p-5 transition-transform duration-300 hover:-translate-y-1 dark:border-white/10">
            <div>
              <h3 className="title-serif text-lg font-black tracking-tight text-slate-900 dark:text-white">
                {dt('Shërbimet dhe kontaktet e institucioneve')}
              </h3>
              <p className="mt-1 mb-3 text-xs text-slate-600 dark:text-slate-400">
                {dt('Numra, email dhe kontakte të rëndësishme për qytetarët.')}
              </p>

              {/* 8 Contact Buttons Grid (4x2: 4 columns x 2 rows) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                
                {/* 1. Policia */}
                <a href="tel:192" className="p-2 bg-slate-50 dark:bg-slate-800/80 hover:bg-blue-50 dark:hover:bg-slate-700/80 rounded-xl border border-slate-100 dark:border-white/5 flex flex-col items-start gap-1 transition-colors group">
                  <div className="w-6 h-6 rounded-lg bg-blue-100 dark:bg-blue-950/60 text-blue-600 flex items-center justify-center shrink-0">
                    <Shield className="w-3 h-3" />
                  </div>
                  <div className="w-full min-w-0">
                    <div className="font-bold truncate text-xs text-slate-800 dark:text-slate-200">Policia</div>
                    <div className="font-mono font-black text-blue-600 dark:text-blue-400 text-xs">192</div>
                  </div>
                </a>

                {/* 2. Emergjenca */}
                <a href="tel:112" className="p-2 bg-slate-50 dark:bg-slate-800/80 hover:bg-rose-50 dark:hover:bg-slate-700/80 rounded-xl border border-slate-100 dark:border-white/5 flex flex-col items-start gap-1 transition-colors group">
                  <div className="w-6 h-6 rounded-lg bg-rose-100 dark:bg-rose-950/60 text-rose-600 flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-3 h-3" />
                  </div>
                  <div className="w-full min-w-0">
                    <div className="font-bold truncate text-xs text-slate-800 dark:text-slate-200">Emergjenca</div>
                    <div className="font-mono font-black text-rose-600 dark:text-rose-400 text-xs">112</div>
                  </div>
                </a>

                {/* 3. KEDS */}
                <a href="tel:080079100" className="p-2 bg-slate-50 dark:bg-slate-800/80 hover:bg-amber-50 dark:hover:bg-slate-700/80 rounded-xl border border-slate-100 dark:border-white/5 flex flex-col items-start gap-1 transition-colors group">
                  <div className="w-6 h-6 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-600 flex items-center justify-center shrink-0">
                    <Zap className="w-3 h-3" />
                  </div>
                  <div className="w-full min-w-0">
                    <div className="font-bold truncate text-xs text-slate-800 dark:text-slate-200">KEDS</div>
                    <div className="font-mono font-black text-amber-600 dark:text-amber-400 text-xs truncate">0800 791 00</div>
                  </div>
                </a>

                {/* 4. KRU */}
                <a href="tel:080050020" className="p-2 bg-slate-50 dark:bg-slate-800/80 hover:bg-blue-50 dark:hover:bg-slate-700/80 rounded-xl border border-slate-100 dark:border-white/5 flex flex-col items-start gap-1 transition-colors group">
                  <div className="w-6 h-6 rounded-lg bg-sky-100 dark:bg-sky-950/60 text-sky-600 flex items-center justify-center shrink-0">
                    <Droplets className="w-3 h-3" />
                  </div>
                  <div className="w-full min-w-0">
                    <div className="font-bold truncate text-xs text-slate-800 dark:text-slate-200">KRU</div>
                    <div className="font-mono font-black text-sky-600 dark:text-sky-400 text-xs truncate">0800 500 20</div>
                  </div>
                </a>

                {/* 5. Zjarrfikësit 193 */}
                <a href="tel:193" className="p-2 bg-slate-50 dark:bg-slate-800/80 hover:bg-orange-50 dark:hover:bg-slate-700/80 rounded-xl border border-slate-100 dark:border-white/5 flex flex-col items-start gap-1 transition-colors group">
                  <div className="w-6 h-6 rounded-lg bg-orange-100 dark:bg-orange-950/60 text-orange-600 dark:text-orange-400 flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-3 h-3" />
                  </div>
                  <div className="w-full min-w-0">
                    <div className="font-bold truncate text-xs text-slate-800 dark:text-slate-200">Zjarrfikësit</div>
                    <div className="font-mono font-black text-orange-600 dark:text-orange-400 text-xs truncate">193</div>
                  </div>
                </a>

                {/* 6. Shërbime Komunale */}
                <Link to="/kontakt-numrat" className="p-2 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-700/80 rounded-xl border border-slate-100 dark:border-white/5 flex flex-col items-start gap-1 transition-colors group">
                  <div className="w-6 h-6 rounded-lg bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                    <Building2 className="w-3 h-3" />
                  </div>
                  <div className="w-full min-w-0">
                    <div className="font-bold truncate text-xs text-slate-800 dark:text-slate-200">{dt('38 Komunat')}</div>
                    <div className="font-bold text-indigo-600 dark:text-indigo-400 text-xs truncate">{dt('Shiko')} →</div>
                  </div>
                </Link>

                {/* 7. Mjedisi */}
                <Link to="/sherbimet" className="p-2 bg-slate-50 dark:bg-slate-800/80 hover:bg-emerald-50 dark:hover:bg-slate-700/80 rounded-xl border border-slate-100 dark:border-white/5 flex flex-col items-start gap-1 transition-colors group">
                  <div className="w-6 h-6 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Leaf className="w-3 h-3" />
                  </div>
                  <div className="w-full min-w-0">
                    <div className="font-bold truncate text-xs text-slate-800 dark:text-slate-200">{dt('Shërbimet')}</div>
                    <div className="font-bold text-emerald-600 dark:text-emerald-400 text-xs truncate">{dt('Shiko')} →</div>
                  </div>
                </Link>

                {/* 8. Ndihma & Donacione */}
                <Link to="/donacion" className="p-2 bg-slate-50 dark:bg-slate-800/80 hover:bg-rose-50 dark:hover:bg-slate-700/80 rounded-xl border border-slate-100 dark:border-white/5 flex flex-col items-start gap-1 transition-colors group">
                  <div className="w-6 h-6 rounded-lg bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                    <Heart className="w-3 h-3" />
                  </div>
                  <div className="w-full min-w-0">
                    <div className="font-bold truncate text-xs text-slate-800 dark:text-slate-200">{dt('Donacionet')}</div>
                    <div className="font-bold text-rose-600 dark:text-rose-400 text-xs truncate">{dt('Ndihmo')} →</div>
                  </div>
                </Link>

              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-white/5 mt-3 flex items-center justify-between">
              <Link to="/sherbimet" className="min-h-10 md:min-h-0 text-xs font-bold text-blue-600 hover:underline flex items-center gap-1">
                <span>{dt('Shërbimet komunale')}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Link>
              <Link to="/kontakt" className="min-h-10 md:min-h-0 text-xs font-bold text-slate-500 hover:text-blue-600 flex items-center gap-1">
                <span>{dt('Të gjitha kontaktet')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

        </div>

        {/* 8. TRANSPARENCY & OPEN DATA BANNER (DARK NAVY) */}
        <CitizenRightsStrip context="home" />

        <div className="w-full bg-[#0b1a30] text-white rounded-3xl p-6 sm:p-8 border border-slate-800 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-blue-600/30 border border-blue-500/40 text-blue-400 flex items-center justify-center shrink-0">
              <Activity className="w-6 h-6" />
            </div>

            <div>
              <h3 className="text-lg sm:text-xl font-black text-white title-serif tracking-tight">
                {dt('Transparencë, më shumë të dhëna, vendimmarrje më e mirë.')}
              </h3>
              <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-2xl font-normal leading-relaxed">
                {dt('Raportet e aprovuara janë publike dhe shfaqen në regjistër, hartë dhe statistika.')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link 
              to="/statistikat"
              className="px-5 py-3 bg-[#1e3a8a] hover:bg-blue-700 text-white rounded-xl text-xs font-black shadow-md inline-flex items-center gap-2 transition active:scale-95"
            >
              <span>{dt('Statistikat & Analitika')}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link 
              to="/transparenca"
              className="px-4 py-3 border border-white/20 bg-white/10 hover:bg-white/15 text-white rounded-xl text-xs font-bold inline-flex items-center gap-2 transition active:scale-95"
            >
              <ShieldCheck className="w-4 h-4 text-cyan-300" />
              <span>{dt('Qendra e Transparencës')}</span>
            </Link>
          </div>
        </div>

        {/* Strategic footer banner slot: sits cleanly at the true bottom of the dashboard. */}
        <AdBanner
          position="banner"
          slotIndex={3}
          slotLabel="Pozicioni 4 · Fund"
          municipality={activeMunicipality || undefined}
          className="mt-2 max-w-none"
        />

      </div>

      {/* REPORT DETAIL MODAL (WHEN CLICKING A REPORT ROW) */}
      {(() => {
        const selectedReport = selectedReportId ? reports.find(r => r.id === selectedReportId) : null;
        return selectedReport ? (
          <ReportDetailModal
            report={selectedReport}
            onClose={() => setSelectedReportId(null)}
          />
        ) : null;
      })()}

    </div>
  );
}
