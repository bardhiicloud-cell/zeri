import { dt } from '@/src/lib/dt';
import { AuraOrbit, AuraHero, AuraStats } from '../components/aura/Aura';
import React, { useMemo, useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../lib/store';
import { motion } from 'framer-motion';
import {
  TrendingUp, Users, CheckCircle2,
  AlertCircle, Activity, Filter, MapPin, Download, CheckSquare, Clock, FileText, ArrowUpRight, ArrowDownRight, RefreshCw, Radio, Search, X,
  BarChart3, ShieldCheck, Printer, Scale, Layers, Camera, ThumbsUp, RotateCcw, ExternalLink, FileSpreadsheet, Braces, Copy, Check, Info
} from 'lucide-react';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  BarChart, Bar, Legend, PieChart, Pie, Cell
} from 'recharts';
import { KOSOVO_MUNICIPALITIES } from '../lib/constants';
import { ALL_SCOPE, isSpecificScope, scopeKey } from '../lib/municipalityScope';
import { normalizeSearch } from '../lib/adminNav';
import { fetchTransparency, type TransparencyData } from '../lib/transparencyApi';
import toast from 'react-hot-toast';
import AdBanner from '../components/AdBanner.tsx';
import type { Report } from '../types';
import { getReportTopic, getReportTopicLabel, getReportTopicValue, getReportTopicValueLabel, REPORT_TOPICS } from '../lib/reportTopics';
import { MunicipalityShield } from '../components/MunicipalityShield';

const COLORS = ['#1d4ed8', '#10b981', '#f59e0b', '#e11d48', '#0ea5e9', '#7c3aed', '#64748b'];
const chartTooltipStyle: React.CSSProperties = {
  backgroundColor: 'var(--color-surface)',
  border: '1px solid var(--color-border-soft)',
  borderRadius: '12px',
  boxShadow: 'var(--shadow-floating)',
  color: 'var(--color-text)',
  fontSize: '11px',
};

type ReportAttachment = { url: string; type: 'image' | 'video'; label: string };
type ViewSection = 'all' | 'trends' | 'municipalities' | 'operations' | 'dossier';
type MuniSortKey = 'total' | 'rate' | 'urgent' | 'speed';

interface MunicipalityAccumulator {
  total: number;
  resolved: number;
  pending: number;
  inProgress: number;
  urgent: number;
  withMedia: number;
  categoryCounts: Record<string, number>;
  resolutionDays: number[];
}

interface MunicipalityPerformanceRow {
  municipality: string;
  total: number;
  resolved: number;
  pending: number;
  inProgress: number;
  urgent: number;
  withMedia: number;
  mediaRate: number;
  rate: number;
  avgDaysNum: number | null;
  avgDays: string;
  topCategory: string;
  statusLabel: string;
  categoryCounts: Record<string, number>;
}

interface CategoryPerformanceRow {
  name: string;
  value: number;
  topicValue: string;
  resolved: number;
  urgent: number;
  rate: number;
  share: number;
  avgDays: string;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] || character);
}

function csvSafeCell(value: unknown): string {
  const text = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function getReportAttachments(report: Report): ReportAttachment[] {
  const attachments: ReportAttachment[] = [];
  const seenUrls = new Set<string>();
  (report.media?.length
    ? report.media
    : (report.images || []).map(url => ({ url, type: 'image' as const }))
  ).forEach((item, index) => {
    if (!item.url || seenUrls.has(item.url)) return;
    seenUrls.add(item.url);
    attachments.push({ url: item.url, type: item.type === 'video' ? 'video' : 'image', label: `Dëshmi ${index + 1}` });
  });
  if (report.resolvedImage && !seenUrls.has(report.resolvedImage)) {
    attachments.push({ url: report.resolvedImage, type: 'image', label: 'Dëshmi pas zgjidhjes' });
  }
  return attachments;
}

function hasVisualEvidence(report: Report): boolean {
  return Boolean((report.media && report.media.length > 0) || (report.images && report.images.length > 0) || report.resolvedImage);
}

function isResolvedStatus(status?: string): boolean {
  return status === 'Resolved' || status === 'Closed';
}

const SQ_SHORT_MONTHS = ['Jan', 'Shk', 'Mar', 'Pri', 'Maj', 'Qer', 'Kor', 'Gus', 'Sht', 'Tet', 'Nën', 'Dhj'] as const;

function formatSqShortDay(date: Date): string {
  return `${date.getDate()} ${SQ_SHORT_MONTHS[date.getMonth()]}`;
}

function formatReportDate(value?: string): string {
  if (!value) return 'Pa datë';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Pa datë';
  return `${date.getDate()} ${SQ_SHORT_MONTHS[date.getMonth()]} ${date.getFullYear()} · ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function computeMedian(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

async function embedMedia(url: string): Promise<string> {
  const parsedUrl = new URL(url, window.location.href);
  if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
    throw new Error('Lloji i lidhjes së medias nuk lejohet.');
  }
  const response = await fetch(parsedUrl.href);
  if (!response.ok) throw new Error(`Media u përgjigj me statusin ${response.status}.`);
  const blob = await response.blob();
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === 'string'
      ? resolve(reader.result)
      : reject(new Error('Media nuk u konvertua për eksport.'));
    reader.onerror = () => reject(reader.error || new Error('Media nuk u lexua.'));
    reader.readAsDataURL(blob);
  });
}

export default function StatisticsPage() {
  const rawStoreReports = useStore(state => state.reports);
  const storeReports = useMemo(() => rawStoreReports ?? [], [rawStoreReports]);
  const userMunicipality = useStore(state => state.userMunicipality);
  const setUserMunicipality = useStore(state => state.setUserMunicipality);

  const [selectedMunicipality, setSelectedMunicipality] = useState<string>(
    isSpecificScope(userMunicipality) ? scopeKey(userMunicipality) : 'Të gjitha'
  );
  const [selectedCategory, setSelectedCategory] = useState<string>('Të gjitha');
  const [selectedUrgency, setSelectedUrgency] = useState<string>('Të gjitha');
  const [selectedStatus, setSelectedStatus] = useState<string>('Të gjitha');
  const [timeRange, setTimeRange] = useState<string>('all');
  const [activeSection, setActiveSection] = useState<ViewSection>('all');
  const [trendMode, setTrendMode] = useState<'daily' | 'cumulative'>('daily');

  // Municipality leaderboard & 1-on-1 comparator state (default true so all 38 municipalities always show!)
  const [muniSearch, setMuniSearch] = useState('');
  const [muniSort, setMuniSort] = useState<MuniSortKey>('total');
  const [showAll38Municipalities, setShowAll38Municipalities] = useState(true);
  const [compareMuniA, setCompareMuniA] = useState<string>('Prishtinë');
  const [compareMuniB, setCompareMuniB] = useState<string>('Prizren');

  // Dossier builder state
  const [isExporting, setIsExporting] = useState(false);
  const [selectedReportIds, setSelectedReportIds] = useState<string[]>([]);
  const [reportSearch, setReportSearch] = useState('');
  const [dossierMunicipality, setDossierMunicipality] = useState('Të gjitha');
  const [dossierCategory, setDossierCategory] = useState('Të gjitha');

  // Official server-wide telemetry (entire Firestore aggregate via /api/v1/public/transparency)
  const [serverTelemetry, setServerTelemetry] = useState<TransparencyData | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [showMethodology, setShowMethodology] = useState(false);

  useEffect(() => {
    setSelectedMunicipality(isSpecificScope(userMunicipality) ? scopeKey(userMunicipality) : 'Të gjitha');
  }, [userMunicipality]);

  useEffect(() => {
    const controller = new AbortController();
    const muniFilter = selectedMunicipality === 'Të gjitha' ? '' : selectedMunicipality;
    fetchTransparency({ from: '', to: '', municipality: muniFilter, category: '' }, controller.signal)
      .then(result => setServerTelemetry(result))
      .catch(() => {
        /* Server telemetry is an optional enhancement; interactive dataset analytics always work */
      });
    return () => controller.abort();
  }, [selectedMunicipality]);

  const CATEGORIES = useMemo(() => {
    const observedValues = new Set(storeReports.map(getReportTopicValue));
    return [
      'Të gjitha',
      ...REPORT_TOPICS.map(topic => topic.id),
      ...Array.from(observedValues).filter(value => !REPORT_TOPICS.some(topic => topic.id === value)),
    ];
  }, [storeReports]);

  const hasActiveFilters =
    selectedMunicipality !== 'Të gjitha' ||
    selectedCategory !== 'Të gjitha' ||
    selectedUrgency !== 'Të gjitha' ||
    selectedStatus !== 'Të gjitha' ||
    timeRange !== 'all';

  const resetAllFilters = () => {
    setSelectedMunicipality('Të gjitha');
    setUserMunicipality(ALL_SCOPE);
    setSelectedCategory('Të gjitha');
    setSelectedUrgency('Të gjitha');
    setSelectedStatus('Të gjitha');
    setTimeRange('all');
  };

  // Core Analytical Engine
  const {
    stats,
    filteredReports,
    categoryData,
    timelineData,
    cumulativeTimelineData,
    municipalityStats,
    allMunicipalitiesMap,
    categoryByMunicipality,
    statusData,
    urgencyData,
    weekdayData,
    daypartData,
    comparison,
    dataCoverage,
    aiInsight,
  } = useMemo(() => {
    const MS_PER_DAY = 24 * 60 * 60 * 1000;
    const RANGE_DAYS: Record<string, number> = { '7d': 7, '30d': 30, '90d': 90, '365d': 365 };
    const rangeStart = timeRange === 'all' ? 0 : Date.now() - (RANGE_DAYS[timeRange] ?? 0) * MS_PER_DAY;

    const matchesAttributes = (r: Report) => {
      const matchMuni =
        selectedMunicipality === 'Të gjitha' ||
        (r.location?.municipality && scopeKey(r.location.municipality) === scopeKey(selectedMunicipality));
      const matchCat = selectedCategory === 'Të gjitha' || getReportTopicValue(r) === selectedCategory;
      const matchUrg = selectedUrgency === 'Të gjitha' || r.urgency === selectedUrgency;
      const matchStat =
        selectedStatus === 'Të gjitha' ||
        (selectedStatus === 'Resolved' && isResolvedStatus(r.status)) ||
        (selectedStatus === 'Pending Review' && r.status === 'Pending Review') ||
        (selectedStatus === 'In Progress' && !isResolvedStatus(r.status) && r.status !== 'Pending Review');
      return Boolean(matchMuni && matchCat && matchUrg && matchStat);
    };

    const filtered = storeReports.filter(r => {
      if (!matchesAttributes(r)) return false;
      if (rangeStart === 0) return true;
      const createdAt = new Date(r.createdAt).getTime();
      return Number.isFinite(createdAt) && createdAt >= rangeStart;
    });

    const totalR = filtered.length;
    const resolvedR = filtered.filter(r => isResolvedStatus(r.status)).length;
    const pendingR = filtered.filter(r => r.status === 'Pending Review').length;
    const overdueR = filtered.filter(r => {
      if (isResolvedStatus(r.status)) return false;
      if (r.status === 'Overdue') return true;
      if (r.responseDueAt) {
        const due = new Date(r.responseDueAt).getTime();
        return Number.isFinite(due) && due < Date.now();
      }
      return false;
    }).length;
    const inProgressR = Math.max(0, totalR - resolvedR - pendingR);
    const urgentReportsList = filtered.filter(r => r.urgency === 'Kritike' || r.urgency === 'E lartë');
    const urgentR = urgentReportsList.length;
    const urgentResolvedR = urgentReportsList.filter(r => isResolvedStatus(r.status)).length;
    const urgentResolutionRate = urgentR > 0 ? Math.round((urgentResolvedR / urgentR) * 100) : 0;

    const withMediaR = filtered.filter(hasVisualEvidence).length;
    const withGpsR = filtered.filter(r => Number.isFinite(r.location?.lat) && Number.isFinite(r.location?.lng) && (r.location.lat !== 0 || r.location.lng !== 0)).length;
    const assignedR = filtered.filter(r => Boolean(r.assignedTo?.trim() || r.responsibleInstitution?.trim() || r.responsibleOffice?.trim())).length;
    const totalUpvotes = filtered.reduce((acc, r) => acc + (Number(r.upvotes) || 0), 0);
    const totalComments = filtered.reduce((acc, r) => acc + (Number(r.commentsCount) || 0), 0);

    const periodDays = RANGE_DAYS[timeRange] ?? 0;
    const previousStart = rangeStart - periodDays * MS_PER_DAY;
    const previousReports = periodDays > 0
      ? storeReports.filter(r => {
          const createdAt = new Date(r.createdAt).getTime();
          return matchesAttributes(r) && Number.isFinite(createdAt) && createdAt >= previousStart && createdAt < rangeStart;
        })
      : [];
    const previousTotal = previousReports.length;
    const reportChange = previousTotal > 0
      ? Math.round(((totalR - previousTotal) / previousTotal) * 100)
      : totalR > 0 && periodDays > 0 ? null : 0;

    const resolutionDays = filtered
      .filter(r => isResolvedStatus(r.status) && r.updatedAt)
      .map(r => (new Date(r.updatedAt as string).getTime() - new Date(r.createdAt).getTime()) / MS_PER_DAY)
      .filter(days => Number.isFinite(days) && days > 0);
    const avgResolutionDaysNum = resolutionDays.length > 0
      ? resolutionDays.reduce((sum, days) => sum + days, 0) / resolutionDays.length
      : null;
    const medianResolutionDaysNum = computeMedian(resolutionDays);

    // Per-municipality aggregation across all 38 municipalities (full dataset for 1-on-1 comparator + filtered view)
    const muniMap = new globalThis.Map<string, MunicipalityAccumulator>();
    KOSOVO_MUNICIPALITIES.forEach(m => {
      muniMap.set(m, {
        total: 0,
        resolved: 0,
        pending: 0,
        inProgress: 0,
        urgent: 0,
        withMedia: 0,
        categoryCounts: {},
        resolutionDays: [],
      });
    });

    filtered.forEach(r => {
      const rawMuni = r.location?.municipality;
      if (!rawMuni) return;
      const matchedCanonical = KOSOVO_MUNICIPALITIES.find(km => scopeKey(km) === scopeKey(rawMuni)) ?? rawMuni;
      if (!muniMap.has(matchedCanonical)) {
        muniMap.set(matchedCanonical, {
          total: 0,
          resolved: 0,
          pending: 0,
          inProgress: 0,
          urgent: 0,
          withMedia: 0,
          categoryCounts: {},
          resolutionDays: [],
        });
      }
      const acc = muniMap.get(matchedCanonical)!;
      acc.total++;
      if (isResolvedStatus(r.status)) {
        acc.resolved++;
        if (r.createdAt && r.updatedAt) {
          const diff = (new Date(r.updatedAt).getTime() - new Date(r.createdAt).getTime()) / MS_PER_DAY;
          if (Number.isFinite(diff) && diff > 0) acc.resolutionDays.push(diff);
        }
      } else if (r.status === 'Pending Review') {
        acc.pending++;
      } else {
        acc.inProgress++;
      }
      if (r.urgency === 'Kritike' || r.urgency === 'E lartë') acc.urgent++;
      if (hasVisualEvidence(r)) acc.withMedia++;

      const topicValue = getReportTopicValue(r);
      acc.categoryCounts[topicValue] = (acc.categoryCounts[topicValue] || 0) + 1;
    });

    // Also build an unfiltered municipality map (independent of selectedMunicipality) so 1-on-1 Comparator always works
    const fullMuniCompareMap = new globalThis.Map<string, MunicipalityPerformanceRow>();
    const allMuniRows: MunicipalityPerformanceRow[] = [];

    Array.from(muniMap.entries()).forEach(([municipality, data]) => {
      const rate = data.total > 0 ? Math.round((data.resolved / data.total) * 100) : 0;
      const mediaRate = data.total > 0 ? Math.round((data.withMedia / data.total) * 100) : 0;
      let topCategory = 'Pa raportime';
      let maxCount = 0;
      Object.entries(data.categoryCounts).forEach(([cat, count]) => {
        if (count > maxCount) {
          maxCount = count;
          topCategory = getReportTopicValueLabel(cat);
        }
      });
      const avgDaysNum = data.resolutionDays.length > 0
        ? data.resolutionDays.reduce((s, d) => s + d, 0) / data.resolutionDays.length
        : null;
      const row: MunicipalityPerformanceRow = {
        municipality,
        total: data.total,
        resolved: data.resolved,
        pending: data.pending,
        inProgress: data.inProgress,
        urgent: data.urgent,
        withMedia: data.withMedia,
        mediaRate,
        rate,
        avgDaysNum,
        avgDays: avgDaysNum !== null ? avgDaysNum.toFixed(1) : 'N/A',
        topCategory,
        statusLabel: data.total === 0
          ? 'Pa ngarkesë'
          : rate >= 80
            ? 'Lartë (Përmbush Standardet)'
            : rate >= 50
              ? 'Mesatare (Në Progres)'
              : 'Kërkon Përshpejtim',
        categoryCounts: data.categoryCounts,
      };
      allMuniRows.push(row);
    });

    // Populate comparator map across storeReports (respecting category/time filters, ignoring single-muni filter)
    KOSOVO_MUNICIPALITIES.forEach(m => {
      const muniReports = storeReports.filter(r => {
        if (!r.location?.municipality || scopeKey(r.location.municipality) !== scopeKey(m)) return false;
        if (selectedCategory !== 'Të gjitha' && getReportTopicValue(r) !== selectedCategory) return false;
        if (rangeStart > 0) {
          const t = new Date(r.createdAt).getTime();
          if (!Number.isFinite(t) || t < rangeStart) return false;
        }
        return true;
      });
      const tot = muniReports.length;
      const res = muniReports.filter(r => isResolvedStatus(r.status)).length;
      const urg = muniReports.filter(r => r.urgency === 'Kritike' || r.urgency === 'E lartë').length;
      const med = muniReports.filter(hasVisualEvidence).length;
      const catCounts: Record<string, number> = {};
      const rDays: number[] = [];
      muniReports.forEach(r => {
        const tv = getReportTopicValue(r);
        catCounts[tv] = (catCounts[tv] || 0) + 1;
        if (isResolvedStatus(r.status) && r.createdAt && r.updatedAt) {
          const d = (new Date(r.updatedAt).getTime() - new Date(r.createdAt).getTime()) / MS_PER_DAY;
          if (Number.isFinite(d) && d > 0) rDays.push(d);
        }
      });
      let topCat = 'Pa raportime';
      let best = 0;
      Object.entries(catCounts).forEach(([k, v]) => {
        if (v > best) {
          best = v;
          topCat = getReportTopicValueLabel(k);
        }
      });
      const avgNum = rDays.length > 0 ? rDays.reduce((a, b) => a + b, 0) / rDays.length : null;
      fullMuniCompareMap.set(m, {
        municipality: m,
        total: tot,
        resolved: res,
        pending: muniReports.filter(r => r.status === 'Pending Review').length,
        inProgress: Math.max(0, tot - res - muniReports.filter(r => r.status === 'Pending Review').length),
        urgent: urg,
        withMedia: med,
        mediaRate: tot > 0 ? Math.round((med / tot) * 100) : 0,
        rate: tot > 0 ? Math.round((res / tot) * 100) : 0,
        avgDaysNum: avgNum,
        avgDays: avgNum !== null ? avgNum.toFixed(1) : 'N/A',
        topCategory: topCat,
        statusLabel: '',
        categoryCounts: catCounts,
      });
    });

    const mStats = allMuniRows.filter(row =>
      selectedMunicipality === 'Të gjitha'
        ? showAll38Municipalities || row.total > 0
        : scopeKey(row.municipality) === scopeKey(selectedMunicipality)
    );

    // Category distribution with per-category efficiency & resolution time
    const catAcc: Record<string, { total: number; resolved: number; urgent: number; days: number[] }> = {};
    filtered.forEach(r => {
      const tv = getReportTopicValue(r);
      if (!catAcc[tv]) catAcc[tv] = { total: 0, resolved: 0, urgent: 0, days: [] };
      catAcc[tv].total++;
      if (isResolvedStatus(r.status)) {
        catAcc[tv].resolved++;
        if (r.createdAt && r.updatedAt) {
          const d = (new Date(r.updatedAt).getTime() - new Date(r.createdAt).getTime()) / MS_PER_DAY;
          if (Number.isFinite(d) && d > 0) catAcc[tv].days.push(d);
        }
      }
      if (r.urgency === 'Kritike' || r.urgency === 'E lartë') catAcc[tv].urgent++;
    });

    const catData: CategoryPerformanceRow[] = Object.entries(catAcc)
      .map(([valueKey, item]) => ({
        name: getReportTopicValueLabel(valueKey),
        value: item.total,
        topicValue: valueKey,
        resolved: item.resolved,
        urgent: item.urgent,
        rate: item.total > 0 ? Math.round((item.resolved / item.total) * 100) : 0,
        share: totalR > 0 ? Math.round((item.total / totalR) * 100) : 0,
        avgDays: item.days.length > 0 ? (item.days.reduce((a, b) => a + b, 0) / item.days.length).toFixed(1) : 'N/A',
      }))
      .sort((a, b) => b.value - a.value);

    // Timeline Generation (Daily & Cumulative)
    const timelineDays = timeRange === 'all' ? 21 : Math.min(RANGE_DAYS[timeRange] ?? 21, 90);
    const tDataMap: Record<string, { new: number; resolved: number }> = {};
    for (let i = timelineDays - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dayName = formatSqShortDay(d);
      tDataMap[dayName] = { new: 0, resolved: 0 };
    }

    filtered.forEach(r => {
      const createdAt = new Date(r.createdAt).getTime();
      if (Number.isFinite(createdAt)) {
        const dayName = formatSqShortDay(new Date(createdAt));
        if (tDataMap[dayName]) tDataMap[dayName].new++;
      }
      if (isResolvedStatus(r.status) && r.updatedAt) {
        const resolvedAt = new Date(r.updatedAt).getTime();
        if (Number.isFinite(resolvedAt)) {
          const dayName = formatSqShortDay(new Date(resolvedAt));
          if (tDataMap[dayName]) tDataMap[dayName].resolved++;
        }
      }
    });

    const tData = Object.entries(tDataMap).map(([date, counts]) => ({
      date,
      'Raportime të Reja': counts.new,
      'Të Zgjidhura': counts.resolved,
    }));

    let cumNew = 0;
    let cumRes = 0;
    const cumData = tData.map(point => {
      cumNew += point['Raportime të Reja'];
      cumRes += point['Të Zgjidhura'];
      return {
        date: point.date,
        'Raportime të Reja': cumNew,
        'Të Zgjidhura': cumRes,
      };
    });

    const statusBreakdown = [
      { name: dt('Të zgjidhura'), value: resolvedR },
      { name: dt('Në trajtim'), value: inProgressR },
      { name: dt('Në shqyrtim'), value: pendingR },
      ...(overdueR > 0 ? [{ name: dt('Jashtë afatit'), value: overdueR }] : []),
    ];

    const urgencyBreakdown = [
      { name: dt('Kritike'), value: filtered.filter(r => r.urgency === 'Kritike').length },
      { name: dt('E lartë'), value: filtered.filter(r => r.urgency === 'E lartë').length },
      { name: dt('Mesatare'), value: filtered.filter(r => r.urgency === 'Mesatare').length },
      { name: dt('E ulët'), value: filtered.filter(r => r.urgency === 'E ulët').length },
    ];

    const weekdayNames = [dt('Hënë'), dt('Martë'), dt('Mërkurë'), dt('Enjte'), dt('Premte'), dt('Shtunë'), dt('Diel')];
    const weekdayCounts = weekdayNames.map(name => ({ name, value: 0 }));
    const daypartBuckets = [
      { name: dt('Mëngjes (06–12)'), value: 0 },
      { name: dt('Mesditë (12–17)'), value: 0 },
      { name: dt('Mbrëmje (17–22)'), value: 0 },
      { name: dt('Natë (22–06)'), value: 0 },
    ];

    filtered.forEach(report => {
      const createdAt = new Date(report.createdAt);
      if (!Number.isFinite(createdAt.getTime())) return;
      const mondayFirstIndex = (createdAt.getDay() + 6) % 7;
      weekdayCounts[mondayFirstIndex].value++;
      const hour = createdAt.getHours();
      if (hour >= 6 && hour < 12) daypartBuckets[0].value++;
      else if (hour >= 12 && hour < 17) daypartBuckets[1].value++;
      else if (hour >= 17 && hour < 22) daypartBuckets[2].value++;
      else daypartBuckets[3].value++;
    });

    // Stacked bar matrix for top active municipalities
    const topActiveMunis = [...allMuniRows].filter(m => m.total > 0).sort((a, b) => b.total - a.total).slice(0, 7);
    const catByMuniData = topActiveMunis.map(m => {
      const dataObj: Record<string, string | number> = { name: m.municipality };
      catData.slice(0, 6).forEach(category => {
        dataObj[category.topicValue] = m.categoryCounts[category.topicValue] || 0;
      });
      return dataObj;
    });

    const resRate = totalR > 0 ? Math.round((resolvedR / totalR) * 100) : 0;
    const contributors = new Set(filtered.map(report => report.authorId).filter(Boolean)).size;
    const activeMuniCount = allMuniRows.filter(m => m.total > 0).length;

    const today = new Date().toLocaleDateString('sq-AL', { day: 'numeric', month: 'long', year: 'numeric' });
    const topMuni = topActiveMunis[0];
    const topCat = catData[0];
    const aiText = totalR > 0
      ? `Sintezë Analitike · ${today}: Në këtë dritare monitorimi përfshihen ${totalR.toLocaleString('sq-AL')} raportime qytetare me shkallë zgjidhjeje ${resRate}%${avgResolutionDaysNum !== null ? ` dhe kohë mesatare trajtimi ${avgResolutionDaysNum.toFixed(1)} ditë` : ''}. ${topMuni ? `Vëllimin më të lartë e regjistron ${topMuni.municipality} (${topMuni.total} raste, ${topMuni.rate}% të zgjidhura)` : ''}${topCat ? `, ndërsa sektori me peshën kryesore është “${topCat.name}” (${topCat.share}% e totalit).` : '.'}`
      : 'Nuk u gjetën raportime që përputhen me filtrat aktualë. Zgjeroni periudhën kohore ose hiqni njërin nga filtrat për të analizuar të dhënat.';

    return {
      stats: {
        totalReports: totalR,
        resolvedReports: resolvedR,
        inProgressReports: inProgressR,
        pendingReports: pendingR,
        overdueReports: overdueR,
        rate: resRate,
        urgentReports: urgentR,
        urgentResolvedReports: urgentResolvedR,
        urgentResolutionRate,
        avgDays: avgResolutionDaysNum !== null ? `${avgResolutionDaysNum.toFixed(1)} ${dt('ditë')}` : 'N/A',
        medianDays: medianResolutionDaysNum !== null ? `${medianResolutionDaysNum.toFixed(1)} ${dt('ditë')}` : 'N/A',
        contributors,
        activeMuniCount,
        withMediaReports: withMediaR,
        mediaRate: totalR > 0 ? Math.round((withMediaR / totalR) * 100) : 0,
        assignedReports: assignedR,
        assignedRate: totalR > 0 ? Math.round((assignedR / totalR) * 100) : 0,
        totalUpvotes,
        totalComments,
      },
      filteredReports: filtered,
      categoryData: catData,
      timelineData: tData,
      cumulativeTimelineData: cumData,
      municipalityStats: mStats,
      allMunicipalitiesMap: fullMuniCompareMap,
      categoryByMunicipality: catByMuniData,
      statusData: statusBreakdown,
      urgencyData: urgencyBreakdown,
      weekdayData: weekdayCounts,
      daypartData: daypartBuckets,
      comparison: {
        previousTotal,
        change: reportChange,
        periodDays,
      },
      dataCoverage: {
        municipality: totalR > 0 ? Math.round((filtered.filter(r => Boolean(r.location?.municipality)).length / totalR) * 100) : 0,
        gps: totalR > 0 ? Math.round((withGpsR / totalR) * 100) : 0,
        media: totalR > 0 ? Math.round((withMediaR / totalR) * 100) : 0,
        assigned: totalR > 0 ? Math.round((assignedR / totalR) * 100) : 0,
      },
      aiInsight: aiText,
    };
  }, [storeReports, selectedMunicipality, selectedCategory, selectedUrgency, selectedStatus, timeRange, showAll38Municipalities]);

  // Filtered & sorted municipal leaderboard (accent-insensitive)
  const sortedMunicipalities = useMemo(() => {
    const q = normalizeSearch(muniSearch);
    return [...municipalityStats]
      .filter(m => !q || normalizeSearch(m.municipality).includes(q) || normalizeSearch(m.topCategory).includes(q))
      .sort((a, b) => {
        if (muniSort === 'rate') return b.rate - a.rate || b.total - a.total;
        if (muniSort === 'urgent') return b.urgent - a.urgent || b.total - a.total;
        if (muniSort === 'speed') {
          const sa = a.avgDaysNum ?? Number.POSITIVE_INFINITY;
          const sb = b.avgDaysNum ?? Number.POSITIVE_INFINITY;
          return sa - sb || b.rate - a.rate;
        }
        return b.total - a.total || b.rate - a.rate;
      });
  }, [municipalityStats, muniSearch, muniSort]);

  const compareRowA = allMunicipalitiesMap.get(compareMuniA);
  const compareRowB = allMunicipalitiesMap.get(compareMuniB);

  // Open Data Exports (CSV & JSON)
  const handleExportCsv = () => {
    const rows: unknown[][] = [
      ['Zëri i Qytetarëve — Observatori i Statistikave & Performancës Komunale'],
      ['Gjeneruar më', new Date().toLocaleString('sq-AL')],
      ['Komuna në filtër', selectedMunicipality],
      ['Kategoria', selectedCategory === 'Të gjitha' ? 'Të gjitha' : getReportTopicValueLabel(selectedCategory)],
      ['Urgjenca', selectedUrgency],
      ['Periudha', timeRange],
      [],
      ['TREGUESIT KRYESORË', 'VLERA'],
      ['Gjithsej Raportime', stats.totalReports],
      ['Të Zgjidhura', stats.resolvedReports],
      ['Në Trajtim Aktiv', stats.inProgressReports],
      ['Në Shqyrtim', stats.pendingReports],
      ['Urgjente & Kritike', stats.urgentReports],
      ['Shkalla e Zgjidhjes (%)', stats.rate],
      ['Koha Mesatare e Zgjidhjes', stats.avgDays],
      ['Mediana e Zgjidhjes', stats.medianDays],
      ['Me Dëshmi Foto/Video (%)', stats.mediaRate],
      ['Me Përgjegjës të Caktuar (%)', stats.assignedRate],
      ['Kontribuues Unikë', stats.contributors],
      [],
      ['PASQYRA SIPAS KOMUNAVE'],
      ['Komuna', 'Gjithsej Raportime', 'Të Zgjidhura', 'Në Trajtim', 'Në Shqyrtim', 'Urgjente', 'Efikasiteti (%)', 'Koha Mesatare (Ditë)', 'Dëshmi Media (%)', 'Sektori Dominues'],
      ...sortedMunicipalities.map(m => [
        m.municipality,
        m.total,
        m.resolved,
        m.inProgress,
        m.pending,
        m.urgent,
        m.rate,
        m.avgDays,
        m.mediaRate,
        m.topCategory,
      ]),
      [],
      ['PASQYRA SIPAS SEKTORËVE'],
      ['Sektori / Kategoria', 'Raportime', 'Pesha (%)', 'Të Zgjidhura', 'Efikasiteti (%)', 'Urgjente', 'Koha Mesatare (Ditë)'],
      ...categoryData.map(c => [c.name, c.value, c.share, c.resolved, c.rate, c.urgent, c.avgDays]),
    ];

    const csvContent = `\uFEFF${rows.map(r => r.map(csvSafeCell).join(',')).join('\r\n')}\r\n`;
    const url = URL.createObjectURL(new Blob([csvContent], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `Zeri-Statistikat-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success(dt('Tabela statistikore CSV u shkarkua me sukses.'));
  };

  const handleExportJson = () => {
    const payload = {
      platform: 'Zëri Qytetarëve (zeriqytetarve.com)',
      generatedAt: new Date().toISOString(),
      filters: {
        municipality: selectedMunicipality,
        category: selectedCategory,
        urgency: selectedUrgency,
        status: selectedStatus,
        timeRange,
      },
      summary: stats,
      dataCoverage,
      serverOfficialSummary: serverTelemetry?.summary ?? null,
      byCategory: categoryData,
      byMunicipality: sortedMunicipalities.map(({ categoryCounts: _ignored, ...rest }) => rest),
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `Zeri-OpenData-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success(dt('Paketa Open Data (JSON) u shkarkua me sukses.'));
  };

  // Dossier selection & offline HTML/PDF generator
  const selectableReports = useMemo(() => {
    const query = reportSearch.trim().toLocaleLowerCase('sq-AL');
    return filteredReports
      .filter(report =>
        (dossierMunicipality === 'Të gjitha' ||
          scopeKey(report.location?.municipality || '') === scopeKey(dossierMunicipality)) &&
        (dossierCategory === 'Të gjitha' || getReportTopicValue(report) === dossierCategory)
      )
      .filter(report => !query || [
        report.title,
        report.description,
        report.category,
        getReportTopicValueLabel(getReportTopicValue(report)),
        report.location?.municipality,
        report.location?.address,
        report.trackingId,
      ].some(value => value?.toLocaleLowerCase('sq-AL').includes(query)))
      .sort((first, second) => new Date(second.createdAt).getTime() - new Date(first.createdAt).getTime());
  }, [filteredReports, dossierMunicipality, dossierCategory, reportSearch]);

  const selectedReports = useMemo(() => {
    const selectedIds = new Set(selectedReportIds);
    return selectableReports.filter(report => selectedIds.has(report.id));
  }, [selectableReports, selectedReportIds]);

  useEffect(() => {
    const visibleIds = new Set(selectableReports.map(report => report.id));
    setSelectedReportIds(current => current.filter(id => visibleIds.has(id)));
  }, [selectableReports]);

  const toggleReportSelection = (reportId: string) => {
    setSelectedReportIds(current => current.includes(reportId)
      ? current.filter(id => id !== reportId)
      : [...current, reportId]);
  };

  const toggleVisibleReports = () => {
    const visibleIds = selectableReports.map(report => report.id);
    const allVisibleSelected = visibleIds.length > 0 && visibleIds.every(id => selectedReportIds.includes(id));
    setSelectedReportIds(current => allVisibleSelected
      ? current.filter(id => !visibleIds.includes(id))
      : Array.from(new Set([...current, ...visibleIds])));
  };

  const handleDownloadSelectedReports = async () => {
    if (selectedReports.length === 0) {
      toast.error(dt('Zgjidh së paku një raportim për dosjen.'));
      return;
    }

    setIsExporting(true);
    try {
      let mediaFailures = 0;
      const reportSections = await Promise.all(selectedReports.map(async report => {
        const attachments = await Promise.all(getReportAttachments(report).map(async attachment => {
          try {
            const embeddedUrl = await embedMedia(attachment.url);
            const mediaElement = attachment.type === 'video'
              ? `<video controls preload="metadata" src="${escapeHtml(embeddedUrl)}"></video>`
              : `<img loading="lazy" src="${escapeHtml(embeddedUrl)}" alt="${escapeHtml(attachment.label)}">`;
            return `<figure>${mediaElement}<figcaption>${escapeHtml(attachment.label)}</figcaption></figure>`;
          } catch (error) {
            mediaFailures += 1;
            console.error(`Media e raportimit ${report.trackingId || report.id} nuk u përfshi në dosje:`, error);
            return `<figure class="unavailable"><a href="${escapeHtml(attachment.url)}" target="_blank" rel="noopener noreferrer">Hap ${escapeHtml(attachment.label)}</a><figcaption>Nuk mund të përfshihej në skedarin offline; hape lidhjen me internet.</figcaption></figure>`;
          }
        }));

        const status = report.status || 'E panjohur';
        const location = [report.location?.municipality, report.location?.address].filter(Boolean).join(' · ') || 'Pa vendndodhje';
        const timeline = (report.timeline || []).map(event =>
          `<li><strong>${escapeHtml(event.status)}</strong><span>${escapeHtml(formatReportDate(event.date))}</span>${event.comment ? `<p>${escapeHtml(event.comment)}</p>` : ''}</li>`
        ).join('');
        const meta = [
          ['Track ID', report.trackingId || report.id],
          ['Statusi', status],
          ['Urgjenca', report.urgency],
          ['Tema', getReportTopic(report) ? `${getReportTopic(report)?.icon} ${getReportTopic(report)?.label}` : 'Pa temë të klasifikuar'],
          ['Sektori / institucioni', report.category],
          ['Komuna / adresa', location],
          ['Raportuar më', formatReportDate(report.createdAt)],
          ['Përditësuar më', formatReportDate(report.updatedAt)],
          ['Institucioni përgjegjës', report.responsibleInstitution || 'Nuk është caktuar'],
          ['Zyra përgjegjëse', report.responsibleOffice || report.assignedTo || 'Nuk është caktuar'],
          ['Afati i përgjigjes', formatReportDate(report.responseDueAt)],
          ['Përgjegjësia', report.accountabilityStatus || 'Pa status të veçantë'],
          ['Pëlqime / komente', `${report.upvotes || 0} / ${report.commentsCount || 0}`],
          ['Raportuesi', report.isAnonymous ? 'Anonim' : report.authorName || 'Pa emër publik'],
          ['Identifikuesi i regjistrimit', report.id],
          ['Vlerësimi automatik', report.aiSeverity || 'Nuk ka vlerësim'],
          ['Etiketat', report.aiTags?.join(', ') || 'Nuk ka etiketa'],
        ].map(([label, value]) => `<div class="meta"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('');

        return `<article class="report">
          <header><p class="eyebrow">DOSJE RAPORTIMI · ZËRI QYTETARËVE</p><h2>${escapeHtml(report.title || 'Raportim pa titull')}</h2><p class="summary">${escapeHtml(report.aiSummary || '')}</p></header>
          <dl class="metadata">${meta}</dl>
          <section><h3>Përshkrimi i plotë</h3><p class="description">${escapeHtml(report.description || 'Nuk ka përshkrim.')}</p></section>
          ${attachments.length ? `<section><h3>Fotot dhe videot (${attachments.length})</h3><div class="media">${attachments.join('')}</div></section>` : '<section><h3>Fotot dhe videot</h3><p class="muted">Nuk ka media të bashkëngjitura.</p></section>'}
          ${timeline ? `<section><h3>Historiku i raportimit</h3><ol class="timeline">${timeline}</ol></section>` : ''}
        </article>`;
      }));

      const generatedAt = new Date().toLocaleString('sq-AL');
      const html = `<!doctype html><html lang="sq"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: https:; media-src data: https:; style-src 'unsafe-inline';"><title>Dosja e raportimeve · Zëri Qytetarëve</title>
        <style>
          :root{font-family:Arial,Helvetica,sans-serif;color:#172033;background:#eef3f8}*{box-sizing:border-box}body{margin:0;padding:32px}.page{max-width:1000px;margin:auto}.brand{padding:30px;border-radius:20px;background:#0f2a44;color:#fff}.brand h1{margin:0 0 8px;font-size:30px}.brand p{margin:0;color:#cbd5e1}.report{margin:24px 0;padding:28px;border:1px solid #d9e2ec;border-radius:18px;background:#fff;break-inside:avoid}.eyebrow{font-size:11px;font-weight:bold;letter-spacing:.15em;color:#2563eb}.report h2{margin:8px 0 18px;font-size:25px}.summary{color:#475569}.metadata{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:20px 0}.meta{padding:12px;border:1px solid #e2e8f0;border-radius:10px}.meta dt{font-size:10px;font-weight:bold;text-transform:uppercase;color:#64748b}.meta dd{margin:5px 0 0;overflow-wrap:anywhere;font-size:13px;font-weight:600}.report section{margin-top:22px}.report h3{margin:0 0 10px;font-size:16px}.description{white-space:pre-wrap;line-height:1.65}.media{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px}.media figure{margin:0;padding:10px;border:1px solid #e2e8f0;border-radius:12px}.media img,.media video{display:block;width:100%;max-height:480px;object-fit:contain;background:#0f172a;border-radius:8px}.media figcaption{margin-top:8px;font-size:12px;color:#475569}.unavailable{background:#fff7ed}.timeline{padding-left:22px}.timeline li{margin:12px 0;padding-left:4px}.timeline li span{margin-left:10px;color:#64748b;font-size:12px}.muted,footer{color:#64748b}.report footer{margin-top:20px;border-top:1px solid #e2e8f0;padding-top:12px;font-size:11px}@media(max-width:620px){body{padding:12px}.report{padding:18px}.metadata{grid-template-columns:1fr}.brand h1{font-size:24px}}@media print{body{padding:0;background:#fff}.brand,.report{border-radius:0}.report{margin:0 0 16px;box-shadow:none}.report header,.report section{break-inside:avoid}a{color:#1d4ed8}}
        </style></head><body><main class="page"><header class="brand"><h1>Dosja e raportimeve</h1><p>Zëri Qytetarëve · ${selectedReports.length} raportim(e) · Gjeneruar më ${escapeHtml(generatedAt)}</p><p>Dokument për informim dhe përcjellje. Informacioni pasqyron të dhënat e dukshme në platformë në momentin e shkarkimit.</p></header>
        ${reportSections.join('')}<footer>Gjeneruar nga Zëri Qytetarëve · Në shfletues, përdor Printo → Ruaj si PDF për kopje PDF.</footer></main></body></html>`;
      const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `Zeri-Qytetareve-Dosje-Raportimesh-${new Date().toISOString().slice(0, 10)}.html`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success(mediaFailures
        ? `Dosja u shkarkua; ${mediaFailures} media nuk u përfshi offline dhe ka lidhje për t’u hapur.`
        : `Dosja e ${selectedReports.length} raportimeve u shkarkua me tekst dhe media.`);
    } catch (error) {
      console.error('Dosja e raportimeve nuk u shkarkua:', error);
      toast.error(error instanceof Error ? `Shkarkimi dështoi: ${error.message}` : 'Dosja nuk u shkarkua.');
    } finally {
      setIsExporting(false);
    }
  };

  const showTrends = activeSection === 'all' || activeSection === 'trends';
  const showOperations = activeSection === 'all' || activeSection === 'operations';
  const showMunicipalities = activeSection === 'all' || activeSection === 'municipalities';
  const showDossier = activeSection === 'all' || activeSection === 'dossier';

  const activeTrendSeries = trendMode === 'cumulative' ? cumulativeTimelineData : timelineData;
  const maxServerMonth = Math.max(1, ...(serverTelemetry?.monthly.map(m => m.received) ?? [1]));

  return (
    <div className="page-shell w-full bg-(--color-page) min-h-screen pb-20 font-sans text-[var(--color-text)] dark:text-slate-100 transition-colors print:bg-white print:pb-4 print:text-slate-950">
      <div className="mx-auto max-w-[1480px] px-4 py-5 sm:px-6 md:py-8 lg:px-8">

        {/* 1. EXECUTIVE HERO */}
        <div className="mb-6">
          <AuraHero
            visual={<AuraOrbit core={Activity} />}
            tone="teal"
            live
            eyebrow={dt('Observatori Kombëtar i të Dhënave Qytetare')}
            icon={Activity}
            title={dt('Statistikat & Analitika Ekzekutive')}
            subtitle={dt('Monitorim shumë-dimensional i raportimeve, efikasitetit komunal, shpejtësisë së zgjidhjes dhe cilësisë së dëshmive në të gjitha 38 komunat e Republikës së Kosovës.')}
            aside={
              <AuraStats
                items={[
                  { value: selectedMunicipality === 'Të gjitha' ? '38' : '1', label: dt('Komuna në fokus') },
                  { value: stats.totalReports > 0 ? `${stats.rate}%` : '≤ 72h', label: stats.totalReports > 0 ? dt('Efikasiteti aktual') : 'Standardi SLA' },
                  { value: 'CSV · JSON', label: 'Të Dhëna të Hapura' },
                ]}
              />
            }
            actions={
              <>
                <Link
                  to="/transparenca"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-white/15 px-3.5 py-2 text-xs font-black text-white backdrop-blur transition hover:bg-white/25"
                >
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  {dt('Qendra e Transparencës')}
                </Link>
                <Link
                  to={selectedMunicipality !== 'Të gjitha' ? `/harta?municipality=${encodeURIComponent(selectedMunicipality)}` : '/harta'}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/20 bg-slate-950/25 px-3.5 py-2 text-xs font-bold text-white backdrop-blur transition hover:bg-slate-950/40"
                >
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  {dt('Shiko në Hartë')}
                </Link>
              </>
            }
          />
        </div>

        {/* 2. SECTION VIEW TABS + EXPORT ACTION BAR */}
        <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-2.5 shadow-sm dark:border-white/10 dark:bg-slate-900 xl:flex-row xl:items-center xl:justify-between print:hidden">
          <nav
            aria-label={dt('Seksionet analitike')}
            className="hide-scrollbar flex items-center gap-1 overflow-x-auto rounded-xl bg-slate-100/90 p-1 dark:bg-slate-800/80"
          >
            {([
              ['all', 'Pamja e Plotë', Layers],
              ['trends', 'Trendet', BarChart3],
              ['municipalities', '38 Komunat', Scale],
              ['operations', 'Operacionet', Clock],
              ['dossier', 'Dosja & Open Data', FileText],
            ] as const).map(([id, label, Icon]) => {
              const active = activeSection === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveSection(id)}
                  aria-pressed={active}
                  className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-extrabold transition ${
                    active
                      ? 'bg-blue-700 text-white shadow-sm dark:bg-blue-500'
                      : 'text-slate-700 hover:bg-white/80 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-700/80 dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {dt(label)}
                </button>
              );
            })}
          </nav>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-800 transition hover:border-emerald-300 hover:bg-emerald-50/60 active:scale-95 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              {dt('Eksporto CSV')}
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-800 transition hover:border-blue-300 hover:bg-blue-50/60 active:scale-95 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Braces className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              {dt('Open Data JSON')}
            </button>
            <button
              type="button"
              onClick={async () => {
                const summaryText = [
                  `Zëri Qytetarëve — Përmbledhje Statistikore (${selectedMunicipality})`,
                  `Data: ${new Date().toLocaleDateString('sq-AL')}`,
                  `• Gjithsej raportime: ${stats.totalReports}`,
                  `• Të zgjidhura: ${stats.resolvedReports} (${stats.rate}%)`,
                  `• Në trajtim aktiv: ${stats.inProgressReports} | Në shqyrtim: ${stats.pendingReports}`,
                  `• Koha mesatare e trajtimit: ${stats.avgDays} (Mediana: ${stats.medianDays})`,
                  `• Komuna aktive: ${stats.activeMuniCount}/38`,
                  `Burimi i hapur: ${window.location.origin}/statistikat`,
                ].join('\n');
                try {
                  await navigator.clipboard.writeText(summaryText);
                  setCopiedSummary(true);
                  toast.success('Përmbledhja zyrtare u kopjua në clipboard.');
                  window.setTimeout(() => setCopiedSummary(false), 2400);
                } catch {
                  toast.error('Nuk u kopjua automatikisht. Provoni eksportin CSV/JSON.');
                }
              }}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-800 transition hover:border-slate-300 hover:bg-slate-100 active:scale-95 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {copiedSummary ? (
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              )}
              <span>{copiedSummary ? 'U kopjua' : 'Kopjo Përmbledhjen'}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-xs font-black text-white transition hover:bg-blue-700 active:scale-95 dark:bg-white dark:text-slate-900 dark:hover:bg-blue-50"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              {dt('Printo / PDF')}
            </button>
          </div>
        </div>

        {/* Focused View Header when user switches away from Pamja e Plotë so the ENTIRE page swaps immediately */}
        {activeSection !== 'all' && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200/80 bg-blue-50/60 px-4 py-3 dark:border-blue-500/25 dark:bg-blue-950/30 print:hidden">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-black text-white">
                {activeSection === 'trends'
                  ? 'Trendet & Grafikat'
                  : activeSection === 'municipalities'
                    ? 'Renditja e 38 Komunave'
                    : activeSection === 'operations'
                      ? 'Operacionet & SLA'
                      : 'Dosja Offline & Open Data'}
              </span>
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                {selectedMunicipality === 'Të gjitha' ? 'Gjithë Kosova (38 komuna)' : selectedMunicipality} · {stats.totalReports} raportime
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Komuna"
                value={selectedMunicipality}
                onChange={(e) => {
                  const value = e.target.value;
                  setSelectedMunicipality(value);
                  setUserMunicipality(value === 'Të gjitha' ? ALL_SCOPE : value);
                }}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-900 dark:border-white/15 dark:bg-slate-900 dark:text-white"
              >
                <option value="Të gjitha">Të Gjitha Komunat</option>
                {KOSOVO_MUNICIPALITIES.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setActiveSection('all')}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-slate-900 dark:text-slate-200"
              >
                ← Pamja e Plotë
              </button>
            </div>
          </div>
        )}

        {/* 2B. TRANSPARENCY & METHODOLOGY BAR (Only on Pamja e Plotë & Dosja) */}
        {(activeSection === 'all' || activeSection === 'dossier') && (
        <div className="mb-5 overflow-hidden rounded-[22px] border border-slate-200/80 bg-white/95 shadow-[0_1px_3px_rgba(15,23,42,0.04)] dark:border-white/10 dark:bg-slate-900/90 print:hidden">
          <button
            type="button"
            onClick={() => setShowMethodology((prev) => !prev)}
            aria-expanded={showMethodology}
            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-slate-50/80 sm:px-5 dark:hover:bg-white/[0.03]"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-cyan-300">
                <Info className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-black text-slate-900 dark:text-white">
                  Transparencë e Plotë Metodologjike · Të Dhëna të Hapura (Open Data)
                </p>
                <p className="truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Kliko për të parë formulat e sakta të llogaritjes dhe garancinë e privatësisë në çdo eksport CSV/JSON/PDF.
                </p>
              </div>
            </div>
            <span className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-bold text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200">
              {showMethodology ? 'Fshih formulat' : 'Shiko formulat'}
            </span>
          </button>

          {showMethodology && (
            <div className="grid grid-cols-1 gap-3 border-t border-slate-100 bg-slate-50/60 p-4 sm:grid-cols-3 sm:p-5 dark:border-white/10 dark:bg-white/[0.02]">
              <div className="rounded-2xl border border-slate-200/75 bg-white p-3.5 dark:border-white/10 dark:bg-slate-900">
                <p className="text-[11px] font-black uppercase tracking-wider text-blue-700 dark:text-cyan-300">
                  1. Shkalla e Zgjidhjes (%)
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  Llogaritet si raporti i rasteve me status <strong>Të Zgjidhura / Mbyllura</strong> ndaj totalit të raportimeve publike të verifikuara në filtrin aktiv.
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200/75 bg-white p-3.5 dark:border-white/10 dark:bg-slate-900">
                <p className="text-[11px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  2. Koha Mesatare & Mediana
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  Matet saktësisht në ditë nga momenti i regjistrimit të raportit deri në datën e konfirmimit të zgjidhjes nga komuna ose administratori.
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200/75 bg-white p-3.5 dark:border-white/10 dark:bg-slate-900">
                <p className="text-[11px] font-black uppercase tracking-wider text-slate-800 dark:text-slate-200">
                  3. Privatësia në Eksporte
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  Skedarët CSV, JSON dhe PDF nuk përmbajnë kurrë email, telefon, IP apo metadata GPS personale (EXIF) të sinjalizuesve.
                </p>
              </div>
            </div>
          )}
        </div>
        )}

        {/* 3. MULTI-DIMENSIONAL FILTER COMMAND BAR + SYNTHESIS + KPIs (Only on Pamja e Plotë so other tabs swap the whole screen!) */}
        {activeSection === 'all' && (
        <>
        <div className="au-tile relative mb-6 p-4 sm:p-5 print:hidden">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label htmlFor="stats-municipality" className="mb-1.5 block text-xs font-black uppercase tracking-widest text-slate-600 dark:text-slate-400">
                {dt('Filtro Komunën')}
              </label>
              <div className="relative">
                <select
                  id="stats-municipality"
                  value={selectedMunicipality}
                  onChange={e => {
                    const value = e.target.value;
                    setSelectedMunicipality(value);
                    setUserMunicipality(value === 'Të gjitha' ? ALL_SCOPE : value);
                  }}
                  className="w-full appearance-none rounded-2xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 pr-9 text-xs font-bold text-slate-900 shadow-xs outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-white/10 dark:bg-slate-900 dark:text-white"
                >
                  <option value="Të gjitha">{dt('Të Gjitha Komunat (Kosovë)')}</option>
                  {KOSOVO_MUNICIPALITIES.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
                <MapPin className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-slate-400" />
              </div>
            </div>

            <div>
              <label htmlFor="stats-category" className="mb-1.5 block text-xs font-black uppercase tracking-widest text-slate-600 dark:text-slate-400">
                {dt('Kategoria e Problemit')}
              </label>
              <div className="relative">
                <select
                  id="stats-category"
                  value={selectedCategory}
                  onChange={e => setSelectedCategory(e.target.value)}
                  className="w-full appearance-none rounded-2xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 pr-9 text-xs font-bold text-slate-900 shadow-xs outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-white/10 dark:bg-slate-900 dark:text-white"
                >
                  {CATEGORIES.map(c => (
                    <option key={c} value={c}>{c === 'Të gjitha' ? dt('Të gjitha kategoritë') : getReportTopicValueLabel(c)}</option>
                  ))}
                </select>
                <Filter className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-slate-400" />
              </div>
            </div>

            <div>
              <label htmlFor="stats-urgency" className="mb-1.5 block text-xs font-black uppercase tracking-widest text-slate-600 dark:text-slate-400">
                {dt('Niveli i Urgjencës')}
              </label>
              <div className="relative">
                <select
                  id="stats-urgency"
                  value={selectedUrgency}
                  onChange={e => setSelectedUrgency(e.target.value)}
                  className="w-full appearance-none rounded-2xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 pr-9 text-xs font-bold text-slate-900 shadow-xs outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-white/10 dark:bg-slate-900 dark:text-white"
                >
                  <option value="Të gjitha">{dt('Të gjitha urgjencat')}</option>
                  <option value="Kritike">{dt('Kritike')}</option>
                  <option value="E lartë">{dt('E lartë')}</option>
                  <option value="Mesatare">{dt('Mesatare')}</option>
                  <option value="E ulët">{dt('E ulët')}</option>
                </select>
                <AlertCircle className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-slate-400" />
              </div>
            </div>

            <div>
              <label htmlFor="stats-status" className="mb-1.5 block text-xs font-black uppercase tracking-widest text-slate-600 dark:text-slate-400">
                {dt('Faza e Trajtimit')}
              </label>
              <div className="relative">
                <select
                  id="stats-status"
                  value={selectedStatus}
                  onChange={e => setSelectedStatus(e.target.value)}
                  className="w-full appearance-none rounded-2xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 pr-9 text-xs font-bold text-slate-900 shadow-xs outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-white/10 dark:bg-slate-900 dark:text-white"
                >
                  <option value="Të gjitha">{dt('Të gjitha statuset')}</option>
                  <option value="Resolved">{dt('Të zgjidhura')}</option>
                  <option value="In Progress">{dt('Në trajtim aktiv')}</option>
                  <option value="Pending Review">{dt('Në shqyrtim')}</option>
                </select>
                <CheckCircle2 className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-slate-400" />
              </div>
            </div>

            <div>
              <label htmlFor="stats-period" className="mb-1.5 block text-xs font-black uppercase tracking-widest text-slate-600 dark:text-slate-400">
                {dt('Periudha Kohore')}
              </label>
              <div className="relative">
                <select
                  id="stats-period"
                  value={timeRange}
                  onChange={e => setTimeRange(e.target.value)}
                  className="w-full appearance-none rounded-2xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 pr-9 text-xs font-bold text-slate-900 shadow-xs outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-white/10 dark:bg-slate-900 dark:text-white"
                >
                  <option value="all">{dt('E gjithë koha')}</option>
                  <option value="7d">{dt('7 Ditët e Fundit')}</option>
                  <option value="30d">{dt('30 Ditët e Fundit')}</option>
                  <option value="90d">{dt('3 Muajt e Fundit')}</option>
                  <option value="365d">{dt('12 Muajt e Fundit')}</option>
                </select>
                <Clock className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-slate-400" />
              </div>
            </div>
          </div>

          {hasActiveFilters && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-3 dark:border-white/10">
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <span>{dt('Filtra aktivë:')}</span>
                {selectedMunicipality !== 'Të gjitha' && (
                  <span className="rounded-full bg-blue-100 px-2.5 py-0.5 font-bold text-blue-800 dark:bg-blue-950/70 dark:text-blue-200">{selectedMunicipality}</span>
                )}
                {selectedCategory !== 'Të gjitha' && (
                  <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 font-bold text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-200">{getReportTopicValueLabel(selectedCategory)}</span>
                )}
                {selectedUrgency !== 'Të gjitha' && (
                  <span className="rounded-full bg-rose-100 px-2.5 py-0.5 font-bold text-rose-800 dark:bg-rose-950/70 dark:text-rose-200">{dt(selectedUrgency)}</span>
                )}
                {selectedStatus !== 'Të gjitha' && (
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-bold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200">{dt(selectedStatus)}</span>
                )}
                {timeRange !== 'all' && (
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-bold text-amber-900 dark:bg-amber-950/70 dark:text-amber-200">{timeRange}</span>
                )}
              </div>
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-black text-rose-700 transition hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/40"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                {dt('Rivendos të gjithë filtrat')}
              </button>
            </div>
          )}
        </div>

        <AdBanner
          position="top"
          slotIndex={0}
          slotLabel="Pozicioni 1 · Statistikat Krye"
          municipality={selectedMunicipality === 'Të gjitha' ? undefined : selectedMunicipality}
          className="mb-6 max-w-none print:hidden"
        />

        {/* 4. INTELLIGENCE SYNTHESIS & OFFICIAL SERVER TELEMETRY BANNER */}
        <div className="mb-7 overflow-hidden rounded-[2rem] border border-slate-200/85 bg-white p-5 shadow-[0_12px_36px_-18px_rgba(15,23,42,0.12)] sm:p-6 dark:border-white/10 dark:bg-slate-900">
          <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-xs">
                <BarChart3 className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <div className="mb-1.5 flex flex-wrap items-center gap-2">
                  <span className="text-xs font-black uppercase tracking-widest text-blue-700 dark:text-cyan-300">{dt('Sintezë Ekzekutive në Kohë Reale')}</span>
                  <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                    {stats.totalReports > 0 ? `${stats.activeMuniCount} ${dt('komuna me aktivitet')}` : '38 komuna në monitorim aktiv'}
                  </span>
                </div>
                <p className="max-w-4xl text-sm font-medium leading-relaxed text-slate-700 dark:text-slate-200">
                  {stats.totalReports > 0
                    ? aiInsight
                    : 'Observatori Kombëtar monitoron në kohë reale 38 komunat e Kosovës, 8 sektorët kryesorë publikë dhe Barometrin e Opinionit Qytetar. Çdo raportim i miratuar dhe çdo votë pasqyrohet menjëherë në pasqyrat më poshtë dhe në eksportet Open Data (CSV/JSON/PDF).'}
                </p>
              </div>
            </div>

            <div className="grid shrink-0 grid-cols-2 gap-2.5 sm:grid-cols-3 lg:w-auto">
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 text-center dark:border-white/10 dark:bg-slate-800/70">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {stats.totalReports > 0 ? dt('Raportime në pamje') : 'Komuna në Rrjet'}
                </p>
                <p className="mt-0.5 text-xl font-black tabular-nums text-slate-900 dark:text-white">
                  {stats.totalReports > 0 ? stats.totalReports.toLocaleString('sq-AL') : '38'}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 text-center dark:border-white/10 dark:bg-slate-800/70">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {stats.totalReports > 0 ? dt('Kontribuues') : 'Sektorë Publikë'}
                </p>
                <p className="mt-0.5 text-xl font-black tabular-nums text-blue-700 dark:text-cyan-300">
                  {stats.totalReports > 0 ? stats.contributors.toLocaleString('sq-AL') : '8'}
                </p>
              </div>
              <div className="col-span-2 rounded-2xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 text-center sm:col-span-1 dark:border-white/10 dark:bg-slate-800/70">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {stats.totalReports > 0 ? dt('Mbështetje komunitare') : 'Open Data'}
                </p>
                <p className="mt-0.5 text-xl font-black tabular-nums text-emerald-700 dark:text-emerald-400">
                  {stats.totalReports > 0
                    ? (stats.totalUpvotes + stats.totalComments).toLocaleString('sq-AL')
                    : 'CSV · JSON'}
                </p>
              </div>
            </div>
          </div>

          {serverTelemetry && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5 text-xs text-slate-600 dark:border-white/10 dark:text-slate-300">
              <div className="flex items-center gap-2">
                <Radio className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span className="font-bold text-emerald-700 dark:text-emerald-300">{dt('Regjistri Qendror Zyrtar (Server):')}</span>
                <span>
                  {serverTelemetry.summary.received.toLocaleString('sq-AL')} {dt('të regjistruara gjithsej')} ·{' '}
                  {serverTelemetry.summary.resolved.toLocaleString('sq-AL')} {dt('të zgjidhura')}
                  {serverTelemetry.summary.rates.acceptanceRate !== null && ` · ${dt('Pranimi')}: ${serverTelemetry.summary.rates.acceptanceRate}%`}
                  {serverTelemetry.resolutionTime.medianHours !== null && ` · ${dt('Mediana zyrtare')}: ${serverTelemetry.resolutionTime.medianHours >= 48 ? `${(serverTelemetry.resolutionTime.medianHours / 24).toFixed(1)} ${dt('ditë')}` : `${serverTelemetry.resolutionTime.medianHours} ${dt('orë')}`}`}
                </span>
              </div>
              <Link to="/transparenca" className="inline-flex items-center gap-1 font-bold text-blue-700 hover:underline dark:text-cyan-300">
                {dt('Verifiko metodologjinë')} <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>
          )}
        </div>

        {/* 5. EXECUTIVE KPI CARDS — Adaptive: 8 Full KPIs when reports > 0, or 4 High-Signal Readiness Cards + Live Barometer & SLA Matrix when 0 */}
        {stats.totalReports > 0 ? (
        <div className="mb-8 grid grid-cols-2 gap-3.5 md:grid-cols-4 md:gap-5">
          {[
            {
              label: dt('Gjithsej Raportime'),
              value: stats.totalReports.toLocaleString('sq-AL'),
              note: comparison.periodDays
                ? comparison.change === null
                  ? dt('Periudhë e re raportuese')
                  : `${comparison.change > 0 ? '+' : ''}${comparison.change}% ${dt('ndaj periudhës paraprake')}`
                : dt('Në datasetin aktual të filtruar'),
              icon: FileText,
              color: 'text-blue-700 dark:text-blue-300',
              badgeBg: 'bg-blue-50 dark:bg-blue-950/60 border-blue-100 dark:border-blue-800/40',
              barPct: 100,
              barColor: 'bg-blue-600',
            },
            {
              label: dt('Të Zgjidhura'),
              value: stats.resolvedReports.toLocaleString('sq-AL'),
              note: `${stats.rate}% ${dt('e rasteve në këtë pamje')}`,
              icon: CheckCircle2,
              color: 'text-emerald-700 dark:text-emerald-300',
              badgeBg: 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-100 dark:border-emerald-800/40',
              barPct: stats.rate,
              barColor: 'bg-emerald-500',
            },
            {
              label: dt('Në Trajtim Aktiv'),
              value: stats.inProgressReports.toLocaleString('sq-AL'),
              note: `${stats.pendingReports.toLocaleString('sq-AL')} ${dt('presin shqyrtimin fillestar')}`,
              icon: Activity,
              color: 'text-amber-700 dark:text-amber-300',
              badgeBg: 'bg-amber-50 dark:bg-amber-950/60 border-amber-100 dark:border-amber-800/40',
              barPct: stats.totalReports > 0 ? Math.round((stats.inProgressReports / stats.totalReports) * 100) : 0,
              barColor: 'bg-amber-500',
            },
            {
              label: dt('Raste Urgjente & Kritike'),
              value: stats.urgentReports.toLocaleString('sq-AL'),
              note: stats.urgentReports > 0
                ? `${stats.urgentResolutionRate}% (${stats.urgentResolvedReports}) ${dt('të zgjidhura')}`
                : dt('Asnjë rast kritik aktiv'),
              icon: AlertCircle,
              color: 'text-rose-700 dark:text-rose-300',
              badgeBg: 'bg-rose-50 dark:bg-rose-950/60 border-rose-100 dark:border-rose-800/40',
              barPct: stats.urgentResolutionRate,
              barColor: 'bg-rose-500',
            },
            {
              label: dt('Shkalla e Efikasitetit'),
              value: `${stats.rate}%`,
              note: stats.rate >= 80 ? dt('Përmbush objektivin kombëtar (≥80%)') : dt('Objektivi i synuar komunal: 80%'),
              icon: TrendingUp,
              color: 'text-indigo-700 dark:text-indigo-300',
              badgeBg: 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-100 dark:border-indigo-800/40',
              barPct: stats.rate,
              barColor: 'bg-indigo-500',
            },
            {
              label: dt('Shpejtësia e Zgjidhjes'),
              value: stats.avgDays,
              note: `${dt('Mediana')}: ${stats.medianDays}`,
              icon: Clock,
              color: 'text-slate-800 dark:text-slate-200',
              badgeBg: 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-white/10',
              barPct: stats.avgDays === 'N/A' ? 0 : 75,
              barColor: 'bg-slate-600 dark:bg-slate-400',
            },
            {
              label: dt('Dëshmi Foto / Video'),
              value: `${stats.mediaRate}%`,
              note: `${stats.withMediaReports.toLocaleString('sq-AL')} ${dt('raportime të dokumentuara')}`,
              icon: Camera,
              color: 'text-cyan-700 dark:text-cyan-300',
              badgeBg: 'bg-cyan-50 dark:bg-cyan-950/60 border-cyan-100 dark:border-cyan-800/40',
              barPct: stats.mediaRate,
              barColor: 'bg-cyan-500',
            },
            {
              label: dt('Adresim Institucional'),
              value: `${stats.assignedRate}%`,
              note: comparison.periodDays
                ? `${dt('Krahasuar me')} ${comparison.previousTotal} ${dt('paraprake')}`
                : `${stats.assignedReports.toLocaleString('sq-AL')} ${dt('me drejtori përgjegjëse')}`,
              icon: comparison.change !== null && comparison.change < 0 ? ArrowDownRight : CheckSquare,
              color: 'text-blue-700 dark:text-sky-300',
              badgeBg: 'bg-blue-50 dark:bg-blue-950/60 border-blue-100 dark:border-blue-800/40',
              barPct: stats.assignedRate,
              barColor: 'bg-blue-600',
            },
          ].map((kpi, i) => (
            <motion.div
              key={kpi.label}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04 }}
              className="flex flex-col justify-between rounded-[1.5rem] border border-slate-200/80 bg-white p-4 shadow-xs transition-all hover:-translate-y-0.5 hover:shadow-md dark:border-white/10 dark:bg-slate-900 sm:p-5"
            >
              <div>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className={`inline-flex rounded-2xl border p-2.5 ${kpi.badgeBg} ${kpi.color}`}>
                    <kpi.icon className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
                  </div>
                </div>
                <p className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-400">{kpi.label}</p>
                <p className={`mt-1 text-2xl font-black tracking-tight tabular-nums title-serif sm:text-3xl ${kpi.color}`}>{kpi.value}</p>
              </div>
              <div className="mt-3">
                <div className="mb-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div className={`h-full rounded-full transition-all duration-500 ${kpi.barColor}`} style={{ width: `${Math.min(100, Math.max(0, kpi.barPct))}%` }} />
                </div>
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">{kpi.note}</p>
              </div>
            </motion.div>
          ))}
        </div>
        ) : (
        <div className="mb-8 space-y-6">
          {/* 4 High-Trust Live Readiness KPI Cards (Zero Empty 0/N/A Boxes) */}
          <div className="grid grid-cols-2 gap-3.5 md:grid-cols-4 md:gap-5">
            {[
              {
                label: 'Rrjeti Komunal Aktiv',
                value: selectedMunicipality === 'Të gjitha' ? '38 / 38' : selectedMunicipality,
                note: 'Të gjitha komunat me adresim institucional',
                icon: MapPin,
                tone: 'text-blue-700 bg-blue-50 border-blue-100 dark:text-blue-300 dark:bg-blue-950/60 dark:border-blue-800/40',
                bar: 'bg-blue-600',
              },
              {
                label: 'Standardi Kombëtar SLA',
                value: '12h – 72h',
                note: 'Afati zyrtar i reagimit sipas urgjencës',
                icon: Clock,
                tone: 'text-emerald-700 bg-emerald-50 border-emerald-100 dark:text-emerald-300 dark:bg-emerald-950/60 dark:border-emerald-800/40',
                bar: 'bg-emerald-500',
              },
              {
                label: 'Eksporte Open Data',
                value: 'CSV · JSON · PDF',
                note: 'Shkarkim i lirë për gazetarë, OJQ dhe hulumtues',
                icon: Download,
                tone: 'text-indigo-700 bg-indigo-50 border-indigo-100 dark:text-indigo-300 dark:bg-indigo-950/60 dark:border-indigo-800/40',
                bar: 'bg-indigo-500',
              },
              {
                label: 'Mbrojtja e të Dhënave',
                value: '100% Pa EXIF',
                note: 'Eksporte Open Data CSV · JSON · PDF',
                icon: ShieldCheck,
                tone: 'text-amber-700 bg-amber-50 border-amber-100 dark:text-amber-300 dark:bg-amber-950/60 dark:border-amber-800/40',
                bar: 'bg-amber-500',
              },
            ].map((item) => (
              <div
                key={item.label}
                className="flex flex-col justify-between rounded-[1.5rem] border border-slate-200/80 bg-white p-4 shadow-xs sm:p-5 dark:border-white/10 dark:bg-slate-900"
              >
                <div>
                  <div className={`mb-3 inline-flex rounded-2xl border p-2.5 ${item.tone}`}>
                    <item.icon className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
                  </div>
                  <p className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">{item.label}</p>
                  <p className="mt-1 text-xl font-black tracking-tight text-slate-900 sm:text-2xl dark:text-white">{item.value}</p>
                </div>
                <div className="mt-3">
                  <div className="mb-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div className={`h-full w-full rounded-full ${item.bar}`} />
                  </div>
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">{item.note}</p>
                </div>
              </div>
            ))}
          </div>

          {/* Open Data Download Center + 8-Sector Institutional SLA Matrix */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Open Data & Official Statistics Download Center */}
            <section className="rounded-[1.75rem] border border-slate-200/85 bg-white p-5 shadow-xs sm:p-6 dark:border-white/10 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4 dark:border-white/10">
                <div>
                  <span className="text-[11px] font-black uppercase tracking-wider text-blue-700 dark:text-cyan-300">
                    Qendra e të Dhënave të Hapura (Open Data)
                  </span>
                  <h2 className="mt-0.5 text-base font-black text-slate-900 sm:text-lg dark:text-white">
                    Shkarko Statistikat & Dosjet Zyrtare
                  </h2>
                </div>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-extrabold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  Pa EXIF · 100% Publike
                </span>
              </div>

              <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Zgjidhni formatin që ju nevojitet për analiza në Excel, integrime gazetareske ose arkivim zyrtar. Të gjitha shkarkimet pasqyrojnë filtrat aktualë ({selectedMunicipality === 'Të gjitha' ? 'të 38 komunat' : selectedMunicipality}).
              </p>

              <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="group flex items-start gap-3 rounded-2xl border border-slate-200/85 bg-slate-50/75 p-3.5 text-left transition hover:-translate-y-0.5 hover:border-emerald-400 hover:bg-emerald-50/40 dark:border-white/10 dark:bg-slate-800/50 dark:hover:bg-slate-800"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                    <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-black text-slate-900 dark:text-white">Tabelë Excel (CSV)</span>
                    <span className="mt-0.5 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Raportimet, komunat, statusi dhe afatet
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleExportJson}
                  className="group flex items-start gap-3 rounded-2xl border border-slate-200/85 bg-slate-50/75 p-3.5 text-left transition hover:-translate-y-0.5 hover:border-blue-400 hover:bg-blue-50/40 dark:border-white/10 dark:bg-slate-800/50 dark:hover:bg-slate-800"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300">
                    <Braces className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-black text-slate-900 dark:text-white">Strukturë Open Data (JSON)</span>
                    <span className="mt-0.5 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Për hulumtues, analiza dhe sisteme të jashtme
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => window.print()}
                  className="group flex items-start gap-3 rounded-2xl border border-slate-200/85 bg-slate-50/75 p-3.5 text-left transition hover:-translate-y-0.5 hover:border-slate-400 hover:bg-white dark:border-white/10 dark:bg-slate-800/50 dark:hover:bg-slate-800"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-200/80 text-slate-800 dark:bg-slate-700 dark:text-slate-200">
                    <Printer className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-black text-slate-900 dark:text-white">Raport Zyrtar (Printo / PDF)</span>
                    <span className="mt-0.5 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Format i pastër i gatshëm për printim ose PDF
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveSection('dossier')}
                  className="group flex items-start gap-3 rounded-2xl border border-slate-200/85 bg-slate-50/75 p-3.5 text-left transition hover:-translate-y-0.5 hover:border-indigo-400 hover:bg-indigo-50/40 dark:border-white/10 dark:bg-slate-800/50 dark:hover:bg-slate-800"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                    <FileText className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-black text-slate-900 dark:text-white">Dosja e Përzgjedhur Offline</span>
                    <span className="mt-0.5 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Zgjidh raste konkrete dhe shkarko dosjen HTML
                    </span>
                  </span>
                </button>
              </div>
            </section>

            {/* 8-Sector Institutional SLA & Direct Reporting Matrix */}
            <section className="rounded-[1.75rem] border border-slate-200/85 bg-white p-5 shadow-xs sm:p-6 dark:border-white/10 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4 dark:border-white/10">
                <div>
                  <span className="text-[11px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                    Matrica e Llogaridhënies Institucionale
                  </span>
                  <h2 className="mt-0.5 text-base font-black text-slate-900 sm:text-lg dark:text-white">
                    8 Sektorët Publikë & Afatet Zyrtare të Reagimit (SLA)
                  </h2>
                </div>
                <Link
                  to="/raporto"
                  className="inline-flex min-h-8 items-center gap-1 rounded-full bg-blue-600 px-3 text-xs font-black text-white hover:bg-blue-700"
                >
                  <span>Raporto rast</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {[
                  { id: 'infrastructure', name: 'Rrugë & Infrastrukturë', sla: '72 orë', office: 'Drejtoria e Shërbimeve Publike' },
                  { id: 'water', name: 'Ujë & Kanalizim (KRU)', sla: '24 orë', office: 'KRU Rajonale & Komuna' },
                  { id: 'energy', name: 'Ndriçim & Energji', sla: '24 orë', office: 'KEDS & Urbanizmi Komunal' },
                  { id: 'environment', name: 'Mbeturina & Mjedis', sla: '48 orë', office: 'Inspektorati i Mjedisit' },
                  { id: 'safety', name: 'Siguri & Trafik Urban', sla: '12 orë', office: 'Siguria & Emergjencat Lokale' },
                  { id: 'health', name: 'Shëndetësi & QKMF', sla: '24 orë', office: 'Drejtoria e Shëndetësisë' },
                  { id: 'education', name: 'Arsim & Shkolla', sla: '48 orë', office: 'Drejtoria Komunale e Arsimit' },
                  { id: 'governance', name: 'Transparencë & Antikorrupsion', sla: '48 orë', office: 'Inspektorati & Auditimi' },
                ].map((sec) => (
                  <Link
                    key={sec.id}
                    to={`/raporto${selectedMunicipality !== 'Të gjitha' ? `?komuna=${encodeURIComponent(selectedMunicipality)}` : ''}`}
                    className="group flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 transition hover:-translate-y-0.5 hover:border-blue-300 hover:bg-white dark:border-white/10 dark:bg-slate-800/45 dark:hover:bg-slate-800"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-slate-900 dark:text-white">{sec.name}</span>
                      <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-black text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                        SLA ≤ {sec.sla}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      <span className="truncate">{sec.office}</span>
                      <span className="shrink-0 font-bold text-blue-600 opacity-0 transition group-hover:opacity-100 dark:text-cyan-300">
                        Raporto →
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          </div>
        </div>
        )}
        </>
        )}

        {/* 6. TRENDS & SECTORIAL ANALYTICS (Shown when reports exist or user explicitly selects 'trends') */}
        {showTrends && (stats.totalReports > 0 || activeSection === 'trends') && (
          <div className="mb-8 grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Left 2 Columns: Area Trend + Monthly History + Stacked Urban Matrix */}
            <div className="space-y-6 lg:col-span-2">
              <div className="rounded-[1.75rem] border border-slate-200/80 bg-white p-5 shadow-xs dark:border-white/10 dark:bg-slate-900 sm:p-6">
                <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <h2 className="text-base font-black uppercase tracking-wider text-slate-900 dark:text-white">
                      {dt('Trendi i Raportimeve & Zgjidhjeve')}
                    </h2>
                    <p className="mt-0.5 text-xs font-medium text-slate-600 dark:text-slate-400">
                      {trendMode === 'cumulative'
                        ? dt('Ecuria kumulative e rasteve të pranuara kundrejt zgjidhjeve')
                        : dt('Rrjedha ditore e rasteve të reja dhe rasteve të mbyllura me sukses')}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 dark:border-white/10 dark:bg-slate-800" role="group" aria-label={dt('Mënyra e grafikut')}>
                      <button
                        type="button"
                        onClick={() => setTrendMode('daily')}
                        aria-pressed={trendMode === 'daily'}
                        className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${trendMode === 'daily' ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-950 dark:text-white' : 'text-slate-600 dark:text-slate-300'}`}
                      >
                        {dt('Ditore')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setTrendMode('cumulative')}
                        aria-pressed={trendMode === 'cumulative'}
                        className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${trendMode === 'cumulative' ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-950 dark:text-white' : 'text-slate-600 dark:text-slate-300'}`}
                      >
                        {dt('Kumulative')}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="h-[310px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={activeTrendSeries}>
                      <defs>
                        <linearGradient id="colorReports" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#2563eb" stopOpacity={0.35} />
                          <stop offset="95%" stopColor="#2563eb" stopOpacity={0} />
                        </linearGradient>
                        <linearGradient id="colorResolved" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                          <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border-soft)" vertical={false} />
                      <XAxis dataKey="date" stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
                      <YAxis allowDecimals={false} stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
                      <Tooltip contentStyle={chartTooltipStyle} labelStyle={{ color: 'var(--color-text)' }} itemStyle={{ color: 'var(--color-text)' }} />
                      <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                      <Area type="monotone" dataKey="Raportime të Reja" name={dt('Raportime të Reja')} stroke="#2563eb" strokeWidth={3} fillOpacity={1} fill="url(#colorReports)" />
                      <Area type="monotone" dataKey="Të Zgjidhura" name={dt('Të Zgjidhura')} stroke="#10b981" strokeWidth={3} fillOpacity={1} fill="url(#colorResolved)" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Stacked Bar Chart by Municipality */}
              <div className="rounded-[1.75rem] border border-slate-200/80 bg-white p-5 shadow-xs dark:border-white/10 dark:bg-slate-900 sm:p-6">
                <div className="mb-5">
                  <h2 className="text-base font-black uppercase tracking-wider text-slate-900 dark:text-white">
                    {dt('Sektorët Problemorë sipas Komunave me Vëllim Kryesor')}
                  </h2>
                  <p className="mt-0.5 text-xs font-medium text-slate-600 dark:text-slate-400">
                    {dt('Shpërndarja krahasuese e 6 kategorive kryesore në qendrat me aktivitet më të lartë')}
                  </p>
                </div>
                <div className="h-[310px] w-full">
                  {categoryByMunicipality.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={categoryByMunicipality} margin={{ top: 12, right: 8, left: -18, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border-soft)" vertical={false} />
                        <XAxis dataKey="name" stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
                        <YAxis allowDecimals={false} stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
                        <Tooltip contentStyle={chartTooltipStyle} labelStyle={{ color: 'var(--color-text)' }} itemStyle={{ color: 'var(--color-text)' }} />
                        <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '12px' }} />
                        {categoryData.slice(0, 6).map((category, index) => (
                          <Bar
                            key={category.topicValue}
                            dataKey={category.topicValue}
                            name={category.name}
                            stackId="a"
                            fill={COLORS[index % COLORS.length]}
                            radius={index === Math.min(categoryData.length, 6) - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]}
                          />
                        ))}
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-slate-200 text-xs font-semibold text-slate-600 dark:border-white/10 dark:text-slate-400">
                      {dt('Nuk ka të dhëna të mjaftueshme për matricën komunale në këtë filtër.')}
                    </div>
                  )}
                </div>
              </div>

              {/* Official Server 12-Month Volume Bar Strip (when server telemetry is available) */}
              {serverTelemetry && serverTelemetry.monthly.length > 0 && (
                <div className="rounded-[1.75rem] border border-slate-200/80 bg-white p-5 shadow-xs dark:border-white/10 dark:bg-slate-900 sm:p-6">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-black uppercase tracking-wider text-slate-900 dark:text-white">
                        {dt('Ecuria Mujore Zyrtare (Regjistri Qendror)')}
                      </h2>
                      <p className="mt-0.5 text-xs font-medium text-slate-600 dark:text-slate-400">
                        {dt('Numri zyrtar i raportimeve të pranuara sipas muajit në bazën qendrore të të dhënave')}
                      </p>
                    </div>
                    <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-300">
                      {dt('Të verifikuara nga serveri')}
                    </span>
                  </div>
                  <div className="mt-4 flex h-36 items-end gap-2" role="img" aria-label={dt('Grafiku mujor zyrtar')}>
                    {serverTelemetry.monthly.map(month => (
                      <div key={month.month} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1">
                        <span className="text-[11px] font-bold tabular-nums text-slate-700 dark:text-slate-300">
                          {month.received ? month.received.toLocaleString('sq-AL') : ''}
                        </span>
                        <span
                          className="w-full rounded-t-md bg-gradient-to-t from-blue-700 to-cyan-500 transition-all"
                          style={{ height: `${Math.max(month.received ? 6 : 2, (month.received / maxServerMonth) * 100)}%` }}
                          title={`${month.month}: ${month.received}`}
                        />
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">{month.month.slice(2)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right Column: Interactive Donut + Sector Efficiency Breakdown + Engagement Card */}
            <div className="space-y-6">
              <div className="rounded-[1.75rem] border border-slate-200/80 bg-white p-5 shadow-xs dark:border-white/10 dark:bg-slate-900 sm:p-6">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h2 className="text-base font-black uppercase tracking-wider text-slate-900 dark:text-white">
                    {dt('Performanca sipas Sektorëve')}
                  </h2>
                  {selectedCategory !== 'Të gjitha' && (
                    <button
                      type="button"
                      onClick={() => setSelectedCategory('Të gjitha')}
                      className="text-xs font-bold text-blue-600 hover:underline dark:text-blue-400"
                    >
                      {dt('Shiko të gjitha')}
                    </button>
                  )}
                </div>

                <div className="relative h-[200px]">
                  {categoryData.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={categoryData} cx="50%" cy="50%" innerRadius={58} outerRadius={82} paddingAngle={3} dataKey="value" stroke="none">
                          {categoryData.map((_, index) => <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />)}
                        </Pie>
                        <Tooltip contentStyle={chartTooltipStyle} labelStyle={{ color: 'var(--color-text)' }} itemStyle={{ color: 'var(--color-text)' }} />
                      </PieChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs font-semibold text-slate-600 dark:text-slate-400">
                      {dt('Pa kategori në këtë filtër')}
                    </div>
                  )}
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-2xl font-black tabular-nums text-slate-900 dark:text-white">{stats.totalReports.toLocaleString('sq-AL')}</span>
                    <span className="text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400">{dt('Totali')}</span>
                  </div>
                </div>

                <div className="mt-4 max-h-[340px] space-y-2.5 overflow-y-auto pr-1">
                  {categoryData.map((cat, i) => {
                    const isFocused = selectedCategory === cat.topicValue;
                    return (
                      <button
                        key={cat.topicValue}
                        type="button"
                        onClick={() => setSelectedCategory(isFocused ? 'Të gjitha' : cat.topicValue)}
                        className={`w-full rounded-xl border p-2.5 text-left transition ${
                          isFocused
                            ? 'border-blue-400 bg-blue-50/80 dark:border-blue-500/50 dark:bg-blue-950/40'
                            : 'border-slate-200/70 bg-slate-50/60 hover:bg-slate-100/80 dark:border-white/10 dark:bg-slate-800/50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: COLORS[i % COLORS.length] }} />
                            <span className="truncate font-bold text-slate-900 dark:text-white" title={cat.name}>{cat.name}</span>
                          </div>
                          <span className="shrink-0 font-black tabular-nums text-slate-900 dark:text-white">
                            {cat.value.toLocaleString('sq-AL')} <span className="font-semibold text-slate-600 dark:text-slate-400">({cat.share}%)</span>
                          </span>
                        </div>
                        <div className="mt-1.5 flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                          <span>{dt('Zgjidhur')}: <strong className="text-emerald-700 dark:text-emerald-400">{cat.rate}%</strong></span>
                          <span>{dt('Urgjente')}: <strong className="text-rose-700 dark:text-rose-400">{cat.urgent}</strong></span>
                          <span>{cat.avgDays === 'N/A' ? '—' : `${cat.avgDays} ${dt('ditë')}`}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Citizen & Community Engagement Index Card */}
              <div className="relative overflow-hidden rounded-[2rem] border border-blue-600 bg-gradient-to-br from-blue-700 via-blue-800 to-indigo-900 p-6 text-white shadow-xl">
                <div className="pointer-events-none absolute right-0 top-0 h-32 w-32 rounded-full bg-white/10 blur-2xl" />
                <div className="flex items-center justify-between">
                  <Users className="h-8 w-8 text-cyan-200" aria-hidden="true" />
                  <span className="rounded-full bg-white/15 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-cyan-100">
                    {dt('Indeksi Qytetar')}
                  </span>
                </div>
                <p className="mt-4 text-xs font-black uppercase tracking-widest text-blue-200">{dt('Pjesëmarrja & Ndërveprimi')}</p>
                <h3 className="mt-1 text-3xl font-black tracking-tight tabular-nums">{stats.contributors.toLocaleString('sq-AL')}</h3>
                <p className="mt-1 text-xs font-medium leading-relaxed text-blue-100">
                  {dt('Qytetarë kontribuues unikë që kanë dokumentuar çështje në këtë grup raportimesh.')}
                </p>
                <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-white/15 pt-4">
                  <div className="rounded-xl bg-white/10 p-2.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-blue-100">
                      <ThumbsUp className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
                      {dt('Mbështetje / Vota')}
                    </div>
                    <p className="mt-1 text-lg font-black tabular-nums text-white">{stats.totalUpvotes.toLocaleString('sq-AL')}</p>
                  </div>
                  <div className="rounded-xl bg-white/10 p-2.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-blue-100">
                      <Camera className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                      {dt('Me Dëshmi')}
                    </div>
                    <p className="mt-1 text-lg font-black tabular-nums text-white">{stats.withMediaReports.toLocaleString('sq-AL')}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 7. OPERATIONAL DEEP-DIVE (4 CHARTS) + FORENSIC DATA QUALITY METERS */}
        {showOperations && (stats.totalReports > 0 || activeSection === 'operations') && (
          <section className="mb-8 rounded-[2rem] border border-slate-200/80 bg-white p-5 shadow-xs dark:border-white/10 dark:bg-slate-900 sm:p-7" aria-labelledby="detailed-analytics-title">
            <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 id="detailed-analytics-title" className="text-lg font-black text-slate-950 dark:text-white">
                  {dt('Analiza Operacionale, Ritmi Kohor & Cilësia e të Dhënave')}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {dt('Shpërndarja sipas fazës procedurale, shkallës së rrezikut, ditëve të javës dhe fashave orare mbi')} {stats.totalReports.toLocaleString('sq-AL')} {dt('raportime.')}
                </p>
              </div>
              {comparison.periodDays > 0 && (
                <span className="w-fit rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-800 dark:border-indigo-400/30 dark:bg-indigo-950/50 dark:text-indigo-200">
                  {dt('Periudha krahasuese paraprake:')} {comparison.previousTotal.toLocaleString('sq-AL')} {dt('raportime')}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
              {[
                { title: 'Gjendja Procedurale', subtitle: 'Shpërndarja aktuale sipas statusit', data: statusData, color: '#2563eb' },
                { title: 'Shkalla e Urgjencës', subtitle: 'Prioriteti operativ i ndërhyrjes', data: urgencyData, color: '#e11d48' },
                { title: 'Ritmi sipas Ditës së Javës', subtitle: 'Ngarkesa nga e Hëna në të Diel', data: weekdayData, color: '#7c3aed' },
                { title: 'Profili Orar i Raportimit', subtitle: 'Kur raportojnë më së shumti qytetarët', data: daypartData, color: '#0d9488' },
              ].map(chart => (
                <div key={chart.title} className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-slate-950/40">
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">{dt(chart.title)}</h3>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{dt(chart.subtitle)}</p>
                  <div className="mt-3 h-48 w-full">
                    {chart.data.some(item => item.value > 0) ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={chart.data} layout="vertical" margin={{ top: 4, right: 12, left: 4, bottom: 4 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border-soft)" horizontal={false} />
                          <XAxis type="number" allowDecimals={false} stroke="#64748b" fontSize={10} tickLine={false} axisLine={false} />
                          <YAxis type="category" dataKey="name" width={104} stroke="#64748b" fontSize={10} tickLine={false} axisLine={false} />
                          <Tooltip contentStyle={chartTooltipStyle} labelStyle={{ color: 'var(--color-text)' }} itemStyle={{ color: 'var(--color-text)' }} />
                          <Bar dataKey="value" name={dt('Raportime')} fill={chart.color} radius={[0, 6, 6, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs font-medium text-slate-600 dark:border-white/10 dark:text-slate-400">
                        {dt('Nuk ka të dhëna për filtrat aktualë')}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* 4 Forensic & Institutional Data Completeness Meters */}
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: 'Me komunë të identifikuar', value: dataCoverage.municipality, color: 'bg-blue-600' },
                { label: 'Me koordinata të sakta GPS', value: dataCoverage.gps, color: 'bg-emerald-500' },
                { label: 'Me dëshmi vizuale (Foto/Video)', value: dataCoverage.media, color: 'bg-cyan-500' },
                { label: 'Me institucion përgjegjës të caktuar', value: dataCoverage.assigned, color: 'bg-blue-600' },
              ].map(item => (
                <div key={item.label} className="rounded-xl border border-slate-200/80 bg-white px-4 py-3 dark:border-white/10 dark:bg-slate-900">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300">{dt(item.label)}</span>
                    <span className="text-xs font-black tabular-nums text-slate-900 dark:text-white">{item.value}%</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div className={`h-full rounded-full transition-all duration-500 ${item.color}`} style={{ width: `${item.value}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 8. MUNICIPALITY 1-ON-1 HEAD-TO-HEAD COMPARATOR + 38-MUNICIPALITY LEADERBOARD */}
        {showMunicipalities && (
          <>
            {/* 1-on-1 Municipality Comparator */}
            <section className="mb-8 rounded-[2rem] border border-slate-200/80 bg-white p-5 shadow-xs dark:border-white/10 dark:bg-slate-900 sm:p-7" aria-labelledby="muni-comparator-title">
              <div className="mb-5 flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
                <div>
                  <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-black uppercase tracking-wider text-indigo-800 dark:border-indigo-400/30 dark:bg-indigo-950/60 dark:text-indigo-200">
                    <Scale className="h-3.5 w-3.5" aria-hidden="true" />
                    {dt('Krahasues Institucional 1-me-1')}
                  </div>
                  <h2 id="muni-comparator-title" className="text-lg font-black text-slate-950 dark:text-white sm:text-xl">
                    {dt('Krahaso Performancën ndërmjet Dy Komunave')}
                  </h2>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                    {dt('Zgjidhni dy komuna për të krahasuar drejtpërdrejt vëllimin e çështjeve, përqindjen e zgjidhjes, shpejtësinë e reagimit dhe dëshmitë.')}
                  </p>
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {[
                      ['Prishtinë', 'Prizren'],
                      ['Pejë', 'Gjakovë'],
                      ['Gjilan', 'Ferizaj'],
                      ['Mitrovicë', 'Vushtrri'],
                    ].map(([a, b]) => {
                      const activePair = compareMuniA === a && compareMuniB === b;
                      return (
                        <button
                          key={`${a}-${b}`}
                          type="button"
                          onClick={() => {
                            setCompareMuniA(a);
                            setCompareMuniB(b);
                          }}
                          className={`min-h-7 rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition ${
                            activePair
                              ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-950'
                              : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300 dark:border-white/10 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {a} vs {b}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:w-[440px]">
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-black uppercase tracking-wider text-blue-700 dark:text-blue-300">{dt('Komuna A')}</span>
                    <select
                      value={compareMuniA}
                      onChange={e => setCompareMuniA(e.target.value)}
                      className="min-h-10 w-full rounded-xl border border-blue-200 bg-blue-50/50 px-3 text-xs font-black text-slate-900 outline-none focus:border-blue-500 dark:border-blue-500/30 dark:bg-slate-800 dark:text-white"
                    >
                      {KOSOVO_MUNICIPALITIES.map(m => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">{dt('Komuna B')}</span>
                    <select
                      value={compareMuniB}
                      onChange={e => setCompareMuniB(e.target.value)}
                      className="min-h-10 w-full rounded-xl border border-emerald-200 bg-emerald-50/50 px-3 text-xs font-black text-slate-900 outline-none focus:border-emerald-500 dark:border-emerald-500/30 dark:bg-slate-800 dark:text-white"
                    >
                      {KOSOVO_MUNICIPALITIES.map(m => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </label>
                </div>
              </div>

              {compareRowA && compareRowB && (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  {/* Card A */}
                  <div className="rounded-2xl border border-blue-200/80 bg-blue-50/40 p-4 dark:border-blue-500/25 dark:bg-blue-950/20">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <MunicipalityShield name={compareRowA.municipality} size="sm" />
                        <h3 className="text-base font-black text-slate-900 dark:text-white">{compareRowA.municipality}</h3>
                      </div>
                      <span className="rounded-full bg-blue-600 px-2.5 py-0.5 text-xs font-black text-white">{compareRowA.rate}%</span>
                    </div>
                    <dl className="mt-3 grid grid-cols-2 gap-2.5 text-xs">
                      <div className="rounded-xl bg-white p-2.5 dark:bg-slate-900">
                        <dt className="text-slate-600 dark:text-slate-400">{dt('Raportime')}</dt>
                        <dd className="mt-0.5 text-lg font-black tabular-nums text-slate-900 dark:text-white">{compareRowA.total}</dd>
                      </div>
                      <div className="rounded-xl bg-white p-2.5 dark:bg-slate-900">
                        <dt className="text-slate-600 dark:text-slate-400">{dt('Të zgjidhura')}</dt>
                        <dd className="mt-0.5 text-lg font-black tabular-nums text-emerald-700 dark:text-emerald-400">{compareRowA.resolved}</dd>
                      </div>
                      <div className="rounded-xl bg-white p-2.5 dark:bg-slate-900">
                        <dt className="text-slate-600 dark:text-slate-400">{dt('Urgjente')}</dt>
                        <dd className="mt-0.5 text-base font-black tabular-nums text-rose-700 dark:text-rose-400">{compareRowA.urgent}</dd>
                      </div>
                      <div className="rounded-xl bg-white p-2.5 dark:bg-slate-900">
                        <dt className="text-slate-600 dark:text-slate-400">{dt('Koha mesatare')}</dt>
                        <dd className="mt-0.5 text-base font-black tabular-nums text-slate-900 dark:text-white">
                          {compareRowA.avgDays === 'N/A' ? 'N/A' : `${compareRowA.avgDays} ${dt('ditë')}`}
                        </dd>
                      </div>
                    </dl>
                    <p className="mt-3 truncate text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {dt('Sektori kryesor:')} <strong>{compareRowA.topCategory}</strong>
                    </p>
                  </div>

                  {/* Center Head-to-Head Bars */}
                  <div className="flex flex-col justify-center space-y-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-slate-950/40">
                    {[
                      { label: dt('Efikasiteti i zgjidhjes (%)'), a: compareRowA.rate, b: compareRowB.rate, suffix: '%' },
                      { label: dt('Vëllimi i raportimeve'), a: compareRowA.total, b: compareRowB.total, suffix: '' },
                      { label: dt('Mbulimi me dëshmi foto/video (%)'), a: compareRowA.mediaRate, b: compareRowB.mediaRate, suffix: '%' },
                    ].map(metric => {
                      const sum = Math.max(1, metric.a + metric.b);
                      const pctA = metric.a === 0 && metric.b === 0 ? 50 : Math.round((metric.a / sum) * 100);
                      return (
                        <div key={metric.label}>
                          <div className="mb-1 flex items-center justify-between text-xs font-bold">
                            <span className="tabular-nums text-blue-700 dark:text-blue-300">{metric.a}{metric.suffix}</span>
                            <span className="text-center text-[11px] text-slate-700 dark:text-slate-300">{metric.label}</span>
                            <span className="tabular-nums text-emerald-700 dark:text-emerald-300">{metric.b}{metric.suffix}</span>
                          </div>
                          <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                            <div className="bg-blue-600 transition-all duration-500" style={{ width: `${pctA}%` }} />
                            <div className="bg-emerald-500 transition-all duration-500" style={{ width: `${100 - pctA}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Card B */}
                  <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-4 dark:border-emerald-500/25 dark:bg-emerald-950/20">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <MunicipalityShield name={compareRowB.municipality} size="sm" />
                        <h3 className="text-base font-black text-slate-900 dark:text-white">{compareRowB.municipality}</h3>
                      </div>
                      <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-xs font-black text-white">{compareRowB.rate}%</span>
                    </div>
                    <dl className="mt-3 grid grid-cols-2 gap-2.5 text-xs">
                      <div className="rounded-xl bg-white p-2.5 dark:bg-slate-900">
                        <dt className="text-slate-600 dark:text-slate-400">{dt('Raportime')}</dt>
                        <dd className="mt-0.5 text-lg font-black tabular-nums text-slate-900 dark:text-white">{compareRowB.total}</dd>
                      </div>
                      <div className="rounded-xl bg-white p-2.5 dark:bg-slate-900">
                        <dt className="text-slate-600 dark:text-slate-400">{dt('Të zgjidhura')}</dt>
                        <dd className="mt-0.5 text-lg font-black tabular-nums text-emerald-700 dark:text-emerald-400">{compareRowB.resolved}</dd>
                      </div>
                      <div className="rounded-xl bg-white p-2.5 dark:bg-slate-900">
                        <dt className="text-slate-600 dark:text-slate-400">{dt('Urgjente')}</dt>
                        <dd className="mt-0.5 text-base font-black tabular-nums text-rose-700 dark:text-rose-400">{compareRowB.urgent}</dd>
                      </div>
                      <div className="rounded-xl bg-white p-2.5 dark:bg-slate-900">
                        <dt className="text-slate-600 dark:text-slate-400">{dt('Koha mesatare')}</dt>
                        <dd className="mt-0.5 text-base font-black tabular-nums text-slate-900 dark:text-white">
                          {compareRowB.avgDays === 'N/A' ? 'N/A' : `${compareRowB.avgDays} ${dt('ditë')}`}
                        </dd>
                      </div>
                    </dl>
                    <p className="mt-3 truncate text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {dt('Sektori kryesor:')} <strong>{compareRowB.topCategory}</strong>
                    </p>
                  </div>
                </div>
              )}
            </section>

            {/* Full 38-Municipality Performance Leaderboard Table */}
            <section className="mb-8 overflow-hidden rounded-[2rem] border border-slate-200/80 bg-white shadow-xs dark:border-white/10 dark:bg-slate-900" aria-labelledby="muni-leaderboard-title">
              <div className="border-b border-slate-200/70 bg-slate-50/80 p-5 dark:border-white/10 dark:bg-slate-800/50 sm:p-6">
                <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 id="muni-leaderboard-title" className="text-base font-black uppercase tracking-wider text-slate-900 dark:text-white sm:text-lg">
                        {dt('Pasqyra e Performancës sipas Komunave')}
                      </h2>
                      <span className="rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-black text-blue-800 dark:border-blue-400/30 dark:bg-blue-950/60 dark:text-blue-200">
                        {sortedMunicipalities.length} {dt('Komuna në Tabelë')}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-400">
                      {dt('Renditni dhe krahasoni efikasitetin, ngarkesën aktive dhe shpejtësinë e zgjidhjes së problematikave qytetare.')}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 print:hidden">
                    {selectedMunicipality === 'Të gjitha' && (
                      <button
                        type="button"
                        onClick={() => setShowAll38Municipalities(v => !v)}
                        aria-pressed={showAll38Municipalities}
                        className={`min-h-10 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                          showAll38Municipalities
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-slate-900 dark:text-slate-200'
                        }`}
                      >
                        {showAll38Municipalities ? dt('Shfaq vetëm me raportime') : dt('Shfaq të gjitha 38 komunat')}
                      </button>
                    )}
                  </div>
                </div>

                {/* Search & Sort Controls */}
                <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between print:hidden">
                  <label className="relative block sm:w-72">
                    <span className="sr-only">{dt('Kërko komunën në tabelë')}</span>
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-slate-400" />
                    <input
                      type="search"
                      value={muniSearch}
                      onChange={e => setMuniSearch(e.target.value)}
                      placeholder={dt('Kërko komunën ose sektorin...')}
                      className="min-h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs font-semibold text-slate-900 outline-none focus:border-blue-500 dark:border-white/10 dark:bg-slate-900 dark:text-white"
                    />
                  </label>

                  <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={dt('Rendit komunat sipas')}>
                    {([
                      ['total', 'Vëllimi'],
                      ['rate', 'Efikasiteti (%)'],
                      ['urgent', 'Urgjente'],
                      ['speed', 'Shpejtësia'],
                    ] as const).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setMuniSort(key)}
                        aria-pressed={muniSort === key}
                        className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                          muniSort === key
                            ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                            : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        {dt(label)}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Mobile Cards */}
              <div className="divide-y divide-slate-200/70 dark:divide-white/10 md:hidden">
                {sortedMunicipalities.length === 0 ? (
                  <p className="p-8 text-center text-xs font-bold text-slate-600 dark:text-slate-400">
                    {dt('Asnjë komunë nuk përputhet me kërkimin aktual.')}
                  </p>
                ) : sortedMunicipalities.map((stat, i) => (
                  <div key={stat.municipality} className="space-y-3 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="text-xs font-black text-slate-500 dark:text-slate-400">#{i + 1}</span>
                        <MunicipalityShield name={stat.municipality} size="sm" />
                        <span className="text-sm font-black text-slate-900 dark:text-white">{stat.municipality}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const next = selectedMunicipality === stat.municipality ? 'Të gjitha' : stat.municipality;
                          setSelectedMunicipality(next);
                          setUserMunicipality(next === 'Të gjitha' ? ALL_SCOPE : next);
                        }}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-bold text-blue-700 dark:border-white/10 dark:text-blue-300"
                      >
                        {selectedMunicipality === stat.municipality ? dt('Hiq filtrin') : dt('Fokuso')}
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-3 rounded-2xl bg-slate-50 p-3.5 dark:bg-slate-800/60">
                      <div>
                        <p className="text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400">{dt('Raportime')}</p>
                        <p className="font-black tabular-nums text-slate-900 dark:text-white">{stat.total.toLocaleString('sq-AL')}</p>
                      </div>
                      <div>
                        <p className="text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400">{dt('Të Zgjidhura')}</p>
                        <p className="font-black tabular-nums text-emerald-700 dark:text-emerald-400">{stat.resolved.toLocaleString('sq-AL')}</p>
                      </div>
                      <div>
                        <p className="text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400">{dt('Në Trajtim')}</p>
                        <p className="font-black tabular-nums text-amber-700 dark:text-amber-400">{(stat.inProgress + stat.pending).toLocaleString('sq-AL')}</p>
                      </div>
                      <div>
                        <p className="text-[11px] font-bold uppercase text-slate-600 dark:text-slate-400">{dt('Urgjente')}</p>
                        <p className="font-black tabular-nums text-rose-700 dark:text-rose-400">{stat.urgent.toLocaleString('sq-AL')}</p>
                      </div>
                      <div className="col-span-2">
                        <div className="mb-1 flex items-center justify-between text-xs">
                          <span className="font-bold text-slate-600 dark:text-slate-300">{dt('Efikasiteti')}</span>
                          <span className="font-black tabular-nums text-slate-900 dark:text-white">{stat.rate}%</span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                          <div
                            className={`h-full rounded-full ${stat.rate >= 80 ? 'bg-emerald-500' : stat.rate >= 55 ? 'bg-blue-500' : 'bg-amber-500'}`}
                            style={{ width: `${stat.rate}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Leaderboard Table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-slate-200/70 bg-white text-[11px] font-black uppercase tracking-wider text-slate-600 dark:border-white/10 dark:bg-slate-900 dark:text-slate-400">
                      <th className="px-5 py-3.5">#</th>
                      <th className="px-5 py-3.5">{dt('Komuna')}</th>
                      <th className="px-4 py-3.5 text-right">{dt('Raportime')}</th>
                      <th className="px-4 py-3.5 text-right">{dt('Të Zgjidhura')}</th>
                      <th className="px-4 py-3.5 text-right">{dt('Aktive')}</th>
                      <th className="px-4 py-3.5 text-right">{dt('Urgjente')}</th>
                      <th className="px-5 py-3.5">{dt('Shkalla e Efikasitetit')}</th>
                      <th className="px-4 py-3.5">{dt('Koha Mesatare')}</th>
                      <th className="px-5 py-3.5">{dt('Sektori Dominues')}</th>
                      <th className="px-5 py-3.5 text-right print:hidden">{dt('Veprim')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 text-xs dark:divide-white/5">
                    {sortedMunicipalities.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="px-6 py-10 text-center font-bold text-slate-600 dark:text-slate-400">
                          {dt('Asnjë komunë nuk u gjet për filtrat aktualë.')}
                        </td>
                      </tr>
                    ) : sortedMunicipalities.map((stat, i) => (
                      <tr key={stat.municipality} className="bg-white transition-colors hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800/70">
                        <td className="px-5 py-3.5 font-black tabular-nums text-slate-500 dark:text-slate-400">#{i + 1}</td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-2.5">
                            <MunicipalityShield name={stat.municipality} size="sm" />
                            <div>
                              <span className="block text-sm font-bold text-slate-900 dark:text-white">{stat.municipality}</span>
                              <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">{dt(stat.statusLabel)}</span>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right font-black tabular-nums text-slate-900 dark:text-white">{stat.total.toLocaleString('sq-AL')}</td>
                        <td className="px-4 py-3.5 text-right font-bold tabular-nums text-emerald-700 dark:text-emerald-400">{stat.resolved.toLocaleString('sq-AL')}</td>
                        <td className="px-4 py-3.5 text-right font-bold tabular-nums text-amber-700 dark:text-amber-400">{(stat.inProgress + stat.pending).toLocaleString('sq-AL')}</td>
                        <td className="px-4 py-3.5 text-right font-bold tabular-nums text-rose-700 dark:text-rose-400">{stat.urgent.toLocaleString('sq-AL')}</td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-2.5">
                            <span className="w-9 font-black tabular-nums text-slate-900 dark:text-white">{stat.rate}%</span>
                            <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                              <div
                                className={`h-full rounded-full ${stat.rate >= 80 ? 'bg-emerald-500' : stat.rate >= 55 ? 'bg-blue-500' : 'bg-amber-500'}`}
                                style={{ width: `${stat.rate}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 font-bold tabular-nums text-slate-700 dark:text-slate-300">
                          {stat.avgDays === 'N/A' ? 'N/A' : `${stat.avgDays} ${dt('ditë')}`}
                        </td>
                        <td className="px-5 py-3.5">
                          <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                            {stat.topCategory}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-right print:hidden">
                          <button
                            type="button"
                            onClick={() => {
                              const next = selectedMunicipality === stat.municipality ? 'Të gjitha' : stat.municipality;
                              setSelectedMunicipality(next);
                              setUserMunicipality(next === 'Të gjitha' ? ALL_SCOPE : next);
                            }}
                            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-bold text-blue-700 transition hover:bg-blue-50 dark:border-white/10 dark:text-blue-300 dark:hover:bg-slate-800"
                          >
                            {selectedMunicipality === stat.municipality ? dt('Të gjitha') : dt('Filtro')}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}

        {stats.totalReports > 0 && (
          <AdBanner position="inline" slotIndex={1} slotLabel="Pozicioni 2 · Analiza Sektoriale" municipality={selectedMunicipality === 'Të gjitha' ? undefined : selectedMunicipality} className="mb-8 max-w-none print:hidden" />
        )}

        {/* 9. RECENT VERIFIED OUTCOMES & DOWNLOADABLE DOSSIER BUILDER */}
        {showDossier && (stats.totalReports > 0 || activeSection === 'dossier') && (
          <>
            {serverTelemetry && serverTelemetry.recentOutcomes.length > 0 && (
              <section className="mb-8 rounded-[2rem] border border-slate-200/80 bg-white p-5 shadow-xs dark:border-white/10 dark:bg-slate-900 sm:p-7" aria-labelledby="recent-outcomes-title">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 id="recent-outcomes-title" className="text-lg font-black text-slate-950 dark:text-white">
                      {dt('Zgjidhjet e Fundit Zyrtare të Verifikuara')}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                      {dt('Raste të mbyllura me konfirmim dhe përgjigje publike institucionale')}
                    </p>
                  </div>
                  <Link to="/detailed-registry" className="text-xs font-black text-blue-700 hover:underline dark:text-blue-300">
                    {dt('Hap Regjistrin e Plotë →')}
                  </Link>
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {serverTelemetry.recentOutcomes.slice(0, 6).map(outcome => (
                    <div key={`${outcome.trackingId}-${outcome.title}`} className="rounded-2xl border border-slate-200/70 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-slate-800/50">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-black text-slate-900 dark:text-white">{outcome.title}</h3>
                        {outcome.trackingId && (
                          <Link
                            to={`/trackid?id=${encodeURIComponent(outcome.trackingId)}`}
                            className="shrink-0 rounded-lg bg-emerald-100 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-900 hover:underline dark:bg-emerald-950/70 dark:text-emerald-300"
                          >
                            #{outcome.trackingId}
                          </Link>
                        )}
                      </div>
                      <p className="mt-1 text-xs font-semibold text-slate-600 dark:text-slate-400">
                        {[outcome.municipality, outcome.category, outcome.resolvedAt && `${dt('Zgjidhur më')} ${outcome.resolvedAt}`].filter(Boolean).join(' · ')}
                      </p>
                      {outcome.officialResponse && (
                        <p className="mt-2 rounded-xl border border-slate-200/70 bg-white p-2.5 text-xs leading-relaxed text-slate-700 dark:border-white/10 dark:bg-slate-900 dark:text-slate-300">
                          <strong>{dt('Përgjigja zyrtare:')}</strong> {outcome.officialResponse}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="mb-4 overflow-hidden rounded-[2rem] border border-slate-200/80 bg-white shadow-xs dark:border-white/10 dark:bg-slate-900 print:hidden" aria-labelledby="report-download-title">
              <div className="border-b border-slate-200/70 bg-slate-50/80 p-5 dark:border-white/10 dark:bg-slate-800/50 sm:p-7">
                <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
                  <div>
                    <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-black uppercase tracking-wider text-blue-800 dark:border-blue-300/20 dark:bg-blue-300/10 dark:text-blue-200">
                      <FileText className="h-3.5 w-3.5" />
                      {dt('Dosje e shkarkueshme & Arkivim Offline')}
                    </div>
                    <h2 id="report-download-title" className="text-lg font-black text-slate-950 dark:text-white sm:text-xl">
                      {dt('Zgjidh raportimet dhe shkarko dosjen zyrtare')}
                    </h2>
                    <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {dt('Zgjidh një ose disa raportime nga rezultatet e filtruar. Dosja përmban tekstin, statusin, vendndodhjen, historikun dhe fotot/videot e integruara për printim ose arkivim PDF.')}
                    </p>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <span className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-center text-xs font-bold text-slate-700 dark:border-white/10 dark:bg-slate-900 dark:text-slate-200">
                      {selectedReports.length} / {selectableReports.length} {dt('të zgjedhura')}
                    </span>
                    <button
                      type="button"
                      onClick={handleDownloadSelectedReports}
                      disabled={selectedReports.length === 0 || isExporting}
                      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-xs font-black text-white shadow-xs transition hover:bg-blue-600 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-blue-500 dark:hover:bg-blue-400"
                    >
                      {isExporting ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                      {dt('Shkarko dosjen')}
                    </button>
                    {selectedReportIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedReportIds([])}
                        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 transition hover:bg-slate-100 dark:border-white/10 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        <X className="h-4 w-4" />
                        {dt('Pastro')}
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2">
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-400">{dt('Komuna e dosjes')}</span>
                    <select
                      value={dossierMunicipality}
                      onChange={event => setDossierMunicipality(event.target.value)}
                      className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-800 outline-none focus:border-blue-500 dark:border-white/10 dark:bg-slate-900 dark:text-white"
                    >
                      <option value="Të gjitha">{dt('Të gjitha komunat')}</option>
                      {KOSOVO_MUNICIPALITIES.map(municipality => <option key={municipality} value={municipality}>{municipality}</option>)}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-400">{dt('Reparti / kategoria')}</span>
                    <select
                      value={dossierCategory}
                      onChange={event => setDossierCategory(event.target.value)}
                      className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-800 outline-none focus:border-blue-500 dark:border-white/10 dark:bg-slate-900 dark:text-white"
                    >
                      <option value="Të gjitha">{dt('Të gjitha kategoritë')}</option>
                      {CATEGORIES.filter(category => category !== 'Të gjitha').map(category => (
                        <option key={category} value={category}>{getReportTopicValueLabel(category)}</option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
                  <label className="relative block">
                    <span className="sr-only">{dt('Kërko raportime për shkarkim')}</span>
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600 dark:text-slate-400" aria-hidden="true" />
                    <input
                      type="search"
                      value={reportSearch}
                      onChange={event => setReportSearch(event.target.value)}
                      placeholder={dt('Kërko titull, përshkrim, kategori, komunë ose Track ID...')}
                      className="min-h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-4 text-sm text-slate-900 outline-none focus:border-blue-500 dark:border-white/10 dark:bg-slate-900 dark:text-white"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={toggleVisibleReports}
                    disabled={selectableReports.length === 0}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 text-xs font-bold text-slate-700 transition hover:bg-slate-100 disabled:opacity-40 dark:border-white/10 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <CheckSquare className="h-4 w-4" />
                    {selectableReports.length > 0 && selectableReports.every(report => selectedReportIds.includes(report.id))
                      ? dt('Hiq zgjedhjen nga rezultatet')
                      : dt('Zgjidh të gjitha rezultatet')}
                  </button>
                </div>
              </div>

              <div className="max-h-[620px] divide-y divide-slate-200/70 overflow-y-auto dark:divide-white/10">
                {selectableReports.length === 0 ? (
                  <div className="p-8 text-center">
                    <FileText className="mx-auto h-8 w-8 text-slate-600 dark:text-slate-400" />
                    <p className="mt-3 text-sm font-bold text-slate-800 dark:text-slate-200">
                      {filteredReports.length ? dt('Nuk u gjet raportim për komunën, repartin ose kërkimin e zgjedhur.') : dt('Nuk ka raportime për filtrat e statistikave.')}
                    </p>
                  </div>
                ) : selectableReports.map(report => {
                  const attachments = getReportAttachments(report);
                  const isSelected = selectedReportIds.includes(report.id);
                  return (
                    <article
                      key={report.id}
                      className={`p-4 transition-colors sm:p-5 ${isSelected ? 'bg-blue-50/70 dark:bg-blue-400/[0.08]' : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/50'}`}
                    >
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleReportSelection(report.id)}
                          aria-label={`${dt('Zgjidh raportimin')} ${report.title}`}
                          className="mt-1 h-4 w-4 shrink-0 accent-blue-600"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                            <div className="min-w-0">
                              <h3 className="break-words text-sm font-black text-slate-950 dark:text-white">{report.title || dt('Raportim pa titull')}</h3>
                              <p className="mt-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                                {getReportTopicLabel(report)} · {report.category || dt('Pa sektor')} · {report.location?.municipality || dt('Pa komunë')} · {report.urgency || dt('Pa urgjencë')}
                              </p>
                            </div>
                            <div className="flex shrink-0 flex-wrap items-center gap-2">
                              <span className="rounded-full border border-slate-200 px-2.5 py-1 text-xs font-bold text-slate-700 dark:border-white/10 dark:text-slate-300">{report.status}</span>
                              <span className="font-mono text-xs font-bold text-slate-600 dark:text-slate-400">{report.trackingId || report.id}</span>
                            </div>
                          </div>
                          <p className="mt-2 whitespace-pre-line break-words text-xs leading-relaxed text-slate-700 dark:text-slate-300">{report.description || dt('Nuk ka përshkrim.')}</p>
                          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs font-medium text-slate-600 dark:text-slate-400">
                            <span>{formatReportDate(report.createdAt)}</span>
                            <span>{attachments.length} {dt('foto/video')}</span>
                            {report.responsibleInstitution && <span>{report.responsibleInstitution}</span>}
                          </div>
                          {attachments.length > 0 && (
                            <div className="mt-3 flex flex-wrap gap-2">
                              {attachments.slice(0, 4).map(attachment => (
                                <a
                                  key={attachment.url}
                                  href={attachment.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="group/media relative h-16 w-20 overflow-hidden rounded-lg border border-slate-200 bg-slate-900 dark:border-white/10"
                                  aria-label={`${dt('Hap')} ${attachment.label} ${dt('në skedë të re')}`}
                                >
                                  {attachment.type === 'video'
                                    ? <video src={attachment.url} preload="metadata" muted className="h-full w-full object-cover" />
                                    : <img src={attachment.url} loading="lazy" alt={attachment.label} className="h-full w-full object-cover transition group-hover/media:scale-105" />}
                                  <span className="absolute inset-x-0 bottom-0 truncate bg-black/65 px-1 py-0.5 text-center text-xs font-bold text-white">{attachment.type === 'video' ? dt('VIDEO') : dt('FOTO')}</span>
                                </a>
                              ))}
                              {attachments.length > 4 && <span className="self-center text-xs font-bold text-slate-600 dark:text-slate-400">+{attachments.length - 4} media</span>}
                            </div>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              <div className="border-t border-slate-200/70 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-slate-800/40 sm:px-7">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {dt('Dosja shkarkohet si një skedar HTML i gatshëm për printim ose ruajtje si PDF. Mediat e lejuara nga serveri përfshihen brenda skedarit.')}
                  </p>
                  <button
                    type="button"
                    onClick={handleDownloadSelectedReports}
                    disabled={selectedReports.length === 0 || isExporting}
                    className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-slate-950 px-5 py-2.5 text-xs font-black text-white transition hover:bg-blue-950 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-blue-500 dark:hover:bg-blue-400"
                  >
                    {isExporting ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                    {dt('Shkarkim · Zëri Qytetarëve')}
                  </button>
                </div>
              </div>
            </section>
          </>
        )}

        <AdBanner
          position="banner"
          slotIndex={2}
          slotLabel="Pozicioni 3 · Statistikat Fund"
          municipality={selectedMunicipality === 'Të gjitha' ? undefined : selectedMunicipality}
          className="mt-8 max-w-none print:hidden"
        />

      </div>
    </div>
  );
}
