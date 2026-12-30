import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import {
  Camera,
  Check,
  Crop,
  Download,
  Eye,
  Film,
  ImagePlus,
  Maximize2,
  RotateCw,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { cn } from '../../../lib/utils';

export interface StudioMediaItem {
  url: string;
  type: 'image' | 'video' | string;
  name?: string;
  edited?: boolean;
}

export interface MediaModerationStudioProps {
  images: StudioMediaItem[];
  videos: StudioMediaItem[];
  canEdit?: boolean;
  busy?: boolean;
  onReplacePhoto?: (url: string) => void;
  onCropPhoto?: (url: string) => void;
  onRemoveMedia?: (url: string) => void;
}

const SPEEDS = [0.5, 1, 1.5, 2] as const;

function downloadUrl(url: string, filename: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function VideoModerationCard({
  item,
  index,
  canEdit,
  busy,
  approved,
  onToggleApprove,
  onRemove,
}: {
  item: StudioMediaItem;
  index: number;
  canEdit?: boolean;
  busy?: boolean;
  approved: boolean;
  onToggleApprove: () => void;
  onRemove?: (url: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);

  const changeSpeed = (next: (typeof SPEEDS)[number]) => {
    setSpeed(next);
    if (videoRef.current) videoRef.current.playbackRate = next;
  };

  const captureFrame = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth || !v.videoHeight) {
      toast.error('Ngarkoni videon për të kapur kuadrin.');
      return;
    }
    try {
      const canvas = document.createElement('canvas');
      canvas.width = v.videoWidth;
      canvas.height = v.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/png');
      downloadUrl(dataUrl, `kuader-video-${index + 1}.png`);
      toast.success('Kuadri i videos u shkarkua si PNG.');
    } catch {
      toast.error('Shfletuesi bllokoi eksportin e kuadrit (CORS). Përdorni Shkarko Videon.');
    }
  };

  const openFullscreen = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.requestFullscreen) {
      void v.requestFullscreen().catch(() => undefined);
    }
  };

  return (
    <div
      className={cn(
        'group overflow-hidden rounded-2xl border bg-slate-950 transition',
        approved
          ? 'border-emerald-500/80 ring-2 ring-emerald-500/20'
          : 'border-slate-200 dark:border-white/10',
      )}
    >
      <div className="relative">
        <video
          ref={videoRef}
          src={item.url}
          controls
          preload="metadata"
          crossOrigin="anonymous"
          className="aspect-video w-full bg-black object-contain"
        />
        <span className="pointer-events-none absolute left-2 top-2 inline-flex items-center gap-1 rounded-md bg-slate-950/80 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-white">
          <Film className="h-3 w-3 text-sky-400" aria-hidden="true" />
          Video #{index + 1} · {speed}x
        </span>
        {approved && (
          <span className="pointer-events-none absolute right-2 top-2 inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-0.5 text-[10px] font-black text-white">
            <Check className="h-3 w-3" aria-hidden="true" /> E pranuar
          </span>
        )}
      </div>

      {/* Pro Video Moderation Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 bg-slate-900 px-2.5 py-2 text-[11px]">
        <div className="flex items-center gap-1" role="group" aria-label="Shpejtësia e videos">
          {SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => changeSpeed(s)}
              className={cn(
                'rounded-md px-1.5 py-1 font-mono text-[10px] font-bold transition',
                speed === s
                  ? 'bg-sky-600 text-white'
                  : 'bg-white/10 text-slate-300 hover:bg-white/20',
              )}
            >
              {s}x
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={captureFrame}
            title="Kap kuadrin aktual si foto PNG"
            className="inline-flex items-center gap-1 rounded-md bg-sky-600/90 px-2 py-1 font-bold text-white hover:bg-sky-500"
          >
            <Camera className="h-3 w-3" aria-hidden="true" />
            <span>Kuadër</span>
          </button>
          <button
            type="button"
            onClick={openFullscreen}
            title="Ekran i plotë"
            className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-1 font-bold text-slate-200 hover:bg-white/20"
          >
            <Maximize2 className="h-3 w-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => downloadUrl(item.url, item.name || `video-${index + 1}.mp4`)}
            title="Shkarko videon"
            className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-1 font-bold text-slate-200 hover:bg-white/20"
          >
            <Download className="h-3 w-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onToggleApprove}
            className={cn(
              'inline-flex items-center gap-1 rounded-md px-2 py-1 font-bold transition',
              approved
                ? 'bg-emerald-600 text-white'
                : 'bg-emerald-600/20 text-emerald-300 hover:bg-emerald-600 hover:text-white',
            )}
          >
            <Check className="h-3 w-3" aria-hidden="true" />
            <span>{approved ? 'Pranuar' : 'Prano'}</span>
          </button>
          {canEdit && onRemove && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onRemove(item.url)}
              title="Hiq videon"
              className="inline-flex items-center gap-1 rounded-md bg-rose-600/90 px-2 py-1 font-bold text-white hover:bg-rose-500 disabled:opacity-50"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
              <span>Hiq</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Professional Photo & Video Moderation Studio for Admin & Agent Consoles.
 * - Hovering any photo reveals instant actions: Shiko (Zoom/Rotate), Ndrysho foto, Prit (Crop), Shkarko, Hiq.
 * - Quick 1-click verification pills underneath each photo/video (Shiko · Prano · Hiq).
 * - Video cards include playback speed controls (0.5x–2x), frame snapshot PNG, fullscreen & moderation controls.
 */
export default function MediaModerationStudio({
  images,
  videos,
  canEdit = false,
  busy = false,
  onReplacePhoto,
  onCropPhoto,
  onRemoveMedia,
}: MediaModerationStudioProps) {
  const [approvedUrls, setApprovedUrls] = useState<Set<string>>(() => new Set());
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);

  const toggleApprove = (url: string) => {
    setApprovedUrls((prev) => {
      const next = new Set(prev);
      if (next.has(url)) next.delete(url);
      else next.add(url);
      return next;
    });
  };

  const openLightbox = (url: string) => {
    setZoom(1);
    setRotation(0);
    setLightboxUrl(url);
  };

  if (images.length === 0 && videos.length === 0) return null;

  return (
    <div className="space-y-4">
      {images.length > 0 && (
        <section aria-label="Galeria e fotove" className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Galeria e Fotove ({images.length})
            </h3>
            <span className="text-[11px] font-medium text-slate-400">
              Vendosni mausin mbi foto për mjetet e moderimit
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {images.map((img, i) => {
              const isApproved = approvedUrls.has(img.url);
              return (
                <div
                  key={`${img.url}-${i}`}
                  className={cn(
                    'flex flex-col overflow-hidden rounded-xl border bg-white shadow-xs transition dark:bg-slate-900',
                    isApproved
                      ? 'border-emerald-500 ring-2 ring-emerald-500/20'
                      : 'border-slate-200 dark:border-white/10',
                  )}
                >
                  {/* Photo Frame + Hover Action Overlay */}
                  <div className="group relative aspect-square w-full overflow-hidden bg-slate-950">
                    <img
                      src={img.url}
                      alt={img.name || `Foto ${i + 1}`}
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-200 group-hover:scale-[1.03]"
                    />

                    {img.edited && (
                      <span className="pointer-events-none absolute left-1.5 top-1.5 rounded bg-slate-950/80 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        E ndryshuar
                      </span>
                    )}
                    {isApproved && (
                      <span className="pointer-events-none absolute right-1.5 top-1.5 inline-flex items-center gap-0.5 rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-black text-white">
                        <Check className="h-2.5 w-2.5" aria-hidden="true" /> OK
                      </span>
                    )}

                    {/* Hover Overlay Menu (Shiko, Ndrysho foto, Prit, Shkarko, Hiq) */}
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-slate-950/75 p-2 opacity-0 backdrop-blur-[2px] transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100">
                      <button
                        type="button"
                        onClick={() => openLightbox(img.url)}
                        className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-800/95 px-2.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-sky-600"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Shiko</span>
                      </button>

                      {canEdit && onReplacePhoto && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onReplacePhoto(img.url)}
                          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-800/95 px-2.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-indigo-600 disabled:opacity-50"
                        >
                          <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Ndrysho foto</span>
                        </button>
                      )}

                      {canEdit && onCropPhoto && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onCropPhoto(img.url)}
                          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-800/95 px-2.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-amber-600 disabled:opacity-50"
                        >
                          <Crop className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Prit (Crop)</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => downloadUrl(img.url, img.name || `foto-${i + 1}.jpg`)}
                        className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-800/95 px-2.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-slate-700"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Shkarko</span>
                      </button>

                      {canEdit && onRemoveMedia && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onRemoveMedia(img.url)}
                          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-rose-500 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Hiq</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Quick 1-Click Action Pills Underneath Every Photo */}
                  <div className="grid grid-cols-3 gap-1 border-t border-slate-100 bg-slate-50 p-1.5 dark:border-white/10 dark:bg-slate-950">
                    <button
                      type="button"
                      onClick={() => openLightbox(img.url)}
                      title="Shiko foton"
                      className="inline-flex min-h-7 items-center justify-center gap-1 rounded-md bg-sky-600 px-1.5 text-[10px] font-bold text-white hover:bg-sky-500"
                    >
                      <Eye className="h-3 w-3" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleApprove(img.url)}
                      title={isApproved ? 'E verifikuar' : 'Prano foton'}
                      className={cn(
                        'inline-flex min-h-7 items-center justify-center gap-1 rounded-md px-1.5 text-[10px] font-bold transition',
                        isApproved
                          ? 'bg-emerald-600 text-white'
                          : 'bg-emerald-600/15 text-emerald-700 hover:bg-emerald-600 hover:text-white dark:text-emerald-300',
                      )}
                    >
                      <Check className="h-3 w-3" aria-hidden="true" />
                    </button>
                    {canEdit && onRemoveMedia ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onRemoveMedia(img.url)}
                        title="Hiq foton"
                        className="inline-flex min-h-7 items-center justify-center gap-1 rounded-md bg-rose-600 px-1.5 text-[10px] font-bold text-white hover:bg-rose-500 disabled:opacity-50"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => downloadUrl(img.url, img.name || `foto-${i + 1}.jpg`)}
                        title="Shkarko foton"
                        className="inline-flex min-h-7 items-center justify-center gap-1 rounded-md bg-slate-200 px-1.5 text-[10px] font-bold text-slate-700 hover:bg-slate-300 dark:bg-white/10 dark:text-slate-200"
                      >
                        <Download className="h-3 w-3" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {videos.length > 0 && (
        <section aria-label="Galeria e videove" className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Studio e Videove ({videos.length})
            </h3>
            <span className="text-[11px] font-medium text-slate-400">
              Shpejtësi 0.5x–2x · Kapje kuadri PNG · Shkarkim
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {videos.map((v, i) => (
              <VideoModerationCard
                key={`${v.url}-${i}`}
                item={v}
                index={i}
                canEdit={canEdit}
                busy={busy}
                approved={approvedUrls.has(v.url)}
                onToggleApprove={() => toggleApprove(v.url)}
                onRemove={onRemoveMedia}
              />
            ))}
          </div>
        </section>
      )}

      {/* Zoom & Rotate Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[120] flex flex-col items-center justify-center bg-slate-950/90 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Inspektimi i fotos"
          onClick={() => setLightboxUrl(null)}
        >
          <div
            className="mb-3 flex items-center gap-2 rounded-2xl border border-white/15 bg-slate-900/95 px-3 py-2 text-xs font-bold text-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
              className="rounded-lg bg-white/10 p-2 hover:bg-white/20"
              title="Zvogëlo"
            >
              <ZoomOut className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="min-w-12 text-center font-mono">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
              className="rounded-lg bg-white/10 p-2 hover:bg-white/20"
              title="Zmadho"
            >
              <ZoomIn className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setRotation((r) => (r + 90) % 360)}
              className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-2 hover:bg-white/20"
              title="Rrotullo 90°"
            >
              <RotateCw className="h-4 w-4" aria-hidden="true" />
              <span>Rrotullo</span>
            </button>
            <button
              type="button"
              onClick={() => downloadUrl(lightboxUrl, 'foto-raporti.jpg')}
              className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-2 hover:bg-sky-500"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Shkarko</span>
            </button>
            <button
              type="button"
              onClick={() => setLightboxUrl(null)}
              aria-label="Mbyll"
              className="ml-1 rounded-lg bg-rose-600 p-2 hover:bg-rose-500"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div
            className="flex max-h-[82vh] max-w-[92vw] items-center justify-center overflow-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={lightboxUrl}
              alt="Foto e raportit"
              style={{ transform: `scale(${zoom}) rotate(${rotation}deg)` }}
              className="max-h-[78vh] max-w-[88vw] rounded-xl object-contain transition-transform duration-150"
            />
          </div>
        </div>
      )}
    </div>
  );
}
