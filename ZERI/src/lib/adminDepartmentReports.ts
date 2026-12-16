import type { Report } from '../types';

export type DepartmentId =
  | 'all'
  | 'mjedis'
  | 'urbanizem'
  | 'ujesjelles'
  | 'energji'
  | 'shendetesi'
  | 'arsim'
  | 'siguri'
  | 'transport'
  | 'qente'
  | 'inspekcion';

export interface DepartmentProfile {
  id: DepartmentId;
  label: string;
  shortLabel: string;
  institution: string;
  level: 'Komunale & Qendrore' | 'Komunale' | 'Qendrore & Publike' | 'Siguri Publike';
  accentClass: string;
  keywords: string[];
}

export const DEPARTMENT_PROFILES: readonly DepartmentProfile[] = [
  {
    id: 'all',
    label: 'Të gjitha Repartet Shtetërore & Komunale',
    shortLabel: 'Të gjitha Repartet',
    institution: 'Institucionet Komunale dhe Qendrore të Republikës së Kosovës',
    level: 'Komunale & Qendrore',
    accentClass: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
    keywords: [],
  },
  {
    id: 'mjedis',
    label: 'Mjedis, Pastrim & Inspekcion Mjedisor',
    shortLabel: 'Mjedis & Pastrim',
    institution: 'Drejtoria e Mjedisit / MMPHI / KRM Pastrimi',
    level: 'Komunale & Qendrore',
    accentClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300',
    keywords: ['mjedis', 'pastrim', 'mbeturina', 'bërllok', 'berllok', 'kontejner', 'park', 'gjelbërim', 'gjelberim', 'ndotje', 'ajër', 'ajer', 'lum', 'pyll', 'ambient', 'deponi', 'mmp', 'ekologji'],
  },
  {
    id: 'urbanizem',
    label: 'Urbanizëm, Rrugë & Infrastrukturë',
    shortLabel: 'Urbanizëm & Rrugë',
    institution: 'Drejtoria e Urbanizmit dhe Infrastrukturës / MMPHI',
    level: 'Komunale & Qendrore',
    accentClass: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300',
    keywords: ['urban', 'infrastruktur', 'rrug', 'grop', 'asfalt', 'trotuar', 'urë', 'ure', 'ndërtim', 'ndertim', 'shesh', 'puset', 'bordur', 'mbikalim', 'nënkalim', 'nenkalim', 'mur', 'rrëshqitje', 'rreshqitje'],
  },
  {
    id: 'ujesjelles',
    label: 'Ujësjellës, Kanalizim & Ujëra të Zeza',
    shortLabel: 'Ujësjellës & Kanalizim',
    institution: 'Kompania Rajonale e Ujësjellësit (KRU) / Drejtoria e Shërbimeve Publike',
    level: 'Qendrore & Publike',
    accentClass: 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300',
    keywords: ['ujë', 'uje', 'ujësjell', 'ujesjell', 'kanalizim', 'gyp', 'rrjedhje', 'përmbyt', 'permbyt', 'kru', 'ujëra', 'ujera', 'hidrant'],
  },
  {
    id: 'energji',
    label: 'Energji Elektrike & Ndriçim Publik',
    shortLabel: 'Energji & Ndriçim',
    institution: 'KEDS / KESCO / Drejtoria e Ndriçimit Publik',
    level: 'Qendrore & Publike',
    accentClass: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-500/20 dark:text-yellow-300',
    keywords: ['energji', 'rrym', 'keds', 'kesco', 'ndriçim', 'ndricim', 'llamb', 'shtyll', 'kabllo', 'trafo', 'elektrik', 'terr'],
  },
  {
    id: 'shendetesi',
    label: 'Shëndetësi, QKMF & Spitale',
    shortLabel: 'Shëndetësi',
    institution: 'Drejtoria e Shëndetësisë / QKMF / SHSKUK / MSh',
    level: 'Komunale & Qendrore',
    accentClass: 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300',
    keywords: ['shëndet', 'shendet', 'spital', 'qkmf', 'shskuk', 'ambulanc', 'mjek', 'barna', 'klinik', 'emergjencë mjekësore', 'urgjenc'],
  },
  {
    id: 'arsim',
    label: 'Arsim, Shkolla & Çerdhe Publike',
    shortLabel: 'Arsim & Shkolla',
    institution: 'Drejtoria Komunale e Arsimit (DKA) / MAShTI',
    level: 'Komunale & Qendrore',
    accentClass: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-300',
    keywords: ['arsim', 'shkoll', 'çerdhe', 'cerdhe', 'kopsht', 'universitet', 'nxënës', 'nxenes', 'dka', 'mashti', 'bibliotek'],
  },
  {
    id: 'siguri',
    label: 'Siguri Publike, Polici & Zjarrfikës',
    shortLabel: 'Siguri & Polici',
    institution: 'Policia e Kosovës / Brigada e Zjarrfikësve / AME',
    level: 'Siguri Publike',
    accentClass: 'bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300',
    keywords: ['siguri', 'polic', 'zjarr', 'rrezik', 'dhun', 'vjedh', 'aksident', 'krim', 'vandal', 'zhurm', 'emergjenc'],
  },
  {
    id: 'transport',
    label: 'Transport Publik, Trafik & Sinjalistikë',
    shortLabel: 'Transport & Trafik',
    institution: 'Drejtoria e Shërbimeve Publike & Trafikut Urban',
    level: 'Komunale',
    accentClass: 'bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-300',
    keywords: ['transport', 'trafik', 'semafor', 'autobus', 'parking', 'parkim', 'sinjalistik', 'shenj', 'zebër', 'zeber', 'stacion', 'qarkullim'],
  },
  {
    id: 'qente',
    label: 'Qen Endacakë & Shërbime Veterinare',
    shortLabel: 'Qen Endacakë',
    institution: 'Agjencia e Ushqimit dhe Veterinarisë (AUV) / Komuna',
    level: 'Komunale & Qendrore',
    accentClass: 'bg-orange-100 text-orange-800 dark:bg-orange-500/20 dark:text-orange-300',
    keywords: ['qen', 'endacak', 'kafsh', 'veterinar', 'auv', 'kafshim'],
  },
  {
    id: 'inspekcion',
    label: 'Inspekcion Komunal & Shërbime Administrative',
    shortLabel: 'Inspekcion Komunal',
    institution: 'Drejtoria e Inspekcionit dhe Administratës Komunale',
    level: 'Komunale',
    accentClass: 'bg-teal-100 text-teal-800 dark:bg-teal-500/20 dark:text-teal-300',
    keywords: ['inspekcion', 'administrat', 'treg', 'ushqim', 'higjien', 'uzurpim', 'leje', 'zyr', 'shërbim'],
  },
];

export function getDepartmentProfile(id: DepartmentId): DepartmentProfile {
  return DEPARTMENT_PROFILES.find((d) => d.id === id) ?? DEPARTMENT_PROFILES[0];
}

export function classifyReportDepartment(report: Report): DepartmentProfile {
  const haystack = [
    report.responsibleInstitution ?? '',
    report.responsibleOffice ?? '',
    report.assignedTo ?? '',
    report.category ?? '',
    report.topicCategory ?? '',
    report.title ?? '',
    report.description ?? '',
  ]
    .join(' ')
    .toLowerCase();

  for (const dept of DEPARTMENT_PROFILES) {
    if (dept.id === 'all') continue;
    if (dept.keywords.some((kw) => haystack.includes(kw))) {
      return dept;
    }
  }
  return getDepartmentProfile('inspekcion');
}

export function getReportPhotoUrls(report: Report): string[] {
  const urls: string[] = [];
  const push = (u?: string) => {
    if (!u || typeof u !== 'string') return;
    const trimmed = u.trim();
    if (!trimmed) return;
    if (!urls.includes(trimmed)) urls.push(trimmed);
  };

  if (Array.isArray(report.images)) {
    report.images.forEach(push);
  }
  if (Array.isArray(report.media)) {
    report.media.forEach((m) => {
      if (m && m.type === 'image') push(m.url);
    });
  }
  if (report.resolvedImage) {
    push(report.resolvedImage);
  }
  return urls;
}

export function getReportMonthKey(createdAt?: string): string {
  if (!createdAt) return '';
  const d = new Date(createdAt);
  if (Number.isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${yyyy}-${mm}`;
}

const SQ_MONTHS = [
  'Janar', 'Shkurt', 'Mars', 'Prill', 'Maj', 'Qershor',
  'Korrik', 'Gusht', 'Shtator', 'Tetor', 'Nëntor', 'Dhjetor',
];

export function formatMonthKeyLabel(monthKey: string): string {
  if (!monthKey || monthKey === 'all') return 'Të gjithë muajt';
  const [y, m] = monthKey.split('-');
  const idx = Number(m) - 1;
  if (!y || Number.isNaN(idx) || idx < 0 || idx > 11) return monthKey;
  return `${SQ_MONTHS[idx]} ${y}`;
}

export function buildRecentMonthOptions(reports: Report[]): string[] {
  const set = new Set<string>();
  const now = new Date();
  for (let i = 0; i < 12; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    set.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  reports.forEach((r) => {
    const k = getReportMonthKey(r.createdAt);
    if (k) set.add(k);
  });
  return Array.from(set).sort((a, b) => b.localeCompare(a));
}

export function formatDateTimeSq(iso?: string): { date: string; time: string; full: string } {
  if (!iso) return { date: '—', time: '—', full: '—' };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: '—', time: '—', full: '—' };
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return {
    date: `${dd}.${mm}.${yyyy}`,
    time: `${hh}:${min}`,
    full: `${dd}.${mm}.${yyyy} ${hh}:${min}`,
  };
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function csvSafeCell(value: unknown): string {
  const raw = String(value ?? '').replace(/\r?\n/g, ' ').trim();
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export interface MonthlyDossierMeta {
  department: DepartmentProfile;
  municipalityLabel: string;
  monthLabel: string;
  generatedBy: string;
  generatedAt: string;
}

export function buildMonthlyCsv(reports: Report[]): string {
  const headers = [
    'Nr',
    'Data',
    'Ora',
    'Track ID',
    'Komuna',
    'Lagjja',
    'Adresa',
    'GPS Lat',
    'GPS Lng',
    'Google Maps',
    'Reparti Shtetëror / Komunal',
    'Institucioni Përgjegjës',
    'Kategoria',
    'Zona',
    'Titulli i Dëmtimit',
    'Përshkrimi i Dëmtimit',
    'Urgjenca',
    'Statusi',
    'Numri i Fotove',
    'Lidhjet e Fotove',
  ];

  const rows = reports.map((r, index) => {
    const dtParts = formatDateTimeSq(r.createdAt);
    const dept = classifyReportDepartment(r);
    const photos = getReportPhotoUrls(r);
    const hasCoords = Boolean(r.location?.lat && r.location?.lng);
    const mapsUrl = hasCoords
      ? `https://www.google.com/maps?q=${r.location.lat},${r.location.lng}`
      : '';
    return [
      index + 1,
      dtParts.date,
      dtParts.time,
      r.trackingId || r.id.slice(0, 8).toUpperCase(),
      r.location?.municipality || '—',
      r.location?.neighborhood || '',
      r.location?.address || '',
      hasCoords ? r.location.lat.toFixed(6) : '',
      hasCoords ? r.location.lng.toFixed(6) : '',
      mapsUrl,
      dept.label,
      r.responsibleInstitution || dept.institution,
      r.category || '—',
      r.zone === 'rural' ? 'Rurale' : r.zone === 'urban' ? 'Urbane' : '—',
      r.title || '—',
      r.description || '',
      r.urgency || '—',
      r.status || '—',
      photos.length,
      photos.join(' | '),
    ].map(csvSafeCell).join(',');
  });

  return '\uFEFF' + [headers.map(csvSafeCell).join(','), ...rows].join('\r\n');
}

export function downloadBlobFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildMonthlyDossierHtml(reports: Report[], meta: MonthlyDossierMeta): string {
  const total = reports.length;
  const criticalCount = reports.filter((r) => r.urgency === 'Kritike').length;
  const highCount = reports.filter((r) => r.urgency === 'E lartë').length;
  const resolvedCount = reports.filter((r) => r.status === 'Resolved' || r.status === 'Closed').length;
  const withPhotosCount = reports.filter((r) => getReportPhotoUrls(r).length > 0).length;
  const totalPhotos = reports.reduce((acc, r) => acc + getReportPhotoUrls(r).length, 0);
  const resolutionRate = total > 0 ? Math.round((resolvedCount / total) * 100) : 0;

  // Department breakdown
  const deptCounts = new Map<string, { label: string; total: number; critical: number; resolved: number }>();
  reports.forEach((r) => {
    const d = classifyReportDepartment(r);
    const cur = deptCounts.get(d.id) ?? { label: d.label, total: 0, critical: 0, resolved: 0 };
    cur.total += 1;
    if (r.urgency === 'Kritike' || r.urgency === 'E lartë') cur.critical += 1;
    if (r.status === 'Resolved' || r.status === 'Closed') cur.resolved += 1;
    deptCounts.set(d.id, cur);
  });

  const deptRowsHtml = Array.from(deptCounts.values())
    .sort((a, b) => b.total - a.total)
    .map(
      (row) => `
      <tr>
        <td>${escapeHtml(row.label)}</td>
        <td class="num"><strong>${row.total}</strong></td>
        <td class="num">${row.critical}</td>
        <td class="num">${row.resolved}</td>
        <td class="num">${row.total > 0 ? Math.round((row.resolved / row.total) * 100) : 0}%</td>
      </tr>`
    )
    .join('');

  const reportCardsHtml = reports
    .map((r, idx) => {
      const dtParts = formatDateTimeSq(r.createdAt);
      const dept = classifyReportDepartment(r);
      const photos = getReportPhotoUrls(r);
      const track = r.trackingId || r.id.slice(0, 8).toUpperCase();
      const hasCoords = Boolean(r.location?.lat && r.location?.lng);
      const coordsText = hasCoords ? `${r.location.lat.toFixed(5)}, ${r.location.lng.toFixed(5)}` : 'Pa GPS';
      const mapsLink = hasCoords
        ? `<a href="https://www.google.com/maps?q=${r.location.lat},${r.location.lng}" target="_blank" rel="noopener noreferrer" class="map-link">Hap në Google Maps ↗</a>`
        : '';

      const urgencyClass =
        r.urgency === 'Kritike'
          ? 'badge-crit'
          : r.urgency === 'E lartë'
          ? 'badge-high'
          : r.urgency === 'Mesatare'
          ? 'badge-med'
          : 'badge-low';

      const photosHtml =
        photos.length > 0
          ? `<div class="photo-grid">
              ${photos
                .map(
                  (url, pIdx) => `
                  <figure class="photo-item">
                    <img src="${escapeHtml(url)}" alt="Dëshmia #${pIdx + 1} — ${escapeHtml(track)}" loading="eager" />
                    <figcaption>Foto ${pIdx + 1} · ${escapeHtml(track)}</figcaption>
                  </figure>`
                )
                .join('')}
            </div>`
          : `<div class="no-photo">Pa fotografi të bashkëngjitura për këtë raportim.</div>`;

      return `
      <article class="case-card">
        <div class="case-head">
          <div class="case-head-left">
            <span class="case-num">#${idx + 1}</span>
            <span class="track-id">${escapeHtml(track)}</span>
            <span class="badge ${urgencyClass}">${escapeHtml(r.urgency)}</span>
            <span class="badge badge-status">${escapeHtml(r.status)}</span>
          </div>
          <div class="case-date">${escapeHtml(dtParts.full)}</div>
        </div>

        <h3 class="case-title">${escapeHtml(r.title)}</h3>

        <div class="meta-grid">
          <div><span class="meta-k">Reparti:</span> <span class="meta-v">${escapeHtml(dept.label)}</span></div>
          <div><span class="meta-k">Institucioni:</span> <span class="meta-v">${escapeHtml(r.responsibleInstitution || dept.institution)}</span></div>
          <div><span class="meta-k">Komuna:</span> <span class="meta-v">${escapeHtml(r.location?.municipality || '—')}${r.location?.neighborhood ? ` · ${escapeHtml(r.location.neighborhood)}` : ''}</span></div>
          <div><span class="meta-k">Adresa:</span> <span class="meta-v">${escapeHtml(r.location?.address || 'E papërcaktuar')}</span></div>
          <div><span class="meta-k">Koordinata GPS:</span> <span class="meta-v mono">${escapeHtml(coordsText)} ${mapsLink}</span></div>
          <div><span class="meta-k">Kategoria:</span> <span class="meta-v">${escapeHtml(r.category || '—')}</span></div>
        </div>

        <div class="damage-box">
          <div class="damage-label">Përshkrimi i Dëmtimit / Problemit</div>
          <p>${escapeHtml(r.description || 'Nuk ka përshkrim shtesë.')}</p>
        </div>

        ${photosHtml}
      </article>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="sq">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Raport Mujor Institucional — ${escapeHtml(meta.department.shortLabel)} — ${escapeHtml(meta.municipalityLabel)} (${escapeHtml(meta.monthLabel)})</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px;
      font-family: 'Segoe UI', system-ui, -apple-system, Roboto, Arial, sans-serif;
      color: #0f172a;
      background: #f8fafc;
      line-height: 1.5;
      font-size: 13px;
    }
    .sheet {
      max-width: 1020px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 14px;
      padding: 32px 36px;
      box-shadow: 0 12px 32px rgba(15, 23, 42, 0.06);
    }
    .toolbar {
      display: flex;
      justify-content: flex-end;
      gap: 10px;
      margin-bottom: 18px;
    }
    .btn-print {
      background: #1d4ed8;
      color: #fff;
      border: none;
      padding: 9px 18px;
      border-radius: 8px;
      font-weight: 700;
      font-size: 12px;
      cursor: pointer;
    }
    .btn-print:hover { background: #1e40af; }
    .doc-header {
      border-bottom: 3px solid #1e3a8a;
      padding-bottom: 18px;
      margin-bottom: 22px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 20px;
    }
    .kicker {
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: #1d4ed8;
      margin-bottom: 4px;
    }
    h1 {
      margin: 0 0 6px 0;
      font-size: 22px;
      color: #0f172a;
      letter-spacing: -0.02em;
    }
    .subtitle {
      margin: 0;
      color: #475569;
      font-size: 13px;
    }
    .doc-stamp {
      text-align: right;
      font-size: 11px;
      color: #475569;
      background: #f1f5f9;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 10px 14px;
      min-width: 230px;
    }
    .doc-stamp strong { color: #0f172a; }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      gap: 10px;
      margin-bottom: 22px;
    }
    .kpi {
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 12px 14px;
      background: #f8fafc;
    }
    .kpi-label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.06em; color: #64748b; font-weight: 700; }
    .kpi-val { font-size: 22px; font-weight: 800; color: #0f172a; margin-top: 4px; }
    .kpi-val.red { color: #dc2626; }
    .kpi-val.green { color: #059669; }
    .section-title {
      font-size: 13px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #1e3a8a;
      margin: 24px 0 10px 0;
      padding-bottom: 6px;
      border-bottom: 1px solid #e2e8f0;
    }
    table.summary {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 22px;
      font-size: 12px;
    }
    table.summary th, table.summary td {
      border: 1px solid #e2e8f0;
      padding: 8px 10px;
      text-align: left;
    }
    table.summary th {
      background: #f1f5f9;
      font-weight: 700;
      color: #334155;
      font-size: 11px;
      text-transform: uppercase;
    }
    table.summary td.num, table.summary th.num { text-align: right; }
    .case-card {
      border: 1px solid #cbd5e1;
      border-radius: 12px;
      padding: 16px 18px;
      margin-bottom: 16px;
      background: #ffffff;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .case-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 8px;
      padding-bottom: 8px;
      border-bottom: 1px solid #f1f5f9;
    }
    .case-head-left { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .case-num { font-weight: 800; color: #1d4ed8; font-size: 12px; }
    .track-id { font-family: ui-monospace, Consolas, monospace; font-weight: 700; background: #f1f5f9; padding: 2px 7px; border-radius: 5px; font-size: 11px; }
    .case-date { font-size: 11px; font-weight: 700; color: #475569; }
    .badge { font-size: 10px; font-weight: 800; padding: 2px 8px; border-radius: 999px; text-transform: uppercase; letter-spacing: 0.04em; }
    .badge-crit { background: #fee2e2; color: #b91c1c; }
    .badge-high { background: #ffedd5; color: #c2410c; }
    .badge-med { background: #fef3c7; color: #b45309; }
    .badge-low { background: #dcfce7; color: #15803d; }
    .badge-status { background: #e0e7ff; color: #3730a3; }
    .case-title { margin: 0 0 10px 0; font-size: 15px; color: #0f172a; }
    .meta-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 6px 16px;
      font-size: 12px;
      margin-bottom: 10px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 10px 12px;
    }
    .meta-k { font-weight: 700; color: #64748b; }
    .meta-v { color: #0f172a; font-weight: 500; }
    .mono { font-family: ui-monospace, Consolas, monospace; font-size: 11px; }
    .map-link { color: #1d4ed8; text-decoration: none; font-weight: 700; margin-left: 6px; font-family: inherit; }
    .damage-box {
      border-left: 3px solid #1d4ed8;
      background: #f8fafc;
      padding: 8px 12px;
      border-radius: 0 8px 8px 0;
      margin-bottom: 12px;
    }
    .damage-label { font-size: 10px; font-weight: 800; text-transform: uppercase; color: #475569; margin-bottom: 3px; }
    .damage-box p { margin: 0; color: #1e293b; white-space: pre-wrap; }
    .photo-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
      gap: 10px;
      margin-top: 8px;
    }
    .photo-item {
      margin: 0;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      overflow: hidden;
      background: #f8fafc;
    }
    .photo-item img {
      width: 100%;
      height: 150px;
      object-fit: cover;
      display: block;
    }
    .photo-item figcaption {
      font-size: 10px;
      color: #64748b;
      padding: 4px 8px;
      font-weight: 600;
    }
    .no-photo {
      font-size: 11px;
      color: #94a3b8;
      font-style: italic;
      padding: 6px 0;
    }
    .doc-footer {
      margin-top: 28px;
      padding-top: 14px;
      border-top: 1px solid #cbd5e1;
      display: flex;
      justify-content: space-between;
      font-size: 11px;
      color: #64748b;
    }
    @media print {
      body { background: #fff; padding: 0; }
      .sheet { border: none; box-shadow: none; padding: 12px; max-width: 100%; }
      .toolbar { display: none !important; }
      .kpi-grid { grid-template-columns: repeat(5, 1fr); }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="toolbar">
      <button id="btn-print" type="button" class="btn-print">Printo / Ruaj si PDF</button>
    </div>

    <header class="doc-header">
      <div>
        <div class="kicker">Zëri Qytetarëve · Raport Zyrtar Mujor GIS</div>
        <h1>${escapeHtml(meta.department.label)}</h1>
        <p class="subtitle">Institucioni Përgjegjës: <strong>${escapeHtml(meta.department.institution)}</strong></p>
      </div>
      <div class="doc-stamp">
        <div><strong>Periudha:</strong> ${escapeHtml(meta.monthLabel)}</div>
        <div><strong>Komuna / Zona:</strong> ${escapeHtml(meta.municipalityLabel)}</div>
        <div><strong>Gjeneruar më:</strong> ${escapeHtml(meta.generatedAt)}</div>
        <div><strong>Përgatitur nga:</strong> ${escapeHtml(meta.generatedBy)}</div>
      </div>
    </header>

    <section class="kpi-grid">
      <div class="kpi"><div class="kpi-label">Raportime Gjithsej</div><div class="kpi-val">${total}</div></div>
      <div class="kpi"><div class="kpi-label">Kritike</div><div class="kpi-val red">${criticalCount}</div></div>
      <div class="kpi"><div class="kpi-label">Urgjencë e Lartë</div><div class="kpi-val">${highCount}</div></div>
      <div class="kpi"><div class="kpi-label">Me Foto (${totalPhotos} foto)</div><div class="kpi-val">${withPhotosCount}</div></div>
      <div class="kpi"><div class="kpi-label">Të Zgjidhura</div><div class="kpi-val green">${resolvedCount} (${resolutionRate}%)</div></div>
    </section>

    <div class="section-title">1. Përmbledhja sipas Reparteve Shtetërore & Komunale</div>
    <table class="summary">
      <thead>
        <tr>
          <th>Reparti / Drejtoria</th>
          <th class="num">Totali</th>
          <th class="num">Kritike / Të Larta</th>
          <th class="num">Të Zgjidhura</th>
          <th class="num">Shkalla (%)</th>
        </tr>
      </thead>
      <tbody>
        ${deptRowsHtml || '<tr><td colspan="5">Nuk ka të dhëna për filtrat e zgjedhur.</td></tr>'}
      </tbody>
    </table>

    <div class="section-title">2. Dosja e Detajuar e Raportimeve (Data, Lokacioni, Dëmtimi & Fotot)</div>
    ${reportCardsHtml || '<p>Nuk u gjet asnjë raportim për këtë periudhë dhe repart.</p>'}

    <footer class="doc-footer">
      <span>Zëri Qytetarëve — Platforma Kombëtare e Angazhimit Qytetar (zeriqytetarve.com)</span>
      <span>Dokument zyrtar i gjeneruar nga Harta Interaktive GIS</span>
    </footer>
  </div>
</body>
</html>`;
}

export function openMonthlyPdfPrintWindow(reports: Report[], meta: MonthlyDossierMeta): boolean {
  const html = buildMonthlyDossierHtml(reports, meta);
  // Do NOT pass noopener/noreferrer in windowFeatures: per HTML spec that forces
  // window.open() to return null even when the tab opens, aborting document.write().
  const win = window.open('', '_blank', 'width=1100,height=840');
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  try {
    win.opener = null;
  } catch {
    // Ignore read-only opener in strict sandboxes
  }
  // Bind print button programmatically to satisfy CSP `script-src-attr 'none'`.
  win.document.getElementById('btn-print')?.addEventListener('click', () => {
    try {
      win.print();
    } catch {
      // Ignore print dialog cancellation
    }
  });
  win.focus();
  window.setTimeout(() => {
    try {
      win.print();
    } catch {
      // User can click the built-in Printo / Ruaj si PDF button
    }
  }, 500);
  return true;
}
