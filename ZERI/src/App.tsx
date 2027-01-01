import { dt } from '@/src/lib/dt';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState, Suspense } from 'react';
import ReactGA from 'react-ga4';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { isKnownPagePath, isLocalePrefix } from './lib/knownRoutes';
import { DEFAULT_DESCRIPTION, ROUTE_DESCRIPTIONS } from './lib/routeDescriptions';
import { usePageMeta } from './lib/usePageMeta';
import { parseLocalePath } from './lib/seo';
import { analyzeTheme } from './lib/themePreference';
import { setRuntimeLanguage, rescanRuntimeTranslation } from './lib/runtimeTranslate';
import { useLanguage } from './lib/LanguageContext';
import { Toaster } from 'react-hot-toast';
import DialogHost from './components/DialogHost';
import { AppLayout } from './components/layout/AppLayout.tsx';
import CookieConsentBanner from './components/CookieConsentBanner.tsx';
const FloatingSupportBot = React.lazy(() => import('./components/FloatingSupportBot'));
const ZeriSpotlight = React.lazy(() => import('./components/ZeriSpotlight'));
const Dashboard = React.lazy(() => import('./pages/Dashboard.tsx'));
const DetailedRegistryPage = React.lazy(() => import('./pages/DetailedRegistryPage.tsx'));
const TrackIdPage = React.lazy(() => import('./pages/TrackIdPage'));
const ReportsHubPage = React.lazy(() => import('./pages/ReportsHubPage'));
const LajmeroPage = React.lazy(() => import('./pages/LajmeroPage'));
const MyModerationPage = React.lazy(() => import('./pages/MyModerationPage'));
const VerificationRequestPage = React.lazy(() => import('./pages/VerificationRequestPage'));
const CitizenHelpCenterPage = React.lazy(() => import('./pages/CitizenHelpCenterPage.tsx'));
const ReportIssue = React.lazy(() => import('./pages/ReportIssue'));
const MapPage = React.lazy(() => import('./pages/MapPage.tsx'));
const ContactNumbersPage = React.lazy(() => import('./pages/ContactNumbersPage'));
const DonationsPage = React.lazy(() => import('./pages/DonationsPage.tsx'));
const PollsPage = React.lazy(() => import('./pages/PollsPage.tsx'));
const StatisticsPage = React.lazy(() => import('./pages/StatisticsPage.tsx'));
const HealthRegistryPage = React.lazy(() => import('./pages/HealthRegistryPage.tsx'));
const KomunatPage = React.lazy(() => import('./pages/KomunatPage'));
const SherbimetPage = React.lazy(() => import('./pages/SherbimetPage'));
const IdeaPage = React.lazy(() => import('./pages/IdeaPage'));
const PartnersPage = React.lazy(() => import('./pages/PartnersPage'));
const DebateAdminPage = React.lazy(() => import('./pages/DebateAdminPage'));
const ProjektetPage = React.lazy(() => import('./pages/ProjektetPage'));
const LajmePage = React.lazy(() => import('./pages/LajmePage.tsx'));
const KontaktPage = React.lazy(() => import('./pages/KontaktPage'));
const RrethProjektitPage = React.lazy(() => import('./pages/RrethProjektitPage'));
const TermsOfServicePage = React.lazy(() => import('./pages/TermsOfServicePage'));
const PrivacyPolicyPage = React.lazy(() => import('./pages/PrivacyPolicyPage'));
const NotFoundPage = React.lazy(() => import('./pages/NotFoundPage'));
const ZeriQytetarPage = React.lazy(() => import('./pages/ZeriQytetarPage'));
const CivicPulsePage = React.lazy(() => import('./pages/CivicPulsePage.tsx'));
const ProfilePage = React.lazy(() => import('./pages/ProfilePage.tsx'));
const ShareTargetPage = React.lazy(() => import('./pages/ShareTargetPage'));
const DebatiShell = React.lazy(() => import('./pages/debati/DebatiShell'));
const KosovaHubPage = React.lazy(() => import('./pages/heritage/KosovaHubPage'));
const KosovaSectionPage = React.lazy(() => import('./pages/heritage/KosovaSectionPage'));
const HeritageEntryPage = React.lazy(() => import('./pages/heritage/HeritageEntryPage'));
const UckArchivePage = React.lazy(() => import('./pages/heritage/UckArchivePage'));
const AdminPanel = React.lazy(() => import('./pages/AdminPanel.tsx'));
const ModerationCenterPage = React.lazy(() => import('./pages/ModerationCenterPage.tsx'));
const MunicipalityPanelPage = React.lazy(() => import('./pages/MunicipalityPanelPage.tsx'));
const MonitoringPage = React.lazy(() => import('./pages/MonitoringPage.tsx'));
const TransparencyPage = React.lazy(() => import('./pages/TransparencyPage.tsx'));
const LoginPage = React.lazy(() => import('./pages/LoginPage.tsx'));
const RegisterPage = React.lazy(() => import('./pages/RegisterPage.tsx'));
const AuthActionPage = React.lazy(() => import('./pages/AuthActionPage.tsx'));
import { useStore, DEMO_REPORTS } from './lib/store';
import { isLive as isBroadcastLive } from './lib/notificationPlacements';
import { realContactOrEmpty } from './lib/placeholderContacts';
import { PUBLIC_LIMITS, STAFF_LIMITS } from './lib/loadLimits';
import { canAccessAdmin } from './lib/adminPermissions';
import { LanguageProvider } from './lib/LanguageContext';
import { LanguageUrlSync } from './lib/LanguageUrlSync';
import ScrollToTop from './components/ScrollToTop';
import { GlobalAlert } from './components/GlobalAlert';
import { SeriousAnnouncementPopup } from './components/SeriousAnnouncementPopup';

import { auth, db } from './lib/firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { isGuestFirebaseUser, signInAsGuest } from './lib/guestSession';
import { canReadAllReports, startPublicReports } from './lib/publicReportsApi';
import { registerGuest, keepRegisteringGuest } from './lib/guestApi';
import { doc, getDoc, collection, onSnapshot, query, orderBy, setDoc, limit, where } from 'firebase/firestore';
import { getOrCreateGuestUser } from './lib/session';
import { GA_CONFIG, hasAnalyticsConsent, onConsentChange } from './lib/consent';

/**
 * Module-level memo for the anonymous-auth warning.
 *
 * It has to outlive the component: StrictMode remounts the effect, so a ref
 * would be reset and the warning would print twice anyway. A module flag is the
 * only scope that survives the remount and still resets on a real page reload.
 */
let warnedAnonymousDisabled = false;

/**
 * Single-flight promise for the guest session upgrade.
 *
 * StrictMode invokes the mount effect twice, so without this the second call
 * starts a *second* `accounts:signUp` request before the first has settled. The
 * in-flight promise is shared, so the network sees one attempt per page load and
 * both callers resolve from the same result. It is module-scoped rather than a
 * ref for the same reason as the flag above: refs do not survive a remount.
 */
let guestSessionPromise: Promise<void> | null = null;

/**
 * Google Analytics 4 bootstrap, gated on consent.
 *
 * The measurement ID is a public build constant (it is not a secret), but the
 * script itself must never load without a positive answer under Law 06/L-082.
 * `hasAnalyticsConsent()` returns false while the citizen is undecided, so a
 * first-time visitor never causes a single gtag request.
 */
function useAnalyticsConsent(): boolean {
  const [consented, setConsented] = useState<boolean>(() => hasAnalyticsConsent());

  useEffect(() => {
    // The visitor may answer the banner after the app has already mounted.
    return onConsentChange(() => setConsented(hasAnalyticsConsent()));
  }, []);

  return consented;
}

function AnalyticsTracker({ enabled }: { enabled: boolean }) {
  const location = useLocation();

  useEffect(() => {
    if (!enabled) return;
    if (!import.meta.env.VITE_GA_MEASUREMENT_ID) return;
    ReactGA.send({ hitType: 'pageview', page: location.pathname + location.search });
  }, [enabled, location]);

  return null;
}

/**
 * Route-aware document title.
 *
 * Declaring the title per page means updating 27 files every time a label
 * changes, and forgetting one leaves a stale name in the browser tab and in the
 * shared link. The route table here is the single list, and a page can still
 * override it by calling usePageMeta directly.
 */
const ROUTE_TITLES: Record<string, string> = {
  '/': 'Ballina',
  '/detailed-registry': 'Regjistri i Raporteve',
  '/regjistri': 'Regjistri i Raporteve',
  '/registry': 'Regjistri i Raporteve',
  '/trackid': 'Gjej raportin me Track ID',
  '/trackid/detaje': 'Gjej raportin me Track ID',
  '/lajmero': 'Lajmëro',
  '/moderimi-im': 'Moderimi i llogarisë sime',
  '/verifikimi': 'Kërko verifikimin',
  '/ndihma': 'Qendra e Ndihmës',
  '/raporto': 'Raporto një Problem',
  '/harta': 'Harta e Raporteve',
  '/statistikat': 'Statistikat',
  '/shendetesia': 'Regjistri Shëndetësor',
  '/semundjet': 'Regjistri Shëndetësor',
  '/sondazhet': 'Sondazhet Publike',
  '/sondazhe': 'Sondazhet Publike',
  '/komunat': 'Komunat',
  '/transparenca': 'Qendra e Transparencës',
  '/sherbimet': 'Shërbimet',
  '/Idea': 'Idetë Qytetare',
  '/idea': 'Idetë Qytetare',
  '/projektet': 'Projektet Qytetare',
  '/lajme': 'Lajmet',
  '/lajmet': 'Lajmet',
  '/kontakt': 'Kontakt',
  '/kontakte': 'Kontakt',
  '/kontakt-numrat': 'Numrat & Institucionet',
  '/rreth-projektit': 'Rreth Projektit',
  '/rreth-nesh': 'Rreth Projektit',
  '/kushtet-e-perdorimit': 'Kushtet e Përdorimit',
  '/terms': 'Kushtet e Përdorimit',
  '/privatesia': 'Politika e Privatësisë',
  '/politika-e-priveritetit': 'Politika e Privatësisë',
  '/politika-e-cookies': 'Politika e Privatësisë',
  '/donacion': 'Ndihma & Donacione',
  '/partneret': 'Partnerët & Reklama',
  '/raportet-e-mia': 'Raportet e mia',
  '/zeri-qytetar': 'Zëri i Qytetarëve — çka bëjmë ne',
  '/pulsi': 'Pulsi Qytetar Live',
  '/profili': 'Profili Im',
  '/debati': 'Debati Qytetar — Rrjeti Social',
  '/forum': 'Debati Qytetar — Rrjeti Social',
  '/kosova': 'Kosova — një popull, një histori, një e ardhme',
  '/historia-e-uck': 'Historia e UÇK-së',
  '/login': 'Hyrja',
  '/register': 'Regjistrohu',
  // Staff places. Without these the browser tab said "Page not found" on a page that was found.
  '/admin': 'Paneli i administrimit',
  '/approvals': 'Miratimet',
  '/agent': 'Paneli i agjentit',
  '/menagjer': 'Menaxheri i agjentëve',
  '/monitorim': 'Menaxheri i agjentëve',
  '/komuna': 'Paneli i komunës',
  '/komuna-panel': 'Paneli i komunës',
  '/debatwp': 'Admini i Debatit Publik',
  '/debatiwp': 'Admini i Debatit Publik',
  '/moderim': 'Qendra e moderimit',
};

/** Keeps the runtime translator in step with the active language and route. */
export function RuntimeTranslation() {
  const { pathname } = useLocation();
  const { language } = useLanguage();
  useEffect(() => {
    setRuntimeLanguage(language);
  }, [language]);
  useEffect(() => {
    rescanRuntimeTranslation();
  }, [pathname]);
  return null;
}

/**
 * The shell for `/:lang/...`. `:lang` matches any single segment, so without this
 * check `/nuk-ekziston` rendered the home page (a soft 404). A segment that is not
 * a language prefix gets the real 404 page inside the same shell.
 */
function LangScope() {
  const { lang } = useParams();
  return <AppLayout>{isLocalePrefix(lang) ? undefined : <NotFoundPage />}</AppLayout>;
}

function LangAuthRoute({ element }: { element: React.ReactElement }) {
  const { lang } = useParams();
  return isLocalePrefix(lang) ? element : <AppLayout><NotFoundPage /></AppLayout>;
}

export function RouteTitle() {
  const { pathname } = useLocation();
  // Subscribing to the language re-renders this on a language switch, so the
  // browser tab title follows the interface language.
  const { language } = useLanguage();
  // `/en/forum` and `/forum` are the same page: look the title up on the path
  // without its language prefix, otherwise every prefixed URL got "not found".
  const { pagePath } = parseLocalePath(pathname);
  const key = pagePath.length > 1 ? pagePath.replace(/\/+$/, '') : pagePath;
  // Chapters and entries of the Kosovo archives set their own, more specific title; this is the fallback.
  const title = ROUTE_TITLES[key] ?? (key.startsWith('/debati/') ? ROUTE_TITLES['/debati'] : key.startsWith('/kosova/') ? ROUTE_TITLES['/kosova'] : key.startsWith('/historia-e-uck/') ? ROUTE_TITLES['/historia-e-uck'] : undefined);
  const isVerifiedLocale = ['sq', 'en', 'de', 'sr', 'bs', 'tr'].includes(language);
  usePageMeta(dt(title ?? 'Faqja nuk u gjet', language), title === undefined ? undefined : dt(ROUTE_DESCRIPTIONS[key] ?? (key.startsWith('/kosova/') ? ROUTE_DESCRIPTIONS['/kosova'] : key.startsWith('/historia-e-uck/') ? ROUTE_DESCRIPTIONS['/historia-e-uck'] : DEFAULT_DESCRIPTION), language), { noindex: !isVerifiedLocale || (title === undefined && !isKnownPagePath(pathname)) });
  return null;
}

export default function App() {
  const analyticsConsented = useAnalyticsConsent();

  /**
   * Initialise GA4 only after a positive consent decision.
   *
   * `anonymize_ip` plus the disabled Google Signals and ad-personalisation
   * signals mean the analytics property never holds data that could be joined
   * back to a citizen, which is the point at which the processing stops being
   * personal data under Article 4(1) of Law 06/L-082.
   */
  useEffect(() => {
    const measurementId = import.meta.env.VITE_GA_MEASUREMENT_ID;
    if (!analyticsConsented || !measurementId) return;

    if (!ReactGA.isInitialized) {
      ReactGA.initialize(measurementId, {
        testMode: import.meta.env.DEV === true,
        gaOptions: {
          anonymize_ip: GA_CONFIG.anonymize_ip,
          allow_google_signals: GA_CONFIG.allow_google_signals,
          allow_ad_personalization_signals: GA_CONFIG.allow_ad_personalization_signals,
        },
      });
    } else {
      ReactGA.gtag('consent', 'update', {
        analytics_storage: 'granted',
      });
    }
  }, [analyticsConsented]);

  /**
   * Theme analyzer report. Once per session, and only with analytics consent,
   * record which theme the visitor got and why (their own choice, the device
   * setting, or the day default), so the share of night-mode visitors is
   * measurable. No identifier is attached.
   */
  useEffect(() => {
    if (!analyticsConsented || !ReactGA.isInitialized) return;
    try {
      if (sessionStorage.getItem('zeri-theme-reported')) return;
      sessionStorage.setItem('zeri-theme-reported', '1');
    } catch {
      // Without sessionStorage the event may repeat per page load; harmless.
    }
    const analysis = analyzeTheme();
    ReactGA.event('theme_resolved', {
      theme: analysis.theme,
      theme_source: analysis.source,
      system_prefers_dark: analysis.systemPrefersDark,
      forced_colors: analysis.forcedColors,
    });
  }, [analyticsConsented]);

  // Withdrawing consent must stop collection, not just prevent it from starting.
  useEffect(() => {
    if (!analyticsConsented && ReactGA.isInitialized) {
      ReactGA.gtag('consent', 'update', {
        analytics_storage: 'denied',
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
      });
    }
  }, [analyticsConsented]);

  const initialize = useStore(state => state.initialize);
  const checkSLAs = useStore(state => state.checkSLAs);
  const setCurrentUser = useStore(state => state.setCurrentUser);
  const setReports = useStore(state => state.setReports);
  const setReportsStatus = useStore(state => state.setReportsStatus);
  const setDonationCauses = useStore(state => state.setDonationCauses);
  const setPolls = useStore(state => state.setPolls);
  const setAds = useStore(state => state.setAds);
  const setNotifications = useStore(state => state.setNotifications);
  const setAuditLogs = useStore(state => state.setAuditLogs);
  const currentUserId = useStore(state => state.currentUser?.id);
  const currentUserRole = useStore(state => state.currentUser?.role);

  /**
   * AdSense credentials, for superadmin only.
   *
   * Attached in its own effect keyed on the resolved user role so it actually
   * subscribes after `onAuthStateChanged` resolves a superadmin session, without
   * tearing down all public Firestore listeners on login/logout.
   */
  useEffect(() => {
    const user = useStore.getState().currentUser;
    if (!canAccessAdmin(user)) return;
    const qAllDonations = query(
      collection(db, 'donationCauses'),
      orderBy('createdAt', 'desc'),
      limit(PUBLIC_LIMITS.donationCauses),
    );
    return onSnapshot(
      qAllDonations,
      (snapshot) => {
        if (snapshot.empty) {
          setDonationCauses([]);
          return;
        }
        const liveCauses = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          let createdAt = data.createdAt;
          if (createdAt && typeof createdAt.toDate === 'function') {
            createdAt = createdAt.toDate().toISOString();
          } else if (createdAt && typeof createdAt === 'object' && createdAt.seconds) {
            createdAt = new Date(createdAt.seconds * 1000).toISOString();
          }
          return { ...data, id: docSnap.id, createdAt: createdAt || new Date().toISOString() };
        }) as any;
        setDonationCauses(liveCauses);
      },
      () => undefined,
    );
  }, [currentUserId, currentUserRole, setDonationCauses]);

  useEffect(() => {
    if (currentUserRole !== 'superadmin') return;
    const unsubscribePrivateSettings = onSnapshot(doc(db, 'settings', 'ads-private'), (docSnap) => {
      if (!docSnap.exists()) return;
      const data = docSnap.data();
      useStore.getState().setSystemSettings({
        ...useStore.getState().systemSettings,
        adSenseEnabled: data.adSenseEnabled ?? false,
        adSenseClientId: data.adSenseClientId || '',
        adSenseSlot: data.adSenseSlot || '',
        adSenseCode: data.adSenseCode || '',
      });
    }, () => {
      // A non-superadmin staffer is denied this read by design; the panel
      // simply shows the fields empty for them.
    });
    return () => {
      unsubscribePrivateSettings();
    };
  }, [currentUserId, currentUserRole]);

  useEffect(() => {
    initialize();
    if (canAccessAdmin(useStore.getState().currentUser)) {
      checkSLAs();
    }

    // Every Firestore write (report creation, votes, comments) requires an
    // authenticated uid, so visitors are upgraded to an anonymous session.
    //
    // When the Anonymous provider is disabled in the Firebase project this fails
    // with a 400 from identitytoolkit, and the citizen simply keeps the local
    // guest session. Two things had to change here:
    //
    //   - The attempt is single-flight. React 19 StrictMode mounts effects twice
    //     in development, so this used to fire two `accounts:signUp` requests and
    //     log two console errors for one page load — which is exactly the kind of
    //     noise that hides a real failure.
    //   - The disabled-provider outcome is remembered, so it is reported once per
    //     session instead of on every mount.
    //
    // The browser still prints one "Failed to load resource: 400" line for the
    // rejected request itself. That line is emitted by the network stack and
    // cannot be suppressed from application code; it is the signal that the
    // provider is off, not a bug in the page.
    const startGuestSession = async () => {
      if (guestSessionPromise) return guestSessionPromise;

      guestSessionPromise = (async () => {
        try {
          // Firebase restores a saved session asynchronously. Until it has
          // finished, `currentUser` is null even for someone who is signed in, so
          // checking it straight away made every reload sign the person in as a
          // new anonymous guest, replacing their real session: a staff member who
          // pressed F5 was thrown out. Wait for the restore to settle first.
          await auth.authStateReady();
          if (!auth.currentUser) {
            const guest = await signInAsGuest();
            if (guest.ok === false) throw new Error(guest.reason);
          }
        } catch (error) {
          guestSessionPromise = null;
          const code: string = error?.code || '';
          // A signed-in user must never be downgraded to guest: this catch can
          // fire after onAuthStateChanged has already restored a real account
          // (e.g. a slow anonymous sign-up racing the session restore).
          if (!useStore.getState().currentUser) {
            setCurrentUser(getOrCreateGuestUser());
          } else if (useStore.getState().currentUser.role !== 'guest') {
            // Real account already present — leave it alone.
            return;
          } else {
            setCurrentUser(getOrCreateGuestUser());
          }

          const providerDisabled =
            code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation';

          if (providerDisabled) {
            if (!warnedAnonymousDisabled) {
              warnedAnonymousDisabled = true;
              console.warn(
                'Anonymous Auth është i çaktivizuar në këtë projekt Firebase. Sistemi vazhdon me ' +
                  'sesion lokal mysafir për raportime dhe ndjekje.'
              );
            }
          } else {
            console.warn('Nuk u krijua sesion mysafir në Firebase, u përdor sesioni lokal:', error?.message || error);
          }
        }
      })();

      return guestSessionPromise;
    };

    void startGuestSession();

    let publicNotifications: any[] = [];
    let personalNotifications: any[] = [];
    let unsubscribePersonalNotifications: (() => void) | undefined;
    // Which source feeds the list of reports depends on who is signed in (see lib/publicReportsApi.ts).
    let stopReports: () => void = () => undefined;
    let reportsRun = 0;
    let switchReportsSource: (user: import('firebase/auth').User | null) => Promise<void> = async () => undefined;
    let unsubscribeAuditLogs: (() => void) | undefined;
    let stopGuestRetry: (() => void) | undefined;
    const syncNotifications = () => {
      const currentNotifs = useStore.getState().notifications;
      const readIds = new Set(currentNotifs.filter(notification => notification.isRead).map(notification => notification.id));
      const merged = new Map([...publicNotifications, ...personalNotifications].map(notification => [
        notification.id,
        { ...notification, isRead: readIds.has(notification.id) },
      ]));
      setNotifications(
        Array.from(merged.values()).sort(
          (left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()
        )
      );
    };

    // Auth Listener
    const unsubscribeAuth = onAuthStateChanged(auth, async (firebaseUser) => {
      unsubscribePersonalNotifications?.();
      unsubscribePersonalNotifications = undefined;
      personalNotifications = [];
      syncNotifications();
      void switchReportsSource(firebaseUser);

      if (firebaseUser) {
        const qPersonalNotifications = query(
          collection(db, 'notifications'),
          where('userId', '==', firebaseUser.uid),
          limit(50)
        );
        unsubscribePersonalNotifications = onSnapshot(qPersonalNotifications, snapshot => {
          personalNotifications = snapshot.docs.map(notificationDoc => {
            const data = notificationDoc.data();
            const createdAt = data.createdAt?.toDate
              ? data.createdAt.toDate().toISOString()
              : typeof data.createdAt === 'string' ? data.createdAt : new Date().toISOString();
            return { ...data, id: notificationDoc.id, createdAt };
          }).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
          syncNotifications();
        }, error => {
          console.error('Njoftimet personale nuk u ngarkuan:', error);
        });
      }

      {
        if (firebaseUser) {
          unsubscribeAuditLogs?.();
          unsubscribeAuditLogs = undefined;
          try {
            const userDoc = await getDoc(doc(db, "users", firebaseUser.uid));
            let userData: any;
            if (userDoc.exists() && !(isGuestFirebaseUser(firebaseUser) && typeof userDoc.data().guestNumber !== 'number')) {
              userData = userDoc.data();
              setCurrentUser(userData);
            } else if (isGuestFirebaseUser(firebaseUser)) {
              // A guest gets their number and profile from the server (Mysafir-0000001, …): the
              // database rules refuse a guest writing their own profile from the browser.
              userData = await registerGuest(firebaseUser);
              setCurrentUser(userData);
              stopGuestRetry?.();
              if (typeof userData?.guestNumber !== 'number') {
                stopGuestRetry = keepRegisteringGuest(firebaseUser, profile => setCurrentUser(profile));
              }
            } else {
              // Create minimal non-privileged profile for new users; firestore.rules
              // forbids client writes containing privileged fields (email, role, points, badges, isVerified).
              const safeProfile = {
                id: firebaseUser.uid,
                name: firebaseUser.displayName || 'Përdorues i Panjohur',
                avatar: firebaseUser.photoURL || '',
                createdAt: new Date().toISOString()
              };
              await setDoc(doc(db, "users", firebaseUser.uid), safeProfile);
              userData = {
                ...safeProfile,
                email: firebaseUser.email || '',
                role: 'citizen',
                points: 0,
                badges: [],
                isVerified: firebaseUser.emailVerified || false,
              };
              setCurrentUser(userData);
            }
            if (canAccessAdmin(userData)) {
              /**
               * Bounded audit feed.
               *
               * Staff-only, so it costs nothing for citizens — but a staff
               * member who leaves the admin panel open holds a listener that
               * re-reads on every write the platform makes. The limit is the
               * page a supervisor reviews; anything older is fetched by filter
               * in the monitoring view rather than streamed to every session.
               */
              const qAuditLogs = query(
                collection(db, 'auditLogs'),
                orderBy('createdAt', 'desc'),
                limit(STAFF_LIMITS.auditLogs)
              );
              unsubscribeAuditLogs = onSnapshot(qAuditLogs, snapshot => {
                const logs = snapshot.docs.map(auditDoc => {
                  const data = auditDoc.data();
                  const createdAt = data.createdAt?.toDate
                    ? data.createdAt.toDate().toISOString()
                    : typeof data.createdAt === 'string' ? data.createdAt : new Date().toISOString();
                  return { ...data, id: auditDoc.id, createdAt };
                });
                setAuditLogs(logs as any);
              }, error => {
                console.warn('Regjistri i auditimit nuk u ngarkua:', error);
              });
            }
          } catch (e) {
            console.error("Gabim gjatë leximit të përdoruesit", e);
          }
        } else if (!auth.currentUser) {
          // No signed-in session at all (neither real nor anonymous) —
          // only now is a guest session appropriate.
          setCurrentUser(getOrCreateGuestUser());
        } else {
          // There IS a currentUser in Firebase but onAuthStateChanged delivered
          // null: this happens transiently during a token refresh. Never wipe
          // the profile to guest here — the next callback restores it.
        }
      }
    });

    // Reports Listener
    let prevReports: any[] = [];
    setReportsStatus('loading');
    const startFirestoreReports = (): (() => void) => {
    const q = query(collection(db, "reports"), orderBy("createdAt", "desc"), limit(100)); // P2: Limit queries for scale
    return onSnapshot(q, (snapshot) => {
      if (snapshot.empty) {
        // Only a development build falls back to demo data; production renders
        // the real (empty) state rather than fake reports that look live.
        setReports(import.meta.env.DEV ? DEMO_REPORTS : []);
        setReportsStatus('ready');
        return;
      }

      const liveReports = snapshot.docs.map(doc => {
        const data = doc.data();
        let createdAt = data.createdAt;
        if (createdAt && typeof createdAt.toDate === 'function') {
          createdAt = createdAt.toDate().toISOString();
        } else if (createdAt && typeof createdAt === 'object' && createdAt.seconds) {
          createdAt = new Date(createdAt.seconds * 1000).toISOString();
        }

        let resolvedAt = data.resolvedAt;
        if (resolvedAt && typeof resolvedAt.toDate === 'function') {
          resolvedAt = resolvedAt.toDate().toISOString();
        } else if (resolvedAt && typeof resolvedAt === 'object' && resolvedAt.seconds) {
          resolvedAt = new Date(resolvedAt.seconds * 1000).toISOString();
        }

        const timeline = Array.isArray(data.timeline)
          ? data.timeline.map((event: any) => {
              let eventDate = event.date;
              if (eventDate && typeof eventDate.toDate === 'function') {
                eventDate = eventDate.toDate().toISOString();
              } else if (eventDate && typeof eventDate === 'object' && eventDate.seconds) {
                eventDate = new Date(eventDate.seconds * 1000).toISOString();
              }
              return { ...event, date: eventDate || new Date().toISOString() };
            })
          : [];

        return {
          ...data,
          id: doc.id,
          createdAt: createdAt || new Date().toISOString(),
          resolvedAt,
          timeline
        };
      }) as any;

      // Browser push notification when an administrator changes a report status
      if (prevReports.length > 0 && typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        snapshot.docChanges().forEach((change) => {
          if (change.type === 'modified') {
            const data = change.doc.data();
            let createdAt = data.createdAt;
            if (createdAt && typeof createdAt.toDate === 'function') {
              createdAt = createdAt.toDate().toISOString();
            } else if (createdAt && typeof createdAt === 'object' && createdAt.seconds) {
              createdAt = new Date(createdAt.seconds * 1000).toISOString();
            }
            const newDoc = { ...data, id: change.doc.id, createdAt: createdAt || new Date().toISOString() } as any;
            const oldDoc = prevReports.find(r => r.id === newDoc.id);
            if (oldDoc && oldDoc.status !== newDoc.status) {
              let statusText = newDoc.status;
              if (newDoc.status === 'Approved') statusText = 'I Aprovuar';
              else if (newDoc.status === 'Resolved') statusText = 'I Zgjidhur';
              else if (newDoc.status === 'Rejected') statusText = 'I Refuzuar';
              else if (newDoc.status === 'Pending Review') statusText = 'Në Shqyrtim';

              new Notification("Përditësim i Statusit të Raportit", {
                body: `Raporti "${newDoc.title}" ka ndryshuar statusin në "${statusText}".`,
                icon: '/favicon.png'
              });
            }
          }
        });
      }

      prevReports = liveReports;
      setReports(liveReports);
      setReportsStatus('ready');

      const useStoreAPI = useStore.getState();
      if (snapshot.docs.length > 0) {
        useStoreAPI.setLastVisibleReport(snapshot.docs[snapshot.docs.length - 1]);
        if (snapshot.docs.length < 100) {
          useStoreAPI.setHasMoreReports(false);
        } else {
          useStoreAPI.setHasMoreReports(true);
        }
      }
    }, (error) => {
      console.error("Gabim me rikthimin e raporteve", error);
      setReports(import.meta.env.DEV ? DEMO_REPORTS : []);
      setReportsStatus('ready');
    });
    };

    // Everyone who may not read the whole collection gets the server's public feed
    // plus their own reports; staff and the monitor keep the live collection.
    const startPublicFeed = (uid: string | null): (() => void) => startPublicReports({
      uid,
      onReports: (items) => setReports(items),
      onCursor: (cursor) => {
        const api = useStore.getState();
        api.setLastVisibleReport(cursor ? { publicFeedCursor: cursor } : null);
        api.setHasMoreReports(Boolean(cursor));
      },
      onReady: () => setReportsStatus('ready'),
      onError: (error) => console.error('Raportimet publike nuk u ngarkuan', error),
    });
    switchReportsSource = async (user) => {
      const run = ++reportsRun;
      stopReports();
      stopReports = () => undefined;
      const full = await canReadAllReports(user);
      if (run !== reportsRun) return;
      stopReports = full ? startFirestoreReports() : startPublicFeed(user?.uid ?? null);
    };

    // Donation Causes Listener.
    //
    // Bounded: an appeal page renders a handful of active causes, so reading the
    // entire historical collection on every visitor's page load buys nothing and
    // costs a read per document per session.
    // Public visitors subscribe ONLY to approved causes (matching firestore.rules);
    // staff accounts subscribe to the full queue inside a role-reactive effect below.
    const qDonations = query(
      collection(db, "donationCauses"),
      where("status", "==", "approved"),
      limit(PUBLIC_LIMITS.donationCauses)
    );
    const unsubscribeDonations = onSnapshot(qDonations, (snapshot) => {
      if (canAccessAdmin(useStore.getState().currentUser)) return;
      if (snapshot.empty) {
        setDonationCauses([]);
        return;
      }
      const liveCauses = snapshot.docs.map(doc => {
        const data = doc.data();
        let createdAt = data.createdAt;
        if (createdAt && typeof createdAt.toDate === 'function') {
          createdAt = createdAt.toDate().toISOString();
        } else if (createdAt && typeof createdAt === 'object' && createdAt.seconds) {
          createdAt = new Date(createdAt.seconds * 1000).toISOString();
        }
        return {
          ...data,
          id: doc.id,
          createdAt: createdAt || new Date().toISOString()
        };
      }).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)) as any;
      setDonationCauses(liveCauses);
    }, (error) => {
      console.error("Gabim me rikthimin e donacioneve", error);
    });

    // Ads Listener.
    //
    // The single most expensive query in the application: every visitor used to
    // read every ad ever created, so the cost grew with the archive rather than
    // with traffic. Bounded to what a page can display.
    const qAds = query(collection(db, "ads"), limit(PUBLIC_LIMITS.ads));
    const unsubscribeAds = onSnapshot(qAds, (snapshot) => {
      const liveAds = snapshot.empty
        ? []
        : snapshot.docs.map(doc => ({
            ...doc.data(),
            id: doc.id
          })) as any;
      setAds(liveAds);
    }, (error) => {
      console.error("Gabim me rikthimin e reklamave", error);
    });

    // Public broadcasts are queried separately from recipient-only messages so
    // Firestore rules can authorize each result set without exposing private notices.
    const qPublicNotifications = query(
      collection(db, 'notifications'),
      where('audience', '==', 'all'),
      // The rules only let a visitor read published broadcasts; the query has to say so, or the
      // whole read is refused for everyone but staff.
      where('state', '==', 'published'),
      limit(25)
    );
    const unsubscribeSettings = onSnapshot(doc(db, 'settings', 'general'), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        const prev = useStore.getState().systemSettings;
        useStore.getState().setSystemSettings({
          ...prev,
          showReels: data.showReels !== false,
          adContactPhone: realContactOrEmpty(data.adContactPhone),
          adContactEmail: realContactOrEmpty(data.adContactEmail),
          adContactCompanyName: data.adContactCompanyName || 'Platforma Qytetare Ad-Tech',
          adSlogan: data.adSlogan || 'Zgjidhni hapësirën e përshtatshme dhe promovoni shërbimet tuaja në platformë.',
          adWhatsApp: realContactOrEmpty(data.adWhatsApp),
          popupEnabled: data.popupEnabled === true,
          popupTitle: typeof data.popupTitle === 'string' ? data.popupTitle : '',
          popupMessage: typeof data.popupMessage === 'string' ? data.popupMessage : '',
          popupSeverity: data.popupSeverity === 'critical' || data.popupSeverity === 'serious' ? data.popupSeverity : 'info',
          directorateName: typeof data.directorateName === 'string' ? data.directorateName : prev.directorateName,
          supportEmail: typeof data.supportEmail === 'string' ? data.supportEmail : prev.supportEmail,
          require2FA: typeof data.require2FA === 'boolean' ? data.require2FA : prev.require2FA,
          logRetentionDays: typeof data.logRetentionDays === 'number' ? data.logRetentionDays : prev.logRetentionDays,
        });
        if (data.donationUrls && typeof data.donationUrls === 'object') {
          useStore.setState({
            donationUrls: {
              charity: typeof data.donationUrls.charity === 'string' ? data.donationUrls.charity : '',
              maintenance: typeof data.donationUrls.maintenance === 'string' ? data.donationUrls.maintenance : '',
            },
          });
        }
      }
    }, (error) => {
      console.error('Cilësimet e përgjithshme nuk u ngarkuan:', error);
    });

    const unsubscribePublicNotifications = onSnapshot(qPublicNotifications, snapshot => {
      publicNotifications = snapshot.docs.map(notificationDoc => {
        const data = notificationDoc.data();
        const createdAt = data.createdAt?.toDate
          ? data.createdAt.toDate().toISOString()
          : typeof data.createdAt === 'string' ? data.createdAt : new Date().toISOString();
        return { ...data, id: notificationDoc.id, createdAt };
      }).filter(notification => isBroadcastLive(notification as { state?: string; expiresAt?: unknown }));
      syncNotifications();
    }, (error) => {
      console.error('Njoftimet publike nuk u ngarkuan:', error);
    });

    /**
     * Users Listener — STAFF ONLY.
     *
     * This used to be `onSnapshot(query(collection(db, "users")))`, which
     * subscribed every anonymous visitor to the entire users collection and
     * downloaded every profile in the country on first paint. At national scale
     * that is the single largest line item in the Firestore bill, and it also
     * leaked emails and phone numbers to the browser before the rules file was
     * tightened. The directory is only ever needed by staff inside the admin
     * panel, so it is loaded on demand there and nowhere else.
     */
    // Polls Listener.
    //
    // Bounded and ordered: the survey page shows current polls, and an
    // unordered read of an ever-growing collection would both cost more each
    // month and return an arbitrary subset once it exceeded the limit.
    const qPolls = query(
      collection(db, "polls"),
      orderBy("createdAt", "desc"),
      limit(PUBLIC_LIMITS.polls)
    );
    const unsubscribePolls = onSnapshot(qPolls, (snapshot) => {
      if (snapshot.empty) {
        setPolls([]);
        return;
      }

      const livePolls = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as any[];
      setPolls(livePolls);
    }, (error) => console.error("Gabim me rikthimin e polls", error));

    // Categories Listener.
    //
    // Near-static and small, but not provably so — a seeding bug once wrote the
    // same category repeatedly, and an unbounded listener turns that into a
    // per-visitor cost. The cap is generous enough to be invisible in normal
    // operation.
    const qCategories = query(collection(db, "categories"), limit(PUBLIC_LIMITS.categories));
    const unsubscribeCategories = onSnapshot(qCategories, (snapshot) => {
      if (!snapshot.empty) {
        const liveCategories = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as any[];
        useStore.setState({ categories: liveCategories });
      }
    }, (error) => console.error("Gabim me rikthimin e categories", error));

    // Re-check SLAs every 5 minutes for signed-in staff only
    const interval = setInterval(() => {
      if (canAccessAdmin(useStore.getState().currentUser)) {
        checkSLAs();
      }
    }, 5 * 60 * 1000);

    return () => {
      clearInterval(interval);
      unsubscribeAuth();
      reportsRun += 1;
      stopReports();
      unsubscribeDonations();
      unsubscribeAds();
      unsubscribeSettings();
      unsubscribePublicNotifications();
      unsubscribePersonalNotifications?.();
      unsubscribeAuditLogs?.();
      stopGuestRetry?.();
      unsubscribePolls();
      unsubscribeCategories();
    };
  }, [initialize, checkSLAs, setCurrentUser, setReports, setReportsStatus, setDonationCauses, setPolls, setAds, setNotifications, setAuditLogs]);

  return (
    <LanguageProvider>
      <GlobalAlert />
      <SeriousAnnouncementPopup />
      <Toaster position="top-right" />
      <BrowserRouter>
        <LanguageUrlSync />
        <AnalyticsTracker enabled={analyticsConsented} />
        <RouteTitle />
        <RuntimeTranslation />
        <ScrollToTop />
        <Suspense fallback={<div role="status" aria-label="Duke u ngarkuar" className="h-screen w-full flex items-center justify-center bg-(--color-page)"><div className="animate-spin rounded-full h-10 w-10 border-2 border-slate-300 border-t-blue-600 dark:border-slate-700 dark:border-t-blue-400"></div></div>}>
              <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/auth/action" element={<AuthActionPage />} />
            <Route path="/reset-password" element={<AuthActionPage />} />
            <Route path="/debati" element={<DebatiShell />} />
            <Route path="/debati/:section" element={<DebatiShell />} />
            <Route path="/forum" element={<DebatiShell />} />
            <Route path="/:lang/login" element={<LangAuthRoute element={<LoginPage />} />} />
            <Route path="/:lang/register" element={<LangAuthRoute element={<RegisterPage />} />} />
            <Route path="/:lang/debati" element={<LangAuthRoute element={<DebatiShell />} />} />
            <Route path="/:lang/debati/:section" element={<LangAuthRoute element={<DebatiShell />} />} />
            <Route path="/:lang/forum" element={<LangAuthRoute element={<DebatiShell />} />} />
            <Route element={<AppLayout />}>
              <Route path="/" element={<Dashboard />} />
              <Route path="/detailed-registry" element={<DetailedRegistryPage />} />
              {/* One page for "Raportet e mia" and the Track ID search; the full history stays at /trackid/detaje. */}
              <Route path="/trackid" element={<ReportsHubPage mode="track" />} />
              <Route path="/trackid/detaje" element={<TrackIdPage />} />
              <Route path="/raportet-e-mia" element={<ReportsHubPage mode="mine" />} />
              <Route path="/lajmero" element={<LajmeroPage />} />
              <Route path="/moderimi-im" element={<MyModerationPage />} />
              <Route path="/verifikimi" element={<VerificationRequestPage />} />
              <Route path="/ndihma" element={<CitizenHelpCenterPage />} />
              <Route path="/regjistri" element={<DetailedRegistryPage />} />
              <Route path="/registry" element={<DetailedRegistryPage />} />
              <Route path="/raporto" element={<ReportIssue />} />
              <Route path="/harta" element={<MapPage />} />
              <Route path="/statistikat" element={<StatisticsPage />} />
              <Route path="/transparenca" element={<TransparencyPage />} />
              <Route path="/shendetesia" element={<HealthRegistryPage />} />
              <Route path="/semundjet" element={<HealthRegistryPage />} />
              <Route path="/sondazhet" element={<PollsPage />} />
              <Route path="/sondazhe" element={<PollsPage />} />
              <Route path="/komunat" element={<KomunatPage />} />
              <Route path="/sherbimet" element={<SherbimetPage />} />
              <Route path="/Idea" element={<IdeaPage />} />
              <Route path="/idea" element={<IdeaPage />} />
              <Route path="/projektet" element={<ProjektetPage />} />
              <Route path="/lajme" element={<LajmePage />} />
              <Route path="/lajmet" element={<LajmePage />} />
              <Route path="/kontakt" element={<KontaktPage />} />
              <Route path="/kontakte" element={<KontaktPage />} />
              <Route path="/kontakt-numrat" element={<ContactNumbersPage />} />
              <Route path="/rreth-projektit" element={<RrethProjektitPage />} />
              <Route path="/rreth-nesh" element={<RrethProjektitPage />} />
              <Route path="/kushtet-e-perdorimit" element={<TermsOfServicePage />} />
              <Route path="/terms" element={<TermsOfServicePage />} />
              <Route path="/privatesia" element={<PrivacyPolicyPage />} />
              <Route path="/politika-e-priveritetit" element={<PrivacyPolicyPage />} />
              <Route path="/politika-e-cookies" element={<PrivacyPolicyPage />} />
              <Route path="/donacion" element={<DonationsPage />} />
              <Route path="/partneret" element={<PartnersPage />} />
              <Route path="/zeri-qytetar" element={<ZeriQytetarPage />} />
              <Route path="/pulsi" element={<CivicPulsePage />} />
              <Route path="/profili" element={<ProfilePage />} />
              <Route path="/kosova" element={<KosovaHubPage />} />
              <Route path="/kosova/:section" element={<KosovaSectionPage />} />
              <Route path="/kosova/:section/:id" element={<HeritageEntryPage />} />
              <Route path="/historia-e-uck" element={<UckArchivePage />} />
              <Route path="/historia-e-uck/:section" element={<UckArchivePage />} />
              <Route path="/historia-e-uck/:section/:id" element={<HeritageEntryPage />} />
            </Route>
            {}
            {/*
              Language-prefixed mirrors of every public route.

              /en/sherbimet and /de/sherbimet render the same components as the
              unprefixed Albanian paths, because the language lives in the URL
              prefix and the provider reads it from there. Declaring them under
              a :lang parameter keeps the route table in one place; the parameter
              is validated by LanguageUrlSync, and an unknown prefix falls through
              to the catch-all rather than rendering a half-translated page.
            */}
            <Route path="/:lang" element={<LangScope />}>
              <Route index element={<Dashboard />} />
              <Route path="detailed-registry" element={<DetailedRegistryPage />} />
              <Route path="trackid" element={<ReportsHubPage mode="track" />} />
              <Route path="trackid/detaje" element={<TrackIdPage />} />
              <Route path="raportet-e-mia" element={<ReportsHubPage mode="mine" />} />
              <Route path="lajmero" element={<LajmeroPage />} />
              <Route path="moderimi-im" element={<MyModerationPage />} />
              <Route path="verifikimi" element={<VerificationRequestPage />} />
              <Route path="ndihma" element={<CitizenHelpCenterPage />} />
              <Route path="regjistri" element={<DetailedRegistryPage />} />
              <Route path="registry" element={<DetailedRegistryPage />} />
              <Route path="raporto" element={<ReportIssue />} />
              <Route path="harta" element={<MapPage />} />
              <Route path="statistikat" element={<StatisticsPage />} />
              <Route path="transparenca" element={<TransparencyPage />} />
              <Route path="shendetesia" element={<HealthRegistryPage />} />
              <Route path="semundjet" element={<HealthRegistryPage />} />
              <Route path="sondazhet" element={<PollsPage />} />
              <Route path="komunat" element={<KomunatPage />} />
              <Route path="sherbimet" element={<SherbimetPage />} />
              <Route path="Idea" element={<IdeaPage />} />
              <Route path="idea" element={<IdeaPage />} />
              <Route path="projektet" element={<ProjektetPage />} />
              <Route path="lajme" element={<LajmePage />} />
              <Route path="kontakt" element={<KontaktPage />} />
              <Route path="kontakt-numrat" element={<ContactNumbersPage />} />
              <Route path="rreth-projektit" element={<RrethProjektitPage />} />
              <Route path="kushtet-e-perdorimit" element={<TermsOfServicePage />} />
              <Route path="privatesia" element={<PrivacyPolicyPage />} />
              <Route path="donacion" element={<DonationsPage />} />
              <Route path="partneret" element={<PartnersPage />} />
              <Route path="zeri-qytetar" element={<ZeriQytetarPage />} />
              <Route path="pulsi" element={<CivicPulsePage />} />
              <Route path="kosova" element={<KosovaHubPage />} />
              <Route path="kosova/:section" element={<KosovaSectionPage />} />
              <Route path="kosova/:section/:id" element={<HeritageEntryPage />} />
              <Route path="historia-e-uck" element={<UckArchivePage />} />
              <Route path="historia-e-uck/:section" element={<UckArchivePage />} />
              <Route path="historia-e-uck/:section/:id" element={<HeritageEntryPage />} />
              {/* The same aliases the unprefixed table accepts, so a shared /en/terms link resolves. */}
              <Route path="terms" element={<TermsOfServicePage />} />
              <Route path="politika-e-priveritetit" element={<PrivacyPolicyPage />} />
              <Route path="politika-e-cookies" element={<PrivacyPolicyPage />} />
              <Route path="sondazhe" element={<PollsPage />} />
              <Route path="lajmet" element={<LajmePage />} />
              <Route path="kontakte" element={<KontaktPage />} />
              <Route path="rreth-nesh" element={<RrethProjektitPage />} />
              <Route path="/share-target" element={<ShareTargetPage />} />
            <Route path="*" element={<NotFoundPage />} />
            </Route>
            <Route path="/komuna-panel" element={<Navigate to="/komuna" replace />} />
            <Route path="/komuna" element={<MunicipalityPanelPage />} />
            <Route path="/debatwp" element={<DebateAdminPage />} />
            <Route path="/debatiwp" element={<DebateAdminPage />} />
            <Route path="/agent" element={<AdminPanel variant="agent" />} />
            <Route path="/monitorim" element={<MonitoringPage />} />
            <Route path="/menagjer" element={<AdminPanel variant="manager" />} />
            <Route path="/moderim" element={<ModerationCenterPage />} />
            <Route path="/admin" element={<AdminPanel />} />
            <Route path="/approvals" element={<AdminPanel />} />
            {/*
              Catch-all. Without it any stale or mistyped link rendered a blank
              pane below the sidebar, which is the most common support ticket a
              platform with printed and shared links will generate.
            */}
            <Route path="/share-target" element={<ShareTargetPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
            </Suspense>
          <Suspense fallback={null}>
            <FloatingSupportBot />
            <ZeriSpotlight />
          </Suspense>
        </BrowserRouter>
        <CookieConsentBanner />
        <DialogHost />
    </LanguageProvider>
  );
}
