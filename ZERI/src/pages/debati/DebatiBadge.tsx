import React from 'react';
import { BadgeCheck } from 'lucide-react';

export function DebatiVerifiedTick({ size = 16, className = '' }: { size?: number; className?: string }) {
  return (
    <span
      title="Llogari e Verifikuar në Zëri i Qytetarëve"
      aria-label="I verifikuar"
      className={`inline-flex shrink-0 items-center text-blue-600 dark:text-sky-400 ${className}`}
    >
      <BadgeCheck style={{ width: size, height: size }} className="fill-blue-600 text-white dark:fill-sky-400 dark:text-slate-950" />
    </span>
  );
}

export function DebatiAvatar({
  name,
  src,
  size = 'md',
  verified = false,
}: {
  name: string;
  src?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  verified?: boolean;
}) {
  const dims =
    size === 'sm'
      ? 'h-8 w-8 text-xs'
      : size === 'lg'
        ? 'h-12 w-12 text-base'
        : size === 'xl'
          ? 'h-20 w-20 text-2xl'
          : 'h-10 w-10 text-sm';
  const initial = (name || 'Q').trim().charAt(0).toUpperCase();

  return (
    <div className="relative inline-flex shrink-0">
      {src ? (
        <img
          src={src}
          alt={name}
          loading="lazy"
          className={`${dims} rounded-full border border-slate-200/80 object-cover dark:border-slate-700`}
        />
      ) : (
        <div
          className={`${dims} flex items-center justify-center rounded-full bg-[#0b1f3a] font-bold text-white shadow-2xs dark:bg-blue-600`}
        >
          {initial}
        </div>
      )}
      {verified && size === 'xl' && (
        <span className="absolute -bottom-0.5 -right-0.5 rounded-full bg-white p-0.5 shadow-sm dark:bg-slate-900">
          <DebatiVerifiedTick size={18} />
        </span>
      )}
    </div>
  );
}

export function SponsoredTag() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/70 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
      Sponsorizuar · Reklamë
    </span>
  );
}

export function formatRelativeSq(msOrIso: number | string | undefined): string {
  const ms = typeof msOrIso === 'number' ? msOrIso : msOrIso ? Date.parse(msOrIso) : 0;
  if (!ms || Number.isNaN(ms)) return 'Tani';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'Sapo';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} orë`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days} ditë`;
  return new Date(ms).toLocaleDateString('sq-AL', { day: '2-digit', month: 'short', year: 'numeric' });
}
