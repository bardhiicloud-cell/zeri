import { ArrowRight, CheckCircle2, FileSearch, FolderOpen, HelpCircle, Map, MessageSquare, Newspaper, PenSquare, Phone } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { cn } from '../../lib/utils';

import { dt } from '@/src/lib/dt';

interface QuickAccessCard {
  to: string;
  title: string;
  description: string;
  action: string;
  tag: string;
  featured?: boolean;
  icon: LucideIcon;
  iconGradient: string;
  hoverBorder: string;
  pillTone: string;
  ctaHover: string;
  glowClass: string;
}

const QUICK_ACCESS_CARDS: QuickAccessCard[] = [
  {
    to: '/raporto',
    title: 'Raporto një problem',
    description: 'Ngarko foto/video nga terreni, zgjidh komunën & drejtorinë me 1 klik dhe merr Track ID.',
    action: 'Fillo raportimin',
    tag: '15 sek · Pa llogari',
    featured: true,
    icon: PenSquare,
    iconGradient: 'bg-white/15 text-white ring-1 ring-white/25',
    hoverBorder: 'hover:border-blue-400/60',
    pillTone: 'bg-white/15 text-cyan-200 border-white/20',
    ctaHover: '',
    glowClass: 'bg-cyan-400/20',
  },
  {
    to: '/raportet-e-mia',
    title: 'Raportet e mia',
    description: 'Të gjitha raportimet që keni dërguar me foto, video, tekst dhe statusin aktual.',
    action: 'Shiko raportet e mia',
    tag: 'Dosja jote',
    icon: FolderOpen,
    iconGradient: 'bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-[0_8px_20px_-6px_rgba(14,165,233,0.55)]',
    hoverBorder: 'hover:border-sky-300/90 dark:hover:border-sky-500/40',
    pillTone: 'bg-sky-50 text-sky-700 border-sky-200/70 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/25',
    ctaHover: 'group-hover:bg-sky-600 group-hover:text-white group-hover:border-sky-600',
    glowClass: 'bg-sky-400/15',
  },
  {
    to: '/trackid',
    title: 'Ndiq raportimin tim',
    description: 'Shkruaj kodin ZQ-, LJ-, HC- ose DN- për të parë përgjigjen zyrtare dhe ecurinë.',
    action: 'Gjej raportimin',
    tag: 'Track ID',
    icon: FileSearch,
    iconGradient: 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-[0_8px_20px_-6px_rgba(16,185,129,0.55)]',
    hoverBorder: 'hover:border-emerald-300/90 dark:hover:border-emerald-500/40',
    pillTone: 'bg-emerald-50 text-emerald-700 border-emerald-200/70 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/25',
    ctaHover: 'group-hover:bg-emerald-600 group-hover:text-white group-hover:border-emerald-600',
    glowClass: 'bg-emerald-400/15',
  },
  {
    to: '/harta',
    title: 'Shiko hartën e problemeve',
    description: 'Eksploro raportimet sipas lagjes, komunës dhe shkallës së urgjencës në kohë reale.',
    action: 'Hap hartën',
    tag: '38 Komuna',
    icon: Map,
    iconGradient: 'bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-[0_8px_20px_-6px_rgba(245,158,11,0.55)]',
    hoverBorder: 'hover:border-amber-300/90 dark:hover:border-amber-500/40',
    pillTone: 'bg-amber-50 text-amber-800 border-amber-200/70 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/25',
    ctaHover: 'group-hover:bg-amber-600 group-hover:text-white group-hover:border-amber-600',
    glowClass: 'bg-amber-400/15',
  },
  {
    to: '/debati',
    title: 'Debati Qytetar · Rrjeti Social',
    description: 'Reels 9:16 me muzikë, Stories 24h, Grupe sipas qytetit e lagjes dhe debate publike.',
    action: 'Hyr në Debati Qytetar',
    tag: 'Reels · Grupe',
    icon: MessageSquare,
    iconGradient: 'bg-gradient-to-br from-indigo-600 to-blue-700 text-white shadow-[0_8px_20px_-6px_rgba(79,70,229,0.55)]',
    hoverBorder: 'hover:border-indigo-300/90 dark:hover:border-indigo-500/40',
    pillTone: 'bg-indigo-50 text-indigo-700 border-indigo-200/70 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/25',
    ctaHover: 'group-hover:bg-indigo-600 group-hover:text-white group-hover:border-indigo-600',
    glowClass: 'bg-indigo-400/15',
  },
  {
    to: '/lajme',
    title: 'Lajmet & Njoftimet e Komunave',
    description: 'Lajme të verifikuara nga redaksia me lexim me zë, përgjigje zyrtare dhe filtër 38 komuna.',
    action: 'Lexo ose dëgjo lajmet',
    tag: 'Redaksia Live',
    icon: Newspaper,
    iconGradient: 'bg-gradient-to-br from-slate-800 to-slate-950 text-white shadow-[0_8px_20px_-6px_rgba(15,23,42,0.55)]',
    hoverBorder: 'hover:border-slate-400/90 dark:hover:border-slate-500/40',
    pillTone: 'bg-slate-100 text-slate-800 border-slate-200/70 dark:bg-white/10 dark:text-slate-200 dark:border-white/15',
    ctaHover: 'group-hover:bg-slate-900 group-hover:text-white group-hover:border-slate-900',
    glowClass: 'bg-slate-400/15',
  },
  {
    to: '/ndihma',
    title: 'Më duhet ndihmë',
    description: 'Gjej udhëzime të thjeshta hap pas hapi ose kërko mbështetje nga ekipi i platformës.',
    action: 'Hap qendrën e ndihmës',
    tag: 'Udhëzues',
    icon: HelpCircle,
    iconGradient: 'bg-gradient-to-br from-rose-500 to-pink-600 text-white shadow-[0_8px_20px_-6px_rgba(244,63,94,0.55)]',
    hoverBorder: 'hover:border-rose-300/90 dark:hover:border-rose-500/40',
    pillTone: 'bg-rose-50 text-rose-700 border-rose-200/70 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/25',
    ctaHover: 'group-hover:bg-rose-600 group-hover:text-white group-hover:border-rose-600',
    glowClass: 'bg-rose-400/15',
  },
  {
    to: '/kontakt-numrat',
    title: 'Më duhen numrat e telefonit',
    description: 'Kontakte emergjente 112, policia, zjarrfikësit, QKMF dhe drejtoritë komunale.',
    action: 'Gjej kontaktet',
    tag: '112 · Komuna',
    icon: Phone,
    iconGradient: 'bg-gradient-to-br from-teal-500 to-cyan-600 text-white shadow-[0_8px_20px_-6px_rgba(20,184,166,0.55)]',
    hoverBorder: 'hover:border-teal-300/90 dark:hover:border-teal-500/40',
    pillTone: 'bg-teal-50 text-teal-700 border-teal-200/70 dark:bg-teal-500/15 dark:text-teal-300 dark:border-teal-500/25',
    ctaHover: 'group-hover:bg-teal-600 group-hover:text-white group-hover:border-teal-600',
    glowClass: 'bg-teal-400/15',
  },
];

export function QuickAccessGrid() {
  return (
    <section aria-label={dt('Aksesi i shpejtë')} className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="title-serif text-lg font-black tracking-tight text-slate-900 dark:text-white sm:text-xl">
            {dt('Çfarë dëshiron të bësh sot?')}
          </h2>
          <p className="mt-0.5 text-xs font-medium text-slate-600 dark:text-slate-400">
            {dt('Zgjidh çfarë të duhet. Të udhëheqim hap pas hapi.')}
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-white/85 px-3 py-1 text-[11px] font-extrabold uppercase tracking-[0.14em] text-slate-600 shadow-2xs backdrop-blur-md dark:border-white/10 dark:bg-slate-900/70 dark:text-slate-300">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
          {dt('Ndihmë e shpejtë')}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {QUICK_ACCESS_CARDS.map((card) => {
          const Icon = card.icon;

          if (card.featured) {
            return (
              <Link
                key={card.to}
                to={card.to}
                className="group relative flex flex-col justify-between overflow-hidden rounded-[24px] border border-blue-500/30 bg-gradient-to-br from-[#071832] via-[#0c2d5e] to-[#134696] p-5 text-white shadow-[0_18px_40px_-18px_rgba(12,45,94,0.65)] transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_24px_48px_-16px_rgba(19,70,150,0.75)] active:scale-[0.99]"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-cyan-400/25 blur-2xl transition-transform duration-500 group-hover:scale-125"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-12 -left-8 h-32 w-32 rounded-full bg-blue-400/20 blur-2xl"
                />

                <div className="relative z-10 flex items-center justify-between gap-2">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-white ring-1 ring-white/25 backdrop-blur-md transition-transform duration-300 group-hover:scale-105">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-extrabold text-cyan-100 backdrop-blur-md">
                    <CheckCircle2 className="h-3 w-3 text-amber-300" aria-hidden="true" />
                    {card.tag}
                  </span>
                </div>

                <div className="relative z-10 mt-4">
                  <h3 className="text-[17px] font-black tracking-tight text-white">
                    {dt(card.title)}
                  </h3>
                  <p className="mt-1.5 text-xs sm:text-[13px] leading-relaxed text-blue-100/90">
                    {dt(card.description)}
                  </p>
                </div>

                <div className="relative z-10 mt-5 flex items-center justify-between gap-2 rounded-2xl bg-white px-4 py-2.5 text-xs font-black text-[#071832] shadow-sm transition-all duration-200 group-hover:bg-cyan-50">
                  <span>{dt(card.action)}</span>
                  <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" />
                </div>
              </Link>
            );
          }

          return (
            <Link
              key={card.to}
              to={card.to}
              className={cn(
                'group relative flex flex-col justify-between overflow-hidden rounded-[24px] border border-slate-200/85 bg-white/95 p-5 shadow-[0_8px_28px_-14px_rgba(15,23,42,0.08)] backdrop-blur-md transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_18px_38px_-16px_rgba(15,23,42,0.16)] active:scale-[0.99] dark:border-white/10 dark:bg-slate-900/90 dark:shadow-none',
                card.hoverBorder,
              )}
            >
              <div
                aria-hidden="true"
                className={cn(
                  'pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full blur-2xl opacity-0 transition-opacity duration-500 group-hover:opacity-100',
                  card.glowClass,
                )}
              />

              <div className="relative z-10 flex items-center justify-between gap-2">
                <div
                  className={cn(
                    'flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl transition-transform duration-300 group-hover:scale-105',
                    card.iconGradient,
                  )}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <span
                  className={cn(
                    'rounded-full border px-2.5 py-0.5 text-[11px] font-bold',
                    card.pillTone,
                  )}
                >
                  {card.tag}
                </span>
              </div>

              <div className="relative z-10 mt-4">
                <h3 className="text-base font-black tracking-tight text-slate-900 dark:text-white">
                  {dt(card.title)}
                </h3>
                <p className="mt-1.5 text-xs sm:text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">
                  {dt(card.description)}
                </p>
              </div>

              <div className="relative z-10 mt-4 flex items-center justify-between border-t border-slate-100 pt-3.5 dark:border-white/10">
                <span className="text-xs font-extrabold text-slate-800 transition-colors group-hover:text-slate-950 dark:text-slate-200 dark:group-hover:text-white">
                  {dt(card.action)}
                </span>
                <span
                  className={cn(
                    'flex h-7 w-7 items-center justify-center rounded-full border border-slate-200/90 bg-slate-50 text-slate-600 transition-all duration-200 dark:border-white/10 dark:bg-white/5 dark:text-slate-300',
                    card.ctaHover,
                  )}
                >
                  <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
