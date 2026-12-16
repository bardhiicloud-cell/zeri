import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Flame, MapPin, ChevronDown, Sun, Moon, X, Check, Globe2 } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { BrandMark } from '../BrandLogo';
import { ResponseNotificationsBell } from '../NewNewsBadge';
import { useStore } from '../../lib/store';
import { useThemePreference } from '../../lib/themePreference';
import { ALL_SCOPE, isSpecificScope, scopeKey, searchMunicipalities } from '../../lib/municipalityScope';
import { useCivicPulse, recordCivicMicroAction, triggerHaptic } from '../../lib/civicPulse';
import { cn } from '../../lib/utils';

const TOP_CITIES = ['Prishtinë', 'Prizren', 'Pejë', 'Gjilan', 'Ferizaj', 'Mitrovicë', 'Gjakovë', 'Podujevë'] as const;

/**
 * Compact 48px native-app mobile top bar (< md).
 * Gives every phone user 1-tap access to:
 *  1) Brand home
 *  2) Current municipality switcher pill (no hunting inside deep menus)
 *  3) Live "Pulsi" button with daily streak flame badge
 *  4) Notifications & Day/Night switch
 */
export function MobileTopBar() {
  const { pathname } = useLocation();
  const currentUser = useStore((s) => s.currentUser);
  const userMunicipality = useStore((s) => s.userMunicipality);
  const setUserMunicipality = useStore((s) => s.setUserMunicipality);
  const { isDark, toggleTheme } = useThemePreference();

  const scoped = isSpecificScope(userMunicipality);
  const activeCity = scoped ? scopeKey(userMunicipality) : '';
  const { storage, completedMissionsCount } = useCivicPulse(currentUser?.points ?? 0, scoped);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState('');
  const filteredCities = searchMunicipalities(query);
  const onPulsePage = pathname.endsWith('/pulsi');

  const pickCity = (city: string) => {
    triggerHaptic('light');
    setUserMunicipality(city);
    if (city !== ALL_SCOPE) {
      recordCivicMicroAction('scope', city);
    }
    setPickerOpen(false);
    setQuery('');
  };

  return (
    <>
      <header className="sticky top-0 z-30 flex h-12 w-full items-center justify-between gap-1.5 border-b border-slate-200/80 bg-white/95 px-2.5 pt-[env(safe-area-inset-top)] backdrop-blur-md md:hidden dark:border-white/10 dark:bg-slate-900/95">
        <Link
          to="/"
          aria-label="Zëri Qytetarëve — Ballina"
          className="flex shrink-0 items-center gap-1.5 rounded-xl py-1 pr-1"
        >
          <BrandMark className="h-7 w-7 shrink-0" />
          <span className="hidden min-[370px]:inline text-[13px] font-black tracking-tight text-slate-900 dark:text-white">
            Zëri
          </span>
        </Link>

        {/* 1-Tap Municipality Scope Pill */}
        <button
          type="button"
          data-tap-compact
          onClick={() => setPickerOpen(true)}
          aria-label="Ndrysho komunën"
          className="flex h-8 min-w-0 max-w-[155px] items-center gap-1 rounded-full border border-slate-200/90 bg-slate-50 px-2.5 text-xs font-bold text-slate-800 transition active:scale-95 dark:border-white/10 dark:bg-slate-800 dark:text-slate-100"
        >
          <MapPin className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-cyan-400" aria-hidden="true" />
          <span className="truncate">{activeCity || 'Gjithë Kosova'}</span>
          <ChevronDown className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
        </button>

        {/* Right cluster: Live Pulse + Streak, Notifications, Theme */}
        <div className="flex shrink-0 items-center gap-1">
          <Link
            to="/pulsi"
            onClick={() => triggerHaptic('light')}
            className={cn(
              'relative inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-xs font-black transition active:scale-95',
              onPulsePage
                ? 'bg-gradient-to-r from-orange-500 to-rose-600 text-white shadow-sm'
                : 'border border-orange-300/70 bg-gradient-to-r from-amber-50 to-orange-50 text-orange-700 dark:border-orange-500/30 dark:from-orange-950/60 dark:to-rose-950/60 dark:text-orange-300',
            )}
          >
            <Flame className={cn('h-3.5 w-3.5 shrink-0', onPulsePage ? 'text-white' : 'text-orange-500')} aria-hidden="true" />
            <span>Pulsi</span>
            {storage.streakDays > 0 ? (
              <span className={cn(
                'rounded-full px-1 text-[10px] font-black tabular-nums',
                onPulsePage ? 'bg-white/25 text-white' : 'bg-orange-500 text-white',
              )}>
                {storage.streakDays}
              </span>
            ) : completedMissionsCount < 3 ? (
              <span className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-pulse" aria-hidden="true" />
            ) : null}
          </Link>

          <ResponseNotificationsBell />

          <button
            type="button"
            data-tap-compact
            onClick={toggleTheme}
            aria-label={isDark ? 'Ndërro në ditë' : 'Ndërro në natë'}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200/80 text-slate-600 transition active:scale-95 dark:border-white/10 dark:text-slate-300"
          >
            {isDark ? <Sun className="h-3.5 w-3.5 text-amber-400" /> : <Moon className="h-3.5 w-3.5 text-indigo-600" />}
          </button>
        </div>
      </header>

      {/* Quick 1-Tap Municipality Sheet */}
      <AnimatePresence>
        {pickerOpen && (
          <div className="fixed inset-0 z-[90] flex items-end justify-center md:hidden" role="dialog" aria-modal="true" aria-label="Zgjidh komunën">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setPickerOpen(false)}
              className="absolute inset-0 bg-slate-950/55"
            />
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', duration: 0.3, bounce: 0 }}
              className="relative flex max-h-[78dvh] w-full flex-col overflow-hidden rounded-t-[26px] border-t border-slate-200 bg-white pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-2xl dark:border-white/10 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-white/10">
                <div className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-blue-600 dark:text-cyan-400" />
                  <span className="text-sm font-black text-slate-900 dark:text-white">Zgjidh Komunën</span>
                </div>
                <button
                  type="button"
                  data-tap-compact
                  onClick={() => setPickerOpen(false)}
                  aria-label="Mbyll"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="p-3 space-y-2.5 overflow-y-auto overscroll-contain">
                <button
                  type="button"
                  onClick={() => pickCity(ALL_SCOPE)}
                  className={cn(
                    'flex min-h-11 w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-black transition active:scale-[0.99]',
                    !scoped
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-800 dark:border-white/10 dark:bg-slate-800 dark:text-slate-100',
                  )}
                >
                  <span className="flex items-center gap-2">
                    <Globe2 className="h-4 w-4" />
                    Gjithë Kosova (38 Komunat)
                  </span>
                  {!scoped && <Check className="h-4 w-4" />}
                </button>

                <div className="grid grid-cols-2 gap-1.5">
                  {TOP_CITIES.map((city) => {
                    const selected = activeCity === city;
                    return (
                      <button
                        key={city}
                        type="button"
                        onClick={() => pickCity(city)}
                        className={cn(
                          'flex min-h-10 items-center justify-between rounded-xl border px-3 py-2 text-xs font-bold transition active:scale-[0.98]',
                          selected
                            ? 'border-blue-500 bg-blue-50 text-blue-800 dark:bg-blue-950/60 dark:text-blue-200'
                            : 'border-slate-200/80 bg-white text-slate-700 dark:border-white/10 dark:bg-slate-800/70 dark:text-slate-200',
                        )}
                      >
                        <span className="truncate">{city}</span>
                        {selected && <Check className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-cyan-400" />}
                      </button>
                    );
                  })}
                </div>

                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Kërko nga të 38 komunat..."
                  aria-label="Kërko komunën"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-blue-500 dark:border-white/10 dark:bg-slate-950 dark:text-white"
                />

                {query.trim() && (
                  <div className="space-y-1 pt-1">
                    {filteredCities.map((city) => (
                      <button
                        key={city}
                        type="button"
                        onClick={() => pickCity(city)}
                        className="flex min-h-10 w-full items-center justify-between rounded-xl border border-slate-100 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 dark:border-white/10 dark:bg-slate-800 dark:text-slate-100"
                      >
                        <span>{city}</span>
                        {activeCity === city && <Check className="h-3.5 w-3.5 text-blue-600" />}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
