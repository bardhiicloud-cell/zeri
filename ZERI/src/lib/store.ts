import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { Report, User, Poll, IssueStatus, ChatSession, LiveMessage, Comment, Category, ReportTimelineEvent, AppNotification, AuditLog } from '../types';
// Referenced through the bundler rather than as a literal path, so Vite copies
// the file into dist/assets with a content hash. A '/src/...' string resolves in
// the dev server and 404s in production.
import { MUNICIPALITY_STORAGE_KEY, hasPersistedScope, normalizeScope, readPersistedScope } from './municipalityScope';
import { applyTransition } from './adminApi';
import { canAccessAdmin } from './adminPermissions';
import { stageOf, type Transition } from './approvalPipeline';
import { DEMO_CITIZEN_USER, DEMO_REPORTS } from './demoData';

/**
 * A write that fails must say so. These actions used to log to the console and
 * nothing else, so a poll, category, ad or account that could not be saved or
 * deleted (a permission, an offline browser) looked as if it had worked.
 * The toast library is loaded on demand to keep it out of the first bundle.
 */
async function reportStoreFailure(message: string, error: unknown): Promise<void> {
  console.error(error);
  try {
    const { default: toast } = await import('react-hot-toast');
    toast.error(message);
  } catch {
    // The console line above is all that is left if the toast cannot load.
  }
}

/** A donation change the database refused: say so, and leave the list as the database has it. */
function notifyDonationWriteFailed(error: unknown): void {
  const denied = (error as { code?: string })?.code === 'permission-denied';
  void reportStoreFailure(denied
    ? 'Ndryshimi i donacionit nuk u ruajt: llogaria juaj nuk ka të drejtën e administratorit në bazën e të dhënave (claim "admin"). Kërkojeni te superadministratori.'
    : 'Ndryshimi i donacionit nuk u ruajt. Kontrolloni lidhjen dhe provoni përsëri.', error);
}

export { DEMO_CITIZEN_USER, DEMO_REPORTS, DEMO_PUBLIC_POSTS } from './demoData';

export type ReportsLoadStatus = 'loading' | 'ready' | 'error';

export interface SystemSettings {
  showReels: boolean;
  adContactPhone?: string;
  adContactEmail?: string;
  adContactCompanyName?: string;
  adSlogan?: string;
  adWhatsApp?: string;
  popupEnabled?: boolean;
  popupTitle?: string;
  popupMessage?: string;
  popupSeverity?: 'info' | 'serious' | 'critical';
  directorateName?: string;
  supportEmail?: string;
  require2FA?: boolean;
  logRetentionDays?: number;
  // AdSense credentials are NOT part of this public document. They live in
  // `settings/ads-private`, which only staff can read, because a publisher id
  // and ad slot are enough to serve or spoof the platform's ads. The fields
  // stay on this interface so components keep a single settings object; the
  // store routes them to the private document on write.
  adSenseEnabled?: boolean;
  adSenseClientId?: string;
  adSenseSlot?: string;
  adSenseCode?: string;
  adFrequencyPosts?: number;
  adFeedAlgorithm?: 'all' | 'municipality' | 'engagement' | 'smart';
}

// Purge legacy full-state localStorage dump (`civic-platform-storage-v3`) on boot
// so previously persisted user/staff PII, auditLogs, and base64 blobs are wiped.
if (typeof localStorage !== 'undefined') {
  try {
    localStorage.removeItem('civic-platform-storage-v3');
  } catch {
    // Storage unavailable (private mode / SSR)
  }
}

export interface AdCampaign {
  id: string;
  title: string;
  section?: string;
  target: 'Nacionale' | string; // 'Nacionale' or municipality name
  position: 'top' | 'sidebar' | 'feed' | 'map' | 'bottom' | 'auth' | 'modal' | 'floating' | 'poll' | 'discussion' | string;
  mediaUrl: string;
  mediaType: 'image' | 'video' | 'html' | 'gif' | string;
  targetUrl?: string;
  intervalMinutes?: number; // Added for discussion ad intervals
  views: number;
  clicks: number;
  /** Optional impression cap: campaign stops serving automatically once views >= maxViews. */
  maxViews?: number;
  /** Delivery priority weight (1 = Normal, 2 = High, 3 = VIP). */
  priorityWeight?: number;
  status: 'active' | 'completed' | 'paused';
  budget: string;
  /** Shown on the public Partners page as a sponsor card. */
  isPartner?: boolean;
  /** Short professional description of the partner, shown on its card. */
  partnerDescription?: string;
  /** Advertiser request this campaign was published from, if any. */
  requestId?: string;
}

export interface DonationCause {
  id: string;
  title: string;
  description: string;
  mediaType: 'image' | 'video';
  mediaUrl: string; // We can store base64 string or URL
  donationUrl: string;
  category: 'semundje' | 'shtepi' | 'ushqim' | 'veshmbathje' | 'tjera';
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  municipality?: string;
  urgency?: 'urgjente' | 'mesatare' | 'normale';
  targetAmountEur?: number;
  aiVerification?: { score?: number; verdict?: string; degraded?: boolean };
}

/** Outcome of a poll vote, as decided by the server. */
export type VotePollResult =
  | { status: 'voted' }
  | { status: 'already_voted'; votedOptionId?: string }
  | { status: 'expired' | 'unauthorized' | 'error'; message?: string };

interface AppState {
  isBotOpen: boolean;
  botInitialQuery: string | null;
  openBot: (query?: string) => void;
  closeBot: () => void;
  currentUser: User | null;
  users: User[];
  reports: Report[];
  reportsStatus: ReportsLoadStatus;
  reportsError: string | null;
  polls: Poll[];
  chats: ChatSession[];
  liveMessages: LiveMessage[];
  categories: Category[];
  bannedIPs: string[];
  ads: AdCampaign[];
  notifications: AppNotification[];
  systemSettings: SystemSettings;
  donationUrls: { charity: string; maintenance: string };
  donationCauses: DonationCause[];
  auditLogs: AuditLog[];

  // Actions
  setReports: (reports: Report[]) => void;
  setReportsStatus: (status: ReportsLoadStatus, error?: string | null) => void;
  appendReports: (reports: Report[]) => void;
  lastVisibleReport: any;
  setLastVisibleReport: (doc: any) => void;
  hasMoreReports: boolean;
  setHasMoreReports: (hasMore: boolean) => void;
  loadMoreReports: () => Promise<void>;
  setDonationCauses: (causes: DonationCause[]) => void;
  setPolls: (polls: Poll[]) => void;
  setAds: (ads: AdCampaign[]) => void;
  setNotifications: (notifications: AppNotification[]) => void;
  setAuditLogs: (logs: AuditLog[]) => void;
  setSystemSettings: (settings: SystemSettings) => void;
  updateSystemSettings: (settings: Partial<SystemSettings>) => Promise<void>;
  setCurrentUser: (user: User | null) => void;
  login: (user: User) => void;
  register: (user: Omit<User, 'id' | 'points' | 'badges' | 'role'>) => void;
  logout: () => void;
  addReport: (report: Omit<Report, 'id' | 'createdAt' | 'upvotes' | 'commentsCount' | 'status' | 'timeline'> & { status?: IssueStatus }) => void;
  upvoteReport: (id: string) => void;
  addPoints: (points: number) => void;
  updateDonationUrls: (urls: { charity: string; maintenance: string }) => void;
  addDonationCause: (cause: Omit<DonationCause, 'id' | 'createdAt'>) => void;
  updateDonationCause: (id: string, updates: Partial<DonationCause>) => void;
  deleteDonationCause: (id: string) => void;

  addAuditLog: (action: string, status: 'success'|'warning'|'danger', details?: string) => void;

  // Admin Actions
  updateReportStatus: (id: string, status: IssueStatus, comment?: string, resolvedImage?: string) => Promise<void>;
  assignReport: (id: string, assignedTo: string) => Promise<void>;
  deleteReport: (id: string) => void;
  banUser: (userId: string, reason?: string) => Promise<void>;
  moderateUser: (userId: string, action: 'ban' | 'unban' | 'verify' | 'unverify', reason?: string) => Promise<void>;
  banIP: (ip: string) => void;
  votePoll: (pollId: string, optionId: string) => Promise<VotePollResult>;
  createPoll: (poll: Omit<Poll, 'id' | 'totalVotes' | 'createdBy'>) => void;
  deletePoll: (id: string) => void;
  addNotification: (notification: Omit<AppNotification, 'id' | 'createdAt' | 'isRead'>) => void;
  markNotificationAsRead: (id: string) => void;
  deleteNotification: (id: string) => void;

  updatePoll: (id: string, poll: Partial<Poll>) => void;
  updateUser: (id: string, user: Partial<User>) => void;
  updateReport: (id: string, report: Partial<Report>) => void;

  addCategory: (category: Omit<Category, 'id'>) => void;
  deleteCategory: (id: string) => void;

  // Ads
  createAd: (ad: Omit<AdCampaign, 'id' | 'views' | 'clicks'>) => Promise<string | null>;
  updateAd: (id: string, updates: Partial<AdCampaign>) => Promise<void>;
  deleteAd: (id: string) => void;
  updateAdStatus: (id: string, status: AdCampaign['status']) => void;
  incrementAdView: (id: string) => void;
  incrementAdClick: (id: string) => void;

  deleteUser: (id: string) => void;

  // Chat / Comments
  addComment: (reportId: string, content: string, user: User) => void;

  startChat: (userId: string, userName: string) => void;
  sendMessage: (chatId: string, text: string, sender: 'user' | 'agent' | 'ai') => void;
  closeChat: (chatId: string) => void;
  clearChat: (chatId: string) => void;
  rateChat: (chatId: string, rating: number) => void;

  /**
   * The municipality the whole platform is currently scoped to.
   *
   * `null` is no longer a legal value: it meant "not chosen yet" to some readers
   * and "all" to others, and the location detector relied on that ambiguity to
   * decide whether to open. The store now always holds either a canonical
   * municipality name or {@link ALL_SCOPE}, and the detector keys off the
   * absence of a persisted choice instead.
   */
  userMunicipality: string;
  setUserMunicipality: (city: string | null) => void;
  /** True once a municipality has ever been chosen in this browser. */
  hasChosenMunicipality: boolean;

  addLiveMessage: (text: string, user: User | null, guestName: string, simulatedIP: string) => void;
  initialize: () => void;
  checkSLAs: () => void;
}

let isLoadingMoreReports = false;

export const useStore = create<AppState>()(
  persist(
    (set, get) => ({
      currentUser: null,
      userMunicipality: readPersistedScope(),
      hasChosenMunicipality: hasPersistedScope(),
      /**
       * The single writer. Every surface that changes the scope — the sidebar
       * switcher, the top bar, the map, the dashboard hero, the geolocator —
       * goes through here, so the persisted value and the reactive value can
       * never disagree. The four call sites that used to call `setUserMunicipality`
       * *and* write `localStorage` separately are the reason a page reload used
       * to restore a stale municipality.
       */
      setUserMunicipality: (city) => {
        const scope = normalizeScope(city);
        try {
          localStorage.setItem(MUNICIPALITY_STORAGE_KEY, scope);
        } catch {
          // Storage can be unavailable; the in-memory scope still works.
        }
        set({ userMunicipality: scope, hasChosenMunicipality: true });
      },
      isBotOpen: false,
  botInitialQuery: null,
  openBot: (query) => set({ isBotOpen: true, botInitialQuery: query || null }),
  closeBot: () => set({ isBotOpen: false, botInitialQuery: null }),
      users: [],
      reports: [],
      reportsStatus: 'loading',
      reportsError: null,
      polls: [],
      chats: [],
      liveMessages: [],
      categories: [
        { id: '1', name: 'Infrastrukturë rrugore & Gropa', icon: 'building', description: 'Rrugë, Asfalt, Udhëkryqe', color: '#ff0000', isActive: true, group: 'Drejtoritë Komunale' },
        { id: '2', name: 'Ambient, Parqe, Ndotje', icon: 'leaf', description: 'Zhurmë, Mbeturina, Parqe', color: '#00ff00', isActive: true, group: 'Drejtoritë Komunale' },
        { id: '3', name: 'Ndriçim publik', icon: 'zap', description: 'Ndriçimi, Rrjeti Elektrik Lokal', color: '#facc15', isActive: true, group: 'Drejtoritë Komunale' },
        { id: '4', name: 'Kanalizime & Përmbytje', icon: 'car', description: 'Ujëra të zeza, Përmbytje, Gypa', color: '#f97316', isActive: true, group: 'Drejtoritë Komunale' },
        { id: '5', name: 'Urbanizëm / Ndërtime pa leje', icon: 'map', description: 'Ndërtime ilegale, Planifikimi', color: '#6366f1', isActive: true, group: 'Drejtoritë Komunale' },
        { id: '6', name: 'Inspekcioni (Tregjet, Çmimet, Zhurmat)', icon: 'shopping-cart', description: 'Çmime, Zhurmë biznesesh, Tregje', color: '#14b8a6', isActive: true, group: 'Drejtoritë Komunale' },
        
        { id: '7', name: 'Policia e Kosovës / Siguria Publike', icon: 'shield', description: 'Kriminalitet, Rrezik', color: '#ef4444', isActive: true, group: 'Siguria dhe Emergjencat' },
        { id: '8', name: 'Zjarrfikësit', icon: 'flame', description: 'Zjarre, Shpëtim', color: '#ef4444', isActive: true, group: 'Siguria dhe Emergjencat' },
        { id: '9', name: 'Emergjencat Mjekësore', icon: 'heart', description: 'Ambulanca', color: '#ec4899', isActive: true, group: 'Siguria dhe Emergjencat' },

        { id: '10', name: 'Rrjeti Elektrik (KEDS / KESCO)', icon: 'zap', description: 'Probleme me rrymë', color: '#facc15', isActive: true, group: 'Agjencitë & Kompanitë Publike' },
        { id: '11', name: 'Ngrohtorja e Qytetit (Termokos)', icon: 'flame', description: 'Ngrohja qendrore', color: '#f97316', isActive: true, group: 'Agjencitë & Kompanitë Publike' },
        { id: '12', name: 'Ujësjellësi Rajonal (KRU)', icon: 'droplet', description: 'Uji i pijshëm', color: '#3b82f6', isActive: true, group: 'Agjencitë & Kompanitë Publike' },
        { id: '13', name: 'Menaxhimi i Mbeturinave (Pastrimi)', icon: 'trash', description: 'Heqja e mbeturinave', color: '#22c55e', isActive: true, group: 'Agjencitë & Kompanitë Publike' },

        { id: '20', name: 'Ministria e Mjedisit, Planifikimit Hapësinor dhe Infrastrukturës', icon: 'building', description: 'Infrastruktura Nacionale', color: '#64748b', isActive: true, group: 'Niveli Qendror (Ministritë)' },
        { id: '21', name: 'Ministria e Shëndetësisë', icon: 'heart', description: 'Shëndetësia Nacionale', color: '#64748b', isActive: true, group: 'Niveli Qendror (Ministritë)' },
        { id: '22', name: 'Ministria e Arsimit, Shkencës dhe Teknologjisë', icon: 'book', description: 'Arsimi', color: '#64748b', isActive: true, group: 'Niveli Qendror (Ministritë)' },
        { id: '23', name: 'Ministria e Punëve të Brendshme', icon: 'shield', description: 'Siguria Qendrore', color: '#64748b', isActive: true, group: 'Niveli Qendror (Ministritë)' },
        { id: '24', name: 'Ministria e Drejtësisë', icon: 'gavel', description: 'Drejtësia', color: '#64748b', isActive: true, group: 'Niveli Qendror (Ministritë)' },
        { id: '25', name: 'Ministria e Ekonomisë', icon: 'briefcase', description: 'Ekonomia', color: '#64748b', isActive: true, group: 'Niveli Qendror (Ministritë)' },
        { id: '26', name: 'Ministria e Industrisë, Ndërmarrësisë dhe Tregtisë', icon: 'briefcase', description: 'Tregtia', color: '#64748b', isActive: true, group: 'Niveli Qendror (Ministritë)' },
        { id: '27', name: 'Ministria e Bujqësisë, Pylltarisë dhe Zhvillimit Rural', icon: 'tree-pine', description: 'Bujqësia', color: '#64748b', isActive: true, group: 'Niveli Qendror (Ministritë)' },
        { id: '28', name: 'Ministria e Financave, Punës dhe Transfereve', icon: 'landmark', description: 'Financat', color: '#64748b', isActive: true, group: 'Niveli Qendror (Ministritë)' },
        { id: '29', name: 'Ministria e Administrimit të Pushtetit Lokal', icon: 'building', description: 'Pushteti Lokal', color: '#64748b', isActive: true, group: 'Niveli Qendror (Ministritë)' },
        { id: '30', name: 'Ministria e Kulturës, Rinisë dhe Sportit', icon: 'users', description: 'Rinia dhe Sporti', color: '#64748b', isActive: true, group: 'Niveli Qendror (Ministritë)' },
      ],
      bannedIPs: [],
      notifications: [],
      systemSettings: { 
        showReels: true,
        adContactPhone: '',
        adContactEmail: '',
        adContactCompanyName: 'Platforma Qytetare Reklama',
        adSlogan: 'Maksimalizoni shikueshmërinë e biznesit tuaj me promovim të synuar në komunën tuaj',
        adWhatsApp: ''
      },
      // No built-in demo campaigns: only ads from Firestore are ever shown, with their real counters.
      ads: [] as AdCampaign[],
      auditLogs: [],
      donationUrls: {
        charity: '',
        maintenance: ''
      },
      donationCauses: [],

      updateDonationUrls: async (urls) => {
        set({ donationUrls: urls });
        try {
          const { db } = await import('./firebase');
          const { doc, setDoc } = await import('firebase/firestore');
          await setDoc(doc(db, 'settings', 'general'), { donationUrls: urls }, { merge: true });
        } catch (e) {
          void reportStoreFailure('Lidhjet e donacioneve nuk u ruajtën. Kontrolloni lejet dhe provoni përsëri.', e);
        }
      },

      addDonationCause: async (cause) => {
        const id = Math.random().toString(36).substring(2, 9);
        const newCause = { id, ...cause, createdAt: new Date().toISOString() };
        try {
          const { db } = await import('./firebase');
          const { doc, setDoc } = await import('firebase/firestore');
          await setDoc(doc(db, 'donationCauses', id), {
            ...cause,
            id,
            createdAt: new Date().toISOString()
          });
        } catch (e) {
          // Showing it in the list anyway made a refused save look done until the next reload.
          notifyDonationWriteFailed(e);
          return;
        }
        set(s => ({
          donationCauses: [newCause, ...s.donationCauses]
        }));
      },

      updateDonationCause: async (id, updates) => {
        try {
          const { db } = await import('./firebase');
          const { doc, updateDoc } = await import('firebase/firestore');
          await updateDoc(doc(db, 'donationCauses', id), updates);
        } catch (e) {
          notifyDonationWriteFailed(e);
          return;
        }
        set(s => ({
          donationCauses: s.donationCauses.map(d => d.id === id ? { ...d, ...updates } : d)
        }));
      },

      deleteDonationCause: async (id) => {
        try {
          const { db } = await import('./firebase');
          const { doc, deleteDoc } = await import('firebase/firestore');
          await deleteDoc(doc(db, 'donationCauses', id));
        } catch (e) {
          notifyDonationWriteFailed(e);
          return;
        }
        set(s => ({
          donationCauses: s.donationCauses.filter(d => d.id !== id)
        }));
      },
      
      setReports: (reports) => set({ reports }),
      setReportsStatus: (reportsStatus, reportsError = null) => set({ reportsStatus, reportsError }),
      appendReports: (newReports) => set(s => {
        // Prevent duplicates
        const existingIds = new Set(s.reports.map(r => r.id));
        const uniqueNew = newReports.filter(r => !existingIds.has(r.id));
        return { reports: [...s.reports, ...uniqueNew] };
      }),
      lastVisibleReport: null,
      setLastVisibleReport: (doc) => set({ lastVisibleReport: doc }),
      hasMoreReports: true,
      setHasMoreReports: (hasMore) => set({ hasMoreReports: hasMore }),
      loadMoreReports: async () => {
        const state = get();
        if (!state.hasMoreReports || !state.lastVisibleReport || isLoadingMoreReports) return;
        isLoadingMoreReports = true;

        try {
          // The public feed pages by date through the server, not by Firestore document.
          const publicCursor = (state.lastVisibleReport as { publicFeedCursor?: string }).publicFeedCursor;
          if (publicCursor) {
            const { fetchPublicReports } = await import('./publicReportsApi');
            const page = await fetchPublicReports({ cursor: publicCursor });
            state.appendReports(page.items);
            set({ lastVisibleReport: page.nextCursor ? { publicFeedCursor: page.nextCursor } : null, hasMoreReports: Boolean(page.nextCursor) });
            return;
          }

          const { db } = await import('./firebase');
          const { collection, query, orderBy, limit, startAfter, getDocs } = await import('firebase/firestore');

          const q = query(
            collection(db, "reports"),
            orderBy("createdAt", "desc"),
            startAfter(state.lastVisibleReport),
            limit(100)
          );

          const snapshot = await getDocs(q);
          if (snapshot.empty) {
            set({ hasMoreReports: false });
            return;
          }

          set({ lastVisibleReport: snapshot.docs[snapshot.docs.length - 1] });

          const toIso = (val: any): string | undefined => {
            if (!val) return undefined;
            if (typeof val === 'string') return val;
            if (typeof val.toDate === 'function') return val.toDate().toISOString();
            if (typeof val === 'object' && typeof val.seconds === 'number') return new Date(val.seconds * 1000).toISOString();
            return undefined;
          };

          const nextReports = snapshot.docs.map(doc => {
            const data = doc.data();
            const createdAt = toIso(data.createdAt) || new Date().toISOString();
            const resolvedAt = toIso(data.resolvedAt);
            const timeline = Array.isArray(data.timeline)
              ? data.timeline.map((ev: any) => ({ ...ev, date: toIso(ev?.date) || ev?.date }))
              : data.timeline;
            return {
              ...data,
              id: doc.id,
              createdAt,
              ...(resolvedAt ? { resolvedAt } : {}),
              ...(timeline ? { timeline } : {}),
            } as Report;
          });

          state.appendReports(nextReports);

          if (snapshot.docs.length < 100) {
            set({ hasMoreReports: false });
          }
        } catch (err) {
          console.error("Error loading more reports", err);
        } finally {
          isLoadingMoreReports = false;
        }
      },
      setDonationCauses: (donationCauses) => set({ donationCauses }),
      setPolls: (polls) => set({ polls }),
      setAds: (ads) => set({ ads }),
      setNotifications: (notifications) => set({ notifications }),
      setAuditLogs: (auditLogs) => set({ auditLogs }),
      setSystemSettings: (settings) => set({ systemSettings: settings }),
      /**
       * Persist system settings, splitting public from private fields.
       *
       * The settings document is world-readable because the public site needs
       * `showReels` and the ad contact details to render. It also held the
       * AdSense credentials, which meant the publisher id, slot and ad code were
       * readable by anyone — enough to spoof or siphon the ad account.
       *
       * Credentials now go to `settings/ads-private`, which is staff-only in
       * Firestore rules. The object handed to callers is unchanged, so no
       * component had to learn about the split.
       */
      updateSystemSettings: async (settings) => {
        set(s => ({ systemSettings: { ...s.systemSettings, ...settings } }));
        try {
          const { db } = await import('./firebase');
          const { doc, setDoc } = await import('firebase/firestore');

          const PRIVATE_KEYS = [
            'adSenseEnabled', 'adSenseClientId', 'adSenseSlot', 'adSenseCode',
          ] as const;

          const merged = { ...get().systemSettings } as Record<string, unknown>;

          const privateFields: Record<string, unknown> = {};
          const publicFields: Record<string, unknown> = { ...merged };
          for (const key of PRIVATE_KEYS) {
            if (key in merged) {
              privateFields[key] = merged[key];
              delete publicFields[key];
            }
          }

          await setDoc(doc(db, 'settings', 'general'), publicFields, { merge: true });

          // Written separately so a failure to store the credentials cannot stop
          // the public settings from saving; an ad-slot edit and a site-wide
          // feature flag should not share a failure mode.
          if (Object.keys(privateFields).length > 0) {
            try {
              await setDoc(doc(db, 'settings', 'ads-private'), privateFields, { merge: true });
            } catch (e) {
              console.error('Firebase error updating private ad settings:', e);
            }
          }
        } catch (e) { console.error("Firebase error updating settings:", e); }
      },
      setCurrentUser: (user) => set({ currentUser: user }),
      login: (user) => {
        set({ currentUser: user });
        get().addAuditLog('User Login', 'success', `User logged in: ${user.email} Role: ${user.role}`);
      },
      
      register: (userData) => {
        const newUser: User = {
          ...userData,
          id: Math.random().toString(36).substr(2, 9),
          role: 'citizen',
          points: 50,
          badges: ['Qytetar i Ri'],
          isVerified: true
        };
        set((state) => ({
          users: [...state.users, newUser],
          currentUser: newUser
        }));
        get().addAuditLog('User Registration', 'success', `New user registered: ${newUser.email}`);
      },

      logout: () => {
        const email = get().currentUser?.email || 'Unknown';
        get().addAuditLog('User Logout', 'success', `User logged out: ${email}`);
        // Wipe all sensitive staff/citizen slices from memory on sign-out so a
        // shared or municipal computer never retains audit logs, private ad keys,
        // unredacted staff reports, or personal notifications.
        set((state) => ({
          currentUser: null,
          users: [],
          auditLogs: [],
          notifications: state.notifications.filter((n) => n.audience === 'all'),
          reports: [],
          chats: [],
          lastVisibleReport: null,
          hasMoreReports: false,
          systemSettings: {
            ...state.systemSettings,
            adSenseEnabled: undefined,
            adSenseClientId: undefined,
            adSenseSlot: undefined,
            adSenseCode: undefined,
          },
        }));
        // Every logout button ends the Firebase session too; otherwise a refresh
        // restores the account from the persisted token.
        void Promise.all([import('./firebase'), import('firebase/auth')])
          .then(([{ auth }, { signOut }]) => signOut(auth))
          .catch(() => undefined);
        try {
          localStorage.removeItem('zq-demo-user');
          localStorage.removeItem('civic-platform-storage-v3');
        } catch { /* storage unavailable */ }
      },

      initialize: () => {
        const s = get();

        // Demo seed data is a development convenience only. In a production
        // build an empty Firestore must render as empty (real empty states),
        // never as 21 fake reports that look like live civic data.
        if (import.meta.env.DEV) {
          if (s.reports.length === 0) {
            set({ reports: DEMO_REPORTS });
          }

          if (s.users.length === 0) {
            set({ users: [DEMO_CITIZEN_USER] });
          }
        }

        // Development convenience only: restoring a user object from localStorage in
        // a production build would let anyone type a role into storage and see the
        // admin UI (the server and rules still refused them, but the UI shouldn't open).
        if (import.meta.env.DEV && !s.currentUser && typeof window !== 'undefined') {
          const saved = localStorage.getItem('zq-demo-user');
          if (saved) {
            try {
              const parsed = JSON.parse(saved);
              set({ currentUser: parsed });
            } catch (e) {
              console.warn('Demo user restore failed', e);
            }
          }
        }
      },

      checkSLAs: () => {
        const s = get();
        const now = new Date().getTime();
        let changed = false;
        
        const updatedReports = s.reports.map(r => {
          if (r.urgency === 'Kritike' && (r.status === 'Pending Review' || r.status === 'Draft')) {
            const created = new Date(r.createdAt).getTime();
            const hoursDiff = (now - created) / (1000 * 60 * 60);
            if (hoursDiff > 48) {
              changed = true;
              return { ...r, status: 'Overdue' as IssueStatus };
            }
          }
          return r;
        });

        if (changed) {
          const overdueCount = updatedReports.filter(r => r.status === 'Overdue').length;
          const currentOverdueCount = s.reports.filter(r => r.status === 'Overdue').length;
          
          if (overdueCount > currentOverdueCount) {
             set(state => ({
               reports: updatedReports,
               notifications: [{
                 id: Math.random().toString(36).substr(2, 9),
                 title: 'Alarm SLA: Ankesa të Tejzgjatura',
                 message: `Keni ankesa 'Kritike' që kanë kaluar afatin 48 orësh për shqyrtim!`,
                 createdAt: new Date().toISOString(),
                 isRead: false,
                 type: 'alert'
               }, ...state.notifications]
             }));
             return;
          }
          set({ reports: updatedReports });
        }
      },

      addReport: (reportParams) => {
        const reportData: Report = {
          ...reportParams,
          id: (reportParams as any).id || Math.random().toString(36).substr(2, 9),
          createdAt: new Date().toISOString(),
          upvotes: 0,
          commentsCount: 0,
          status: reportParams.status || 'Pending Review',
          timeline: [{
            id: Math.random().toString(36).substr(2, 9),
            status: reportParams.status || 'Pending Review',
            date: new Date().toISOString(),
            updatedBy: 'Sistemi'
          }],
        };
        set(s => ({ reports: [reportData, ...s.reports] }));
      },
      
      upvoteReport: async (id) => {
        /**
         * The server owns the counter. The previous version bumped the number
         * locally and then tried to write it to Firestore, where the rules refuse
         * anyone but the author - so the +1 shown to the citizen was never saved.
         * The count shown now is the one the server returns.
         */
        try {
          const { authHeaders } = await import('./apiAuth');
          const response = await fetch(`/api/v1/reports/${encodeURIComponent(id)}/upvote`, {
            method: 'POST',
            headers: await authHeaders(),
          });
          if (response.ok) {
            const body = await response.json().catch(() => null) as { upvotes?: number } | null;
            if (typeof body?.upvotes === 'number') {
              const upvotes = body.upvotes;
              set(state => ({
                reports: state.reports.map(r => r.id === id ? { ...r, upvotes } : r),
              }));
            }
          } else if (response.status !== 409) {
            console.warn('Upvote was not saved', response.status);
          }
        } catch (e) {
          console.warn('Upvote was not saved', e);
        }
      },

      addPoints: (points) => {
        const currentUser = get().currentUser;
        if (currentUser) {
          set(state => {
            const updatedUsers = state.users.map(u => {
              if (u.id === currentUser.id) {
                const newPoints = (u.points || 0) + points;
                // Auto-calculate badges based on points
                const badges: string[] = ['Qytetar i Ri 🎖️'];
                if (newPoints >= 100) badges.push('Qytetar Aktiv ⚡');
                if (newPoints >= 250) badges.push('Mbrojtës i Komunitetit 🛡️');
                if (newPoints >= 500) badges.push('Kampion i Gjelbër 🌿');
                if (newPoints >= 1000) badges.push('Ambasador i Kosovës 🌟');
                return { ...u, points: newPoints, badges };
              }
              return u;
            });
            const user = updatedUsers.find(u => u.id === currentUser.id);
            return { users: updatedUsers, currentUser: user || null };
          });
        }
      },

      /**
       * Move a report along the pipeline, through the server.
       *
       * ─── Why this is no longer an `updateDoc` ──────────────────────────────
       *
       * Writing `status` straight to Firestore is now refused by the rules, and
       * rightly so: the approval pipeline is a set of gates (agent → municipality
       * → staff) and a gate a client can step around is not a gate. The state
       * machine lives on the server, so this maps the status it used to write onto
       * the transition that produces it and lets the server decide.
       *
       * The optimistic local update is kept: the panel the operator is looking at
       * should not wait for a round trip to redraw. If the server refuses, the
       * refusal is surfaced and the next Firestore snapshot restores the true
       * state — a brief optimistic paint, never a durable lie.
       */
      updateReportStatus: async (id, status, comment, resolvedImage?: string) => {
        const currentUser = get().currentUser;
        const state = get();
        const report = state.reports.find(r => r.id === id);

        /** The transition that writes this status, given where the report is now. */
        const transitionFor = (target: IssueStatus): Transition | null => {
          const stage = report ? stageOf(report) : 'submitted';
          switch (target) {
            case 'Pending Review':
              return 'claim';
            case 'Approved':
              return 'pass_to_municipality';
            case 'In Progress':
              return 'municipality_accept';
            case 'Resolved':
              return stage === 'published' || stage === 'responded'
                ? 'staff_verify'
                : 'municipality_done';
            case 'Rejected':
              return 'reject';
            default:
              return null;
          }
        };

        const transition = transitionFor(status);
        if (transition) {
          try {
            await applyTransition({
              reportId: id,
              transition,
              note: comment,
              resolvedImage,
            });
          } catch (e) {
            console.error('Pipeline transition refused:', (e as Error)?.message);
            // The server's own wording already explains the refusal in the
            // operator's language, so it is shown rather than swallowed.
            throw e;
          }
        }

        const newTimelineEvent: ReportTimelineEvent = {
          id: Math.random().toString(36).substr(2, 9),
          status,
          date: new Date().toISOString(),
          updatedBy: currentUser?.name || 'Zyrtar',
          comment: comment || ''
        };

        const resolvedAt = status === 'Resolved' ? new Date().toISOString() : report?.resolvedAt;

        set(state => {
          let updatedNotifications = state.notifications;
          if (status === 'Resolved' && report) {
            updatedNotifications = [{
                 id: Math.random().toString(36).substr(2, 9),
                 title: 'Rasti juaj është Zgjidhur!',
                 message: `Ankesa juaj "${report.title}" ka marrë statusin "E Zgjidhur"! Shikoni fotot e dëshmisë Para dhe Pas.`,
                 createdAt: new Date().toISOString(),
                 isRead: false,
                 type: 'success'
               }, ...state.notifications];
          }

          return {
            notifications: updatedNotifications,
            reports: state.reports.map(r => r.id === id ? {
              ...r,
              status,
              resolvedImage: resolvedImage || r.resolvedImage,
              resolvedAt,
              timeline: [...(r.timeline || []), newTimelineEvent]
            } : r)
          };
        });
      },

      assignReport: async (id, assignedTo) => {
        const currentUser = get().currentUser;
        const report = get().reports.find(r => r.id === id);

        // Claiming is a pipeline transition ('claim'), so it goes through the
        // same server gate as every other move — the agent that may take a report
        // is decided by the server, not by the button that was clicked.
        try {
          await applyTransition({
            reportId: id,
            transition: 'claim',
            assignedTo,
            note: `Caktuar te ${assignedTo}`,
          });
        } catch (e) {
          console.error('Claim refused:', (e as Error)?.message);
          throw e;
        }

        const newTimelineEvent: ReportTimelineEvent = {
          id: Math.random().toString(36).substr(2, 9),
          status: 'Assigned',
          date: new Date().toISOString(),
          updatedBy: currentUser?.name || 'Zyrtar',
          comment: `Caktuar te ${assignedTo}`
        };

        set(state => ({
          reports: state.reports.map(r => r.id === id
            ? { ...r, assignedTo, assignedToUid: currentUser?.id ?? r.assignedToUid, status: report?.status ?? r.status, timeline: [...(r.timeline || []), newTimelineEvent] }
            : r)
        }));
      },

      deleteReport: async (id) => {
        try {
          const { db } = await import('./firebase');
          const { doc, deleteDoc } = await import('firebase/firestore');
          await deleteDoc(doc(db, 'reports', id));
          set(s => ({ reports: s.reports.filter(r => r.id !== id) }));
        } catch(e) {
          void reportStoreFailure('Nuk mund të fshihet dosja. Ju lutem provoni përsëri.', e);
        }
      },

      banUser: async (userId, reason) => {
        // Server-side: the ban also disables the sign-in and ends the person's
        // sessions. A browser write only set a flag, and swallowed its own errors.
        await get().moderateUser(userId, 'ban', reason);
      },

      moderateUser: async (userId, action, reason) => {
        const { authHeaders } = await import('./apiAuth');
        const response = await fetch(`/api/v1/admin/users/${encodeURIComponent(userId)}/moderate`, {
          method: 'POST',
          headers: await authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ action, reason }),
        });
        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          throw new Error(body?.error || 'Veprimi nuk u krye.');
        }
        // Reflect it locally so the list updates without waiting for the listener.
        set(s => ({
          users: s.users.map(u => u.id === userId
            ? { ...u, ...(action === 'ban' ? { isBanned: true } : action === 'unban' ? { isBanned: false } : { isVerified: action === 'verify' }) }
            : u),
        }));
      },

      votePoll: async (pollId, optionId) => {
        /**
         * The server owns poll counters: it records one vote per account in a
         * document the browser cannot write, and returns the new totals. The old
         * code updated `options` straight from the client, which both let anyone
         * set any result and trusted `localStorage` to stop double voting.
         */
        try {
          const { authHeaders } = await import('./apiAuth');
          const response = await fetch(`/api/v1/polls/${encodeURIComponent(pollId)}/vote`, {
            method: 'POST',
            headers: await authHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ optionId }),
          });
          const body = await response.json().catch(() => null) as
            | { options?: Poll['options']; totalVotes?: number; votedOptionId?: string; error?: string }
            | null;

          if (response.status === 409) {
            return { status: 'already_voted', votedOptionId: body?.votedOptionId };
          }
          if (response.status === 410) return { status: 'expired' };
          if (response.status === 401) return { status: 'unauthorized' };
          if (!response.ok || !body?.options) return { status: 'error', message: body?.error };

          set(s => ({
            polls: s.polls.map(p =>
              p.id === pollId ? { ...p, options: body.options!, totalVotes: body.totalVotes ?? p.totalVotes } : p
            ),
          }));
          return { status: 'voted' };
        } catch (e) {
          console.error('Poll vote failed', e);
          return { status: 'error' };
        }
      },

      createPoll: async (pollParams) => {
        try {
          const { db } = await import('./firebase');
          const { doc, setDoc } = await import('firebase/firestore');
          const id = Math.random().toString(36).substr(2, 9);
          const newPoll = {
            ...pollParams,
            id,
            totalVotes: 0,
            createdBy: get().currentUser?.name || 'Administrator',
            createdAt: new Date().toISOString()
          };
          await setDoc(doc(db, 'polls', id), newPoll);
        } catch(e) { void reportStoreFailure('Sondazhi nuk u krijua. Kontrolloni lejet dhe provoni përsëri.', e); }
      },

      deletePoll: async (id) => {
        try {
          const { db } = await import('./firebase');
          const { doc, deleteDoc } = await import('firebase/firestore');
          await deleteDoc(doc(db, 'polls', id));
        } catch(e) { void reportStoreFailure('Sondazhi nuk u fshi. Kontrolloni lejet dhe provoni përsëri.', e); }
      },

      updatePoll: async (id, updatedPoll) => {
        try {
          const { db } = await import('./firebase');
          const { doc, updateDoc } = await import('firebase/firestore');
          await updateDoc(doc(db, 'polls', id), updatedPoll);
        } catch(e) { void reportStoreFailure('Sondazhi nuk u ndryshua. Kontrolloni lejet dhe provoni përsëri.', e); }
      },
      
      updateUser: async (id, updatedUser) => {
        // Privileged fields are never written from the browser: the Firestore
        // rules refuse them and the server owns them (role, ban, verification,
        // points, permissions, municipality, email). They are dropped here too so
        // a caller cannot even try. Errors are rethrown so the screen can say the
        // save failed instead of announcing a success that did not happen.
        const PRIVILEGED = ['role', 'isBanned', 'isVerified', 'points', 'permissions', 'municipality', 'municipalityPlan', 'badges', 'email', 'password', 'internalNote'];
        const safeUpdates = Object.fromEntries(
          Object.entries(updatedUser as Record<string, unknown>).filter(([key]) => !PRIVILEGED.includes(key))
        );
        if (Object.keys(safeUpdates).length > 0) {
          const { db } = await import('./firebase');
          const { doc, updateDoc } = await import('firebase/firestore');
          await updateDoc(doc(db, 'users', id), safeUpdates);
        }
        set(s => {
          const newUsers = s.users.map(u => u.id === id ? { ...u, ...safeUpdates } : u);
          return {
            users: newUsers,
            currentUser: s.currentUser?.id === id ? newUsers.find(u => u.id === id) || s.currentUser : s.currentUser
          };
        });
      },

      updateReport: async (id, updatedReport) => {
        try {
          const { db } = await import('./firebase');
          const { doc, updateDoc } = await import('firebase/firestore');
          const reportRef = doc(db, 'reports', id);

          // `status` transitions must go through `updateReportStatus` / workflow API;
          // direct client writes to `status` are rejected by firestore.rules.
          const safeUpdates: Record<string, unknown> = {};
          if (updatedReport.title !== undefined) safeUpdates.title = updatedReport.title;
          if (updatedReport.description !== undefined) safeUpdates.description = updatedReport.description;
          if (updatedReport.category !== undefined) safeUpdates.category = updatedReport.category;
          if (updatedReport.urgency !== undefined) safeUpdates.urgency = updatedReport.urgency;
          if (updatedReport.images !== undefined) safeUpdates.images = updatedReport.images;
          if (updatedReport.location !== undefined) safeUpdates.location = updatedReport.location;
          if (updatedReport.resolvedImage !== undefined) safeUpdates.resolvedImage = updatedReport.resolvedImage;
          if (updatedReport.resolvedAt !== undefined) safeUpdates.resolvedAt = updatedReport.resolvedAt;

          await updateDoc(reportRef, safeUpdates);
          set(s => ({ reports: s.reports.map(r => r.id === id ? { ...r, ...(safeUpdates as Partial<Report>) } : r) }));
        } catch (e) {
          void reportStoreFailure('Dosja nuk u përditësua. Kontrolloni lejet dhe provoni përsëri.', e);
        }
      },
      
      addCategory: async (category) => {
        try {
          const { db } = await import('./firebase');
          const { doc, setDoc } = await import('firebase/firestore');
          const id = Math.random().toString(36).substr(2, 9);
          await setDoc(doc(db, 'categories', id), { ...category, id });
        } catch(e) { void reportStoreFailure('Kategoria nuk u shtua. Kontrolloni lejet dhe provoni përsëri.', e); }
      },

      deleteCategory: async (id) => {
        try {
          const { db } = await import('./firebase');
          const { doc, deleteDoc } = await import('firebase/firestore');
          await deleteDoc(doc(db, 'categories', id));
        } catch(e) { void reportStoreFailure('Kategoria nuk u fshi. Kontrolloni lejet dhe provoni përsëri.', e); }
      },
      
      createAd: async (ad) => {
        try {
          const { db } = await import('./firebase');
          const { doc, setDoc } = await import('firebase/firestore');
          const id = `AD-${Math.random().toString(36).substr(2, 6).toUpperCase()}`;
          await setDoc(doc(db, 'ads', id), { ...ad, id, views: 0, clicks: 0 });
          return id;
        } catch(e) {
          console.error('Gabim gjatë publikimit të reklamës:', e);
          return null;
        }
      },
      updateAd: async (id, updates) => {
        set(s => ({
          ads: s.ads.map(a => a.id === id ? { ...a, ...updates } : a)
        }));
        try {
          const { db } = await import('./firebase');
          const { doc, updateDoc } = await import('firebase/firestore');
          await updateDoc(doc(db, 'ads', id), updates);
        } catch(e) { console.error("Firebase error updating ad:", e); }
      },
      deleteAd: async (id) => {
        try {
          const { db } = await import('./firebase');
          const { doc, deleteDoc } = await import('firebase/firestore');
          await deleteDoc(doc(db, 'ads', id));
        } catch(e) { void reportStoreFailure('Reklama nuk u fshi. Kontrolloni lejet dhe provoni përsëri.', e); }
      },
      updateAdStatus: async (id, status) => {
        try {
          const { db } = await import('./firebase');
          const { doc, updateDoc } = await import('firebase/firestore');
          await updateDoc(doc(db, 'ads', id), { status });
        } catch(e) { void reportStoreFailure('Statusi i reklamës nuk u ndryshua. Kontrolloni lejet dhe provoni përsëri.', e); }
      },
      incrementAdView: (id) => {
        try {
          void fetch(`/api/v1/ads/${encodeURIComponent(id)}/view`, {
            method: 'POST',
            keepalive: true,
          }).catch(() => undefined);
        } catch {
          // Ignore network errors so visitor console stays clean.
        }
      },
      incrementAdClick: (id) => {
        try {
          void fetch(`/api/v1/ads/${encodeURIComponent(id)}/click`, {
            method: 'POST',
            keepalive: true,
          }).catch(() => undefined);
        } catch {
          // Ignore network errors so visitor console stays clean.
        }
      },
      
      deleteUser: async (id) => {
        try {
          const { db } = await import('./firebase');
          const { doc, deleteDoc } = await import('firebase/firestore');
          await deleteDoc(doc(db, 'users', id));
        } catch(e) { void reportStoreFailure('Llogaria nuk u fshi. Kontrolloni lejet dhe provoni përsëri.', e); }
      },

      addComment: (reportId, content, user) => {
        const newComment: Comment = {
          id: Math.random().toString(36).substr(2, 9),
          content,
          authorId: user.id,
          authorName: user.name,
          createdAt: new Date().toISOString()
        };
        set(s => ({
          reports: s.reports.map(r => r.id === reportId ? { ...r, comments: [...(r.comments || []), newComment], commentsCount: (r.commentsCount || 0) + 1 } : r)
        }));
      },

      startChat: (userId, userName) => {
        set(s => {
          if (s.chats.some(c => c.userId === userId && c.status === 'active')) return s;
          const newChat: ChatSession = {
            id: Math.random().toString(36).substr(2, 9),
            userId,
            userName,
            status: 'active',
            messages: [],
            updatedAt: new Date().toISOString()
          };
          return { chats: [...s.chats, newChat] };
        });
      },

      sendMessage: (chatId, text, sender) => {
        const newMessage = {
          id: Math.random().toString(36).substr(2, 9),
          sender,
          text,
          time: new Date().toISOString()
        };
        set(s => ({
          chats: s.chats.map(c => c.id === chatId ? { ...c, messages: [...c.messages, newMessage], updatedAt: new Date().toISOString() } : c)
        }));
      },

      closeChat: (chatId) => set(s => ({ chats: s.chats.map(c => c.id === chatId ? { ...c, status: 'closed', updatedAt: new Date().toISOString() } : c) })),

      clearChat: (chatId) => set(s => ({ chats: s.chats.filter(c => c.id !== chatId) })),

      rateChat: (chatId, rating) => set(s => ({ chats: s.chats.map(c => c.id === chatId ? { ...c, rating, updatedAt: new Date().toISOString() } : c) })),

      addLiveMessage: (text, user, guestName, simulatedIP) => {
        // AI Guard / Auto-Moderation (Profanity Filter)
        const badWords = ["budall", "kreten", "idiot", "kopil", "mut", "pshtjell", "m.u.t", "trap", "qen", "pisllek", "ndyresire", "hajdut", "kriminel", "robt"];
        let moderatedText = text;
        const lowercaseText = text.toLowerCase();
        
        let isSpam = false;
        badWords.forEach(word => {
          if (lowercaseText.includes(word)) {
            const regex = new RegExp(`\\b${word}\\b`, 'gi');
            moderatedText = moderatedText.replace(regex, '***');
            if (moderatedText === text) {
              const substringRegex = new RegExp(word, 'gi');
              moderatedText = moderatedText.replace(substringRegex, '***');
            }
          }
        });

        // Block entire message if too many bad words
        if ((moderatedText.match(/\*\*\*/g) || []).length >= 2) {
           isSpam = true;
        }

        if (isSpam) {
           void reportStoreFailure('Mesazhi u bllokua nga AI Guard për shkak të gjuhës së papërshtatshme!', new Error('AI_GUARD_BLOCKED'));
           return;
        }

        const newMessage: LiveMessage = {
          id: Math.random().toString(36).substr(2, 9),
          userId: user ? user.id : 'guest',
          userName: user ? user.name : (guestName || 'Anonim'),
          text: moderatedText,
          createdAt: new Date().toISOString(),
          ip: simulatedIP
        };
        set(s => ({ liveMessages: [...s.liveMessages, newMessage].slice(-100) })); // Keep last 100
      },

      addNotification: (notification) => {
        const newNotification: AppNotification = {
          ...notification,
          id: Math.random().toString(36).substr(2, 9),
          createdAt: new Date().toISOString(),
          isRead: false
        };
        set(s => ({ notifications: [newNotification, ...s.notifications] }));
      },

      markNotificationAsRead: (id) => {
        set(s => ({
          notifications: s.notifications.map(n => n.id === id ? { ...n, isRead: true } : n)
        }));
      },

      deleteNotification: (id) => {
        set(s => ({
          notifications: s.notifications.filter(n => n.id !== id)
        }));
      },

      banIP: (ip) => set(s => ({
        bannedIPs: [...s.bannedIPs, ip].filter((v, i, a) => a.indexOf(v) === i)
      })),

      addAuditLog: async (action, status, details) => {
        const state = get();
        const user = state.currentUser;
        const newLog: AuditLog = {
          id: Math.random().toString(36).substr(2, 9),
          action,
          status,
          details,
          userId: user?.id || 'system',
          userEmail: user?.email || 'System',
          // Captured here, from the live session, rather than reconstructed by
          // the monitoring view. Both fields are what let an administrator ask
          // "what did this agent do in Prizren last week" and get an answer.
          userName: user?.name || 'System',
          municipality: normalizeScope(state.userMunicipality),
          ip: '127.0.0.1', // Mock IP
          createdAt: new Date().toISOString()
        };

        // Staff actions are recorded by the server, which stamps the real identity
        // from the verified token. Other visitors keep a local-only log, exactly as
        // before (the Firestore rule never let them write one).
        if (user && canAccessAdmin(user)) {
          void (async () => {
            try {
              const { authHeaders } = await import('./apiAuth');
              await fetch('/api/v1/audit', {
                method: 'POST',
                headers: await authHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify({ action, status, details, municipality: newLog.municipality }),
              });
            } catch (e) {
              console.warn('Audit log sync bypass', e);
            }
          })();
        }

        set(state => {
          return { auditLogs: [newLog, ...(state.auditLogs || [])].slice(0, 500) }; // Keep last 500 logs
        });
      }
    }),
    {
      name: 'civic-platform-prefs-v4',
      // Persist ONLY small non-sensitive client preferences. Persisting currentUser,
      // auditLogs, users, adSense keys, or report/donation collections leaked PII to
      // localStorage, let anyone edit a staff role in DevTools, and risked 5 MB quota errors.
      partialize: (state) => ({
        userMunicipality: state.userMunicipality,
        hasChosenMunicipality: state.hasChosenMunicipality,
      }),
    }
  )
);
