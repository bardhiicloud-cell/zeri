import React, { useState } from 'react';
import { Monitor, Smartphone, ExternalLink, MapPin, Globe, Play, Image as ImageIcon, CheckCircle2 } from 'lucide-react';
import { AD_POSITION_SPECS } from '../../../lib/adSpecs';
import { getAdSectionLabel, getAdSectionPreviewMeta } from '../../../lib/adSections';
import { cn } from '../../../lib/utils';

interface AdLivePreviewProps {
  title: string;
  section: string;
  target: string;
  position: string;
  mediaType: 'image' | 'video' | 'html' | 'gif';
  mediaUrl: string;
  targetUrl?: string;
  posterDataUrl?: string;
}

export default function AdLivePreview({
  title,
  section,
  target,
  position,
  mediaType,
  mediaUrl,
  targetUrl,
  posterDataUrl,
}: AdLivePreviewProps) {
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  const spec = AD_POSITION_SPECS[position] ?? AD_POSITION_SPECS.top;
  const meta = getAdSectionPreviewMeta(section);
  const displayTitle = title.trim() || 'Titulli i Fushatës suaj';
  const badgeText = target && target !== 'Nacionale' ? `Sponzorizuar · ${target}` : 'Sponzorizuar · Kosovë';

  const renderCreativeBox = (variant: 'strip' | 'wide' | 'card' | 'vertical' | 'corner') => {
    const aspectClass =
      variant === 'strip'
        ? device === 'mobile'
          ? 'aspect-[4/1] min-h-[54px]'
          : 'aspect-[10/1] min-h-[58px]'
        : variant === 'wide'
          ? device === 'mobile'
            ? 'aspect-[16/7]'
            : 'aspect-[4/1]'
          : variant === 'vertical'
            ? 'aspect-[4/5]'
            : variant === 'corner'
              ? 'aspect-[16/9]'
              : 'aspect-[16/10]';

    const hasMedia = Boolean(mediaUrl && mediaType !== 'html');

    return (
      <div
        className={cn(
          'relative overflow-hidden rounded-xl border-2 border-rose-500/80 bg-slate-900 shadow-md ring-4 ring-rose-500/15 transition-all',
          aspectClass,
        )}
      >
        {/* Sponsored Badge */}
        <span className="absolute right-1.5 top-1.5 z-10 rounded-md bg-slate-950/90 px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider text-white backdrop-blur-sm">
          {badgeText}
        </span>

        {hasMedia && (mediaType === 'image' || mediaType === 'gif') && (
          <img
            src={mediaUrl}
            alt={displayTitle}
            className="h-full w-full object-cover"
          />
        )}

        {hasMedia && mediaType === 'video' && (
          <video
            src={mediaUrl}
            poster={posterDataUrl}
            muted
            playsInline
            autoPlay
            loop
            className="h-full w-full object-cover"
          />
        )}

        {!hasMedia && (
          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950 p-2 text-center text-white">
            <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-rose-400">
              {mediaType === 'video' ? <Play className="h-3 w-3" /> : <ImageIcon className="h-3 w-3" />}
              <span>{spec.ideal.w} × {spec.ideal.h} px</span>
            </div>
            <p className="mt-0.5 line-clamp-1 max-w-[90%] text-[10px] font-bold text-white/90">
              {displayTitle}
            </p>
          </div>
        )}

        {/* Bottom Caption Overlay for larger slots */}
        {variant !== 'strip' && hasMedia && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-transparent px-2.5 pb-2 pt-5">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-[10px] font-bold text-white">{displayTitle}</span>
              {targetUrl && targetUrl !== '#' && (
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-white/90 px-1.5 py-0.5 text-[8px] font-black text-slate-900">
                  Hap <ExternalLink className="h-2.5 w-2.5" />
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  const hasSidebarLayout =
    device === 'desktop' && (position === 'sidebar' || position === 'vertical' || meta.layout === 'news' || meta.layout === 'registry');

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4 dark:border-white/10 dark:bg-slate-950/60">
      {/* Header + Device Switcher */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-slate-800 dark:text-slate-200">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span>Parapamje Live në Website</span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Shihni saktësisht ku dhe si do të shfaqet reklama te qytetarët.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 dark:border-white/10 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setDevice('desktop')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition',
              device === 'desktop'
                ? 'bg-slate-900 text-white dark:bg-rose-600'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
            )}
          >
            <Monitor className="h-3.5 w-3.5" />
            <span>Kompjuter</span>
          </button>
          <button
            type="button"
            onClick={() => setDevice('mobile')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition',
              device === 'mobile'
                ? 'bg-slate-900 text-white dark:bg-rose-600'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
            )}
          >
            <Smartphone className="h-3.5 w-3.5" />
            <span>Telefon</span>
          </button>
        </div>
      </div>

      {/* Browser / Phone Mockup Frame */}
      <div
        className={cn(
          'relative mx-auto overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg transition-all dark:border-white/15 dark:bg-slate-900',
          device === 'mobile' ? 'max-w-[300px] rounded-[28px] border-4 border-slate-800 dark:border-slate-700' : 'w-full',
        )}
      >
        {/* Browser Chrome */}
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-100/90 px-3 py-2 dark:border-white/10 dark:bg-slate-800">
          <div className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-rose-400" />
            <span className="h-2 w-2 rounded-full bg-amber-400" />
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
          </div>
          <div className="flex items-center gap-1 rounded-md bg-white px-2.5 py-0.5 text-[10px] font-mono text-slate-600 shadow-xs dark:bg-slate-900 dark:text-slate-300">
            <Globe className="h-2.5 w-2.5 text-emerald-500" />
            <span className="truncate max-w-[160px]">zeriqytetarve.com{meta.path}</span>
          </div>
          <div className="w-6" />
        </div>

        {/* Simulated Zëri Navbar */}
        <div className="flex items-center justify-between border-b border-slate-100 bg-white px-3 py-2 dark:border-white/5 dark:bg-slate-900">
          <div className="flex items-center gap-1.5">
            <span className="flex h-5 w-5 items-center justify-center rounded-md bg-blue-600 text-[9px] font-black text-white">ZQ</span>
            <span className="text-[11px] font-black tracking-tight text-slate-900 dark:text-white">Zëri i Qytetarëve</span>
          </div>
          {device === 'desktop' && (
            <div className="flex items-center gap-2 text-[9px] font-semibold text-slate-400">
              <span>Ballina</span>
              <span>Harta</span>
              <span>Raportet</span>
              <span>Lajme</span>
              <span className="rounded bg-blue-600 px-1.5 py-0.5 font-bold text-white">+ Raporto</span>
            </div>
          )}
        </div>

        {/* Page Content Wireframe + Live Ad Slot */}
        <div className="relative space-y-3 p-3">
          {/* SLOT: TOP */}
          {position === 'top' && (
            <div className="space-y-1">
              <div className="text-[9px] font-black uppercase tracking-wider text-rose-600">
                ↓ Pozicioni: Nën navigimin kryesor
              </div>
              {renderCreativeBox('strip')}
            </div>
          )}

          {/* Page Header Wireframe */}
          <div className="rounded-xl border border-slate-100 bg-slate-50/90 p-2.5 dark:border-white/5 dark:bg-slate-800/50">
            <div className="text-xs font-black text-slate-900 dark:text-white">{meta.pageTitle}</div>
            <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">{meta.pageSubtitle}</div>
          </div>

          {/* Main Grid (with optional Sidebar) */}
          <div className={cn('grid gap-2.5', hasSidebarLayout ? 'grid-cols-12' : 'grid-cols-1')}>
            <div className={cn('space-y-2.5', hasSidebarLayout ? 'col-span-8' : 'col-span-1')}>
              {/* Simulated Content Cards */}
              {meta.layout === 'map' ? (
                <div className="relative h-24 overflow-hidden rounded-xl border border-slate-200/70 bg-gradient-to-br from-emerald-50 via-sky-50 to-blue-100 dark:border-white/10 dark:from-slate-800 dark:to-slate-900">
                  <div className="absolute left-1/4 top-1/3 h-3 w-3 rounded-full bg-rose-500 ring-4 ring-rose-500/25" />
                  <div className="absolute left-1/2 top-1/2 h-3 w-3 rounded-full bg-amber-500 ring-4 ring-amber-500/25" />
                  <div className="absolute right-1/4 top-1/4 h-3 w-3 rounded-full bg-blue-600 ring-4 ring-blue-600/25" />
                  <span className="absolute bottom-1.5 left-2 rounded bg-white/90 px-1.5 py-0.5 text-[8px] font-bold text-slate-700 dark:bg-slate-900/90 dark:text-slate-300">
                    Harta Live · 38 Komunat
                  </span>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1.5 rounded-xl border border-slate-100 bg-slate-50 p-2 dark:border-white/5 dark:bg-slate-800/40">
                    <div className="h-2 w-2/3 rounded bg-slate-200 dark:bg-slate-700" />
                    <div className="h-1.5 w-full rounded bg-slate-200/70 dark:bg-slate-700/60" />
                    <div className="h-1.5 w-4/5 rounded bg-slate-200/70 dark:bg-slate-700/60" />
                  </div>
                  <div className="space-y-1.5 rounded-xl border border-slate-100 bg-slate-50 p-2 dark:border-white/5 dark:bg-slate-800/40">
                    <div className="h-2 w-1/2 rounded bg-slate-200 dark:bg-slate-700" />
                    <div className="h-1.5 w-full rounded bg-slate-200/70 dark:bg-slate-700/60" />
                    <div className="h-1.5 w-3/4 rounded bg-slate-200/70 dark:bg-slate-700/60" />
                  </div>
                </div>
              )}

              {/* SLOT: INLINE / ARTICLE / FEED */}
              {(position === 'inline' || position === 'article' || position === 'feed') && (
                <div className="space-y-1">
                  <div className="text-[9px] font-black uppercase tracking-wider text-rose-600">
                    ↓ Pozicioni: {spec.label}
                  </div>
                  {renderCreativeBox(position === 'feed' && meta.layout === 'registry' ? 'card' : 'wide')}
                </div>
              )}

              {/* Mobile fallback preview for sidebar / vertical */}
              {device === 'mobile' && (position === 'sidebar' || position === 'vertical') && (
                <div className="space-y-1">
                  <div className="text-[9px] font-black uppercase tracking-wider text-rose-600">
                    ↓ Pozicioni (në telefon): {spec.label}
                  </div>
                  {renderCreativeBox(position === 'vertical' ? 'vertical' : 'card')}
                </div>
              )}

              {/* Lower Skeleton */}
              <div className="space-y-1.5 rounded-xl border border-slate-100 bg-slate-50 p-2.5 dark:border-white/5 dark:bg-slate-800/40">
                <div className="h-2 w-1/3 rounded bg-slate-200 dark:bg-slate-700" />
                <div className="h-1.5 w-full rounded bg-slate-200/70 dark:bg-slate-700/60" />
              </div>
            </div>

            {/* Desktop Sidebar Column */}
            {hasSidebarLayout && (
              <div className="col-span-4 space-y-2">
                {position === 'sidebar' || position === 'vertical' ? (
                  <div className="space-y-1">
                    <div className="text-[8px] font-black uppercase tracking-wider text-rose-600">
                      ↓ {spec.label}
                    </div>
                    {renderCreativeBox(position === 'vertical' ? 'vertical' : 'card')}
                  </div>
                ) : (
                  <div className="space-y-1.5 rounded-xl border border-slate-100 bg-slate-50 p-2 dark:border-white/5 dark:bg-slate-800/40">
                    <div className="h-2 w-2/3 rounded bg-slate-200 dark:bg-slate-700" />
                    <div className="h-14 w-full rounded-lg bg-slate-200/50 dark:bg-slate-700/40" />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* SLOT: BANNER (FOOTER) */}
          {(position === 'banner' || position === 'bottom') && (
            <div className="space-y-1 pt-1">
              <div className="text-[9px] font-black uppercase tracking-wider text-rose-600">
                ↓ Pozicioni: Baneri i fundit të faqes
              </div>
              {renderCreativeBox('wide')}
            </div>
          )}

          {/* SLOT: CORNER (FLOATING VIP POP-UP) */}
          {position === 'corner' && (
            <div className="flex justify-end pt-1">
              <div className={cn('space-y-1', device === 'mobile' ? 'w-44' : 'w-48')}>
                <div className="text-right text-[8px] font-black uppercase tracking-wider text-rose-600">
                  ↓ Dritarja VIP në qoshe
                </div>
                {renderCreativeBox('corner')}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Technical Summary Strip */}
      <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
        <div className="rounded-xl border border-slate-200/80 bg-white px-3 py-2 dark:border-white/10 dark:bg-slate-900">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Rubrika</div>
          <div className="truncate font-bold text-slate-800 dark:text-slate-100">{getAdSectionLabel(section)}</div>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white px-3 py-2 dark:border-white/10 dark:bg-slate-900">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Rezolucioni i Saktë</div>
          <div className="flex items-center gap-1 font-mono font-bold text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>{spec.ideal.w} × {spec.ideal.h} px HD</span>
          </div>
        </div>
        <div className="col-span-2 flex items-center justify-between rounded-xl border border-slate-200/80 bg-white px-3 py-2 dark:border-white/10 dark:bg-slate-900">
          <span className="flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-200">
            <MapPin className="h-3.5 w-3.5 text-rose-600" />
            <span>Shënjestrimi: {target === 'Nacionale' ? 'Gjithë Kosova (38 Komuna)' : target}</span>
          </span>
          <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-black text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
            {spec.label}
          </span>
        </div>
      </div>
    </div>
  );
}
