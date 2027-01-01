import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Eye, Loader2, RefreshCw, RotateCw, Search, Upload, X } from 'lucide-react';
import { cn } from '../../lib/utils';

/**
 * Enterprise Civic-Tech Design System Primitives (WCAG 2.2 AA · Light/Dark · 320px+).
 *
 * Additive primitives aligned with Phase 0 Master Audit Specification:
 * IconButton, Field, SelectField, SearchField, TabsBar, StatusBadge,
 * EmptyState, ErrorState, SkeletonBlock, UploadDropzone, ImagePreviewCard,
 * ConfirmDialog, SlideDrawer.
 */

export type CivicTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

const BADGE_TONES: Record<CivicTone, string> = {
  neutral: 'border-slate-200 bg-slate-100 text-slate-700 dark:border-white/10 dark:bg-white/10 dark:text-slate-200',
  info: 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-400/25 dark:bg-blue-500/15 dark:text-blue-200',
  success: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-500/15 dark:text-emerald-200',
  warning: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-400/25 dark:bg-amber-500/15 dark:text-amber-200',
  danger: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-400/25 dark:bg-rose-500/15 dark:text-rose-200',
};

export function StatusBadge({
  tone = 'neutral',
  children,
  className,
}: {
  tone?: CivicTone;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold',
        BADGE_TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  tone?: 'default' | 'danger' | 'primary';
}

export function IconButton({ label, tone = 'default', className, children, ...rest }: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50',
        tone === 'primary'
          ? 'border-blue-600 bg-blue-600 text-white hover:bg-blue-700'
          : tone === 'danger'
            ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300'
            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Field({
  id,
  label,
  hint,
  error,
  required,
  children,
  className,
}: {
  id?: string;
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={id} className="block text-xs font-bold text-slate-700 dark:text-slate-200">
        {label}
        {required && <span className="ml-0.5 text-rose-600" aria-hidden="true">*</span>}
      </label>
      {children}
      {hint && !error && <p className="text-[11px] text-slate-500 dark:text-slate-400">{hint}</p>}
      {error && (
        <p role="alert" data-field-error className="flex items-center gap-1 text-xs font-bold text-rose-600 dark:text-rose-400">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}

export function SearchField({
  value,
  onChange,
  placeholder,
  ariaLabel,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <div className={cn('relative', className)}>
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel || placeholder}
        className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-9 text-xs font-semibold text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 dark:border-white/10 dark:bg-slate-900 dark:text-white"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Pastro kërkimin"
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export function TabsBar<T extends string>({
  items,
  active,
  onChange,
  ariaLabel,
  className,
}: {
  items: ReadonlyArray<{ id: T; label: string; count?: number }>;
  active: T;
  onChange: (id: T) => void;
  ariaLabel: string;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn('flex gap-1.5 overflow-x-auto pb-1', className)}
    >
      {items.map((item) => {
        const isActive = item.id === active;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(item.id)}
            className={cn(
              'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500',
              isActive
                ? 'bg-slate-900 text-white dark:bg-blue-600'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
            )}
          >
            <span>{item.label}</span>
            {typeof item.count === 'number' && (
              <span
                className={cn(
                  'rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums',
                  isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300',
                )}
              >
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function SkeletonBlock({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn('animate-pulse rounded-xl bg-slate-200/80 dark:bg-slate-800', className)} />;
}

export function EmptyState({
  title,
  description,
  action,
  className,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-6 py-10 text-center dark:border-white/10 dark:bg-slate-900/50', className)}>
      <p className="text-sm font-extrabold text-slate-900 dark:text-white">{title}</p>
      {description && <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title,
  description,
  onRetry,
  retryLabel = 'Provo përsëri',
  className,
}: {
  title: string;
  description?: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}) {
  return (
    <div role="alert" className={cn('flex flex-col items-center justify-center rounded-2xl border border-rose-200 bg-rose-50/70 px-6 py-8 text-center dark:border-rose-500/30 dark:bg-rose-950/30', className)}>
      <AlertCircle className="h-6 w-6 text-rose-600 dark:text-rose-400" aria-hidden="true" />
      <p className="mt-2 text-sm font-extrabold text-rose-900 dark:text-rose-200">{title}</p>
      {description && <p className="mt-1 max-w-md text-xs text-rose-700 dark:text-rose-300">{description}</p>}
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-xl bg-rose-600 px-4 text-xs font-bold text-white hover:bg-rose-700"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          {retryLabel}
        </button>
      )}
    </div>
  );
}

export function UploadDropzone({
  onFiles,
  accept,
  multiple = true,
  title,
  subtitle,
  hint,
  ariaLabel,
  className,
}: {
  onFiles: (files: File[], source: 'gallery') => void;
  accept: string;
  multiple?: boolean;
  title: string;
  subtitle: string;
  hint?: string;
  ariaLabel: string;
  className?: string;
}) {
  const [dragging, setDragging] = useState(false);

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const dropped = Array.from(e.dataTransfer.files ?? []);
        if (dropped.length > 0) onFiles(dropped, 'gallery');
      }}
      className={cn(
        'relative flex min-h-44 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center transition-all',
        dragging
          ? 'border-blue-600 bg-blue-50/80 ring-4 ring-blue-500/15 dark:border-blue-400 dark:bg-blue-950/40'
          : 'border-slate-300 bg-slate-50/70 hover:border-blue-400 hover:bg-blue-50/40 dark:border-white/15 dark:bg-slate-800/40 dark:hover:border-blue-400/50',
        className,
      )}
    >
      <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-blue-600/10 text-blue-600 dark:bg-blue-400/15 dark:text-blue-300">
        <Upload className="h-6 w-6" aria-hidden="true" />
      </div>
      <p className="text-sm font-extrabold text-slate-900 sm:text-base dark:text-white">{title}</p>
      <p className="mt-1 max-w-md text-xs font-medium text-slate-600 dark:text-slate-300">{subtitle}</p>
      {hint && <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">{hint}</p>}
      <input
        type="file"
        multiple={multiple}
        accept={accept}
        aria-label={ariaLabel}
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (picked.length > 0) onFiles(picked, 'gallery');
        }}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
    </div>
  );
}

export function ImagePreviewCard({
  url,
  type,
  fileName,
  sizeLabel,
  sourceLabel,
  scanStatus,
  degraded,
  onPreview,
  onRotate,
  onRetryScan,
  onRemove,
}: {
  url: string;
  type: 'image' | 'video' | 'audio' | 'document';
  fileName: string;
  sizeLabel: string;
  sourceLabel: string;
  scanStatus?: 'scanning' | 'verified' | 'rejected';
  degraded?: boolean;
  onPreview?: () => void;
  onRotate?: () => void;
  onRetryScan?: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="group relative flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs dark:border-white/10 dark:bg-slate-900">
      <div className="relative aspect-square w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
        {type === 'image' ? (
          <img src={url} alt={fileName} className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
        ) : type === 'video' ? (
          <video src={url} className="h-full w-full object-cover" muted playsInline />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center p-3 text-center">
            <span className="truncate w-full text-xs font-bold text-slate-700 dark:text-slate-200">{fileName}</span>
          </div>
        )}

        <div className="pointer-events-none absolute left-2 right-2 top-2 flex items-center justify-between gap-1">
          <span className="rounded-md bg-slate-900/80 px-1.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-sm">
            {sourceLabel}
          </span>
          {scanStatus === 'scanning' ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-blue-600/95 px-1.5 py-0.5 text-[10px] font-bold text-white">
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> Skanim
            </span>
          ) : scanStatus === 'verified' ? (
            <span className={cn('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold text-white', degraded ? 'bg-slate-700/90' : 'bg-emerald-600/95')}>
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> {degraded ? 'Gati' : 'AI ✓'}
            </span>
          ) : null}
        </div>
      </div>

      <div className="flex items-center justify-between gap-1 border-t border-slate-100 px-2 py-1.5 dark:border-white/10">
        <span className="truncate text-[10px] font-semibold text-slate-500 dark:text-slate-400">{sizeLabel}</span>
        <div className="flex items-center gap-1">
          {onPreview && (type === 'image' || type === 'video') && (
            <button
              type="button"
              onClick={onPreview}
              aria-label="Shiko pamjen e plotë"
              title="Shiko pamjen e plotë"
              className="grid h-7 w-7 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
          {onRotate && type === 'image' && (
            <button
              type="button"
              onClick={onRotate}
              aria-label="Rrotullo 90°"
              title="Rrotullo 90°"
              className="grid h-7 w-7 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
          {onRetryScan && degraded && (
            <button
              type="button"
              onClick={onRetryScan}
              aria-label="Riprovo skanimin AI"
              title="Riprovo skanimin AI"
              className="grid h-7 w-7 place-items-center rounded-lg text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-500/15"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={onRemove}
            aria-label="Hiq skedarin"
            title="Hiq skedarin"
            className="grid h-7 w-7 place-items-center rounded-lg text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Konfirmo',
  cancelLabel = 'Anulo',
  danger = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;
  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-slate-900">
        <h3 className="text-base font-extrabold text-slate-900 dark:text-white">{title}</h3>
        <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{description}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="h-10 rounded-xl border border-slate-200 px-4 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={cn(
              'h-10 rounded-xl px-4 text-xs font-extrabold text-white',
              danger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-blue-600 hover:bg-blue-700',
            )}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
