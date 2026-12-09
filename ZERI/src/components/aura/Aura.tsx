import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { BarChart3, Building, FileText, LifeBuoy, ListChecks, MapPin, Phone, Search } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { dt } from '@/src/lib/dt';
import { cn } from '../../lib/utils';

/**
 * Building blocks of the "Aura" public design system (styles/aura.css).
 * Presentational only: no data, routing or permissions.
 */

export type AuraTone = 'blue' | 'violet' | 'teal' | 'rose' | 'amber' | 'green' | 'slate';

/** Fades children in once when scrolled into view; no-op under reduced motion. */
export function Reveal({ children, delay = 0, className, as: Tag = 'div' }: { children: React.ReactNode; delay?: number; className?: string; as?: React.ElementType }) {
  const ref = useRef<HTMLElement | null>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setShown(true);
      return;
    }
    const io = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) { setShown(true); io.disconnect(); }
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.05 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <Tag ref={ref} className={cn('au-reveal', shown && 'is-in', className)} style={{ ['--au-delay' as string]: `${delay}ms` }}>
      {children}
    </Tag>
  );
}

/** Page canvas. */
export function AuraPage({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('au-page min-h-screen px-3 pb-24 pt-3 sm:px-6 lg:px-8', className)}>
      <div className="mx-auto max-w-6xl space-y-8 sm:space-y-10">{children}</div>
    </div>
  );
}

/**
 * Compact page header: eyebrow, one-line title, short subtitle, actions, and an optional
 * aside (stats or a small glass card). Height stays around 200-260 px on desktop.
 */
export function AuraHero({ tone = 'blue', eyebrow, icon: Icon, title, subtitle, actions, aside, live = false, visual }: {
  tone?: AuraTone; eyebrow: string; icon?: LucideIcon; title: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode; aside?: React.ReactNode; live?: boolean; visual?: React.ReactNode;
}) {
  return (
    <header data-tone={tone} className="au-hero">
      <span aria-hidden="true" className="au-glow -right-10 -top-16 h-52 w-52" />
      <span aria-hidden="true" className="au-glow -bottom-20 left-10 h-40 w-40 opacity-30" />
      <div className={cn('grid gap-3 p-4 sm:gap-6 sm:p-7', visual ? cn('lg:grid-cols-[1fr_auto] lg:items-center', aside && 'lg:grid-cols-[1fr_auto_auto]') : aside && 'md:grid-cols-[1fr_auto] md:items-center')}>
        <div className="min-w-0 max-w-2xl">
          <p className="inline-flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-white/70">
            {live ? <span className="au-dot au-pulse text-emerald-300" aria-hidden="true" /> : Icon ? <Icon className="h-3.5 w-3.5" aria-hidden="true" /> : null}
            {eyebrow}
          </p>
          <h1 className="mt-2 text-[26px] font-bold leading-[1.08] sm:text-[40px]">{title}</h1>
          {subtitle && <p className="mt-3 max-w-xl text-[14px] leading-relaxed text-white/75 sm:text-[16px]">{subtitle}</p>}
          {actions && <div className="mt-4 flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
        {/* The orbit is decorative: hidden on phones and tablets where it only pushes content down. */}
        {visual && <div className="hidden justify-center lg:flex">{visual}</div>}
        {aside && <div className={cn('min-w-0 md:w-[15rem]', visual && 'lg:col-span-1')}>{aside}</div>}
      </div>
    </header>
  );
}

/** Row of 1-4 compact numbers for a hero aside. */
export function AuraStats({ items }: { items: Array<{ value: React.ReactNode; label: string }> }) {
  const mobileCols = items.length <= 1 ? 'grid-cols-1' : items.length === 2 ? 'grid-cols-2' : 'grid-cols-3';
  return (
    <dl className={cn('grid gap-2 md:grid-cols-1 md:gap-1.5', mobileCols)}>
      {items.map(i => (
        <div key={i.label} className="min-w-0 rounded-xl bg-white/10 px-3 py-2.5 backdrop-blur md:flex md:items-baseline md:justify-between md:gap-3">
          <dd className="break-words text-[18px] font-semibold leading-none tabular-nums sm:text-[22px]">{i.value}</dd>
          <dt className="mt-1 text-xs leading-tight text-white/65 md:mt-0 md:text-right">{i.label}</dt>
        </div>
      ))}
    </dl>
  );
}

/** Section with a small title row. */
export function AuraSection({ title, kicker, action, children, id }: { title: React.ReactNode; kicker?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; id?: string }) {
  return (
    <section aria-labelledby={id}>
      <div className="mb-3 flex items-end justify-between gap-3">
        <div className="min-w-0">
          {kicker && <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--au-accent)]">{kicker}</p>}
          <h2 id={id} className="text-[20px] font-semibold leading-tight sm:text-[24px]">{title}</h2>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Icon + title + text, optionally a link tile. */
export function AuraNote({ tone = 'info', icon: Icon, children }: { tone?: 'info' | 'warn'; icon?: LucideIcon; children: React.ReactNode }) {
  return (
    <div role="note" className={cn('flex items-start gap-3 rounded-2xl px-4 py-3 text-[13px] leading-relaxed', tone === 'warn' ? 'bg-amber-500/10 text-amber-900 dark:text-amber-200' : 'bg-[var(--au-accent-soft)] text-[var(--au-text)]')}>
      {Icon && <Icon className="mt-0.5 h-4 w-4 shrink-0 opacity-80" aria-hidden="true" />}
      <div>{children}</div>
    </div>
  );
}

export function AuraEmpty({ icon: Icon, title, text, action }: { icon: LucideIcon; title: string; text?: string; action?: React.ReactNode }) {
  return (
    <div className="au-tile px-6 py-10 text-center">
      <Icon className="mx-auto h-7 w-7 opacity-40" aria-hidden="true" />
      <p className="mt-3 text-[15px] font-semibold">{title}</p>
      {text && <p className="au-sub mx-auto mt-1 max-w-sm text-[13px]">{text}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

/** Fixed-ratio photo; shows the tint, never a broken image. */
export function AuraPhoto({ src, alt, ratio = '16/10', video = false, className, children }: { src?: string; alt: string; ratio?: string; video?: boolean; className?: string; children?: React.ReactNode }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={cn('au-photo', className)} style={{ aspectRatio: ratio }}>
      {src && !failed && (video
        ? <video src={src} muted playsInline preload="metadata" onError={() => setFailed(true)} />
        : <img src={src} alt={alt} loading="lazy" decoding="async" onError={() => setFailed(true)} />)}
      {children}
    </div>
  );
}

const DEFAULT_ORBIT: Array<{ to: string; label: string; icon: LucideIcon }> = [
  { to: '/raporto', label: 'Raporto problem', icon: FileText },
  { to: '/trackid', label: 'Gjurmo raportin', icon: Search },
  { to: '/harta', label: 'Harta', icon: MapPin },
  { to: '/detailed-registry', label: 'Regjistri', icon: ListChecks },
  { to: '/statistikat', label: 'Statistikat', icon: BarChart3 },
  { to: '/sherbimet', label: 'Shërbimet', icon: Building },
  { to: '/ndihma', label: 'Ndihma', icon: LifeBuoy },
  { to: '/kontakt', label: 'Kontakt', icon: Phone },
];

/**
 * Orbit of icons around a core icon. Every satellite is a real link: by default to the
 * eight main public routes, or to the `links` given (with matching `icons`).
 */
export function AuraOrbit({ core: Core, icons, links }: { core: LucideIcon; icons?: LucideIcon[]; links?: Array<{ to: string; label: string }> }) {
  const items = icons && links ? icons.map((icon, i) => ({ icon, ...links[i] })).filter(x => x.to) : DEFAULT_ORBIT;
  const sats = items.slice(0, 8);
  const { pathname } = useLocation();
  // The language prefix (/en/harta) is not part of the route being compared.
  const here = pathname.replace(/^\/[a-z]{2,3}(?=\/|$)/, '') || '/';
  const [label, setLabel] = useState<string | null>(null);
  const idle = dt('Lidhje të shpejta');
  /*
    The caption under the ring names the satellite being hovered, focused or held
    down with a finger. A tooltip would be clipped by the hero's overflow and does
    not exist on touch; a caption inside the orbit's own width does neither.
  */
  return (
    <div className="au-orbit-wrap">
      <nav className="au-orbit" aria-label={idle} onMouseLeave={() => setLabel(null)}>
        <span aria-hidden="true" className="au-orbit-ring inset-[6%]" />
        <span aria-hidden="true" className="au-orbit-ring inset-[26%]" />
        <span aria-hidden="true" className="au-orbit-core"><Core className="h-5 w-5" /></span>
        {sats.map((it, i) => {
          const ang = (i / sats.length) * Math.PI * 2 - Math.PI / 2;
          const r = i % 2 ? 34 : 46;
          const text = dt(it.label);
          const current = it.to === here;
          return (
            <Link key={it.to} to={it.to} aria-label={text} aria-current={current ? 'page' : undefined} title={text}
              data-current={current ? 'true' : undefined} className="au-orbit-sat"
              onMouseEnter={() => setLabel(text)} onFocus={() => setLabel(text)} onBlur={() => setLabel(null)}
              onTouchStart={() => setLabel(text)} onTouchEnd={() => setLabel(null)} onTouchCancel={() => setLabel(null)}
              style={{ left: `${50 + Math.cos(ang) * r}%`, top: `${50 + Math.sin(ang) * r}%`, animationDelay: `${i * 0.6}s` }}>
              <it.icon className="h-4 w-4" />
            </Link>
          );
        })}
      </nav>
      <p className="au-orbit-caption" aria-hidden="true" data-active={label ? 'true' : undefined}>{label ?? idle}</p>
    </div>
  );
}
