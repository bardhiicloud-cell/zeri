import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ChevronLeft, ChevronRight, Download, FilePlus2, Filter, LayoutGrid, List, Rows3, Search, ShieldCheck,
  SlidersHorizontal, WifiOff, X, ArrowRight, FileSearch,
} from 'lucide-react';
import { useStore } from '../lib/store';
import { isSpecificScope, scopeKey } from '../lib/municipalityScope';
import { useLanguage } from '../lib/LanguageContext';
import { cn } from '../lib/utils';
import { getReportTopic, getReportTopicLabel, REPORT_TOPICS } from '../lib/reportTopics';
import { getAccountabilityProfile } from '../lib/accountability';
import { ALL_RESPONSIBLE_OFFICES } from '../lib/sectorCatalog';
import { statusLabel } from '../lib/reportStatus';
import ReportDetailModal from '../components/ReportDetailModal.tsx';
import { StatePanel } from '../components/ui/StatePanel.tsx';
import AdBanner from '../components/AdBanner.tsx';
import { CitizenRightsStrip } from '../components/CitizenRightsStrip';
import { AdvancedFilterDrawer } from '../components/registry/AdvancedFilterDrawer.tsx';
import { FilterChip } from '../components/registry/FilterChip';
import { RegistryRow } from '../components/registry/RegistryRow';
import { RegistryCard, formatReportDate, trackingIdOf } from '../components/registry/RegistryCard';
import { RegistryTable } from '../components/registry/RegistryTable';
import { RegistryInsights } from '../components/registry/RegistryInsights';
import { PageHero, heroPrimaryClass, heroSecondaryClass } from '../components/layout/PageHero';

type View = 'cards' | 'list' | 'table';
type StatusFilter = 'all' | 'open' | 'resolved' | 'critical';
type SortKey = 'recent' | 'oldest' | 'voted';
type DrawerSort = 'dash_all' | 'dash_recent' | 'dash_most_voted' | 'dash_critical' | 'dash_resolved';
type DatePreset = 'all' | 'today' | 'week' | 'month' | 'custom';

const PAGE_SIZES = [12, 24, 48] as const;
const VIEWS: Array<{ id: View; label: string; icon: typeof LayoutGrid }> = [
  { id: 'cards', label: 'Kartela', icon: LayoutGrid },
  { id: 'list', label: 'Listë', icon: List },
  { id: 'table', label: 'Tabelë', icon: Rows3 },
];
const STATUS_FILTERS: Array<{ id: StatusFilter; label: string }> = [
  { id: 'all', label: 'Të gjitha' },
  { id: 'open', label: 'Në proces' },
  { id: 'resolved', label: 'Të zgjidhura' },
  { id: 'critical', label: 'Kritike' },
];
const SORTS: Array<{ id: SortKey; label: string }> = [
  { id: 'recent', label: 'Më të rejat' },
  { id: 'oldest', label: 'Më të vjetrat' },
  { id: 'voted', label: 'Më të mbështetura' },
];

/** Old links used one `status=dash_*` value for both filter and sort; keep them working. */
function legacyTab(value: string | null): { status: StatusFilter; sort: SortKey } | null {
  switch (value) {
    case 'dash_resolved': return { status: 'resolved', sort: 'recent' };
    case 'dash_critical': return { status: 'critical', sort: 'recent' };
    case 'dash_most_voted': return { status: 'all', sort: 'voted' };
    case 'dash_recent': case 'dash_all': return { status: 'all', sort: 'recent' };
    default: return null;
  }
}

const oneOf = <T extends string>(value: string | null, allowed: readonly T[], fallback: T): T =>
  (allowed as readonly string[]).includes(value ?? '') ? (value as T) : fallback;

const isoDay = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const csvCell = (value: unknown) => {
  const raw = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
};

export default function DetailedRegistryPage() {
  const { dt } = useLanguage();
  const reports = useStore(state => state.reports);
  const reportsStatus = useStore(state => state.reportsStatus);
  const reportsError = useStore(state => state.reportsError);
  const userMunicipality = useStore(state => state.userMunicipality);
  const setUserMunicipality = useStore(state => state.setUserMunicipality);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const legacy = legacyTab(searchParams.get('status'));
  const [searchQuery, setSearchQuery] = useState(searchParams.get('q') || '');
  const [selectedTopic, setSelectedTopic] = useState(searchParams.get('topic') || '');
  const [selectedOffice, setSelectedOffice] = useState(searchParams.get('office') || '');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(() => legacy?.status ?? oneOf(searchParams.get('st'), ['all', 'open', 'resolved', 'critical'] as const, 'all'));
  const [sort, setSort] = useState<SortKey>(() => legacy?.sort ?? oneOf(searchParams.get('sort'), ['recent', 'oldest', 'voted'] as const, 'recent'));
  const [view, setView] = useState<View>(() => oneOf(searchParams.get('view'), ['cards', 'list', 'table'] as const, 'cards'));
  const [perPage, setPerPage] = useState<number>(() => {
    const n = Number(searchParams.get('per'));
    return (PAGE_SIZES as readonly number[]).includes(n) ? n : PAGE_SIZES[0];
  });
  const [currentPage, setCurrentPage] = useState(() => Math.max(1, Number(searchParams.get('page')) || 1));
  const [dateFrom, setDateFrom] = useState(searchParams.get('from') || '');
  const [dateTo, setDateTo] = useState(searchParams.get('to') || '');
  const [datePreset, setDatePreset] = useState<DatePreset>(() => (searchParams.get('from') || searchParams.get('to') ? 'custom' : 'all'));
  const [selectedReportId, setSelectedReportId] = useState<string | null>(searchParams.get('report'));
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);
  const [selectedMunicipality, setSelectedMunicipality] = useState(() => {
    const named = searchParams.get('municipality') || searchParams.get('komuna');
    if (named) return scopeKey(named);
    return isSpecificScope(userMunicipality) ? scopeKey(userMunicipality) : '';
  });
  const didInitScopeRef = useRef(false);

  // A link that names a municipality wins on first mount and sets the platform-wide scope
  // so the sidebar and the map agree with it. Subsequent sidebar changes always update this page.
  useEffect(() => {
    if (!didInitScopeRef.current) {
      didInitScopeRef.current = true;
      const named = searchParams.get('municipality') || searchParams.get('komuna');
      if (named) {
        setUserMunicipality(named);
        setSelectedMunicipality(scopeKey(named));
        return;
      }
    }
    setSelectedMunicipality(isSpecificScope(userMunicipality) ? scopeKey(userMunicipality) : '');
    setCurrentPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userMunicipality]);

  // Keep the address bar in step with the filters, so a filtered view can be
  // bookmarked, shared and survives a reload. `replace` keeps Back usable.
  useEffect(() => {
    const next = new URLSearchParams();
    if (searchQuery.trim()) next.set('q', searchQuery.trim());
    if (selectedMunicipality) next.set('municipality', selectedMunicipality);
    if (selectedTopic) next.set('topic', selectedTopic);
    if (selectedOffice) next.set('office', selectedOffice);
    if (statusFilter !== 'all') next.set('st', statusFilter);
    if (sort !== 'recent') next.set('sort', sort);
    if (view !== 'cards') next.set('view', view);
    if (perPage !== PAGE_SIZES[0]) next.set('per', String(perPage));
    if (currentPage > 1) next.set('page', String(currentPage));
    if (dateFrom) next.set('from', dateFrom);
    if (dateTo) next.set('to', dateTo);
    if (selectedReportId) next.set('report', selectedReportId);
    if (next.toString() !== searchParams.toString()) setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery, selectedMunicipality, selectedTopic, selectedOffice, statusFilter, sort, view, perPage, currentPage, dateFrom, dateTo, selectedReportId]);

  // Reports in review or rejected are not public record.
  const visibleReports = useMemo(() => reports.filter(report => report.status !== 'Pending Review' && report.status !== 'Rejected' && report.status !== 'Draft'), [reports]);

  /** Everything except the status filter, so the tab counts describe what each tab would show. */
  const baseFiltered = useMemo(() => {
    let result = visibleReports;
    const q = searchQuery.trim().toLocaleLowerCase('sq-AL');
    if (q) {
      result = result.filter(report => {
        const topic = getReportTopic(report);
        return (
          report.title?.toLocaleLowerCase('sq-AL').includes(q) ||
          report.description?.toLocaleLowerCase('sq-AL').includes(q) ||
          report.trackingId?.toLocaleLowerCase('sq-AL').includes(q) ||
          report.location?.address?.toLocaleLowerCase('sq-AL').includes(q) ||
          report.location?.municipality?.toLocaleLowerCase('sq-AL').includes(q) ||
          report.category?.toLocaleLowerCase('sq-AL').includes(q) ||
          Boolean(topic && (topic.label.toLocaleLowerCase('sq-AL').includes(q) || topic.keywords.some(keyword => keyword.includes(q) || q.includes(keyword))))
        );
      });
    }
    if (selectedTopic) result = result.filter(report => getReportTopic(report)?.id === selectedTopic);
    if (selectedOffice) {
      result = result.filter(report => {
        const office = report.responsibleOffice || getAccountabilityProfile(report.category).office;
        return office === selectedOffice;
      });
    }
    if (selectedMunicipality) result = result.filter(report => report.location?.municipality && scopeKey(report.location.municipality) === scopeKey(selectedMunicipality));
    if (dateFrom) {
      const [y, m, d] = dateFrom.split('-').map(Number);
      const from = y && m && d ? new Date(y, m - 1, d, 0, 0, 0, 0) : new Date(dateFrom);
      result = result.filter(report => new Date(report.createdAt) >= from);
    }
    if (dateTo) {
      const [y, m, d] = dateTo.split('-').map(Number);
      const to = y && m && d ? new Date(y, m - 1, d, 23, 59, 59, 999) : new Date(dateTo);
      result = result.filter(report => new Date(report.createdAt) <= to);
    }
    return result;
  }, [visibleReports, searchQuery, selectedTopic, selectedOffice, selectedMunicipality, dateFrom, dateTo]);

  const counts = useMemo(() => ({
    all: baseFiltered.length,
    open: baseFiltered.filter(report => report.status !== 'Resolved' && report.status !== 'Closed').length,
    resolved: baseFiltered.filter(report => report.status === 'Resolved' || report.status === 'Closed').length,
    critical: baseFiltered.filter(report => report.urgency === 'Kritike' || report.urgency === 'E lartë').length,
  }), [baseFiltered]);

  const filteredReports = useMemo(() => {
    let result = [...baseFiltered];
    if (statusFilter === 'open') result = result.filter(report => report.status !== 'Resolved' && report.status !== 'Closed');
    if (statusFilter === 'resolved') result = result.filter(report => report.status === 'Resolved' || report.status === 'Closed');
    if (statusFilter === 'critical') result = result.filter(report => report.urgency === 'Kritike' || report.urgency === 'E lartë');
    const time = (report: { createdAt: string }) => new Date(report.createdAt).getTime() || 0;
    if (sort === 'voted') result.sort((a, b) => (b.upvotes || 0) - (a.upvotes || 0) || time(b) - time(a));
    else if (sort === 'oldest') result.sort((a, b) => time(a) - time(b));
    else result.sort((a, b) => time(b) - time(a));
    return result;
  }, [baseFiltered, statusFilter, sort]);

  const totalPages = Math.max(1, Math.ceil(filteredReports.length / perPage));
  useEffect(() => { if (currentPage > totalPages) setCurrentPage(totalPages); }, [currentPage, totalPages]);
  const pageReports = useMemo(() => filteredReports.slice((currentPage - 1) * perPage, currentPage * perPage), [filteredReports, currentPage, perPage]);

  const resolvedShare = visibleReports.length
    ? Math.round((visibleReports.filter(report => report.status === 'Resolved' || report.status === 'Closed').length / visibleReports.length) * 100)
    : 0;
  const municipalitiesCovered = useMemo(() => new Set(visibleReports.map(report => report.location?.municipality).filter(Boolean)).size, [visibleReports]);

  const applyDatePreset = useCallback((preset: DatePreset) => {
    setDatePreset(preset);
    const today = new Date();
    if (preset === 'today') { setDateFrom(isoDay(today)); setDateTo(isoDay(today)); }
    else if (preset === 'week' || preset === 'month') {
      const from = new Date(); from.setDate(today.getDate() - (preset === 'week' ? 7 : 30));
      setDateFrom(isoDay(from)); setDateTo(isoDay(today));
    } else if (preset === 'all') { setDateFrom(''); setDateTo(''); }
    setCurrentPage(1);
  }, []);

  const resetFilters = () => {
    setSearchQuery(''); setSelectedTopic(''); setSelectedOffice(''); setSelectedMunicipality(''); setDateFrom(''); setDateTo('');
    setDatePreset('all'); setStatusFilter('all'); setSort('recent'); setCurrentPage(1); setIsFilterDrawerOpen(false);
  };

  const chips = useMemo(() => {
    const list: Array<{ id: string; label: string; onRemove: () => void }> = [];
    if (searchQuery.trim()) list.push({ id: 'search', label: `${dt('Kërko')}: ${searchQuery.trim()}`, onRemove: () => { setSearchQuery(''); setCurrentPage(1); } });
    if (selectedMunicipality) list.push({ id: 'municipality', label: selectedMunicipality, onRemove: () => { setSelectedMunicipality(''); setCurrentPage(1); } });
    if (selectedOffice) list.push({ id: 'office', label: `${dt('Drejtoria')}: ${dt(selectedOffice)}`, onRemove: () => { setSelectedOffice(''); setCurrentPage(1); } });
    if (selectedTopic) {
      const topic = REPORT_TOPICS.find(item => item.id === selectedTopic);
      if (topic) list.push({ id: 'topic', label: `${topic.icon} ${topic.label}`, onRemove: () => { setSelectedTopic(''); setCurrentPage(1); } });
    }
    if (datePreset !== 'all' || dateFrom || dateTo) {
      const label = datePreset === 'today' ? dt('Sot') : datePreset === 'week' ? dt('7 ditët e fundit') : datePreset === 'month' ? dt('30 ditët e fundit') : `${dateFrom || '—'} → ${dateTo || '—'}`;
      list.push({ id: 'date', label, onRemove: () => applyDatePreset('all') });
    }
    if (statusFilter !== 'all') list.push({ id: 'status', label: dt(STATUS_FILTERS.find(item => item.id === statusFilter)!.label), onRemove: () => { setStatusFilter('all'); setCurrentPage(1); } });
    return list;
  }, [applyDatePreset, datePreset, dateFrom, dateTo, dt, searchQuery, selectedMunicipality, selectedOffice, selectedTopic, statusFilter]);

  const drawerSort: DrawerSort = statusFilter === 'resolved' ? 'dash_resolved' : statusFilter === 'critical' ? 'dash_critical' : sort === 'voted' ? 'dash_most_voted' : 'dash_all';
  const onDrawerSort = (value: DrawerSort) => {
    setStatusFilter(value === 'dash_resolved' ? 'resolved' : value === 'dash_critical' ? 'critical' : 'all');
    setSort(value === 'dash_most_voted' ? 'voted' : 'recent');
    setCurrentPage(1);
  };

  const downloadCSV = () => {
    const headers = ['Track ID', 'Titulli', 'Tema', 'Kategoria', 'Komuna', 'Adresa', 'Statusi', 'Urgjenca', 'Institucioni', 'Data', 'Pëlqime', 'Lidhja'];
    const rows = filteredReports.map(report => [
      trackingIdOf(report), report.title, getReportTopicLabel(report), report.category, report.location?.municipality, report.location?.address,
      statusLabel(report.status), report.urgency, report.responsibleInstitution, formatReportDate(report.createdAt), report.upvotes || 0,
      `${window.location.origin}/detailed-registry?report=${encodeURIComponent(report.id)}`,
    ].map(csvCell).join(','));
    // BOM so Excel reads the Albanian letters (ë, ç) correctly.
    const blob = new Blob(['﻿' + [headers.map(csvCell).join(','), ...rows].join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Regjistri_Raportimeve_${isoDay(new Date())}.csv`;
    document.body.appendChild(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success(`${filteredReports.length} ${dt('raportime u eksportuan')}`);
  };

  const share = (event: React.MouseEvent, title: string, id: string) => {
    event.stopPropagation();
    const url = `${window.location.origin}/detailed-registry?report=${encodeURIComponent(id)}`;
    if (navigator.share) {
      navigator.share({ title: `Raportim: ${title}`, text: `Shikoni këtë raportim qytetar: "${title}"`, url }).catch(() => undefined);
    } else {
      navigator.clipboard.writeText(url).then(() => toast.success(dt('Linku u kopjua.')), () => toast.error(dt('Linku nuk u kopjua.')));
    }
  };

  const goToPage = (page: number) => {
    if (page < 1 || page > totalPages) return;
    setCurrentPage(page);
    document.getElementById('registry-results')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const selectedReport = selectedReportId ? reports.find(report => report.id === selectedReportId) : undefined;
  const loading = reportsStatus === 'loading';
  const first = filteredReports.length ? (currentPage - 1) * perPage + 1 : 0;
  const last = Math.min(currentPage * perPage, filteredReports.length);

  return (
    <div className="page-shell relative mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <PageHero
        eyebrow={dt('Regjistri publik · Të dhëna të moderuara')}
        icon={ShieldCheck}
        title={dt('Regjistri i Zgjeruar')}
        subtitle={dt('Eksploro raportimet publike dhe ndiq statusin e çështjeve. Të dhënat personale dhe raportimet në pritje nuk shfaqen në regjistrin publik.')}
        actions={
          <>
            <Link to="/raporto" className={heroPrimaryClass}>{dt('Raporto një problem')} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /></Link>
            <Link to="/trackid" className={heroSecondaryClass}><FileSearch className="h-4 w-4" aria-hidden="true" /> {dt('Gjej me Track ID')}</Link>
          </>
        }
        stats={visibleReports.length === 0 ? undefined : [
          { value: visibleReports.length.toLocaleString('sq-AL'), label: dt('Raportime publike') },
          { value: `${resolvedShare}%`, label: dt('Të zgjidhura') },
          { value: visibleReports.filter(report => report.status !== 'Resolved' && report.status !== 'Closed').length.toLocaleString('sq-AL'), label: dt('Në proces') },
          { value: String(municipalitiesCovered), label: dt('Komuna me raportime') },
        ]}
      />

      {/* Toolbar */}
      <section aria-label={dt('Kërkimi dhe filtrat')} className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-white/10 dark:bg-slate-900 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600 dark:text-slate-400" aria-hidden="true" />
            <input
              type="search"
              value={searchQuery}
              onChange={event => { setSearchQuery(event.target.value); setCurrentPage(1); }}
              placeholder={dt('Kërko raporte, adresa, komuna ose ID...')}
              aria-label={dt('Kërko raporte, adresa ose ID...')}
              className="min-h-12 w-full rounded-2xl border border-slate-200 bg-slate-50 pl-11 pr-4 text-sm font-semibold text-slate-900 outline-none transition focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-500/10 dark:border-white/10 dark:bg-slate-950 dark:text-white dark:focus:bg-slate-900"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIsFilterDrawerOpen(open => !open)}
              aria-expanded={isFilterDrawerOpen}
              className={cn('inline-flex min-h-12 items-center gap-2 rounded-2xl border px-4 text-sm font-black transition-colors', isFilterDrawerOpen || chips.length > 0 ? 'border-blue-500 bg-blue-50 text-blue-800 dark:bg-blue-400/10 dark:text-blue-200' : 'border-slate-200 bg-white text-slate-700 hover:border-blue-400 dark:border-white/10 dark:bg-slate-950 dark:text-slate-200')}
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              {dt('Filtra')}
              {chips.length > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-blue-700 px-1 text-xs text-white">{chips.length}</span>}
            </button>
            <button type="button" onClick={downloadCSV} disabled={filteredReports.length === 0} className="inline-flex min-h-12 items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 text-sm font-black text-slate-700 transition hover:border-blue-400 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-slate-950 dark:text-slate-200">
              <Download className="h-4 w-4" aria-hidden="true" /> <span className="hidden sm:inline">{dt('Eksporto CSV')}</span><span className="sm:hidden">CSV</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-slate-100 pt-3 dark:border-white/10 lg:flex-row lg:items-center lg:justify-between">
          <div role="tablist" aria-label={dt('Statusi')} className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {STATUS_FILTERS.map(item => {
              const active = statusFilter === item.id;
              return (
                <button key={item.id} type="button" role="tab" aria-selected={active} onClick={() => { setStatusFilter(item.id); setCurrentPage(1); }}
                  className={cn('inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-xs font-black transition', active ? 'bg-slate-900 text-white shadow dark:bg-white dark:text-slate-900' : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700')}>
                  {dt(item.label)}
                  <span className={cn('rounded-full px-1.5 py-0.5 text-xs tabular-nums', active ? 'bg-white/20' : 'bg-white text-slate-500 dark:bg-slate-900')}>{counts[item.id]}</span>
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="registry-office">{dt('Drejtoria Komunale')}</label>
            <select
              id="registry-office"
              value={selectedOffice}
              onChange={event => { setSelectedOffice(event.target.value); setCurrentPage(1); }}
              className="min-h-10 max-w-[220px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 outline-none focus:border-blue-500 dark:border-white/10 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="">{dt('Të gjitha drejtoritë')}</option>
              {ALL_RESPONSIBLE_OFFICES.map(office => (
                <option key={office} value={office}>{dt(office)}</option>
              ))}
            </select>
            <label className="sr-only" htmlFor="registry-sort">{dt('Rendit sipas')}</label>
            <select id="registry-sort" value={sort} onChange={event => { setSort(event.target.value as SortKey); setCurrentPage(1); }} className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 outline-none focus:border-blue-500 dark:border-white/10 dark:bg-slate-950 dark:text-slate-200">
              {SORTS.map(item => <option key={item.id} value={item.id}>{dt(item.label)}</option>)}
            </select>
            <div role="group" aria-label={dt('Pamja')} className="flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              {VIEWS.map(item => (
                <button key={item.id} type="button" onClick={() => setView(item.id)} aria-pressed={view === item.id} title={dt(item.label)}
                  className={cn('inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-black transition', item.id === 'table' && 'max-lg:hidden', view === item.id ? 'bg-white text-blue-700 shadow-sm dark:bg-slate-950 dark:text-blue-300' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400')}>
                  <item.icon className="h-3.5 w-3.5" aria-hidden="true" /> <span className="hidden sm:inline">{dt(item.label)}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <AdvancedFilterDrawer
        isOpen={isFilterDrawerOpen}
        selectedMunicipality={selectedMunicipality}
        selectedTopic={selectedTopic}
        dateFrom={dateFrom}
        dateTo={dateTo}
        datePreset={datePreset}
        activeTab={drawerSort}
        onMunicipalityChange={value => { setSelectedMunicipality(value); setCurrentPage(1); }}
        onTopicChange={value => { setSelectedTopic(value); setCurrentPage(1); }}
        onDatePresetChange={value => { if (value === 'custom') { setDatePreset('custom'); setCurrentPage(1); } else applyDatePreset(value); }}
        onDateFromChange={value => { setDateFrom(value); setDatePreset('custom'); setCurrentPage(1); }}
        onDateToChange={value => { setDateTo(value); setDatePreset('custom'); setCurrentPage(1); }}
        onSortChange={onDrawerSort}
        onReset={resetFilters}
        onClose={() => setIsFilterDrawerOpen(false)}
      />

      {chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" aria-label={dt('Filtra aktivë')}>
          <span className="mr-1 text-xs font-black uppercase tracking-[0.14em] text-slate-600 dark:text-slate-400">{dt('Filtra aktivë')}</span>
          {chips.map(chip => <FilterChip key={chip.id} label={chip.label} onRemove={chip.onRemove} />)}
          <button type="button" onClick={resetFilters} className="ml-auto inline-flex min-h-8 items-center gap-1 text-xs font-black text-blue-700 hover:underline dark:text-blue-300"><X className="h-3.5 w-3.5" aria-hidden="true" />{dt('Pastro filtrat')}</button>
        </div>
      )}

      {!loading && reportsStatus !== 'error' && (
        <RegistryInsights
          reports={filteredReports}
          dt={dt}
          activeMunicipality={selectedMunicipality}
          activeTopic={selectedTopic}
          onMunicipality={value => { setSelectedMunicipality(value); if (value) setUserMunicipality(value); setCurrentPage(1); }}
          onTopic={value => { setSelectedTopic(value); setCurrentPage(1); }}
        />
      )}

      <CitizenRightsStrip context="registry" />

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
      <section id="registry-results" aria-labelledby="registry-results-title" className="min-w-0 scroll-mt-24 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="registry-results-title" className="font-serif text-2xl font-black text-slate-950 dark:text-white">{dt('Raportimet')}</h2>
            {!loading && filteredReports.length > 0 && (
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400" aria-live="polite">
                <span className="font-black text-slate-900 dark:text-white">{first}–{last}</span> {dt('nga')} <span className="font-black text-slate-900 dark:text-white">{filteredReports.length}</span> {dt('raportime')}
                {filteredReports.length !== visibleReports.length && <> ({visibleReports.length} {dt('publike gjithsej')})</>}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-400">
            <label htmlFor="registry-per">{dt('Për faqe')}</label>
            <select id="registry-per" value={perPage} onChange={event => { setPerPage(Number(event.target.value)); setCurrentPage(1); }} className="min-h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs font-black text-slate-700 outline-none dark:border-white/10 dark:bg-slate-950 dark:text-slate-200">
              {PAGE_SIZES.map(size => <option key={size} value={size}>{size}</option>)}
            </select>
          </div>
        </div>

        {loading ? (
          <div role="status" aria-label={dt('Po ngarkohen raportimet')} className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="animate-pulse overflow-hidden rounded-3xl border border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900">
                <div className="aspect-[16/10] bg-slate-200 dark:bg-slate-800" />
                <div className="space-y-3 p-5"><div className="h-3 w-1/3 rounded bg-slate-200 dark:bg-slate-800" /><div className="h-5 w-4/5 rounded bg-slate-200 dark:bg-slate-800" /><div className="h-3 w-full rounded bg-slate-200 dark:bg-slate-800" /><div className="h-3 w-2/3 rounded bg-slate-200 dark:bg-slate-800" /></div>
              </div>
            ))}
          </div>
        ) : reportsStatus === 'error' ? (
          <StatePanel icon={<WifiOff className="h-7 w-7" aria-hidden="true" />} title={dt('Raportimet nuk mund të ngarkohen')} description={reportsError || dt('Kontrolloni lidhjen ose lejet e qasjes dhe provoni përsëri.')} actionLabel={dt('Provo përsëri')} onAction={() => window.location.reload()} tone="error"
            secondaryAction={<Link to="/" className="inline-flex min-h-11 items-center rounded-lg px-3 py-2 text-sm font-bold text-blue-700 hover:underline">{dt('Kthehu në ballinë')}</Link>} />
        ) : visibleReports.length === 0 ? (
          <div className="space-y-5 rounded-[28px] border border-slate-200/85 bg-white p-6 shadow-xs dark:border-white/10 dark:bg-slate-900 sm:p-8">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-5 dark:border-white/10">
              <div className="flex items-start gap-3.5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300">
                  <FilePlus2 className="h-6 w-6" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-lg font-black text-slate-900 dark:text-white">
                    {selectedMunicipality
                      ? `Nis raportimin e parë publik në Komunën e ${selectedMunicipality}`
                      : dt('Nuk ka ende raportime publike')}
                  </h3>
                  <p className="mt-1 max-w-2xl text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                    Zgjidh një nga temat kryesore më poshtë për të hapur formularin 15-sekondësh me lokacion GPS, foto/video dhe fshirje automatike të EXIF metadata-ve.
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Link
                  to="/raportet-e-mia"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-extrabold text-slate-800 hover:bg-slate-100 dark:border-white/15 dark:bg-slate-800 dark:text-slate-100"
                >
                  Raportet e Mia
                </Link>
                <Link
                  to={selectedMunicipality ? `/raporto?komuna=${encodeURIComponent(selectedMunicipality)}` : '/raporto'}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-black text-white shadow-xs hover:bg-blue-700"
                >
                  <span>{dt('Raporto një problem')}</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>

            {/* Clear 4-Step Civic Registry Process */}
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
              {[
                { step: '01', title: 'Dërgohet në 15s', desc: 'Me foto, video ose zë dhe lokacion të saktë.' },
                { step: '02', title: 'Verifikohet', desc: 'Hiqen metadata private (EXIF) dhe verifikohet rasti.' },
                { step: '03', title: 'Publikohet Live', desc: 'Shfaqet në Regjistër, Hartë dhe Pulsin Qytetar.' },
                { step: '04', title: 'Ndiqet deri në Zgjidhje', desc: 'Komuna njoftohet dhe qytetari konfirmon zgjidhjen.' },
              ].map((s) => (
                <div
                  key={s.step}
                  className="rounded-2xl border border-slate-200/75 bg-slate-50/70 p-3.5 dark:border-white/10 dark:bg-slate-800/40"
                >
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-blue-600/10 font-mono text-[11px] font-black text-blue-700 dark:bg-blue-500/20 dark:text-cyan-300">
                    {s.step}
                  </span>
                  <h4 className="mt-2 text-xs font-black text-slate-900 dark:text-white">{s.title}</h4>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-600 dark:text-slate-400">{s.desc}</p>
                </div>
              ))}
            </div>

            <div>
              <p className="mb-3 text-[11px] font-black uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
                Zgjidh kategorinë dhe hap formularin menjëherë
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {REPORT_TOPICS.slice(0, 8).map((topic, idx) => (
                  <button
                    key={topic.id}
                    type="button"
                    onClick={() =>
                      navigate(
                        `/raporto?topic=${encodeURIComponent(topic.id)}${
                          selectedMunicipality ? `&komuna=${encodeURIComponent(selectedMunicipality)}` : ''
                        }`,
                      )
                    }
                    className="group flex min-h-14 items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 text-left shadow-2xs transition hover:-translate-y-0.5 hover:border-blue-400 hover:bg-blue-50/40 dark:border-white/10 dark:bg-slate-800/60 dark:hover:border-blue-500/40 dark:hover:bg-slate-800"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-100 font-mono text-[11px] font-black text-slate-700 transition group-hover:bg-blue-600 group-hover:text-white dark:bg-slate-900 dark:text-slate-300">
                        0{idx + 1}
                      </span>
                      <span className="truncate text-xs font-extrabold text-slate-900 dark:text-slate-100">
                        {topic.label}
                      </span>
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-blue-400" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : filteredReports.length === 0 ? (
          <StatePanel icon={<Filter className="h-7 w-7" aria-hidden="true" />} title={dt('Nuk u gjetën raportime për filtrat e zgjedhur')} description={dt('Ndryshoni kërkimin ose pastroni komunën, datën dhe statusin për të parë më shumë rezultate.')} actionLabel={dt('Pastro të gjithë filtrat')} onAction={resetFilters} />
        ) : view === 'list' ? (
          <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white dark:border-white/10 dark:bg-slate-900">
            {pageReports.map(report => <RegistryRow key={report.id} report={report} dt={dt} onOpen={() => setSelectedReportId(report.id)} onShare={share} />)}
          </div>
        ) : view === 'table' ? (
          <>
            <div className="hidden lg:block"><RegistryTable reports={pageReports} dt={dt} onOpen={setSelectedReportId} onShare={share} /></div>
            {/* Tables do not fit a phone: below lg the same data is shown as cards. */}
            <div className="grid gap-5 sm:grid-cols-2 lg:hidden">{pageReports.map(report => <RegistryCard key={report.id} report={report} dt={dt} onOpen={() => setSelectedReportId(report.id)} onShare={share} />)}</div>
          </>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2">
            {pageReports.map((report, idx) => (
              <React.Fragment key={report.id}>
                <RegistryCard report={report} dt={dt} onOpen={() => setSelectedReportId(report.id)} onShare={share} />
                {idx === 1 && (
                  <AdBanner
                    position="native-card"
                    slotIndex={0}
                    slotLabel="Kartë Native · Regjistri"
                    municipality={selectedMunicipality || undefined}
                  />
                )}
              </React.Fragment>
            ))}
          </div>
        )}

        {totalPages > 1 && !loading && (
          <nav aria-label={dt('Faqet e regjistrit')} className="flex flex-wrap items-center justify-center gap-2 pt-2">
            <button type="button" onClick={() => goToPage(currentPage - 1)} disabled={currentPage === 1} aria-label={dt('Faqja e mëparshme')} className="grid h-11 w-11 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-blue-400 disabled:opacity-40 dark:border-white/10 dark:bg-slate-900 dark:text-slate-300"><ChevronLeft className="h-5 w-5" /></button>
            {Array.from({ length: totalPages }, (_, index) => index + 1)
              .filter(page => page === 1 || page === totalPages || Math.abs(page - currentPage) <= 1)
              .map((page, index, pages) => (
                <React.Fragment key={page}>
                  {index > 0 && page - pages[index - 1] > 1 && <span className="px-1 text-slate-600 dark:text-slate-400" aria-hidden="true">…</span>}
                  <button type="button" onClick={() => goToPage(page)} aria-current={currentPage === page ? 'page' : undefined} aria-label={`${dt('Faqja')} ${page}`}
                    className={cn('h-11 min-w-11 rounded-xl border px-3 text-sm font-black transition', currentPage === page ? 'border-blue-700 bg-blue-700 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-blue-400 dark:border-white/10 dark:bg-slate-900 dark:text-slate-300')}>{page}</button>
                </React.Fragment>
              ))}
            <button type="button" onClick={() => goToPage(currentPage + 1)} disabled={currentPage === totalPages} aria-label={dt('Faqja tjetër')} className="grid h-11 w-11 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-blue-400 disabled:opacity-40 dark:border-white/10 dark:bg-slate-900 dark:text-slate-300"><ChevronRight className="h-5 w-5" /></button>
          </nav>
        )}
      </section>

      {/* Desktop Sticky Right Side-Rail: Non-Intrusive Partner Card + Quick Civic Actions */}
      <aside aria-label="Shtylla anësore e regjistrit" className="hidden space-y-4 xl:sticky xl:top-24 xl:block">
        <AdBanner
          position="sidebar"
          slotIndex={1}
          slotLabel="Shtylla Anësore · Regjistri"
          municipality={selectedMunicipality || undefined}
        />

        <div className="rounded-[22px] border border-slate-200/85 bg-white p-4 shadow-2xs dark:border-white/10 dark:bg-slate-900">
          <p className="text-[10.5px] font-black uppercase tracking-[0.14em] text-blue-700 dark:text-cyan-400">
            Veprim i Shpejtë · 38 Komunat
          </p>
          <h3 className="mt-1 text-sm font-black text-slate-950 dark:text-white">
            Ke parë një problem në lagjen tënde?
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Raportoje në 15 sekonda me foto, GPS dhe mbrojtje automatike të privatësisë.
          </p>
          <div className="mt-3 flex flex-col gap-2">
            <Link
              to={selectedMunicipality ? `/raporto?komuna=${encodeURIComponent(selectedMunicipality)}` : '/raporto'}
              className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl bg-slate-950 px-3 text-xs font-extrabold text-white transition hover:bg-blue-700 dark:bg-white dark:text-slate-950"
            >
              <span>Raporto Tani</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <Link
              to="/harta"
              className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-700 transition hover:border-blue-300 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200"
            >
              <span>Hap Hartën Interaktive</span>
            </Link>
          </div>
        </div>
      </aside>
      </div>

      {visibleReports.length > 0 && (
        <div className="pt-2"><AdBanner position="banner" slotIndex={2} slotLabel="Pozicioni 3 · Fund Regjistri" className="max-w-none" municipality={selectedMunicipality || undefined} /></div>
      )}

      {selectedReportId && selectedReport && <ReportDetailModal report={selectedReport} onClose={() => setSelectedReportId(null)} />}
      {selectedReportId && !selectedReport && !loading && (
        <div role="alert" className="fixed inset-x-4 bottom-6 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 shadow-xl">
          <span>{dt('Ky raportim nuk është publik ose nuk ekziston më.')}</span>
          <button type="button" onClick={() => setSelectedReportId(null)} className="font-black underline">{dt('Mbyll')}</button>
        </div>
      )}
    </div>
  );
}
