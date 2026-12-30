import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Bell,
  Bookmark,
  CheckCheck,
  Compass,
  ExternalLink,
  FolderTree,
  Image as ImageIcon,
  LogOut,
  Megaphone,
  Pause,
  Play,
  Plus,
  Search,
  Settings,
  Users,
  UserPlus,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { KOSOVO_MUNICIPALITIES } from '../../lib/constants';
import { useStore } from '../../lib/store';
import {
  AD_FORMAT_LABELS,
  DEBATI_CATEGORIES,
  fetchDebatiFeed,
  fetchMyDebatiCampaigns,
  searchDebatiAll,
  setFollowUser,
  submitDebatiCampaign,
  toggleMyCampaignState,
  type DebatiCampaign,
  type DebatiCivicDebate,
  type DebatiEvent,
  type DebatiGroup,
  type DebatiIdentity,
  type DebatiPerson,
  type DebatiPost,
} from '../../lib/debati/debatiClient';
import { DebatiAvatar, DebatiVerifiedTick, formatRelativeSq, SponsoredTag } from './DebatiBadge';

interface Props {
  view: 'explore' | 'notifications' | 'ads' | 'profile';
  identity: DebatiIdentity | null;
  targetProfileUid?: string | null;
  people: DebatiPerson[];
  followedIds: string[];
  groups: DebatiGroup[];
  globalQuery?: string;
  adsEnabled: boolean;
  onToggleFollow: (uid: string, next: boolean) => void;
  onOpenGroup: (groupId: string) => void;
  onOpenSettings?: () => void;
  onLogout?: () => Promise<void>;
  onRequireAuth: () => void;
}

export function DebatiExploreAdsProfileModule({
  view,
  identity,
  targetProfileUid,
  people,
  followedIds,
  groups,
  globalQuery = '',
  adsEnabled,
  onToggleFollow,
  onOpenGroup,
  onOpenSettings,
  onLogout,
  onRequireAuth,
}: Props) {
  // Explore & Global Search state
  const [searchInput, setSearchInput] = useState(globalQuery);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('debati_recent_searches') || '[]');
    } catch {
      return [];
    }
  });
  const [muniFilter, setMuniFilter] = useState('Gjithë Kosova');
  const [catFilter, setCatFilter] = useState('');
  const [explorePosts, setExplorePosts] = useState<DebatiPost[]>([]);
  const [searchResults, setSearchResults] = useState<{
    posts: DebatiPost[];
    groups: DebatiGroup[];
    debates: DebatiCivicDebate[];
    events: DebatiEvent[];
  } | null>(null);

  // Advertiser Studio state
  const [myCampaigns, setMyCampaigns] = useState<DebatiCampaign[]>([]);
  const [adFormOpen, setAdFormOpen] = useState(false);
  const [businessName, setBusinessName] = useState(identity?.name || '');
  const [headline, setHeadline] = useState('');
  const [adDesc, setAdDesc] = useState('');
  const [destUrl, setDestUrl] = useState('https://');
  const [adFormat, setAdFormat] = useState('sponsored_post');
  const [adObjective, setAdObjective] = useState('Vizita në faqe');
  const [adMuni, setAdMuni] = useState('Gjithë Kosova');
  const [adBudget, setAdBudget] = useState(50);
  const [adStart, setAdStart] = useState(new Date().toISOString().slice(0, 10));
  const [adEnd, setAdEnd] = useState('');
  const [adMedia, setAdMedia] = useState<File | null>(null);
  const [submittingAd, setSubmittingAd] = useState(false);

  // Social Profile state
  const [profilePosts, setProfilePosts] = useState<DebatiPost[]>([]);
  const [profileTab, setProfileTab] = useState<'posts' | 'media' | 'groups' | 'about'>('posts');
  const [followingModalOpen, setFollowingModalOpen] = useState(false);

  const notifications = useStore((s) => s.notifications);
  const markNotificationAsRead = useStore((s) => s.markNotificationAsRead);
  const [notifScope, setNotifScope] = useState<'debati' | 'all'>('debati');
  const markAllNotificationsAsRead = () => {
    notifications.forEach((n) => {
      if (!n.isRead) markNotificationAsRead(n.id);
    });
  };

  useEffect(() => {
    setSearchInput(globalQuery);
  }, [globalQuery]);

  useEffect(() => {
    if (view !== 'explore') return;
    if (searchInput.trim().length >= 2) {
      void searchDebatiAll(searchInput.trim()).then(setSearchResults);
    } else {
      setSearchResults(null);
      void fetchDebatiFeed({
        filter: 'popular',
        municipality: muniFilter,
        category: catFilter,
      }).then(setExplorePosts);
    }
  }, [view, searchInput, muniFilter, catFilter]);

  useEffect(() => {
    if (view === 'ads' && identity) {
      void fetchMyDebatiCampaigns().then(setMyCampaigns);
    }
  }, [view, identity]);

  const activeProfileUid = targetProfileUid || identity?.uid || null;
  useEffect(() => {
    if (view === 'profile' && activeProfileUid) {
      void fetchDebatiFeed({ authorId: activeProfileUid, filter: 'latest' }).then(setProfilePosts);
    }
  }, [view, activeProfileUid]);

  /* ── 1. NOTIFICATIONS CENTER (Isolated Debati Social vs All Zëri) ── */
  if (view === 'notifications') {
    const socialNotifications = notifications.filter(
      (n) =>
        (n as unknown as { channel?: string }).channel === 'forum' ||
        String(n.link ?? '').startsWith('/debati') ||
        String(n.link ?? '').startsWith('/forum'),
    );
    const visibleNotifs = notifScope === 'debati' ? socialNotifications : notifications;

    return (
      <div className="space-y-4">
        <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell className="h-5 w-5 text-blue-600" />
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">Qendra e Njoftimeve</h2>
                <p className="text-xs text-slate-500">Pëlqime, komente, ndjekës të rinj, ftesa grupesh dhe vendime moderimi.</p>
              </div>
            </div>
            {visibleNotifs.length > 0 && (
              <button
                type="button"
                onClick={() => markAllNotificationsAsRead()}
                className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
              >
                <CheckCheck className="h-3.5 w-3.5" /> Shëno të gjitha të lexuara
              </button>
            )}
          </div>

          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setNotifScope('debati')}
              className={`rounded-lg px-3 py-1 font-semibold ${
                notifScope === 'debati' ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white' : 'text-slate-500'
              }`}
            >
              Debati Social ({socialNotifications.length})
            </button>
            <button
              type="button"
              onClick={() => setNotifScope('all')}
              className={`rounded-lg px-3 py-1 font-semibold ${
                notifScope === 'all' ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white' : 'text-slate-500'
              }`}
            >
              Të gjitha (Zëri + Debati)
            </button>
          </div>
        </div>

        {visibleNotifs.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
            Nuk keni njoftime të reja në Debatin Qytetar për momentin.
          </div>
        ) : (
          <div className="space-y-2">
            {visibleNotifs.slice(0, 50).map((n) => (
              <div
                key={n.id}
                onClick={() => markNotificationAsRead(n.id)}
                className={`cursor-pointer rounded-2xl border p-3.5 text-xs transition ${
                  n.isRead
                    ? 'border-slate-200/70 bg-white dark:border-slate-800 dark:bg-slate-900'
                    : 'border-blue-200 bg-blue-50/40 dark:border-blue-500/30 dark:bg-blue-500/10'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900 dark:text-white">{n.title}</span>
                  <span className="text-[11px] text-slate-400">{formatRelativeSq(n.createdAt)}</span>
                </div>
                <p className="mt-1 text-slate-600 dark:text-slate-300">{n.message}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  /* ── 2. DEBATI ADS — SELF-SERVE ADVERTISER STUDIO ── */
  if (view === 'ads') {
    if (!adsEnabled) {
      return (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
          Moduli i reklamave të Debatit është çaktivizuar aktualisht.
        </div>
      );
    }

    const handleCreateAd = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!identity) return onRequireAuth();
      setSubmittingAd(true);
      try {
        await submitDebatiCampaign({
          businessName: businessName.trim() || identity.name,
          headline: headline.trim(),
          description: adDesc.trim(),
          destinationUrl: destUrl.trim(),
          format: adFormat,
          objective: adObjective,
          municipality: adMuni,
          budgetEur: Number(adBudget) || 50,
          startDate: adStart,
          endDate: adEnd,
          mediaFile: adMedia,
        });
        toast.success('Fushata u dërgua për shqyrtim dhe miratim te Admin Debati.');
        setAdFormOpen(false);
        setHeadline('');
        setAdDesc('');
        setAdMedia(null);
        setMyCampaigns(await fetchMyDebatiCampaigns());
      } catch (err) {
        toast.error((err as Error)?.message || 'Dërgimi i fushatës dështoi.');
      } finally {
        setSubmittingAd(false);
      }
    };

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div>
            <div className="flex items-center gap-2">
              <Megaphone className="h-5 w-5 text-blue-600" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Debati Ads · Paneli i Reklamuesve</h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Promovim vendas (Native Ads) me etiketim të qartë &ldquo;Sponsorizuar · Reklamë&rdquo;, targetim gjeografik sipas komunës dhe statistika reale.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!identity) return onRequireAuth();
              setAdFormOpen((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" /> Fushatë e Re
          </button>
        </div>

        {adFormOpen && (
          <form
            onSubmit={handleCreateAd}
            className="space-y-3 rounded-2xl border border-blue-200 bg-white p-5 text-xs shadow-xs dark:border-blue-500/30 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Krijo Fushatë Reklamuese</h3>
              <SponsoredTag />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="font-semibold">Emri i Biznesit / Organizatës</label>
                <input
                  type="text"
                  required
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="font-semibold">Formati i Reklamës</label>
                <select
                  value={adFormat}
                  onChange={(e) => setAdFormat(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                >
                  {Object.entries(AD_FORMAT_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>{lbl}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="font-semibold">Titulli Kryesor</label>
              <input
                type="text"
                required
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                placeholder="Mesazhi i qartë i ofertës ose shërbimit..."
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="font-semibold">Përshkrimi</label>
              <textarea
                value={adDesc}
                onChange={(e) => setAdDesc(e.target.value)}
                rows={2}
                className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="font-semibold">Lidhja e Destinacionit</label>
                <input
                  type="url"
                  required
                  value={destUrl}
                  onChange={(e) => setDestUrl(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="font-semibold">Mbulimi Gjeografik</label>
                <select
                  value={adMuni}
                  onChange={(e) => setAdMuni(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="Gjithë Kosova">Gjithë Kosova (38 Komuna)</option>
                  {KOSOVO_MUNICIPALITIES.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-semibold">Buxheti (EUR)</label>
                <input
                  type="number"
                  min={10}
                  max={50000}
                  value={adBudget}
                  onChange={(e) => setAdBudget(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="font-semibold">Objektivi</label>
                <select
                  value={adObjective}
                  onChange={(e) => setAdObjective(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="Vizita në faqe">Vizita në faqe</option>
                  <option value="Vetëdijesim lokal">Vetëdijesim lokal</option>
                  <option value="Pjesëmarrje në ngjarje">Pjesëmarrje në ngjarje</option>
                </select>
              </div>
              <div>
                <label className="font-semibold">Data e Fillimit</label>
                <input
                  type="date"
                  value={adStart}
                  onChange={(e) => setAdStart(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="font-semibold">Data e Përfundimit</label>
                <input
                  type="date"
                  value={adEnd}
                  onChange={(e) => setAdEnd(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>

            <div>
              <label className="font-semibold">Imazhi ose Videoja e Fushatës</label>
              <input
                type="file"
                accept="image/*,video/*"
                onChange={(e) => setAdMedia(e.target.files?.[0] ?? null)}
                className="mt-1 block w-full text-xs"
              />
            </div>

            {/* Live Ad Preview Card (Meta / X Ads Studio Style) */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-700 dark:bg-slate-950/70">
              <div className="mb-2 flex items-center justify-between text-[11px] font-bold text-slate-500">
                <span>Parapamje Live në Rrjedhën e Debatit</span>
                <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-500/15 dark:text-sky-300">
                  {AD_FORMAT_LABELS[adFormat] || adFormat}
                </span>
              </div>
              <div className="rounded-xl border border-slate-200/90 bg-white p-3 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      {businessName.trim() || identity?.name || 'Emri i Biznesit'}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {adMuni} · {adObjective}
                    </div>
                  </div>
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                    Sponsorizuar · Reklamë
                  </span>
                </div>
                <div className="mt-2 text-sm font-bold text-slate-900 dark:text-white">
                  {headline.trim() || 'Titulli kryesor i ofertës ose shërbimit tuaj'}
                </div>
                {adDesc.trim() && (
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{adDesc.trim()}</p>
                )}
                {adMedia && (
                  <div className="mt-2 overflow-hidden rounded-lg border border-slate-100 bg-slate-950 dark:border-slate-800">
                    {adMedia.type.startsWith('video/') ? (
                      <div className="flex h-32 items-center justify-center text-[11px] font-medium text-slate-300">
                        Video e bashkëngjitur: {adMedia.name}
                      </div>
                    ) : (
                      <img
                        src={URL.createObjectURL(adMedia)}
                        alt="Parapamje e reklamës"
                        className="max-h-44 w-full object-cover"
                      />
                    )}
                  </div>
                )}
                <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px] dark:border-slate-800">
                  <span className="truncate text-slate-400">{destUrl || 'https://...'}</span>
                  <span className="shrink-0 rounded-lg bg-blue-600 px-2.5 py-1 font-semibold text-white">
                    Mëso më shumë →
                  </span>
                </div>
              </div>
              <p className="mt-2 text-[10px] text-slate-500">
                Algoritmi i renditjes përdor vetëm mbulimin gjeografik ({adMuni}), cilësinë e ndërveprimit (CTR), ritmin e buxhetit ({adBudget} €) dhe kufirin e frekuencës — pa përdorur të dhëna sensitive personale.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAdFormOpen(false)} className="px-3 py-1.5">
                Anulo
              </button>
              <button
                type="submit"
                disabled={submittingAd}
                className="rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {submittingAd ? 'Duke dërguar...' : 'Dërgo për Miratim'}
              </button>
            </div>
          </form>
        )}

        {/* Advertiser Campaigns & Real Non-Fabricated Analytics */}
        <div className="space-y-3">
          {myCampaigns.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              Nuk keni ende asnjë fushatë aktive ose në pritje. Çdo fushatë shqyrtohet nga Admin Debati para shfaqjes publike.
            </div>
          ) : (
            myCampaigns.map((c) => {
              const imps = Number(c.impressions) || 0;
              const clicks = Number(c.clicks) || 0;
              const ctr = imps > 0 ? ((clicks / imps) * 100).toFixed(2) : '0.00';
              return (
                <div
                  key={c.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-slate-900 dark:text-white">{c.headline}</span>
                      <span className="ml-2 text-slate-400">({AD_FORMAT_LABELS[c.format] || c.format})</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        Statusi: {c.status}
                      </span>
                      {(c.status === 'active' || c.status === 'paused') && (
                        <button
                          type="button"
                          onClick={async () => {
                            const next = c.status === 'active' ? 'pause' : 'resume';
                            await toggleMyCampaignState(c.id, next);
                            setMyCampaigns(await fetchMyDebatiCampaigns());
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold hover:bg-slate-50 dark:border-slate-700"
                        >
                          {c.status === 'active' ? <><Pause className="h-3 w-3" /> Ndalo</> : <><Play className="h-3 w-3" /> Vazhdo</>}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
                    <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-950/60">
                      <div className="text-[10px] text-slate-400">Shfaqje (Impressions)</div>
                      <div className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">{imps}</div>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-950/60">
                      <div className="text-[10px] text-slate-400">Arritje Unike</div>
                      <div className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">{c.uniqueReach || 0}</div>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-950/60">
                      <div className="text-[10px] text-slate-400">Klikime</div>
                      <div className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">{clicks}</div>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-950/60">
                      <div className="text-[10px] text-slate-400">CTR</div>
                      <div className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">{ctr}%</div>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-950/60">
                      <div className="text-[10px] text-slate-400">Buxheti</div>
                      <div className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">{c.budgetEur} €</div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  /* ── 3. UNIFIED CITIZEN SOCIAL PROFILE ── */
  if (view === 'profile') {
    const isSelf = !targetProfileUid || targetProfileUid === identity?.uid;
    const targetPerson = !isSelf ? people.find((p) => p.id === targetProfileUid) : null;
    const displayName = isSelf ? identity?.name || 'Mysafir' : targetPerson?.name || 'Qytetar';
    const displayAvatar = isSelf ? identity?.avatar : targetPerson?.avatar;
    const displayVerified = isSelf ? Boolean(identity?.isVerified) : Boolean(targetPerson?.isVerified);
    const displayMunicipality = isSelf ? identity?.municipality || 'Kosovë' : 'Kosovë';
    const followersCount = isSelf
      ? people.filter((p) => p.followingIds.includes(identity?.uid ?? '')).length
      : targetPerson?.followers ?? 0;
    const mediaPosts = profilePosts.filter((p) => (p.mediaUrls?.length || 0) > 0 || Boolean(p.videoUrl));
    const followedPeople = people.filter((p) => followedIds.includes(p.id));

    return (
      <div className="space-y-4">
        {/* Profile Header Card — Modern Instagram / X Layout */}
        <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="relative h-40 bg-gradient-to-r from-[#071426] via-[#0f2952] to-[#1a3f7a]">
            <div className="absolute right-3.5 top-3.5 flex items-center gap-2">
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 rounded-xl bg-black/45 px-3 py-1.5 text-[11px] font-bold text-white backdrop-blur-sm transition hover:bg-black/65"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Kthehu në Platformë
              </Link>
              {isSelf && onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-black/45 px-3 py-1.5 text-[11px] font-bold text-white backdrop-blur-sm transition hover:bg-black/65"
                >
                  <Settings className="h-3.5 w-3.5" /> Cilësimet
                </button>
              )}
            </div>
          </div>

          <div className="px-5 pb-5 sm:px-6">
            <div className="-mt-12 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="w-fit rounded-full bg-white p-1.5 shadow-md ring-2 ring-blue-600/20 dark:bg-slate-900">
                <DebatiAvatar name={displayName} src={displayAvatar} size="xl" />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isSelf ? (
                  <>
                    {onOpenSettings && (
                      <button
                        type="button"
                        onClick={onOpenSettings}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700"
                      >
                        <Settings className="h-3.5 w-3.5" /> Ndrysho Profilin &amp; Privatësinë
                      </button>
                    )}
                    <Link
                      to="/profili"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> Verifikimi ✓
                    </Link>
                    {identity && onLogout && (
                      <button
                        type="button"
                        onClick={() => void onLogout()}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                      >
                        <LogOut className="h-3.5 w-3.5" /> Dil
                      </button>
                    )}
                  </>
                ) : (
                  targetProfileUid && (
                    <button
                      type="button"
                      onClick={async () => {
                        if (!identity) return onRequireAuth();
                        const currently = followedIds.includes(targetProfileUid);
                        await setFollowUser(targetProfileUid, !currently);
                        onToggleFollow(targetProfileUid, !currently);
                      }}
                      className="rounded-xl bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      {followedIds.includes(targetProfileUid) ? 'Duke ndjekur ✓' : 'Ndiq Qytetarin'}
                    </button>
                  )
                )}
              </div>
            </div>

            <div className="mt-3">
              <div className="flex items-center gap-1.5">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">{displayName}</h2>
                {displayVerified && <DebatiVerifiedTick size={18} />}
              </div>
              <div className="text-xs text-slate-400">
                {isSelf && identity ? `@${identity.username} · ` : ''}
                {displayMunicipality} · Identitet i Unifikuar Zëri i Qytetarëve
              </div>
              {isSelf && identity?.bio && (
                <p className="mt-2 max-w-xl text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {identity.bio}
                </p>
              )}

              {/* Clickable Social Metrics */}
              <div className="mt-3.5 flex flex-wrap gap-5 text-xs text-slate-600 dark:text-slate-300">
                <button type="button" onClick={() => setProfileTab('posts')} className="hover:underline">
                  <strong className="text-slate-900 dark:text-white">{profilePosts.length}</strong> postime
                </button>
                <span>
                  <strong className="text-slate-900 dark:text-white">{followersCount}</strong> ndjekës
                </span>
                <button
                  type="button"
                  onClick={() => setFollowingModalOpen(true)}
                  className="hover:underline"
                >
                  <strong className="text-slate-900 dark:text-white">{followedIds.length}</strong> duke ndjekur
                </button>
                <button type="button" onClick={() => setProfileTab('groups')} className="hover:underline">
                  <strong className="text-slate-900 dark:text-white">{groups.length}</strong> komunitete
                </button>
              </div>
            </div>
          </div>

          {/* Profile Navigation Tabs */}
          <div className="flex overflow-x-auto border-t border-slate-100 px-3 dark:border-slate-800">
            {[
              { id: 'posts' as const, label: `Postimet (${profilePosts.length})` },
              { id: 'media' as const, label: `Media (${mediaPosts.length})` },
              { id: 'groups' as const, label: `Komunitetet (${groups.length})` },
              { id: 'about' as const, label: 'Rreth Meje' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setProfileTab(t.id)}
                className={`shrink-0 border-b-2 px-4 py-3 text-xs font-bold transition ${
                  profileTab === t.id
                    ? 'border-blue-600 text-blue-600 dark:border-sky-400 dark:text-sky-400'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* TAB 1: POSTS */}
        {profileTab === 'posts' && (
          <div className="space-y-3">
            {profilePosts.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                Nuk ka ende postime publike në këtë profil.
              </div>
            ) : (
              profilePosts.map((p) => (
                <div key={p.id} className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>{p.municipality} · {p.category}</span>
                    <span>{formatRelativeSq(p.createdAtMs)}</span>
                  </div>
                  <p className="mt-1.5 whitespace-pre-wrap text-sm text-slate-800 dark:text-slate-100">{p.content}</p>
                  {p.mediaUrls?.length ? (
                    <img
                      src={p.mediaUrls[0]}
                      alt="Media e postimit"
                      className="mt-2.5 max-h-72 w-full rounded-xl object-cover"
                    />
                  ) : null}
                  <div className="mt-2.5 flex items-center gap-4 text-[11px] text-slate-500">
                    <span>{p.likes?.length || 0} pëlqime</span>
                    <span>{p.comments?.length || 0} komente</span>
                    <span>{p.reposts?.length || 0} rishpërndarje</span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB 2: MEDIA GRID */}
        {profileTab === 'media' && (
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            {mediaPosts.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                <ImageIcon className="mx-auto h-7 w-7 text-slate-300" />
                <p className="mt-2">Nuk ka ende foto ose video të publikuara.</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {mediaPosts.map((p) => (
                  <div key={p.id} className="aspect-square overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-800">
                    {p.mediaUrls?.[0] ? (
                      <img src={p.mediaUrls[0]} alt="Media" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full items-center justify-center p-2 text-center text-[11px] text-slate-500">
                        Video e publikuar
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: GROUPS */}
        {profileTab === 'groups' && (
          <div className="grid gap-3 sm:grid-cols-2">
            {groups.length === 0 ? (
              <div className="col-span-full rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                Nuk jeni anëtarësuar ende në asnjë komunitet.
              </div>
            ) : (
              groups.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => onOpenGroup(g.id)}
                  className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 text-left transition hover:border-blue-400 dark:border-slate-800 dark:bg-slate-900"
                >
                  <FolderTree className="h-5 w-5 shrink-0 text-blue-600" />
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold text-slate-900 dark:text-white">{g.name}</div>
                    <div className="text-[11px] text-slate-500">{g.membersCount} anëtarë · {g.municipality}</div>
                  </div>
                </button>
              ))
            )}
          </div>
        )}

        {/* TAB 4: ABOUT */}
        {profileTab === 'about' && (
          <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-5 text-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="font-bold text-slate-900 dark:text-white">Informacioni i Identitetit të Unifikuar</div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                <div className="text-[10px] text-slate-400">Komuna</div>
                <div className="mt-0.5 font-semibold text-slate-800 dark:text-slate-100">{displayMunicipality}</div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                <div className="text-[10px] text-slate-400">Verifikimi Zyrtar</div>
                <div className="mt-0.5 font-semibold text-slate-800 dark:text-slate-100">
                  {displayVerified ? 'Llogari e Verifikuar ✓' : 'Llogari Qytetare Standarde'}
                </div>
              </div>
            </div>
            {isSelf && onOpenSettings && (
              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700"
                >
                  <Settings className="h-3.5 w-3.5" /> Hap Qendrën e Cilësimeve (Privatësia, Njoftimet, Ankesat)
                </button>
                <Link
                  to="/profili"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                >
                  <Bookmark className="h-3.5 w-3.5" /> Profili Qendror Zëri
                </Link>
              </div>
            )}
          </div>
        )}

        {/* Following List Modal */}
        {followingModalOpen && (
          <div
            onClick={() => setFollowingModalOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="max-h-[75vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Duke Ndjekur ({followedIds.length})
                </h3>
                <button type="button" onClick={() => setFollowingModalOpen(false)}>
                  <X className="h-4 w-4 text-slate-400" />
                </button>
              </div>
              <div className="mt-3 space-y-2">
                {followedPeople.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-400">Nuk po ndiqni ende asnjë qytetar.</p>
                ) : (
                  followedPeople.map((p) => (
                    <div key={p.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 p-2.5 text-xs dark:border-slate-800">
                      <div className="flex items-center gap-2 min-w-0">
                        <DebatiAvatar name={p.name} src={p.avatar} size="sm" />
                        <span className="truncate font-bold text-slate-900 dark:text-white">{p.name}</span>
                        {p.isVerified && <DebatiVerifiedTick size={13} />}
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await setFollowUser(p.id, false);
                          onToggleFollow(p.id, false);
                        }}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700"
                      >
                        Hiq ndjekjen
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  /* ── 4. EXPLORE & GLOBAL SEARCH ── */
  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <Compass className="h-5 w-5 text-blue-600" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Eksploro & Kërkimi Global</h2>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && searchInput.trim().length >= 2) {
                const term = searchInput.trim();
                const next = [term, ...recentSearches.filter((t) => t !== term)].slice(0, 6);
                setRecentSearches(next);
                try {
                  localStorage.setItem('debati_recent_searches', JSON.stringify(next));
                } catch {
                  // ignore
                }
              }
            }}
            placeholder="Kërko qytetarë, postime, grupe, debate, #etiketa ose ngjarje..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-xs focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        {recentSearches.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="font-semibold text-slate-400">Të fundit:</span>
            {recentSearches.map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => setSearchInput(term)}
                className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-medium text-slate-700 hover:border-blue-400 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {term}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setRecentSearches([]);
                try {
                  localStorage.removeItem('debati_recent_searches');
                } catch {
                  // ignore
                }
              }}
              className="ml-1 text-slate-400 hover:text-rose-500"
            >
              Pastro
            </button>
          </div>
        )}

        <div className="flex flex-wrap gap-2 text-xs">
          <select
            value={muniFilter}
            onChange={(e) => setMuniFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="Gjithë Kosova">Gjithë Kosova</option>
            {KOSOVO_MUNICIPALITIES.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>

          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="">Të gjitha kategoritë</option>
            {DEBATI_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
      </div>

      {searchResults ? (
        <div className="space-y-4">
          {searchResults.groups.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-xs font-bold uppercase text-slate-400">Grupe ({searchResults.groups.length})</h3>
              <div className="mt-2 space-y-2">
                {searchResults.groups.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => onOpenGroup(g.id)}
                    className="block w-full rounded-xl bg-slate-50 p-2.5 text-left text-xs hover:bg-blue-50 dark:bg-slate-950"
                  >
                    <div className="font-bold text-slate-900 dark:text-white">{g.name}</div>
                    <div className="text-slate-500">{g.municipality} · {g.membersCount} anëtarë</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-xs font-bold uppercase text-slate-400">
              Postime & Diskutime ({searchResults.posts.length + searchResults.debates.length})
            </h3>
            <div className="mt-2 space-y-2">
              {searchResults.debates.map((d) => (
                <div key={d.id} className="rounded-xl border border-blue-100 bg-blue-50/40 p-2.5 text-xs dark:border-blue-500/20 dark:bg-blue-500/10">
                  <span className="font-bold text-blue-700 dark:text-blue-300">Debat: {d.question}</span>
                </div>
              ))}
              {searchResults.posts.map((p) => (
                <div key={p.id} className="rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-950">
                  <div className="font-bold text-slate-900 dark:text-white">{p.authorName}</div>
                  <p className="mt-1 text-slate-600 dark:text-slate-300">{p.content}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Recommended Citizens Directory */}
          {people.length > 0 && (
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                <Users className="h-4 w-4 text-blue-600" /> Qytetarë Aktivë në Rrjet
              </div>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                {people
                  .filter((p) => p.id !== identity?.uid)
                  .slice(0, 8)
                  .map((p) => {
                    const isFollowing = followedIds.includes(p.id);
                    return (
                      <div
                        key={p.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 p-2.5 text-xs dark:border-slate-800"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <DebatiAvatar name={p.name} src={p.avatar} size="sm" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1 truncate font-bold text-slate-900 dark:text-white">
                              {p.name}
                              {p.isVerified && <DebatiVerifiedTick size={13} />}
                            </div>
                            <span className="text-[11px] text-slate-400">{p.followers} ndjekës</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!identity) return onRequireAuth();
                            await setFollowUser(p.id, !isFollowing);
                            onToggleFollow(p.id, !isFollowing);
                          }}
                          className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                            isFollowing
                              ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                              : 'bg-blue-600 text-white hover:bg-blue-700'
                          }`}
                        >
                          <UserPlus className="h-3 w-3" />
                          {isFollowing ? 'Ndjekur' : 'Ndiq'}
                        </button>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {/* Popular Discussions */}
          <div className="space-y-2.5">
            <h3 className="px-1 text-xs font-bold uppercase tracking-wider text-slate-400">Diskutimet më me Peshë</h3>
            {explorePosts.map((p) => (
              <div key={p.id} className="rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                  <span>{p.authorName}</span>
                  {p.authorVerified && <DebatiVerifiedTick size={13} />}
                  <span className="font-normal text-slate-400">· {p.municipality} · {p.category}</span>
                </div>
                <p className="mt-1.5 text-sm text-slate-800 dark:text-slate-100">{p.content}</p>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
