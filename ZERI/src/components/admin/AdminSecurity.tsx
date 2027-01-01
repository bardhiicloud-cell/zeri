import { dt } from '@/src/lib/dt';
import { useState, useCallback, useEffect, useMemo } from 'react';
import { Shield, AlertTriangle, UserCheck, Lock, Download, Loader2, Search, FileSpreadsheet } from 'lucide-react';
import { useStore } from '../../lib/store';
import { db } from '../../lib/firebase';
import { collection, getDocs, query, orderBy, limit, startAfter, type DocumentSnapshot } from 'firebase/firestore';
import { normalizeSearch } from '../../lib/adminNav';
import toast from 'react-hot-toast';

const PAGE_SIZE = 50;

type AuditStatusFilter = 'all' | 'success' | 'warning' | 'danger';

function formatAuditTime(value: unknown): string {
  if (!value) return '—';
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    const d = (value as { toDate: () => Date }).toDate();
    return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('sq-AL');
  }
  const d = new Date(value as string | number);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('sq-AL');
}

function downloadFile(filename: string, content: string, mime: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Strip undefined fields so the exported JSON never carries `undefined`. */
function safeExport(logs: unknown[]): string {
  return JSON.stringify(logs, (_k, v) => (v === undefined ? null : v), 2);
}

function downloadJson(filename: string, content: string) {
  downloadFile(filename, content, 'application/json');
}

export default function AdminSecurity() {
  const auditLogs = useStore(state => state.auditLogs);

  // Real server-side pagination: the rows on screen plus the query cursors
  // needed to move forward (and back) page by page, instead of the earlier
  // "next 50" button that rendered and did nothing.
  const [rows, setRows] = useState<any[]>(() => auditLogs.slice(0, PAGE_SIZE));
  const [cursorStack, setCursorStack] = useState<DocumentSnapshot[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasNext, setHasNext] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<AuditStatusFilter>('all');

  const loadPage = useCallback(async (cursor: DocumentSnapshot | null, isBack = false) => {
    setLoading(true);
    try {
      const base = query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(PAGE_SIZE));
      const q = cursor ? query(base, startAfter(cursor)) : base;
      const snap = await getDocs(q);
      const docs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      setRows(docs);
      setHasNext(snap.size === PAGE_SIZE);
      if (snap.docs.length > 0 && !isBack) {
        setCursorStack(stack => (cursor ? [...stack, snap.docs[snap.docs.length - 1]] : [snap.docs[snap.docs.length - 1]]));
      }
    } catch {
      // Offline / rules refusal: keep the in-memory slice so the panel stays
      // usable, and say so instead of failing silently.
      if (!cursor) setRows(useStore.getState().auditLogs.slice(0, PAGE_SIZE));
      setHasNext(false);
      toast.error(dt('Log-et e auditimit nuk u ngarkuan nga serveri — shfaqen të fundit lokalë.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadPage(null); }, [loadPage]);

  const exportJson = async () => {
    setExporting(true);
    try {
      // The full log, not just the visible page. Capped at 2000 so one click
      // cannot pull an unbounded collection, and the export stays a real file.
      const snap = await getDocs(query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(2000)));
      const all = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      downloadJson(`zeri-audit-log-${new Date().toISOString().slice(0, 10)}.json`, safeExport(all));
      toast.success(dt(`Eksportuan ${all.length} regjistrime.`));
    } catch {
      downloadJson(`zeri-audit-log-lokal-${new Date().toISOString().slice(0, 10)}.json`, safeExport(auditLogs));
      toast.error(dt('Eksportimi nga serveri dështoi — u eksportuan vetëm log-et lokale.'));
    } finally {
      setExporting(false);
    }
  };

  // Filter failed logs to show warning stats
  const failedLogins = useMemo(
    () => (rows.length > 0 ? rows : auditLogs).filter(l => l.status === 'danger').length,
    [rows, auditLogs],
  );

  const visibleRows = useMemo(() => {
    const needle = normalizeSearch(searchQuery);
    return rows.filter((log: any) => {
      if (statusFilter !== 'all' && log.status !== statusFilter) return false;
      if (!needle) return true;
      return normalizeSearch(`${log.action || ''} ${log.userEmail || ''} ${log.ip || ''} ${log.details || ''}`).includes(needle);
    });
  }, [rows, searchQuery, statusFilter]);

  const exportCsv = () => {
    if (visibleRows.length === 0) {
      toast.error(dt('Nuk ka regjistrime për eksportim.'));
      return;
    }
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = ['Veprimi', 'Statusi', 'Përdoruesi', 'IP', 'Detaje', 'Koha'].join(',');
    const body = visibleRows.map((log: any) => [
      log.action || '',
      log.status || '',
      log.userEmail || '',
      log.ip || '',
      log.details || '',
      formatAuditTime(log.createdAt),
    ].map(esc).join(','));
    downloadFile(
      `zeri-audit-log-${new Date().toISOString().slice(0, 10)}.csv`,
      `\uFEFF${[header, ...body].join('\n')}`,
      'text/csv;charset=utf-8;',
    );
    toast.success(dt(`U eksportuan ${visibleRows.length} regjistrime në CSV.`));
  };

  return (
    <div className="space-y-6 max-w-full mx-auto">
      {/* HEADER */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-6 pb-2">
        <div>
          <h2 className="text-3xl font-bold text-slate-900 dark:text-white tracking-tight title-serif flex items-center gap-3">
             <Shield className="w-8 h-8 text-indigo-600" />{dt(`Paneli i Auditimit & Sigurisë`)}
          </h2>
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400 mt-2">{dt(`Arkiva vizuale e log-eve: Cili admin u logua, çfarë klikoi i gjithë stafi (Audit Logging Live).`)}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-white/10 rounded-2xl p-6 shadow-sm dark:shadow-none hover:shadow transition-all relative overflow-hidden group">
          <div className="absolute right-0 top-0 w-32 h-32 bg-emerald-50 rounded-full blur-3xl opacity-50 group-hover:opacity-100 transition-opacity -mr-16 -mt-16 pointer-events-none" />
          <div className="flex items-center gap-4 relative z-10">
            <div className="w-12 h-12 bg-emerald-100 flex items-center justify-center rounded-xl text-emerald-600 shadow-sm dark:shadow-none border border-emerald-200">
              <UserCheck className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400 tracking-widest uppercase mb-1">{dt(`Statusi i Sistemit`)}</p>
              <p className="text-2xl font-bold text-slate-900 dark:text-white title-serif">{dt(`AKTIV`)}</p>
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-white/10 rounded-2xl p-6 shadow-sm dark:shadow-none hover:shadow transition-all relative overflow-hidden group">
          <div className="absolute right-0 top-0 w-32 h-32 bg-indigo-50 rounded-full blur-3xl opacity-50 group-hover:opacity-100 transition-opacity -mr-16 -mt-16 pointer-events-none" />
          <div className="flex items-center gap-4 relative z-10">
            <div className="w-12 h-12 bg-indigo-100 flex items-center justify-center rounded-xl text-indigo-600 shadow-sm dark:shadow-none border border-indigo-200">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400 tracking-widest uppercase mb-1">{dt(`Total Regjistrime (Logs)`)}</p>
              <p className="text-2xl font-bold text-slate-900 dark:text-white title-serif">{auditLogs.length}</p>
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-white/10 rounded-2xl p-6 shadow-sm dark:shadow-none hover:shadow transition-all relative overflow-hidden group">
          <div className="absolute right-0 top-0 w-32 h-32 bg-amber-50 rounded-full blur-3xl opacity-50 group-hover:opacity-100 transition-opacity -mr-16 -mt-16 pointer-events-none" />
          <div className="flex items-center gap-4 relative z-10">
             <div className="w-12 h-12 bg-amber-100 flex items-center justify-center rounded-xl text-amber-600 shadow-sm dark:shadow-none border border-amber-200">
               <Lock className="w-6 h-6" />
             </div>
             <div>
               <p className="text-xs font-bold text-slate-500 dark:text-slate-400 tracking-widest uppercase mb-1">{dt(`Veprime me Rrezik (Rrezik)`)}</p>
               <p className="text-2xl font-bold text-rose-600 title-serif">{failedLogins}</p>
             </div>
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-white/10 rounded-2xl shadow-sm dark:shadow-none overflow-hidden">
        <div className="p-5 md:p-6 border-b border-slate-100 dark:border-white/5 flex flex-col gap-4 bg-slate-50 dark:bg-slate-800/50">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight title-serif flex items-center gap-2">
              {dt(`Regjistri i Veprimeve (Logs DB)`)}
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400">({visibleRows.length})</span>
            </h2>
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={exportCsv}
                disabled={visibleRows.length === 0}
                className="px-4 py-2.5 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200/60 dark:border-white/10 shadow-sm dark:shadow-none rounded-xl text-sm font-bold tracking-wide hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors flex-1 sm:flex-none flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <FileSpreadsheet className="w-4 h-4" />{dt(`Eksporto CSV`)}
              </button>
              <button
                type="button"
                onClick={exportJson}
                disabled={exporting}
                className="px-4 py-2.5 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200/60 dark:border-white/10 shadow-sm dark:shadow-none rounded-xl text-sm font-bold tracking-wide hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors flex-1 sm:flex-none flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}{dt(`Eksporto JSON`)}
              </button>
            </div>
          </div>

          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={dt('Kërko sipas veprimit, email-it, IP-së ose detajeve...')}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white outline-none focus:border-indigo-500"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={dt('Filtro sipas statusit')}>
              {([
                { id: 'all', label: 'Të gjitha' },
                { id: 'success', label: 'Sukses' },
                { id: 'warning', label: 'Paralajmërim' },
                { id: 'danger', label: 'Rrezik' },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={statusFilter === opt.id}
                  onClick={() => setStatusFilter(opt.id)}
                  className={`px-3 py-2 rounded-xl text-xs font-bold border transition-colors ${
                    statusFilter === opt.id
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:border-indigo-300'
                  }`}
                >
                  {dt(opt.label)}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[800px]">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200/60 dark:border-white/10">
                <th className="p-4 text-xs font-bold tracking-widest uppercase text-slate-500 dark:text-slate-400">{dt(`Veprimi`)}</th>
                <th className="p-4 text-xs font-bold tracking-widest uppercase text-slate-500 dark:text-slate-400">{dt(`Subjekti / Përdoruesi`)}</th>
                <th className="p-4 text-xs font-bold tracking-widest uppercase text-slate-500 dark:text-slate-400">{dt(`Detaje nga Backend`)}</th>
                <th className="p-4 text-xs font-bold tracking-widest uppercase text-slate-500 dark:text-slate-400">{dt(`Koha e Regjistrimit`)}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/10">
              {visibleRows.length === 0 && (
                <tr>
                  <td colSpan={4} className="p-8 text-center text-slate-500 dark:text-slate-400">
                    {rows.length === 0
                      ? dt(`Nuk ka asnjë log të regjistruar deri tani. Filloni të përdorni sistemin për të mbushur Audit Log-un.`)
                      : dt(`Asnjë regjistrim nuk përputhet me filtrin ose kërkimin tuaj.`)}
                  </td>
                </tr>
              )}
              {visibleRows.map((log: any) => (
                <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors group">
                  <td className="p-4">
                    <span className={`inline-flex items-center px-2.5 py-1 rounded text-[11px] font-bold tracking-widest uppercase border ${
                      log.status === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/40 dark:border-emerald-800/60 dark:text-emerald-300' :
                      log.status === 'warning' ? 'bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-950/40 dark:border-amber-800/60 dark:text-amber-300' :
                      'bg-rose-50 border-rose-200 text-rose-700 dark:bg-rose-950/40 dark:border-rose-800/60 dark:text-rose-300'
                    }`}>
                      {log.action}
                    </span>
                  </td>
                  <td className="p-4 flex flex-col gap-1">
                    <span className="text-sm font-bold text-slate-900 dark:text-white">{log.userEmail || '—'}</span>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800/50 rounded px-1 w-max">{dt(`IP:`)} {log.ip || '—'}</span>
                  </td>
                  <td className="p-4 text-sm font-medium text-slate-700 dark:text-slate-300 max-w-sm truncate" title={log.details}>
                    {log.details || '-'}
                  </td>
                  <td className="p-4 text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest">
                    {formatAuditTime(log.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="p-4 border-t border-slate-100 dark:border-white/5 bg-slate-50 dark:bg-slate-800 flex items-center justify-center gap-3">
           <button
             type="button"
             onClick={() => {
               const nextStack = cursorStack.slice(0, -1);
               setCursorStack(nextStack);
               const prevCursor = nextStack.length >= 2 ? nextStack[nextStack.length - 2] : null;
               void loadPage(prevCursor, true);
             }}
             disabled={loading || cursorStack.length <= 1}
             className="text-sm font-bold text-slate-600 dark:text-slate-300 hover:text-indigo-600 transition-colors px-4 py-2 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-2xl disabled:opacity-40 disabled:cursor-not-allowed"
           >
             {dt('Faqja e mëparshme')}
           </button>
           <button
             type="button"
             onClick={() => void loadPage(cursorStack[cursorStack.length - 1] ?? null)}
             disabled={loading || !hasNext}
             className="text-sm font-bold text-indigo-600 hover:text-indigo-500 transition-colors px-4 py-2 hover:bg-indigo-50 dark:bg-slate-900 dark:hover:bg-slate-800 rounded-2xl disabled:opacity-50 disabled:cursor-not-allowed"
           >
             {loading ? <Loader2 className="w-4 h-4 animate-spin inline mr-1" /> : null}
             {dt(`Ngarko 50 Rekordet e Rradhës`)}
           </button>
        </div>
      </div>
    </div>
  );
}
