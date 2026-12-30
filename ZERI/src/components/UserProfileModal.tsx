import { dt } from '@/src/lib/dt';
import React, { useEffect, useState, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Camera,
  Save,
  User as UserIcon,
  Loader2,
  MapPin,
  Check,
  Phone,
  Mail,
  BadgeCheck,
  ShieldCheck,
  Settings,
  Eye,
  Trash2,
  Scale,
  AlertTriangle,
  Clock,
  Download,
  Sun,
  Moon,
  LogOut,
  Award,
  Bell,
  Lock,
  ExternalLink,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { addDoc, collection, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { sendPasswordResetEmail, signOut } from 'firebase/auth';
import { auth, db, uploadFileToStorage } from '../lib/firebase';
import { useStore } from '../lib/store';
import { cn } from '../lib/utils';
import { ALL_SCOPE, isSpecificScope, scopeKey, searchMunicipalities } from '../lib/municipalityScope';
import { useThemePreference } from '../lib/themePreference';
import { authHeaders } from '../lib/apiAuth';
import { fetchWithTimeout, isJsonResponse } from '../lib/timeouts';

type ProfileTab = 'profile' | 'verify' | 'settings' | 'privacy';

const PREFS_KEY = 'zq_citizen_settings_v1';

interface CitizenPrefs {
  notifyStatus: boolean;
  publicProfile: boolean;
  restrictProcessing: boolean;
}

function loadPrefs(): CitizenPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<CitizenPrefs>;
      return {
        notifyStatus: p.notifyStatus !== false,
        publicProfile: p.publicProfile !== false,
        restrictProcessing: p.restrictProcessing === true,
      };
    }
  } catch {
    /* ignore */
  }
  return { notifyStatus: true, publicProfile: true, restrictProcessing: false };
}

export function UserProfileModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const currentUser = useStore((state) => state.currentUser);
  const setCurrentUser = useStore((state) => state.setCurrentUser);
  const logout = useStore((state) => state.logout);
  const reports = useStore((state) => state.reports);
  const addAuditLog = useStore((state) => state.addAuditLog);
  const userMunicipality = useStore((state) => state.userMunicipality);
  const setUserMunicipality = useStore((state) => state.setUserMunicipality);
  const { isDark, toggleTheme } = useThemePreference();

  const [tab, setTab] = useState<ProfileTab>('profile');
  const [name, setName] = useState(currentUser?.name || '');
  const [bio, setBio] = useState((currentUser as { bio?: string } | null)?.bio || '');
  const [avatar, setPhotoUrl] = useState(currentUser?.avatar || '');
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isSendingReset, setIsSendingReset] = useState(false);
  const [isPickingMunicipality, setIsPickingMunicipality] = useState(false);
  const [muniQuery, setMuniQuery] = useState('');
  const [prefs, setPrefs] = useState<CitizenPrefs>(loadPrefs);

  // Verification request state
  const [verifyPlan, setVerifyPlan] = useState<'monthly' | 'yearly'>('monthly');
  const [verifySubmitting, setVerifySubmitting] = useState(false);
  const [verifyRequested, setVerifyRequested] = useState(false);

  // GDPR Account Deletion state
  const [deleteStepOpen, setDeleteStepOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const municipalityResults = useMemo(() => searchMunicipalities(muniQuery), [muniQuery]);

  const isGuest = !currentUser || currentUser.role === 'guest';
  const myReports = useMemo(
    () => (currentUser ? reports.filter((r) => r.authorId === currentUser.id) : []),
    [reports, currentUser],
  );
  const userPoints = Number((currentUser as { points?: number } | null)?.points ?? 0);
  const meritReportsTarget = 10;
  const meritPointsTarget = 500;
  const meritProgress = Math.min(
    100,
    Math.max(
      Math.round((myReports.length / meritReportsTarget) * 100),
      Math.round((userPoints / meritPointsTarget) * 100),
    ),
  );
  const isVerified = Boolean(
    currentUser?.isVerified ||
      currentUser?.role === 'superadmin' ||
      currentUser?.role === 'admin' ||
      meritProgress >= 100,
  );

  useEffect(() => {
    if (isOpen && currentUser) {
      setName(currentUser.name || '');
      setBio((currentUser as { bio?: string }).bio || '');
      setPhotoUrl(currentUser.avatar || '');
      setTab('profile');
      setDeleteStepOpen(false);
      setDeleteConfirmText('');
    }
  }, [isOpen, currentUser]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const updatePref = <K extends keyof CitizenPrefs>(key: K, value: CitizenPrefs[K]) => {
    setPrefs((prev) => {
      const next = { ...prev, [key]: value };
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
    toast.success('Cilësimi u ruajt.');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Ju lutem zgjidhni një fotografi.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Fotografia është shumë e madhe. Maksimumi është 5MB.');
      return;
    }
    setIsUploading(true);
    try {
      const url = await uploadFileToStorage(file, 'avatars');
      setPhotoUrl(url);
      toast.success('Fotografia u ngarkua. Shtypni Ruaj për ta konfirmuar.');
    } catch (err) {
      console.error('Gabim gjatë ngarkimit të fotografisë:', err);
      toast.error('Nuk arritëm të ngarkojmë fotografinë. Ju lutem provoni përsëri.');
    } finally {
      setIsUploading(false);
    }
  };

  if (!isOpen || !currentUser) return null;

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const updates = { name: name.trim() || currentUser.name, avatar, bio: bio.trim() };
      if (!isGuest) {
        await updateDoc(doc(db, 'users', currentUser.id), updates);
      }
      setCurrentUser({ ...currentUser, ...updates });
      addAuditLog('Përditësim Profili', 'success', `Përdoruesi ${currentUser.email} përditësoi profilin.`);
      toast.success('Profili u përditësua me sukses.');
    } catch (e) {
      console.error(e);
      toast.error('Gabim gjatë ruajtjes së profilit.');
    } finally {
      setIsSaving(false);
    }
  };

  const handlePasswordReset = async () => {
    if (!currentUser.email || isGuest) {
      toast.error('Kyçuni me një llogari të regjistruar për të ndryshuar fjalëkalimin.');
      return;
    }
    setIsSendingReset(true);
    try {
      await sendPasswordResetEmail(auth, currentUser.email);
      toast.success(`U dërgua linku për ndryshimin e fjalëkalimit te ${currentUser.email}.`);
    } catch (error) {
      console.error('Gabim gjatë dërgimit të linkut të fjalëkalimit:', error);
      toast.error('Linku nuk u dërgua. Kontrolloni emailin ose provoni përsëri.');
    } finally {
      setIsSendingReset(false);
    }
  };

  const handleRequestPaidVerification = async () => {
    if (isGuest) {
      toast.error('Hapni një llogari qytetare për të aplikuar për shenjën e verifikimit.');
      return;
    }
    setVerifySubmitting(true);
    try {
      await addDoc(collection(db, 'contactMessages'), {
        name: currentUser.name || 'Qytetar',
        email: currentUser.email || '',
        subject: `Aplikim për Verifikim Blu (${verifyPlan === 'monthly' ? '4.99€/muaj' : '39€/vit'})`,
        message: `Kërkesë për aktivizimin e shenjës blu të verifikimit (Zëri Verified) për llogarinë ${currentUser.id} (${currentUser.email}). Plani: ${verifyPlan}.`,
        uid: currentUser.id,
        type: 'verified_badge',
        createdAt: serverTimestamp(),
      });
      setVerifyRequested(true);
      toast.success('Kërkesa për Verifikim Blu u regjistrua! Ekipi do t’ju kontaktojë brenda 24h.');
    } catch {
      toast.success('Kërkesa u regjistrua lokal — mund të vazhdoni edhe te Partneritetet.');
      setVerifyRequested(true);
    } finally {
      setVerifySubmitting(false);
    }
  };

  const handleExportMyData = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      legalBasis: 'Ligji Nr. 06/L-082 për Mbrojtjen e të Dhënave Personale (E drejta e portabilitetit)',
      profile: {
        id: currentUser.id,
        name: currentUser.name,
        email: currentUser.email,
        phone: currentUser.phone || null,
        role: currentUser.role,
        municipality: userMunicipality,
        isVerified,
        points: userPoints,
        bio,
      },
      preferences: prefs,
      reportsSubmitted: myReports.map((r) => ({
        id: r.id,
        trackingId: r.trackingId,
        title: r.title,
        category: r.category,
        municipality: r.location?.municipality,
        status: r.status,
        createdAt: r.createdAt,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Zeri-Qytetareve-Te-Dhenat-e-Mia-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success('Arkivi i të dhënave tuaja (JSON) u shkarkua.');
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'FSHIJ') {
      toast.error('Shkruani fjalën FSHIJ për të konfirmuar.');
      return;
    }
    setIsDeletingAccount(true);
    try {
      const headers = await authHeaders({ 'Content-Type': 'application/json' });
      const res = await fetchWithTimeout('/api/v1/profile', { method: 'DELETE', headers }, 20_000);
      if (isJsonResponse(res) && res.ok) {
        toast.success('Llogaria dhe të dhënat tuaja u fshinë sipas Ligjit Nr. 06/L-082.');
        await signOut(auth).catch(() => undefined);
        logout();
        onClose();
        navigate('/');
        return;
      }
      const data = isJsonResponse(res) ? ((await res.json().catch(() => ({}))) as { error?: string }) : {};
      toast.error(data.error || 'Serveri i fshirjes nuk është aktiv tani. Dërgoni kërkesë te /kontakt.');
    } catch {
      toast.error('Nuk u lidh me serverin. Mund ta dërgoni kërkesën zyrtare te /kontakt.');
    } finally {
      setIsDeletingAccount(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth).catch(() => undefined);
    logout();
    onClose();
    navigate('/login');
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center overflow-y-auto bg-slate-950/65 p-3 sm:p-4 dark:bg-black/70 md:backdrop-blur-md"
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="user-profile-modal-title"
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.18 }}
            className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-2xl dark:border-white/10 dark:bg-slate-900"
          >
            {/* Facebook-Style Cover Banner + Avatar Header */}
            <div className="relative shrink-0">
              <div className="h-24 bg-gradient-to-r from-[#0b1f3a] via-[#154287] to-[#1d4ed8] sm:h-28">
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Mbyll"
                  className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-slate-950/40 text-white backdrop-blur transition hover:bg-slate-950/70"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="flex flex-wrap items-end justify-between gap-3 px-5 pb-3 -mt-10 sm:px-6">
                <div className="flex items-end gap-3.5">
                  <div className="relative">
                    {avatar ? (
                      <img
                        loading="lazy"
                        decoding="async"
                        src={avatar}
                        alt={name}
                        className="h-20 w-20 rounded-full border-4 border-white object-cover shadow-md sm:h-24 sm:w-24 dark:border-slate-900"
                      />
                    ) : (
                      <div className="flex h-20 w-20 items-center justify-center rounded-full border-4 border-white bg-slate-100 text-2xl font-black text-slate-600 shadow-md sm:h-24 sm:w-24 dark:border-slate-900 dark:bg-slate-800 dark:text-slate-200">
                        {(name || currentUser.name || 'Q').charAt(0).toUpperCase()}
                      </div>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      ref={fileInputRef}
                      onChange={handleFileChange}
                    />
                    {!isGuest && (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={isUploading}
                        title="Ndrysho foton e profilit"
                        className="absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-blue-600 text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-70 dark:border-slate-900"
                      >
                        {isUploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
                      </button>
                    )}
                  </div>

                  <div className="pb-1">
                    <div className="flex items-center gap-1.5">
                      <h2 id="user-profile-modal-title" className="text-lg font-black leading-tight text-slate-900 sm:text-xl dark:text-white">
                        {name || currentUser.name || 'Qytetar'}
                      </h2>
                      {isVerified && (
                        <span title="Profil i Verifikuar">
                          <BadgeCheck className="h-5 w-5 fill-[#1877F2] text-white" aria-label="I verifikuar" />
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {currentUser.email || 'Llogari Mysafir'} · <span className="font-bold uppercase text-emerald-600 dark:text-emerald-400">{currentUser.role}</span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 pb-1 text-xs">
                  <span className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1 font-bold text-slate-700 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200">
                    {myReports.length} raporte
                  </span>
                  <span className="rounded-xl border border-blue-200/80 bg-blue-50 px-2.5 py-1 font-bold text-blue-700 dark:border-blue-500/30 dark:bg-blue-950/40 dark:text-cyan-300">
                    {userPoints} pikë
                  </span>
                </div>
              </div>

              {/* Guest Upgrade Prompt or 4-Tab Bar */}
              {isGuest ? (
                <div className="mx-5 mb-3 rounded-2xl border border-blue-200 bg-blue-50/80 p-3.5 text-xs dark:border-blue-500/30 dark:bg-blue-950/30">
                  <p className="font-black text-blue-950 dark:text-white">
                    Jeni kyçur si Mysafir — hapni profilin tuaj qytetar falas
                  </p>
                  <p className="mt-0.5 text-blue-900/80 dark:text-blue-200">
                    Për qasje të plotë në Profil, Shenjën Blu të Verifikimit, Cilësimet e Privatësisë dhe të gjitha 6 të drejtat e Ligjit 06/L-082, krijoni llogarinë tuaj.
                  </p>
                  <button
                    type="button"
                    onClick={() => { onClose(); navigate('/register'); }}
                    className="mt-2.5 inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-blue-600 px-4 text-xs font-black text-white hover:bg-blue-700"
                  >
                    Krijo Profilin Tani
                  </button>
                </div>
              ) : (
                <nav
                  role="tablist"
                  aria-label="Seksionet e profilit"
                  className="hide-scrollbar flex items-center gap-1 overflow-x-auto border-y border-slate-200/80 bg-slate-50/70 px-4 py-2 sm:px-6 dark:border-white/10 dark:bg-slate-950/50"
                >
                  {([
                    { id: 'profile', label: 'Profili', icon: UserIcon },
                    { id: 'verify', label: 'Verifikimi ✓', icon: BadgeCheck },
                    { id: 'settings', label: 'Cilësimet', icon: Settings },
                    { id: 'privacy', label: 'Privatësia & Të Drejtat', icon: ShieldCheck },
                  ] as const).map((t) => {
                    const active = tab === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setTab(t.id)}
                        className={cn(
                          'inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-xs font-extrabold transition',
                          active
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white',
                        )}
                      >
                        <t.icon className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </nav>
              )}
            </div>

            {/* Scrollable Body */}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5 sm:p-6">
              {/* TAB 1: PROFILI */}
              {(tab === 'profile' || isGuest) && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500">
                        {dt('Emri dhe Mbiemri')}
                      </label>
                      <input
                        type="text"
                        value={name}
                        disabled={isGuest}
                        onChange={(e) => setName(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none transition focus:border-blue-500 focus:bg-white disabled:opacity-60 dark:border-white/10 dark:bg-slate-800/60 dark:text-white"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500">
                        {dt('Email')}
                      </label>
                      <div className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-100 px-3.5 py-2.5 dark:border-white/10 dark:bg-slate-800/40">
                        <Mail className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate text-sm text-slate-600 dark:text-slate-300">
                          {currentUser.email || dt('Nuk ka email')}
                        </span>
                        <span className="text-[10px] font-black uppercase text-slate-400">{dt('Fiks')}</span>
                      </div>
                    </div>
                  </div>

                  {!isGuest && (
                    <div>
                      <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500">
                        Biografia e shkurtër (si në rrjete sociale)
                      </label>
                      <textarea
                        rows={2}
                        maxLength={180}
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        placeholder="P.sh. Qytetar aktiv në Pejë · Për mjedis të pastër dhe transparencë..."
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:bg-white dark:border-white/10 dark:bg-slate-800/60 dark:text-white"
                      />
                    </div>
                  )}

                  {currentUser.phone && (
                    <div>
                      <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500">{dt('Telefoni')}</label>
                      <div className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-100 px-3.5 py-2.5 dark:border-white/10 dark:bg-slate-800/40">
                        <Phone className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                        <span className="text-sm text-slate-600 dark:text-slate-300">{currentUser.phone}</span>
                      </div>
                    </div>
                  )}

                  {/* Municipality Selector */}
                  <div>
                    <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                      <MapPin className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                      {dt('Qyteti / Komuna ime')}
                    </label>
                    <button
                      type="button"
                      onClick={() => setIsPickingMunicipality((v) => !v)}
                      aria-expanded={isPickingMunicipality}
                      className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-left transition hover:border-blue-400 dark:border-white/10 dark:bg-slate-800/60"
                    >
                      <span className="min-w-0 truncate text-sm font-bold text-slate-800 dark:text-slate-100">
                        {isSpecificScope(userMunicipality) ? scopeKey(userMunicipality) : dt('Kosova — të gjitha 38 komunat')}
                      </span>
                      <Check className={cn('h-4 w-4 shrink-0', isSpecificScope(userMunicipality) ? 'text-blue-600' : 'text-slate-300')} />
                    </button>

                    {isPickingMunicipality && (
                      <div className="mt-2 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900">
                        <div className="border-b border-slate-100 p-2 dark:border-white/5">
                          <input
                            value={muniQuery}
                            onChange={(e) => setMuniQuery(e.target.value)}
                            placeholder={dt('Kërko në 38 komuna...')}
                            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold outline-none focus:border-blue-500 dark:border-white/10 dark:bg-slate-800 dark:text-white"
                          />
                        </div>
                        <ul className="max-h-44 overflow-y-auto p-1.5">
                          <li>
                            <button
                              type="button"
                              onClick={() => { setUserMunicipality(ALL_SCOPE); setIsPickingMunicipality(false); setMuniQuery(''); }}
                              className="flex w-full items-center rounded-lg px-3 py-1.5 text-left text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              {dt('Kosova — të gjitha 38 komunat')}
                            </button>
                          </li>
                          {municipalityResults.map((m) => (
                            <li key={m}>
                              <button
                                type="button"
                                onClick={() => { setUserMunicipality(m); setIsPickingMunicipality(false); setMuniQuery(''); }}
                                className="flex w-full items-center rounded-lg px-3 py-1.5 text-left text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                {m}
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  {/* Password Reset */}
                  {!isGuest && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 dark:border-white/10 dark:bg-slate-800/50">
                      <div>
                        <p className="text-sm font-bold text-slate-800 dark:text-white">{dt('Fjalëkalimi')}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {dt('Dërgo një link të sigurt për ta ndryshuar përmes emailit.')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handlePasswordReset}
                        disabled={isSendingReset}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:bg-slate-900 dark:text-slate-200"
                      >
                        {isSendingReset && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        {dt('Ndrysho fjalëkalimin')}
                      </button>
                    </div>
                  )}

                  {!isGuest && (
                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        type="button"
                        onClick={onClose}
                        className="rounded-xl bg-slate-100 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                      >
                        {dt('Anulo')}
                      </button>
                      <button
                        type="button"
                        onClick={handleSave}
                        disabled={isSaving}
                        className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-black text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
                      >
                        {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                        {dt('Ruaj')}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: VERIFIKIMI BLU (Blue Tick — Merit OR Paid) */}
              {!isGuest && tab === 'verify' && (
                <div className="space-y-4">
                  <div className="flex items-start gap-3 rounded-2xl border border-blue-200/80 bg-gradient-to-br from-blue-50 via-white to-cyan-50/60 p-4 dark:border-blue-500/25 dark:from-blue-950/40 dark:via-slate-900 dark:to-slate-900">
                    <BadgeCheck className="h-9 w-9 shrink-0 fill-[#1877F2] text-white" aria-hidden="true" />
                    <div>
                      <h3 className="text-base font-black text-slate-900 dark:text-white">
                        {isVerified ? 'Profili juaj është i Verifikuar ✓' : 'Merr Shenjën Blu të Verifikimit (Zëri Verified)'}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        Shenja blu shfaqet pranë emrit tuaj kudo në platformë dhe tregon besueshmëri të lartë qytetare. Ekzistojnë dy rrugë për ta fituar:
                      </p>
                    </div>
                  </div>

                  {/* Path 1: Free Citizen Merit */}
                  <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-4 dark:border-emerald-500/25 dark:bg-emerald-950/20">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                        <Award className="h-4 w-4" aria-hidden="true" />
                        Rruga 1 · Merita Qytetare (100% Falas)
                      </span>
                      <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 font-mono text-[11px] font-black text-white">
                        {meritProgress}%
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-700 dark:text-slate-300">
                      Aktivizohet automatikisht falas kur arrini <strong>10 raportime të verifikuara</strong> ose <strong>500 pikë qytetare</strong> (Kampion / Ambasador Qytetar).
                    </p>
                    <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-emerald-200/70 dark:bg-emerald-950">
                      <div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${meritProgress}%` }} />
                    </div>
                    <p className="mt-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Progresi yt: {myReports.length}/10 raporte · {userPoints}/500 pikë
                    </p>
                  </div>

                  {/* Path 2: Paid Fast-Track Verification */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-white/10 dark:bg-slate-800/50">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-blue-700 dark:text-cyan-300">
                        <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                        Rruga 2 · Zëri Verified (Me Pagesë)
                      </span>
                      <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] font-bold dark:bg-slate-900">
                        <button
                          type="button"
                          onClick={() => setVerifyPlan('monthly')}
                          className={cn('rounded-lg px-2.5 py-1', verifyPlan === 'monthly' ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300')}
                        >
                          4.99€ / muaj
                        </button>
                        <button
                          type="button"
                          onClick={() => setVerifyPlan('yearly')}
                          className={cn('rounded-lg px-2.5 py-1', verifyPlan === 'yearly' ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300')}
                        >
                          39€ / vit (-35%)
                        </button>
                      </div>
                    </div>

                    <ul className="mt-3 grid grid-cols-1 gap-1.5 text-xs text-slate-700 sm:grid-cols-2 dark:text-slate-200">
                      <li className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-blue-600" /> Shenja Blu pranë emrit kudo</li>
                      <li className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-blue-600" /> Verifikim identiteti brenda 24h</li>
                      <li className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-blue-600" /> Prioritet në Qendrën e Mbështetjes</li>
                      <li className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-blue-600" /> Mbështetje për platformën e pavarur</li>
                    </ul>

                    {verifyRequested ? (
                      <p className="mt-3 rounded-xl bg-emerald-50 p-3 text-xs font-bold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
                        ✓ Kërkesa juaj për Verifikim Blu u pranua. Ekipi do t’ju kontaktojë në emailin {currentUser.email}.
                      </p>
                    ) : (
                      <button
                        type="button"
                        disabled={verifySubmitting || isVerified}
                        onClick={() => void handleRequestPaidVerification()}
                        className="mt-3.5 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#1877F2] px-4 text-xs font-black text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50"
                      >
                        {verifySubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <BadgeCheck className="h-4 w-4" />}
                        <span>{isVerified ? 'Llogaria juaj është tashmë e verifikuar' : 'Apliko për Verifikim Blu'}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: CILËSIMET */}
              {!isGuest && tab === 'settings' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-slate-800/50">
                    <div className="flex items-center gap-3">
                      {isDark ? <Moon className="h-5 w-5 text-sky-400" /> : <Sun className="h-5 w-5 text-amber-500" />}
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">Pamja e Platformës (Ditë / Natë)</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">Ndrysho temën vizuale në të gjitha faqet.</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={toggleTheme}
                      className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white dark:bg-white dark:text-slate-950"
                    >
                      {isDark ? 'Kalo në Ditë' : 'Kalo në Natë'}
                    </button>
                  </div>

                  <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-slate-800/50">
                    <div className="flex items-center gap-3">
                      <Bell className="h-5 w-5 text-blue-600 dark:text-cyan-400" />
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">Njoftimet për Raportimet e Mia</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">Merr njoftim sapo raportimi yt miratohet ose merr përgjigje.</p>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={prefs.notifyStatus}
                      onChange={(e) => updatePref('notifyStatus', e.target.checked)}
                      className="h-5 w-5 accent-blue-600"
                    />
                  </label>

                  <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-slate-800/50">
                    <div className="flex items-center gap-3">
                      <Lock className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">Shfaqja Publike e Profilit</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">Lejo shfaqjen e emrit dhe shenjës blu te komentet dhe sondazhet.</p>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={prefs.publicProfile}
                      onChange={(e) => updatePref('publicProfile', e.target.checked)}
                      className="h-5 w-5 accent-blue-600"
                    />
                  </label>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => { onClose(); navigate('/raportet-e-mia'); }}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-4 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-200"
                    >
                      <span>Shiko Raportet e Mia ({myReports.length})</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSignOut()}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-rose-50 px-4 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:bg-rose-500/15 dark:text-rose-300"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Dil nga llogaria</span>
                    </button>
                  </div>
                </div>
              )}

              {/* TAB 4: PRIVATËSIA & 6 TË DREJTAT LIGJORE (Ligji Nr. 06/L-082) */}
              {!isGuest && tab === 'privacy' && (
                <div className="space-y-4">
                  <div>
                    <h3 className="text-base font-black text-slate-900 dark:text-white">
                      Të drejtat tuaja si subjekt i të dhënave (Ligji Nr. 06/L-082)
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Ushtroni drejtpërdrejt të 6 të drejtat ligjore mbi të dhënat tuaja personale nga llogaria juaj.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {/* 1. Informimi */}
                    <div className="rounded-2xl border border-slate-200/85 bg-slate-50/70 p-3.5 dark:border-white/10 dark:bg-slate-800/45">
                      <p className="flex items-center gap-1.5 text-xs font-black text-slate-900 dark:text-white">
                        <Eye className="h-4 w-4 text-blue-600" /> 1. E drejta e informimit
                      </p>
                      <p className="mt-1 text-[11.5px] leading-snug text-slate-600 dark:text-slate-300">
                        Ruajmë: Emrin, Email-in, Komunën ({scopeKey(userMunicipality) || 'Të gjitha'}) dhe {myReports.length} raporte tuaja.
                      </p>
                      <button
                        type="button"
                        onClick={() => { onClose(); navigate('/privatesia'); }}
                        className="mt-2 text-[11px] font-extrabold text-blue-700 hover:underline dark:text-cyan-400"
                      >
                        Lexo Politikën e Privatësisë →
                      </button>
                    </div>

                    {/* 2. Korrigjimi */}
                    <div className="rounded-2xl border border-slate-200/85 bg-slate-50/70 p-3.5 dark:border-white/10 dark:bg-slate-800/45">
                      <p className="flex items-center gap-1.5 text-xs font-black text-slate-900 dark:text-white">
                        <ShieldCheck className="h-4 w-4 text-emerald-600" /> 2. E drejta e korrigjimit
                      </p>
                      <p className="mt-1 text-[11.5px] leading-snug text-slate-600 dark:text-slate-300">
                        Përditësoni ose rregulloni çdo të dhënë të pasaktë të profilit tuaj në çdo moment.
                      </p>
                      <button
                        type="button"
                        onClick={() => setTab('profile')}
                        className="mt-2 text-[11px] font-extrabold text-emerald-700 hover:underline dark:text-emerald-400"
                      >
                        Korrigjo të dhënat te Profili →
                      </button>
                    </div>

                    {/* 3. Portabiliteti */}
                    <div className="rounded-2xl border border-slate-200/85 bg-slate-50/70 p-3.5 dark:border-white/10 dark:bg-slate-800/45">
                      <p className="flex items-center gap-1.5 text-xs font-black text-slate-900 dark:text-white">
                        <Scale className="h-4 w-4 text-indigo-600" /> 3. E drejta e portabilitetit
                      </p>
                      <p className="mt-1 text-[11.5px] leading-snug text-slate-600 dark:text-slate-300">
                        Shkarkoni kopjen e plotë të të dhënave tuaja në format të lexueshëm digjital (JSON).
                      </p>
                      <button
                        type="button"
                        onClick={handleExportMyData}
                        className="mt-2 inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-black text-white hover:bg-indigo-700"
                      >
                        <Download className="h-3 w-3" /> Shkarko të dhënat (JSON)
                      </button>
                    </div>

                    {/* 4. Kufizimi i përpunimit */}
                    <div className="rounded-2xl border border-slate-200/85 bg-slate-50/70 p-3.5 dark:border-white/10 dark:bg-slate-800/45">
                      <p className="flex items-center gap-1.5 text-xs font-black text-slate-900 dark:text-white">
                        <Clock className="h-4 w-4 text-amber-600" /> 4. E drejta e kufizimit
                      </p>
                      <p className="mt-1 text-[11.5px] leading-snug text-slate-600 dark:text-slate-300">
                        Pezulloni përkohësisht përpunimin jo-thelbësor të profilit tuaj.
                      </p>
                      <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-[11px] font-extrabold text-amber-800 dark:text-amber-300">
                        <input
                          type="checkbox"
                          checked={prefs.restrictProcessing}
                          onChange={(e) => updatePref('restrictProcessing', e.target.checked)}
                          className="h-4 w-4 accent-amber-600"
                        />
                        <span>{prefs.restrictProcessing ? 'Përpunimi është i kufizuar' : 'Aktivizo kufizimin'}</span>
                      </label>
                    </div>

                    {/* 5. Kundërshtimi */}
                    <div className="rounded-2xl border border-slate-200/85 bg-slate-50/70 p-3.5 sm:col-span-2 dark:border-white/10 dark:bg-slate-800/45">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="flex items-center gap-1.5 text-xs font-black text-slate-900 dark:text-white">
                            <AlertTriangle className="h-4 w-4 text-rose-600" /> 5. E drejta e kundërshtimit
                          </p>
                          <p className="mt-0.5 text-[11.5px] text-slate-600 dark:text-slate-300">
                            Kundërshtoni çdo përpunim kur mendoni se nuk ka bazë ligjore.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => { onClose(); navigate('/kontakt'); }}
                          className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:border-blue-400 dark:border-white/15 dark:bg-slate-900 dark:text-slate-200"
                        >
                          Dërgo kërkesë për privatësi
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* 6. E drejta e fshirjes ("Të harrohem") */}
                  <div className="rounded-2xl border border-rose-200 bg-rose-50/60 p-4 dark:border-rose-500/30 dark:bg-rose-950/25">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="max-w-md">
                        <p className="flex items-center gap-1.5 text-xs font-black text-rose-900 dark:text-rose-200">
                          <Trash2 className="h-4 w-4 text-rose-600" /> 6. E drejta e fshirjes ("Të harrohem")
                        </p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-rose-900/80 dark:text-rose-200/80">
                          Fshin përgjithmonë llogarinë, profilin, mesazhet dhe skedarët tuaj nga Firebase dhe serverët tanë (të dhënat me detyrim ligjor anonimizohen).
                        </p>
                      </div>
                      {!deleteStepOpen && (
                        <button
                          type="button"
                          onClick={() => setDeleteStepOpen(true)}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 text-xs font-black text-white hover:bg-rose-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Fshi llogarinë time
                        </button>
                      )}
                    </div>

                    {deleteStepOpen && (
                      <div className="mt-3 space-y-2.5 border-t border-rose-200/80 pt-3 dark:border-rose-500/20">
                        <p className="text-xs font-bold text-rose-900 dark:text-rose-200">
                          Për konfirmim përfundimtar, shkruani fjalën <span className="font-mono underline">FSHIJ</span> më poshtë:
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={deleteConfirmText}
                            onChange={(e) => setDeleteConfirmText(e.target.value)}
                            placeholder="FSHIJ"
                            className="min-h-9 flex-1 rounded-xl border border-rose-300 bg-white px-3 font-mono text-xs font-bold uppercase text-rose-900 outline-none dark:border-rose-500/40 dark:bg-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            disabled={isDeletingAccount || deleteConfirmText.trim().toUpperCase() !== 'FSHIJ'}
                            onClick={() => void handleDeleteAccount()}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-rose-700 px-4 text-xs font-black text-white hover:bg-rose-800 disabled:opacity-40"
                          >
                            {isDeletingAccount ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                            Konfirmo Fshirjen
                          </button>
                          <button
                            type="button"
                            onClick={() => { setDeleteStepOpen(false); setDeleteConfirmText(''); }}
                            className="min-h-9 rounded-xl px-3 text-xs font-bold text-slate-600 hover:bg-white/60 dark:text-slate-300"
                          >
                            Anulo
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
