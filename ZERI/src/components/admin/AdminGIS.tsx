import React, { useMemo, useState, useEffect } from 'react';
import { deleteDoc, doc } from 'firebase/firestore';
import { MapContainer, TileLayer, Marker, Popup, useMap, useMapEvents, ZoomControl, Circle } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { formatDistanceToNow } from 'date-fns';
import { sq } from 'date-fns/locale';
import {
  Building2,
  Calendar,
  Camera,
  CheckSquare,
  Download,
  ExternalLink,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Filter,
  MapPin,
  Maximize2,
  Minimize2,
  Moon,
  Navigation,
  Search,
  ShieldAlert,
  Square,
  Sun,
  Crosshair,
  CheckCircle2,
  Trash2,
} from 'lucide-react';
import { db } from '../../lib/firebase';
import { useStore } from '../../lib/store';
import { cn } from '../../lib/utils';
import { KOSOVO_MUNICIPALITIES, KOSOVO_BOUNDS, MUNICIPALITY_COORDINATES } from '../../lib/constants';
import { useLanguage } from '../../lib/LanguageContext';
import { isSpecificScope, normalizeScope } from '../../lib/municipalityScope';
import {
  DEPARTMENT_PROFILES,
  buildMonthlyCsv,
  buildMonthlyDossierHtml,
  buildRecentMonthOptions,
  classifyReportDepartment,
  downloadBlobFile,
  formatDateTimeSq,
  formatMonthKeyLabel,
  getDepartmentProfile,
  getReportMonthKey,
  getReportPhotoUrls,
  openMonthlyPdfPrintWindow,
  type DepartmentId,
} from '../../lib/adminDepartmentReports';
import type { Report } from '../../types';

// Fix default Leaflet marker assets in Vite builds
delete (L.Icon.Default.prototype as unknown as Record<string, unknown>)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

const URGENCY_COLORS: Record<string, string> = {
  Kritike: 'bg-red-600 shadow-red-600/40',
  'E lartë': 'bg-orange-500 shadow-orange-500/40',
  Mesatare: 'bg-amber-500 shadow-amber-500/40',
  'E ulët': 'bg-emerald-500 shadow-emerald-500/40',
};

const URGENCY_STROKES: Record<string, string> = {
  Kritike: '#dc2626',
  'E lartë': '#f97316',
  Mesatare: '#f59e0b',
  'E ulët': '#10b981',
};

const createCustomIcon = (urgency: string, isFocused: boolean) => {
  const colorClass = URGENCY_COLORS[urgency] || 'bg-blue-600 shadow-blue-600/40';
  const ring = isFocused ? 'ring-4 ring-indigo-400 scale-110' : 'ring-2 ring-white dark:ring-slate-900';
  return L.divIcon({
    className: 'admin-gis-marker',
    html: `<div class="relative w-9 h-9 flex items-center justify-center">
             ${urgency === 'Kritike' || isFocused ? `<div class="absolute inset-0 rounded-full animate-ping opacity-30 ${colorClass}"></div>` : ''}
             <div class="w-5 h-5 rounded-full shadow-lg z-10 transition-transform ${ring} ${colorClass}"></div>
           </div>`,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
  });
};

const createClusterIcon = (count: number, hasCritical: boolean, hasHigh: boolean) => {
  const bg = hasCritical ? 'bg-red-600 ring-red-200' : hasHigh ? 'bg-orange-500 ring-orange-200' : 'bg-blue-600 ring-blue-200';
  const label = count >= 1000 ? `${(count / 1000).toFixed(1)}K` : String(count);
  const size = count >= 100 ? 52 : count >= 10 ? 44 : 38;
  return L.divIcon({
    className: 'admin-gis-cluster',
    html: `<div style="width:${size}px;height:${size}px" class="flex items-center justify-center rounded-full text-white font-black text-xs shadow-lg ring-4 transition-transform hover:scale-110 ${bg}">${label}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
};

function MapZoomTracker({ onZoom }: { onZoom: (z: number) => void }) {
  useMapEvents({
    zoomend(e) {
      onZoom(e.target.getZoom());
    },
  });
  return null;
}

function MapController({ center, zoom }: { center: [number, number]; zoom: number }) {
  const map = useMap();
  useEffect(() => {
    map.flyTo(center, zoom, { duration: 1.1 });
  }, [center, zoom, map]);
  return null;
}

const DEFAULT_CENTER: [number, number] = [42.6629, 21.1655];

export default function AdminGIS() {
  const { dt } = useLanguage();
  const reports = useStore((s) => s.reports);
  const currentUser = useStore((s) => s.currentUser);
  const globalScope = useStore((s) => s.userMunicipality);

  const monthOptions = useMemo(() => buildRecentMonthOptions(reports), [reports]);

  const [selectedMunicipality, setSelectedMunicipality] = useState<string>(() =>
    isSpecificScope(globalScope) ? normalizeScope(globalScope) : ''
  );
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [selectedDepartment, setSelectedDepartment] = useState<DepartmentId>('all');
  const [selectedZone, setSelectedZone] = useState<'all' | 'urban' | 'rural'>('all');
  const [statusFilter, setStatusFilter] = useState<string>('Të gjitha');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [mapTheme, setMapTheme] = useState<'light' | 'dark'>('light');
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [focusedReportId, setFocusedReportId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);

  // Sync with Admin header municipality scope changes
  useEffect(() => {
    setSelectedMunicipality(isSpecificScope(globalScope) ? normalizeScope(globalScope) : '');
  }, [globalScope]);

  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return reports
      .filter((r) => {
        if (selectedMunicipality && r.location?.municipality !== selectedMunicipality) return false;
        if (selectedMonth !== 'all' && getReportMonthKey(r.createdAt) !== selectedMonth) return false;
        if (selectedDepartment !== 'all' && classifyReportDepartment(r).id !== selectedDepartment) return false;
        if (selectedZone !== 'all' && r.zone !== selectedZone) return false;

        if (statusFilter === 'Kritike' && r.urgency !== 'Kritike') return false;
        if (statusFilter === 'Urgjente' && r.urgency !== 'Kritike' && r.urgency !== 'E lartë') return false;
        if (statusFilter === 'Në Proces' && r.status !== 'Assigned' && r.status !== 'In Progress') return false;
        if (statusFilter === 'Zgjidhur' && r.status !== 'Resolved' && r.status !== 'Closed') return false;

        if (q) {
          const hay = `${r.title} ${r.description} ${r.trackingId ?? ''} ${r.location?.municipality ?? ''} ${r.location?.address ?? ''} ${r.location?.neighborhood ?? ''} ${r.category}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
  }, [reports, selectedMunicipality, selectedMonth, selectedDepartment, selectedZone, statusFilter, searchQuery]);

  const geoReports = useMemo(
    () => filteredReports.filter((r) => Boolean(r.location?.lat && r.location?.lng)),
    [filteredReports]
  );

  // Reports that will be included in the monthly export (selected subset if any, otherwise all filtered)
  const exportTargets = useMemo(() => {
    if (selectedIds.size === 0) return filteredReports;
    const subset = filteredReports.filter((r) => selectedIds.has(r.id));
    return subset.length > 0 ? subset : filteredReports;
  }, [filteredReports, selectedIds]);

  const stats = useMemo(() => {
    const total = filteredReports.length;
    const critical = filteredReports.filter((r) => r.urgency === 'Kritike' || r.urgency === 'E lartë').length;
    const resolved = filteredReports.filter((r) => r.status === 'Resolved' || r.status === 'Closed').length;
    let withPhotos = 0;
    let totalPhotos = 0;
    filteredReports.forEach((r) => {
      const count = getReportPhotoUrls(r).length;
      if (count > 0) withPhotos += 1;
      totalPhotos += count;
    });
    const resolutionPct = total > 0 ? Math.round((resolved / total) * 100) : 0;
    return { total, critical, resolved, withPhotos, totalPhotos, resolutionPct };
  }, [filteredReports]);

  const focusedReport = useMemo(
    () => filteredReports.find((r) => r.id === focusedReportId) ?? null,
    [filteredReports, focusedReportId]
  );

  const mapView = useMemo<{ center: [number, number]; zoom: number }>(() => {
    if (focusedReport?.location?.lat && focusedReport?.location?.lng) {
      return { center: [focusedReport.location.lat, focusedReport.location.lng], zoom: 16 };
    }
    if (selectedMunicipality && MUNICIPALITY_COORDINATES[selectedMunicipality]) {
      return { center: MUNICIPALITY_COORDINATES[selectedMunicipality], zoom: 13 };
    }
    return { center: DEFAULT_CENTER, zoom: 9 };
  }, [focusedReport, selectedMunicipality]);

  const allSelected =
    filteredReports.length > 0 && filteredReports.every((r) => selectedIds.has(r.id));

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredReports.map((r) => r.id)));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const showToast = (msg: string) => {
    setExportFeedback(msg);
    window.setTimeout(() => setExportFeedback(null), 4000);
  };

  const buildMeta = () => ({
    department: getDepartmentProfile(selectedDepartment),
    municipalityLabel: selectedMunicipality || dt('Territori Nacional (38 Komuna)'),
    monthLabel: formatMonthKeyLabel(selectedMonth),
    generatedBy: currentUser?.name || 'Administrator',
    generatedAt: formatDateTimeSq(new Date().toISOString()).full,
  });

  const buildFilenameSlug = (ext: string) => {
    const dept = selectedDepartment;
    const muni = (selectedMunicipality || 'kosova').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const month = selectedMonth === 'all' ? 'te-gjitha' : selectedMonth;
    return `raporti-mujor-${dept}-${muni}-${month}.${ext}`;
  };

  const handleExportPdf = () => {
    if (exportTargets.length === 0) return;
    const ok = openMonthlyPdfPrintWindow(exportTargets, buildMeta());
    if (!ok) {
      // Fallback: download HTML if browser blocked popups
      const html = buildMonthlyDossierHtml(exportTargets, buildMeta());
      downloadBlobFile(html, buildFilenameSlug('html'), 'text/html;charset=utf-8');
      showToast(dt('Shfletuesi bllokoi dritaren e printimit — raporti u shkarkua si HTML i gatshëm për PDF.'));
    } else {
      showToast(dt('Raporti mujor PDF u hap për printim / ruajtje zyrtare.'));
    }
  };

  const handleExportHtml = () => {
    if (exportTargets.length === 0) return;
    const html = buildMonthlyDossierHtml(exportTargets, buildMeta());
    downloadBlobFile(html, buildFilenameSlug('html'), 'text/html;charset=utf-8');
    showToast(dt('Raporti mujor HTML (me foto & lokacion) u shkarkua me sukses.'));
  };

  const handleExportCsv = () => {
    if (exportTargets.length === 0) return;
    const csv = buildMonthlyCsv(exportTargets);
    downloadBlobFile(csv, buildFilenameSlug('csv'), 'text/csv;charset=utf-8');
    showToast(dt('Tabela CSV / Excel u shkarkua me sukses.'));
  };

  const handleFocusReport = (r: Report) => {
    setFocusedReportId(r.id);
    if (r.location?.lat && r.location?.lng) {
      setClusterFocus({ center: [r.location.lat, r.location.lng], zoom: 15 });
    }
  };

  const [currentZoom, setCurrentZoom] = useState(9);
  const [clusterFocus, setClusterFocus] = useState<{ center: [number, number]; zoom: number } | null>(null);
  const [visibleListCount, setVisibleListCount] = useState(60);
  const [deletingSelected, setDeletingSelected] = useState(false);

  const handleBulkDeleteSelected = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0 || deletingSelected) return;
    const confirmed = window.confirm(
      `A jeni të sigurt që dëshironi t'i fshini përfundimisht ${ids.length} raportimet e zgjedhura?`,
    );
    if (!confirmed) return;
    setDeletingSelected(true);
    try {
      await Promise.all(ids.map((id) => deleteDoc(doc(db, 'reports', id)).catch(() => {})));
      useStore.setState((s) => ({
        reports: s.reports.filter((r) => !selectedIds.has(r.id)),
      }));
      setSelectedIds(new Set());
      showToast(`${ids.length} raportime u fshinë me sukses.`);
    } finally {
      setDeletingSelected(false);
    }
  };

  // Spatial zoom-aware clustering so 100k+ markers never clog the GIS map
  const clusteredEntries = useMemo(() => {
    if (currentZoom >= 14 || geoReports.length <= 1) {
      return geoReports.map((r) => ({
        key: r.id,
        lat: r.location.lat,
        lng: r.location.lng,
        items: [r],
      }));
    }
    const cellDeg = Math.max(0.008, 0.35 / Math.pow(2, Math.max(0, currentZoom - 8)));
    const buckets = new Map<string, { latSum: number; lngSum: number; items: Report[] }>();
    for (const r of geoReports) {
      const gx = Math.floor(r.location.lat / cellDeg);
      const gy = Math.floor(r.location.lng / cellDeg);
      const key = `${gx}_${gy}`;
      const cur = buckets.get(key) ?? { latSum: 0, lngSum: 0, items: [] };
      cur.latSum += r.location.lat;
      cur.lngSum += r.location.lng;
      cur.items.push(r);
      buckets.set(key, cur);
    }
    return Array.from(buckets.entries()).map(([key, b]) => ({
      key,
      lat: b.latSum / b.items.length,
      lng: b.lngSum / b.items.length,
      items: b.items,
    }));
  }, [geoReports, currentZoom]);

  return (
    <div
      className={cn(
        'flex flex-col gap-4',
        isFullscreen && 'fixed inset-0 z-[1200] bg-slate-50 p-4 dark:bg-slate-950 overflow-y-auto'
      )}
    >
      {/* Top Executive Header & Monthly Export Action Bar */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-slate-900">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-md shadow-blue-600/20">
              <MapPin className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
                  {dt('Harta Interaktive GIS & Raporti Mujor Institucional')}
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  {dt('LIVE GIS')}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {dt('Filtro problemet nga harta sipas muajit, komunës dhe repartit shtetëror/komunal dhe eksporto dosjen zyrtare me datë, lokacion, dëmtim dhe foto.')}
              </p>
            </div>
          </div>

          {/* 3-Format Monthly Institutional Export Bar */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={exportTargets.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <FileText className="h-4 w-4" />
              <span>{dt('Eksporto PDF')}</span>
              <span className="rounded-md bg-white/20 px-1.5 py-0.5 text-[10px]">{exportTargets.length}</span>
            </button>
            <button
              type="button"
              onClick={handleExportHtml}
              disabled={exportTargets.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <FileCode2 className="h-4 w-4" />
              <span>{dt('Eksporto HTML me Foto')}</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={exportTargets.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>{dt('Eksporto CSV')}</span>
            </button>
            <button
              type="button"
              onClick={() => setIsFullscreen((v) => !v)}
              title={isFullscreen ? dt('Dil nga ekrani i plotë') : dt('Zgjero në ekran të plotë')}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {exportFeedback && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{exportFeedback}</span>
          </div>
        )}

        {/* Filter Controls */}
        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
          {/* Month selector */}
          <div className="relative">
            <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              aria-label={dt('Muaji i raportit')}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs font-semibold text-slate-800 outline-none focus:border-blue-500 dark:border-white/10 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="all">{dt('Të gjithë muajt')}</option>
              {monthOptions.map((m) => (
                <option key={m} value={m}>
                  {formatMonthKeyLabel(m)}
                </option>
              ))}
            </select>
          </div>

          {/* Department selector */}
          <div className="relative lg:col-span-2">
            <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <select
              value={selectedDepartment}
              onChange={(e) => setSelectedDepartment(e.target.value as DepartmentId)}
              aria-label={dt('Reparti Shtetëror / Komunal')}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs font-semibold text-slate-800 outline-none focus:border-blue-500 dark:border-white/10 dark:bg-slate-800 dark:text-slate-100"
            >
              {DEPARTMENT_PROFILES.map((dept) => (
                <option key={dept.id} value={dept.id}>
                  {dt(dept.label)}
                </option>
              ))}
            </select>
          </div>

          {/* Municipality selector */}
          <div className="relative">
            <Navigation className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <select
              value={selectedMunicipality}
              onChange={(e) => {
                setSelectedMunicipality(e.target.value);
                setFocusedReportId(null);
              }}
              aria-label={dt('Komuna')}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs font-semibold text-slate-800 outline-none focus:border-blue-500 dark:border-white/10 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="">{dt('Territori Nacional (38 Komuna)')}</option>
              {KOSOVO_MUNICIPALITIES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          {/* Zone selector */}
          <div className="relative">
            <Filter className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <select
              value={selectedZone}
              onChange={(e) => setSelectedZone(e.target.value as 'all' | 'urban' | 'rural')}
              aria-label={dt('Zona')}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs font-semibold text-slate-800 outline-none focus:border-blue-500 dark:border-white/10 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="all">{dt('Të gjitha zonat')}</option>
              <option value="urban">{dt('Zonë Urbane')}</option>
              <option value="rural">{dt('Zonë Rurale')}</option>
            </select>
          </div>

          {/* Search input */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={dt('Kërko adresë, Track ID, dëmtim...')}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs font-medium text-slate-800 outline-none focus:border-blue-500 dark:border-white/10 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
        </div>

        {/* Status pills + Map Theme Toggle */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {['Të gjitha', 'Kritike', 'Urgjente', 'Në Proces', 'Zgjidhur'].map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-xs font-bold transition',
                  statusFilter === status
                    ? 'bg-slate-900 text-white dark:bg-blue-600'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                )}
              >
                {dt(status)}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              {dt('Institucioni i synuar')}:{' '}
              <strong className="text-slate-800 dark:text-slate-200">
                {getDepartmentProfile(selectedDepartment).institution}
              </strong>
            </span>
            <button
              type="button"
              onClick={() => setMapTheme(mapTheme === 'light' ? 'dark' : 'light')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200"
              title={dt('Ndrysho Temën e Hartës')}
            >
              {mapTheme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
              <span>{mapTheme === 'light' ? dt('Harta e Errët') : dt('Harta e Çelët')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 dark:border-white/10 dark:bg-slate-900">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {dt('Raportime në Filtër')}
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-slate-900 dark:text-white">{stats.total}</span>
            <span className="text-xs font-semibold text-blue-600 dark:text-blue-400">
              ({geoReports.length} {dt('me GPS')})
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 dark:border-white/10 dark:bg-slate-900">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {dt('Kritike & Urgjente')}
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-rose-600 dark:text-rose-400">{stats.critical}</span>
            <span className="text-xs text-slate-500 dark:text-slate-400">{dt('kërkojnë prioritet')}</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 dark:border-white/10 dark:bg-slate-900">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {dt('Me Dëshmi Fotografike')}
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-slate-900 dark:text-white">{stats.withPhotos}</span>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              ({stats.totalPhotos} {dt('foto gjithsej')})
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 dark:border-white/10 dark:bg-slate-900">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {dt('Të Zgjidhura')}
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">{stats.resolved}</span>
            <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">({stats.resolutionPct}%)</span>
          </div>
        </div>
      </div>

      {/* Main Split: Interactive Map + Departmental Case Queue */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left: Interactive Map */}
        <div className="relative h-[560px] overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-900 shadow-sm xl:col-span-7 dark:border-white/10">
          <MapContainer
            center={clusterFocus?.center ?? mapView.center}
            zoom={clusterFocus?.zoom ?? mapView.zoom}
            scrollWheelZoom={true}
            className="h-full w-full"
            zoomControl={false}
            maxBounds={KOSOVO_BOUNDS}
          >
            <ZoomControl position="bottomright" />
            <MapZoomTracker onZoom={setCurrentZoom} />
            <MapController center={clusterFocus?.center ?? mapView.center} zoom={clusterFocus?.zoom ?? mapView.zoom} />

            <TileLayer
              attribution=""
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              className={mapTheme === 'dark' ? 'map-tiles-dark' : ''}
            />

            {clusteredEntries.map((entry) => {
              if (entry.items.length > 1) {
                const hasCritical = entry.items.some((r) => r.urgency === 'Kritike');
                const hasHigh = entry.items.some((r) => r.urgency === 'E lartë');
                return (
                  <Marker
                    key={`cluster_${entry.key}`}
                    position={[entry.lat, entry.lng]}
                    icon={createClusterIcon(entry.items.length, hasCritical, hasHigh)}
                    eventHandlers={{
                      click: () => {
                        setClusterFocus({
                          center: [entry.lat, entry.lng],
                          zoom: Math.min(16, currentZoom + 3),
                        });
                      },
                    }}
                  />
                );
              }

              const report = entry.items[0];
              const dept = classifyReportDepartment(report);
              const photos = getReportPhotoUrls(report);
              const dtParts = formatDateTimeSq(report.createdAt);
              const track = report.trackingId || report.id.slice(0, 8).toUpperCase();
              const isFocused = focusedReportId === report.id;

              return (
                <React.Fragment key={report.id}>
                  <Marker
                    position={[report.location.lat, report.location.lng]}
                    icon={createCustomIcon(report.urgency, isFocused)}
                  >
                    <Popup className="admin-gis-popup">
                      <div className="w-[290px] font-sans text-slate-900">
                        {photos.length > 0 && (
                          <div className="relative mb-2.5 h-36 w-full overflow-hidden rounded-lg bg-slate-100">
                            <img
                              src={photos[0]}
                              alt={report.title}
                              className="h-full w-full object-cover"
                            />
                            {photos.length > 1 && (
                              <span className="absolute bottom-1.5 right-1.5 rounded-md bg-slate-900/80 px-2 py-0.5 text-[10px] font-bold text-white">
                                +{photos.length - 1} {dt('foto')}
                              </span>
                            )}
                          </div>
                        )}
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                            {track}
                          </span>
                          <span className="text-[11px] font-semibold text-slate-500">{dtParts.full}</span>
                        </div>
                        <h3 className="mb-1 text-sm font-bold leading-snug text-slate-900">
                          {report.title}
                        </h3>
                        <p className="mb-2 line-clamp-3 text-xs text-slate-600">{report.description}</p>
                        <div className="space-y-1 border-t border-slate-100 pt-2 text-[11px]">
                          <div className="flex justify-between gap-2">
                            <span className="font-semibold text-slate-500">{dt('Reparti')}:</span>
                            <span className="truncate font-bold text-slate-800">{dt(dept.shortLabel)}</span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="font-semibold text-slate-500">{dt('Lokacioni')}:</span>
                            <span className="truncate font-semibold text-slate-800">
                              {report.location.municipality || '—'}
                              {report.location.address ? ` · ${report.location.address}` : ''}
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="font-semibold text-slate-500">{dt('Urgjenca')}:</span>
                            <span className={cn('font-bold', report.urgency === 'Kritike' ? 'text-rose-600' : 'text-slate-800')}>
                              {dt(report.urgency)} · {dt(report.status)}
                            </span>
                          </div>
                        </div>
                        <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2">
                          <span className="text-[11px] text-slate-400">
                            {formatDistanceToNow(new Date(report.createdAt), { addSuffix: true, locale: sq })}
                          </span>
                          <a
                            href={`https://www.google.com/maps?q=${report.location.lat},${report.location.lng}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:underline"
                          >
                            Google Maps
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      </div>
                    </Popup>
                  </Marker>

                  {(report.urgency === 'Kritike' || report.urgency === 'E lartë') && (
                    <Circle
                      center={[report.location.lat, report.location.lng]}
                      radius={280}
                      pathOptions={{
                        color: URGENCY_STROKES[report.urgency] || '#3b82f6',
                        fillColor: URGENCY_STROKES[report.urgency] || '#3b82f6',
                        fillOpacity: 0.1,
                        weight: 1,
                        dashArray: '4',
                      }}
                    />
                  )}
                </React.Fragment>
              );
            })}
          </MapContainer>
        </div>

        {/* Right: Departmental Case Queue & Selection for Monthly Export */}
        <div className="flex h-[560px] flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm xl:col-span-5 dark:border-white/10 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 px-4 py-3 dark:border-white/10">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleSelectAll}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-blue-600 dark:text-slate-200"
              >
                {allSelected ? (
                  <CheckSquare className="h-4 w-4 text-blue-600" />
                ) : (
                  <Square className="h-4 w-4 text-slate-400" />
                )}
                <span>
                  {selectedIds.size > 0
                    ? `${selectedIds.size} ${dt('të zgjedhura')}`
                    : dt('Zgjidh të gjitha')}
                </span>
              </button>
              {selectedIds.size > 0 && (
                <button
                  type="button"
                  disabled={deletingSelected}
                  onClick={() => void handleBulkDeleteSelected()}
                  className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>{deletingSelected ? 'Duke fshirë...' : `Fshij (${selectedIds.size})`}</span>
                </button>
              )}
            </div>
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {filteredReports.length} {dt('raste')}
            </span>
          </div>

          <div className="custom-scrollbar flex-1 divide-y divide-slate-100 overflow-y-auto dark:divide-white/5">
            {filteredReports.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center p-8 text-center">
                <ShieldAlert className="mb-2 h-8 w-8 text-slate-300 dark:text-slate-600" />
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                  {dt('Nuk u gjet asnjë raportim')}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {dt('Ndryshoni muajin, komunën ose repartin për të parë rastet dhe për të gjeneruar raportin mujor.')}
                </p>
              </div>
            ) : (
              <>
                {filteredReports.slice(0, visibleListCount).map((report) => {
                  const dept = classifyReportDepartment(report);
                  const photos = getReportPhotoUrls(report);
                  const dtParts = formatDateTimeSq(report.createdAt);
                  const isSelected = selectedIds.has(report.id);
                  const isFocused = focusedReportId === report.id;
                  const hasCoords = Boolean(report.location?.lat && report.location?.lng);

                  return (
                    <div
                      key={report.id}
                      className={cn(
                        'flex gap-3 p-3 transition [content-visibility:auto] hover:bg-slate-50 dark:hover:bg-slate-800/60',
                        isFocused && 'bg-blue-50/70 dark:bg-blue-500/10'
                      )}
                    >
                    <button
                      type="button"
                      onClick={() => toggleSelectOne(report.id)}
                      aria-label={dt('Zgjidh për eksport')}
                      className="mt-0.5 shrink-0 text-slate-400 hover:text-blue-600"
                    >
                      {isSelected ? (
                        <CheckSquare className="h-4 w-4 text-blue-600" />
                      ) : (
                        <Square className="h-4 w-4" />
                      )}
                    </button>

                    {/* Photo thumbnail */}
                    <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100 dark:border-white/10 dark:bg-slate-800">
                      {photos.length > 0 ? (
                        <img
                          src={photos[0]}
                          alt={report.title}
                          className="h-full w-full object-cover"
                          loading="lazy"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-slate-400">
                          <Camera className="h-5 w-5" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className={cn('truncate rounded-md px-1.5 py-0.5 text-[10px] font-bold', dept.accentClass)}>
                          {dt(dept.shortLabel)}
                        </span>
                        <span className="shrink-0 text-[10px] font-semibold text-slate-400">
                          {dtParts.date}
                        </span>
                      </div>

                      <h4 className="mt-1 truncate text-xs font-bold text-slate-900 dark:text-white">
                        {report.title}
                      </h4>

                      <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {report.location?.municipality || '—'}
                        {report.location?.address ? ` · ${report.location.address}` : ''}
                      </p>

                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-[10px]">
                          <span
                            className={cn(
                              'rounded px-1.5 py-0.5 font-bold',
                              report.urgency === 'Kritike'
                                ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                                : report.urgency === 'E lartë'
                                ? 'bg-orange-100 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300'
                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                            )}
                          >
                            {dt(report.urgency)}
                          </span>
                          {photos.length > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-slate-500 dark:text-slate-400">
                              <Camera className="h-3 w-3" /> {photos.length}
                            </span>
                          )}
                        </div>

                        {hasCoords && (
                          <button
                            type="button"
                            onClick={() => handleFocusReport(report)}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:underline dark:text-blue-400"
                          >
                            <Crosshair className="h-3 w-3" />
                            <span>{dt('Shiko në hartë')}</span>
                          </button>
                        )}
                      </div>
                    </div>
                    </div>
                  );
                })}
                {filteredReports.length > visibleListCount && (
                  <div className="p-3 text-center">
                    <button
                      type="button"
                      onClick={() => setVisibleListCount((c) => c + 60)}
                      className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      Shfaq +60 të tjera ({filteredReports.length - visibleListCount} të mbetura)
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="border-t border-slate-200/80 bg-slate-50 px-4 py-2.5 text-[11px] text-slate-500 dark:border-white/10 dark:bg-slate-950/60 dark:text-slate-400">
            <div className="flex items-center justify-between">
              <span>
                {dt('Gati për eksport mujor')}: <strong className="text-slate-800 dark:text-slate-200">{exportTargets.length}</strong>
              </span>
              <span className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400">
                <Download className="h-3 w-3" /> PDF · HTML · CSV
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
