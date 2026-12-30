import { useState } from 'react';
import { PenSquare, FileText, Users, Building2, Heart, Sun, Moon } from 'lucide-react';
import { dt } from '@/src/lib/dt';
import { BrandMark } from '@/src/components/BrandLogo';
import { cn } from '@/src/lib/utils';
import nationalHeroDay from '@/src/assets/images/national-hero-day.webp';
import nationalHeroNight from '@/src/assets/images/national-hero-night.webp';

const CHIPS = [
  { icon: Users, label: 'Qytetarët raportojnë', tone: 'text-blue-600 bg-blue-500/15 dark:text-blue-300' },
  { icon: Building2, label: 'Institucionet veprojnë', tone: 'text-emerald-600 bg-emerald-500/15 dark:text-emerald-300' },
  { icon: Heart, label: 'Komuniteti përmirësohet', tone: 'text-rose-600 bg-rose-500/15 dark:text-rose-300' },
];

const HERO_IMG_DESKTOP_CLASS =
  'hidden sm:block absolute bottom-0 right-0 h-full w-auto max-w-[54%] object-contain object-right opacity-100 [mask-image:linear-gradient(90deg,transparent_0%,black_22%,black_100%)]';

/**
 * Hero shown on Ballina when the scope is "Gjithë Kosova".
 * Features a Kosovo cultural and civic panorama (Skanderbeg, Kulla, Mosque,
 * Cathedral, National Library, Prizren Stone Bridge & Fortress, Sahat Kulla,
 * and Sharr/Rugova peaks) in matching day and night illustrations.
 */
export function NationalHero({ onReport, onViewReports }: { onReport: () => void; onViewReports: () => void }) {
  const [sceneMode, setSceneMode] = useState<'auto' | 'day' | 'night'>('auto');
  const isNight = sceneMode === 'night';
  const isDay = sceneMode === 'day';

  return (
    <section
      aria-labelledby="national-hero-title"
      className={cn(
        'relative isolate w-full overflow-hidden rounded-[28px] border shadow-[0_20px_60px_-30px_rgba(30,64,175,0.45)] transition-colors duration-500',
        isNight
          ? 'border-white/10 text-white shadow-[0_20px_60px_-30px_rgba(0,0,0,0.9)]'
          : isDay
            ? 'border-sky-200/70 text-slate-900'
            : 'border-sky-200/70 dark:border-white/10 dark:shadow-[0_20px_60px_-30px_rgba(0,0,0,0.9)]',
      )}
    >
      {/* ── Day scene ── */}
      <div
        aria-hidden="true"
        className={cn(
          'absolute inset-0 -z-10 bg-[linear-gradient(100deg,#f0f7ff_0%,#e8f3fe_38%,#d5eafd_72%,#cce4fc_100%)] transition-opacity duration-500',
          isNight ? 'opacity-0 pointer-events-none' : isDay ? 'opacity-100' : 'opacity-100 dark:opacity-0',
        )}
      >
        <img src={nationalHeroDay} alt="" decoding="async" fetchPriority="high" className={HERO_IMG_DESKTOP_CLASS} />
        <div className="hidden sm:block absolute inset-0 bg-[linear-gradient(90deg,rgba(240,247,255,0.94)_0px,rgba(240,247,255,0.72)_330px,transparent_490px)]" />
      </div>

      {/* ── Night scene ── */}
      <div
        aria-hidden="true"
        className={cn(
          'absolute inset-0 -z-10 bg-[linear-gradient(100deg,#00071a_0%,#030e26_38%,#071b3c_72%,#0a1e43_100%)] transition-opacity duration-500',
          isNight ? 'opacity-100' : isDay ? 'opacity-0 pointer-events-none' : 'opacity-0 dark:opacity-100',
        )}
      >
        <img src={nationalHeroNight} alt="" decoding="async" fetchPriority="high" className={HERO_IMG_DESKTOP_CLASS} />
        <div className="hidden sm:block absolute inset-0 bg-[linear-gradient(90deg,rgba(0,7,26,0.88)_0px,rgba(0,7,26,0.62)_330px,transparent_490px)]" />
      </div>

      <div className="relative flex flex-col gap-5 p-5 sm:p-7 lg:p-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={cn(
              'inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-black uppercase tracking-[0.18em] backdrop-blur',
              isNight
                ? 'border-cyan-300/25 bg-white/10 text-cyan-200'
                : isDay
                  ? 'border-sky-300/60 bg-white/75 text-sky-800'
                  : 'border-sky-300/60 bg-white/75 text-sky-800 dark:border-cyan-300/25 dark:bg-white/10 dark:text-cyan-200',
            )}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            {dt('Platforma kombëtare e angazhimit qytetar')}
          </span>

          <div
            role="group"
            aria-label="Pamja e Kosovës ditë ose natë"
            className={cn(
              'inline-flex items-center gap-0.5 rounded-full border p-0.5 text-[11px] font-bold backdrop-blur-md',
              isNight
                ? 'border-white/20 bg-slate-950/55 text-white'
                : isDay
                  ? 'border-slate-300/70 bg-white/80 text-slate-800'
                  : 'border-slate-300/70 bg-white/80 text-slate-800 dark:border-white/20 dark:bg-slate-950/55 dark:text-white',
            )}
          >
            {([
              { id: 'day', label: 'Ditë', icon: Sun },
              { id: 'night', label: 'Natë', icon: Moon },
            ] as const).map((m) => {
              const MIcon = m.icon;
              const selected = sceneMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSceneMode((cur) => (cur === m.id ? 'auto' : m.id))}
                  className={cn(
                    'inline-flex min-h-7 items-center gap-1 rounded-full px-2.5 py-1 transition',
                    selected
                      ? 'bg-blue-600 text-white shadow-2xs'
                      : 'opacity-80 hover:opacity-100',
                  )}
                >
                  <MIcon className="h-3 w-3" aria-hidden="true" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-5">
          <div className="max-w-xl lg:max-w-[56%]">
            <div className="flex items-center gap-4 sm:gap-5">
              <BrandMark className="h-14 w-14 sm:h-20 sm:w-20 lg:h-22 lg:w-22 drop-shadow-[0_6px_18px_rgba(14,116,244,0.28)] dark:drop-shadow-[0_0_24px_rgba(34,211,238,0.4)]" />
              <div className="min-w-0">
                <h1
                  id="national-hero-title"
                  className={cn(
                    'text-[1.7rem] font-black leading-[0.95] tracking-tight sm:text-5xl lg:text-[3.25rem]',
                    isNight ? 'text-white' : isDay ? 'text-slate-900' : 'text-slate-900 dark:text-white',
                  )}
                >
                  Zëri <span className="bg-gradient-to-r from-blue-600 to-cyan-500 bg-clip-text text-transparent dark:from-cyan-300 dark:to-blue-400">Qytetarëve</span>
                </h1>
                <p
                  className={cn(
                    'mt-2 text-xs font-bold uppercase tracking-[0.32em]',
                    isNight ? 'text-cyan-300' : isDay ? 'text-sky-700' : 'text-sky-700 dark:text-cyan-300',
                  )}
                >
                  {dt('Gjithë Kosova')} · 38 Komuna
                </p>
              </div>
            </div>

            <p
              className={cn(
                'mt-4 max-w-lg text-sm leading-relaxed sm:text-[15px]',
                isNight ? 'text-slate-200' : isDay ? 'text-slate-700' : 'text-slate-700 dark:text-slate-300',
              )}
            >
              {dt('Raportoni probleme, merrni pjesë në vendimmarrje dhe ndihmoni në përmirësimin e shërbimeve në komunën tuaj.')}
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onReport}
                className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-extrabold text-white shadow-sm transition hover:bg-blue-700 active:scale-[0.98]"
              >
                <PenSquare className="h-4 w-4" aria-hidden="true" />
                {dt('Raporto një problem')}
              </button>
              <button
                type="button"
                onClick={onViewReports}
                className={cn(
                  'inline-flex min-h-12 items-center gap-2 rounded-xl border px-5 text-sm font-bold backdrop-blur transition active:scale-[0.98]',
                  isNight
                    ? 'border-white/20 bg-white/10 text-white hover:bg-white/15'
                    : isDay
                      ? 'border-slate-900/15 bg-white/85 text-slate-900 hover:bg-white'
                      : 'border-slate-900/15 bg-white/85 text-slate-900 hover:bg-white dark:border-white/20 dark:bg-white/5 dark:text-white dark:hover:bg-white/10',
                )}
              >
                <FileText className="h-4 w-4" aria-hidden="true" />
                {dt('Shiko raportimet')}
              </button>
            </div>

            {/* Clean inline trust strip — never overlaps the Kosovo skyline on desktop */}
            <ul className="mt-5 flex flex-wrap items-center gap-2">
              {CHIPS.map(({ icon: Icon, label, tone }) => (
                <li
                  key={label}
                  className={cn(
                    'flex items-center gap-2 rounded-full border px-3 py-1.5 backdrop-blur-md',
                    isNight
                      ? 'border-white/15 bg-slate-900/60'
                      : isDay
                        ? 'border-sky-200/80 bg-white/85'
                        : 'border-sky-200/80 bg-white/85 dark:border-white/10 dark:bg-slate-900/60',
                  )}
                >
                  <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${tone}`}>
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <span
                    className={cn(
                      'text-xs font-bold',
                      isNight ? 'text-slate-100' : isDay ? 'text-slate-800' : 'text-slate-800 dark:text-slate-100',
                    )}
                  >
                    {dt(label)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Mobile Full-Width Panoramic Skyline Showcase with Brand Emblem & Civic Quote in the left sky */}
        <div className="relative -mx-5 -mb-5 mt-1 overflow-hidden sm:hidden">
          <div className="relative aspect-[16/8.2] w-full">
            <img
              src={nationalHeroDay}
              alt="Panorama e Kosovës — Ditë"
              decoding="async"
              fetchPriority="high"
              className={cn(
                'absolute inset-0 h-full w-full object-cover object-right transition-opacity duration-500',
                isNight ? 'opacity-0' : isDay ? 'opacity-100' : 'opacity-100 dark:opacity-0',
              )}
            />
            <img
              src={nationalHeroNight}
              alt="Panorama e Kosovës — Natë"
              decoding="async"
              fetchPriority="high"
              className={cn(
                'absolute inset-0 h-full w-full object-cover object-right transition-opacity duration-500',
                isNight ? 'opacity-100' : isDay ? 'opacity-0' : 'opacity-0 dark:opacity-100',
              )}
            />

            {/* Left sky composition: Zëri Brand Mark + Civic Quote (clear of minaret & bridge) */}
            <div className="absolute inset-y-0 left-0 z-10 flex w-[38%] flex-col justify-start pl-3.5 pr-1 pt-5">
              <div className="flex items-center gap-1.5">
                <BrandMark className="h-7 w-7 shrink-0 drop-shadow-xs" />
                <span
                  className={cn(
                    'text-[9.5px] font-black uppercase tracking-[0.15em]',
                    isNight ? 'text-sky-300' : isDay ? 'text-blue-700' : 'text-blue-700 dark:text-sky-300',
                  )}
                >
                  Zëri · RKS
                </span>
              </div>
              <p
                className={cn(
                  'mt-2 text-[13px] font-black leading-[1.15] tracking-tight',
                  isNight ? 'text-white' : isDay ? 'text-[#0b1f3a]' : 'text-[#0b1f3a] dark:text-white',
                )}
              >
                Çdo zë ndërton qytetin.
              </p>
              <p
                className={cn(
                  'mt-1 text-[10px] font-semibold leading-snug',
                  isNight ? 'text-slate-200/90' : isDay ? 'text-slate-600' : 'text-slate-600 dark:text-slate-200/90',
                )}
              >
                Një vend, një zë — 38 komuna bashkë.
              </p>
            </div>

            <div
              aria-hidden="true"
              className={cn(
                'pointer-events-none absolute inset-x-0 top-0 h-10 bg-gradient-to-b to-transparent',
                isNight
                  ? 'from-[#030e26]'
                  : isDay
                    ? 'from-[#e8f3fe]'
                    : 'from-[#e8f3fe] dark:from-[#030e26]',
              )}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
