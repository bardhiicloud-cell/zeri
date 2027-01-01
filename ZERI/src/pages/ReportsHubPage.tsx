import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import toast from 'react-hot-toast';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  FileText,
  FolderOpen,
  HeartPulse,
  HelpCircle,
  Loader2,
  MapPin,
  Megaphone,
  MessageSquareText,
  PlusCircle,
  Search,
  ShieldCheck,
  Trash2,
  Video,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { dt } from '@/src/lib/dt';
import { auth, db } from '../lib/firebase';
import { cn } from '../lib/utils';
import { getGuestReportHistory, removeGuestReportHistory } from '../lib/session';
import { askConfirm } from '../lib/dialogs';
import {
  lookupTrackingId,
  normalizeTrackingId,
  TRACKING_ID_PATTERN,
  TrackLookupError,
  type PublicTrackView,
} from '../lib/trackApi';
import { lookupDonationDirect } from '../lib/directSubmissions';
import { apiReady } from '../lib/apiAvailability';
import { fetchWithTimeout, isJsonResponse } from '../lib/timeouts';
import { scanImageForTrackId } from '../lib/aiMediaScanner';
import { MunicipalityShield } from '../components/MunicipalityShield';
import AdBanner from '../components/AdBanner.tsx';
import { CitizenRightsStrip } from '../components/CitizenRightsStrip';

type Kind = 'report' | 'news' | 'donation' | 'health';

interface RowMedia {
  type: 'image' | 'video' | 'document' | 'audio';
  url: string;
  name?: string;
}

interface Row {
  docId?: string;
  trackingId: string;
  title: string;
  description?: string;
  category?: string;
  urgency?: string;
  address?: string;
  institution?: string;
  media?: RowMedia[];
  kind: Kind;
  status: string | null;
  municipality: string;
  createdAt: string | null;
}

const KIND: Record<Kind, { label: string; prefix: string; icon: typeof FileText; tone: string }> = {
  report: {
    label: 'Raportim',
    prefix: 'ZQ-',
    icon: FileText,
    tone: 'bg-blue-50 text-blue-700 dark:bg-blue-950/45 dark:text-blue-300',
  },
  news: {
    label: 'Lajm',
    prefix: 'LJ-',
    icon: Megaphone,
    tone: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/45 dark:text-emerald-300',
  },
  donation: {
    label: 'Donacion',
    prefix: 'DN-',
    icon: Wallet,
    tone: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/45 dark:text-indigo-300',
  },
  health: {
    label: 'Rast shëndetësor',
    prefix: 'HC-',
    icon: HeartPulse,
    tone: 'bg-rose-50 text-rose-700 dark:bg-rose-950/45 dark:text-rose-300',
  },
};

export function kindOf(trackingId: string): Kind {
  if (trackingId.startsWith('LJ-')) return 'news';
  if (trackingId.startsWith('DN-')) return 'donation';
  if (trackingId.startsWith('HC-')) return 'health';
  return 'report';
}

const SECTOR_PREFIX = /^(LJ|DN|HC)-[A-Z0-9]{4,12}(-[A-Z0-9]{2,8})?$/;

const SECTOR_STAGE: Record<string, string> = {
  submitted: 'Në pritje',
  pending: 'Në pritje',
  accepted: 'U pranua',
  in_editing: 'Në përpunim',
  published: 'U publikua',
  approved: 'U aprovua',
  verified: 'U verifikua',
  resolved: 'U zgjidh',
  rejected: 'U refuzua',
};

const SQ_MONTHS = [
  'Janar',
  'Shkurt',
  'Mars',
  'Prill',
  'Maj',
  'Qershor',
  'Korrik',
  'Gusht',
  'Shtator',
  'Tetor',
  'Nëntor',
  'Dhjetor',
];

function formatDate(iso: string | null | undefined, withTime = false): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const day = `${d.getDate()} ${SQ_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  return withTime
    ? `${day}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
    : day;
}

const toIso = (value: unknown): string | null => {
  if (!value) return null;
  const v = value as { toDate?: () => Date };
  const date = typeof v.toDate === 'function' ? v.toDate() : new Date(value as string);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

type Step = 0 | 1 | 2 | 3;
interface Plain {
  step: Step;
  headline: string;
  detail: string;
  tone: 'wait' | 'go' | 'done' | 'no';
}

export function plainStatus(status: string): Plain {
  switch (status) {
    case 'Approved':
      return {
        step: 1,
        headline: 'U pranua',
        detail: 'Raporti juaj u verifikua nga stafi dhe po i përcillet institucionit përgjegjës.',
        tone: 'go',
      };
    case 'Assigned':
      return {
        step: 2,
        headline: 'Te institucioni',
        detail: 'Institucioni përgjegjës e ka marrë rastin përsipër për trajtim.',
        tone: 'go',
      };
    case 'In Progress':
      return {
        step: 2,
        headline: 'Po punohet',
        detail: 'Institucioni po punon aktivisht në terren për zgjidhjen e problemit.',
        tone: 'go',
      };
    case 'Overdue':
      return {
        step: 2,
        headline: 'Me vonesë',
        detail: 'Afati zyrtar i përgjigjes ka kaluar. Platforma e ka shënuar publikisht dhe po e ndjek.',
        tone: 'wait',
      };
    case 'Resolved':
      return {
        step: 3,
        headline: 'U zgjidh',
        detail: 'Institucioni deklaroi me dëshmi se problemi është zgjidhur.',
        tone: 'done',
      };
    case 'Closed':
      return {
        step: 3,
        headline: 'U mbyll',
        detail: 'Zgjidhja u verifikua dhe rasti u mbyll me sukses.',
        tone: 'done',
      };
    case 'Rejected':
      return {
        step: 1,
        headline: 'Nuk u pranua',
        detail: 'Raporti nuk u pranua për publikim pas shqyrtimit.',
        tone: 'no',
      };
    default:
      return {
        step: 0,
        headline: 'Në pritje',
        detail: 'Raporti u ruajt me siguri dhe po pret shqyrtimin nga stafi. Nuk shfaqet publikisht ende.',
        tone: 'wait',
      };
  }
}

function sectorPlain(status: string | null): Plain {
  const s = (status || '').toLowerCase();
  if (s === 'rejected') {
    return {
      step: 1,
      headline: 'U refuzua',
      detail: 'Dërgesa nuk kaloi kriteret e verifikimit.',
      tone: 'no',
    };
  }
  if (['published', 'approved', 'verified', 'resolved'].includes(s)) {
    return {
      step: 3,
      headline: SECTOR_STAGE[s] || 'U publikua',
      detail: 'Dërgesa u verifikua dhe u miratua zyrtarisht.',
      tone: 'done',
    };
  }
  if (['accepted', 'in_editing'].includes(s)) {
    return {
      step: 2,
      headline: SECTOR_STAGE[s] || 'Në përpunim',
      detail: 'Redaksia ose stafi po e përgatit rastin.',
      tone: 'go',
    };
  }
  return {
    step: 0,
    headline: 'Në pritje',
    detail: 'Dërgesa është ruajtur dhe pret shqyrtimin e stafit.',
    tone: 'wait',
  };
}

const STEPS = ['1. Dërguar', '2. Shqyrtuar', '3. Në proces', '4. Përfunduar'];

const TONE = {
  wait: 'bg-amber-50 text-amber-900 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/30',
  go: 'bg-blue-50 text-blue-900 ring-blue-200 dark:bg-blue-500/10 dark:text-blue-200 dark:ring-blue-500/30',
  done: 'bg-emerald-50 text-emerald-900 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-200 dark:ring-emerald-500/30',
  no: 'bg-rose-50 text-rose-900 ring-rose-200 dark:bg-rose-500/10 dark:text-rose-200 dark:ring-rose-500/30',
} as const;

function CopyId({ id }: { id: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async (e) => {
        e.stopPropagation();
        try {
          await navigator.clipboard.writeText(id);
          setDone(true);
          window.setTimeout(() => setDone(false), 1500);
        } catch {
          /* no clipboard */
        }
      }}
      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/80 bg-slate-100 px-2.5 py-1 font-mono text-xs font-bold text-slate-800 transition hover:border-blue-400 hover:text-blue-700 dark:border-white/10 dark:bg-white/10 dark:text-slate-200"
      aria-label={dt('Kopjo Track ID')}
    >
      <span>{id}</span>
      {done ? (
        <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
      ) : (
        <Copy className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
      )}
    </button>
  );
}

function StatusCard({ report, onClose }: { report: PublicTrackView; onClose: () => void }) {
  const plain = plainStatus(report.status);
  const response = report.officialResponses[report.officialResponses.length - 1];
  const mediaItems = report.evidence.items || [];
  const photos = mediaItems.filter((m) => m.type === 'image');
  const videos = mediaItems.filter((m) => m.type === 'video');
  const rejected = report.status === 'Rejected';

  return (
    <section
      aria-live="polite"
      className="overflow-hidden rounded-[26px] border-2 border-blue-500/35 bg-white shadow-lg dark:border-blue-400/30 dark:bg-slate-900"
    >
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-slate-50/70 p-5 dark:border-white/10 dark:bg-slate-800/40">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <CopyId id={report.trackingId} />
            {report.municipality && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 dark:border-white/10 dark:bg-slate-900 dark:text-slate-200">
                <MunicipalityShield name={report.municipality} size="xs" />
                <span>{report.municipality}</span>
              </span>
            )}
          </div>
          <h2 className="mt-2.5 font-serif text-xl font-black leading-snug text-slate-900 dark:text-white">
            {report.title || dt('Raportim')}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={dt('Mbyll')}
          className="rounded-xl p-2 text-slate-600 transition hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-white/10"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-4 p-4 sm:p-5">
        <div className={cn('rounded-2xl p-3.5 ring-1', TONE[plain.tone])}>
          <p className="flex items-center gap-2 text-sm font-black sm:text-base">
            {plain.tone === 'done' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : plain.tone === 'no' ? (
              <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-current" aria-hidden="true" />
            )}
            <span>{plain.headline}</span>
          </p>
          <p className="mt-1 text-xs leading-relaxed opacity-90 sm:text-sm">{plain.detail}</p>
          {rejected && report.rejection?.reason && (
            <p className="mt-1.5 text-xs sm:text-sm">
              <b>{dt('Arsyeja')}:</b> {report.rejection.reason}
            </p>
          )}
        </div>

        {!rejected && (
          <ol className="grid grid-cols-4 gap-1.5" aria-label={dt('Ecuria')}>
            {STEPS.map((label, i) => {
              const active = i <= plain.step;
              return (
                <li key={label} className="text-center">
                  <span
                    className={cn(
                      'block h-1.5 rounded-full transition-colors',
                      active
                        ? plain.tone === 'done'
                          ? 'bg-emerald-500'
                          : 'bg-blue-600'
                        : 'bg-slate-200 dark:bg-white/10',
                    )}
                  />
                  <span
                    className={cn(
                      'mt-1 block truncate text-[10.5px] font-bold sm:text-xs',
                      active ? 'text-slate-900 dark:text-white' : 'text-slate-400',
                    )}
                  >
                    {label}
                  </span>
                </li>
              );
            })}
          </ol>
        )}

        <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4 sm:gap-2.5">
          <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/50">
            <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{dt('Komuna')}</dt>
            <dd className="mt-0.5 truncate font-bold text-slate-900 dark:text-white">{report.municipality || '—'}</dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/50">
            <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{dt('Dërguar')}</dt>
            <dd className="mt-0.5 truncate font-bold text-slate-900 dark:text-white">{formatDate(report.createdAt)}</dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/50">
            <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{dt('Kategoria')}</dt>
            <dd className="mt-0.5 line-clamp-1 font-bold text-slate-900 dark:text-white">{report.category || '—'}</dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/50">
            <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{dt('Institucioni')}</dt>
            <dd className="mt-0.5 line-clamp-1 font-bold text-slate-900 dark:text-white">{report.institution.name || 'Në caktim'}</dd>
          </div>
        </dl>

        {/* Clean Reported Text & Address */}
        {(report.description || report.address || report.urgency) && (
          <div className="space-y-2 rounded-2xl border border-slate-200/80 bg-white p-3.5 dark:border-white/10 dark:bg-slate-800/40">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <p className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Përshkrimi yt
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                {report.urgency && (
                  <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10.5px] font-extrabold text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                    {report.urgency}
                  </span>
                )}
                {report.address && report.address !== 'Nuk ka adresë' && (
                  <span className="inline-flex max-w-[220px] items-center gap-1 truncate rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold text-slate-700 dark:bg-white/10 dark:text-slate-200">
                    <MapPin className="h-3 w-3 shrink-0 text-blue-600 dark:text-cyan-400" aria-hidden="true" />
                    <span className="truncate">{report.address}</span>
                  </span>
                )}
              </div>
            </div>
            {report.description ? (
              <p className="whitespace-pre-line text-sm leading-relaxed text-slate-800 dark:text-slate-100">
                {report.description}
              </p>
            ) : (
              <p className="text-xs italic text-slate-500 dark:text-slate-400">
                Pa përshkrim shtesë.
              </p>
            )}
          </div>
        )}

        {response && (
          <div className="rounded-2xl border border-blue-200/70 bg-blue-50/50 p-4 dark:border-blue-500/25 dark:bg-blue-950/25">
            <p className="flex items-center gap-2 text-xs font-black text-blue-900 dark:text-blue-200">
              <MessageSquareText className="h-4 w-4" aria-hidden="true" />
              {dt('Përgjigjja e institucionit')} · {formatDate(response.date)}
            </p>
            <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-800 dark:text-slate-100">
              {response.text}
            </p>
          </div>
        )}

        {/* Full Reported Evidence: Photos, Videos & Media Verification Notice */}
        {(photos.length > 0 || videos.length > 0 || report.evidence.totalCount > 0) && (
          <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 dark:border-white/10 dark:bg-slate-800/35">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                Dëshmitë e Raportuara ({Math.max(report.evidence.totalCount, photos.length + videos.length)})
              </p>
              {!report.evidence.published && report.evidence.totalCount > 0 && (
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                  Në verifikim privat
                </span>
              )}
            </div>

            {photos.length > 0 && (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {photos.map((p, idx) => (
                  <a
                    key={`${p.url}-${idx}`}
                    href={p.url}
                    target="_blank"
                    rel="noreferrer"
                    className="group relative overflow-hidden rounded-xl ring-1 ring-slate-200 dark:ring-white/10"
                  >
                    <img
                      src={p.url}
                      alt={`Dëshmia foto ${idx + 1}`}
                      loading="lazy"
                      className="aspect-square w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  </a>
                ))}
              </div>
            )}

            {videos.length > 0 && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {videos.map((v, idx) => (
                  <video
                    key={`${v.url}-${idx}`}
                    src={v.url}
                    controls
                    playsInline
                    preload="metadata"
                    className="max-h-64 w-full rounded-xl bg-slate-950 ring-1 ring-slate-200 dark:ring-white/10"
                  />
                ))}
              </div>
            )}

            {photos.length === 0 && videos.length === 0 && report.evidence.totalCount > 0 && (
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Keni bashkëngjitur {report.evidence.totalCount} skedar(ë) dëshmie. Ato ruhen të mbrojtura dhe shfaqen publikisht sapo raportimi të miratohet nga moderatori.
              </p>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-5 py-3.5 text-xs dark:border-white/10 dark:bg-slate-800/40">
        <span className="font-semibold text-slate-600 dark:text-slate-400">
          {dt('Përditësuar')}: {formatDate(report.lastUpdate ?? report.createdAt, true)}
        </span>
        <Link
          to={`/trackid/detaje?id=${encodeURIComponent(report.trackingId)}`}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[#0b1f3a] px-3.5 font-black text-white transition hover:bg-blue-900 dark:bg-blue-600"
        >
          <span>Hap dosjen e plotë</span>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}

interface SectorStatus {
  kind: 'news' | 'donation' | 'health';
  reference: string;
  stage: string;
  rejected: boolean;
  updatedAt: string | null;
  createdAt: string | null;
}

function SectorCard({ status, onClose }: { status: SectorStatus; onClose: () => void }) {
  const kind = KIND[status.kind];
  const Icon = kind.icon;
  return (
    <section
      aria-live="polite"
      className="rounded-[26px] border-2 border-blue-500/35 bg-white p-5 shadow-lg dark:border-blue-400/30 dark:bg-slate-900"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl', kind.tone)}>
            <Icon className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-400">
              {dt(kind.label)}
            </p>
            <div className="mt-1">
              <CopyId id={status.reference} />
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={dt('Mbyll')}
          className="rounded-xl p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/10"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      <div className="mt-4 rounded-2xl border border-slate-100 bg-slate-50/80 p-4 dark:border-white/10 dark:bg-slate-800/40">
        <span
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-black',
            status.rejected
              ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
              : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
          )}
        >
          {status.rejected ? (
            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {dt(status.stage)}
        </span>
        <p className="mt-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          Për mbrojtjen e privatësisë dhe burimit tuaj, të dhënat personale nuk shfaqen publikisht. Këtu pasqyrohet faza zyrtare e shqyrtimit.
        </p>
        <p className="mt-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
          {dt('Dërguar')}: {formatDate(status.createdAt, true)}
          {status.updatedAt ? ` · ${dt('Përditësuar')}: ${formatDate(status.updatedAt, true)}` : ''}
        </p>
      </div>
    </section>
  );
}

type Phase =
  | { kind: 'idle' }
  | { kind: 'loading'; id: string }
  | { kind: 'error'; message: string }
  | { kind: 'found'; report: PublicTrackView }
  | { kind: 'sector'; status: SectorStatus };

async function lookupSector(trackingId: string): Promise<SectorStatus> {
  if (!(await apiReady())) {
    if (trackingId.startsWith('DN-')) {
      const found = await lookupDonationDirect(trackingId).catch(() => {
        throw new TrackLookupError(
          'network',
          'Kërkimi nuk u krye. Kontrolloni lidhjen dhe provoni përsëri.',
        );
      });
      if (!found) throw new TrackLookupError('not_found', 'Nuk u gjet asnjë dërgesë me këtë kod.');
      return found;
    }
    throw new TrackLookupError(
      'network',
      'Kodi juaj është i ruajtur dhe redaksia e ka marrë. Faza e lajmeve dhe rasteve shëndetësore shfaqet këtu kur serveri i platformës të jetë aktiv.',
    );
  }
  const response = await fetchWithTimeout(
    `/api/v1/public/submission-status?ref=${encodeURIComponent(trackingId)}`,
    { cache: 'no-store' },
    20000,
  );
  if (!isJsonResponse(response)) {
    throw new TrackLookupError(
      'network',
      'Shërbimi i ndjekjes nuk është i arritshëm tani. Provoni përsëri pas pak.',
    );
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new TrackLookupError(
      response.status === 404 ? 'not_found' : 'server',
      String((body as { error?: string }).error ?? 'Kërkimi nuk u krye.'),
    );
  }
  return body as SectorStatus;
}

export default function ReportsHubPage({ mode = 'mine' }: { mode?: 'track' | 'mine' }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [input, setInput] = useState(searchParams.get('id') || '');
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [scanningPhoto, setScanningPhoto] = useState(false);
  const [kindFilter, setKindFilter] = useState<'all' | Kind>('all');
  const [showGuide, setShowGuide] = useState(false);

  const resultRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const photoScanInputRef = useRef<HTMLInputElement | null>(null);

  const [deviceRows, setDeviceRows] = useState<Row[]>(() =>
    getGuestReportHistory().map((item) => {
      const normalizedMedia: RowMedia[] = Array.isArray(item.media) && item.media.length > 0
        ? item.media.filter((m) => Boolean(m?.url)).map((m) => ({
            url: m.url,
            type: m.type || 'image',
            name: m.name,
          }))
        : Array.isArray(item.images)
          ? item.images.filter(Boolean).map((url) => ({ url, type: 'image' as const }))
          : [];
      return {
        trackingId: item.trackingId,
        title: item.title || dt('Pa titull'),
        description: item.description || '',
        category: item.category || '',
        urgency: item.urgency || '',
        address: item.address || '',
        institution: item.responsibleInstitution || '',
        media: normalizedMedia,
        kind: kindOf(item.trackingId),
        status: item.status ?? null,
        municipality: item.municipality ?? '',
        createdAt: item.createdAt ?? null,
      };
    }),
  );
  const [accountRows, setAccountRows] = useState<Row[]>([]);
  const [uid, setUid] = useState<string | null>(auth.currentUser?.uid ?? null);

  useEffect(() => onAuthStateChanged(auth, (user) => setUid(user?.uid ?? null)), []);
  useEffect(() => {
    if (!uid) {
      setAccountRows([]);
      return;
    }
    const q = query(
      collection(db, 'reports'),
      where('authorId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50),
    );
    return onSnapshot(
      q,
      (snap) =>
        setAccountRows(
          snap.docs.flatMap((d) => {
            const data = d.data() as {
              trackingId?: string;
              title?: string;
              description?: string;
              category?: string;
              urgency?: string;
              responsibleInstitution?: string;
              status?: string;
              municipality?: string;
              location?: { municipality?: string; address?: string };
              images?: string[];
              media?: Array<{ url?: string; type?: string; name?: string }>;
              createdAt?: unknown;
            };
            const trackingId = typeof data.trackingId === 'string' ? data.trackingId : '';
            if (!trackingId) return [];
            const rawMedia: RowMedia[] = Array.isArray(data.media) && data.media.length > 0
              ? data.media
                  .filter((m): m is { url: string; type?: string; name?: string } => typeof m?.url === 'string' && m.url.length > 0)
                  .map((m) => ({
                    url: m.url,
                    type: m.type === 'video' || m.type === 'audio' || m.type === 'document' ? m.type : 'image',
                    name: m.name,
                  }))
              : Array.isArray(data.images)
                ? data.images.filter((u): u is string => typeof u === 'string' && u.length > 0).map((url) => ({ url, type: 'image' as const }))
                : [];
            return [
              {
                docId: d.id,
                trackingId,
                title: String(data.title ?? dt('Pa titull')),
                description: typeof data.description === 'string' ? data.description : '',
                category: typeof data.category === 'string' ? data.category : '',
                urgency: typeof data.urgency === 'string' ? data.urgency : '',
                address: typeof data.location?.address === 'string' ? data.location.address : '',
                institution: typeof data.responsibleInstitution === 'string' ? data.responsibleInstitution : '',
                media: rawMedia,
                kind: 'report' as const,
                status: typeof data.status === 'string' ? data.status : null,
                municipality: String(data.location?.municipality ?? data.municipality ?? ''),
                createdAt: toIso(data.createdAt),
              },
            ];
          }),
        ),
      () => setAccountRows([]),
    );
  }, [uid]);

  const rows = useMemo(() => {
    const byId = new Map<string, Row>();
    for (const row of [...deviceRows, ...accountRows]) {
      const prev = byId.get(row.trackingId);
      byId.set(row.trackingId, {
        ...prev,
        ...row,
        description: row.description || prev?.description || '',
        category: row.category || prev?.category || '',
        urgency: row.urgency || prev?.urgency || '',
        address: row.address || prev?.address || '',
        institution: row.institution || prev?.institution || '',
        media: (row.media && row.media.length > 0) ? row.media : (prev?.media ?? []),
      });
    }
    return [...byId.values()].sort(
      (a, b) => (Date.parse(b.createdAt ?? '') || 0) - (Date.parse(a.createdAt ?? '') || 0),
    );
  }, [deviceRows, accountRows]);

  const filteredRows = useMemo(() => {
    if (kindFilter === 'all') return rows;
    return rows.filter((r) => r.kind === kindFilter);
  }, [rows, kindFilter]);

  const countsByKind = useMemo(() => {
    const counts: Record<'all' | Kind, number> = {
      all: rows.length,
      report: 0,
      news: 0,
      health: 0,
      donation: 0,
    };
    rows.forEach((r) => {
      counts[r.kind] += 1;
    });
    return counts;
  }, [rows]);

  const search = useCallback(
    async (value: string) => {
      const trackingId = normalizeTrackingId(value);
      if (!trackingId) {
        setPhase({ kind: 'error', message: dt('Shkruani ose ngjitni Track ID-në.') });
        return;
      }
      if (!SECTOR_PREFIX.test(trackingId) && !TRACKING_ID_PATTERN.test(trackingId)) {
        setPhase({
          kind: 'error',
          message:
            'Kodi nuk është në formatin e duhur. Shembuj të saktë: ZQ-20261016-AB12CD34, LJ-ABCD2345, HC-MGT3XYZ1-AB12 ose DN-XYZ23456.',
        });
        return;
      }
      setInput(trackingId);
      setSearchParams({ id: trackingId }, { replace: true });
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setPhase({ kind: 'loading', id: trackingId });
      window.setTimeout(
        () => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }),
        50,
      );
      try {
        if (SECTOR_PREFIX.test(trackingId)) {
          setPhase({ kind: 'sector', status: await lookupSector(trackingId) });
        } else {
          const ownerRow = rows.find((r) => r.trackingId === trackingId);
          try {
            const fetched = await lookupTrackingId(trackingId, controller.signal);
            const mergedItems =
              fetched.evidence.items.length > 0
                ? fetched.evidence.items
                : (ownerRow?.media ?? []);
            setPhase({
              kind: 'found',
              report: {
                ...fetched,
                description: fetched.description || ownerRow?.description || '',
                category: fetched.category || ownerRow?.category || '',
                urgency: fetched.urgency || ownerRow?.urgency || null,
                address: fetched.address || ownerRow?.address || '',
                evidence: {
                  ...fetched.evidence,
                  ownerView: fetched.evidence.ownerView || Boolean(ownerRow),
                  totalCount: Math.max(fetched.evidence.totalCount, mergedItems.length),
                  items: mergedItems,
                },
              },
            });
          } catch (lookupErr) {
            if ((lookupErr as { name?: string })?.name === 'AbortError') return;
            if (ownerRow && ownerRow.kind === 'report') {
              const localItems = ownerRow.media ?? [];
              setPhase({
                kind: 'found',
                report: {
                  trackingId: ownerRow.trackingId,
                  title: ownerRow.title,
                  description: ownerRow.description || '',
                  category: ownerRow.category || 'Raportim Qytetar',
                  topic: null,
                  urgency: ownerRow.urgency || null,
                  municipality: ownerRow.municipality,
                  address: ownerRow.address || '',
                  status: ownerRow.status || 'Pending Review',
                  createdAt: ownerRow.createdAt,
                  lastUpdate: ownerRow.createdAt,
                  isAnonymous: false,
                  institution: {
                    name: ownerRow.institution || null,
                    office: null,
                    level: null,
                    responseDueAt: null,
                  },
                  evidence: {
                    published: false,
                    ownerView: true,
                    totalCount: localItems.length,
                    items: localItems,
                  },
                  timeline: [],
                  officialResponses: [],
                  resolution: {
                    state: 'none',
                    resolvedAt: null,
                    explanation: null,
                    resolvedBy: null,
                    verifiedAt: null,
                    verificationNote: null,
                    evidenceUrl: null,
                  },
                  rejection: null,
                },
              });
              return;
            }
            throw lookupErr;
          }
        }
      } catch (error) {
        if ((error as { name?: string })?.name === 'AbortError') return;
        setPhase({
          kind: 'error',
          message: error instanceof Error ? error.message : dt('Kërkimi nuk u krye. Provoni përsëri.'),
        });
      }
    },
    [rows, setSearchParams],
  );

  useEffect(() => {
    const initial = searchParams.get('id');
    if (initial) void search(initial);
    return () => abortRef.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const close = () => {
    setPhase({ kind: 'idle' });
    setSearchParams({}, { replace: true });
  };

  const handleDeleteRow = async (row: Row) => {
    const ok = await askConfirm(
      dt(`A jeni i sigurt që dëshironi të fshini dërgesën "${row.title}" (${row.trackingId})?`),
    );
    if (!ok) return;
    removeGuestReportHistory(row.trackingId);
    setDeviceRows((prev) => prev.filter((r) => r.trackingId !== row.trackingId));
    if (row.kind === 'report' && row.docId && auth.currentUser) {
      if (!row.status || row.status === 'Pending Review' || row.status === 'Draft') {
        await deleteDoc(doc(db, 'reports', row.docId)).catch(() => undefined);
        setAccountRows((prev) => prev.filter((r) => r.trackingId !== row.trackingId));
      }
    }
    if (openId === row.trackingId) close();
    toast.success(dt('Dërgesa u fshi nga lista juaj.'));
  };

  const openId =
    phase.kind === 'found'
      ? phase.report.trackingId
      : phase.kind === 'sector'
        ? phase.status.reference
        : phase.kind === 'loading'
          ? phase.id
          : null;

  const handlePhotoTrackIdScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setScanningPhoto(true);
    setPhase({ kind: 'idle' });
    try {
      const res = await scanImageForTrackId(file);
      if (!res.ok || !res.trackingId) {
        setPhase({
          kind: 'error',
          message:
            res.reasonSq ||
            dt('Nuk u gjet asnjë kod Track ID (ZQ- / LJ- / DN- / HC-) në këtë foto apo dokument.'),
        });
        return;
      }
      setInput(res.trackingId);
      void search(res.trackingId);
    } catch (err) {
      setPhase({
        kind: 'error',
        message: err instanceof Error ? err.message : dt('Skanimi i fotos me AI nuk u krye. Provoni përsëri.'),
      });
    } finally {
      setScanningPhoto(false);
    }
  };

  return (
    <div className="page-shell min-h-screen bg-slate-50 px-4 pb-32 pt-6 dark:bg-slate-950 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-4xl space-y-6">
        {/* Executive Search & My Submissions Command Header */}
        <header className="relative overflow-hidden rounded-[28px] bg-[#0b1f3a] p-5 text-white shadow-sm sm:p-7">
          <div className="relative flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-cyan-200">
                <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                {mode === 'track' ? dt('Ndjekja e raportit') : 'Dosja Qytetare · Gjurmimi i Çdo Dërgese'}
              </p>
              <h1 className="mt-2.5 font-serif text-2xl font-black tracking-tight sm:text-3xl">
                {mode === 'track' ? dt('Gjej raportin me Track ID') : dt('Raportet e mia')}
              </h1>
              <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-200">
                Shikoni me një klikim çdo raportim komunal (<span className="font-mono font-bold text-[#f6d982]">ZQ-</span>), lajm (<span className="font-mono font-bold text-[#f6d982]">LJ-</span>), rast shëndetësor (<span className="font-mono font-bold text-[#f6d982]">HC-</span>) apo donacion (<span className="font-mono font-bold text-[#f6d982]">DN-</span>) të dërguar nga ju, ose kërkoni me kod.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowGuide((v) => !v)}
              aria-expanded={showGuide}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 text-xs font-black text-white transition hover:bg-white/20"
            >
              <HelpCircle className="h-4 w-4 text-[#f0c75e]" aria-hidden="true" />
              <span>Si funksionon?</span>
            </button>
          </div>

          {/* Search Bar + AI Screenshot Scanner */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void search(input);
            }}
            className="relative mt-5 flex flex-col gap-2.5 sm:flex-row"
            role="search"
          >
            <label htmlFor="hub-track" className="sr-only">
              {dt('Track ID')}
            </label>
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                aria-hidden="true"
              />
              <input
                id="hub-track"
                value={input}
                onChange={(e) => setInput(e.target.value.toUpperCase())}
                placeholder="Shkruaj kodin p.sh. ZQ-20261016-... ose LJ-..."
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={48}
                className="h-12 w-full rounded-2xl bg-white pl-11 pr-9 font-mono text-sm font-bold text-slate-900! outline-none ring-2 ring-transparent transition focus:ring-[#f0c75e]"
              />
              {input && (
                <button
                  type="button"
                  onClick={() => setInput('')}
                  aria-label="Pastro"
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="flex gap-2">
              <button
                type="submit"
                aria-label={dt('Kërko')}
                disabled={phase.kind === 'loading' || scanningPhoto}
                className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#f0c75e] to-[#f6d982] px-5 text-sm font-black text-[#071529] shadow-sm transition hover:brightness-105 disabled:opacity-60 sm:flex-initial"
              >
                {phase.kind === 'loading' ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Search className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{dt('Kërko')}</span>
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
                disabled={scanningPhoto || phase.kind === 'loading'}
                onClick={() => photoScanInputRef.current?.click()}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl border border-white/25 bg-white/10 px-4 text-xs font-black text-white transition hover:bg-white/20 disabled:opacity-60"
              >
                {scanningPhoto ? (
                  <Loader2 className="h-4 w-4 animate-spin text-amber-300" />
                ) : (
                  <Camera className="h-4 w-4 text-amber-300" />
                )}
                <span>{scanningPhoto ? 'Duke lexuar kodin…' : 'Skano Foto'}</span>
              </button>
            </div>
          </form>
        </header>

        {/* Plain-Language Visual Explanation Guide (Expandable or auto-shown when 0 rows) */}
        {(showGuide || rows.length === 0) && (
          <section
            aria-label="Udhëzues i thjeshtë për raportimet"
            className="grid grid-cols-1 gap-3 rounded-3xl border border-slate-200/90 bg-white p-5 shadow-2xs sm:grid-cols-3 dark:border-white/10 dark:bg-slate-900"
          >
            <div className="space-y-1.5 rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/60">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-blue-600 font-mono text-xs font-black text-white">
                01
              </span>
              <h2 className="text-sm font-black text-slate-900 dark:text-white">Ruajtje Automatike</h2>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Çdo raportim që dërgoni ruhet automatikisht në këtë pajisje (edhe pa llogari) dhe sinkronizohet nëse jeni i kyçur.
              </p>
            </div>

            <div className="space-y-1.5 rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/60">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 font-mono text-xs font-black text-white">
                02
              </span>
              <h2 className="text-sm font-black text-slate-900 dark:text-white">4 Fazat e Qarta</h2>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                <strong>Në pritje</strong> (po shqyrtohet) → <strong>U pranua</strong> (publik) → <strong>Në proces</strong> (te komuna) → <strong>U zgjidh</strong>.
              </p>
            </div>

            <div className="space-y-1.5 rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/60">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#0b1f3a] font-mono text-xs font-black text-[#f0c75e]">
                03
              </span>
              <h2 className="text-sm font-black text-slate-900 dark:text-white">Skanim me Foto (AI)</h2>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Keni ruajtur screenshot të kodit? Shtypni <strong>Skano Foto</strong> dhe Gemini AI e gjen rastin tuaj menjëherë.
              </p>
            </div>
          </section>
        )}

        {/* Active Inline Lookup Result */}
        <CitizenRightsStrip context="mine" />

        <div ref={resultRef} className="scroll-mt-24">
          {phase.kind === 'loading' && (
            <div className="flex items-center justify-center gap-2.5 rounded-3xl border border-slate-200 bg-white p-8 text-sm font-bold text-slate-600 dark:border-white/10 dark:bg-slate-900 dark:text-slate-300">
              <Loader2 className="h-5 w-5 animate-spin text-blue-600" aria-hidden="true" />
              {dt('Duke kërkuar…')}
            </div>
          )}
        {/* Compact 3-Stat Dossier Bar (always cleanly above active dossier & list) */}
        {rows.length > 0 && (() => {
          const resolvedOrPublishedCount = rows.filter((r) =>
            ['Approved', 'Assigned', 'In Progress', 'Resolved', 'Closed', 'approved', 'verified', 'resolved', 'published', 'accepted'].includes(
              r.status || '',
            ),
          ).length;
          const pendingCount = rows.filter(
            (r) => !r.status || ['Pending Review', 'pending', 'submitted', 'in_editing'].includes(r.status),
          ).length;
          return (
            <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
              <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-2xs dark:border-white/10 dark:bg-slate-900">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Gjithsej</span>
                <span className="font-mono text-lg font-black tabular-nums text-slate-900 dark:text-white">{rows.length}</span>
              </div>
              <div className="flex items-center justify-between rounded-2xl border border-amber-200/70 bg-amber-50/40 px-4 py-3 shadow-2xs dark:border-amber-500/20 dark:bg-amber-950/15">
                <span className="text-[11px] font-bold text-amber-800 dark:text-amber-300">Në shqyrtim</span>
                <span className="font-mono text-lg font-black tabular-nums text-amber-900 dark:text-amber-200">{pendingCount}</span>
              </div>
              <div className="flex items-center justify-between rounded-2xl border border-emerald-200/70 bg-emerald-50/40 px-4 py-3 shadow-2xs dark:border-emerald-500/20 dark:bg-emerald-950/15">
                <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">Miratuar</span>
                <span className="font-mono text-lg font-black tabular-nums text-emerald-900 dark:text-emerald-200">{resolvedOrPublishedCount}</span>
              </div>
            </div>
          );
        })()}

          {phase.kind === 'error' && (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-semibold text-rose-900 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-200"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
                <span>{phase.message}</span>
              </div>
              <button
                type="button"
                onClick={close}
                aria-label="Mbyll mesazhin"
                className="rounded-lg p-1 opacity-70 hover:opacity-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
          {phase.kind === 'found' && <StatusCard report={phase.report} onClose={close} />}
          {phase.kind === 'sector' && <SectorCard status={phase.status} onClose={close} />}
        </div>

        {/* My Submissions List */}
        {rows.length === 0 ? (
          <section className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-2xs dark:border-white/10 dark:bg-slate-900">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
              <FolderOpen className="h-7 w-7" aria-hidden="true" />
            </span>
            <h2 className="mt-3.5 font-serif text-lg font-black text-slate-900 dark:text-white">
              {dt('Ende asnjë dërgesë nga kjo pajisje')}
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Sapo të dërgoni një raportim komunal, lajm, rast shëndetësor ose kërkesë për donacion, kodi dhe ecuria e tij ruhen automatikisht në këtë listë.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <Link
                to="/raporto"
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#0b1f3a] px-5 text-sm font-black text-white transition hover:bg-blue-900 dark:bg-blue-600"
              >
                <PlusCircle className="h-4 w-4" aria-hidden="true" />
                {dt('Raporto një problem')}
              </Link>
              <Link
                to="/lajmero"
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm font-bold text-slate-800 transition hover:border-blue-400 dark:border-white/10 dark:bg-slate-800 dark:text-white"
              >
                <Megaphone className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                Dërgo lajm në redaksi
              </Link>
            </div>
          </section>
        ) : (
          <section aria-label={dt('Dërgesat e mia')} className="space-y-3.5">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="px-1 text-xs font-black uppercase tracking-[0.16em] text-slate-700 dark:text-slate-300">
                {dt('Dërgesat e mia')} ({rows.length})
              </h2>

              {/* Sector Filter Pills */}
              <div className="hide-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {(
                  [
                    ['all', 'Të gjitha'],
                    ['report', 'Raportime ZQ'],
                    ['news', 'Lajme LJ'],
                    ['health', 'Shëndetësi HC'],
                    ['donation', 'Donacione DN'],
                  ] as const
                ).map(([key, label]) => {
                  const count = countsByKind[key];
                  if (key !== 'all' && count === 0) return null;
                  const active = kindFilter === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setKindFilter(key)}
                      className={cn(
                        'shrink-0 rounded-full border px-3 py-1 text-xs font-black transition',
                        active
                          ? 'border-[#0b1f3a] bg-[#0b1f3a] text-white dark:border-blue-500 dark:bg-blue-600'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300 dark:border-white/10 dark:bg-slate-900 dark:text-slate-300',
                      )}
                    >
                      {label} · {count}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2.5">
              {filteredRows.map((row) => {
                const kind = KIND[row.kind];
                const Icon = kind.icon;
                const plain =
                  row.kind === 'report' ? plainStatus(row.status || '') : sectorPlain(row.status);
                const label = row.status
                  ? row.kind === 'report'
                    ? plain.headline
                    : SECTOR_STAGE[row.status] ?? row.status
                  : 'Në pritje';
                const active = openId === row.trackingId;
                const rowMedia = row.media ?? [];
                const firstImage = rowMedia.find((m) => m.type === 'image');
                const firstVideo = rowMedia.find((m) => m.type === 'video');
                const photoCount = rowMedia.filter((m) => m.type === 'image').length;
                const videoCount = rowMedia.filter((m) => m.type === 'video').length;

                return (
                  <article
                    key={row.trackingId}
                    onClick={() => void search(row.trackingId)}
                    className={cn(
                      'group cursor-pointer rounded-2xl border bg-white p-4 shadow-2xs transition hover:border-blue-300 hover:shadow-sm dark:bg-slate-900',
                      active
                        ? 'border-blue-500 ring-2 ring-blue-500/15'
                        : 'border-slate-200/85 dark:border-white/10',
                    )}
                  >
                    <div className="flex items-start gap-3.5">
                      {firstImage ? (
                        <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl ring-1 ring-slate-200/80 dark:ring-white/10">
                          <img
                            src={firstImage.url}
                            alt={row.title}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                          {rowMedia.length > 1 && (
                            <span className="absolute bottom-1 right-1 rounded bg-slate-950/80 px-1 text-[9px] font-black text-white">
                              +{rowMedia.length - 1}
                            </span>
                          )}
                        </div>
                      ) : firstVideo ? (
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-cyan-300">
                          <Video className="h-5 w-5" aria-hidden="true" />
                        </div>
                      ) : (
                        <span className={cn('flex h-12 w-12 shrink-0 items-center justify-center rounded-xl', kind.tone)}>
                          <Icon className="h-5 w-5" aria-hidden="true" />
                        </span>
                      )}

                      <div className="min-w-0 flex-1">
                        {/* Row 1: Clean Title + Status Pill */}
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="truncate text-[15.5px] font-black text-slate-900 group-hover:text-blue-700 dark:text-white dark:group-hover:text-cyan-300">
                            {row.title}
                          </h3>
                          <span
                            className={cn(
                              'shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-black ring-1',
                              TONE[plain.tone],
                            )}
                          >
                            {dt(label)}
                          </span>
                        </div>

                        {/* Row 2: Short clean 1-line description */}
                        {row.description && (
                          <p className="mt-1 line-clamp-1 text-xs text-slate-600 dark:text-slate-400">
                            {row.description}
                          </p>
                        )}

                        {/* Row 3: Clean compact metadata footer */}
                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-white/5">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                            <CopyId id={row.trackingId} />
                            {row.municipality && (
                              <span className="inline-flex items-center gap-1 font-bold text-slate-700 dark:text-slate-300">
                                <MunicipalityShield name={row.municipality} size="xs" />
                                <span>{row.municipality}</span>
                              </span>
                            )}
                            {row.createdAt && (
                              <span className="text-[11px]">{formatDate(row.createdAt)}</span>
                            )}
                            {(photoCount > 0 || videoCount > 0) && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-bold text-slate-700 dark:bg-white/10 dark:text-slate-200">
                                {photoCount > 0 && `${photoCount} foto`}
                                {photoCount > 0 && videoCount > 0 && ' · '}
                                {videoCount > 0 && `${videoCount} video`}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleDeleteRow(row);
                              }}
                              aria-label={dt('Fshi dërgesën')}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-rose-600 transition hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{dt('Fshi')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void search(row.trackingId);
                              }}
                              className="inline-flex items-center gap-1 text-xs font-extrabold text-blue-700 group-hover:underline dark:text-cyan-400"
                            >
                              <span>{active ? 'Dosja e hapur' : 'Shiko detajet'}</span>
                              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Clean 4-step progress bar only for active/resolved reports */}
                    {plain.tone !== 'no' && (
                      <div className="mt-3 grid grid-cols-4 gap-1.5">
                        {STEPS.map((sLabel, idx) => {
                          const reached = idx <= plain.step;
                          return (
                            <div key={sLabel} className="space-y-1">
                              <span
                                className={cn(
                                  'block h-1.5 rounded-full',
                                  reached
                                    ? plain.tone === 'done'
                                      ? 'bg-emerald-500'
                                      : 'bg-blue-600'
                                    : 'bg-slate-200/80 dark:bg-white/10',
                                )}
                              />
                              <span
                                className={cn(
                                  'block truncate text-[10px] font-bold',
                                  reached
                                    ? 'text-slate-700 dark:text-slate-200'
                                    : 'text-slate-400 dark:text-slate-500',
                                )}
                              >
                                {sLabel}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>

            <p className="flex items-center gap-2 px-1 pt-1 text-xs text-slate-600 dark:text-slate-400">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              {dt('Lista ruhet në këtë pajisje dhe në llogarinë tuaj. Raportet "Në pritje" nuk janë publike derisa t’i aprovojë stafi.')}
            </p>
          </section>
        )}

        {/* Quick Helpful Links Footer Card */}
        <section className="flex flex-col items-start justify-between gap-4 rounded-3xl border border-slate-200/90 bg-white p-5 sm:flex-row sm:items-center sm:p-6 dark:border-white/10 dark:bg-slate-900">
          <div className="space-y-1">
            <p className="text-xs font-black uppercase tracking-[0.14em] text-blue-700 dark:text-cyan-400">
              Transparencë Publike · 38 Komunat
            </p>
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
              Dëshironi të shihni të gjitha rastet e miratuara në lagjen ose komunën tuaj?
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/detailed-registry"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-black text-slate-900 transition hover:border-blue-400 dark:border-white/10 dark:bg-slate-800 dark:text-white"
            >
              Hap Regjistrin Publik
            </Link>
            <Link
              to="/raporto"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#0b1f3a] px-4 text-xs font-black text-white transition hover:bg-blue-900 dark:bg-blue-600"
            >
              <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
              Raporto rast të ri
            </Link>
          </div>
        </section>

        {/* Strategic Ad Slot #3 (Closing Billboard) */}
        <AdBanner
          position="banner"
          slotIndex={2}
          slotLabel="Pozicioni 3 · Mbështetës Zyrtar"
          className="max-w-none"
        />
      </div>
    </div>
  );
}
