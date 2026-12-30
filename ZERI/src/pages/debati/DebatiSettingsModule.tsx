import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Bell,
  Camera,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileCheck2,
  Globe,
  Lock,
  LogOut,
  Moon,
  Palette,
  Scale,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sun,
  User as UserIcon,
  UserX,
} from 'lucide-react';
import { collection, getDocs, doc, updateDoc } from 'firebase/firestore';
import toast from 'react-hot-toast';
import { KOSOVO_MUNICIPALITIES } from '../../lib/constants';
import { db, uploadFileToStorage } from '../../lib/firebase';
import { useLanguage } from '../../lib/LanguageContext';
import { useThemePreference } from '../../lib/themePreference';
import { setDmPrivacy, unblockUser, type DmPrivacy } from '../../lib/directMessagesApi';
import {
  submitModerationAppeal,
  updateDebatiSocialProfile,
  type DebatiAdminRole,
  type DebatiIdentity,
  type DebatiPerson,
} from '../../lib/debati/debatiClient';
import { DebatiAvatar, DebatiVerifiedTick } from './DebatiBadge';

type SettingsSection =
  | 'account'
  | 'privacy'
  | 'notifications'
  | 'appearance'
  | 'moderation'
  | 'ecosystem';

interface NotificationPrefs {
  likes: boolean;
  comments: boolean;
  followers: boolean;
  messages: boolean;
  groups: boolean;
  debates: boolean;
  system: boolean;
}

interface MediaPrefs {
  autoplayReels: 'always' | 'wifi' | 'never';
  dataSaver: boolean;
  showOnlineStatus: boolean;
  whoCanComment: 'everyone' | 'followers';
}

const DEFAULT_NOTIF_PREFS: NotificationPrefs = {
  likes: true,
  comments: true,
  followers: true,
  messages: true,
  groups: true,
  debates: true,
  system: true,
};

const DEFAULT_MEDIA_PREFS: MediaPrefs = {
  autoplayReels: 'always',
  dataSaver: false,
  showOnlineStatus: true,
  whoCanComment: 'everyone',
};

interface Props {
  identity: DebatiIdentity | null;
  adminRole: DebatiAdminRole | null;
  people: DebatiPerson[];
  onOpenAdmin: () => void;
  onOpenPolicies: () => void;
  onLogout: () => Promise<void>;
  onRequireAuth: () => void;
  onProfileUpdated?: (patch: Partial<DebatiIdentity>) => void;
}

export function DebatiSettingsModule({
  identity,
  adminRole,
  people,
  onOpenAdmin,
  onOpenPolicies,
  onLogout,
  onRequireAuth,
  onProfileUpdated,
}: Props) {
  const { language, setLanguage } = useLanguage();
  const { isDark, toggleTheme } = useThemePreference();

  const [tab, setTab] = useState<SettingsSection>('account');

  // Account editing state
  const [bio, setBio] = useState(identity?.bio || '');
  const [municipality, setMunicipality] = useState(identity?.municipality || 'Prishtinë');
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [savingAccount, setSavingAccount] = useState(false);

  // Privacy state
  const [isPrivate, setIsPrivate] = useState(false);
  const [allowMentions, setAllowMentions] = useState(true);
  const [storyVisibility, setStoryVisibility] = useState<'public' | 'followers'>('public');
  const [dmPrivacy, setDmPrivacyState] = useState<DmPrivacy>('everyone');
  const [blockedIds, setBlockedIds] = useState<string[]>([]);
  const [savingPrivacy, setSavingPrivacy] = useState(false);

  // Notification & Media prefs (persisted per user in localStorage)
  const prefsKey = `debati_prefs_${identity?.uid ?? 'guest'}`;
  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(`${prefsKey}_notif`) || 'null');
      return saved ? { ...DEFAULT_NOTIF_PREFS, ...saved } : DEFAULT_NOTIF_PREFS;
    } catch {
      return DEFAULT_NOTIF_PREFS;
    }
  });
  const [mediaPrefs, setMediaPrefs] = useState<MediaPrefs>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(`${prefsKey}_media`) || 'null');
      return saved ? { ...DEFAULT_MEDIA_PREFS, ...saved } : DEFAULT_MEDIA_PREFS;
    } catch {
      return DEFAULT_MEDIA_PREFS;
    }
  });

  // Moderation appeal state
  const [appealTarget, setAppealTarget] = useState('account');
  const [appealReason, setAppealReason] = useState('');
  const [sendingAppeal, setSendingAppeal] = useState(false);

  // Load blocked users list from Firestore if signed in
  useEffect(() => {
    if (!identity) return;
    let alive = true;
    void getDocs(collection(db, 'users', identity.uid, 'blocks'))
      .then((snap) => {
        if (alive) setBlockedIds(snap.docs.map((d) => d.id));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [identity]);

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identity) return onRequireAuth();
    setSavingAccount(true);
    try {
      let nextAvatar = identity.avatar;
      if (avatarFile) {
        nextAvatar = await uploadFileToStorage(avatarFile, 'avatars');
      }
      await updateDoc(doc(db, 'users', identity.uid), {
        bio: bio.trim().slice(0, 240),
        municipality,
        ...(nextAvatar ? { avatar: nextAvatar } : {}),
      }).catch(() => {});

      if (coverFile) {
        await updateDebatiSocialProfile({
          isPrivate,
          allowMentions,
          storyVisibility,
          coverFile,
        }).catch(() => {});
      }

      onProfileUpdated?.({ bio: bio.trim(), municipality, avatar: nextAvatar });
      setCoverFile(null);
      setAvatarFile(null);
      toast.success('Ndryshimet e profilit u ruajtën me sukses.');
    } catch (err) {
      toast.error((err as Error)?.message || 'Ruajtja e profilit dështoi.');
    } finally {
      setSavingAccount(false);
    }
  };

  const handleSavePrivacy = async () => {
    if (!identity) return onRequireAuth();
    setSavingPrivacy(true);
    try {
      await Promise.all([
        updateDebatiSocialProfile({ isPrivate, allowMentions, storyVisibility }).catch(() => {}),
        setDmPrivacy(dmPrivacy).catch(() => {}),
      ]);
      localStorage.setItem(`${prefsKey}_media`, JSON.stringify(mediaPrefs));
      toast.success('Cilësimet e privatësisë dhe sigurisë u ruajtën.');
    } finally {
      setSavingPrivacy(false);
    }
  };

  const handleSaveNotifPrefs = () => {
    localStorage.setItem(`${prefsKey}_notif`, JSON.stringify(notifPrefs));
    toast.success('Preferencat e njoftimeve u ruajtën.');
  };

  const handleSaveMediaPrefs = () => {
    localStorage.setItem(`${prefsKey}_media`, JSON.stringify(mediaPrefs));
    toast.success('Cilësimet e pamjes dhe medias u ruajtën.');
  };

  const handleExportMyData = () => {
    if (!identity) return;
    const payload = {
      exportedAt: new Date().toISOString(),
      platform: 'DEBATI QYTETAR — Zëri i Qytetarëve',
      identity,
      privacy: { isPrivate, allowMentions, storyVisibility, dmPrivacy },
      notifications: notifPrefs,
      media: mediaPrefs,
      blockedAccountsCount: blockedIds.length,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `debati-qytetar-${identity.username || 'llogaria'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Skedari me të dhënat e llogarisë u shkarkua.');
  };

  const handleUnblock = async (uid: string) => {
    try {
      await unblockUser(uid);
      setBlockedIds((prev) => prev.filter((id) => id !== uid));
      toast.success('Llogaria u zhbllokua.');
    } catch {
      toast.error('Zhbllokimi nuk u krye.');
    }
  };

  const navItems: Array<{ id: SettingsSection; label: string; desc: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'account', label: 'Llogaria & Profili', desc: 'Identiteti, bio, foto, eksport & dalje', icon: UserIcon },
    { id: 'privacy', label: 'Privatësia & Siguria', desc: 'Mesazhet, përmendjet, bllokimet', icon: Shield },
    { id: 'notifications', label: 'Njoftimet', desc: 'Kontroll i plotë për çdo kategori', icon: Bell },
    { id: 'appearance', label: 'Pamja, Gjuha & Media', desc: 'Gjuha, tema, autoplay, kursim 4G', icon: Palette },
    { id: 'moderation', label: 'Moderimi & Ankesat', desc: 'Statusi, ankesat & copyright', icon: Scale },
    { id: 'ecosystem', label: 'Platforma Zëri i Qytetarëve', desc: 'Kthim i shpejtë & qasje admin', icon: Globe },
  ];

  const peopleMap = new Map(people.map((p) => [p.id, p]));

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-sky-400">
            <Sliders className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Qendra e Cilësimeve — Debati Qytetar</h2>
            <p className="text-xs text-slate-500">
              Menaxhoni identitetin, privatësinë, njoftimet, gjuhën dhe sigurinë e llogarisë suaj.
            </p>
          </div>
        </div>

        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Kthehu në Platformë
        </Link>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left Settings Categories */}
        <div className="space-y-1.5 lg:col-span-4">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-2 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
                  <div className="min-w-0">
                    <div className="text-xs font-bold">{item.label}</div>
                    <div className={`text-[10px] ${active ? 'text-blue-100' : 'text-slate-400'}`}>{item.desc}</div>
                  </div>
                </button>
              );
            })}
          </div>

          {identity && (
            <button
              type="button"
              onClick={() => void onLogout()}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
            >
              <LogOut className="h-4 w-4" /> Dil nga Llogaria (Logout)
            </button>
          )}
        </div>

        {/* Right Active Section Panel */}
        <div className="lg:col-span-8">
          {/* 1. ACCOUNT & IDENTITY */}
          {tab === 'account' && (
            <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
              {!identity ? (
                <div className="py-8 text-center">
                  <Lock className="mx-auto h-8 w-8 text-blue-600" />
                  <h3 className="mt-2 text-sm font-bold text-slate-900 dark:text-white">Kyçuni për të menaxhuar llogarinë</h3>
                  <button
                    type="button"
                    onClick={onRequireAuth}
                    className="mt-3 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white"
                  >
                    Kyçu me Llogarinë Zëri
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
                    <div className="flex items-center gap-3">
                      <DebatiAvatar name={identity.name} src={identity.avatar} size="lg" />
                      <div>
                        <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                          {identity.name}
                          {identity.isVerified && <DebatiVerifiedTick size={16} />}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          @{identity.username} · {identity.municipality}
                        </div>
                        <div className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="h-3 w-3" /> Identitet i Unifikuar Zëri i Qytetarëve
                        </div>
                      </div>
                    </div>
                    <Link
                      to="/profili"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> Llogaria Qendrore & Verifikimi ✓
                    </Link>
                  </div>

                  <form onSubmit={handleSaveAccount} className="space-y-3 text-xs">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="font-semibold text-slate-700 dark:text-slate-200">Komuna Kryesore</label>
                        <select
                          value={municipality}
                          onChange={(e) => setMunicipality(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                        >
                          {KOSOVO_MUNICIPALITIES.map((m) => (
                            <option key={m} value={m}>{m}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="font-semibold text-slate-700 dark:text-slate-200">Foto e Profilit</label>
                        <label className="mt-1 flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300">
                          <Camera className="h-3.5 w-3.5 text-blue-600" />
                          <span className="truncate">{avatarFile ? avatarFile.name : 'Zgjidh foto të re...'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => setAvatarFile(e.target.files?.[0] ?? null)}
                          />
                        </label>
                      </div>
                    </div>

                    <div>
                      <label className="font-semibold text-slate-700 dark:text-slate-200">Foto e Kopertinës (Cover)</label>
                      <label className="mt-1 flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300">
                        <Camera className="h-3.5 w-3.5 text-blue-600" />
                        <span className="truncate">{coverFile ? coverFile.name : 'Ngarko kopertinë të profilit (1500×500)...'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => setCoverFile(e.target.files?.[0] ?? null)}
                        />
                      </label>
                    </div>

                    <div>
                      <label className="font-semibold text-slate-700 dark:text-slate-200">Biografi Qytetare</label>
                      <textarea
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        rows={3}
                        maxLength={240}
                        placeholder="Shkruani shkurt për veten, profesionin ose temat që ndiqni në komunën tuaj..."
                        className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 dark:border-slate-700 dark:bg-slate-950"
                      />
                      <div className="mt-0.5 text-right text-[10px] text-slate-400">{bio.length}/240</div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                      <button
                        type="button"
                        onClick={handleExportMyData}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                      >
                        <Download className="h-3.5 w-3.5" /> Shkarko të dhënat e mia (JSON)
                      </button>
                      <button
                        type="submit"
                        disabled={savingAccount}
                        className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                      >
                        {savingAccount ? 'Duke ruajtur...' : 'Ruaj Profilin'}
                      </button>
                    </div>
                  </form>
                </>
              )}
            </div>
          )}

          {/* 2. PRIVACY & SECURITY */}
          {tab === 'privacy' && (
            <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 text-xs shadow-2xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Shield className="h-4 w-4 text-blue-600" /> Privatësia & Kontrolli i Sigurisë
              </div>

              <div className="space-y-3 divide-y divide-slate-100 dark:divide-slate-800">
                <label className="flex items-center justify-between gap-3 pt-2">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">Profil Privat</div>
                    <div className="text-[11px] text-slate-500">Vetëm ndjekësit e miratuar shohin postimet dhe aktivitetin tuaj.</div>
                  </div>
                  <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} className="h-4 w-4 accent-blue-600" />
                </label>

                <label className="flex items-center justify-between gap-3 pt-3">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">Lejo përmendjet (@mentions)</div>
                    <div className="text-[11px] text-slate-500">Qytetarët e tjerë mund t’ju përmendin në diskutime dhe komente.</div>
                  </div>
                  <input type="checkbox" checked={allowMentions} onChange={(e) => setAllowMentions(e.target.checked)} className="h-4 w-4 accent-blue-600" />
                </label>

                <label className="flex items-center justify-between gap-3 pt-3">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">Trego gjendjen aktive (Online)</div>
                    <div className="text-[11px] text-slate-500">Lejo kontaktet në Messenger të shohin kur jeni aktiv.</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={mediaPrefs.showOnlineStatus}
                    onChange={(e) => setMediaPrefs((p) => ({ ...p, showOnlineStatus: e.target.checked }))}
                    className="h-4 w-4 accent-blue-600"
                  />
                </label>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">Kush mund të më dërgojë mesazhe</div>
                    <div className="text-[11px] text-slate-500">Mbron kutinë tuaj nga mesazhet e padëshiruara.</div>
                  </div>
                  <select
                    value={dmPrivacy}
                    onChange={(e) => setDmPrivacyState(e.target.value as DmPrivacy)}
                    className="rounded-xl border border-slate-200 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="everyone">Të gjithë (me kërkesë)</option>
                    <option value="following">Vetëm ata që ndjek</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">Kush mund të komentojë në postimet e mia</div>
                    <div className="text-[11px] text-slate-500">Kontrolloni debatin poshtë publikimeve tuaja.</div>
                  </div>
                  <select
                    value={mediaPrefs.whoCanComment}
                    onChange={(e) => setMediaPrefs((p) => ({ ...p, whoCanComment: e.target.value as 'everyone' | 'followers' }))}
                    className="rounded-xl border border-slate-200 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="everyone">Të gjithë qytetarët</option>
                    <option value="followers">Vetëm ndjekësit e mi</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">Dukshmëria e Stories (24h)</div>
                    <div className="text-[11px] text-slate-500">Zgjidhni kush mund t’i shohë momentet tuaja ditore.</div>
                  </div>
                  <select
                    value={storyVisibility}
                    onChange={(e) => setStoryVisibility(e.target.value as 'public' | 'followers')}
                    className="rounded-xl border border-slate-200 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="public">Publike (Gjithë Kosova)</option>
                    <option value="followers">Vetëm Ndjekësit</option>
                  </select>
                </div>
              </div>

              <button
                type="button"
                disabled={savingPrivacy}
                onClick={() => void handleSavePrivacy()}
                className="w-full rounded-xl bg-blue-600 py-2.5 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {savingPrivacy ? 'Duke ruajtur...' : 'Ruaj Cilësimet e Privatësisë'}
              </button>

              {/* Blocked Users List */}
              <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
                <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                  <UserX className="h-4 w-4 text-rose-500" /> Llogaritë e Bllokuara ({blockedIds.length})
                </div>
                {blockedIds.length === 0 ? (
                  <p className="mt-1.5 text-[11px] text-slate-500">Nuk keni bllokuar asnjë llogari.</p>
                ) : (
                  <div className="mt-2 space-y-1.5">
                    {blockedIds.map((bid) => {
                      const p = peopleMap.get(bid);
                      return (
                        <div key={bid} className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2 dark:border-slate-800">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">{p?.name || bid}</span>
                          <button
                            type="button"
                            onClick={() => void handleUnblock(bid)}
                            className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                          >
                            Zhblloko
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 3. NOTIFICATIONS */}
          {tab === 'notifications' && (
            <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 text-xs shadow-2xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Bell className="h-4 w-4 text-blue-600" /> Preferencat e Njoftimeve
              </div>
              <div className="space-y-2.5 divide-y divide-slate-100 dark:divide-slate-800">
                {[
                  { key: 'likes' as const, title: 'Pëlqime & Reagime', desc: 'Kur dikush pëlqen postimin, Reel-in ose komentin tuaj' },
                  { key: 'comments' as const, title: 'Komente & Përgjigje', desc: 'Kur dikush ju përgjigjet ose ju përmend (@mention)' },
                  { key: 'followers' as const, title: 'Ndjekës të Rinj', desc: 'Kur një qytetar fillon t’ju ndjekë' },
                  { key: 'messages' as const, title: 'Mesazhe Private & Biseda Grupi', desc: 'Njoftime në kohë reale nga Messenger' },
                  { key: 'groups' as const, title: 'Ftesa & Miratime Grupesh', desc: 'Ftesat për komunitete të reja dhe njoftime grupi' },
                  { key: 'debates' as const, title: 'Debate PRO/KUNDËR & Sondazhe', desc: 'Përfundime sondazhesh dhe argumente të reja' },
                  { key: 'system' as const, title: 'Njoftime Zyrtare të Platformës', desc: 'Përditësime sigurie dhe vendime moderimi' },
                ].map((row) => (
                  <label key={row.key} className="flex items-center justify-between gap-3 pt-2.5">
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">{row.title}</div>
                      <div className="text-[11px] text-slate-500">{row.desc}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={notifPrefs[row.key]}
                      onChange={(e) => setNotifPrefs((prev) => ({ ...prev, [row.key]: e.target.checked }))}
                      className="h-4 w-4 accent-blue-600"
                    />
                  </label>
                ))}
              </div>
              <button
                type="button"
                onClick={handleSaveNotifPrefs}
                className="w-full rounded-xl bg-blue-600 py-2.5 font-semibold text-white hover:bg-blue-700"
              >
                Ruaj Preferencat e Njoftimeve
              </button>
            </div>
          )}

          {/* 4. APPEARANCE, LANGUAGE & MEDIA */}
          {tab === 'appearance' && (
            <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 text-xs shadow-2xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Palette className="h-4 w-4 text-blue-600" /> Pamja, Gjuha & Përvoja e Medias
              </div>

              <div className="space-y-3 divide-y divide-slate-100 dark:divide-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">Gjuha e Ndërfaqes</div>
                    <div className="text-[11px] text-slate-500">Ndryshon gjuhën në të gjithë ekosistemin Zëri & Debati.</div>
                  </div>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as Parameters<typeof setLanguage>[0])}
                    className="rounded-xl border border-slate-200 px-3 py-1.5 font-semibold dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="sq">Shqip (SQ)</option>
                    <option value="en">English (EN)</option>
                    <option value="de">Deutsch (DE)</option>
                    <option value="sr">Srpski (SR)</option>
                    <option value="bs">Bosanski (BS)</option>
                    <option value="tr">Türkçe (TR)</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">Tema e Ekranit</div>
                    <div className="text-[11px] text-slate-500">Zgjidhni pamjen e çelët ose të errët për lexim komod.</div>
                  </div>
                  <button
                    type="button"
                    onClick={toggleTheme}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-1.5 font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    {isDark ? <><Sun className="h-3.5 w-3.5 text-amber-400" /> Kalo në Ditë</> : <><Moon className="h-3.5 w-3.5 text-slate-600" /> Kalo në Natë</>}
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">Luajtja automatike e Reels & Videove</div>
                    <div className="text-[11px] text-slate-500">Kurseni baterinë dhe internetin mobil.</div>
                  </div>
                  <select
                    value={mediaPrefs.autoplayReels}
                    onChange={(e) =>
                      setMediaPrefs((p) => ({ ...p, autoplayReels: e.target.value as 'always' | 'wifi' | 'never' }))
                    }
                    className="rounded-xl border border-slate-200 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="always">Gjithmonë</option>
                    <option value="wifi">Vetëm në Wi-Fi</option>
                    <option value="never">Kurrë (vetëm me klikim)</option>
                  </select>
                </div>

                <label className="flex items-center justify-between gap-3 pt-3">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">Modaliteti i Kursimit të Internetit (4G)</div>
                    <div className="text-[11px] text-slate-500">Ngarkon parapamje më të lehta për lidhje të ngadalta mobile.</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={mediaPrefs.dataSaver}
                    onChange={(e) => setMediaPrefs((p) => ({ ...p, dataSaver: e.target.checked }))}
                    className="h-4 w-4 accent-blue-600"
                  />
                </label>
              </div>

              <button
                type="button"
                onClick={handleSaveMediaPrefs}
                className="w-full rounded-xl bg-blue-600 py-2.5 font-semibold text-white hover:bg-blue-700"
              >
                Ruaj Cilësimet e Pamjes
              </button>
            </div>
          )}

          {/* 5. MODERATION, APPEALS & LEGAL */}
          {tab === 'moderation' && (
            <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 text-xs shadow-2xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <Scale className="h-4 w-4 text-blue-600" /> Statusi i Llogarisë & Ankesat e Moderimit
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                  <ShieldCheck className="h-3.5 w-3.5" /> Gjendje e Rregullt
                </span>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="font-bold text-slate-900 dark:text-white">Paraqit Ankesë ndaj një Vendimi Moderimi</div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Çdo vendim moderimi rishqyrtohet nga moderator njerëzor brenda 24–48 orëve.
                </p>
                <div className="mt-2.5 space-y-2">
                  <input
                    type="text"
                    value={appealTarget}
                    onChange={(e) => setAppealTarget(e.target.value)}
                    placeholder="ID e postimit, komentit ose 'account'"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
                  />
                  <textarea
                    value={appealReason}
                    onChange={(e) => setAppealReason(e.target.value)}
                    rows={3}
                    placeholder="Shpjegoni qartë arsyen pse mendoni se vendimi duhet rishqyrtuar..."
                    className="w-full rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-900"
                  />
                  <button
                    type="button"
                    disabled={sendingAppeal}
                    onClick={async () => {
                      if (!identity) return onRequireAuth();
                      if (appealReason.trim().length < 10) {
                        toast.error('Shkruani të paktën 10 karaktere për ankesën.');
                        return;
                      }
                      setSendingAppeal(true);
                      try {
                        await submitModerationAppeal(appealTarget.trim() || 'account', appealReason.trim());
                        setAppealReason('');
                        toast.success('Ankesa u regjistrua te ekipi i moderimit.');
                      } catch (err) {
                        toast.error((err as Error)?.message || 'Dërgimi i ankesës dështoi.');
                      } finally {
                        setSendingAppeal(false);
                      }
                    }}
                    className="rounded-xl bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-700"
                  >
                    {sendingAppeal ? 'Duke dërguar...' : 'Dërgo Ankesën Zyrtare'}
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={onOpenPolicies}
                className="flex w-full items-center justify-between rounded-xl border border-slate-200 px-4 py-3 font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <span className="inline-flex items-center gap-2">
                  <FileCheck2 className="h-4 w-4 text-blue-600" /> Politikat e Komunitetit, Kushtet & Copyright / DMCA
                </span>
                <Eye className="h-4 w-4 text-slate-400" />
              </button>
            </div>
          )}

          {/* 6. ECOSYSTEM & ADMIN */}
          {tab === 'ecosystem' && (
            <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 text-xs shadow-2xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Globe className="h-4 w-4 text-blue-600" /> Ekosistemi Zëri i Qytetarëve
              </div>
              <p className="text-slate-500">
                Kaloni menjëherë me të njëjtën llogari të unifikuar në të gjitha modulet e platformës kombëtare.
              </p>

              <div className="grid gap-2.5 sm:grid-cols-2">
                {[
                  { to: '/', title: 'Ballina — Zëri i Qytetarëve', desc: 'Pulsi Kombëtar & 38 Komunat' },
                  { to: '/raporto', title: 'Raporto një Problem', desc: 'Dërgo foto/GPS te komuna' },
                  { to: '/harta', title: 'Harta Interaktive', desc: 'Shiko pikat e raportimeve live' },
                  { to: '/raportet-e-mia', title: 'Raportet e Mia & Track ID', desc: 'Ndiq statusin e rasteve tua' },
                  { to: '/lajme', title: 'Lajme & Redaksia', desc: 'Informacione të verifikuara' },
                  { to: '/profili', title: 'Profili Qendror Zëri', desc: 'Verifikimi ✓, Pikët & Distinktivët' },
                ].map((link) => (
                  <Link
                    key={link.to}
                    to={link.to}
                    className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 transition hover:border-blue-400 hover:bg-blue-50/50 dark:border-slate-800 dark:bg-slate-950/60"
                  >
                    <div className="font-bold text-slate-900 dark:text-white">{link.title}</div>
                    <div className="mt-0.5 text-[11px] text-slate-500">{link.desc}</div>
                  </Link>
                ))}
              </div>

              {adminRole && (
                <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 dark:border-blue-500/30 dark:bg-blue-500/10">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-1.5 font-bold text-blue-700 dark:text-sky-300">
                        <ShieldAlert className="h-4 w-4" /> ADMIN DEBATI ({adminRole.replace('_', ' ')})
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                        Qasje e autorizuar në qendrën e administrimit, moderimit dhe reklamave të Debatit.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenAdmin}
                      className="shrink-0 rounded-xl bg-blue-600 px-3.5 py-2 font-semibold text-white hover:bg-blue-700"
                    >
                      Open Admin Dashboard
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
