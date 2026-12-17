import { useState, useMemo, useEffect } from 'react';
import { useStore } from '../lib/store';
import { useLanguage } from '../lib/LanguageContext';
import { MapPin, Navigation, Loader2, Search, CheckCircle2, X } from 'lucide-react';
import { MunicipalityShield } from './MunicipalityShield';
import toast from 'react-hot-toast';
import { motion, AnimatePresence } from 'framer-motion';
import { normalizeMunicipalityName, isInsideKosovo } from '../lib/municipalityNormalizer';
import { hasAnalyticsConsent, hasDecided, onConsentChange } from '../lib/consent';
import { AGE_PASSED_EVENT, isAgeVerified } from '../lib/ageGate';
import {
  ALL_MUNICIPALITIES,
  ALL_SCOPE, searchMunicipalities
} from '../lib/municipalityScope';

/**
 * The prompt opens on the absence of a stored choice, not on the value of the
 * scope. Keying it off `userMunicipality !== null` used to mean the modal
 * re-opened on every single reload for anyone who had deliberately chosen the
 * whole country, and it could never be dismissed once the sentinel string
 * replaced null.
 */

const QUICK_CITIES = ['Prishtinë', 'Prizren', 'Pejë', 'Gjilan', 'Ferizaj', 'Mitrovicë', 'Gjakovë', 'Podujevë'] as const;

export function LocationDetectorModal() {
  const { dt } = useLanguage();
  const setUserMunicipality = useStore(state => state.setUserMunicipality);
  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [geolocationAllowed, setGeolocationAllowed] = useState<boolean>(() => hasAnalyticsConsent());

  // The banner can be answered after this modal mounts, so follow the event
  // rather than sampling the flag once. Law 06/L-082 requires the citizen's
  // explicit, specific consent before the browser geolocation API is touched.
  useEffect(() => {
    return onConsentChange(() => setGeolocationAllowed(hasAnalyticsConsent()));
  }, []);

  // A first visit used to stack three gates at once (age, cookies, location).
  // The location prompt now waits until the age check is passed and the cookie
  // question is answered, so the citizen meets one question at a time.
  const [gatesClear, setGatesClear] = useState<boolean>(() => isAgeVerified() && hasDecided());
  useEffect(() => {
    const refresh = () => setGatesClear(isAgeVerified() && hasDecided());
    window.addEventListener(AGE_PASSED_EVENT, refresh);
    const off = onConsentChange(refresh);
    return () => {
      window.removeEventListener(AGE_PASSED_EVENT, refresh);
      off();
    };
  }, []);

  // Persist only the municipality name. The Geolocation coordinates feed the
  // single reverse-geocode call below and are then discarded: they never reach
  // localStorage, the Zustand store or Firestore.
  const handleManualSelect = (muni: string) => {
    // The store setter is the only writer of the persisted key; writing it here
    // as well was the second half of the double-write race between this modal
    // and the sidebar switcher.
    setUserMunicipality(muni);
    toast.success(dt(`Vendndodhja u vendos në:`) + ' ' + muni, {
      icon: '📍'
    });
  };

  const handleAutoDetect = () => {
    if (!geolocationAllowed) {
      toast.error(dt("Për të gjetur vendndodhjen automatikisht duhet të pranoni përdorimin e të dhënave analitike në panelin e privatësisë."));
      return;
    }
    if (!navigator.geolocation) {
      toast.error(dt("Shfletuesi juaj nuk mbështet gjetjen e vendndodhjes."));
      return;
    }
    setIsLoading(true);

    // The Geolocation callback can fire more than once and the modal may unmount
    // mid-request. The latch makes every exit path release the spinner exactly once.
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      setIsLoading(false);
    };

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;

        // Drop positions outside Kosovo's bounding box before any network call.
        if (!isInsideKosovo(latitude, longitude)) {
          toast.success(dt("Nuk u gjet përputhje e saktë komune, mund ta zgjidhni manualisht."));
          finish();
          return;
        }

        try {
          // zoom=10 keeps the lookup at municipality level, and coarse accuracy
          // stops it from narrowing the result down to a single street.
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&zoom=10&addressdetails=1&lat=${latitude}&lon=${longitude}`,
            { headers: { 'Accept-Language': 'sq' } }
          );
          if (!res.ok) throw new Error(`Geocoder responded ${res.status}`);
          const data = await res.json();
          const address = (data && data.address) || {};
          const rawCity = address.city
            || address.town
            || address.county
            || address.municipality
            || address.village
            || address.suburb
            || '';

          // One shared spelling table (Pristina / Prishtinë / Priština) instead of
          // the 50-entry literal that used to be inlined in this component.
          const matched = normalizeMunicipalityName(rawCity)
            || ALL_MUNICIPALITIES.find((municipality) =>
              normalizeMunicipalityName(municipality) === normalizeMunicipalityName(rawCity)
            )
            || null;
          if (matched) {
            handleManualSelect(matched);
          } else {
            toast.success(dt("Nuk u gjet përputhje e saktë komune, mund ta zgjidhni manualisht."));
          }
        } catch {
          toast.error(dt("Gabim gjatë lidhjes me serverin e lokacionit."));
        } finally {
          finish();
        }
      },
      () => {
        toast.error(dt("Keni refuzuar qasjen në lokacion ose ka ndodhur një gabim. Zgjidhni manualisht."));
        finish();
      },
      { enableHighAccuracy: false, maximumAge: 300000, timeout: 8000 }
    );
  };

  const filteredMunicipalities = useMemo(
    () => searchMunicipalities(searchQuery),
    [searchQuery]
  );

  // Reactive, not sampled: answering the prompt (or picking a municipality
  // anywhere else) must dismiss it for good. A one-time read left the modal
  // stuck on screen when the choice was made by a sibling component after
  // mount — the citizen could see their municipality saved while the gate
  // stayed up, and every in-app navigation re-showed it.
  const hasAnswered = useStore(state => state.hasChosenMunicipality);
  if (hasAnswered || !gatesClear) return null;


  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[99999] flex items-end justify-center sm:items-center sm:p-6">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => handleManualSelect(ALL_SCOPE)}
          className="absolute inset-0 bg-slate-950/55 md:backdrop-blur-md"
        />

        <motion.div
          initial={{ opacity: 0, y: 28 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 28 }}
          transition={{ type: "spring", duration: 0.34, bounce: 0 }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="location-dialog-title"
          className="relative flex max-h-[84dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-[28px] border border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl dark:border-white/10 dark:bg-slate-900 sm:max-h-[calc(100dvh-2rem)] sm:rounded-2xl md:flex-row md:pb-0"
        >
          {/* Mobile drag pill + 1-tap dismiss */}
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 md:hidden dark:border-white/10">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
                <MapPin className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <h2 className="truncate text-base font-black text-slate-900 dark:text-white">
                  {dt("Zgjidhni Vendndodhjen")}
                </h2>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                  1 prekje për komunën tuaj ose gjithë Kosovën
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleManualSelect(ALL_SCOPE)}
              aria-label={dt('Mbyll')}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Left Side: Presentation (Desktop only so mobile stays compact & thumb-first) */}
          <div className="relative hidden shrink-0 flex-col justify-between overflow-hidden bg-(--color-brand-primary) p-6 text-white dark:bg-blue-700 md:flex md:w-2/5">
            <div className="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full blur-3xl -mr-20 -mt-20 pointer-events-none" />
            <div className="absolute bottom-0 left-0 w-48 h-48 bg-blue-900/20 rounded-full blur-2xl -ml-10 -mb-10 pointer-events-none" />

            <div className="relative z-10">
              <div className="flex w-12 h-12 bg-white/20 backdrop-blur-sm rounded-2xl items-center justify-center mb-6 shadow-inner border border-white/20">
                <MapPin className="w-6 h-6 text-white" />
              </div>
              <h2 id="location-dialog-title" className="text-2xl font-black tracking-tight mb-3">
                {dt("Zgjidhni Vendndodhjen")}
              </h2>
              <p className="text-blue-100 font-medium text-sm leading-relaxed mb-6">
                {dt("Përjetoni platformën në mënyrë të personalizuar. Duke zgjedhur komunën tuaj, ne do t'ju shfaqim njoftimet, debatet dhe informacionet më relevante për zonën tuaj.")}
              </p>
            </div>

            <div className="relative z-10 space-y-3">
              <div className="flex items-center gap-3 text-sm font-medium text-blue-50">
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                <span>{dt("100% Privat dhe Anonim")}</span>
              </div>
              <div className="flex items-center gap-3 text-sm font-medium text-blue-50">
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                <span>{dt("Asnjë ruajtje e IP-së")}</span>
              </div>
              <div className="flex items-center gap-3 text-sm font-medium text-blue-50">
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                <span>{dt("Lokalizim Inteligjent")}</span>
              </div>
            </div>
          </div>

          {/* Right Side: Fast Thumb Selection */}
          <div className="flex min-h-0 flex-1 flex-col p-4 sm:p-6 md:max-h-[min(700px,calc(100dvh-2rem))] md:w-3/5">
            {/* Primary 1-tap national & auto-detect row */}
            <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => handleManualSelect(ALL_SCOPE)}
                className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-blue-800 px-3.5 py-2.5 text-xs font-black text-white shadow-sm transition active:scale-[0.98]"
              >
                <MunicipalityShield name="Gjithë Kosova" size="xs" />
                <span>Gjithë Kosova (38 Komuna)</span>
              </button>
              <button
                type="button"
                onClick={handleAutoDetect}
                disabled={isLoading}
                className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs font-bold text-blue-800 transition hover:border-blue-300 active:scale-[0.98] disabled:opacity-70 dark:border-blue-800/60 dark:bg-slate-800 dark:text-blue-200"
              >
                {isLoading ? (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                ) : (
                  <Navigation className="h-4 w-4 shrink-0" />
                )}
                <span>Gjej me GPS</span>
              </button>
            </div>

            {/* Instant 1-tap top cities grid */}
            {!searchQuery.trim() && (
              <div className="mb-3">
                <p className="mb-1.5 text-[11px] font-black uppercase tracking-wider text-slate-400">
                  Zgjedhje e shpejtë
                </p>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {QUICK_CITIES.map((city) => (
                    <button
                      key={city}
                      type="button"
                      onClick={() => handleManualSelect(city)}
                      className="flex min-h-10 items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-2.5 py-2 text-xs font-bold text-slate-800 transition hover:border-blue-400 hover:bg-blue-50 active:scale-[0.97] dark:border-white/10 dark:bg-slate-800/70 dark:text-slate-100"
                    >
                      <MunicipalityShield name={city} size="xs" />
                      <span className="truncate">{city}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="relative mb-2.5">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder={dt("Kërko komunën...")}
                aria-label={dt("Kërko komunën...")}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition placeholder:text-slate-400"
              />
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1 custom-scrollbar space-y-1">
              {filteredMunicipalities.length > 0 ? (
                filteredMunicipalities.map(m => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => handleManualSelect(m)}
                    className="w-full px-3.5 py-2.5 text-sm font-bold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 hover:border-blue-500/50 hover:bg-blue-50/50 dark:hover:bg-blue-900/20 rounded-xl text-left transition flex items-center justify-between active:scale-[0.99]"
                  >
                    <span className="flex items-center gap-2.5">
                      <MunicipalityShield name={m} size="xs" />
                      <span>{m}</span>
                    </span>
                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  </button>
                ))
              ) : (
                <div className="py-6 text-center text-slate-600 dark:text-slate-400 text-sm font-medium">
                  {dt("Nuk u gjet asnjë komunë.")}
                </div>
              )}
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
