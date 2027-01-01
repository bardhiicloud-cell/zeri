import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { signOut } from 'firebase/auth';
import {
  ArrowLeft,
  Bell,
  Bookmark,
  Calendar,
  Clapperboard,
  Compass,
  FileCheck2,
  Film,
  FolderTree,
  Globe,
  Home,
  LogOut,
  Megaphone,
  Menu,
  MessageCircle,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Scale,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { auth } from '../../lib/firebase';
import { useStore } from '../../lib/store';
import { useLanguage } from '../../lib/LanguageContext';
import { useThemePreference } from '../../lib/themePreference';
import { BrandMark } from '../../components/BrandLogo';
import { ForumStories } from '../../components/forum/ForumStories';
import {
  DEFAULT_CLIENT_FLAGS,
  fetchActiveDebatiAds,
  fetchDebatiBootstrap,
  fetchDebatiGroups,
  fetchDebatiPeople,
  projectStoreUserToDebatiIdentity,
  setFollowUser,
  trackDebatiAdEvent,
  updateDebatiSocialProfile,
  type DebatiBootstrap,
  type DebatiCampaign,
  type DebatiFeatureFlags,
  type DebatiGroup,
  type DebatiPerson,
} from '../../lib/debati/debatiClient';
import { setDmPrivacy, type DmPrivacy } from '../../lib/directMessagesApi';
import { DebatiAvatar, DebatiVerifiedTick, SponsoredTag } from './DebatiBadge';
import { DebatiFeedAndStories } from './DebatiFeedAndStories';

// Phase P6: Code-split secondary Debati modules to keep LCP/INP fast and initial bundle lean
const DebatiAdminCenter = lazy(() => import('./DebatiAdminCenter').then((m) => ({ default: m.DebatiAdminCenter })));
const DebatiCivicAndEventsModule = lazy(() => import('./DebatiCivicAndEventsModule').then((m) => ({ default: m.DebatiCivicAndEventsModule })));
const DebatiExploreAdsProfileModule = lazy(() => import('./DebatiExploreAdsProfileModule').then((m) => ({ default: m.DebatiExploreAdsProfileModule })));
const DebatiGroupsModule = lazy(() => import('./DebatiGroupsModule').then((m) => ({ default: m.DebatiGroupsModule })));
const DebatiLegalAndCopyrightModule = lazy(() => import('./DebatiLegalAndCopyrightModule').then((m) => ({ default: m.DebatiLegalAndCopyrightModule })));
const DebatiMessagingModule = lazy(() => import('./DebatiMessagingModule').then((m) => ({ default: m.DebatiMessagingModule })));
const DebatiReelsModule = lazy(() => import('./DebatiReelsModule').then((m) => ({ default: m.DebatiReelsModule })));
const DebatiSettingsModule = lazy(() => import('./DebatiSettingsModule').then((m) => ({ default: m.DebatiSettingsModule })));

type SectionId =
  | 'home'
  | 'explore'
  | 'stories'
  | 'reels'
  | 'groups'
  | 'debates'
  | 'events'
  | 'messages'
  | 'notifications'
  | 'saved'
  | 'ads'
  | 'profile'
  | 'settings'
  | 'politikat'
  | 'admin';

const VALID_SECTIONS: ReadonlySet<string> = new Set([
  'home',
  'explore',
  'stories',
  'reels',
  'groups',
  'debates',
  'events',
  'messages',
  'notifications',
  'saved',
  'ads',
  'profile',
  'settings',
  'politikat',
  'admin',
]);

export default function DebatiShell() {
  const navigate = useNavigate();
  const { section: routeSection } = useParams<{ section?: string }>();
  const currentUser = useStore((s) => s.currentUser);
  const logout = useStore((s) => s.logout);
  const notifications = useStore((s) => s.notifications);
  const { language, setLanguage } = useLanguage();

  // Stories live at the top of Ballina (Home), never as a separate sidebar category.
  const activeSection: SectionId =
    routeSection === 'stories'
      ? 'home'
      : routeSection && VALID_SECTIONS.has(routeSection)
        ? (routeSection as SectionId)
        : 'home';

  const [collapsed, setCollapsed] = useState(false);
  const [accountDrawerOpen, setAccountDrawerOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const { isDark: darkMode, toggleTheme } = useThemePreference();
  const [bootstrapRaw, setBootstrap] = useState<DebatiBootstrap>({
    flags: DEFAULT_CLIENT_FLAGS,
    authenticated: false,
    identity: null,
    adminRole: null,
    permissions: [],
    bookmarks: [],
    joinedGroupIds: [],
  });

  // Synchronous 0ms unified Zëri identity projection — a logged-in Zëri user is NEVER
  // shown "Kyçu" or locked out of Mesazhet / Grupet while /bootstrap loads or on local dev.
  const bootstrap = useMemo<DebatiBootstrap>(() => {
    if (bootstrapRaw.authenticated && bootstrapRaw.identity) return bootstrapRaw;
    const storeIdentity = projectStoreUserToDebatiIdentity(currentUser);
    const fbUser = auth.currentUser && !auth.currentUser.isAnonymous ? auth.currentUser : null;
    const fallbackIdentity =
      storeIdentity ??
      (fbUser
        ? {
            uid: fbUser.uid,
            name: fbUser.displayName || fbUser.email?.split('@')[0] || 'Qytetar',
            username: (fbUser.displayName || fbUser.email?.split('@')[0] || 'qytetar')
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '')
              .slice(0, 18),
            avatar: fbUser.photoURL || '',
            bio: '',
            municipality: 'Kosovë',
            isVerified: Boolean(fbUser.emailVerified),
            zeriRole: 'citizen',
            points: 0,
            badges: [],
          }
        : null);
    if (!fallbackIdentity) return bootstrapRaw;
    const inferredAdminRole =
      bootstrapRaw.adminRole ??
      (currentUser?.role === 'superadmin'
        ? 'super_admin'
        : currentUser?.role === 'admin' || (currentUser?.role as string) === 'debatwp'
          ? 'admin'
          : null);
    return {
      ...bootstrapRaw,
      authenticated: true,
      identity: fallbackIdentity,
      adminRole: inferredAdminRole,
      permissions:
        bootstrapRaw.permissions.length > 0
          ? bootstrapRaw.permissions
          : inferredAdminRole
            ? ['overview', 'users', 'moderation', 'groups', 'ads', 'media', 'notifications', 'analytics', 'audit', 'settings', 'roles']
            : [],
    };
  }, [bootstrapRaw, currentUser]);

  const [people, setPeople] = useState<DebatiPerson[]>([]);
  const [followedIds, setFollowedIds] = useState<string[]>([]);
  const [groups, setGroups] = useState<DebatiGroup[]>([]);
  const [activeAds, setActiveAds] = useState<DebatiCampaign[]>([]);
  const [globalSearch, setGlobalSearch] = useState('');
  const searchInputRef = React.useRef<HTMLInputElement | null>(null);
  const [focusedGroupId, setFocusedGroupId] = useState<string | null>(null);

  // Keyboard shortcut: "/" focuses Debati global search like X / Linear
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (document.activeElement as HTMLElement)?.isContentEditable) return;
      e.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const [focusedProfileUid, setFocusedProfileUid] = useState<string | null>(null);
  const [createSheetOpen, setCreateSheetOpen] = useState(false);
  const [privacySetupOpen, setPrivacySetupOpen] = useState(false);
  const [setupDmPrivacy, setSetupDmPrivacy] = useState<DmPrivacy>('everyone');
  const [setupProfilePrivate, setSetupProfilePrivate] = useState(false);
  const [setupStoryVis, setSetupStoryVis] = useState<'public' | 'followers'>('public');
  const [guestNudgeDismissed, setGuestNudgeDismissed] = useState(() => {
    try {
      const today = new Date().toISOString().slice(0, 10);
      return localStorage.getItem('zeri_debati_guest_nudge_day') === today;
    } catch {
      return false;
    }
  });
  const isGuestViewer = !bootstrap.authenticated || !currentUser || currentUser.role === 'guest';
  const dismissGuestNudgeToday = () => {
    setGuestNudgeDismissed(true);
    try {
      localStorage.setItem('zeri_debati_guest_nudge_day', new Date().toISOString().slice(0, 10));
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    const uid = bootstrap.identity?.uid;
    if (!uid || !bootstrap.authenticated) return;
    try {
      const doneKey = `zeri_debati_privacy_setup_${uid}`;
      if (!localStorage.getItem(doneKey)) {
        setPrivacySetupOpen(true);
      }
    } catch {
      // ignore storage unavailable
    }
  }, [bootstrap.authenticated, bootstrap.identity?.uid]);

  const handleSavePrivacySetup = async () => {
    const uid = bootstrap.identity?.uid;
    try {
      await Promise.all([
        setDmPrivacy(setupDmPrivacy).catch(() => {}),
        updateDebatiSocialProfile({
          isPrivate: setupProfilePrivate,
          allowMentions: true,
          storyVisibility: setupStoryVis,
        }).catch(() => {}),
      ]);
      if (uid) {
        try { localStorage.setItem(`zeri_debati_privacy_setup_${uid}`, '1'); } catch { /* ignore */ }
      }
      setPrivacySetupOpen(false);
      toast.success('Privatësia dhe cilësimet e mesazheve u ruajtën!');
    } catch {
      setPrivacySetupOpen(false);
    }
  };

  const goSection = useCallback(
    (next: SectionId) => {
      if (next === 'home') navigate('/debati');
      else navigate(`/debati/${next}`);
    },
    [navigate],
  );

  const requireAuth = useCallback(() => {
    toast('Kyçuni me llogarinë tuaj Zëri i Qytetarëve për të ndërvepruar.');
    navigate('/login?redirect=/debati');
  }, [navigate]);

  // Bootstrap unified identity, flags, social graph, groups, and native ads
  useEffect(() => {
    let cancelled = false;
    async function init() {
      const boot = await fetchDebatiBootstrap(currentUser);
      if (cancelled) return;
      setBootstrap(boot);

      const [ppl, grp, ads] = await Promise.all([
        fetchDebatiPeople(),
        fetchDebatiGroups(),
        fetchActiveDebatiAds(boot.identity?.municipality),
      ]);
      if (cancelled) return;
      setPeople(ppl.people);
      setGroups(grp.groups);
      setActiveAds(ads);

      const userFollowing = Array.isArray((currentUser as unknown as { followingIds?: string[] } | null)?.followingIds)
        ? ((currentUser as unknown as { followingIds: string[] }).followingIds)
        : [];
      setFollowedIds(userFollowing);
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, [currentUser]);

  const unreadNotifications = useMemo(
    () =>
      notifications.filter(
        (n) =>
          !n.isRead &&
          ((n as unknown as { channel?: string }).channel === 'forum' ||
            String(n.link ?? '').startsWith('/debati') ||
            String(n.link ?? '').startsWith('/forum')),
      ).length,
    [notifications],
  );

  const sidebarAds = useMemo(
    () => activeAds.filter((a) => ['sponsored_recommendation', 'banner', 'sponsored_group'].includes(a.format)),
    [activeAds],
  );

  const primaryNav: Array<{ id: SectionId; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }> = [
    { id: 'home', label: 'Ballina', icon: Home },
    { id: 'explore', label: 'Eksploro', icon: Compass },
    ...(bootstrap.flags.videoUploads ? [{ id: 'reels' as const, label: 'Reels', icon: Clapperboard }] : []),
    // Stories live at the top of Ballina (Home), matching modern social UX.
    { id: 'groups', label: 'Grupet', icon: FolderTree },
    { id: 'debates', label: 'Debatet', icon: Scale },
    ...(bootstrap.flags.privateMessaging ? [{ id: 'messages' as const, label: 'Mesazhet', icon: MessageCircle }] : []),
    { id: 'notifications', label: 'Njoftimet', icon: Bell, badge: unreadNotifications },
    { id: 'profile', label: 'Profili', icon: UserIcon },
  ];

  const secondaryNav: Array<{ id: SectionId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    ...(bootstrap.flags.events ? [{ id: 'events' as const, label: 'Ngjarjet', icon: Calendar }] : []),
    { id: 'saved', label: 'Të Ruajtura', icon: Bookmark },
    ...(bootstrap.flags.advertising ? [{ id: 'ads' as const, label: 'Debati Ads', icon: Megaphone }] : []),
    { id: 'settings', label: 'Cilësimet', icon: Settings },
    { id: 'politikat', label: 'Politikat & Copyright', icon: FileCheck2 },
  ];

  const handleLogout = useCallback(async () => {
    try {
      await signOut(auth);
    } catch {
      // Proceed with local store logout even if offline
    }
    logout();
    setAccountDrawerOpen(false);
    setBootstrap((prev) => ({
      ...prev,
      authenticated: false,
      identity: null,
      adminRole: null,
      permissions: [],
    }));
    toast.success('U çkyçët me sukses nga llogaria.');
    navigate('/debati');
  }, [logout, navigate]);

  const handleToggleFollow = (uid: string, next: boolean) => {
    setFollowedIds((prev) => (next ? Array.from(new Set([...prev, uid])) : prev.filter((id) => id !== uid)));
  };

  return (
    <div className="min-h-screen bg-slate-50/90 pb-20 text-slate-900 md:pb-8 dark:bg-slate-950 dark:text-slate-100">
      {/* WCAG 2.2 AA: Skip to main content link + polite live announcer */}
      <a
        href="#debati-main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-blue-600 focus:px-4 focus:py-2 focus:text-xs focus:font-bold focus:text-white focus:shadow-lg"
      >
        Kalo te përmbajtja kryesore
      </a>
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {`Seksioni aktiv: ${activeSection}`}
      </div>
      {/* TOP BAR — Clean Apple / X / Linear Glass Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/85 backdrop-blur-xl dark:border-slate-800/80 dark:bg-slate-950/85">
        <div className="mx-auto flex h-15 max-w-[1440px] items-center justify-between gap-3 px-3 sm:px-5 lg:px-6">
          {/* Left: Collapse + Brand + Subtle Back */}
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              title={collapsed ? 'Zgjero menynë' : 'Mblidh menynë'}
              aria-label={collapsed ? 'Zgjero menynë' : 'Mblidh menynë'}
              className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 md:inline-flex dark:text-slate-400 dark:hover:bg-slate-800/80 dark:hover:text-white"
            >
              {collapsed ? <PanelLeftOpen className="h-[18px] w-[18px]" strokeWidth={1.85} /> : <PanelLeftClose className="h-[18px] w-[18px]" strokeWidth={1.85} />}
            </button>

            <button
              type="button"
              onClick={() => goSection('home')}
              className="flex min-w-0 items-center gap-2.5 text-left"
            >
              <BrandMark className="h-8 w-8 shrink-0" />
              <div className="leading-none">
                <div className="text-[15px] font-black tracking-tight text-slate-950 dark:text-white">
                  Debati <span className="text-blue-600 dark:text-sky-400">Qytetar</span>
                </div>
                <div className="mt-0.5 hidden text-[10.5px] font-medium text-slate-500 sm:block dark:text-slate-400">
                  Zëri i Qytetarëve
                </div>
              </div>
            </button>

            <span className="hidden h-5 w-px bg-slate-200 lg:block dark:bg-slate-800" aria-hidden="true" />

            <Link
              to="/"
              title="Kthehu në Zëri i Qytetarëve"
              className="hidden items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-950 sm:inline-flex dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2} />
              <span>Zëri</span>
            </Link>
          </div>

          {/* Center: Elevated Command Search Bar with "/" Shortcut & Clear Button */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              goSection('explore');
            }}
            className="hidden max-w-lg flex-1 md:block"
          >
            <div className="group relative flex items-center">
              <Search
                className="pointer-events-none absolute left-3.5 h-4 w-4 text-slate-400 transition group-focus-within:text-blue-600 dark:group-focus-within:text-sky-400"
                strokeWidth={2}
              />
              <input
                ref={searchInputRef}
                type="search"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                onFocus={() => {
                  if (globalSearch.trim().length >= 2) goSection('explore');
                }}
                placeholder="Kërko njerëz, postime, grupe, debate, #etiketa..."
                className="h-10 w-full rounded-full border border-slate-200/80 bg-slate-100/80 pl-10 pr-16 text-[13px] text-slate-900 placeholder:text-slate-400 transition focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-500/10 focus:outline-none dark:border-slate-800 dark:bg-slate-900/80 dark:text-white dark:focus:border-sky-500 dark:focus:bg-slate-900"
              />
              {globalSearch ? (
                <button
                  type="button"
                  onClick={() => {
                    setGlobalSearch('');
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Pastro kërkimin"
                  className="absolute right-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-slate-200/80 text-slate-600 hover:bg-slate-300 dark:bg-slate-800 dark:text-slate-300"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : (
                <kbd className="pointer-events-none absolute right-3 hidden rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-400 lg:inline-block dark:border-slate-700 dark:bg-slate-800">
                  /
                </kbd>
              )}
            </div>
          </form>

          {/* Right: Consistent Icon Controls + Unified Profile Pill */}
          <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              onClick={() => setMobileSearchOpen(true)}
              aria-label="Kërko"
              className="flex h-9 w-9 items-center justify-center rounded-full text-slate-600 transition hover:bg-slate-100 md:hidden dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Search className="h-[18px] w-[18px]" strokeWidth={2} />
            </button>

            <div className="relative hidden items-center sm:inline-flex">
              <Globe className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" strokeWidth={2} />
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as Parameters<typeof setLanguage>[0])}
                aria-label="Zgjidh gjuhën"
                className="h-9 cursor-pointer appearance-none rounded-full border border-slate-200/80 bg-white pl-7 pr-3 text-[11px] font-bold uppercase text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
              >
                <option value="sq">SQ</option>
                <option value="en">EN</option>
                <option value="de">DE</option>
                <option value="sr">SR</option>
                <option value="bs">BS</option>
                <option value="tr">TR</option>
              </select>
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              title={darkMode ? 'Modaliteti Ditë' : 'Modaliteti Natë'}
              aria-label={darkMode ? 'Modaliteti Ditë' : 'Modaliteti Natë'}
              className="hidden h-9 w-9 items-center justify-center rounded-full text-slate-600 transition hover:bg-slate-100 hover:text-slate-950 sm:inline-flex dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              {darkMode ? <Sun className="h-[18px] w-[18px]" strokeWidth={1.85} /> : <Moon className="h-[18px] w-[18px]" strokeWidth={1.85} />}
            </button>

            <button
              type="button"
              onClick={() => goSection('notifications')}
              title="Njoftimet"
              aria-label="Njoftimet"
              className="relative flex h-9 w-9 items-center justify-center rounded-full text-slate-600 transition hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <Bell className="h-[18px] w-[18px]" strokeWidth={1.85} />
              {unreadNotifications > 0 && (
                <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white ring-2 ring-white dark:ring-slate-950">
                  {unreadNotifications > 9 ? '9+' : unreadNotifications}
                </span>
              )}
            </button>

            {bootstrap.flags.privateMessaging && (
              <button
                type="button"
                onClick={() => goSection('messages')}
                title="Mesazhet"
                aria-label="Mesazhet"
                className="hidden h-9 w-9 items-center justify-center rounded-full text-slate-600 transition hover:bg-slate-100 hover:text-slate-950 md:inline-flex dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <MessageCircle className="h-[18px] w-[18px]" strokeWidth={1.85} />
              </button>
            )}

            {bootstrap.identity ? (
              <button
                type="button"
                onClick={() => setAccountDrawerOpen(true)}
                aria-label="Menyja e llogarisë dhe cilësimet"
                className="ml-0.5 flex h-9 items-center gap-2 rounded-full border border-slate-200/80 bg-white pl-1 pr-2.5 text-xs font-semibold text-slate-800 transition hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <DebatiAvatar name={bootstrap.identity.name} src={bootstrap.identity.avatar} size="sm" />
                <span className="hidden max-w-28 truncate sm:inline">{bootstrap.identity.name}</span>
                {bootstrap.identity.isVerified && <DebatiVerifiedTick size={14} />}
                <Menu className="h-3.5 w-3.5 text-slate-400" strokeWidth={2} />
              </button>
            ) : (
              <div className="flex items-center gap-1.5">
                <Link
                  to="/login?redirect=/debati"
                  className="inline-flex h-9 items-center rounded-full bg-blue-600 px-4 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700"
                >
                  Kyçu
                </Link>
                <button
                  type="button"
                  onClick={() => setAccountDrawerOpen(true)}
                  aria-label="Menyja e Debatit"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 text-slate-600 hover:bg-slate-100 md:hidden dark:border-slate-800 dark:text-slate-300"
                >
                  <Menu className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* MAIN 3-COLUMN DESKTOP GRID */}
      <div className="mx-auto grid max-w-[1440px] grid-cols-1 gap-5 px-3 pt-4 sm:px-6 md:grid-cols-12">
        {/* LEFT COLLAPSIBLE SIDEBAR */}
        <aside
          className={`hidden md:block ${
            collapsed ? 'md:col-span-1' : 'md:col-span-3 lg:col-span-2'
          }`}
        >
          <div className="sticky top-20 space-y-3">
            <nav aria-label="Navigimi kryesor i Debatit" className="space-y-1">
              {primaryNav.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.id === 'profile') setFocusedProfileUid(bootstrap.identity?.uid ?? null);
                      goSection(item.id);
                    }}
                    title={collapsed ? item.label : undefined}
                    className={`group flex w-full items-center justify-between rounded-2xl px-3.5 py-2.5 text-[14px] transition ${
                      active
                        ? 'bg-blue-50 font-bold text-blue-700 dark:bg-blue-500/15 dark:text-sky-300'
                        : 'font-medium text-slate-700 hover:bg-white hover:text-slate-950 hover:shadow-2xs dark:text-slate-300 dark:hover:bg-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-3 truncate">
                      <Icon className={`h-5 w-5 shrink-0 transition ${active ? 'text-blue-600 dark:text-sky-400' : 'text-slate-500 group-hover:text-slate-900 dark:text-slate-400 dark:group-hover:text-white'}`} />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </span>
                    {!collapsed && item.badge ? (
                      <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {item.badge > 9 ? '9+' : item.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}

              <div className="my-2.5 border-t border-slate-200/70 dark:border-slate-800/80" />

              {secondaryNav.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => goSection(item.id)}
                    title={collapsed ? item.label : undefined}
                    className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-2 text-[13px] transition ${
                      active
                        ? 'bg-blue-50 font-bold text-blue-700 dark:bg-blue-500/15 dark:text-sky-300'
                        : 'font-medium text-slate-500 hover:bg-white hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Icon className={`h-[18px] w-[18px] shrink-0 ${active ? 'text-blue-600 dark:text-sky-400' : 'text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200'}`} />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </button>
                );
              })}
            </nav>

            {/* Primary Flagship Create CTA */}
            <button
              type="button"
              onClick={() => setCreateSheetOpen(true)}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-blue-600 px-4 py-3 text-sm font-bold text-white shadow-sm shadow-blue-600/25 transition hover:bg-blue-700 active:scale-[0.98]"
            >
              <Plus className="h-5 w-5" strokeWidth={2.4} />
              {!collapsed && <span>Krijo</span>}
            </button>

            {/* STRICTLY AUTHORIZED ENTRY POINT: ADMIN DEBATI (Hidden for normal users, enforced on backend) */}
            {bootstrap.adminRole && (
              <div className="rounded-2xl border border-slate-800 bg-[#0b1f3a] p-3.5 text-white shadow-xs">
                {!collapsed && (
                  <div className="mb-2 flex items-center justify-between text-[11px] font-bold tracking-wider text-sky-300">
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck className="h-4 w-4" /> ADMIN DEBATI
                    </span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => goSection('admin')}
                  className="w-full rounded-xl bg-white px-3 py-2 text-center text-xs font-bold text-[#0b1f3a] transition hover:bg-sky-50"
                >
                  {collapsed ? 'AD' : 'Hap Panelin Admin'}
                </button>
              </div>
            )}

            {/* Authorized Native Sidebar Ad */}
            {!collapsed && bootstrap.flags.advertising && sidebarAds[0] && (
              <div
                onMouseEnter={() => void trackDebatiAdEvent(sidebarAds[0].id, 'impression')}
                className="rounded-2xl border border-slate-200/80 bg-white p-3.5 text-xs shadow-2xs dark:border-slate-800 dark:bg-slate-900"
              >
                <SponsoredTag />
                <div className="mt-2 font-bold text-slate-900 dark:text-white">{sidebarAds[0].headline}</div>
                <p className="mt-1 line-clamp-2 text-[11px] text-slate-500">{sidebarAds[0].description}</p>
                <a
                  href={sidebarAds[0].destinationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => void trackDebatiAdEvent(sidebarAds[0].id, 'click')}
                  className="mt-2 inline-block font-semibold text-blue-600 hover:underline"
                >
                  Shiko më shumë →
                </a>
              </div>
            )}
          </div>
        </aside>

        {/* CENTER WORKSPACE */}
        <main
          className={
            activeSection === 'admin'
              ? collapsed
                ? 'md:col-span-11'
                : 'md:col-span-9 lg:col-span-10'
              : collapsed
                ? 'md:col-span-8 lg:col-span-8'
                : 'md:col-span-9 lg:col-span-7'
          }
        >
          {isGuestViewer && !guestNudgeDismissed && (
            <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-blue-200 bg-gradient-to-r from-blue-50 via-white to-indigo-50 p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between dark:border-blue-500/30 dark:from-blue-950/40 dark:via-slate-900 dark:to-indigo-950/40">
              <div className="min-w-0">
                <p className="text-xs font-black uppercase tracking-wider text-blue-700 dark:text-cyan-300">
                  Modaliteti Mysafir (Vetëm Lexim)
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  Si mysafir mund t&apos;i shfletoni diskutimet. Regjistrohuni falas me llogari Zëri për të pëlqyer, komentuar, ndjekur dhe publikuar në Debati Qytetar.
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Link
                  to="/register"
                  className="inline-flex min-h-9 items-center rounded-xl bg-blue-600 px-3.5 text-xs font-black text-white transition hover:bg-blue-700"
                >
                  Regjistrohu Falas
                </Link>
                <button
                  type="button"
                  onClick={dismissGuestNudgeToday}
                  aria-label="Mbyll njoftimin për sot"
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-100 dark:border-white/10 dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          <div id="debati-main-content" tabIndex={-1} className="outline-none">
          <Suspense
            fallback={
              <div
                aria-busy="true"
                aria-label="Duke ngarkuar modulin..."
                className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="h-5 w-1/3 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
                <div className="h-24 w-full animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/70" />
                <div className="h-24 w-full animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/70" />
              </div>
            }
          >
          {activeSection === 'admin' ? (
            <DebatiAdminCenter
              adminRole={bootstrap.adminRole}
              permissions={bootstrap.permissions}
              onFlagsUpdated={(flags: DebatiFeatureFlags) => setBootstrap((prev) => ({ ...prev, flags }))}
              onExitAdmin={() => goSection('home')}
            />
          ) : activeSection === 'stories' ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">Stories Qytetare (24 Orë)</h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Momente vizuale nga komuna juaj, reagime të drejtpërdrejta dhe kontroll i privatësisë.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => goSection('settings')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Settings className="h-3.5 w-3.5" /> Privatësia e Stories
                  </button>
                </div>
                <div className="mt-4">
                  <ForumStories
                    currentUser={currentUser}
                    followedUserIds={followedIds}
                    onRequireAuth={requireAuth}
                    isActive={true}
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-white p-4 text-xs shadow-2xs dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900 dark:text-white">Arkivi & Përmbledhjet (Highlights)</span>
                  <span className="text-[11px] text-slate-400">Ruhen automatikisht pas 24 orësh</span>
                </div>
                <p className="mt-1 text-slate-500">
                  Stories tuaja skadojnë nga rrjedha publike pas 24 orësh, ndërsa mund të konfiguroni dukshmërinë (Publike ose Vetëm Ndjekësit) te Qendra e Cilësimeve.
                </p>
              </div>
            </div>
          ) : activeSection === 'reels' ? (
            <DebatiReelsModule
              identity={bootstrap.identity}
              videosEnabled={bootstrap.flags.videoUploads}
              onOpenProfile={(uid) => {
                setFocusedProfileUid(uid);
                goSection('profile');
              }}
              onRequireAuth={requireAuth}
            />
          ) : activeSection === 'settings' ? (
            <DebatiSettingsModule
              identity={bootstrap.identity}
              adminRole={bootstrap.adminRole}
              people={people}
              onOpenAdmin={() => goSection('admin')}
              onOpenPolicies={() => goSection('politikat')}
              onLogout={handleLogout}
              onRequireAuth={requireAuth}
              onProfileUpdated={(patch) =>
                setBootstrap((prev) =>
                  prev.identity ? { ...prev, identity: { ...prev.identity, ...patch } } : prev,
                )
              }
            />
          ) : activeSection === 'politikat' ? (
            <DebatiLegalAndCopyrightModule
              identity={bootstrap.identity}
              onRequireAuth={requireAuth}
            />
          ) : activeSection === 'groups' ? (
            <DebatiGroupsModule
              identity={bootstrap.identity}
              groupCreationEnabled={bootstrap.flags.groupCreation}
              initialGroupId={focusedGroupId}
              onGroupsUpdated={setGroups}
              onRequireAuth={requireAuth}
            />
          ) : activeSection === 'messages' ? (
            <DebatiMessagingModule
              identity={bootstrap.identity}
              people={people}
              groups={groups}
              messagingEnabled={bootstrap.flags.privateMessaging}
              onGroupsUpdated={setGroups}
              onRequireAuth={requireAuth}
            />
          ) : activeSection === 'debates' || activeSection === 'events' ? (
            <DebatiCivicAndEventsModule
              mode={activeSection}
              identity={bootstrap.identity}
              eventsEnabled={bootstrap.flags.events}
              onRequireAuth={requireAuth}
            />
          ) : activeSection === 'explore' ||
            activeSection === 'notifications' ||
            activeSection === 'ads' ||
            activeSection === 'profile' ? (
            <DebatiExploreAdsProfileModule
              view={activeSection}
              identity={bootstrap.identity}
              targetProfileUid={focusedProfileUid}
              people={people}
              followedIds={followedIds}
              groups={groups}
              globalQuery={globalSearch}
              adsEnabled={bootstrap.flags.advertising}
              onToggleFollow={handleToggleFollow}
              onOpenGroup={(gid) => {
                setFocusedGroupId(gid);
                goSection('groups');
              }}
              onOpenSettings={() => goSection('settings')}
              onLogout={handleLogout}
              onRequireAuth={requireAuth}
            />
          ) : (
            <DebatiFeedAndStories
              currentUser={currentUser}
              identity={bootstrap.identity}
              followedUserIds={followedIds}
              bookmarks={bootstrap.bookmarks}
              groups={groups}
              activeAds={activeAds}
              storiesEnabled={bootstrap.flags.stories}
              pollsEnabled={bootstrap.flags.polls}
              videosEnabled={bootstrap.flags.videoUploads}
              savedOnlyMode={activeSection === 'saved'}
              onBookmarksChange={(next) => setBootstrap((prev) => ({ ...prev, bookmarks: next }))}
              onOpenProfile={(uid) => {
                setFocusedProfileUid(uid);
                goSection('profile');
              }}
              onOpenGroup={(gid) => {
                setFocusedGroupId(gid);
                goSection('groups');
              }}
              onRequireAuth={requireAuth}
            />
          )}
          </Suspense>
          </div>
        </main>

        {/* RIGHT DISCOVERY & COMMUNITY SIDEBAR */}
        {activeSection !== 'admin' && (
          <aside className="hidden space-y-4 lg:col-span-3 lg:block">
            {/* Live Citizen Card & Quick Actions */}
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              {bootstrap.identity && !isGuestViewer ? (
                <div className="flex items-center gap-3">
                  <DebatiAvatar name={bootstrap.identity.name} src={bootstrap.identity.avatar} verified={bootstrap.identity.isVerified} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 truncate text-sm font-bold text-slate-900 dark:text-white">
                      {bootstrap.identity.name}
                      {bootstrap.identity.isVerified && <DebatiVerifiedTick size={14} />}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      @{bootstrap.identity.username} · {bootstrap.identity.municipality}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                    <ShieldCheck className="h-4 w-4 text-blue-600" /> Debati Qytetar · Kosova
                  </div>
                  <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                    Kyçuni me llogarinë Zëri për të publikuar, komentuar, pëlqyer dhe krijuar grupe.
                  </p>
                  <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                    <Link
                      to="/login"
                      className="rounded-xl bg-blue-600 px-3 py-1.5 text-center text-[11px] font-bold text-white hover:bg-blue-700"
                    >
                      Hyr
                    </Link>
                    <Link
                      to="/register"
                      className="rounded-xl border border-slate-200 px-3 py-1.5 text-center text-[11px] font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                    >
                      Regjistrohu
                    </Link>
                  </div>
                </div>
              )}

              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => goSection('reels')}
                  className="rounded-xl bg-slate-900 px-3 py-2 text-center text-[11px] font-bold text-white transition hover:bg-blue-600 dark:bg-blue-600"
                >
                  Reels 9:16
                </button>
                <button
                  type="button"
                  onClick={() => goSection('debates')}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-center text-[11px] font-bold text-slate-800 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  Debatet PRO/KUNDËR
                </button>
              </div>

              <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px] dark:border-slate-800">
                <Link to="/raporto" className="font-semibold text-blue-600 hover:underline dark:text-sky-400">
                  Raporto Problem Komunal →
                </Link>
                <button
                  type="button"
                  onClick={() => goSection('politikat')}
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  Politikat
                </button>
              </div>
            </div>

            {/* Suggested Nested Groups */}
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                  <Users className="h-4 w-4 text-blue-600" /> Komunitete & Grupe
                </span>
                <button
                  type="button"
                  onClick={() => goSection('groups')}
                  className="text-[11px] font-semibold text-blue-600 hover:underline"
                >
                  Të gjitha
                </button>
              </div>
              <div className="mt-3 space-y-2">
                {groups.length === 0 ? (
                  <p className="text-xs text-slate-400">Hyni te Grupet për të krijuar komunitetin e qytetit ose lagjes suaj.</p>
                ) : (
                  groups.slice(0, 5).map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        setFocusedGroupId(g.id);
                        goSection('groups');
                      }}
                      className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-bold text-slate-800 dark:text-slate-100">
                          {g.parentName ? `${g.parentName} › ` : ''}{g.name}
                        </div>
                        <div className="text-[11px] text-slate-400">{g.membersCount} anëtarë · {g.municipality}</div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>

            {/* Recommended Users */}
            {people.length > 0 && (
              <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
                <div className="text-xs font-bold text-slate-900 dark:text-white">Kë të Ndiqni</div>
                <div className="mt-3 space-y-2.5">
                  {people
                    .filter((p) => p.id !== bootstrap.identity?.uid)
                    .slice(0, 5)
                    .map((p) => {
                      const following = followedIds.includes(p.id);
                      return (
                        <div key={p.id} className="flex items-center justify-between gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => {
                              setFocusedProfileUid(p.id);
                              goSection('profile');
                            }}
                            className="flex min-w-0 items-center gap-2 text-left"
                          >
                            <DebatiAvatar name={p.name} src={p.avatar} size="sm" />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1 truncate font-semibold text-slate-900 dark:text-white">
                                {p.name}
                                {p.isVerified && <DebatiVerifiedTick size={13} />}
                              </div>
                              <div className="text-[11px] text-slate-400">{p.followers} ndjekës</div>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              if (!bootstrap.identity) return requireAuth();
                              await setFollowUser(p.id, !following);
                              handleToggleFollow(p.id, !following);
                            }}
                            className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                              following
                                ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                                : 'bg-blue-600 text-white hover:bg-blue-700'
                            }`}
                          >
                            {following ? 'Ndjekur' : 'Ndiq'}
                          </button>
                        </div>
                      );
                    })}
                </div>
              </div>
            )}

            {/* Sponsored Right-Rail Card */}
            {bootstrap.flags.advertising && (
              <div className="rounded-2xl border border-slate-200/80 bg-white p-4 text-xs shadow-2xs dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900 dark:text-white">Biznese & Organizata</span>
                  <SponsoredTag />
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500">
                  Promovoni shërbimin ose nismën tuaj lokale para komunitetit të komunës suaj me transparencë të plotë.
                </p>
                <button
                  type="button"
                  onClick={() => goSection('ads')}
                  className="mt-2.5 w-full rounded-xl border border-blue-200 bg-blue-50 py-1.5 font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300"
                >
                  Hap Debati Ads Studio →
                </button>
              </div>
            )}
          </aside>
        )}
      </div>

      {/* INDEPENDENT MOBILE BOTTOM NAVIGATION (With Center + Krijo Button) */}
      <nav
        aria-label="Navigimi i Debatit në celular"
        className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-center justify-around border-t border-slate-200 bg-white/95 px-2 backdrop-blur-md md:hidden dark:border-slate-800 dark:bg-slate-900/95"
      >
        <button
          type="button"
          onClick={() => goSection('home')}
          className={`flex flex-col items-center gap-0.5 px-2 py-1 text-[10px] font-semibold ${
            activeSection === 'home' ? 'text-blue-600 dark:text-sky-400' : 'text-slate-500'
          }`}
        >
          <Home className="h-5 w-5" />
          <span>Ballina</span>
        </button>
        <button
          type="button"
          onClick={() => goSection('reels')}
          className={`flex flex-col items-center gap-0.5 px-2 py-1 text-[10px] font-semibold ${
            activeSection === 'reels' ? 'text-blue-600 dark:text-sky-400' : 'text-slate-500'
          }`}
        >
          <Clapperboard className="h-5 w-5" />
          <span>Reels</span>
        </button>
        <button
          type="button"
          onClick={() => setCreateSheetOpen(true)}
          aria-label="Krijo përmbajtje"
          className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-sm active:scale-95"
        >
          <Plus className="h-6 w-6" />
        </button>
        <button
          type="button"
          onClick={() => goSection('groups')}
          className={`flex flex-col items-center gap-0.5 px-2 py-1 text-[10px] font-semibold ${
            activeSection === 'groups' ? 'text-blue-600 dark:text-sky-400' : 'text-slate-500'
          }`}
        >
          <FolderTree className="h-5 w-5" />
          <span>Grupet</span>
        </button>
        <button
          type="button"
          onClick={() => goSection('messages')}
          className={`flex flex-col items-center gap-0.5 px-2 py-1 text-[10px] font-semibold ${
            activeSection === 'messages' ? 'text-blue-600 dark:text-sky-400' : 'text-slate-500'
          }`}
        >
          <MessageCircle className="h-5 w-5" />
          <span>Mesazhet</span>
        </button>
      </nav>

      {/* Mobile Search Modal */}
      {mobileSearchOpen && (
        <div
          onClick={() => setMobileSearchOpen(false)}
          className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 p-4 pt-16 backdrop-blur-xs"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              setMobileSearchOpen(false);
              goSection('explore');
            }}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900 dark:text-white">Kërko në Debatin Qytetar</span>
              <button type="button" onClick={() => setMobileSearchOpen(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <div className="relative mt-3">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="search"
                autoFocus
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Qytetarë, grupe, debate, #etiketa..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <button
              type="submit"
              className="mt-3 w-full rounded-xl bg-blue-600 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              Kërko Tani
            </button>
          </form>
        </div>
      )}

      {/* Unified Account, Ecosystem & Mobile Full Navigation Drawer */}
      {accountDrawerOpen && (
        <div
          onClick={() => setAccountDrawerOpen(false)}
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-xs flex-col overflow-y-auto border-l border-slate-200 bg-white p-4 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              {bootstrap.identity ? (
                <div className="flex items-center gap-2.5 min-w-0">
                  <DebatiAvatar name={bootstrap.identity.name} src={bootstrap.identity.avatar} size="sm" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 truncate text-xs font-bold text-slate-900 dark:text-white">
                      <span className="truncate">{bootstrap.identity.name}</span>
                      {bootstrap.identity.isVerified && <DebatiVerifiedTick size={13} />}
                    </div>
                    <div className="truncate text-[10px] text-slate-400">
                      @{bootstrap.identity.username} · {bootstrap.identity.municipality}
                    </div>
                  </div>
                </div>
              ) : (
                <span className="text-xs font-bold text-slate-900 dark:text-white">Menyja e Debatit</span>
              )}
              <button
                type="button"
                onClick={() => setAccountDrawerOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 1-Tap Ecosystem Return to Zëri i Qytetarëve */}
            <Link
              to="/"
              onClick={() => setAccountDrawerOpen(false)}
              className="mt-3 flex items-center justify-between rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-xs font-bold text-blue-700 hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-sky-300"
            >
              <span className="inline-flex items-center gap-2">
                <ArrowLeft className="h-4 w-4" /> Kthehu në Platformë
              </span>
              <span className="text-[10px] font-medium opacity-75">Ballina</span>
            </Link>

            {/* Quick Controls: Theme & Language */}
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={toggleTheme}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 py-2 font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {darkMode ? <><Sun className="h-3.5 w-3.5 text-amber-400" /> Ditë</> : <><Moon className="h-3.5 w-3.5" /> Natë</>}
              </button>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as Parameters<typeof setLanguage>[0])}
                aria-label="Zgjidh gjuhën"
                className="min-w-0 truncate rounded-xl border border-slate-200 bg-slate-50 px-2 py-2 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <option value="sq">SQ · Shqip</option>
                <option value="en">EN · English</option>
                <option value="de">DE · Deutsch</option>
                <option value="sr">SR · Srpski</option>
                <option value="bs">BS · Bosanski</option>
                <option value="tr">TR · Türkçe</option>
              </select>
            </div>

            {/* Full Navigation Links */}
            <div className="mt-3 flex-1 space-y-1">
              {[
                { id: 'profile' as const, label: 'Profili Im', icon: UserIcon },
                { id: 'settings' as const, label: 'Cilësimet e Plota', icon: Settings },
                { id: 'explore' as const, label: 'Eksploro & Kërko', icon: Compass },
                { id: 'debates' as const, label: 'Debatet PRO/KUNDËR', icon: Scale },
                { id: 'events' as const, label: 'Ngjarjet Komunitare', icon: Calendar },
                { id: 'saved' as const, label: 'Postimet e Ruajtura', icon: Bookmark },
                { id: 'ads' as const, label: 'Debati Ads Studio', icon: Megaphone },
                { id: 'politikat' as const, label: 'Politikat & Copyright', icon: FileCheck2 },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.id === 'profile') setFocusedProfileUid(bootstrap.identity?.uid ?? null);
                      setAccountDrawerOpen(false);
                      goSection(item.id);
                    }}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                      activeSection === item.id
                        ? 'bg-slate-900 text-white dark:bg-blue-600'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}

              {bootstrap.adminRole && (
                <button
                  type="button"
                  onClick={() => {
                    setAccountDrawerOpen(false);
                    goSection('admin');
                  }}
                  className="mt-2 flex w-full items-center gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs font-bold text-blue-700 hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-sky-300"
                >
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  <span>Hap Panelin Admin të Debatit</span>
                </button>
              )}
            </div>

            {/* Logout CTA */}
            {bootstrap.identity && (
              <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                >
                  <LogOut className="h-4 w-4" /> Dil nga Llogaria (Logout)
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Unified Quick-Create Studio Launcher Modal (Opens Exact Target Studio Directly) */}
      {createSheetOpen && (
        <div
          onClick={() => setCreateSheetOpen(false)}
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-3 pb-20 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[82dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-black tracking-tight text-slate-900 dark:text-white">Studio e Krijimit · Debati</h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Zgjidh formatin për të hapur menjëherë studion përkatëse</p>
              </div>
              <button
                type="button"
                aria-label="Mbyll"
                onClick={() => setCreateSheetOpen(false)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2.5 text-left">
              {[
                { key: 'post', path: '/debati?create=post', title: 'Postim i Ri', desc: 'Tekst, galeri fotosh me filtra, video ose sondazh', icon: Home },
                { key: 'story', path: '/debati?create=story', title: 'Story 24h', desc: 'Foto, video, Story me tekst (Aa) dhe muzikë', icon: Film },
                { key: 'reel', path: '/debati/reels?create=1', title: 'Reel 9:16', desc: 'Kamerë live, muzikë me emër, filtra & kopertinë', icon: Clapperboard },
                { key: 'group', path: '/debati/groups?create=1', title: 'Grup / Komunitet', desc: 'Hap komunitet qyteti, lagjeje ose interesi', icon: FolderTree },
                { key: 'debate', path: '/debati/debates?create=1', title: 'Debat PRO/KUNDËR', desc: 'Përballje argumentesh të strukturuara me vota', icon: Scale },
                { key: 'event', path: '/debati/events?create=1', title: 'Ngjarje Komunitare', desc: 'Organizo takim fizik ose online me RSVP', icon: Calendar },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.key}
                    type="button"
                    onClick={() => {
                      setCreateSheetOpen(false);
                      if (!bootstrap.identity) {
                        requireAuth();
                        return;
                      }
                      navigate(card.path);
                      window.setTimeout(() => {
                        window.dispatchEvent(new CustomEvent('debati:open-composer', { detail: { kind: card.key } }));
                      }, 80);
                    }}
                    className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-3.5 text-left transition hover:border-blue-500 hover:bg-blue-50/50 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:border-blue-500/60"
                  >
                    <Icon className="h-5 w-5 text-blue-600 dark:text-sky-400" />
                    <div className="mt-2 text-xs font-bold text-slate-900 dark:text-white">{card.title}</div>
                    <div className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">{card.desc}</div>
                  </button>
                );
              })}
            </div>
            <Link
              to="/raporto"
              onClick={() => setCreateSheetOpen(false)}
              className="mt-3 flex items-center justify-between rounded-2xl border border-blue-200/80 bg-blue-50/70 px-4 py-3 text-xs font-bold text-blue-800 transition hover:bg-blue-100/80 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-sky-300"
            >
              <span>Raporto Problem Komunal (me Track ID zyrtar)</span>
              <span>→</span>
            </Link>
          </div>
        </div>
      )}
      {/* Post-Sign-In (Google / First Entry) Privacy & Messaging Setup Modal */}
      {privacySetupOpen && bootstrap.identity && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-600/10 text-blue-600 dark:bg-blue-500/20 dark:text-sky-400">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  Mirë se erdhe, {bootstrap.identity.name}!
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Zgjidh privatësinë e llogarisë dhe kush mund të të shkruajë.
                </p>
              </div>
            </div>

            <div className="mt-5 space-y-3.5 text-xs">
              <div>
                <label className="mb-1.5 block font-bold text-slate-700 dark:text-slate-200">
                  Kush mund të më dërgojë mesazhe?
                </label>
                <select
                  value={setupDmPrivacy}
                  onChange={(e) => setSetupDmPrivacy(e.target.value as DmPrivacy)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-semibold text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="everyone">Të gjithë (me kërkesë miratimi)</option>
                  <option value="following">Vetëm personat që i ndjek</option>
                </select>
              </div>

              <div>
                <label className="mb-1.5 block font-bold text-slate-700 dark:text-slate-200">
                  Dukshmëria e Stories (24h)
                </label>
                <select
                  value={setupStoryVis}
                  onChange={(e) => setSetupStoryVis(e.target.value as 'public' | 'followers')}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-semibold text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="public">Publike (të gjithë qytetarët)</option>
                  <option value="followers">Vetëm ndjekësit e mi</option>
                </select>
              </div>

              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 dark:border-slate-700 dark:bg-slate-800/60">
                <div>
                  <div className="font-bold text-slate-800 dark:text-white">Profil Privat</div>
                  <div className="text-[11px] text-slate-500">Vetëm ndjekësit e miratuar shohin postimet</div>
                </div>
                <input
                  type="checkbox"
                  checked={setupProfilePrivate}
                  onChange={(e) => setSetupProfilePrivate(e.target.checked)}
                  className="h-4 w-4 accent-blue-600"
                />
              </label>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  try { localStorage.setItem(`zeri_debati_privacy_setup_${bootstrap.identity!.uid}`, '1'); } catch { /* ignore */ }
                  setPrivacySetupOpen(false);
                }}
                className="rounded-xl px-4 py-2 text-xs font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Më vonë
              </button>
              <button
                type="button"
                onClick={() => void handleSavePrivacySetup()}
                className="rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-black text-white shadow-xs transition hover:bg-blue-700"
              >
                Ruaj &amp; Vazhdo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
