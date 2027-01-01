import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Building2, FileText, HeartPulse, MapPin, Phone, Search, X } from 'lucide-react';
import { dt } from '@/src/lib/dt';
import { resolveCivicIntent } from '../lib/civicIntentRouter';

const QUICK_LINKS = [
  { label: 'Raporto një problem', hint: 'Foto + GPS + 16 drejtori', to: '/raporto', icon: FileText },
  { label: 'Gjurmo Track ID', hint: 'ZQ-..., LJ-..., DN-..., HC-...', to: '/trackid', icon: Search },
  { label: 'Harta Interaktive', hint: 'Shiko pikat live në 38 komuna', to: '/harta', icon: MapPin },
  { label: '38 Komunat e Kosovës', hint: 'Raporte & drejtori sipas komunës', to: '/komunat', icon: Building2 },
  { label: 'Regjistri Shëndetësor', hint: 'Mungesa e barnave & ndihmë', to: '/shendetesia', icon: HeartPulse },
  { label: 'Numrat e Emergjencës (112)', hint: 'Thirrje direkte 24/7', to: '/numrat-institucionet', icon: Phone },
] as const;

/**
 * Global Apple-style Ctrl+K / Cmd+K "Zëri 1-Klik" Spotlight Palette.
 * Available on all public pages (yields to Admin's own CommandPalette on /admin).
 */
export default function ZeriSpotlight() {
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const isAdminRoute = location.pathname.startsWith('/admin') || location.pathname.startsWith('/debatwp');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isAdminRoute) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === 'Escape' && open) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAdminRoute, open]);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(t);
  }, [open]);

  const intent = useMemo(() => resolveCivicIntent(query), [query]);

  const go = (to: string) => {
    setOpen(false);
    setQuery('');
    navigate(to);
  };

  if (!open || isAdminRoute) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={dt('Zëri 1-Klik — Kërkim i shpejtë')}
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 px-4 pt-16 backdrop-blur-sm sm:pt-24"
      onClick={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/15 dark:bg-slate-900">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (intent) go(intent.to);
          }}
          className="flex items-center gap-3 border-b border-slate-200/80 px-4 py-3.5 dark:border-white/10"
        >
          <Search className="h-5 w-5 shrink-0 text-blue-600" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={dt('Shkruaj problem, komunë, Track ID (p.sh. ZQ-...) ose shërbim...')}
            className="w-full bg-transparent text-sm font-medium text-slate-900 placeholder-slate-400 outline-none dark:text-white"
          />
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label={dt('Mbyll')}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>

        <div className="max-h-[65vh] overflow-y-auto p-3 space-y-2">
          {intent ? (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => go(intent.to)}
                className="flex w-full items-center gap-3 rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 text-left transition hover:bg-blue-50 dark:border-blue-500/30 dark:bg-blue-950/30 dark:hover:bg-blue-950/50"
              >
                <span className="shrink-0 rounded-full bg-blue-600 px-2.5 py-0.5 text-[11px] font-black text-white">
                  {dt(intent.badge)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-black text-slate-900 dark:text-white">
                    {dt(intent.title)}
                  </span>
                  <span className="block truncate text-xs text-slate-600 dark:text-slate-300">
                    {dt(intent.subtitle)}
                  </span>
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
              </button>

              {intent.secondary && (
                <button
                  type="button"
                  onClick={() => go(intent.secondary!.to)}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200"
                >
                  <span>{dt(intent.secondary.label)}</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          ) : (
            <div>
              <p className="px-2 pb-2 text-[11px] font-black uppercase tracking-wider text-slate-400">
                {dt('Veprime të shpejta (Zëri 1-Klik)')}
              </p>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {QUICK_LINKS.map(({ label, hint, to, icon: Icon }) => (
                  <button
                    key={to}
                    type="button"
                    onClick={() => go(to)}
                    className="flex items-center gap-3 rounded-xl border border-slate-200/70 p-3 text-left transition hover:border-blue-300 hover:bg-slate-50 dark:border-white/10 dark:hover:bg-slate-800"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-blue-600 dark:bg-slate-800 dark:text-blue-400">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-black text-slate-900 dark:text-white">{dt(label)}</span>
                      <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">{dt(hint)}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-4 py-2 text-[11px] font-semibold text-slate-500 dark:border-white/5 dark:bg-slate-800/50 dark:text-slate-400">
          <span>{dt('Enter = hap veprimin · Esc = mbyll')}</span>
          <span className="font-mono font-bold">Ctrl + K</span>
        </div>
      </div>
    </div>
  );
}
