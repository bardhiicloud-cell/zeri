import React, { useCallback, useEffect, useRef, useState } from 'react';
import { fetchWithTimeout, isJsonResponse } from '../lib/timeouts';
import { apiReady } from '../lib/apiAvailability';
import { lookupDonationDirect } from '../lib/directSubmissions';
import { Link, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  AlertTriangle, ArrowRight, BadgeCheck, Building2, Calendar, Camera, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Clock3,
  Copy, Download, Eye, FileSearch, Film, Hourglass, Link2, Loader2, Lock, MapPin, MessageSquareText, Search, ShieldCheck, ShieldOff, Tag, Timer, Trash2, WifiOff, X, XCircle,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { statusLabel, statusMeta, TONE_CLASSES } from '../lib/reportStatus';
import { getGuestReportHistory } from '../lib/session';
import {
  buildJourney, lookupTrackingId, normalizeTrackingId, TrackLookupError, TRACKING_ID_PATTERN,
  type JourneyStep, type PublicTrackView,
} from '../lib/trackApi';
import { scanImageForTrackId } from '../lib/aiMediaScanner';
import { MediaGallery } from '../components/reports/MediaGallery';
import { PageHero } from '../components/layout/PageHero';
import CitizenCaseCard from '../components/reports/CitizenCaseCard';
import AdBanner from '../components/AdBanner.tsx';

import { dt } from '@/src/lib/dt';

const SQ_MONTHS = ['Janar', 'Shkurt', 'Mars', 'Prill', 'Maj', 'Qershor', 'Korrik', 'Gusht', 'Shtator', 'Tetor', 'Nëntor', 'Dhjetor'];

/** Deterministic Albanian date: browsers without the `sq` locale fall back to English months. */
function formatDate(iso: string | null | undefined, withTime = false): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const day = `${d.getDate()} ${SQ_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  return withTime ? `${day} · ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : day;
}

const DESCRIPTION_PREVIEW = 520;

/** Non-report submissions (LJ-, DN-, HC-, SH-, ID-, PP-, FB-) share the Track-ID lookup: the public sees the stage only. */
interface SectorStatus {
  kind: 'news' | 'donation' | 'health' | 'shortage' | 'idea' | 'poll' | 'feedback';
  reference: string;
  stage: string;
  rejected: boolean;
  updatedAt: string | null;
  createdAt: string | null;
}
const SECTOR_PREFIX = /^(LJ|DN|HC|SH|ID|PP|FB)-[A-Z0-9]{4,12}(-[A-Z0-9]{2,8})?$/;
const SECTOR_LABEL: Record<SectorStatus['kind'], string> = {
  news: 'Lajmi i dërguar',
  donation: 'Kërkesa për donacion',
  health: 'Rasti në regjistrin shëndetësor',
  shortage: 'Raportim i mungesës së barnave',
  idea: 'Ideja e propozuar qytetare',
  poll: 'Propozimi për sondazh publik',
  feedback: 'Vlerësimi për platformën',
};

function SectorCard({ status }: { status: SectorStatus }) {
  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-slate-900" aria-live="polite">
      <p className="text-xs font-black uppercase tracking-[0.16em] text-slate-600 dark:text-slate-400">{dt(SECTOR_LABEL[status.kind])}</p>
      <p className="mt-1 font-mono text-lg font-black text-slate-900 dark:text-white">{status.reference}</p>
      <p className={cn('mt-4 inline-block rounded-full px-4 py-1.5 text-sm font-black', status.rejected ? 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200' : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200')}>{dt(status.stage)}</p>
      <p className="mt-3 text-xs text-slate-600 dark:text-slate-400">
        {status.createdAt ? `${dt('Dërguar')}: ${formatDate(status.createdAt, true)}` : ''}{status.updatedAt ? ` · ${dt('Përditësuar')}: ${formatDate(status.updatedAt, true)}` : ''}
      </p>
      <p className="mt-3 text-xs text-slate-600 dark:text-slate-400">{dt('Për siguri shfaqet vetëm faza; teksti dhe të dhënat e dërguesit nuk shfaqen publikisht.')}</p>
    </section>
  );
}

type Phase =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'error'; error: TrackLookupError }
  | { kind: 'found'; report: PublicTrackView }
  | { kind: 'sector'; status: SectorStatus };

export default function TrackIdPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [input, setInput] = useState(searchParams.get('id') || searchParams.get('code') || '');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [scanningPhoto, setScanningPhoto] = useState(false);
  const [draggingReceipt, setDraggingReceipt] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);
  const photoScanInputRef = useRef<HTMLInputElement | null>(null);
  const myReports = React.useMemo(() => getGuestReportHistory().slice(0, 8), []);

  const search = useCallback(async (value: string) => {
    const trackingId = normalizeTrackingId(value);
    if (!trackingId) {
      setFieldError(dt('Shkruani Track ID-në e raportimit.'));
      return;
    }
    if (SECTOR_PREFIX.test(trackingId)) {
      setFieldError(null);
      setInput(trackingId);
      setSearchParams({ id: trackingId }, { replace: true });
      abortRef.current?.abort();
      setPhase({ kind: 'loading' });
      try {
        // News, donations and health cases are read by the server; check device history as graceful fallback when offline.
        const localSaved = getGuestReportHistory().find((item) => item.trackingId?.toUpperCase() === trackingId);
        const inferKind = (ref: string): SectorStatus['kind'] =>
          ref.startsWith('LJ-') ? 'news'
          : ref.startsWith('DN-') ? 'donation'
          : ref.startsWith('HC-') ? 'health'
          : ref.startsWith('SH-') ? 'shortage'
          : ref.startsWith('ID-') ? 'idea'
          : ref.startsWith('PP-') ? 'poll'
          : 'feedback';

        if (!(await apiReady())) {
          // Donation records are public by rule, so their stage can be read directly.
          if (trackingId.startsWith('DN-')) {
            const found = await lookupDonationDirect(trackingId).catch(() => null);
            if (found) {
              setPhase({ kind: 'sector', status: found });
              return;
            }
          }
          if (localSaved) {
            setPhase({
              kind: 'sector',
              status: {
                kind: inferKind(trackingId),
                reference: trackingId,
                stage: 'Ruajtur në këtë pajisje · Në shqyrtim nga ekipi përkatës',
                rejected: false,
                createdAt: localSaved.createdAt ?? null,
                updatedAt: null,
              },
            });
            return;
          }
          // News tips and health cases from other devices are private: only the server may read them.
          throw new TrackLookupError('network', 'Kodi juaj është i ruajtur. Ndjekja e fazës së lajmeve dhe rasteve shëndetësore hapet kur serveri i platformës të jetë aktiv; provoni përsëri më vonë.');
        }
        const response = await fetchWithTimeout(`/api/v1/public/submission-status?ref=${encodeURIComponent(trackingId)}`, { cache: 'no-store' }, 20000);
        if (!isJsonResponse(response)) throw new TrackLookupError('network', 'Shërbimi i ndjekjes nuk është i arritshëm tani. Provoni përsëri pas pak.');
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new TrackLookupError(response.status === 404 ? 'not_found' : 'server', String((body as { error?: string }).error ?? 'Kërkimi nuk u krye.'));
        setPhase({ kind: 'sector', status: body as SectorStatus });
      } catch (error) {
        setPhase({ kind: 'error', error: error instanceof TrackLookupError ? error : new TrackLookupError('server', 'Kërkimi nuk u krye. Provoni përsëri.') });
      }
      return;
    }
    if (!TRACKING_ID_PATTERN.test(trackingId)) {
      setFieldError(dt('Track ID duhet të ketë 8 deri 40 shenja: shkronja, shifra ose viza (p.sh. ZQ-20260101-ABC123).'));
      return;
    }
    setFieldError(null);
    setInput(trackingId);
    setSearchParams({ id: trackingId }, { replace: true });
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setPhase({ kind: 'loading' });
    try {
      const report = await lookupTrackingId(trackingId, controller.signal);
      setPhase({ kind: 'found', report });
      window.setTimeout(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    } catch (error) {
      if ((error as { name?: string })?.name === 'AbortError') return;
      setPhase({
        kind: 'error',
        error: error instanceof TrackLookupError ? error : new TrackLookupError('server', 'Kërkimi nuk u krye. Provoni përsëri.'),
      });
    }
  }, [setSearchParams]);

  useEffect(() => {
    const initialId = searchParams.get('id');
    if (initialId) void search(initialId);
    return () => abortRef.current?.abort();
    // Only the first render consumes the link; later searches come from the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loading = phase.kind === 'loading';

  const scanReceiptFile = async (file: File) => {
    setScanningPhoto(true);
    setFieldError(null);
    try {
      const res = await scanImageForTrackId(file);
      if (!res.ok || !res.trackingId) {
        const msg = res.error || res.reasonSq || dt('Nuk u gjet asnjë kod Track ID në këtë foto ose dokument.');
        setFieldError(msg);
        toast.error(msg);
        return;
      }
      toast.success(res.reasonSq || `${dt('Track ID u lexua')}: ${res.trackingId}`);
      setInput(res.trackingId);
      void search(res.trackingId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : dt('Skanimi nuk u krye. Provoni përsëri.');
      setFieldError(msg);
      toast.error(msg);
    } finally {
      setScanningPhoto(false);
    }
  };

  const handlePhotoTrackIdScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await scanReceiptFile(file);
  };

  const handlePasteFromClipboard = async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim().toUpperCase();
      if (!text) {
        toast.error(dt('Clipboard është bosh.'));
        return;
      }
      setInput(text);
      setFieldError(null);
      void search(text);
    } catch {
      toast.error(dt('Shfletuesi nuk lejoi leximin nga clipboard. Ngjiteni kodin me Ctrl+V.'));
    }
  };

  return (
    <div className="page-shell min-h-screen bg-slate-50 px-4 py-8 dark:bg-slate-950 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <PageHero
          eyebrow={dt('Gjurmimi i raportimit')}
          icon={FileSearch}
          title={dt('Ndiq raportimin tënd, hap pas hapi')}
          subtitle={dt('Shkruaj Track ID-në që more kur dërgove raportimin. Do të shohësh statusin aktual, përgjigjet zyrtare të institucionit dhe historinë e plotë të veprimeve.')}
        />

        <form
          onSubmit={event => { event.preventDefault(); void search(input); }}
          onDragOver={event => { event.preventDefault(); setDraggingReceipt(true); }}
          onDragLeave={() => setDraggingReceipt(false)}
          onDrop={event => {
            event.preventDefault();
            setDraggingReceipt(false);
            const dropped = event.dataTransfer.files?.[0];
            if (dropped && dropped.type.startsWith('image/')) {
              void scanReceiptFile(dropped);
            }
          }}
          noValidate
          className={cn(
            '-mt-2 rounded-3xl border bg-white p-4 shadow-xl shadow-slate-900/5 transition-all dark:bg-slate-900 sm:p-6',
            draggingReceipt
              ? 'border-blue-500 ring-4 ring-blue-500/15 dark:border-blue-400'
              : 'border-slate-200 dark:border-white/10',
          )}
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <label htmlFor="track-id-input" className="block text-xs font-black uppercase tracking-[0.16em] text-slate-600 dark:text-slate-400">
              {dt('Track ID i raportimit')}
            </label>
            <button
              type="button"
              onClick={() => void handlePasteFromClipboard()}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-500/15"
            >
              <Copy className="h-3 w-3" aria-hidden="true" />
              {dt('Ngjit kodin')}
            </button>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-600 dark:text-slate-400" aria-hidden="true" />
              <input
                id="track-id-input"
                value={input}
                onChange={event => { setInput(event.target.value.toUpperCase()); if (fieldError) setFieldError(null); }}
                placeholder="ZQ-20260101-ABC123"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={48}
                aria-invalid={Boolean(fieldError)}
                aria-describedby={fieldError ? 'track-id-error' : 'track-id-help'}
                className={cn(
                  'h-14 w-full rounded-2xl border-2 bg-slate-50 pl-12 pr-4 font-mono text-base font-bold tracking-wide text-slate-900 outline-none transition focus:ring-4 dark:bg-slate-800 dark:text-white',
                  fieldError
                    ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/15'
                    : 'border-slate-200 focus:border-blue-500 focus:ring-blue-500/15 dark:border-white/10',
                )}
              />
            </div>
            <button
              type="submit"
              disabled={loading || scanningPhoto}
              className="inline-flex h-14 items-center justify-center gap-2 rounded-2xl bg-blue-700 px-8 text-sm font-black text-white shadow-lg shadow-blue-700/25 transition hover:bg-blue-800 disabled:cursor-wait disabled:opacity-70"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Search className="h-4 w-4" aria-hidden="true" />}
              {loading ? dt('Duke kërkuar…') : dt('Kërko raportimin')}
            </button>
            <input
              ref={photoScanInputRef}
              type="file"
              accept="image/*"
              onChange={handlePhotoTrackIdScan}
              className="hidden"
            />
            <button
              type="button"
              disabled={loading || scanningPhoto}
              onClick={() => photoScanInputRef.current?.click()}
              className="inline-flex h-14 items-center justify-center gap-2 rounded-2xl border-2 border-indigo-200 bg-indigo-50 px-5 text-xs font-black text-indigo-800 transition hover:bg-indigo-100 disabled:opacity-60 dark:border-indigo-500/30 dark:bg-indigo-950/50 dark:text-indigo-200"
            >
              {scanningPhoto ? <Loader2 className="h-4 w-4 animate-spin text-indigo-600" /> : <Camera className="h-4 w-4 text-indigo-600 dark:text-indigo-300" />}
              <span>{scanningPhoto ? dt('Skanim me AI...') : dt('Skano Foto / Dokument')}</span>
              <CheckCircle2 className="h-3.5 w-3.5 text-amber-500" />
            </button>
          </div>
          {fieldError ? (
            <p id="track-id-error" role="alert" className="mt-2.5 flex items-start gap-2 text-xs font-semibold text-rose-600 dark:text-rose-400">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {fieldError}
            </p>
          ) : (
            <p id="track-id-help" className="mt-2.5 text-xs text-slate-600 dark:text-slate-400">
              {dt('Track ID shfaqet në konfirmimin pas dërgimit të raportit dhe, nëse jeni kyçur, në njoftimet e llogarisë. Platforma nuk dërgon email konfirmimi.')}
            </p>
          )}

          {myReports.length > 0 && (
            <div className="mt-4 border-t border-slate-100 pt-4 dark:border-white/10">
              <p className="mb-2 text-xs font-black uppercase tracking-[0.18em] text-slate-600 dark:text-slate-400">{dt('Raportimet e dërguara nga kjo pajisje')}</p>
              <div className="flex flex-wrap gap-2">
                {myReports.map(item => (
                  <button
                    key={item.trackingId}
                    type="button"
                    onClick={() => { setInput(item.trackingId); void search(item.trackingId); }}
                    className="rounded-full border border-blue-200 bg-blue-50 px-3 py-1.5 font-mono text-xs font-bold text-blue-800 transition hover:bg-blue-100 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-200"
                  >
                    {item.trackingId}
                  </button>
                ))}
              </div>
            </div>
          )}
        </form>

        <div ref={resultRef} className="scroll-mt-24" aria-live="polite">
          {phase.kind === 'idle' && <IdleState />}
          {phase.kind === 'loading' && <LoadingState />}
          {phase.kind === 'error' && <ErrorState error={phase.error} onRetry={() => void search(input)} />}
          {phase.kind === 'found' && <ReportView report={phase.report} />}
          {phase.kind === 'sector' && <SectorCard status={phase.status} />}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 text-xs dark:border-white/10 dark:bg-slate-900">
          <Link to="/raportet-e-mia" className="inline-flex items-center gap-1.5 font-black text-blue-700 hover:underline dark:text-cyan-400">
            <span>← Të gjitha raportimet e mia</span>
          </Link>
          <Link to="/raporto" className="inline-flex items-center gap-1 font-bold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white">
            <span>+ Raporto problem të ri</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <AdBanner position="banner" slotIndex={2} slotLabel="Pozicioni 3 · Fund Gjurmimi" className="max-w-none" />
      </div>
    </div>
  );
}

/* ───────────────────────── states ───────────────────────── */

function IdleState() {
  const steps = [
    { icon: Copy, title: 'Kopjo Track ID', text: 'E gjen në konfirmimin e raportimit dhe në njoftimet e tua.' },
    { icon: Search, title: 'Kërko këtu', text: 'Shkruaje në fushën e kërkimit dhe shtyp “Kërko raportimin”.' },
    { icon: BadgeCheck, title: 'Ndiq rastin', text: 'Statusi, përgjigjet zyrtare dhe historia e plotë, të gjitha në një vend.' },
  ];
  return (
    <ol className="grid gap-4 md:grid-cols-3">
      {steps.map((step, index) => (
        <li key={step.title} className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
            <step.icon className="h-5 w-5" aria-hidden="true" />
          </span>
          <p className="mt-4 text-xs font-black uppercase tracking-widest text-slate-600 dark:text-slate-400">{dt('Hapi')} {index + 1}</p>
          <h2 className="mt-1 text-base font-black text-slate-900 dark:text-white">{dt(step.title)}</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">{dt(step.text)}</p>
        </li>
      ))}
    </ol>
  );
}

function LoadingState() {
  return (
    <div role="status" aria-label={dt('Duke ngarkuar raportimin')} className="animate-pulse space-y-4">
      <div className="h-40 rounded-3xl bg-slate-200 dark:bg-slate-800" />
      <div className="h-24 rounded-3xl bg-slate-200 dark:bg-slate-800" />
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <div className="h-72 rounded-3xl bg-slate-200 dark:bg-slate-800" />
        <div className="h-72 rounded-3xl bg-slate-200 dark:bg-slate-800" />
      </div>
    </div>
  );
}

function ErrorState({ error, onRetry }: { error: TrackLookupError; onRetry: () => void }) {
  const config = {
    invalid: { icon: AlertTriangle, title: 'Track ID i pavlefshëm', tone: 'amber' },
    not_found: { icon: FileSearch, title: 'Nuk u gjet asnjë raportim', tone: 'rose' },
    rate_limited: { icon: Hourglass, title: 'Shumë kërkime', tone: 'amber' },
    network: { icon: WifiOff, title: 'Pa lidhje me serverin', tone: 'slate' },
    server: { icon: AlertTriangle, title: 'Kërkimi nuk u krye', tone: 'rose' },
  }[error.kind];
  const Icon = config.icon;
  const tones: Record<string, string> = {
    rose: 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-100',
    amber: 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100',
    slate: 'border-slate-200 bg-white text-slate-900 dark:border-white/10 dark:bg-slate-900 dark:text-white',
  };
  return (
    <div role="alert" className={cn('rounded-3xl border p-6 sm:p-8', tones[config.tone])}>
      <div className="flex items-start gap-4">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/70 dark:bg-white/10"><Icon className="h-6 w-6" aria-hidden="true" /></span>
        <div className="min-w-0">
          <h2 className="text-lg font-black">{dt(config.title)}</h2>
          <p className="mt-1 text-sm leading-relaxed opacity-90">{error.message}</p>
          {error.kind === 'not_found' && (
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm opacity-90">
              <li>{dt('Kontrolloni nëse keni shkruar saktë shkronjat dhe vizat.')}</li>
              <li>{dt('Kopjojeni Track ID-në direkt nga konfirmimi për të shmangur gabimet.')}</li>
            </ul>
          )}
          {error.kind === 'rate_limited' && error.retryAfter ? (
            <p className="mt-2 text-sm font-bold">{dt('Provoni përsëri pas')} {Math.ceil(error.retryAfter / 60)} {dt('minutash.')}</p>
          ) : null}
          {(error.kind === 'network' || error.kind === 'server') && (
            <button type="button" onClick={onRetry} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-black text-white transition hover:bg-slate-700 dark:bg-white dark:text-slate-900">
              {dt('Provo përsëri')} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── result ───────────────────────── */

function copy(text: string, success: string) {
  navigator.clipboard.writeText(text).then(
    () => toast.success(success),
    () => toast.error(dt('Nuk u kopjua. Provoni përsëri.')),
  );
}

function phaseDescription(step: JourneyStep, report: PublicTrackView): string {
  if (step.id === 'submitted') return 'Raportimi u regjistrua në sistem me Track ID unik dhe skedarët e bashkëngjitur u ruajtën.';
  if (step.id === 'review') return 'Ekipi i moderimit po verifikon të dhënat, lokacionin dhe provat vizuale para publikimit.';
  if (step.id === 'rejected') return report.rejection?.reason ? `Arsyeja e refuzimit: ${report.rejection.reason}` : 'Raportimi nuk kaloi verifikimin e moderimit.';
  if (step.id === 'approved') return 'Raportimi u miratua, u publikua në hartë dhe në regjistrin publik.';
  if (step.id === 'assigned') return `Rasti u dërgua zyrtarisht te: ${report.institution.name || 'institucioni përgjegjës'}.`;
  if (step.id === 'progress') return 'Institucioni ka nisur trajtimin e problemit në terren.';
  if (step.id === 'response') return 'Institucioni ka publikuar përgjigje zyrtare (shiko skedën Përgjigjet).';
  if (step.id === 'resolved') return 'Problemi është raportuar si i zgjidhur dhe pret konfirmimin përfundimtar.';
  return 'Faza përfundimtare e verifikimit dhe mbylljes së rastit nga platforma.';
}

function ReportView({ report }: { report: PublicTrackView }) {
  const [activeTab, setActiveTab] = useState<'overview' | 'responses' | 'history'>('overview');
  const meta = statusMeta(report.status);
  const tone = TONE_CLASSES[meta.tone];
  const journey = buildJourney(report);
  const currentIdx = Math.max(
    0,
    journey.findIndex((step) => step.state === 'current' || step.state === 'rejected'),
  );
  const [selectedPhaseIdx, setSelectedPhaseIdx] = useState<number>(currentIdx);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  useEffect(() => {
    setSelectedPhaseIdx(currentIdx);
    setLightboxIdx(null);
  }, [report.trackingId, currentIdx]);

  const current = journey[currentIdx] ?? journey[journey.length - 1];
  const activePhase = journey[selectedPhaseIdx] ?? current;
  const link = `${window.location.origin}/trackid/detaje?id=${encodeURIComponent(report.trackingId)}`;

  // Merge server evidence with any locally saved citizen uploads for this Track ID
  const mediaItems = React.useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ url: string; type: 'image' | 'video'; name?: string }> = [];
    for (const m of report.evidence.items ?? []) {
      if ((m.type === 'image' || m.type === 'video') && m.url && !seen.has(m.url)) {
        seen.add(m.url);
        list.push({ url: m.url, type: m.type });
      }
    }
    const localMatch = getGuestReportHistory().find(
      (h) => normalizeTrackingId(h.trackingId || '') === normalizeTrackingId(report.trackingId),
    );
    if (localMatch) {
      for (const m of localMatch.media ?? []) {
        if ((m.type === 'image' || m.type === 'video') && m.url && !seen.has(m.url)) {
          seen.add(m.url);
          list.push({ url: m.url, type: m.type, name: m.name });
        }
      }
      for (const imgUrl of localMatch.images ?? []) {
        if (imgUrl && !seen.has(imgUrl)) {
          seen.add(imgUrl);
          list.push({ url: imgUrl, type: 'image' });
        }
      }
    }
    return list;
  }, [report.evidence.items, report.trackingId]);

  useEffect(() => {
    if (lightboxIdx === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIdx(null);
      if (e.key === 'ArrowLeft') setLightboxIdx((i) => (i === null ? null : (i - 1 + mediaItems.length) % mediaItems.length));
      if (e.key === 'ArrowRight') setLightboxIdx((i) => (i === null ? null : (i + 1) % mediaItems.length));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxIdx, mediaItems.length]);

  const hasMedia = mediaItems.length > 0;
  const responsesCount = report.officialResponses?.length ?? 0;
  const historyCount = report.timeline?.length ?? 0;
  const isRejected = report.status === 'Rejected';
  const activeLightboxItem = lightboxIdx !== null ? mediaItems[lightboxIdx] : null;

  return (
    <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-slate-900">
      {/* 1. Compact Header: Track ID + Status + Title */}
      <div className="space-y-3 border-b border-slate-100 p-4 sm:p-6 dark:border-white/10">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => copy(report.trackingId, dt('Track ID u kopjua.'))}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs font-black text-slate-900 transition hover:border-blue-400 hover:text-blue-700 dark:border-white/10 dark:bg-slate-800 dark:text-white"
              aria-label={dt('Kopjo Track ID')}
            >
              <span>{report.trackingId}</span>
              <Copy className="h-3 w-3" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => copy(link, dt('Lidhja u kopjua.'))}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-xs font-bold text-slate-500 hover:text-blue-700 dark:text-slate-400"
            >
              <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{dt('Kopjo lidhjen')}</span>
            </button>
          </div>
          <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-black', tone.badge)}>
            <span className={cn('h-2 w-2 rounded-full', tone.dot)} aria-hidden="true" />
            {statusLabel(report.status)}
          </span>
        </div>

        <h2 className="font-serif text-xl font-black leading-snug tracking-tight text-slate-950 sm:text-2xl dark:text-white">
          {report.title}
        </h2>

        {/* Interactive Clickable Phases Bar (tap any phase in order!) */}
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400">
            <span>{dt('Faza aktuale')}: <strong className="text-slate-900 dark:text-white">{dt(current.label)}</strong></span>
            <span>{formatDate(report.createdAt)}</span>
          </div>
          <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${journey.length}, minmax(0, 1fr))` }}>
            {journey.map((step, idx) => {
              const selected = idx === selectedPhaseIdx;
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => setSelectedPhaseIdx(idx)}
                  className={cn(
                    'group rounded-xl border p-2 text-left transition',
                    selected
                      ? 'border-blue-500 bg-blue-50/70 ring-1 ring-blue-500/40 dark:border-blue-400 dark:bg-blue-950/40'
                      : 'border-slate-200/70 bg-slate-50/60 hover:border-blue-300 dark:border-white/10 dark:bg-slate-800/40',
                  )}
                >
                  <span
                    className={cn(
                      'block h-1.5 rounded-full',
                      step.state === 'done' && 'bg-emerald-500',
                      step.state === 'current' && 'bg-blue-600',
                      step.state === 'rejected' && 'bg-rose-600',
                      step.state === 'upcoming' && 'bg-slate-300 dark:bg-white/15',
                    )}
                  />
                  <span className="mt-1.5 block truncate text-[10.5px] font-extrabold text-slate-800 dark:text-slate-100">
                    {idx + 1}. {dt(step.label)}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Selected Phase Detail Card with Para / Pas stepping */}
          {activePhase && (
            <div className="flex flex-col justify-between gap-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/80 p-3 sm:flex-row sm:items-center dark:border-white/10 dark:bg-slate-800/50">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-blue-600 px-2 py-0.5 text-[10px] font-black text-white">
                    Faza {selectedPhaseIdx + 1} / {journey.length}
                  </span>
                  <span className="text-xs font-black text-slate-900 dark:text-white">
                    {dt(activePhase.label)}
                  </span>
                  {activePhase.date && (
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      · {formatDate(activePhase.date, true)}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {phaseDescription(activePhase, report)}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  disabled={selectedPhaseIdx <= 0}
                  onClick={() => setSelectedPhaseIdx((i) => Math.max(0, i - 1))}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-slate-700 transition hover:bg-slate-100 disabled:opacity-40 dark:border-white/10 dark:bg-slate-900 dark:text-slate-200"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>Para</span>
                </button>
                <button
                  type="button"
                  disabled={selectedPhaseIdx >= journey.length - 1}
                  onClick={() => setSelectedPhaseIdx((i) => Math.min(journey.length - 1, i + 1))}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-slate-700 transition hover:bg-slate-100 disabled:opacity-40 dark:border-white/10 dark:bg-slate-900 dark:text-slate-200"
                >
                  <span>Pas</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Concise Rejection Banner if rejected */}
        {isRejected && report.rejection?.reason && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50/80 p-3 text-xs text-rose-900 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-200">
            <p className="font-black">Arsyeja e refuzimit: <span className="font-semibold">{report.rejection.reason}</span></p>
            {report.rejection.deleteAt && (
              <p className="mt-1 text-[11px] opacity-80">
                Fshirje automatike e skedarëve: {formatDate(report.rejection.deleteAt, true)}
              </p>
            )}
          </div>
        )}
      </div>

      {/* 2. Photos & Videos Gallery with 1-Click "Shiko (View)" + Fullscreen Para / Pas Lightbox */}
      {hasMedia && (
        <div className="border-b border-slate-100 bg-slate-50/60 p-4 sm:px-6 dark:border-white/10 dark:bg-slate-950/40">
          <div className="mb-2.5 flex items-center justify-between">
            <p className="text-xs font-black text-slate-800 dark:text-white">
              Fotot dhe videot e ngarkuara ({mediaItems.length})
            </p>
            <button
              type="button"
              onClick={() => setLightboxIdx(0)}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-black text-white shadow-xs hover:bg-blue-700"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Shiko të gjitha</span>
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {mediaItems.map((item, idx) => (
              <button
                key={`${item.url}-${idx}`}
                type="button"
                onClick={() => setLightboxIdx(idx)}
                className="group relative aspect-square overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 text-left shadow-2xs transition hover:border-blue-500 dark:border-white/10"
              >
                {item.type === 'image' ? (
                  <img
                    src={item.url}
                    alt={`Foto ${idx + 1}`}
                    loading="lazy"
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div className="relative flex h-full w-full items-center justify-center bg-slate-950">
                    <video
                      src={item.url}
                      muted
                      playsInline
                      preload="metadata"
                      className="h-full w-full object-cover opacity-80"
                    />
                    <span className="absolute flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-slate-950 shadow-md">
                      <Film className="h-5 w-5" />
                    </span>
                  </div>
                )}
                <span className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/80 via-black/40 to-transparent px-2.5 py-2 text-[11px] font-black text-white">
                  <span>{item.type === 'video' ? `Video ${idx + 1}` : `Foto ${idx + 1}`}</span>
                  <span className="inline-flex items-center gap-1 rounded-md bg-white/20 px-1.5 py-0.5 backdrop-blur-sm">
                    <Eye className="h-3 w-3" />
                    <span>View</span>
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Fullscreen Lightbox Viewer with Para / Pas Navigation */}
      {activeLightboxItem && lightboxIdx !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Shikuesi i fotove dhe videove"
          className="fixed inset-0 z-[10050] flex flex-col bg-slate-950/95 p-4 text-white backdrop-blur-md"
          onClick={() => setLightboxIdx(null)}
        >
          {/* Top Bar */}
          <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-2 pb-3" onClick={(e) => e.stopPropagation()}>
            <span className="rounded-full bg-white/10 px-3 py-1 font-mono text-xs font-black">
              {lightboxIdx + 1} / {mediaItems.length} · {activeLightboxItem.type === 'video' ? 'Video' : 'Foto'}
            </span>
            <div className="flex items-center gap-2">
              <a
                href={activeLightboxItem.url}
                download
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-white/10 px-3 text-xs font-bold hover:bg-white/20"
              >
                <Download className="h-4 w-4" />
                <span>Shkarko</span>
              </a>
              <button
                type="button"
                onClick={() => setLightboxIdx(null)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 hover:bg-white/20"
                aria-label="Mbyll"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Center Media + Para / Pas Buttons */}
          <div
            className="relative mx-auto flex min-h-0 w-full max-w-5xl flex-1 items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            {mediaItems.length > 1 && (
              <button
                type="button"
                onClick={() => setLightboxIdx((lightboxIdx - 1 + mediaItems.length) % mediaItems.length)}
                className="absolute left-1 z-10 inline-flex items-center gap-1 rounded-2xl bg-black/65 px-3 py-2.5 text-xs font-black text-white ring-1 ring-white/20 transition hover:bg-black/85 sm:left-3"
              >
                <ChevronLeft className="h-5 w-5" />
                <span className="hidden sm:inline">Para</span>
              </button>
            )}

            {activeLightboxItem.type === 'image' ? (
              <img
                src={activeLightboxItem.url}
                alt={`Media ${lightboxIdx + 1}`}
                className="max-h-[75vh] max-w-full rounded-2xl object-contain shadow-2xl"
              />
            ) : (
              <video
                key={activeLightboxItem.url}
                src={activeLightboxItem.url}
                controls
                autoPlay
                playsInline
                className="max-h-[75vh] max-w-full rounded-2xl bg-black shadow-2xl"
              />
            )}

            {mediaItems.length > 1 && (
              <button
                type="button"
                onClick={() => setLightboxIdx((lightboxIdx + 1) % mediaItems.length)}
                className="absolute right-1 z-10 inline-flex items-center gap-1 rounded-2xl bg-black/65 px-3 py-2.5 text-xs font-black text-white ring-1 ring-white/20 transition hover:bg-black/85 sm:right-3"
              >
                <span className="hidden sm:inline">Pas</span>
                <ChevronRight className="h-5 w-5" />
              </button>
            )}
          </div>

          {/* Bottom Thumbnail Strip */}
          {mediaItems.length > 1 && (
            <div
              className="mx-auto mt-3 flex max-w-full items-center gap-2 overflow-x-auto pb-1"
              onClick={(e) => e.stopPropagation()}
            >
              {mediaItems.map((m, idx) => (
                <button
                  key={`${m.url}-thumb-${idx}`}
                  type="button"
                  onClick={() => setLightboxIdx(idx)}
                  className={cn(
                    'h-12 w-12 shrink-0 overflow-hidden rounded-xl border-2 transition',
                    idx === lightboxIdx ? 'border-blue-400 opacity-100' : 'border-transparent opacity-55 hover:opacity-90',
                  )}
                >
                  {m.type === 'image' ? (
                    <img src={m.url} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-slate-800">
                      <Film className="h-4 w-4 text-white" />
                    </div>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 3. Clean 3-Tab Switcher inside the SAME card */}
      <nav
        role="tablist"
        aria-label="Detajet e raportimit"
        className="flex items-center gap-1 border-b border-slate-100 bg-slate-50/70 px-4 py-2 sm:px-6 dark:border-white/10 dark:bg-slate-950/50"
      >
        {([
          ['overview', 'Përmbledhja'],
          ['responses', `Përgjigjet (${responsesCount})`],
          ['history', `Historiku (${historyCount})`],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            onClick={() => setActiveTab(id)}
            className={cn(
              'min-h-9 flex-1 rounded-xl px-3 text-xs font-extrabold transition sm:flex-none',
              activeTab === id
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
            )}
          >
            {label}
          </button>
        ))}
      </nav>

      {/* 4. Tab Body — Everything fits cleanly on 1 phone screen! */}
      <div className="p-4 sm:p-6">
        {activeTab === 'overview' && (
          <div className="space-y-4">
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-800 dark:text-slate-200">
              {report.description || 'Nuk ka përshkrim shtesë.'}
            </p>
            <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              <Detail icon={MapPin} label={dt('Vendndodhja')} value={[report.municipality, report.address].filter(Boolean).join(' · ') || '—'} />
              <Detail icon={Building2} label={dt('Institucioni')} value={report.institution.name || 'Në caktim'} />
              <Detail icon={Tag} label={dt('Kategoria')} value={report.category || '—'} />
              <Detail icon={Clock3} label={dt('Përditësimi i fundit')} value={formatDate(report.lastUpdate, true)} />
            </dl>
            {!hasMedia && report.evidence.totalCount > 0 && (
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                Keni bashkëngjitur {report.evidence.totalCount} media — shfaqen publikisht sapo raportimi të miratohet.
              </p>
            )}
          </div>
        )}

        {activeTab === 'responses' && (
          <div className="space-y-3">
            {responsesCount === 0 ? (
              <p className="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-xs font-semibold text-slate-500 dark:border-white/10 dark:text-slate-400">
                Ende nuk është publikuar asnjë përgjigje zyrtare nga institucioni.
              </p>
            ) : (
              report.officialResponses.map((r, i) => (
                <div key={i} className="rounded-2xl border border-blue-200/80 bg-blue-50/50 p-3.5 dark:border-blue-500/25 dark:bg-blue-950/25">
                  <p className="text-xs font-black text-blue-900 dark:text-blue-200">
                    {r.institution || report.institution.name || 'Institucioni'} · {formatDate(r.date, true)}
                  </p>
                  <p className="mt-1 whitespace-pre-line text-sm text-slate-800 dark:text-slate-100">{r.text}</p>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'history' && (
          <ol className="space-y-2.5 border-l-2 border-slate-200 pl-3.5 dark:border-white/10">
            {report.timeline.slice().reverse().map((ev, i) => (
              <li key={i} className="text-xs">
                <p className="font-black text-slate-900 dark:text-white">{statusLabel(ev.status)}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{formatDate(ev.date, true)}</p>
                {ev.comment && <p className="mt-0.5 text-slate-700 dark:text-slate-300">{ev.comment}</p>}
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}

function Chip({ icon: Icon, children }: { icon: React.ComponentType<{ className?: string }>; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 dark:bg-slate-800">
      <Icon className="h-3.5 w-3.5 text-slate-600 dark:text-slate-400" /> {children}
    </span>
  );
}

function Card({ title, icon: Icon, children, tone }: { title: string; icon: React.ComponentType<{ className?: string }>; children: React.ReactNode; tone?: string }) {
  return (
    <section className={cn('rounded-3xl border bg-white p-5 shadow-xs dark:bg-slate-900 sm:p-7', tone ?? 'border-slate-200 dark:border-white/10')}>
      <h3 className="mb-4 flex items-center gap-2.5 text-base font-black text-slate-950 dark:text-white">
        <Icon className="h-4.5 w-4.5 text-blue-700 dark:text-blue-300" /> {title}
      </h3>
      {children}
    </section>
  );
}

/* ───────────────────────── progress ───────────────────────── */

function StepDot({ step, index }: { step: JourneyStep; index: number }) {
  const done = step.state === 'done';
  return (
    <span
      className={cn(
        'grid h-9 w-9 shrink-0 place-items-center rounded-full border-2 text-xs font-black transition',
        done && 'border-emerald-500 bg-emerald-500 text-white',
        step.state === 'current' && 'border-blue-600 bg-blue-600 text-white ring-4 ring-blue-600/20',
        step.state === 'rejected' && 'border-rose-600 bg-rose-600 text-white ring-4 ring-rose-600/20',
        step.state === 'upcoming' && 'border-slate-300 bg-white text-slate-400 dark:border-white/20 dark:bg-slate-900',
      )}
    >
      {done ? <CheckCircle2 className="h-4.5 w-4.5" aria-hidden="true" /> : step.state === 'rejected' ? <XCircle className="h-4.5 w-4.5" aria-hidden="true" /> : index + 1}
    </span>
  );
}

function Journey({ steps, current }: { steps: JourneyStep[]; current: JourneyStep }) {
  return (
    <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-5 dark:border-white/10 dark:bg-slate-800/30 sm:px-7">
      <p className="mb-4 text-xs font-bold text-slate-600 dark:text-slate-400">
        {dt('Faza aktuale')}: <span className="font-black text-slate-900 dark:text-white">{dt(current.label)}</span>
        {current.date ? <span> · {formatDate(current.date)}</span> : null}
      </p>

      {/* Phones: a vertical path, so no stage is cut off at the edge of the screen. */}
      <ol className="md:hidden">
        {steps.map((step, index) => {
          const last = index === steps.length - 1;
          return (
            <li key={step.id} className="relative flex gap-3.5 pb-5 last:pb-0" aria-current={step.state === 'current' || step.state === 'rejected' ? 'step' : undefined}>
              {!last && <span aria-hidden="true" className={cn('absolute left-[17px] top-9 bottom-0 w-0.5 rounded-full', step.state === 'done' ? 'bg-emerald-400' : 'bg-slate-200 dark:bg-white/15')} />}
              <StepDot step={step} index={index} />
              <div className="min-w-0 pt-1.5">
                <p className={cn('text-sm font-black leading-tight', step.state === 'upcoming' ? 'text-slate-400' : 'text-slate-900 dark:text-white')}>{dt(step.label)}</p>
                <p className="mt-0.5 text-xs text-slate-400">{step.date && step.state !== 'upcoming' ? formatDate(step.date) : step.state === 'upcoming' ? dt('Në pritje') : ''}</p>
              </div>
            </li>
          );
        })}
      </ol>

      <ol className="hidden md:grid" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((step, index) => (
          <li key={step.id} className="min-w-0 flex-1" aria-current={step.state === 'current' || step.state === 'rejected' ? 'step' : undefined}>
            <div className="flex items-center">
              <StepDot step={step} index={index} />
              {index < steps.length - 1 && (
                <span aria-hidden="true" className={cn('ml-2 h-0.5 flex-1 rounded-full', step.state === 'done' ? 'bg-emerald-400' : 'bg-slate-200 dark:bg-white/15')} />
              )}
            </div>
            <p className={cn('mt-2.5 pr-2 text-xs font-black leading-tight', step.state === 'upcoming' ? 'text-slate-400' : 'text-slate-900 dark:text-white')}>{dt(step.label)}</p>
            <p className="mt-0.5 text-xs text-slate-400">{step.date && step.state !== 'upcoming' ? formatDate(step.date) : step.state === 'upcoming' ? dt('Në pritje') : ''}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

/* ───────────────────────── details ───────────────────────── */

function DescriptionCard({ report }: { report: PublicTrackView }) {
  const [expanded, setExpanded] = useState(false);
  const long = report.description.length > DESCRIPTION_PREVIEW;
  return (
    <Card title={dt('Përshkrimi i raportimit')} icon={MessageSquareText}>
      <div className="relative">
        <p className={cn(
          'whitespace-pre-wrap break-words text-[15px] leading-8 text-slate-700 dark:text-slate-300',
          long && !expanded && 'max-h-52 overflow-hidden',
        )}>
          {report.description}
        </p>
        {long && !expanded && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-white to-transparent dark:from-slate-900" />
        )}
      </div>
      {long && (
        <button
          type="button"
          onClick={() => setExpanded(value => !value)}
          aria-expanded={expanded}
          className="mt-3 inline-flex min-h-9 items-center gap-1.5 text-xs font-black text-blue-700 hover:text-blue-900 dark:text-blue-300"
        >
          {expanded ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
          {expanded ? dt('Shfaq më pak') : dt('Lexo përshkrimin e plotë')}
        </button>
      )}
      <dl className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-100 pt-4 text-xs sm:text-sm dark:border-white/10">
        <Detail icon={MapPin} label={dt('Vendndodhja')} value={[report.address, report.municipality].filter(Boolean).join(', ') || dt('Nuk është dhënë')} />
        <Detail icon={Calendar} label={dt('Data e dërgimit')} value={formatDate(report.createdAt, true)} />
        <Detail icon={Tag} label={dt('Kategoria')} value={[report.category, report.topic].filter(Boolean).join(' · ') || '—'} />
        <Detail icon={Clock3} label={dt('Përditësimi i fundit')} value={formatDate(report.lastUpdate, true)} />
      </dl>
    </Card>
  );
}

function Detail({ icon: Icon, label, value }: { icon: React.ComponentType<{ className?: string }>; label: string; value: string }) {
  return (
    <div className="flex items-start gap-2 rounded-xl bg-slate-50 p-2.5 sm:p-3 dark:bg-slate-800/60">
      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-700 dark:text-blue-300" />
      <div className="min-w-0">
        <dt className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">{label}</dt>
        <dd className="mt-0.5 break-words text-xs font-bold leading-snug text-slate-800 sm:text-sm dark:text-slate-100">{value}</dd>
      </div>
    </div>
  );
}

function InstitutionCard({ report }: { report: PublicTrackView }) {
  const due = report.institution.responseDueAt ? new Date(report.institution.responseDueAt) : null;
  const finished = ['Resolved', 'Closed', 'Rejected'].includes(report.status);
  const late = due && !finished && due.getTime() < Date.now();
  return (
    <Card title={dt('Institucioni përgjegjës')} icon={Building2}>
      <p className="text-sm font-black text-slate-900 dark:text-white">{report.institution.name || dt('Në pritje të caktimit')}</p>
      {report.institution.office && <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{dt('Zyra')}: {report.institution.office}</p>}
      {report.institution.level && <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{dt('Niveli')}: {report.institution.level}</p>}
      {due && (
        <div className={cn('mt-4 rounded-2xl border p-3.5 text-xs', late ? 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-100' : 'border-blue-100 bg-blue-50 text-blue-900 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-100')}>
          <p className="font-black">{finished ? dt('Afati i përgjigjes') : late ? dt('Afati i përgjigjes ka kaluar') : dt('Afati i përgjigjes')}</p>
          <p className="mt-0.5">{formatDate(report.institution.responseDueAt, true)}</p>
        </div>
      )}
    </Card>
  );
}

function EvidenceCard({ report }: { report: PublicTrackView }) {
  const { evidence } = report;
  const photos = evidence.items.filter(item => item.type === 'image').length;
  const videos = evidence.items.filter(item => item.type === 'video').length;
  const summary = [photos ? `${photos} ${dt(photos === 1 ? 'foto' : 'foto')}` : '', videos ? `${videos} ${dt(videos === 1 ? 'video' : 'video')}` : ''].filter(Boolean).join(' · ');
  const visible = evidence.published || evidence.ownerView;
  return (
    <Card title={evidence.ownerView ? dt('Fotot dhe videot që dërgove') : dt('Dëshmitë e raportimit')} icon={ShieldCheck}>
      {visible && evidence.items.length > 0 ? (
        <>
          <p className="-mt-2 mb-4 text-xs font-semibold text-slate-500 dark:text-slate-400">
            {summary || `${evidence.items.length} ${dt('skedarë')}`}
            {evidence.ownerView && !evidence.published ? ` · ${dt('I dukshëm vetëm për ty derisa raportimi të shqyrtohet')}` : ''}
          </p>
          <MediaGallery items={evidence.items} label={dt('Dëshmi e dërguar')} />
        </>
      ) : evidence.totalCount > 0 ? (
        <p className="rounded-2xl bg-amber-50 p-4 text-sm leading-relaxed text-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
          <Lock className="mb-1 h-4 w-4" aria-hidden="true" />
          {evidence.totalCount} {dt('dëshmi janë ngarkuar. Ti i sheh kur hap këtë faqe nga pajisja ose llogaria me të cilën e dërgove raportimin; publiku i sheh vetëm pasi raportimi të shqyrtohet nga një recensues.')}
        </p>
      ) : (
        <p className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">{dt('Ky raportim nuk ka foto ose dokumente të bashkangjitura.')}</p>
      )}
    </Card>
  );
}

function PrivacyCard({ report }: { report: PublicTrackView }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900">
      {report.isAnonymous ? <ShieldOff className="mt-0.5 h-4 w-4 shrink-0 text-slate-600 dark:text-slate-400" aria-hidden="true" /> : <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />}
      <div className="text-xs leading-relaxed">
        <p className="font-black text-slate-900 dark:text-white">{report.isAnonymous ? dt('Raportim anonim') : dt('Të dhënat e raportuesit janë private')}</p>
        <p className="mt-1 text-slate-600 dark:text-slate-400">
          {dt('Kjo faqe nuk shfaq emrin, kontaktin ose të dhëna të tjera personale të raportuesit, as shënimet e brendshme të stafit.')}
        </p>
      </div>
    </div>
  );
}

/* ───────────────────────── resolution + responses + history ───────────────────────── */

function ResolutionCard({ report }: { report: PublicTrackView }) {
  const { resolution, rejection } = report;

  if (rejection) {
    return (
      <Card title={dt('Raportimi u refuzua')} icon={XCircle} tone="border-rose-200 dark:border-rose-900/60">
        <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          {rejection.reason || dt('Nuk është publikuar arsye e detajuar për këtë vendim.')}
        </p>
        <p className="mt-3 text-xs text-slate-600 dark:text-slate-400">
          {rejection.institution ? `${rejection.institution} · ` : ''}{formatDate(rejection.date, true)}
        </p>
        <div className="mt-4 flex items-start gap-3 rounded-2xl border border-rose-100 bg-rose-50/70 p-3.5 text-xs leading-relaxed text-rose-900 dark:border-rose-900/40 dark:bg-rose-950/30 dark:text-rose-100">
          <Trash2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            <span className="font-black">{dt('Fshirje automatike')}</span>
            {' · '}
            {rejection.deleteAt
              ? <>{dt('Ky raportim, fotot dhe videot e tij fshihen përgjithmonë nga sistemi më')} <strong>{formatDate(rejection.deleteAt, true)}</strong>{' '}(<DeleteCountdown at={rejection.deleteAt} />).</>
              : dt('Ky raportim, fotot dhe videot e tij fshihen përgjithmonë nga sistemi 24 orë pas refuzimit.')}
            {' '}{dt('Ruaji çfarë të të duhet para kësaj kohe.')}
          </p>
        </div>
      </Card>
    );
  }
  if (resolution.state === 'none') return null;

  const verified = resolution.state === 'verified';
  const awaiting = resolution.state === 'awaiting_verification';
  const heading = verified ? dt('E zgjidhur dhe e verifikuar') : awaiting ? dt('E raportuar si e zgjidhur, në pritje të verifikimit') : dt('Raportimi u mbyll');

  return (
    <Card
      title={heading}
      icon={verified ? BadgeCheck : awaiting ? Hourglass : Lock}
      tone={verified ? 'border-emerald-200 dark:border-emerald-900/60' : awaiting ? 'border-amber-200 dark:border-amber-900/60' : undefined}
    >
      {awaiting && (
        <p className="mb-4 rounded-2xl bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
          {dt('Zgjidhja është deklaruar nga institucioni dhe ende nuk është verifikuar në mënyrë të pavarur nga stafi i platformës.')}
        </p>
      )}
      {verified && (
        <p className="mb-4 rounded-2xl bg-emerald-50 p-3.5 text-xs leading-relaxed text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100">
          {dt('Zgjidhja u verifikua nga stafi i platformës përpara mbylljes së rastit.')}
        </p>
      )}

      <div className="space-y-4">
        <div>
          <p className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-400">
            {dt('Zgjidhja e deklaruar nga institucioni')}{resolution.resolvedBy ? ` · ${resolution.resolvedBy}` : ''}
          </p>
          <p className="mt-1.5 whitespace-pre-wrap text-sm leading-7 text-slate-700 dark:text-slate-300">
            {resolution.explanation || dt('Institucioni nuk ka publikuar shpjegim të detajuar për zgjidhjen.')}
          </p>
          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">{dt('Data e përfundimit')}: {formatDate(resolution.resolvedAt, true)}</p>
        </div>

        {resolution.evidenceUrl && (
          <figure>
            <a href={resolution.evidenceUrl} target="_blank" rel="noreferrer noopener">
              <img src={resolution.evidenceUrl} alt={dt('Dëshmia pas zgjidhjes')} loading="lazy" className="max-h-80 w-full rounded-2xl object-cover" />
            </a>
            <figcaption className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">{dt('Foto e dorëzuar si dëshmi e zgjidhjes')}</figcaption>
          </figure>
        )}

        {resolution.verifiedAt && (
          <div className="border-t border-slate-100 pt-4 dark:border-white/10">
            <p className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-400">{dt('Verifikimi')}</p>
            {resolution.verificationNote && <p className="mt-1.5 whitespace-pre-wrap text-sm leading-7 text-slate-700 dark:text-slate-300">{resolution.verificationNote}</p>}
            <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">{formatDate(resolution.verifiedAt, true)}</p>
          </div>
        )}
      </div>
    </Card>
  );
}

function DeleteCountdown({ at }: { at: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const left = Date.parse(at) - now;
  if (!Number.isFinite(left)) return null;
  if (left <= 0) return <>{dt('fshirja po kryhet')}</>;
  const hours = Math.floor(left / 3_600_000);
  const minutes = Math.floor((left % 3_600_000) / 60_000);
  return <><Timer className="mb-0.5 inline h-3 w-3" aria-hidden="true" /> {dt('edhe')} {hours > 0 ? `${hours} ${dt('orë')} ` : ''}{minutes} {dt('min')}</>;
}

function OfficialResponses({ report }: { report: PublicTrackView }) {
  const responses = [...report.officialResponses].reverse();
  return (
    <Card title={dt('Përgjigjet zyrtare')} icon={Building2}>
      {responses.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 p-5 text-center dark:border-white/15">
          <Hourglass className="mx-auto h-6 w-6 text-slate-300" aria-hidden="true" />
          <p className="mt-2 text-sm font-bold text-slate-700 dark:text-slate-200">{dt('Ende nuk është publikuar asnjë përgjigje zyrtare.')}</p>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            {dt('Kur institucioni përgjegjës të publikojë një përgjigje për këtë raportim, ajo do të shfaqet këtu me datën dhe përmbajtjen e plotë.')}
          </p>
        </div>
      ) : (
        <ul className="space-y-4">
          {responses.map(response => (
            <li key={response.id} className="rounded-2xl border border-blue-100 bg-blue-50/60 p-4 dark:border-blue-900/40 dark:bg-blue-950/20 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-sm font-black text-slate-900 dark:text-white">
                  <Building2 className="h-4 w-4 text-blue-700 dark:text-blue-300" aria-hidden="true" /> {response.institution}
                </span>
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">{formatDate(response.date, true)}</span>
              </div>
              <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-7 text-slate-700 dark:text-slate-300">{response.text}</p>
              {response.attachments.length > 0 && (
                <div className="mt-3"><MediaGallery items={response.attachments} size="compact" label={dt('Bashkëngjitje e përgjigjes')} /></div>
              )}
              <p className="mt-3 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">{dt('Statusi në atë moment')}: {statusLabel(response.status)}</p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

const SOURCE_LABEL: Record<string, string> = {
  admin: 'Administrata', municipality: 'Komuna', agent: 'Agjenti i platformës', system: 'Sistemi', citizen: 'Qytetari',
};

function History({ report }: { report: PublicTrackView }) {
  const events = report.timeline;
  const [showAll, setShowAll] = useState(false);
  const ordered = [...events].reverse();
  const visible = showAll ? ordered : ordered.slice(0, 6);
  return (
    <Card title={`${dt('Historiku i përditësimeve')} (${events.length})`} icon={Clock3}>
      <ol className="relative space-y-5 pl-9 before:absolute before:bottom-3 before:left-[13px] before:top-3 before:w-0.5 before:rounded-full before:bg-slate-200 dark:before:bg-white/10">
        {visible.map((event, index) => {
          const meta = statusMeta(event.status);
          const tone = TONE_CLASSES[meta.tone];
          const latest = index === 0;
          const changed = event.previousStatus && event.previousStatus !== event.status;
          const files = event.attachments.length;
          return (
            <li key={event.id} className="relative">
              <span aria-hidden="true" className={cn('absolute -left-9 top-3 grid h-7 w-7 place-items-center rounded-full border-4 border-white text-white dark:border-slate-900', tone.dot)}>
                {event.status === 'Rejected' ? <XCircle className="h-3 w-3" /> : ['Resolved', 'Closed'].includes(event.status) ? <CheckCircle2 className="h-3 w-3" /> : null}
              </span>
              <article className={cn('overflow-hidden rounded-2xl border', latest ? 'border-blue-200 bg-blue-50/40 dark:border-blue-900/50 dark:bg-blue-950/20' : 'border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900')}>
                <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-slate-100 px-4 py-3 dark:border-white/10">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className={cn('rounded-full border px-2.5 py-0.5 text-xs font-black', tone.badge)}>{statusLabel(event.status)}</span>
                    {latest && <span className="rounded-full bg-blue-700 px-2 py-0.5 text-xs font-black uppercase tracking-wide text-white">{dt('Më e fundit')}</span>}
                  </span>
                  <time dateTime={event.date} className="text-xs font-semibold text-slate-500">{formatDate(event.date, true)}</time>
                </header>
                <div className="space-y-3 px-4 py-3.5">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <p className="inline-flex items-center gap-1.5 text-xs font-black text-slate-800 dark:text-slate-100">
                      <Building2 className="h-3.5 w-3.5 text-blue-700 dark:text-blue-300" aria-hidden="true" /> {event.institution}
                    </p>
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-400">{dt(SOURCE_LABEL[event.source] ?? 'Sistemi')}</span>
                  </div>
                  {changed ? (
                    <p className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600 dark:bg-white/5 dark:text-slate-300">
                      {statusLabel(event.previousStatus)} <span aria-hidden="true">→</span> {statusLabel(event.status)}
                    </p>
                  ) : event.previousStatus ? (
                    <p className="text-xs font-semibold text-slate-500">{dt('Përditësim brenda statusit')} “{statusLabel(event.status)}”</p>
                  ) : null}
                  {event.comment ? (
                    <p className="whitespace-pre-wrap break-words rounded-xl bg-slate-50 p-3 text-sm leading-7 text-slate-700 dark:bg-slate-800/60 dark:text-slate-200">{event.comment}</p>
                  ) : null}
                  {files > 0 && (
                    <div>
                      <p className="mb-2 text-xs font-black uppercase tracking-wider text-slate-400">{files} {dt('bashkëngjitje')}</p>
                      <MediaGallery items={event.attachments} size="compact" label={dt('Bashkëngjitje e përditësimit')} />
                    </div>
                  )}
                </div>
              </article>
            </li>
          );
        })}
      </ol>
      {ordered.length > 6 && (
        <button type="button" onClick={() => setShowAll(value => !value)} className="mt-4 inline-flex min-h-9 items-center gap-1.5 text-xs font-black text-blue-700 hover:text-blue-900 dark:text-blue-300">
          {showAll ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
          {showAll ? dt('Shfaq më pak') : `${dt('Shfaq të gjitha')} (${ordered.length})`}
        </button>
      )}
    </Card>
  );
}
