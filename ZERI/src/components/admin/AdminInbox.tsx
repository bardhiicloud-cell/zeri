import React, { useEffect, useMemo, useState } from 'react';
import { useInboxReports } from '../../lib/useInboxReports';
import {
  AlertTriangle, CheckCircle2, ChevronRight, ClipboardCheck, Clock, Newspaper, FileText, Headphones,
  Heart, HeartPulse, Megaphone, Pill, Search, Send, ShieldCheck, Download, MapPin, ArrowUpDown,
  ExternalLink, CheckSquare, Square, Layers, Zap,
} from 'lucide-react';
import { dt } from '@/src/lib/dt';
import { cn } from '../../lib/utils';
import { useStore } from '../../lib/store';
import { KOSOVO_MUNICIPALITIES } from '../../lib/constants';
import { canAccessSection, type AdminSection } from '../../lib/adminPermissions';
import { reportDueAt } from '../../lib/reportDue';
import { isSpecificScope, normalizeScope, recordMatchesScope, scopeKey } from '../../lib/municipalityScope';
import {
  INBOX_KINDS,
  adRequestItem,
  newsTipItem,
  muniRequestItem,
  chatItem,
  countByKind,
  donationItem,
  filterInbox,
  healthItem,
  isOverdueItem,
  reportItem,
  shortageItem,
  sortInbox,
  workFactItem,
  type InboxItem,
  type InboxKind,
} from '../../lib/adminInbox';
import { dueInfo } from '../../lib/reportQueue';
import { normalizeSearch } from '../../lib/adminNav';
import { useInboxSources } from '../../lib/useInboxSources';
import { AgeText } from './dashboard/DashboardParts';

const KIND_ICON: Record<InboxKind, React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>> = {
  report: FileText,
  workfact: ClipboardCheck,
  health: HeartPulse,
  shortage: Pill,
  chat: Headphones,
  donation: Heart,
  adrequest: Megaphone,
  munirequest: Send,
  newstip: Newspaper,
};

const KIND_ACCENT: Record<InboxKind, string> = {
  report: 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300',
  workfact: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300',
  health: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
  shortage: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
  chat: 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/50 dark:text-cyan-300',
  donation: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  adrequest: 'bg-purple-50 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300',
  munirequest: 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300',
  newstip: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

type SortMode = 'priority' | 'newest' | 'oldest';

export default function AdminInbox({
  viewer,
  onOpen,
}: {
  viewer?: { role: string; email?: string; permissions?: readonly string[] } | null;
  onOpen: (section: AdminSection, params?: { open?: string }) => void;
}) {
  const storeUser = useStore(state => state.currentUser);
  const currentUser = viewer ?? storeUser;
  const browserReports = useStore(state => state.reports);
  const reportsStatus = useStore(state => state.reportsStatus);
  const donationCauses = useStore(state => state.donationCauses);
  const scope = useStore(state => state.userMunicipality);

  const access = useMemo(
    () => ({
      reports: canAccessSection(currentUser, 'reports'),
      workfacts: canAccessSection(currentUser, 'workfacts'),
      health: canAccessSection(currentUser, 'health'),
      support: canAccessSection(currentUser, 'support'),
      donations: canAccessSection(currentUser, 'donations'),
      ads: canAccessSection(currentUser, 'ads'),
      news: currentUser?.role === 'newsadmin' || currentUser?.role === 'superadmin',
    }),
    [currentUser],
  );

  const municipalityScope = isSpecificScope(scope) ? scopeKey(scope) : undefined;
  const serverReports = useInboxReports(access.reports, municipalityScope);
  const reports = serverReports.status === 'ready' ? serverReports.items : browserReports;

  const sources = useInboxSources({
    workfacts: access.workfacts,
    health: access.health,
    support: access.support,
    ads: access.ads,
    news: access.news,
  });

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const [kind, setKind] = useState<InboxKind | ''>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [muniFilter, setMuniFilter] = useState('all');
  const [sortMode, setSortMode] = useState<SortMode>('priority');
  const [urgentOnly, setUrgentOnly] = useState(false);
  const [pageSize, setPageSize] = useState(50);
  const [shown, setShown] = useState(50);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());

  const allItems = useMemo(() => {
    const items: InboxItem[] = [];
    const push = (item: InboxItem | null) => item && items.push(item);

    if (access.reports) {
      for (const report of reports) {
        push(reportItem(report, reportDueAt(report), now));
      }
    }
    if (access.workfacts) {
      sources.workFacts.forEach(raw => push(workFactItem(raw)));
      sources.muniRequests.forEach(raw => push(muniRequestItem(raw)));
    }
    if (access.health) {
      sources.health.forEach(raw => push(healthItem(raw)));
      sources.shortages.forEach(raw => push(shortageItem(raw)));
    }
    if (access.support) sources.chats.forEach(raw => push(chatItem(raw)));
    if (access.donations) donationCauses.forEach(cause => push(donationItem({ ...cause } as never)));
    if (access.ads) sources.adRequests.forEach(raw => push(adRequestItem(raw)));
    if (access.news) sources.newsTips.forEach(raw => push(newsTipItem(raw)));
    return items;
  }, [access, reports, donationCauses, sources.workFacts, sources.muniRequests, sources.health, sources.shortages, sources.chats, sources.adRequests, sources.newsTips, now]);

  const scoped = isSpecificScope(scope);
  const inScope = useMemo(
    () => filterInbox(allItems, {
      inMunicipality: scoped ? item => !item.municipality || recordMatchesScope({ municipality: item.municipality }, scope) : undefined,
    }),
    [allItems, scoped, scope],
  );

  const counts = useMemo(() => countByKind(inScope), [inScope]);
  const overdue = useMemo(() => inScope.filter(item => isOverdueItem(item, now)).length, [inScope, now]);
  const urgentCount = useMemo(
    () => inScope.filter(item => item.urgency === 'critical' || item.urgency === 'high').length,
    [inScope],
  );
  const slaHealthPct = inScope.length === 0 ? 100 : Math.max(0, Math.round(((inScope.length - overdue) / inScope.length) * 100));

  const sorted = useMemo(() => {
    const filteredByKind = filterInbox(inScope, { kind });
    const needle = normalizeSearch(searchTerm);
    const filtered = filteredByKind.filter((item) => {
      if (muniFilter !== 'all' && item.municipality && scopeKey(item.municipality) !== scopeKey(muniFilter)) {
        return false;
      }
      if (muniFilter !== 'all' && !item.municipality) {
        return false;
      }
      if (urgentOnly && !isOverdueItem(item, now) && item.urgency !== 'critical' && item.urgency !== 'high') {
        return false;
      }
      if (!needle) return true;
      return normalizeSearch(`${item.title} ${item.reason} ${item.subtitle || ''} ${item.municipality || ''} ${item.recordId}`)
        .includes(needle);
    });

    if (sortMode === 'newest') {
      return [...filtered].sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
    }
    if (sortMode === 'oldest') {
      return [...filtered].sort((a, b) => (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0));
    }
    return sortInbox(filtered, now);
  }, [inScope, kind, muniFilter, sortMode, now, searchTerm, urgentOnly]);

  const visibleSlice = useMemo(() => sorted.slice(0, shown), [sorted, shown]);

  const activeItem = useMemo(() => {
    if (sorted.length === 0) return null;
    if (activeKey) {
      const found = sorted.find(i => i.key === activeKey);
      if (found) return found;
    }
    return sorted[0];
  }, [sorted, activeKey]);

  const visibleKinds = (Object.keys(INBOX_KINDS) as InboxKind[]).filter(key => {
    const section = INBOX_KINDS[key].section;
    return canAccessSection(currentUser, section);
  });

  const loading = (access.reports && (serverReports.status === 'loading' || (serverReports.status === 'error' && reportsStatus === 'loading'))) || !sources.ready;

  const toggleSelect = (key: string) => {
    setSelectedKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleSelectVisible = () => {
    if (visibleSlice.length > 0 && visibleSlice.every(i => selectedKeys.has(i.key))) {
      setSelectedKeys(new Set());
    } else {
      setSelectedKeys(new Set(visibleSlice.map(i => i.key)));
    }
  };

  const exportCsv = (subset?: InboxItem[]) => {
    const rows = subset && subset.length > 0 ? subset : sorted;
    if (rows.length === 0) return;
    const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = ['Kodi', 'Sektori', 'Titulli', 'Arsyeja', 'Komuna', 'Urgjenca', 'Vonuar SLA', 'Data'].join(',');
    const body = rows.map(item => [
      item.recordId,
      INBOX_KINDS[item.kind].label,
      item.title,
      item.reason,
      item.municipality || 'Nacionale',
      item.urgency,
      isOverdueItem(item, now) ? 'PO' : 'JO',
      item.createdAt,
    ].map(escape).join(','));
    const csv = `\uFEFF${[header, ...body].join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kutia-e-punes-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const openRecord = (item: InboxItem) => {
    onOpen(item.section, item.kind === 'report' ? { open: item.recordId } : undefined);
  };

  return (
    <div className="mx-auto max-w-[1520px] space-y-5">
      {/* Executive Enterprise Header & Telemetry Strip */}
      <header className="rounded-2xl border border-slate-200/85 bg-white p-5 shadow-xs dark:border-white/10 dark:bg-slate-900">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.16em] text-blue-700 dark:text-cyan-400">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Qendra Operacionale e Triazhit · Kapacitet i Lartë & SLA Live
            </span>
            <h2 className="mt-1 text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white">
              {dt(`Kutia e Punës`)}
            </h2>
            <p className="mt-0.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400" aria-live="polite">
              {loading
                ? dt(`Duke ngarkuar…`)
                : inScope.length === 0
                  ? dt(`Asgjë nuk pret veprim.`)
                  : `${inScope.length.toLocaleString()} ${dt(`gjëra presin veprim`)}${overdue > 0 ? ` · ${overdue.toLocaleString()} ${dt(`të vonuara`)}` : ''}`}
              {scoped && <span className="font-bold text-rose-600 dark:text-rose-400"> · {normalizeScope(scope)}</span>}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 flex-1 sm:flex-none">
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/90 px-3.5 py-2 text-center dark:border-white/10 dark:bg-slate-800/70">
                <span className="block font-mono text-lg font-black tabular-nums text-slate-950 dark:text-white">{inScope.length.toLocaleString()}</span>
                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">Në Radhë</span>
              </div>
              <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2 text-center dark:border-amber-500/20 dark:bg-amber-950/20">
                <span className="block font-mono text-lg font-black tabular-nums text-amber-800 dark:text-amber-300">{urgentCount.toLocaleString()}</span>
                <span className="block text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">Urgjente</span>
              </div>
              <div className="rounded-xl border border-rose-200/80 bg-rose-50/70 px-3.5 py-2 text-center dark:border-rose-500/20 dark:bg-rose-950/20">
                <span className="block font-mono text-lg font-black tabular-nums text-rose-700 dark:text-rose-300">{overdue.toLocaleString()}</span>
                <span className="block text-[10px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400">Vonuar SLA</span>
              </div>
              <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-3.5 py-2 text-center dark:border-emerald-500/20 dark:bg-emerald-950/20">
                <span className="block font-mono text-lg font-black tabular-nums text-emerald-700 dark:text-emerald-300">{slaHealthPct}%</span>
                <span className="block text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">Shëndeti SLA</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => exportCsv()}
              disabled={sorted.length === 0}
              className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-extrabold text-slate-700 transition hover:border-blue-300 hover:bg-slate-50 disabled:opacity-40 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>CSV</span>
            </button>
          </div>
        </div>

        {/* Wrapped Department Filter Matrix (Zero Scrollbar Clutter) */}
        <div className="mt-4 flex flex-wrap gap-1.5 border-t border-slate-100 pt-4 dark:border-white/10" role="tablist" aria-label={dt(`Lloji i punës`)}>
          {[{ key: '' as const, label: dt(`Të gjitha`), count: inScope.length }, ...visibleKinds.map(key => ({ key, label: dt(INBOX_KINDS[key].label), count: counts[key] }))].map(tab => {
            const active = kind === tab.key;
            const TabIcon = tab.key ? KIND_ICON[tab.key] : Layers;
            return (
              <button
                key={tab.key || 'all'}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setKind(tab.key);
                  setShown(pageSize);
                  setSelectedKeys(new Set());
                }}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-all',
                  active
                    ? 'border-slate-900 bg-slate-900 text-white shadow-xs dark:border-rose-600 dark:bg-rose-600'
                    : 'border-slate-200/80 bg-slate-50/70 text-slate-700 hover:border-slate-300 hover:bg-white dark:border-white/10 dark:bg-slate-800/50 dark:text-slate-300 dark:hover:bg-slate-800',
                )}
              >
                <TabIcon className="h-3.5 w-3.5 opacity-80" aria-hidden={true} />
                <span>{tab.label}</span>
                <span className={cn('rounded-full px-1.5 py-0.5 font-mono text-[10px] font-black tabular-nums', active ? 'bg-white/20 text-white' : 'bg-white text-slate-600 dark:bg-slate-900 dark:text-slate-300')}>
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </header>

      {/* High-Scale Search, Municipality, Sort & Batch Toolbar */}
      <div className="flex flex-col gap-2.5 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs lg:flex-row lg:items-center dark:border-white/10 dark:bg-slate-900">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setShown(pageSize);
            }}
            placeholder="Kërko sipas titullit, komunës, kodit ose arsyes…"
            className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-white/10 dark:bg-slate-800 dark:text-white"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <MapPin className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <select
              value={muniFilter}
              onChange={(e) => { setMuniFilter(e.target.value); setShown(pageSize); }}
              aria-label="Filtro sipas komunës"
              className="h-10 rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs font-bold text-slate-700 outline-none focus:border-blue-500 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">Të gjitha 38 Komunat</option>
              {KOSOVO_MUNICIPALITIES.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>

          <div className="relative">
            <ArrowUpDown className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              aria-label="Renditja e radhës"
              className="h-10 rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs font-bold text-slate-700 outline-none focus:border-blue-500 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="priority">Prioriteti SLA</option>
              <option value="newest">Më të rejat</option>
              <option value="oldest">Më të vjetrat</option>
            </select>
          </div>

          <select
            value={pageSize}
            onChange={(e) => {
              const next = Number(e.target.value);
              setPageSize(next);
              setShown(next);
            }}
            aria-label="Numri i rreshtave"
            className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-bold text-slate-700 outline-none focus:border-blue-500 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200"
          >
            <option value={50}>50 / faqe</option>
            <option value={100}>100 / faqe</option>
            <option value={250}>250 / faqe</option>
          </select>

          <button
            type="button"
            onClick={() => {
              setUrgentOnly((v) => !v);
              setShown(pageSize);
            }}
            className={cn(
              'inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-extrabold transition',
              urgentOnly
                ? 'border-rose-500 bg-rose-600 text-white shadow-xs'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-rose-300 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200',
            )}
          >
            {overdue > 0 ? <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" /> : <Clock className="h-3.5 w-3.5" aria-hidden="true" />}
            <span>{urgentOnly ? 'Vetëm Urgjente' : 'Urgjente & SLA'}</span>
          </button>
        </div>
      </div>

      {/* Bulk Selection Action Bar */}
      {selectedKeys.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-blue-200 bg-blue-50/90 px-4 py-2.5 text-xs font-bold text-blue-950 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-100">
          <span>{selectedKeys.size} raste të zgjedhura në radhë</span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => exportCsv(sorted.filter(i => selectedKeys.has(i.key)))}
              className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-xs font-extrabold text-slate-800 shadow-2xs hover:bg-slate-50 dark:bg-slate-900 dark:text-white"
            >
              <Download className="h-3.5 w-3.5" /> Eksporto CSV
            </button>
            <button
              type="button"
              onClick={() => {
                const first = sorted.find(i => selectedKeys.has(i.key));
                if (first) openRecord(first);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-blue-700"
            >
              <Zap className="h-3.5 w-3.5" /> Hap të parin
            </button>
            <button
              type="button"
              onClick={() => setSelectedKeys(new Set())}
              className="rounded-lg px-2.5 py-1.5 text-xs font-bold text-blue-800 hover:underline dark:text-blue-300"
            >
              Pastro
            </button>
          </div>
        </div>
      )}

      {sources.unavailable.length > 0 && (
        <p role="status" className="rounded-xl border border-amber-200/80 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-800 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-200">
          {dt(`Disa burime nuk u ngarkuan dhe mungojnë nga lista`)}.
        </p>
      )}

      {/* Master-Detail Split Workspace */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12 xl:items-start">
        {/* LEFT (8 cols): High-Density Queue List */}
        <section className="xl:col-span-8 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs dark:border-white/10 dark:bg-slate-900">
          {/* Queue Table Header */}
          {sorted.length > 0 && (
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-4 py-2.5 text-[11px] font-black uppercase tracking-wider text-slate-500 dark:border-white/10 dark:bg-slate-800/50 dark:text-slate-400">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={toggleSelectVisible}
                  aria-label="Zgjidh të gjitha të dukshmet"
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
                >
                  {visibleSlice.length > 0 && visibleSlice.every(i => selectedKeys.has(i.key))
                    ? <CheckSquare className="h-4 w-4 text-blue-600" />
                    : <Square className="h-4 w-4" />}
                </button>
                <span>Duke shfaqur {visibleSlice.length} nga {sorted.length.toLocaleString()} raste</span>
              </div>
              <span className="hidden sm:inline">Kliko për detaje · Dy-klik për hapje</span>
            </div>
          )}

          {loading && sorted.length === 0 ? (
            <div className="space-y-3 p-4" aria-label={dt(`Duke ngarkuar`)}>
              {[0, 1, 2, 3, 4].map(index => (
                <div key={index} className="h-16 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
              ))}
            </div>
          ) : sorted.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40">
                <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
              </div>
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                {kind ? dt(`Asgjë e këtij lloji nuk pret veprim.`) : dt(`Gjithçka është në rregull.`)}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                {scoped
                  ? `${dt(`Kufizimi aktiv:`)} ${normalizeScope(scope)}. ${dt(`Ndryshojeni lart djathtas për të parë të gjithë vendin.`)}`
                  : dt(`Raportet e reja dhe kërkesat do të shfaqen këtu.`)}
              </p>
            </div>
          ) : (
            <>
              <ul className="divide-y divide-slate-100 dark:divide-white/10">
                {visibleSlice.map(item => {
                  const Icon = KIND_ICON[item.kind];
                  const due = dueInfo(item.dueAt, 'Pending Review', now);
                  const late = isOverdueItem(item, now);
                  const isActive = activeItem?.key === item.key;
                  const isChecked = selectedKeys.has(item.key);
                  return (
                    <li
                      key={item.key}
                      className={cn(
                        '[content-visibility:auto] flex items-center gap-2 px-4 py-3 transition-colors',
                        isActive
                          ? 'bg-blue-50/70 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40',
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => toggleSelect(item.key)}
                        aria-label={`Zgjidh ${item.title}`}
                        className="shrink-0 text-slate-400 hover:text-blue-600"
                      >
                        {isChecked ? <CheckSquare className="h-4 w-4 text-blue-600" /> : <Square className="h-4 w-4" />}
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveKey(item.key)}
                        onDoubleClick={() => openRecord(item)}
                        className="group flex min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-none"
                      >
                        <span
                          className={cn(
                            'grid h-9 w-9 shrink-0 place-items-center rounded-xl',
                            item.urgency === 'critical'
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                              : item.urgency === 'high'
                                ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                                : KIND_ACCENT[item.kind],
                          )}
                        >
                          <Icon className="h-4 w-4" aria-hidden={true} />
                        </span>

                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className="truncate text-sm font-extrabold text-slate-900 group-hover:text-blue-700 dark:text-white dark:group-hover:text-cyan-300">
                              {item.title}
                            </span>
                            {item.urgency === 'critical' && (
                              <span className="shrink-0 rounded-full bg-rose-600 px-1.5 py-0.5 text-[9px] font-black uppercase text-white">Kritike</span>
                            )}
                          </span>
                          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              {INBOX_KINDS[item.kind].label}
                            </span>
                            <span className="font-semibold text-slate-700 dark:text-slate-300">{item.reason}</span>
                            {item.subtitle && <span className="truncate">· {item.subtitle}</span>}
                          </span>
                        </span>

                        <span className="hidden shrink-0 text-right text-[11px] sm:block">
                          {late ? (
                            <span className="block font-black text-rose-600 dark:text-rose-400">
                              {dt(`Vonuar`)}{due.state === 'overdue' ? ` ${due.days} ${dt(`ditë`)}` : ''}
                            </span>
                          ) : due.state === 'soon' ? (
                            <span className="block font-black text-amber-600 dark:text-amber-400">{dt(`Afati sot`)}</span>
                          ) : null}
                          <span className="block text-slate-400"><AgeText iso={item.createdAt} now={now} /></span>
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openRecord(item)}
                        title="Hap direkt në departament"
                        className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-slate-200/80 text-slate-500 transition hover:border-blue-400 hover:bg-blue-600 hover:text-white dark:border-white/10 dark:text-slate-400"
                      >
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
              {sorted.length > shown && (
                <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-4 py-3 dark:border-white/10 dark:bg-slate-800/40">
                  <span className="text-xs font-semibold text-slate-500">
                    Mbeten edhe {(sorted.length - shown).toLocaleString()} raste në radhë
                  </span>
                  <button
                    type="button"
                    onClick={() => setShown(count => count + pageSize)}
                    className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-extrabold text-white transition hover:bg-blue-700 dark:bg-white dark:text-slate-950"
                  >
                    {dt(`Shfaq më shumë`)} (+{Math.min(pageSize, sorted.length - shown)})
                  </button>
                </div>
              )}
            </>
          )}
        </section>

        {/* RIGHT (4 cols): Sticky Live Case Inspector */}
        <aside className="xl:col-span-4 xl:sticky xl:top-6">
          <div className="rounded-2xl border border-slate-200/85 bg-white p-5 shadow-xs dark:border-white/10 dark:bg-slate-900">
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3 dark:border-white/10">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                Inspektori i Rastit
              </span>
              {activeItem && (
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  ID: {activeItem.recordId.slice(0, 12)}
                </span>
              )}
            </div>

            {activeItem ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={cn('rounded-full px-2.5 py-0.5 text-[11px] font-black', KIND_ACCENT[activeItem.kind])}>
                    {INBOX_KINDS[activeItem.kind].label}
                  </span>
                  <span className={cn(
                    'rounded-full px-2.5 py-0.5 text-[11px] font-black uppercase',
                    activeItem.urgency === 'critical'
                      ? 'bg-rose-600 text-white'
                      : activeItem.urgency === 'high'
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
                  )}>
                    {activeItem.urgency === 'critical' ? 'Kritike' : activeItem.urgency === 'high' ? 'E Lartë' : 'Normale'}
                  </span>
                  {isOverdueItem(activeItem, now) && (
                    <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-black text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                      SLA i Vonuar
                    </span>
                  )}
                </div>

                <div>
                  <h3 className="text-lg font-black leading-snug text-slate-950 dark:text-white">
                    {activeItem.title}
                  </h3>
                  <p className="mt-1 text-xs font-semibold text-blue-700 dark:text-cyan-400">
                    {activeItem.reason}
                  </p>
                </div>

                <dl className="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-100 bg-slate-50/80 p-3 text-xs dark:border-white/5 dark:bg-slate-800/40">
                  <div>
                    <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Komuna</dt>
                    <dd className="mt-0.5 font-bold text-slate-800 dark:text-slate-100">{activeItem.municipality || 'Gjithë Kosova'}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Koha në pritje</dt>
                    <dd className="mt-0.5 font-bold text-slate-800 dark:text-slate-100"><AgeText iso={activeItem.createdAt} now={now} /></dd>
                  </div>
                  {activeItem.subtitle && (
                    <div className="col-span-2">
                      <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Detaje</dt>
                      <dd className="mt-0.5 font-medium text-slate-700 dark:text-slate-200">{activeItem.subtitle}</dd>
                    </div>
                  )}
                </dl>

                <button
                  type="button"
                  onClick={() => openRecord(activeItem)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-xs font-black uppercase tracking-wide text-white shadow-sm transition hover:bg-blue-700 active:scale-[0.98]"
                >
                  <span>Hap &amp; Vepro në Departament</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <p className="py-10 text-center text-xs font-medium text-slate-400">
                Zgjidhni një rast nga lista majtas për të parë detajet dhe veprimet e shpejta.
              </p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
