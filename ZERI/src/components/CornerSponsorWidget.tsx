import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowUpRight, ExternalLink, Megaphone, Minus, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useStore } from '../lib/store';
import { AD_FREE_SECTIONS, getAdSectionFromPath, stripLocalePrefix } from '../lib/adSections';
import { isSpecificScope, scopeKey } from '../lib/municipalityScope';
import { MunicipalityShield } from './MunicipalityShield';
import { AdRequestModal } from './AdRequestModal';

const DISMISS_STORAGE = 'zeri_corner_sponsor_dismissed_v1';
const MINIMIZE_STORAGE = 'zeri_corner_sponsor_minimized_v1';

const QUIET_PATHS = new Set([
  '/raporto',
  '/lajmero',
  '/partneret',
  '/pulsi',
  '/harta',
  '/login',
  '/register',
  '/kontakt',
  '/kontakte',
]);

/**
 * Executive Corner / Pop-up VIP Sponsor Widget.
 * - Strictly isolated by active municipality (local campaigns take first priority).
 * - Never renders on memorial/legal pages (`AD_FREE_SECTIONS`) or active form pages.
 * - On phones it starts minimized as a discreet compact pill above the dock so it
 *   never blocks reading; on desktop it slides into the bottom-right corner after 1.8s.
 */
export function CornerSponsorWidget() {
  const { pathname } = useLocation();
  const ads = useStore((s) => s.ads || []);
  const userMunicipality = useStore((s) => s.userMunicipality);
  const incrementAdView = useStore((s) => s.incrementAdView);
  const incrementAdClick = useStore((s) => s.incrementAdClick);

  const cleanPath = stripLocalePrefix(pathname);
  const section = getAdSectionFromPath(pathname);
  const blocked = AD_FREE_SECTIONS.has(section) || QUIET_PATHS.has(cleanPath);

  const activeCity = isSpecificScope(userMunicipality) ? scopeKey(userMunicipality) : undefined;

  const [ready, setReady] = useState(false);
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem(DISMISS_STORAGE) === '1';
    } catch {
      return false;
    }
  });
  const [userExpanded, setUserExpanded] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem(MINIMIZE_STORAGE) === '0';
    } catch {
      return false;
    }
  });
  const [userCollapsed, setUserCollapsed] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem(MINIMIZE_STORAGE) === '1';
    } catch {
      return false;
    }
  });
  const [mobileOverlayOpen, setMobileOverlayOpen] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setReady(true), 1600);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const onOverlay = (event: Event) => {
      const detail = (event as CustomEvent<{ open?: boolean } | undefined>).detail;
      setMobileOverlayOpen(Boolean(detail?.open));
    };
    window.addEventListener('zeri:mobile-overlay', onOverlay);
    return () => window.removeEventListener('zeri:mobile-overlay', onOverlay);
  }, []);

  const campaign = useMemo(() => {
    const cornerPool = ads.filter(
      (ad) =>
        ad.status === 'active' &&
        ['corner', 'floating', 'modal', 'sidebar'].includes(ad.position) &&
        ad.mediaType !== 'html' &&
        Boolean(ad.mediaUrl),
    );
    if (activeCity) {
      const local = cornerPool.filter(
        (ad) => ad.target !== 'Nacionale' && scopeKey(ad.target) === activeCity,
      );
      if (local.length > 0) return local[0];
    }
    const national = cornerPool.filter((ad) => ad.target === 'Nacionale');
    return national[0] ?? null;
  }, [ads, activeCity]);

  const isMobileViewport = typeof window !== 'undefined' && window.innerWidth < 1024;
  // Calm Apple editorial rule: when no active paid campaign exists, keep it minimized
  // as a discreet floating pill unless the visitor explicitly clicks to expand it.
  const minimized = userCollapsed
    ? true
    : userExpanded
      ? false
      : campaign
        ? isMobileViewport
        : true;

  useEffect(() => {
    if (ready && !blocked && !dismissed && !minimized && campaign?.id) {
      incrementAdView(campaign.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, blocked, dismissed, minimized, campaign?.id]);

  if (!ready || blocked || dismissed || mobileOverlayOpen) return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      window.sessionStorage.setItem(DISMISS_STORAGE, '1');
    } catch {
      // ignore
    }
  };

  const toggleMinimize = (next: boolean) => {
    setUserCollapsed(next);
    setUserExpanded(!next);
    try {
      window.sessionStorage.setItem(MINIMIZE_STORAGE, next ? '1' : '0');
    } catch {
      // ignore
    }
  };

  return (
    <>
      <div className="fixed bottom-[calc(5.65rem+env(safe-area-inset-bottom))] right-3 z-[42] print:hidden md:bottom-5 md:right-5">
        <AnimatePresence mode="wait">
          {minimized ? (
            <motion.div
              key="pill"
              initial={{ opacity: 0, scale: 0.94, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 8 }}
              className="flex items-center gap-1 rounded-full border border-slate-200/90 bg-white/95 p-1 pl-2.5 text-slate-900 shadow-[0_8px_24px_rgba(15,23,42,0.12)] backdrop-blur-md dark:border-white/15 dark:bg-slate-900/95 dark:text-white"
            >
              <button
                type="button"
                onClick={() => toggleMinimize(false)}
                className="flex min-h-7 items-center gap-1.5 py-0.5 pr-1.5 text-xs font-bold"
              >
                <MunicipalityShield name={activeCity || 'Gjithë Kosova'} size="xs" />
                <span>{campaign ? 'Partner i Zgjedhur' : `Partnerët · ${activeCity || 'Kosova'}`}</span>
                <span className="h-1.5 w-1.5 rounded-full bg-blue-600 dark:bg-cyan-400" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={dismiss}
                aria-label="Mbyll dritaren e partnerëve"
                className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition hover:bg-slate-200 hover:text-slate-900 dark:bg-white/10 dark:text-slate-300 dark:hover:bg-white/20 dark:hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            </motion.div>
          ) : (
            <motion.aside
              key="card"
              aria-label="Dritarja e Partnerëve"
              initial={{ opacity: 0, y: 16, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.97 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="w-[288px] overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 text-slate-900 shadow-[0_20px_48px_-14px_rgba(15,23,42,0.22)] backdrop-blur-xl sm:w-[308px] dark:border-white/15 dark:bg-slate-900/95 dark:text-white"
            >
              {/* Top Control Strip */}
              <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-3 py-2 dark:border-white/10 dark:bg-white/[0.04]">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                  <MunicipalityShield name={activeCity || 'Gjithë Kosova'} size="xs" />
                  {campaign
                    ? `Partner · ${campaign.target === 'Nacionale' ? 'Kosova' : campaign.target}`
                    : `Partneritet Lokal · ${activeCity || '38 Komunat'}`}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => toggleMinimize(true)}
                    aria-label="Zvogëlo"
                    className="flex h-6 w-6 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={dismiss}
                    aria-label="Mbyll"
                    className="flex h-6 w-6 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {campaign ? (
                <div>
                  <div className="relative aspect-[16/9] w-full overflow-hidden bg-slate-100 dark:bg-slate-950">
                    {campaign.mediaType === 'video' ? (
                      <video
                        src={campaign.mediaUrl}
                        muted
                        playsInline
                        autoPlay
                        loop
                        preload="metadata"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <img
                        src={campaign.mediaUrl}
                        alt={campaign.title}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                    )}
                  </div>
                  <div className="space-y-2.5 p-3.5">
                    <h4 className="line-clamp-2 text-xs font-bold leading-snug text-slate-900 sm:text-sm dark:text-white">
                      {campaign.title}
                    </h4>
                    {campaign.targetUrl && campaign.targetUrl !== '#' && (
                      <a
                        href={campaign.targetUrl}
                        target="_blank"
                        rel="noopener noreferrer sponsored"
                        onClick={() => incrementAdClick(campaign.id)}
                        className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-full bg-slate-900 px-3 text-xs font-bold text-white transition hover:bg-blue-700 dark:bg-white dark:text-slate-950"
                      >
                        <span>Vizito Partnerin</span>
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3 p-3.5">
                  <div>
                    <h4 className="text-sm font-bold leading-snug text-slate-900 dark:text-white">
                      {activeCity
                        ? `Hapësirë partneriteti në Komunën e ${activeCity}`
                        : 'Programi i Partnerëve Institucionalë & Lokalë'}
                    </h4>
                    <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      Prezencë e dedikuar me izolim gjeografik sipas komunës, pa penguar leximin qytetar.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setRequestOpen(true)}
                      className="inline-flex min-h-9 items-center justify-center gap-1 rounded-full bg-slate-900 px-3 text-xs font-bold text-white transition hover:bg-blue-700 dark:bg-white dark:text-slate-950"
                    >
                      <Megaphone className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Bëhu Partner</span>
                    </button>
                    <Link
                      to="/partneret"
                      className="inline-flex min-h-9 items-center justify-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-white/15 dark:bg-white/10 dark:text-white"
                    >
                      <span>Katalogu</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              )}
            </motion.aside>
          )}
        </AnimatePresence>
      </div>

      <AdRequestModal
        isOpen={requestOpen}
        onClose={() => setRequestOpen(false)}
        initialPackage="2_weeks"
        initialPostId={`Këndi VIP Pop-up | Komuna: ${activeCity || 'Nacionale'}`}
        initialPostContent="Këndi VIP Pop-up"
      />
    </>
  );
}
