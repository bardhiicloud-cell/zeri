import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, Award, Eye, EyeOff, MapPinned, ShieldCheck, CheckCircle2 } from 'lucide-react';
import { dt } from '@/src/lib/dt';
import { BrandMark } from '@/src/components/BrandLogo';
import { cn } from '@/src/lib/utils';

const POINTS = [
  { icon: MapPinned, title: '38 Komuna të Lidhura', text: 'Raporto çdo problem me Track ID dhe ndiq zgjidhjen hap pas hapi.' },
  { icon: Award, title: 'Një Llogari e Unifikuar', text: 'Qasje automatike në Zëri i Qytetarëve, Debati Qytetar, Reels dhe Grupe.' },
  { icon: ShieldCheck, title: 'Privatësi & Siguri 0% EXIF', text: 'Të dhënat mbrohen sipas Ligjit 06/L-082 dhe fjalëkalimet kriptohen plotësisht.' },
];

interface AuthShellProps {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  backLabel?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

/** Premium Apple / Stripe-grade split layout for Login & Multi-Step Register. */
export function AuthShell({ title, subtitle, onBack, backLabel, children, footer }: AuthShellProps) {
  const { pathname } = useLocation();
  const isRegister = pathname.includes('/register');

  return (
    <div className="min-h-screen w-full bg-[#f4f6fb] font-sans text-slate-900 dark:bg-[#040914] dark:text-white lg:grid lg:grid-cols-2">
      {/* Left Brand Panel (Desktop) — Balanced Architectural Showcase */}
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-[#050f24] via-[#0a214a] to-[#12397d] p-12 text-white lg:flex xl:p-16">
        {/* Subtle architectural grid lines */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.6) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.6) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />

        <div className="relative z-10 mx-auto flex w-full max-w-lg items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-3 transition hover:opacity-90">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/20 backdrop-blur-sm">
              <BrandMark className="h-7 w-7" />
            </span>
            <span className="leading-tight">
              <span className="block text-base font-black tracking-tight text-white">Zëri i Qytetarëve</span>
              <span className="block text-[10px] font-bold uppercase tracking-[0.18em] text-cyan-200/80">Republika e Kosovës</span>
            </span>
          </Link>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-bold text-cyan-200 backdrop-blur-sm">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            <span>38 Komunat · Live</span>
          </span>
        </div>

        <div className="relative z-10 mx-auto w-full max-w-lg space-y-7">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-cyan-400/25 bg-cyan-400/10 px-3.5 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-cyan-200">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              <span>Republika e Kosovës · Platforma Qytetare</span>
            </span>
            <h2 className="mt-4 font-serif text-4xl font-black leading-[1.08] tracking-tight xl:text-[42px]">
              Kjo është Platforma Jote.
              <br />
              <span className="text-cyan-300">Zëri yt ka peshë.</span>
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-blue-100/80">
              Identiteti i unifikuar qytetar që të lidh drejtpërdrejt me komunën tënde, raportimet transparente dhe rrjetin social Debati Qytetar.
            </p>
          </div>

          <ul className="space-y-3">
            {POINTS.map(({ icon: Icon, title: t, text }) => (
              <li
                key={t}
                className="flex items-start gap-3.5 rounded-2xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur-sm transition hover:border-white/20 hover:bg-white/[0.09]"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-500/25 text-cyan-200 ring-1 ring-white/15">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <span className="block text-sm font-black text-white">{t}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-blue-100/80">{text}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-blue-200/70">
          <span>© {new Date().getFullYear()} {dt('Zëri Qytetarëve · Republika e Kosovës')}</span>
          <div className="flex items-center gap-4">
            <Link to="/privatesia" className="hover:text-white">Privatësia</Link>
            <Link to="/kushtet-e-perdorimit" className="hover:text-white">Kushtet</Link>
          </div>
        </div>
      </aside>

      {/* Right Form Panel */}
      <main className="relative flex min-h-screen flex-col items-center justify-center px-4 py-14 sm:px-8 lg:min-h-0 lg:py-10">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="absolute left-4 top-4 z-20 inline-flex min-h-10 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 shadow-xs transition hover:bg-slate-50 dark:border-white/10 dark:bg-slate-900 dark:text-slate-200 sm:left-8 sm:top-7"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {backLabel}
          </button>
        )}

        <div className="relative z-10 w-full max-w-[460px]">
          {/* Mobile Brand Header */}
          <div className="mb-6 flex flex-col items-center lg:hidden">
            <Link to="/" className="flex flex-col items-center">
              <BrandMark className="h-14 w-14" />
              <div className="mt-2 text-xl font-black tracking-tight text-slate-900 dark:text-white">Zëri i Qytetarëve</div>
              <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-blue-600 dark:text-cyan-400">Republika e Kosovës</div>
            </Link>
          </div>

          <div className="rounded-[28px] border border-slate-200/90 bg-white p-6 shadow-[0_24px_64px_-24px_rgba(15,23,42,0.16)] sm:p-9 dark:border-white/10 dark:bg-slate-900">
            {/* Clean Segmented Switcher: Hyr | Krijo Llogari */}
            <div className="mb-6 grid grid-cols-2 gap-1 rounded-2xl bg-slate-100 p-1 dark:bg-slate-800/90">
              <Link
                to="/login"
                className={cn(
                  'flex min-h-11 items-center justify-center rounded-xl text-xs font-black transition',
                  !isRegister
                    ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300',
                )}
              >
                Hyr
              </Link>
              <Link
                to="/register"
                className={cn(
                  'flex min-h-11 items-center justify-center rounded-xl text-xs font-black transition',
                  isRegister
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300',
                )}
              >
                Krijo Llogari
              </Link>
            </div>

            <h1 className="text-2xl font-black tracking-tight text-slate-950 sm:text-[26px] dark:text-white">{title}</h1>
            {subtitle && <p className="mt-1.5 text-xs leading-relaxed text-slate-500 sm:text-sm dark:text-slate-400">{subtitle}</p>}
            <div className="mt-6">{children}</div>
          </div>

          {footer && <div className="mt-5 text-center text-xs font-semibold text-slate-500 dark:text-slate-400">{footer}</div>}
        </div>
      </main>
    </div>
  );
}

interface AuthFieldProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'className'> {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  error?: string;
  hint?: React.ReactNode;
  action?: React.ReactNode;
}

/** Labelled input with leading icon and inline error. */
export function AuthField({ label, icon: Icon, error, hint, action, id, type, ...input }: AuthFieldProps) {
  const fieldId = id ?? `f-${label.replace(/\W+/g, '-').toLowerCase()}`;
  const isPassword = type === 'password';
  const [showPassword, setShowPassword] = useState(false);
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <label htmlFor={fieldId} className="text-xs font-bold text-slate-700 dark:text-slate-300">{label}</label>
        {action}
      </div>
      <div className="group relative">
        <Icon className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-slate-400 transition-colors group-focus-within:text-blue-600 dark:group-focus-within:text-cyan-400" />
        <input
          id={fieldId}
          type={isPassword && showPassword ? 'text' : type}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${fieldId}-err` : undefined}
          {...input}
          className={cn(
            'h-12 w-full rounded-xl border bg-slate-50/90 pl-11 text-sm font-medium text-slate-900 outline-none transition placeholder:text-slate-400 dark:bg-slate-800/80 dark:text-white dark:placeholder:text-slate-500',
            isPassword ? 'pr-11' : 'pr-4',
            'focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-500/12 dark:focus:bg-slate-900',
            error ? 'border-rose-400 bg-rose-50/40 dark:bg-rose-950/20' : 'border-slate-200 hover:border-slate-300 dark:border-white/10 dark:hover:border-white/20',
          )}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? dt('Fshih fjalëkalimin') : dt('Shfaq fjalëkalimin')}
            className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
          >
            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        )}
      </div>
      {error && <p id={`${fieldId}-err`} role="alert" className="mt-1.5 text-xs font-semibold text-rose-600 dark:text-rose-300">{error}</p>}
      {!error && hint}
    </div>
  );
}

export function AuthError({ children }: { children: React.ReactNode }) {
  return (
    <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold leading-relaxed text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
      {children}
    </div>
  );
}

export const authPrimaryBtn =
  'flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-sm font-black text-white shadow-sm shadow-blue-600/20 transition hover:bg-blue-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50';
export const authGoogleBtn =
  'flex h-12 w-full items-center justify-center gap-2.5 rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-800 shadow-2xs transition hover:border-slate-300 hover:bg-slate-50 dark:border-white/15 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700 disabled:opacity-50';
export const authGhostBtn =
  'flex h-11 w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10';

export function AuthDivider({ children }: { children: React.ReactNode }) {
  return (
    <div className="my-5 flex items-center gap-3 text-[11px] font-bold uppercase tracking-widest text-slate-400">
      <span className="h-px flex-1 bg-slate-200 dark:bg-white/10" />{children}<span className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
    </div>
  );
}

export const GoogleIcon = () => (
  <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.66-.22-2.45H12v4.64h6.46a5.53 5.53 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.56-5.17 3.56-8.82Z" />
    <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.88-3c-1.08.72-2.46 1.15-4.06 1.15-3.13 0-5.78-2.11-6.72-4.95H1.27v3.1A12 12 0 0 0 12 24Z" />
    <path fill="#FBBC05" d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.8.14-1.57.38-2.29v-3.1H1.27a12 12 0 0 0 0 10.78l4.01-3.1Z" />
    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42A11.97 11.97 0 0 0 12 0 12 12 0 0 0 1.27 6.61l4.01 3.1C6.22 6.86 8.87 4.75 12 4.75Z" />
  </svg>
);
