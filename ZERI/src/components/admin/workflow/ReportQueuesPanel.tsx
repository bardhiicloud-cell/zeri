import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { addDoc, collection, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import toast from 'react-hot-toast';
import {
  AlertTriangle, ArrowLeft, ArrowRight, Ban, Building2, CheckCircle2, ChevronRight, Clock, Columns2, History, Inbox, Loader2, Mail, MapPin, Phone, RefreshCw, Save, Search, SkipForward, Table2, Trash2, UserCheck, Users,
} from 'lucide-react';
import { db } from '../../../lib/firebase';
import { dt } from '@/src/lib/dt';
import { cn } from '../../../lib/utils';
import {
  PRIORITY_LABEL, QUEUE_TEXT, REPORT_QUEUES, REPORT_STAGES, TASK_TEXT, stageIndex, queueOfStatus as queueOfStatusLocal,
  type PriorityLevel, type ReportQueue,
} from '../../../lib/reportWorkflow';
import {
  autoAssign, fetchCandidates, fetchQueue, fetchQueueCounts, fetchReportWorkflow, newRequestId, runReportAction, syncTasks,
  type ActionOption, type CandidateRow, type QueueRow, type ReportWorkflowDetail,
} from '../../../lib/workflowApi';
import { cropReportPhoto, removeReportPhoto } from '../../../lib/reportMediaApi';
import PhotoCropper from '../PhotoCropper';
import MediaModerationStudio from './MediaModerationStudio';
import type { ReportAction } from '../../../lib/reportWorkflow';
import { directAdvance, directCounts, directDeleteReport, directQueue, directReject, directRemoveReportMedia, directReopen, directReplaceReportPhoto, directReport, directSetReportStage, directUpdateReportFields, isApiUnavailableError } from '../../../lib/workflowDirect';
import { contactLine, useReportContact } from '../../../lib/useReportContact';
import { askReason } from '../../../lib/dialogs';
import { DeskHeader, DrawerShell, Kbd, REJECT_REASONS, ago, isTyping, useMediaQuery, type DeskNav } from './deskKit';

/* ------------------------------------------------------------------ */
/* Small pieces                                                        */
/* ------------------------------------------------------------------ */

export function formatWhen(ms: number | null | undefined): string {
  if (!ms) return '—';
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('sq-AL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

const PRIORITY_TONE: Record<PriorityLevel, string> = {
  urgent: 'bg-rose-600 text-white',
  high: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  normal: 'bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300',
  low: 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300',
};

export function PriorityBadge({ level, score }: { level?: PriorityLevel | ''; score?: number }) {
  if (!level) return <span className="text-[11px] text-slate-400">—</span>;
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold', PRIORITY_TONE[level])} title={score !== undefined ? `${dt('Pikët e prioritetit')}: ${score}` : undefined}>
      {dt(PRIORITY_LABEL[level])}{score !== undefined ? <span className="opacity-70">· {score}</span> : null}
    </span>
  );
}

const QUEUE_TONE: Record<ReportQueue, string> = {
  pending: 'bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300',
  approved: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/15 dark:text-indigo-300',
  assigned: 'bg-violet-100 text-violet-800 dark:bg-violet-500/15 dark:text-violet-300',
  in_process: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  resolved: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300',
  closed: 'bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-200',
  rejected: 'bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300',
};

export function QueueBadge({ queue, overdue }: { queue: ReportQueue; overdue?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-bold', QUEUE_TONE[queue])}>{dt(QUEUE_TEXT[queue].label)}</span>
      {overdue && <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-bold text-white">{dt('Me vonesë')}</span>}
    </span>
  );
}

/** The six stages as a track, with where this report is. */
function StageTrack({ queue }: { queue: ReportQueue }) {
  const at = stageIndex(queue);
  if (queue === 'rejected') {
    return <p className="flex items-center gap-2 rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"><Ban className="h-4 w-4" aria-hidden="true" />{dt('Refuzuar — jashtë gjashtë fazave të rrjedhës.')}</p>;
  }
  return (
    <ol className="flex flex-wrap items-center gap-1" aria-label={dt('Fazat e raportit')}>
      {REPORT_STAGES.map((stage, i) => (
        <li key={stage} className="flex items-center gap-1">
          <span
            aria-current={i === at ? 'step' : undefined}
            className={cn('rounded-lg px-2 py-1 text-[11px] font-bold',
              i < at ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                : i === at ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'bg-slate-100 text-slate-500 dark:bg-white/5 dark:text-slate-400')}
          >
            {i + 1}. {dt(QUEUE_TEXT[stage].label)}
          </span>
          {i < REPORT_STAGES.length - 1 && <ChevronRight className="h-3 w-3 text-slate-400" aria-hidden="true" />}
        </li>
      ))}
    </ol>
  );
}

/* ------------------------------------------------------------------ */
/* The panel                                                           */
/* ------------------------------------------------------------------ */

export interface ReportQueuesPanelProps {
  /** Heading shown above the queues; omit for an embedded panel. */
  title?: string;
  subtitle?: string;
  initialQueue?: ReportQueue;
  /** Report to open on mount (deep link). */
  openReportId?: string;
  /** Optional municipality filter (e.g., when inspecting a specific municipality). */
  municipalityScope?: string;
}

/**
 * The reports panel's seven queues, each loaded from the database with an exact
 * server count: Në pritje, U aprovua, I caktuar, Në proces, U zgjidh, U mbyll and,
 * apart from them, Të refuzuara. Opening a report shows its history, assignments,
 * tasks and only the actions this account may take.
 */
export default function ReportQueuesPanel({ title, subtitle, initialQueue = 'pending', openReportId, municipalityScope }: ReportQueuesPanelProps) {
  const [queue, setQueue] = useState<ReportQueue>(initialQueue);
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const [overdue, setOverdue] = useState(0);
  const [role, setRole] = useState<string>('');
  const [rows, setRows] = useState<QueueRow[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState<string | null>(openReportId ?? null);
  const [syncing, setSyncing] = useState(false);
  const generation = useRef(0);
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const [quickBusy, setQuickBusy] = useState<string | null>(null);
  const [startAction, setStartAction] = useState<ReportAction | undefined>(undefined);
  /**
   * Without the API server the panel reads and moves reports in the database itself
   * (lib/workflowDirect.ts), so an administrator is never left with an error and a
   * queue nobody can act on.
   */
  const [direct, setDirect] = useState(false);
  const directRef = useRef(false);
  const goDirect = useCallback(() => { directRef.current = true; setDirect(true); setRole((r: string) => r || 'superadmin'); }, []);

  const loadCounts = useCallback(async () => {
    try {
      if (directRef.current) { setCounts(await directCounts()); return; }
      const result = await fetchQueueCounts();
      setCounts(result.counts);
      setOverdue(result.overdue);
      setRole(result.role);
    } catch (e) {
      if (!directRef.current && isApiUnavailableError(e)) {
        goDirect();
        try { setCounts(await directCounts()); } catch { setCounts(null); }
        return;
      }
      setCounts(null);
      setError((e as Error).message);
    }
  }, [goDirect]);

  const loadQueue = useCallback(async (which: ReportQueue, quiet = false) => {
    const mine = ++generation.current;
    if (!quiet) setLoading(true);
    setError('');
    try {
      if (directRef.current) {
        const items = await directQueue(which);
        if (mine !== generation.current) return;
        setRows(items);
        setCursor(null);
        return;
      }
      const result = await fetchQueue(which);
      if (mine !== generation.current) return;
      setRows(Array.isArray(result?.items) ? result.items : []);
      setCursor(result?.nextCursor ?? null);
    } catch (e) {
      if (mine !== generation.current) return;
      let err: unknown = e;
      if (!directRef.current && isApiUnavailableError(e)) {
        goDirect();
        try {
          const items = await directQueue(which);
          if (mine !== generation.current) return;
          setRows(items);
          setCursor(null);
          return;
        } catch (inner) {
          err = inner;
        }
      }
      setRows([]);
      setCursor(null);
      setError((err as Error).message);
    } finally {
      if (mine === generation.current) setLoading(false);
    }
  }, [goDirect]);

  const refresh = useCallback(() => { void loadCounts(); void loadQueue(queue, true); }, [loadCounts, loadQueue, queue]);

  useEffect(() => { void loadCounts(); }, [loadCounts]);
  useEffect(() => { void loadQueue(queue); }, [loadQueue, queue]);

  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore) return;
    const from = queue;
    setLoadingMore(true);
    try {
      const result = await fetchQueue(from, cursor);
      if (from !== queueRef.current) return;
      setRows(prev => [...prev, ...result.items.filter(item => !prev.some(p => p.id === item.id))]);
      setCursor(result.nextCursor);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, loadingMore, queue]);

  /* ---- The desk: filter what is loaded, step through it, move on after each decision ---- */
  const desk = useMediaQuery('(min-width: 1024px)');
  const [viewMode, setViewMode] = useState<'table' | 'split'>('table');
  const [filters, setFilters] = useState({ q: '', sector: '', municipality: municipalityScope || '', sort: 'priority' });
  useEffect(() => {
    if (municipalityScope !== undefined) {
      setFilters((prev) => ({ ...prev, municipality: municipalityScope }));
    }
  }, [municipalityScope]);
  const filtersActive = Boolean(filters.q || filters.sector || filters.municipality);
  const sectors = useMemo(() => [...new Set(rows.map(r => r.sector).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [rows]);
  const municipalities = useMemo(() => [...new Set(rows.map(r => r.municipality).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [rows]);
  const shown = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    const list = rows.filter(r =>
      (!filters.sector || r.sector === filters.sector)
      && (!filters.municipality || r.municipality === filters.municipality)
      && (!q || [r.title, r.trackingId, r.municipality, r.category, r.sector].some(v => String(v ?? '').toLowerCase().includes(q))));
    if (filters.sort === 'oldest') return [...list].sort((a, b) => a.createdAtMs - b.createdAtMs);
    if (filters.sort === 'newest') return [...list].sort((a, b) => b.createdAtMs - a.createdAtMs);
    return list;
  }, [rows, filters]);
  const index = openId ? shown.findIndex(r => r.id === openId) : -1;

  const go = useCallback((delta: number) => {
    const next = shown[index + delta];
    if (next) setOpenId(next.id);
    else if (delta > 0 && cursor) void loadMore();
  }, [shown, index, cursor, loadMore]);

  const nav: DeskNav | undefined = index >= 0
    ? { index, total: shown.length, more: Boolean(cursor), onPrev: index > 0 ? () => go(-1) : undefined, onNext: index < shown.length - 1 ? () => go(1) : undefined }
    : undefined;

  /** A decision took the report out of this queue: show the next one at once, so the work never stops. */
  const handleMoved = useCallback((id: string) => {
    const i = shown.findIndex(r => r.id === id);
    const next = shown[i + 1] ?? shown[i - 1] ?? null;
    setRows(prev => prev.filter(r => r.id !== id));
    setOpenId(next ? next.id : null);
    setStartAction(undefined);
    void loadCounts();
    if (cursor && shown.length - 1 <= 8) void loadMore();
  }, [shown, cursor, loadCounts, loadMore]);

  // In split desk mode on desktop, auto-select the first report; in full Approval Table mode, let the agent click a row to open full profile view.
  useEffect(() => {
    if (desk && viewMode === 'split' && !openId && !loading && shown.length > 0) setOpenId(shown[0].id);
  }, [desk, viewMode, openId, loading, shown]);
  // Close to the end of what is loaded: fetch the next page before the operator gets there.
  useEffect(() => {
    if (cursor && !loadingMore && index >= 0 && shown.length - index <= 5) void loadMore();
  }, [cursor, loadingMore, index, shown.length, loadMore]);
  // Keep the selected row in view while stepping with the keyboard.
  useEffect(() => {
    if (openId) document.getElementById(`desk-row-${openId}`)?.scrollIntoView({ block: 'nearest' });
  }, [openId]);

  const runSync = async () => {
    setSyncing(true);
    try {
      const result = await syncTasks();
      toast.success(`${dt('Detyrat u sinkronizuan')}: ${result.synced} ${dt('raporte')} (${result.scanned} ${dt('të kontrolluara')})`);
      refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSyncing(false);
    }
  };

  /** The row's own button: runs one-click steps at once, opens the drawer for the ones that need text or people. */
  const runQuick = async (row: QueueRow) => {
    if (!row.quick) return;
    if (direct) {
      setQuickBusy(row.id);
      try {
        const to = await directAdvance(row.id, row.status);
        toast.success(`${dt('Raporti kaloi në')} "${dt(QUEUE_TEXT[to].label)}".`);
        refresh();
      } catch (e) {
        toast.error((e as Error).message);
      } finally {
        setQuickBusy(null);
      }
      return;
    }
    if (!row.quick.oneClick) { setStartAction(row.quick.action); setOpenId(row.id); return; }
    setQuickBusy(row.id);
    try {
      const result = await runReportAction(row.id, { action: row.quick.action, expectedStatus: row.status, requestId: newRequestId() });
      toast.success(result.from !== result.to ? `${dt('Raporti kaloi në')} "${dt(result.label)}".` : dt('U ruajt.'));
      refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setQuickBusy(null);
    }
  };

  const visible = role === 'municipality' ? REPORT_QUEUES.filter(q => q !== 'pending' && q !== 'rejected') : REPORT_QUEUES;
  const isManager = !direct && (role === 'superadmin' || role === 'manager');

  const rejectDirect = async (row: QueueRow) => {
    const reason = await askReason(dt('Arsyeja e refuzimit (e sheh qytetari në Track ID):')) ?? '';
    if (!reason.trim()) return;
    setQuickBusy(row.id);
    try { await directReject(row.id, row.status, reason); toast.success(dt('Raporti u refuzua.')); refresh(); }
    catch (e) { toast.error((e as Error).message); }
    finally { setQuickBusy(null); }
  };

  const reopenDirect = async (row: QueueRow) => {
    setQuickBusy(row.id);
    try { await directReopen(row.id, row.status); toast.success(dt('Raporti u rikthye në pritje.')); refresh(); }
    catch (e) { toast.error((e as Error).message); }
    finally { setQuickBusy(null); }
  };

  const deleteDirect = async (row: QueueRow) => {
    if (!window.confirm(`A jeni i sigurt që doni ta fshini përgjithmonë raportimin "${row.title || row.trackingId}"?`)) return;
    setQuickBusy(row.id);
    try {
      await directDeleteReport(row.id);
      toast.success('Raportimi u fshi përgjithmonë.');
      handleMoved(row.id);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setQuickBusy(null);
    }
  };

  return (
    <section className="space-y-4">
      {(title || subtitle) && (
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            {title && <h1 className="text-xl font-black text-slate-900 dark:text-white">{dt(title)}</h1>}
            {subtitle && <p className="text-sm text-slate-600 dark:text-slate-300 lg:hidden">{dt(subtitle)}</p>}
          </div>
          <div className="flex gap-2">
            {isManager && (
              <button type="button" onClick={() => void runSync()} disabled={syncing} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5" title={dt('Krijon detyrat që mungojnë për raportet ekzistuese')}>
                {syncing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-4 w-4" aria-hidden="true" />}{dt('Sinkronizo detyrat')}
              </button>
            )}
            <button type="button" onClick={refresh} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5">
              <RefreshCw className="h-4 w-4" aria-hidden="true" />{dt('Rifresko')}
            </button>
          </div>
        </header>
      )}

      {/* Mobile stage tabs (horizontal scroll); on Desktop stages live in the Left Approval Rail below. */}
      <div role="tablist" aria-label={dt('Radhët e raporteve')} className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0 lg:hidden">
        {visible.map(q => {
          const n = counts?.[q];
          const i = stageIndex(q);
          return (
            <button
              key={q}
              type="button"
              role="tab"
              aria-selected={queue === q}
              onClick={() => { setQueue(q); setOpenId(null); }}
              className={cn(
                'inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-3.5 text-sm font-bold transition',
                q === 'rejected' && 'sm:ml-3',
                queue === q
                  ? q === 'rejected' ? 'bg-rose-600 text-white' : 'bg-indigo-600 text-white'
                  : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200 dark:ring-white/10 dark:hover:bg-white/5'
              )}
            >
              {i >= 0 && <span className="text-[11px] opacity-60">{i + 1}</span>}
              {dt(QUEUE_TEXT[q].label)}
              <span className={cn('rounded-full px-1.5 text-[11px]', queue === q ? 'bg-white/20' : 'bg-slate-100 dark:bg-white/10')}>{n === undefined ? '…' : n}</span>
            </button>
          );
        })}
      </div>

      {/* Desktop 2-column shell: Left Vertical Stage Rail (Approval Queues) + Right Workspace */}
      <div className={cn(desk && 'grid grid-cols-[224px_minmax(0,1fr)] items-start gap-4')}>
        {desk && (
          <aside aria-label="Fazat e miratimit" className="sticky top-2 overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 p-2 text-slate-200 shadow-sm dark:border-white/10">
            <p className="px-2.5 pb-2 pt-1.5 text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">
              Fazat e Miratimit
            </p>
            <nav role="tablist" aria-orientation="vertical" className="space-y-1">
              {visible.map((q) => {
                const n = counts?.[q];
                const i = stageIndex(q);
                const active = queue === q;
                return (
                  <button
                    key={q}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => { setQueue(q); setOpenId(null); }}
                    className={cn(
                      'flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-bold transition',
                      q === 'rejected' && 'mt-2 border-t border-white/10 pt-3',
                      active
                        ? q === 'rejected'
                          ? 'bg-rose-600 text-white shadow-sm'
                          : 'bg-indigo-600 text-white shadow-sm'
                        : 'text-slate-300 hover:bg-white/5 hover:text-white',
                    )}
                  >
                    <span className={cn('inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[10px] font-black', active ? 'bg-white/20 text-white' : 'bg-white/10 text-slate-400')}>
                      {i >= 0 ? i + 1 : '✕'}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{dt(QUEUE_TEXT[q].label)}</span>
                    <span className={cn('rounded-full px-1.5 py-0.5 font-mono text-[10px] font-black tabular-nums', active ? 'bg-white/20 text-white' : 'bg-white/10 text-slate-300')}>
                      {n === undefined ? '…' : n}
                    </span>
                    {active && <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />}
                  </button>
                );
              })}
            </nav>
          </aside>
        )}

        <div className="min-w-0 space-y-4">

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-50 px-4 py-2.5 text-xs text-slate-600 dark:bg-white/5 dark:text-slate-300">
        <p><span className="font-bold text-slate-800 dark:text-slate-100">{dt(QUEUE_TEXT[queue].label)}:</span> {dt(QUEUE_TEXT[queue].hint)} <span className="text-slate-500">({dt('Kush vepron')}: {dt(QUEUE_TEXT[queue].owner)})</span></p>
        <div className="flex items-center gap-2">
          {queue === 'in_process' && overdue > 0 && <span className="rounded-full bg-rose-600 px-2 py-0.5 font-bold text-white">{overdue} {dt('me afat të kaluar')}</span>}
          {desk && (
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 dark:border-white/10 dark:bg-slate-900" role="group" aria-label="Mënyra e pamjes">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                aria-pressed={viewMode === 'table'}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition',
                  viewMode === 'table'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white',
                )}
              >
                <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Tabela e Plotë</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('split')}
                aria-pressed={viewMode === 'split'}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition',
                  viewMode === 'split'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white',
                )}
              >
                <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Pamja e Ndarë</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {direct && (
        <p role="status" className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {dt('Serveri i platformës nuk po përgjigjet, prandaj paneli punon drejtpërdrejt me bazën e të dhënave: mund të aprovoni, kaloni fazën ose refuzoni. Caktimi i agjentëve dhe detyrat kthehen kur serveri lidhet.')}
        </p>
      )}

      {error && (
        <p role="alert" className="flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{error}
        </p>
      )}

      {/* FULL-WIDTH APPROVAL TABLE MODE (Desktop) */}
      {desk && viewMode === 'table' ? (
        openId ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setOpenId(null)}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-800 shadow-2xs transition hover:bg-slate-50 dark:border-white/10 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Kthehu te Tabela e Miratimeve ({shown.length})</span>
              </button>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Shkurtore: <Kbd>A</Kbd> Aprovo · <Kbd>R</Kbd> Refuzo · <Kbd>←</Kbd> <Kbd>→</Kbd> Rasti tjetër
              </span>
            </div>
            <div className="min-h-[38rem]">
              {direct
                ? <DirectReportDrawer key={openId} inline reportId={openId} nav={nav} onMoved={handleMoved} onClose={() => setOpenId(null)} onChanged={refresh} />
                : <ReportWorkflowDrawer key={openId} inline reportId={openId} nav={nav} onMoved={handleMoved} startAction={startAction} onClose={() => setOpenId(null)} onChanged={refresh} />}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2" role="search" aria-label={dt('Filtro raportet e ngarkuara')}>
              <label className="relative min-w-[14rem] flex-1">
                <span className="sr-only">{dt('Kërko në raportet e ngarkuara')}</span>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input type="search" value={filters.q} onChange={e => setFilters(f => ({ ...f, q: e.target.value }))} placeholder={dt('Kërko titull, kod, komunë…')} className="min-h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm dark:border-white/10 dark:bg-slate-900" />
              </label>
              <select aria-label={dt('Sektori')} value={filters.sector} onChange={e => setFilters(f => ({ ...f, sector: e.target.value }))} className="min-h-10 max-w-[13rem] rounded-xl border border-slate-200 bg-white px-2.5 text-sm dark:border-white/10 dark:bg-slate-900">
                <option value="">{dt('Të gjithë sektorët')}</option>
                {sectors.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
              <select aria-label={dt('Komuna')} value={filters.municipality} onChange={e => setFilters(f => ({ ...f, municipality: e.target.value }))} className="min-h-10 max-w-[12rem] rounded-xl border border-slate-200 bg-white px-2.5 text-sm dark:border-white/10 dark:bg-slate-900">
                <option value="">{dt('Të gjitha komunat')}</option>
                {municipalities.map(m => <option key={m} value={m}>{m}</option>)}
              </select>
              <select aria-label={dt('Renditja')} value={filters.sort} onChange={e => setFilters(f => ({ ...f, sort: e.target.value }))} className="min-h-10 rounded-xl border border-slate-200 bg-white px-2.5 text-sm dark:border-white/10 dark:bg-slate-900">
                <option value="priority">{dt('Sipas prioritetit')}</option>
                <option value="oldest">{dt('Më të vjetrat')}</option>
                <option value="newest">{dt('Më të rejat')}</option>
              </select>
              {filtersActive && <button type="button" onClick={() => setFilters(f => ({ ...f, q: '', sector: '', municipality: '' }))} className="min-h-10 rounded-xl px-3 text-xs font-bold text-sky-700 hover:bg-sky-50 dark:text-sky-300 dark:hover:bg-white/5">{dt('Pastro filtrat')}</button>}
            </div>

            {loading ? (
              <div className="flex h-48 items-center justify-center text-slate-400"><Loader2 className="h-6 w-6 animate-spin" aria-label={dt('Duke ngarkuar')} /></div>
            ) : rows.length === 0 && !error ? (
              <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-slate-200 p-12 text-center dark:border-white/10">
                <Inbox className="h-9 w-9 text-slate-300" aria-hidden="true" />
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">{dt('Radha është e pastër.')}</p>
                <p className="text-xs text-slate-500">{dt('Asnjë raport në këtë radhë.')}</p>
              </div>
            ) : shown.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500 dark:border-white/10">{dt('Asnjë raport i ngarkuar nuk përputhet me filtrat.')}</p>
            ) : (
              <>
                <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-white/10 dark:bg-slate-900">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-black uppercase tracking-wider text-slate-500 dark:border-white/10 dark:bg-slate-950/80 dark:text-slate-400">
                        <th className="px-4 py-3">Foto</th>
                        <th className="px-4 py-3">Raportimi & Track ID</th>
                        <th className="px-4 py-3">Komuna & Sektori</th>
                        <th className="px-4 py-3">Urgjenca</th>
                        <th className="px-4 py-3">Dërguar / SLA</th>
                        <th className="px-4 py-3">Statusi</th>
                        <th className="px-4 py-3 text-right">Veprime</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                      {shown.map((row) => (
                        <tr
                          key={row.id}
                          onClick={() => setOpenId(row.id)}
                          className="group cursor-pointer transition-colors hover:bg-indigo-50/50 dark:hover:bg-indigo-500/10"
                        >
                          <td className="px-4 py-2.5">
                            {row.thumb ? (
                              <img src={row.thumb} alt="" loading="lazy" className="h-11 w-11 rounded-full border border-slate-200 object-cover shadow-2xs dark:border-white/15" />
                            ) : (
                              <span className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-slate-400 dark:border-white/10 dark:bg-white/5">
                                <MapPin className="h-4 w-4" aria-hidden="true" />
                              </span>
                            )}
                          </td>
                          <td className="max-w-[260px] px-4 py-2.5">
                            <p className="truncate font-bold text-slate-900 group-hover:text-indigo-700 dark:text-white dark:group-hover:text-indigo-300">
                              {row.title || dt('Pa titull')}
                            </p>
                            <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                              {row.trackingId || row.id.slice(0, 10)} · {row.authorName || 'Anonim'}
                            </p>
                          </td>
                          <td className="px-4 py-2.5">
                            <p className="font-semibold text-slate-800 dark:text-slate-100">{row.municipality || '—'}</p>
                            <p className="max-w-[200px] truncate text-xs text-slate-500">{row.sector || row.category || '—'}</p>
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="flex flex-col items-start gap-1">
                              <PriorityBadge level={row.priorityLevel} score={row.priorityScore} />
                              {row.urgency && <span className="text-[11px] font-medium text-slate-500">{row.urgency}</span>}
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5">
                            <p className="text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200">{formatWhen(row.createdAtMs)}</p>
                            <p className="text-[11px] text-slate-500">{ago(row.createdAtMs)}</p>
                          </td>
                          <td className="px-4 py-2.5">
                            <QueueBadge queue={row.queue} overdue={row.overdue} />
                          </td>
                          <td className="px-4 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {row.quick && (
                                <button
                                  type="button"
                                  disabled={quickBusy === row.id}
                                  onClick={() => void runQuick(row)}
                                  className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                                >
                                  {quickBusy === row.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                                  {dt(row.quick.label)}
                                </button>
                              )}
                              {direct && row.queue !== 'rejected' && (
                                <button
                                  type="button"
                                  disabled={quickBusy === row.id}
                                  onClick={() => void rejectDirect(row)}
                                  title="Refuzo raportimin"
                                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                                >
                                  <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={quickBusy === row.id}
                                onClick={() => void deleteDirect(row)}
                                title="Fshij raportimin përgjithmonë"
                                className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold text-rose-600 hover:border-rose-300 hover:bg-rose-50 disabled:opacity-50 dark:border-white/10 dark:bg-slate-800 dark:text-rose-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setOpenId(row.id)}
                                className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-700 hover:border-indigo-300 hover:text-indigo-700 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200"
                              >
                                <span>Shqyrto</span>
                                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span>{shown.length}{shown.length !== rows.length ? ` / ${rows.length}` : ''} {dt('të ngarkuara')}{counts?.[queue] !== undefined ? ` · ${counts[queue]} ${dt('gjithsej në radhë')}` : ''}</span>
                  {cursor && (
                    <button type="button" onClick={() => void loadMore()} disabled={loadingMore} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-slate-100 px-4 text-sm font-bold text-slate-700 hover:bg-slate-200 disabled:opacity-50 dark:bg-white/10 dark:text-slate-200">
                      {loadingMore && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}{dt('Ngarko më shumë')}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        )
      ) : (
      <div className={cn(desk && 'grid grid-cols-[minmax(300px,380px)_minmax(0,1fr)] items-start gap-4')}>
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center gap-2" role="search" aria-label={dt('Filtro raportet e ngarkuara')}>
            <label className="relative min-w-[10rem] flex-1">
              <span className="sr-only">{dt('Kërko në raportet e ngarkuara')}</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input type="search" value={filters.q} onChange={e => setFilters(f => ({ ...f, q: e.target.value }))} placeholder={dt('Kërko titull, kod, komunë…')} className="min-h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm dark:border-white/10 dark:bg-slate-900" />
            </label>
            <select aria-label={dt('Sektori')} value={filters.sector} onChange={e => setFilters(f => ({ ...f, sector: e.target.value }))} className="min-h-10 max-w-[12rem] rounded-xl border border-slate-200 bg-white px-2 text-sm dark:border-white/10 dark:bg-slate-900">
              <option value="">{dt('Të gjithë sektorët')}</option>
              {sectors.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            <select aria-label={dt('Komuna')} value={filters.municipality} onChange={e => setFilters(f => ({ ...f, municipality: e.target.value }))} className="min-h-10 max-w-[10rem] rounded-xl border border-slate-200 bg-white px-2 text-sm dark:border-white/10 dark:bg-slate-900">
              <option value="">{dt('Të gjitha komunat')}</option>
              {municipalities.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
            <select aria-label={dt('Renditja')} value={filters.sort} onChange={e => setFilters(f => ({ ...f, sort: e.target.value }))} className="min-h-10 rounded-xl border border-slate-200 bg-white px-2 text-sm dark:border-white/10 dark:bg-slate-900">
              <option value="priority">{dt('Sipas prioritetit')}</option>
              <option value="oldest">{dt('Më të vjetrat')}</option>
              <option value="newest">{dt('Më të rejat')}</option>
            </select>
            {filtersActive && <button type="button" onClick={() => setFilters(f => ({ ...f, q: '', sector: '', municipality: '' }))} className="min-h-10 rounded-xl px-3 text-xs font-bold text-sky-700 hover:bg-sky-50 dark:text-sky-300 dark:hover:bg-white/5">{dt('Pastro filtrat')}</button>}
          </div>

          {loading ? (
            <div className="flex h-40 items-center justify-center text-slate-400"><Loader2 className="h-6 w-6 animate-spin" aria-label={dt('Duke ngarkuar')} /></div>
          ) : rows.length === 0 && !error ? (
            <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-slate-200 p-10 text-center dark:border-white/10">
              <Inbox className="h-8 w-8 text-slate-300" aria-hidden="true" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">{dt('Radha është e pastër.')}</p>
              <p className="text-xs text-slate-500">{dt('Asnjë raport në këtë radhë.')}</p>
            </div>
          ) : shown.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500 dark:border-white/10">{dt('Asnjë raport i ngarkuar nuk përputhet me filtrat.')}</p>
          ) : (
            <>
              <ul className={cn('overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900', desk && 'max-h-[calc(100vh-17rem)] min-h-[20rem] overflow-y-auto')} aria-label={dt('Raportet')}>
                {shown.map(row => desk ? (
                  <li key={row.id} id={`desk-row-${row.id}`}>
                    <button
                      type="button"
                      onClick={() => setOpenId(row.id)}
                      aria-current={row.id === openId ? 'true' : undefined}
                      className={cn('flex w-full items-center gap-3 border-b border-l-4 border-slate-100 px-3 py-2.5 text-left transition dark:border-white/5',
                        row.id === openId ? 'border-l-sky-600 bg-sky-50 dark:bg-sky-500/10' : 'border-l-transparent hover:bg-slate-50 dark:hover:bg-white/5')}
                    >
                      {row.thumb
                        ? <img src={row.thumb} alt="" loading="lazy" className="h-12 w-12 shrink-0 rounded-lg object-cover" />
                        : <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400 dark:bg-white/5"><MapPin className="h-4 w-4" aria-hidden="true" /></span>}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-slate-900 dark:text-white">{row.title || dt('Pa titull')}</span>
                        <span className="block truncate text-xs text-slate-500"><span className="font-mono">{row.trackingId || row.id.slice(0, 8)}</span> · {[row.municipality, row.sector].filter(Boolean).join(' · ')}</span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
                          <PriorityBadge level={row.priorityLevel} />
                          {row.overdue && <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">{dt('Me vonesë')}</span>}
                          <span className="text-[11px] text-slate-500">{ago(row.createdAtMs)}</span>
                        </span>
                      </span>
                    </button>
                  </li>
                ) : (
                  <li key={row.id} className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-3 last:border-0 hover:bg-slate-50 dark:border-white/5 dark:hover:bg-white/5 sm:flex-nowrap">
                    <button type="button" onClick={() => setOpenId(row.id)} className="flex min-w-0 basis-full items-center gap-3 text-left sm:flex-1 sm:basis-0">
                      {row.thumb
                        ? <img src={row.thumb} alt="" loading="lazy" className="h-14 w-20 shrink-0 rounded-lg object-cover" />
                        : <span className="flex h-14 w-20 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400 dark:bg-white/5"><MapPin className="h-5 w-5" aria-hidden="true" /></span>}
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="break-words font-semibold text-slate-900 dark:text-white sm:truncate">{row.title || dt('Pa titull')}</span>
                          <PriorityBadge level={row.priorityLevel} />
                        </span>
                        <span className="block break-words text-xs text-slate-500 sm:truncate">
                          <span className="font-mono text-sky-700 dark:text-sky-300">{row.trackingId || row.id.slice(0, 8)}</span> · {[row.municipality, row.category, row.sector].filter(Boolean).join(' · ')}
                        </span>
                        <span className="block break-words text-xs text-slate-500 sm:truncate">
                          {row.assignedTo ? `${dt('Përgjegjës')}: ${row.assignedTo}` : dt('Pa përgjegjës')}
                          {row.approvedByName ? ` · ${dt('Aprovoi')}: ${row.approvedByName}` : ''}
                          {row.assigneeCount > 0 && row.queue === 'in_process' ? ` · ${row.submittedCount}/${row.assigneeCount} ${dt('dërguan zgjidhjen')}` : ''}
                        </span>
                        {row.rejectionReason && <span className="block break-words text-xs text-rose-600 sm:truncate">{row.rejectionReason}</span>}
                      </span>
                    </button>
                    <div className="flex shrink-0 flex-col items-end gap-1 text-right">
                      <QueueBadge queue={row.queue} overdue={row.overdue} />
                      <span className="text-[11px] text-slate-500">{dt('përditësuar')} {formatWhen(row.updatedAtMs || row.createdAtMs)}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {row.quick && (
                        <button type="button" disabled={quickBusy === row.id} onClick={() => void runQuick(row)} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50">
                          {quickBusy === row.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                          {dt(row.quick.label)}
                        </button>
                      )}
                      {direct && row.queue !== 'rejected' && row.queue !== 'closed' && (
                        <button type="button" disabled={quickBusy === row.id} onClick={() => void rejectDirect(row)} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-rose-200 px-3 text-sm font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-500/30 dark:text-rose-300">
                          <Ban className="h-4 w-4" aria-hidden="true" />{dt('Refuzo')}
                        </button>
                      )}
                      {direct && row.queue === 'rejected' && (
                        <button type="button" disabled={quickBusy === row.id} onClick={() => void reopenDirect(row)} className="inline-flex min-h-10 items-center rounded-xl border border-slate-200 px-3 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:text-slate-200">{dt('Rikthe')}</button>
                      )}
                      <button type="button" onClick={() => setOpenId(row.id)} className="inline-flex min-h-10 items-center rounded-xl border border-slate-200 px-3.5 text-sm font-bold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/10">{dt('Hap')}</button>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>{shown.length}{shown.length !== rows.length ? ` / ${rows.length}` : ''} {dt('të ngarkuara')}{counts?.[queue] !== undefined ? ` · ${counts[queue]} ${dt('gjithsej në radhë')}` : ''}</span>
                {cursor && (
                  <button type="button" onClick={() => void loadMore()} disabled={loadingMore} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-slate-100 px-4 text-sm font-bold text-slate-700 hover:bg-slate-200 disabled:opacity-50 dark:bg-white/10 dark:text-slate-200">
                    {loadingMore && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}{dt('Ngarko më shumë')}
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        {desk && (
          <div className="sticky top-2 h-[calc(100vh-9rem)] min-h-[34rem]">
            {openId
              ? (direct
                ? <DirectReportDrawer key={openId} inline reportId={openId} nav={nav} onMoved={handleMoved} onClose={() => setOpenId(null)} onChanged={refresh} />
                : <ReportWorkflowDrawer key={openId} inline reportId={openId} nav={nav} onMoved={handleMoved} startAction={startAction} onClose={() => setOpenId(null)} onChanged={refresh} />)
              : (
                <div className="flex h-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-200 p-8 text-center text-slate-400 dark:border-white/10">
                  <Inbox className="h-10 w-10" aria-hidden="true" />
                  <p className="text-sm font-bold text-slate-600 dark:text-slate-300">{loading ? dt('Duke ngarkuar') : rows.length === 0 ? dt('Nuk ka asgjë për shqyrtim këtu.') : dt('Zgjidhni një raport nga lista')}</p>
                </div>
              )}
          </div>
        )}
      </div>
      )}

      {!desk && openId && direct && <DirectReportDrawer reportId={openId} nav={nav} onMoved={handleMoved} onClose={() => setOpenId(null)} onChanged={refresh} />}
      {!desk && openId && !direct && <ReportWorkflowDrawer reportId={openId} nav={nav} onMoved={handleMoved} startAction={startAction} onClose={() => { setOpenId(null); setStartAction(undefined); }} onChanged={refresh} />}
        </div>
      </div>
    </section>
  );
}


/* ------------------------------------------------------------------ */
/* The report, read straight from the database (no API server)        */
/* ------------------------------------------------------------------ */

function DirectReportDrawer({ reportId, onClose, onChanged, inline, nav, onMoved }: {
  reportId: string; onClose: () => void; onChanged: () => void; inline?: boolean; nav?: DeskNav; onMoved?: (id: string) => void;
}) {
  const [report, setReport] = useState<Record<string, any> | null>(null);
  const contact = useReportContact(reportId);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [savingFields, setSavingFields] = useState(false);
  const [targetQueue, setTargetQueue] = useState<ReportQueue>('pending');
  const [draft, setDraft] = useState({ title: '', municipality: '', category: '', urgency: '', address: '', description: '' });
  const [dirty, setDirty] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const r = await directReport(reportId);
      if (!r) setError(dt('Raporti nuk u gjet.'));
      setReport(r);
      if (r) {
        setTargetQueue(queueOfStatusLocal(String(r.status)));
        setDraft({
          title: String(r.title ?? ''),
          municipality: String(r.location?.municipality ?? ''),
          category: String(r.category ?? ''),
          urgency: String(r.urgency ?? 'Mesatare'),
          address: String(r.location?.address ?? ''),
          description: String(r.description ?? ''),
        });
        setDirty(false);
      }
    } catch (e) { setError((e as Error).message); }
  }, [reportId]);
  useEffect(() => { void load(); }, [load]);

  const saveFields = async () => {
    if (!report || savingFields) return;
    setSavingFields(true);
    try {
      const currentQueue = queueOfStatusLocal(String(report.status));
      await directUpdateReportFields(report.id, draft);
      if (targetQueue !== currentQueue) {
        await directSetReportStage(report.id, String(report.status), targetQueue);
        toast.success(`U ruajt dhe kaloi te "${dt(QUEUE_TEXT[targetQueue].label)}".`);
        setDirty(false);
        if (onMoved) { onMoved(report.id); return; }
      } else {
        toast.success('Ndryshimet e raportimit u ruajtën.');
        setDirty(false);
      }
      onChanged();
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSavingFields(false);
    }
  };

  const handleDirectRemoveMedia = async (url: string) => {
    const reason = await askReason('Pse po fshihet kjo foto/video? (min. 3 karaktere)', { minLength: 3 }) ?? '';
    if (reason.trim().length < 3) return;
    setMediaBusy(true);
    try {
      await directRemoveReportMedia(reportId, url, reason.trim());
      toast.success('Media u fshi nga raportimi.');
      onChanged();
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setMediaBusy(false);
    }
  };

  const handleDirectReplacePhoto = (url: string) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      if (file.size > 4 * 1024 * 1024) { toast.error('Fotoja duhet të jetë nën 4 MB.'); return; }
      const reader = new FileReader();
      reader.onload = async () => {
        setMediaBusy(true);
        try {
          await directReplaceReportPhoto(reportId, url, String(reader.result));
          toast.success('Fotoja u zëvendësua me sukses.');
          onChanged();
          await load();
        } catch (e) {
          toast.error((e as Error).message);
        } finally {
          setMediaBusy(false);
        }
      };
      reader.readAsDataURL(file);
    };
    input.click();
  };

  const act = async (kind: 'advance' | 'reject' | 'delete') => {
    if (!report || busy) return;
    if (kind === 'delete') {
      if (!window.confirm(`A jeni i sigurt që doni ta fshini përgjithmonë raportimin "${draft.title || report.trackingId}"?`)) return;
      setBusy(true);
      try {
        await directDeleteReport(report.id);
        toast.success('Raportimi u fshi përgjithmonë.');
        if (onMoved) { onMoved(report.id); return; }
        onChanged();
        onClose();
      } catch (e) { toast.error((e as Error).message); }
      finally { setBusy(false); }
      return;
    }
    setBusy(true);
    try {
      if (dirty) await directUpdateReportFields(report.id, draft);
      if (kind === 'advance') {
        const to = await directAdvance(report.id, String(report.status));
        toast.success(`${dt('Raporti kaloi në')} "${dt(QUEUE_TEXT[to].label)}".`);
      } else {
        const reason = await askReason(dt('Arsyeja e refuzimit (e sheh qytetari në Track ID):')) ?? '';
        if (!reason.trim()) { setBusy(false); return; }
        await directReject(report.id, String(report.status), reason);
        toast.success(dt('Raporti u refuzua.'));
      }
      if (onMoved) { onMoved(report.id); return; }
      onChanged();
      await load();
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };

  const queue = report ? queueOfStatusLocal(String(report.status)) : 'pending';
  const actionable = Boolean(report) && queue !== 'closed' && queue !== 'rejected';
  const [sendingMuni, setSendingMuni] = useState(false);

  const handleDispatchToMunicipality = async () => {
    if (!report || sendingMuni) return;
    setSendingMuni(true);
    try {
      const muniName = String(draft.municipality || report.municipality || 'Kosovë').trim();
      const tracking = String(report.trackingId || reportId);
      const titleText = String(draft.title || report.title || 'Raportim Qytetar');
      const descText = String(draft.description || report.description || '');
      const addrText = String(draft.address || report.address || '');

      // 1. Move report into Municipality Zëri Account queue (/komuna) & stamp dispatch metadata
      await updateDoc(doc(db, 'reports', reportId), {
        status: 'Approved',
        sentToMunicipality: true,
        sentToMunicipalityAt: new Date().toISOString(),
        municipalityNotifiedChannels: ['zeri_account', 'official_email'],
      });

      // 2. Deliver real-time in-platform alert to the Municipality's Zëri Account
      await addDoc(collection(db, 'notifications'), {
        title: `Raportim i Miratuar për Komunën (${muniName}) — ${tracking}`,
        message: `${titleText} (${addrText || muniName}). Hapni panelin /komuna për trajtim zyrtar.`,
        channel: 'municipality',
        category: 'municipality_dispatch',
        type: 'info',
        priority: 'high',
        audience: 'municipality',
        municipality: muniName,
        reportId,
        trackingId: tracking,
        state: 'published',
        link: `/komuna?open=${encodeURIComponent(reportId)}`,
        sender: 'Zëri i Qytetarëve',
        createdAt: serverTimestamp(),
      }).catch(() => {});

      // 3. Prepare official municipality email (RKS official address)
      const slug = muniName
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '');
      const officialEmail = `info.${slug || 'komuna'}@rks-gov.net`;
      const subject = encodeURIComponent(`[Zëri Qytetarëve] Raportim Zyrtar ${tracking} — ${titleText}`);
      const mailBody = encodeURIComponent(
        `Përshëndetje Komuna e ${muniName},\n\n` +
        `Ju përcjellim raportimin e verifikuar qytetar:\n` +
        `• Track ID: ${tracking}\n` +
        `• Titulli: ${titleText}\n` +
        `• Adresa: ${addrText || muniName}\n` +
        `• Përshkrimi: ${descText}\n\n` +
        `Rasti është aktiv edhe në llogarinë tuaj zyrtare në Zëri Qytetarëve (/komuna).\n` +
        `Linku direkt: ${window.location.origin}/raporti/${encodeURIComponent(reportId)}\n`,
      );
      window.open(`mailto:${officialEmail}?subject=${subject}&body=${mailBody}`, '_blank');

      toast.success(`U dërgua te Komuna e ${muniName} (Account i Zërit + Email Zyrtar)!`);
      onChanged?.();
      if (nav?.onNext) nav.onNext();
      else onClose();
    } catch (err) {
      toast.error((err as Error)?.message || 'Dërgimi te komuna dështoi.');
    } finally {
      setSendingMuni(false);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { if (!inline) onClose(); return; }
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
      const k = e.key.toLowerCase();
      if (k === 'j' || e.key === 'ArrowDown' || e.key === 'ArrowRight') { if (nav?.onNext) { e.preventDefault(); nav.onNext(); } }
      else if (k === 'k' || e.key === 'ArrowUp' || e.key === 'ArrowLeft') { if (nav?.onPrev) { e.preventDefault(); nav.onPrev(); } }
      else if (k === 'a' && actionable) { e.preventDefault(); void act('advance'); }
      else if (k === 'r' && actionable) { e.preventDefault(); void act('reject'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const images: string[] = Array.isArray(report?.images) ? report!.images : [];
  const media: Array<{ url: string; type: string; name?: string }> = Array.isArray(report?.media) ? report!.media : [];
  const studioImages = media.filter((m) => m.type === 'image').length
    ? media.filter((m) => m.type === 'image')
    : images.map((url) => ({ url, type: 'image' as const, name: '' }));
  const studioVideos = media.filter((m) => m.type === 'video');
  const otherDocs = media.filter((m) => m.type !== 'image' && m.type !== 'video');

  return (
    <DrawerShell inline={inline} onClose={onClose}>
      <DeskHeader trackingId={report?.trackingId || reportId} title={draft.title || report?.title || dt('Raporti')} nav={nav} onClose={onClose} inline={inline} />
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{error}</p>}
        {!report && !error && <div className="flex h-40 items-center justify-center text-slate-400"><Loader2 className="h-6 w-6 animate-spin" aria-label={dt('Duke ngarkuar')} /></div>}
        {report && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <StageTrack queue={queue} />
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Faza e raportimit"
                  value={targetQueue}
                  onChange={(e) => { setTargetQueue(e.target.value as ReportQueue); setDirty(true); }}
                  className="min-h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-800 dark:border-white/10 dark:bg-slate-900 dark:text-slate-100"
                >
                  {REPORT_QUEUES.map((q) => (
                    <option key={q} value={q}>{dt(QUEUE_TEXT[q].label)}</option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!dirty || savingFields}
                  onClick={() => void saveFields()}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-black text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-40"
                >
                  {savingFields ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Save className="h-3.5 w-3.5" aria-hidden="true" />}
                  <span>Ruaj (Save)</span>
                </button>
              </div>
            </div>

            {/* Editable Structured Moderation Form (like Overview / Profile Moderation) */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-3 dark:border-white/10 dark:bg-slate-900/60">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <label className="block sm:col-span-2 lg:col-span-2">
                  <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Titulli i raportimit</span>
                  <input
                    type="text"
                    value={draft.title}
                    onChange={(e) => { setDraft((d) => ({ ...d, title: e.target.value })); setDirty(true); }}
                    className={cn(
                      'min-h-10 w-full rounded-xl border bg-white px-3 text-sm font-semibold text-slate-900 outline-none transition dark:bg-slate-950 dark:text-white',
                      draft.title.trim().length >= 5 ? 'border-emerald-500/60 focus:border-emerald-500' : 'border-rose-400 focus:border-rose-500',
                    )}
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Urgjenca</span>
                  <select
                    value={draft.urgency}
                    onChange={(e) => { setDraft((d) => ({ ...d, urgency: e.target.value })); setDirty(true); }}
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-900 dark:border-white/10 dark:bg-slate-950 dark:text-white"
                  >
                    <option value="Kritike">Kritike</option>
                    <option value="E lartë">E lartë</option>
                    <option value="Mesatare">Mesatare</option>
                    <option value="E ulët">E ulët</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">{dt('Komuna')}</span>
                  <input
                    type="text"
                    value={draft.municipality}
                    onChange={(e) => { setDraft((d) => ({ ...d, municipality: e.target.value })); setDirty(true); }}
                    className="min-h-10 w-full rounded-xl border border-emerald-500/50 bg-white px-3 text-sm font-semibold text-slate-900 dark:bg-slate-950 dark:text-white"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">{dt('Kategoria')}</span>
                  <input
                    type="text"
                    value={draft.category}
                    onChange={(e) => { setDraft((d) => ({ ...d, category: e.target.value })); setDirty(true); }}
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-900 dark:border-white/10 dark:bg-slate-950 dark:text-white"
                  />
                </label>
                <div className="block">
                  <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">{dt('Raportuesi')}</span>
                  <div className="flex min-h-10 items-center rounded-xl border border-slate-200/80 bg-slate-100/70 px-3 text-sm font-semibold text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200">
                    {report.isAnonymous ? dt('Anonim') : contactLine(contact, report.authorName)}
                  </div>
                </div>
                <label className="block sm:col-span-2 lg:col-span-3">
                  <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">{dt('Adresa')}</span>
                  <input
                    type="text"
                    value={draft.address}
                    onChange={(e) => { setDraft((d) => ({ ...d, address: e.target.value })); setDirty(true); }}
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-900 dark:border-white/10 dark:bg-slate-950 dark:text-white"
                  />
                </label>
              </div>

              <label className="block">
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Përshkrimi i raportimit</span>
                  <span className="text-[11px] font-mono text-slate-400">{draft.description.trim().length} karaktere</span>
                </div>
                <textarea
                  rows={4}
                  value={draft.description}
                  onChange={(e) => { setDraft((d) => ({ ...d, description: e.target.value })); setDirty(true); }}
                  className={cn(
                    'w-full rounded-xl border bg-white p-3 text-sm leading-relaxed text-slate-900 outline-none transition dark:bg-slate-950 dark:text-slate-100',
                    draft.description.trim().length >= 15 ? 'border-emerald-500/60 focus:border-emerald-500' : 'border-rose-400 focus:border-rose-500',
                  )}
                />
              </label>

              {dirty && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={savingFields}
                    onClick={() => void saveFields()}
                    className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-emerald-600 px-5 text-xs font-black text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {savingFields ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
                    <span>Ruaj Ndryshimet (Save)</span>
                  </button>
                </div>
              )}
            </div>

            <MediaModerationStudio
              images={studioImages}
              videos={studioVideos}
              canEdit
              busy={mediaBusy}
              onReplacePhoto={handleDirectReplacePhoto}
              onRemoveMedia={(url) => void handleDirectRemoveMedia(url)}
            />

            {otherDocs.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {otherDocs.map((m) => (
                  <a key={m.url} href={m.url} target="_blank" rel="noreferrer" className="rounded-lg border px-3 py-1.5 text-xs font-semibold underline">{m.name || dt('Dokument')}</a>
                ))}
              </div>
            )}
            {report.rejectionReason && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{dt('Arsyeja e refuzimit')}: {report.rejectionReason}</p>}
          </>
        )}
      </div>
      {report && (
        <footer className="flex flex-wrap items-center gap-2 border-t border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-slate-950">
          {actionable && (
            <button type="button" disabled={busy || sendingMuni} onClick={() => void act('advance')} className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-black text-white hover:bg-emerald-700 disabled:opacity-50">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ArrowRight className="h-4 w-4" aria-hidden="true" />}
              {queue === 'pending' ? dt('Aprovo raportin') : dt('Kalo në fazën tjetër')}<Kbd>A</Kbd>
            </button>
          )}
          {actionable && (queue === 'pending' || queue === 'approved') && (
            <button
              type="button"
              disabled={busy || sendingMuni}
              onClick={() => void handleDispatchToMunicipality()}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-black text-white hover:bg-blue-700 disabled:opacity-50"
              title="Dërgo raportimin në llogarinë e Zërit të Komunës dhe në emailin zyrtar të komunës"
            >
              {sendingMuni ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Building2 className="h-4 w-4" aria-hidden="true" />}
              <Mail className="h-4 w-4" aria-hidden="true" />
              <span>Vazhdo → Dërgo Komunës</span>
            </button>
          )}
          {actionable && (
            <button type="button" disabled={busy} onClick={() => void act('reject')} className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-rose-200 px-4 text-sm font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-500/30 dark:text-rose-300">
              <Ban className="h-4 w-4" aria-hidden="true" />{dt('Refuzo')}<Kbd>R</Kbd>
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => void act('delete')} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-rose-600 px-4 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-50">
            <Trash2 className="h-4 w-4" aria-hidden="true" />Fshij
          </button>
          {nav?.onNext && (
            <button type="button" onClick={nav.onNext} className="inline-flex min-h-12 items-center gap-2 rounded-xl px-3 text-sm font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10">
              <SkipForward className="h-4 w-4" aria-hidden="true" />{dt('Kalo')}<Kbd>→</Kbd>
            </button>
          )}
        </footer>
      )}
    </DrawerShell>
  );
}

/* ------------------------------------------------------------------ */
/* The report drawer                                                   */
/* ------------------------------------------------------------------ */

const ROLE_LABEL: Record<string, string> = { superadmin: 'Superadmin', manager: 'Menaxher', agent: 'Agjent', municipality: 'Komunë', monitor: 'Monitorim' };

export function ReportWorkflowDrawer({ reportId, onClose, onChanged, startAction, inline, nav, onMoved }: {
  reportId: string; onClose: () => void; onChanged?: () => void; startAction?: ReportAction;
  /** Rendered as a panel in the page (the laptop desk) instead of a window over it. */
  inline?: boolean;
  /** Present when the report is one of a list being worked through. */
  nav?: DeskNav;
  /** A decision moved the report out of the list: the list shows the next one and does not reload this one. */
  onMoved?: (id: string) => void;
}) {
  const [detail, setDetail] = useState<ReportWorkflowDetail | null>(null);
  const [error, setError] = useState('');
  const [active, setActive] = useState<ActionOption | null>(null);
  const [cropping, setCropping] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [savingEdits, setSavingEdits] = useState(false);
  const [editDraft, setEditDraft] = useState({ title: '', description: '', address: '', urgency: '' });
  const [editDirty, setEditDirty] = useState(false);
  const contact = useReportContact(reportId);

  const load = useCallback(async () => {
    setError('');
    try {
      const next = await fetchReportWorkflow(reportId);
      setDetail(next);
      setEditDraft({
        title: next.report.title || '',
        description: next.report.description || '',
        address: next.report.address || '',
        urgency: next.report.urgency || 'Mesatare',
      });
      setEditDirty(false);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [reportId]);

  useEffect(() => { setDetail(null); setActive(null); void load(); }, [load]);

  const saveEditorialFields = async () => {
    if (!detail || savingEdits) return;
    setSavingEdits(true);
    try {
      await directUpdateReportFields(reportId, editDraft);
      toast.success('Ndryshimet u ruajtën.');
      setEditDirty(false);
      await load();
      onChanged?.();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSavingEdits(false);
    }
  };
  // Opened from a row's own button: preselect that action once the detail is in.
  useEffect(() => {
    if (!detail || !startAction) return;
    const wanted = detail.actions.find(a => a.action === startAction);
    if (wanted) setActive(wanted);
  }, [detail, startAction]);

  const done = async (message: string, moved: boolean) => {
    toast.success(message);
    setActive(null);
    if (moved && onMoved) { onMoved(reportId); return; }
    await load();
    onChanged?.();
  };

  const r = detail?.report;
  const primary = detail?.actions.find(a => a.tone === 'primary');
  const danger = detail?.actions.find(a => a.tone === 'danger');
  const others = (detail?.actions ?? []).filter(a => a !== primary && a !== danger);
  const picks = (a: ActionOption) => a.action === 'assign' || a.action === 'update_assignees';

  /** One click for a step that needs no text and no people (approving); a form for the rest. */
  const choose = async (a: ActionOption) => {
    if (!r || busy) return;
    if (a.requires || picks(a) || a.tone === 'danger') { setActive(a); return; }
    setBusy(true);
    try {
      const result = await runReportAction(reportId, { action: a.action, expectedStatus: r.status, requestId: newRequestId() });
      const moved = result.from !== result.to;
      await done(moved ? `${dt('Raporti kaloi në')} "${dt(result.label)}".` : `${dt(a.label)}: ${dt('u ruajt')}.`, moved);
    } catch (e) {
      // Nothing changed on the server: the previous status stands.
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { if (active) setActive(null); else if (!inline && !cropping) onClose(); return; }
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target) || cropping || active) return;
      const k = e.key.toLowerCase();
      if (k === 'j' || e.key === 'ArrowDown' || e.key === 'ArrowRight') { if (nav?.onNext) { e.preventDefault(); nav.onNext(); } }
      else if (k === 'k' || e.key === 'ArrowUp' || e.key === 'ArrowLeft') { if (nav?.onPrev) { e.preventDefault(); nav.onPrev(); } }
      else if (k === 'a' && primary) { e.preventDefault(); void choose(primary); }
      else if (k === 'r' && danger) { e.preventDefault(); void choose(danger); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const imageList = detail ? (detail.report.media.filter(m => m.type === 'image').length ? detail.report.media.filter(m => m.type === 'image') : detail.report.images.map(url => ({ url, type: 'image', name: '', edited: false }))) : [];
  const videoList = detail ? detail.report.media.filter(m => m.type === 'video') : [];

  const removePhoto = async (url: string) => {
    const reason = await askReason(dt('Pse hiqet kjo foto? (e lexon vetëm stafi, së paku 5 shenja)'), { minLength: 5 }) ?? '';
    if (reason.trim().length < 5) return;
    setPhotoBusy(true);
    try { await removeReportPhoto(reportId, url, reason.trim()); toast.success(dt('Fotoja u hoq (ruhet privatisht dhe zhbëhet).')); await load(); }
    catch (e) { toast.error((e as Error).message); }
    finally { setPhotoBusy(false); }
  };

  /** "Ndrysho foto": a replacement from this device; the original is kept privately by the server, like a crop. */
  const changePhoto = (url: string) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      if (file.size > 6 * 1024 * 1024) { toast.error(dt('Fotoja është mbi 6 MB.')); return; }
      const reader = new FileReader();
      reader.onload = async () => {
        setPhotoBusy(true);
        try { await cropReportPhoto(reportId, url, String(reader.result)); toast.success(dt('Fotoja u ndryshua.')); await load(); }
        catch (e) { toast.error((e as Error).message); }
        finally { setPhotoBusy(false); }
      };
      reader.readAsDataURL(file);
    };
    input.click();
  };

  return (
    <>
      <DrawerShell inline={inline} onClose={onClose}>
        <DeskHeader
          trackingId={r?.trackingId || reportId}
          title={r?.title || dt('Raporti')}
          meta={r ? [r.municipality, r.address, r.category].filter(Boolean).join(' · ') : undefined}
          nav={nav}
          onClose={onClose}
          inline={inline}
        />

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
          {error && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
              <span>{error}</span>
              <button type="button" onClick={() => void load()} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-bold text-rose-700 ring-1 ring-rose-200 dark:bg-transparent"><RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />{dt('Provo përsëri')}</button>
            </div>
          )}
          {!detail && !error && <div className="flex h-40 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-slate-400" aria-label={dt('Duke ngarkuar')} /></div>}

          {detail && r && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <QueueBadge queue={r.queue} overdue={r.overdue} />
                <PriorityBadge level={r.priorityLevel} score={r.priorityScore} />
                {r.sector && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700 dark:bg-white/10 dark:text-slate-200">{r.sector}</span>}
                <span className="ml-auto text-[11px] text-slate-500">{ago(r.createdAtMs)} · {dt('Roli juaj')}: {dt(ROLE_LABEL[detail.role] ?? detail.role)}</span>
              </div>
              <StageTrack queue={r.queue} />
              {r.priorityReasons.length > 0 && <p className="text-[11px] text-slate-500">{dt('Pse ky prioritet')}: {r.priorityReasons.join(' · ')}</p>}

              {r.workflow && (r.workflow as { approvedByName?: string }).approvedByName && (
                <p className="rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200">
                  {dt('Aprovuar nga')} {(r.workflow as { approvedByName?: string }).approvedByName} · {formatWhen(Number((r.workflow as { approvedAtMs?: number }).approvedAtMs))}
                </p>
              )}

              <MediaModerationStudio
                images={imageList}
                videos={videoList}
                canEdit={Boolean(r.canEditPhotos)}
                busy={photoBusy}
                onReplacePhoto={changePhoto}
                onCropPhoto={(url) => setCropping(url)}
                onRemoveMedia={(url) => void removePhoto(url)}
              />

              {/* Editable Overview & Description Card with Save */}
              <section aria-label={dt('Përshkrimi')} className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-white/5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[11px] font-black uppercase tracking-wider text-slate-500">Redaktimi i Rastit (Overview & Përshkrimi)</h3>
                  {editDirty && (
                    <button
                      type="button"
                      disabled={savingEdits}
                      onClick={() => void saveEditorialFields()}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-black text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {savingEdits ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Save className="h-3.5 w-3.5" aria-hidden="true" />}
                      <span>Ruaj Ndryshimet</span>
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <label className="block sm:col-span-2">
                    <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">Titulli</span>
                    <input
                      type="text"
                      value={editDraft.title}
                      onChange={(e) => { setEditDraft((d) => ({ ...d, title: e.target.value })); setEditDirty(true); }}
                      className={cn(
                        'min-h-9 w-full rounded-xl border bg-white px-3 text-sm font-semibold text-slate-900 dark:bg-slate-950 dark:text-white',
                        editDraft.title.trim().length >= 5 ? 'border-emerald-500/60' : 'border-rose-400',
                      )}
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">Urgjenca</span>
                    <select
                      value={editDraft.urgency}
                      onChange={(e) => { setEditDraft((d) => ({ ...d, urgency: e.target.value })); setEditDirty(true); }}
                      className="min-h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-900 dark:border-white/10 dark:bg-slate-950 dark:text-white"
                    >
                      <option value="Kritike">Kritike</option>
                      <option value="E lartë">E lartë</option>
                      <option value="Mesatare">Mesatare</option>
                      <option value="E ulët">E ulët</option>
                    </select>
                  </label>
                </div>
                <label className="block">
                  <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">{dt('Përshkrimi')}</span>
                  <textarea
                    rows={4}
                    value={editDraft.description}
                    onChange={(e) => { setEditDraft((d) => ({ ...d, description: e.target.value })); setEditDirty(true); }}
                    className={cn(
                      'w-full rounded-xl border bg-white p-3 text-sm leading-relaxed text-slate-800 dark:bg-slate-950 dark:text-slate-100',
                      editDraft.description.trim().length >= 15 ? 'border-emerald-500/60' : 'border-rose-400',
                    )}
                  />
                </label>
              </section>

              <section aria-label={dt('Raportuesi')} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl border border-slate-200 p-3 text-sm dark:border-white/10">
                <div className="min-w-0">
                  <p className="text-[11px] font-black uppercase tracking-wider text-slate-400">{dt('Raportuesi')}</p>
                  <p className="break-words font-semibold text-slate-900 dark:text-white">{r.authorName ? (contact?.name || r.authorName) : dt('Anonim')}</p>
                </div>
                {contact?.phone && r.authorName && (
                  <a href={`tel:${contact.phone.replace(/\s+/g, '')}`} className="ml-auto inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white dark:bg-white dark:text-slate-900"><Phone className="h-3.5 w-3.5" aria-hidden="true" />{contact.phone}</a>
                )}
              </section>

              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-2xl border border-slate-200 p-3 text-sm dark:border-white/10">
                {([
                  ['Kategoria', [r.category, r.topicCategory].filter(Boolean).join(' · ')],
                  ['Urgjenca', r.urgency],
                  ['Terreni', r.terrain || r.zone],
                  ['Komuna', r.municipality],
                  ['Lagjja', r.neighborhood],
                  ['Adresa / lokacioni', r.address || (r.lat != null && r.lng != null ? `${r.lat.toFixed(5)}, ${r.lng.toFixed(5)}` : '')],
                  ['Ministria / institucioni', [r.responsibleInstitution, r.responsibleOffice].filter(Boolean).join(' · ')],
                  ['Niveli', r.responsibleLevel],
                  ['Dërguar', formatWhen(r.createdAtMs)],
                ] as const).map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{dt(label)}</dt>
                    <dd className="mt-0.5 break-words font-medium text-slate-800 dark:text-slate-100">{value || '—'}</dd>
                  </div>
                ))}
              </dl>
              {r.lat != null && r.lng != null && (
                <a href={`https://www.openstreetmap.org/?mlat=${r.lat}&mlon=${r.lng}#map=17/${r.lat}/${r.lng}`} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-1.5 text-xs font-bold text-sky-700 underline dark:text-sky-300"><MapPin className="h-3.5 w-3.5" aria-hidden="true" />{dt('Hape në hartë')}</a>
              )}
              {r.rejectionReason && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"><b>{dt('Arsyeja e refuzimit')}:</b> {r.rejectionReason}</p>}
              {r.resolutionSummary && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200"><b>{dt('Zgjidhja e verifikuar')}:</b> {r.resolutionSummary}</p>}
              {r.finalOutcome && <p className="rounded-xl bg-slate-100 p-3 text-sm text-slate-800 dark:bg-white/10 dark:text-slate-100"><b>{dt('Rezultati përfundimtar')}:</b> {r.finalOutcome}</p>}

              <details className="group rounded-2xl border border-slate-200 dark:border-white/10" open={detail.assignments.length > 0 && r.queue !== 'pending'}>
                <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-3 text-xs font-black uppercase tracking-wide text-slate-500"><Users className="h-4 w-4" aria-hidden="true" />{dt('Caktimet')} ({detail.assignments.length})</summary>
                <div className="px-3 pb-3">
                  {detail.assignments.length === 0 ? <p className="text-sm text-slate-500">{dt('Ende pa përgjegjës.')}</p> : (
                    <ul className="space-y-2">
                      {detail.assignments.map(a => (
                        <li key={a.key} className="rounded-xl border border-slate-200 p-3 text-sm dark:border-white/10">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900 dark:text-white">{a.name || a.municipality || a.uid}</span>
                            <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-bold',
                              a.status === 'active' ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
                                : a.status === 'submitted' ? 'bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300'
                                  : a.status === 'completed' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                                    : 'bg-slate-100 text-slate-500 dark:bg-white/10')}>
                              {dt({ active: 'Në punë', submitted: 'Zgjidhja e dërguar', completed: 'E përfunduar', cancelled: 'E hequr' }[a.status])}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-slate-500">{a.type === 'municipality' ? dt('Komunë') : dt('Agjent')} · {dt('caktuar nga')} {a.assignedByName || '—'} · {formatWhen(a.assignedAtMs)}</p>
                          {a.note && <p className="mt-1 text-xs text-slate-700 dark:text-slate-300"><b>{dt('Zgjidhja')}:</b> {a.note}</p>}
                          {a.evidence && a.evidence.length > 0 && <p className="mt-1 flex flex-wrap gap-2 text-xs">{a.evidence.map(u => <a key={u} href={u} target="_blank" rel="noreferrer" className="text-sky-700 underline dark:text-sky-300">{dt('Dëshmi')}</a>)}</p>}
                          {a.returnReason && a.status === 'active' && <p className="mt-1 text-xs text-amber-700 dark:text-amber-300"><b>{dt('U kthye')}:</b> {a.returnReason}</p>}
                          {a.cancelReason && a.status === 'cancelled' && <p className="mt-1 text-xs text-slate-500">{a.cancelReason}</p>}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </details>

              <details className="rounded-2xl border border-slate-200 dark:border-white/10">
                <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-3 text-xs font-black uppercase tracking-wide text-slate-500"><UserCheck className="h-4 w-4" aria-hidden="true" />{dt('Detyrat e lidhura')} ({detail.tasks.length})</summary>
                <div className="px-3 pb-3">
                  {detail.tasks.length === 0 ? <p className="text-sm text-slate-500">{dt('Asnjë detyrë.')}</p> : (
                    <ul className="space-y-1.5">
                      {detail.tasks.map(t => (
                        <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-white/5">
                          <span><b>{dt(TASK_TEXT[t.kind]?.label ?? t.kind)}</b> · {t.assigneeName || (t.needsAssignment ? dt('Kërkon caktim') : dt('Radha'))}</span>
                          <span className={cn('font-bold', t.status === 'open' ? 'text-amber-700 dark:text-amber-300' : t.status === 'done' ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-400')}>
                            {dt(t.status === 'open' ? 'E hapur' : t.status === 'done' ? 'E kryer' : 'E anuluar')}{t.status === 'open' && t.dueAtMs ? ` · ${dt('afati')} ${formatWhen(t.dueAtMs)}` : ''}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </details>

              <details className="rounded-2xl border border-slate-200 dark:border-white/10">
                <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-3 text-xs font-black uppercase tracking-wide text-slate-500"><History className="h-4 w-4" aria-hidden="true" />{dt('Historiku i vendimeve')} ({detail.history.length || detail.timeline.length})</summary>
                <div className="px-3 pb-3">
                  {detail.history.length === 0 && detail.timeline.length === 0 ? <p className="text-sm text-slate-500">{dt('Pa histori ende.')}</p> : (
                    <ol className="space-y-2 border-l-2 border-slate-200 pl-4 dark:border-white/10">
                      {detail.history.map(h => (
                        <li key={h.id} className="text-sm">
                          <p className="font-semibold text-slate-900 dark:text-white">{dt(h.label)}{h.from !== h.to && <span className="font-normal text-slate-500"> · {dt(QUEUE_TEXT[h.from]?.label ?? h.fromStatus)} → {dt(QUEUE_TEXT[h.to]?.label ?? h.toStatus)}</span>}</p>
                          <p className="text-xs text-slate-500">{h.actorName || '—'}{h.workflowRole ? ` (${dt(ROLE_LABEL[h.workflowRole] ?? h.workflowRole)})` : ''}{h.onBehalf ? ` · ${dt('në emër të përgjegjësit')}` : ''} · {formatWhen(h.atMs)}</p>
                          {h.text && <p className="mt-0.5 text-xs text-slate-700 dark:text-slate-300">{h.text}</p>}
                        </li>
                      ))}
                      {detail.history.length === 0 && detail.timeline.slice().reverse().map((t, i) => (
                        <li key={i} className="text-sm">
                          <p className="font-semibold text-slate-900 dark:text-white">{t.status}</p>
                          <p className="text-xs text-slate-500">{t.updatedBy} · {t.date ? new Date(t.date).toLocaleString('sq-AL') : ''}</p>
                          {t.comment && <p className="text-xs text-slate-700 dark:text-slate-300">{t.comment}</p>}
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </details>
            </>
          )}
        </div>

        {/* The decision lives at the bottom, always in reach: approve and move on, refuse with a reason, or skip. */}
        {detail && r && (
          <footer aria-label={dt('Veprimet')} className="max-h-[65%] overflow-y-auto border-t border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-slate-950">
            {active ? (
              <ActionForm
                key={active.action}
                reportId={reportId}
                option={active}
                status={r.status}
                currentAssignees={detail.assignments.filter(a => a.status === 'active' || a.status === 'submitted')}
                onCancel={() => setActive(null)}
                onDone={done}
              />
            ) : detail.actions.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-slate-500">{detail.role === 'monitor' ? dt('Monitorimi sheh progresin dhe historikun; nuk ndryshon asgjë.') : dt('Në këtë fazë nuk keni veprim për të bërë. Kush vepron')}{detail.role !== 'monitor' && `: ${dt(QUEUE_TEXT[r.queue].owner)}.`}</p>
                {nav?.onNext && <button type="button" onClick={nav.onNext} className="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"><SkipForward className="h-4 w-4" aria-hidden="true" />{dt('Kalo')}<Kbd>→</Kbd></button>}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                {primary && (
                  <button type="button" disabled={busy} onClick={() => void choose(primary)} className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-black text-white hover:bg-emerald-700 disabled:opacity-50">
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}{dt(primary.label)}<Kbd>A</Kbd>
                  </button>
                )}
                {danger && (
                  <button type="button" disabled={busy} onClick={() => void choose(danger)} className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-rose-200 px-4 text-sm font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-500/30 dark:text-rose-300">
                    <Ban className="h-4 w-4" aria-hidden="true" />{dt('Refuzo')}<Kbd>R</Kbd>
                  </button>
                )}
                {others.map(a => (
                  <button key={a.action} type="button" disabled={busy} onClick={() => void choose(a)} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-slate-100 px-4 text-sm font-bold text-slate-800 hover:bg-slate-200 disabled:opacity-50 dark:bg-white/10 dark:text-slate-100">
                    {a.to && a.to !== r.queue ? <ArrowRight className="h-4 w-4" aria-hidden="true" /> : <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}{dt(a.label)}
                  </button>
                ))}
                {(detail.role === 'superadmin' || detail.role === 'manager') && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      if (!window.confirm(`A jeni i sigurt që doni ta fshini përgjithmonë raportimin "${r.title || r.trackingId}"?`)) return;
                      setBusy(true);
                      try {
                        await directDeleteReport(reportId);
                        await done('Raportimi u fshi përgjithmonë.', true);
                      } catch (e) {
                        toast.error((e as Error).message);
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-rose-600 px-4 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />Fshij
                  </button>
                )}
                {nav?.onNext && (
                  <button type="button" onClick={nav.onNext} className="inline-flex min-h-12 items-center gap-2 rounded-xl px-3 text-sm font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10">
                    <SkipForward className="h-4 w-4" aria-hidden="true" />{dt('Kalo')}<Kbd>→</Kbd>
                  </button>
                )}
              </div>
            )}
          </footer>
        )}
      </DrawerShell>
      {cropping && (
        <PhotoCropper reportId={reportId} url={cropping} onClose={() => setCropping(null)} onCropped={() => { setCropping(null); void load(); }} />
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* One action: its text, its people, and the request                   */
/* ------------------------------------------------------------------ */

function ActionForm({ reportId, option, status, currentAssignees, onCancel, onDone }: {
  reportId: string;
  option: ActionOption;
  status: string;
  currentAssignees: ReportWorkflowDetail['assignments'];
  onCancel: () => void;
  onDone: (message: string, moved: boolean) => Promise<void>;
}) {
  // One id per opened form: a double click or a retry is applied by the server once.
  const requestId = useMemo(() => newRequestId(), []);
  const [text, setText] = useState('');
  const [evidence, setEvidence] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const picking = option.action === 'assign' || option.action === 'update_assignees';
  const [people, setPeople] = useState<CandidateRow[] | null>(null);
  const [municipality, setMunicipality] = useState<{ name: string; hasAccount: boolean } | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(currentAssignees.map(a => a.type === 'agent' ? `u:${a.uid}` : `m:${a.municipality}`)));

  useEffect(() => {
    if (!picking) return;
    fetchCandidates(reportId).then(result => { setPeople(result.people); setMunicipality(result.municipality); }).catch(e => setError((e as Error).message));
  }, [picking, reportId]);

  const toggle = (key: string) => setChosen(prev => { const next = new Set(prev); if (next.has(key)) next.delete(key); else next.add(key); return next; });

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const assignees = picking
        ? [...chosen].map(key => key.startsWith('u:') ? { type: 'agent' as const, uid: key.slice(2) } : { type: 'municipality' as const, municipality: key.slice(2) })
        : undefined;
      const field = option.requires?.field;
      const result = await runReportAction(reportId, {
        action: option.action,
        reason: field === 'reason' ? text.trim() : undefined,
        note: field === 'note' || !field ? text.trim() || undefined : undefined,
        assignees,
        evidence: option.action === 'submit_resolution' ? evidence.split(/\s+/).map(s => s.trim()).filter(Boolean) : undefined,
        expectedStatus: status,
        requestId,
      });
      await onDone(result.from !== result.to ? `${dt('Raporti kaloi në')} "${dt(result.label)}".` : `${dt(option.label)}: ${dt('u ruajt')}.`, result.from !== result.to);
    } catch (e) {
      // Nothing changed on the server: the previous status stands.
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const runAuto = async () => {
    setBusy(true);
    setError('');
    try {
      await autoAssign(reportId, requestId);
      await onDone(dt('Sistemi caktoi përgjegjësin më të përshtatshëm.'), true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const needsText = Boolean(option.requires);
  const enough = !needsText || text.trim().length >= (option.requires?.min ?? 0);
  const valid = enough && (!picking || chosen.size > 0);

  return (
    <div className="mt-3 space-y-3 rounded-xl bg-slate-50 p-3 dark:bg-white/5">
      <p className="text-sm font-bold text-slate-900 dark:text-white">{dt(option.label)}</p>

      {picking && (
        <div className="space-y-2">
          {option.action === 'assign' && (
            <button type="button" onClick={() => void runAuto()} disabled={busy} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-violet-600 px-3 text-sm font-bold text-white hover:bg-violet-700 disabled:opacity-50">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />{dt('Cakto automatikisht (sistemi zgjedh)')}
            </button>
          )}
          <p className="text-xs text-slate-500">{dt('Ose zgjidhni një a më shumë përgjegjës. Secili merr caktimin e vet; raporti mbetet një.')}</p>
          {!people && !error && <Loader2 className="h-5 w-5 animate-spin text-slate-400" aria-label={dt('Duke ngarkuar')} />}
          {municipality && (
            <label className={cn('flex items-center gap-2 rounded-lg border p-2 text-sm', municipality.hasAccount ? 'border-slate-200 dark:border-white/10' : 'border-dashed border-slate-200 opacity-60 dark:border-white/10')}>
              <input type="checkbox" disabled={!municipality.hasAccount} checked={chosen.has(`m:${municipality.name}`)} onChange={() => toggle(`m:${municipality.name}`)} />
              <span className="font-semibold">{dt('Komuna')} {municipality.name}</span>
              <span className="text-xs text-slate-500">{municipality.hasAccount ? dt('përgjegjësi institucional') : dt('pa llogari aktive — nuk mund të caktohet')}</span>
            </label>
          )}
          {people && (
            <ul className="max-h-64 space-y-1 overflow-y-auto">
              {people.map(p => (
                <li key={p.uid}>
                  <label className={cn('flex items-start gap-2 rounded-lg border p-2 text-sm', p.eligible ? 'border-slate-200 dark:border-white/10' : 'border-dashed border-slate-200 opacity-60 dark:border-white/10')}>
                    <input type="checkbox" className="mt-1" disabled={!p.eligible && !chosen.has(`u:${p.uid}`)} checked={chosen.has(`u:${p.uid}`)} onChange={() => toggle(`u:${p.uid}`)} />
                    <span className="min-w-0 flex-1">
                      <span className="font-semibold">{p.name}</span> <span className="text-xs text-slate-500">({p.role}{p.department ? ` · ${p.department}` : ''}{p.municipality ? ` · ${p.municipality}` : ''})</span>
                      <span className="block text-xs text-slate-500">{p.eligible ? `${dt('Pikë')} ${p.score} · ${p.why.join(' · ')}` : `${dt('Jo i përshtatshëm')}: ${p.excluded}`}</span>
                    </span>
                    <span className="text-xs font-bold text-slate-600 dark:text-slate-300">{p.load}/{p.capacity}</span>
                  </label>
                </li>
              ))}
              {people.length === 0 && <li className="text-sm text-slate-500">{dt('Nuk ka staf me leje pune.')}</li>}
            </ul>
          )}
        </div>
      )}

      {needsText || !picking ? (
        <label className="block">
          <span className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">{dt(option.requires?.prompt ?? 'Shënim (opsional)')}{option.requires ? ` *` : ''}</span>
          {option.tone === 'danger' && option.requires?.field === 'reason' && (
            <span className="mb-2 flex flex-wrap gap-1.5" role="group" aria-label={dt('Arsye të gatshme')}>
              {REJECT_REASONS.map(reason => (
                <button key={reason} type="button" onClick={() => setText(reason)} className={cn('min-h-9 rounded-lg px-2.5 text-xs font-bold ring-1', text === reason ? 'bg-rose-600 text-white ring-rose-600' : 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-200 dark:ring-white/10')}>{dt(reason)}</button>
              ))}
            </span>
          )}
          <textarea autoFocus={Boolean(option.requires)} value={text} onChange={e => setText(e.target.value)} rows={3} maxLength={1200} className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-sm dark:border-white/10 dark:bg-slate-900" />
          {option.requires && <span className="text-[11px] text-slate-500">{text.trim().length}/{option.requires.min}+ {dt('shenja')}</span>}
        </label>
      ) : null}

      {option.action === 'reject_report' && (
        <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 dark:bg-rose-500/10 dark:text-rose-200">
          {dt('Raportimi i refuzuar fshihet automatikisht pas 24 orësh, bashkë me fotot dhe videot nga Storage. Qytetari e sheh arsyen deri atëherë.')}
        </p>
      )}

      {option.action === 'submit_resolution' && (
        <label className="block">
          <span className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">{dt('Dëshmi (lidhje foto ose dokumenti, një për rresht, opsionale)')}</span>
          <textarea value={evidence} onChange={e => setEvidence(e.target.value)} rows={2} className="w-full rounded-xl border border-slate-200 bg-white p-2.5 font-mono text-xs dark:border-white/10 dark:bg-slate-900" placeholder="https://…" />
        </label>
      )}

      {error && <p role="alert" className="flex items-start gap-2 rounded-lg bg-rose-50 p-2 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{error}</p>}

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void submit()} disabled={busy || !valid} className={cn('inline-flex min-h-10 items-center gap-2 rounded-xl px-4 text-sm font-bold text-white disabled:opacity-40', option.tone === 'danger' ? 'bg-rose-600 hover:bg-rose-700' : 'bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-900')}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}{dt('Konfirmo')}
        </button>
        <button type="button" onClick={onCancel} disabled={busy} className="inline-flex min-h-10 items-center rounded-xl px-4 text-sm font-bold text-slate-700 hover:bg-slate-200 dark:text-slate-200 dark:hover:bg-white/10">{dt('Anulo')}</button>
        <span className="flex items-center gap-1 text-[11px] text-slate-500"><Clock className="h-3.5 w-3.5" aria-hidden="true" />{dt('Serveri e kontrollon dhe e regjistron në histori.')}</span>
      </div>
    </div>
  );
}
