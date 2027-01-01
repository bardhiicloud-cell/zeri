import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  Award,
  BadgeCheck,
  Bell,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Moon,
  Palette,
  Plus,
  Save,
  Scale,
  Settings,
  Shield,
  ShieldCheck,
  Star,
  Sun,
  Trash2,
  User as UserIcon,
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
import { statusLabel } from '../lib/reportStatus';
import { probeImageReadable } from '../lib/mediaPipeline';
import { AuraPage } from '../components/aura/Aura';

type ProfileTab = 'profile' | 'verify' | 'settings' | 'privacy';
type SettingsSection = 'account' | 'security' | 'notifications' | 'visibility';

const PREFS_KEY = 'zq_citizen_settings_v2';

interface CitizenPrefs {
  notifyStatus: boolean;
  notifyEmergency: boolean;
  notifyWeekly: boolean;
  publicProfile: boolean;
  showPhaseBadge: boolean;
  hideFromDebati: boolean;
  restrictProcessing: boolean;
  coverTheme: 'navy' | 'ocean' | 'slate' | 'royal';
}

const COVER_THEMES: Record<CitizenPrefs['coverTheme'], { label: string; cls: string }> = {
  navy: { label: 'Kosova Zyrtare', cls: 'from-[#06132b] via-[#0e2d66] to-[#1a56db]' },
  ocean: { label: 'Blu Kristal', cls: 'from-[#082f49] via-[#0369a1] to-[#0284c7]' },
  royal: { label: 'Prishtinë Natë', cls: 'from-[#0f172a] via-[#1e1b4b] to-[#1d4ed8]' },
  slate: { label: 'Minimalist Slate', cls: 'from-[#0f172a] via-[#1e293b] to-[#334155]' },
};

function loadPrefs(): CitizenPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<CitizenPrefs>;
      return {
        notifyStatus: p.notifyStatus !== false,
        notifyEmergency: p.notifyEmergency !== false,
        notifyWeekly: p.notifyWeekly === true,
        publicProfile: p.publicProfile !== false,
        showPhaseBadge: p.showPhaseBadge !== false,
        hideFromDebati: p.hideFromDebati === true,
        restrictProcessing: p.restrictProcessing === true,
        coverTheme: p.coverTheme && p.coverTheme in COVER_THEMES ? p.coverTheme : 'navy',
      };
    }
  } catch {
    /* ignore */
  }
  return {
    notifyStatus: true,
    notifyEmergency: true,
    notifyWeekly: false,
    publicProfile: true,
    showPhaseBadge: true,
    hideFromDebati: false,
    restrictProcessing: false,
    coverTheme: 'navy',
  };
}

interface CivicPhase {
  level: number;
  code: string;
  name: string;
  minPoints: number;
  minReports: number;
  perk: string;
  icon: typeof Shield;
}

const CIVIC_PHASES: readonly CivicPhase[] = [
  {
    level: 1,
    code: 'Faza I',
    name: 'Qytetar i Ri',
    minPoints: 0,
    minReports: 0,
    perk: 'Akses i plotë në raportim, sondazhe publike dhe Bankën e Ideve.',
    icon: Shield,
  },
  {
    level: 2,
    code: 'Faza II',
    name: 'Vëzhgues Lokal',
    minPoints: 1000,
    minReports: 15,
    perk: 'Distinktivi "Vëzhgues Lokal" në profil dhe njohje në komunitetin e lagjes.',
    icon: Compass,
  },
  {
    level: 3,
    code: 'Faza III',
    name: 'Kontribuues i Besuar',
    minPoints: 3000,
    minReports: 40,
    perk: 'Raportimet e tua kalojnë me prioritet të lartë në shqyrtimin institucional.',
    icon: Star,
  },
  {
    level: 4,
    code: 'Faza IV',
    name: 'Kampion i Komunës',
    minPoints: 6000,
    minReports: 75,
    perk: 'Pozicion nderi në renditjen e komunës dhe ftesë në tryeza konsultative.',
    icon: Award,
  },
  {
    level: 5,
    code: 'Faza V',
    name: 'Ambasador Qytetar',
    minPoints: 12000,
    minReports: 120,
    perk: 'Shenja Blu e Verifikimit (✓) 100% FALAS përgjithmonë + status elitë qytetar.',
    icon: BadgeCheck,
  },
] as const;

const POINTS_GUIDE = [
  { action: 'Raportim i verifikuar nga terreni', pts: '+50 pikë' },
  { action: 'Problem i konfirmuar si i zgjidhur', pts: '+80 pikë' },
  { action: 'Ide qytetare me 25+ mbështetje', pts: '+40 pikë' },
  { action: 'Votë në sondazh publik', pts: '+5 pikë' },
  { action: 'Seri aktive mujore (4 javë rresht)', pts: '+60 pikë' },
] as const;

function ToggleSwitch({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors',
        checked ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700',
      )}
    >
      <span
        className={cn(
          'inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-sm transition-transform',
          checked ? 'translate-x-5.5' : 'translate-x-1',
        )}
      />
    </button>
  );
}

export default function ProfilePage() {
  const navigate = useNavigate();
  const currentUser = useStore((s) => s.currentUser);
  const setCurrentUser = useStore((s) => s.setCurrentUser);
  const logout = useStore((s) => s.logout);
  const reports = useStore((s) => s.reports);
  const addAuditLog = useStore((s) => s.addAuditLog);
  const userMunicipality = useStore((s) => s.userMunicipality);
  const setUserMunicipality = useStore((s) => s.setUserMunicipality);
  const { isDark, toggleTheme } = useThemePreference();

  const [tab, setTab] = useState<ProfileTab>('profile');
  const [settingsSec, setSettingsSec] = useState<SettingsSection>('account');
  const [name, setName] = useState(currentUser?.name || '');
  const [bio, setBio] = useState((currentUser as { bio?: string } | null)?.bio || '');
  const [avatar, setPhotoUrl] = useState(currentUser?.avatar || '');
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isSendingReset, setIsSendingReset] = useState(false);
  const [isPickingMunicipality, setIsPickingMunicipality] = useState(false);
  const [muniQuery, setMuniQuery] = useState('');
  const [prefs, setPrefs] = useState<CitizenPrefs>(loadPrefs);

  // Paid Verification checkout state
  const [verifyPlan, setVerifyPlan] = useState<'monthly' | 'yearly'>('monthly');
  const [paymentMethod, setPaymentMethod] = useState<'card' | 'apple_google' | 'bank'>('card');
  const [verifyPhone, setVerifyPhone] = useState('');
  const [verifySubmitting, setVerifySubmitting] = useState(false);
  const [verifyRefCode, setVerifyRefCode] = useState<string | null>(null);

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
  const resolvedReportsCount = useMemo(
    () => myReports.filter((r) => r.status === 'Resolved' || r.status === 'Closed').length,
    [myReports],
  );

  const userPoints = Number((currentUser as { points?: number } | null)?.points ?? 0);

  const currentPhaseIndex = useMemo(() => {
    let idx = 0;
    for (let i = 0; i < CIVIC_PHASES.length; i++) {
      const p = CIVIC_PHASES[i];
      if (userPoints >= p.minPoints && myReports.length >= p.minReports) {
        idx = i;
      }
    }
    return idx;
  }, [userPoints, myReports.length]);

  const currentPhase = CIVIC_PHASES[currentPhaseIndex];
  const nextPhase = CIVIC_PHASES[currentPhaseIndex + 1] ?? null;
  const finalPhase = CIVIC_PHASES[CIVIC_PHASES.length - 1];

  const pointsPct = Math.min(100, Math.round((userPoints / finalPhase.minPoints) * 100));
  const reportsPct = Math.min(100, Math.round((myReports.length / finalPhase.minReports) * 100));
  const overallMeritPct = Math.min(100, Math.round((pointsPct + reportsPct) / 2));

  const isMeritUnlocked =
    userPoints >= finalPhase.minPoints && myReports.length >= finalPhase.minReports;

  const isVerifiedBadge = Boolean(
    (currentUser as { isVerified?: boolean; verified?: boolean } | null)?.isVerified ||
      (currentUser as { verified?: boolean } | null)?.verified ||
      isMeritUnlocked ||
      (currentUser && ['superadmin', 'admin', 'municipality', 'agent', 'manager'].includes(currentUser.role)),
  );

  const isStaff = Boolean(
    currentUser && ['superadmin', 'admin', 'municipality', 'agent', 'manager'].includes(currentUser.role),
  );

  useEffect(() => {
    if (currentUser) {
      setName(currentUser.name || '');
      setBio((currentUser as { bio?: string }).bio || '');
      setPhotoUrl(currentUser.avatar || '');
    }
  }, [currentUser]);

  const savePrefs = (next: Partial<CitizenPrefs>) => {
    setPrefs((prev) => {
      const merged = { ...prev, ...next };
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(merged));
      } catch {
        /* ignore */
      }
      return merged;
    });
    toast.success('Cilësimet u ruajtën.');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !currentUser || isGuest) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Ju lutem zgjidhni vetëm imazhe (PNG, JPG, WebP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Fotoja e profilit nuk mund të jetë më e madhe se 5MB.');
      return;
    }
    const readable = await probeImageReadable(file);
    if (!readable) {
      toast.error('Fotoja është e dëmtuar ose format i papranuar. Zgjidhni JPG, PNG ose WebP.');
      return;
    }
    setIsUploading(true);
    try {
      const uploadedUrl = await uploadFileToStorage(file, 'avatars');
      setPhotoUrl(uploadedUrl);
      toast.success('Fotoja u ngarkua. Kliko "Ruaj Profilin" për konfirmim.');
    } catch {
      toast.error('Ngarkimi i fotos dështoi.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || isGuest) return;
    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      toast.error('Emri duhet të ketë të paktën 2 shkronja.');
      return;
    }
    setIsSaving(true);
    try {
      await updateDoc(doc(db, 'users', currentUser.id), {
        name: trimmedName,
        bio: bio.trim().slice(0, 200),
        avatar: avatar || '',
        updatedAt: new Date().toISOString(),
      });
      setCurrentUser({
        ...currentUser,
        name: trimmedName,
        avatar: avatar || undefined,
        ...({ bio: bio.trim().slice(0, 200) } as Record<string, unknown>),
      });
      addAuditLog('Përditësim Profili', 'success', `Qytetari ${trimmedName} përditësoi profilin.`);
      toast.success('Profili juaj u përditësua me sukses!');
    } catch {
      toast.error('Nuk u arrit ruajtja e profilit. Provoni përsëri.');
    } finally {
      setIsSaving(false);
    }
  };

  const handlePasswordReset = async () => {
    if (!currentUser?.email) return;
    setIsSendingReset(true);
    try {
      const apiRes = await fetch('/api/v1/auth/request-password-reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: currentUser.email, lang: 'sq' }),
      }).catch(() => null);
      const apiData = apiRes ? ((await apiRes.json().catch(() => ({}))) as { sentViaBrandMail?: boolean }) : {};
      if (!apiData.sentViaBrandMail) {
        await sendPasswordResetEmail(auth, currentUser.email, {
          url: `${window.location.origin}/login`,
          handleCodeInApp: false,
        });
      }
      toast.success('Lidhja për ndërrimin e fjalëkalimit u dërgua në email.');
    } catch {
      toast.error('Nuk u dërgua linku. Provoni më vonë.');
    } finally {
      setIsSendingReset(false);
    }
  };

  const handlePurchaseVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || isGuest) return;
    setVerifySubmitting(true);
    try {
      const refCode = `ZV-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
      await addDoc(collection(db, 'verification_requests'), {
        refCode,
        userId: currentUser.id,
        userName: currentUser.name || '',
        municipality: isSpecificScope(userMunicipality) ? userMunicipality : 'Kosova',
        type: 'paid_verified_tick',
        plan: verifyPlan,
        priceEur: verifyPlan === 'yearly' ? 39 : 4.99,
        paymentMethod,
        contactPhone: verifyPhone.trim() || null,
        points: userPoints,
        reportsCount: myReports.length,
        status: 'pending',
        createdAt: serverTimestamp(),
      });
      setVerifyRefCode(refCode);
      toast.success(`Porosia ${refCode} u regjistrua! Shenja Blu aktivizohet pas konfirmimit (< 24h).`);
    } catch {
      toast.error('Nuk u arrit dërgimi i porosisë. Provoni përsëri.');
    } finally {
      setVerifySubmitting(false);
    }
  };

  const handleExportMyData = () => {
    if (!currentUser) return;
    const payload = {
      exportedAt: new Date().toISOString(),
      legalBasis: 'Ligji Nr. 06/L-082 — E drejta e portabilitetit të të dhënave',
      profile: {
        id: currentUser.id,
        name: currentUser.name,
        bio,
        municipality: userMunicipality,
        civicPhase: `${currentPhase.code} · ${currentPhase.name}`,
        points: userPoints,
        verified: isVerifiedBadge,
      },
      preferences: prefs,
      reports: myReports.map((r) => ({
        id: r.id,
        trackingId: r.trackingId,
        title: r.title,
        category: r.category,
        municipality: r.location?.municipality,
        status: statusLabel(r.status),
        createdAt: r.createdAt,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `zeri-qytetarve-te-dhenat-${currentUser.id.slice(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Të dhënat tuaja u shkarkuan (JSON).');
  };

  const handleDeleteAccount = async () => {
    if (!currentUser || isGuest) return;
    if (deleteConfirmText.trim().toUpperCase() !== 'FSHIJ') {
      toast.error('Shkruani FSHIJ për të konfirmuar fshirjen.');
      return;
    }
    setIsDeletingAccount(true);
    try {
      const headers = await authHeaders();
      const res = await fetchWithTimeout('/api/v1/profile', { method: 'DELETE', headers }, 20000);
      if (res.ok && isJsonResponse(res)) {
        toast.success('Llogaria dhe të dhënat tuaja u fshinë përfundimisht.');
        await signOut(auth).catch(() => {});
        logout();
        navigate('/');
      } else {
        await addDoc(collection(db, 'privacy_requests'), {
          userId: currentUser.id,
          type: 'erasure_right_to_be_forgotten',
          status: 'pending',
          createdAt: serverTimestamp(),
        });
        toast.success('Kërkesa për fshirjen e llogarisë u regjistrua (Ligji 06/L-082).');
        setDeleteStepOpen(false);
        setDeleteConfirmText('');
      }
    } catch {
      toast.error('Ndodhi një gabim. Provoni përsëri.');
    } finally {
      setIsDeletingAccount(false);
    }
  };

  const handleLogout = async () => {
    await signOut(auth).catch(() => {});
    logout();
    navigate('/');
    toast.success('Dolët nga llogaria.');
  };

  if (isGuest) {
    return (
      <AuraPage>
        <div className="mx-auto max-w-2xl py-6">
          <div className="overflow-hidden rounded-[28px] border border-slate-200/85 bg-white shadow-sm dark:border-white/10 dark:bg-slate-900">
            <div className="h-32 bg-gradient-to-r from-[#06132b] via-[#133b7a] to-[#1d63dc]" />
            <div className="px-6 pb-8 text-center sm:px-10">
              <div className="-mt-12 mx-auto flex h-24 w-24 items-center justify-center rounded-full border-4 border-white bg-slate-100 text-slate-500 shadow-md dark:border-slate-900 dark:bg-slate-800 dark:text-slate-300">
                <UserIcon className="h-10 w-10" />
              </div>
              <h1 className="mt-4 text-2xl font-black tracking-tight text-slate-900 dark:text-white">
                Profili Qytetar në Zërin e Qytetarëve
              </h1>
              <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Krijo llogarinë tënde falas për të ndërtuar profilin publik, për të ngjitur <strong>5 Fazat Qytetare</strong>, për të aktivizuar <strong>Shenjën Blu ✓</strong> dhe për të menaxhuar të drejtat e privatësisë.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => navigate('/register')}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-6 text-sm font-black text-white shadow-sm transition hover:bg-blue-700"
                >
                  Krijo Llogari Falas
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/login')}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-6 text-sm font-bold text-slate-800 hover:bg-slate-50 dark:border-white/15 dark:bg-slate-800 dark:text-white"
                >
                  Kyçu në Llogari
                </button>
              </div>
            </div>
          </div>
        </div>
      </AuraPage>
    );
  }

  const displayMunicipality = isSpecificScope(userMunicipality) ? userMunicipality : 'Republika e Kosovës';
  const coverGradient = COVER_THEMES[prefs.coverTheme].cls;

  return (
    <AuraPage>
      <div className="mx-auto w-full max-w-[1280px] space-y-5 pb-12">
        {/* FULL-WIDTH FACEBOOK-STYLE PROFILE HEADER */}
        <section className="overflow-hidden rounded-[28px] border border-slate-200/85 bg-white shadow-sm dark:border-white/10 dark:bg-slate-900">
          <div className={cn('relative h-40 bg-gradient-to-r sm:h-52', coverGradient)}>
            <div className="absolute right-4 top-4 flex items-center gap-2">
              <div className="hidden items-center gap-1.5 rounded-full border border-white/20 bg-black/25 px-3 py-1 text-[11px] font-bold text-white/95 backdrop-blur-md sm:inline-flex">
                <currentPhase.icon className="h-3.5 w-3.5 text-cyan-300" />
                <span>{currentPhase.code} · {currentPhase.name}</span>
              </div>
            </div>
          </div>

          <div className="px-5 pb-5 sm:px-8">
            <div className="-mt-12 flex flex-col gap-4 sm:-mt-16 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:gap-5">
                <div className="relative w-fit shrink-0">
                  <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border-4 border-white bg-slate-100 text-3xl font-black text-slate-700 shadow-lg sm:h-32 sm:w-32 dark:border-slate-900 dark:bg-slate-800 dark:text-white">
                    {avatar ? (
                      <img src={avatar} alt={name || 'Profili'} className="h-full w-full object-cover" />
                    ) : (
                      (name || currentUser?.name || 'Q').charAt(0).toUpperCase()
                    )}
                    {isUploading && (
                      <div className="absolute inset-0 flex items-center justify-center bg-black/50">
                        <Loader2 className="h-6 w-6 animate-spin text-white" />
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploading}
                    title="Ndrysho foton e profilit"
                    className="absolute bottom-1 right-1 flex h-9 w-9 items-center justify-center rounded-full border-2 border-white bg-blue-600 text-white shadow-md transition hover:bg-blue-700 dark:border-slate-900"
                  >
                    <Camera className="h-4 w-4" />
                  </button>
                  <input ref={fileInputRef} type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
                </div>

                <div className="pb-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-2xl font-black tracking-tight text-slate-900 sm:text-3xl dark:text-white">
                      {name || currentUser?.name || 'Qytetar'}
                    </h1>
                    {isVerifiedBadge && (
                      <span
                        title="Profil i Verifikuar"
                        className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-black text-blue-600 dark:bg-blue-500/15 dark:text-blue-300"
                      >
                        <BadgeCheck className="h-4 w-4 fill-blue-600 text-white dark:fill-blue-500" />
                        <span>I Verifikuar</span>
                      </span>
                    )}
                  </div>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-semibold text-slate-500 sm:text-sm dark:text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-blue-600" />
                      {displayMunicipality}
                    </span>
                    <span>·</span>
                    <span className="font-bold text-slate-700 dark:text-slate-200">
                      {currentPhase.code}: {currentPhase.name}
                    </span>
                  </p>
                  {bio && (
                    <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-300">
                      {bio}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pb-1">
                <button
                  type="button"
                  onClick={() => navigate('/raporto')}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-blue-600 px-4 text-xs font-black text-white shadow-sm transition hover:bg-blue-700"
                >
                  <Plus className="h-4 w-4" />
                  <span>Raporto</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('settings')}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-800 transition hover:bg-slate-50 dark:border-white/15 dark:bg-slate-800 dark:text-white"
                >
                  <Settings className="h-4 w-4 text-slate-500" />
                  <span>Cilësimet</span>
                </button>
              </div>
            </div>

            {/* KPI Strip */}
            <div className="mt-5 grid grid-cols-2 gap-2.5 border-t border-slate-100 pt-4 sm:grid-cols-4 dark:border-white/10">
              <div className="rounded-2xl bg-slate-50 px-4 py-3 dark:bg-slate-800/60">
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Pikë Qytetare</p>
                <p className="mt-0.5 font-mono text-xl font-black text-slate-900 dark:text-white">
                  {userPoints.toLocaleString()}
                </p>
              </div>
              <div className="rounded-2xl bg-slate-50 px-4 py-3 dark:bg-slate-800/60">
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Raportime</p>
                <p className="mt-0.5 font-mono text-xl font-black text-slate-900 dark:text-white">
                  {myReports.length}
                </p>
              </div>
              <div className="rounded-2xl bg-slate-50 px-4 py-3 dark:bg-slate-800/60">
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Të Zgjidhura</p>
                <p className="mt-0.5 font-mono text-xl font-black text-emerald-600 dark:text-emerald-400">
                  {resolvedReportsCount}
                </p>
              </div>
              <div className="rounded-2xl bg-slate-50 px-4 py-3 dark:bg-slate-800/60">
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Rangu Aktual</p>
                <p className="mt-0.5 truncate text-sm font-black text-blue-600 dark:text-cyan-400">
                  {currentPhase.code} · {currentPhase.name}
                </p>
              </div>
            </div>

            {/* Navigation Bar */}
            <nav className="mt-4 flex items-center gap-1 overflow-x-auto border-t border-slate-100 pt-3 dark:border-white/10" aria-label="Seksionet e profilit">
              {(
                [
                  { id: 'profile', label: 'Profili & Aktiviteti', icon: UserIcon },
                  { id: 'verify', label: 'Fazat & Verifikimi ✓', icon: BadgeCheck },
                  { id: 'settings', label: 'Qendra e Cilësimeve', icon: Settings },
                  { id: 'privacy', label: 'Privatësia & Të Drejtat', icon: ShieldCheck },
                ] as const
              ).map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={cn(
                      'inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold transition',
                      active
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800',
                    )}
                  >
                    <item.icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </section>

        {/* TAB 1: PROFILI & AKTIVITETI */}
        {tab === 'profile' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[380px_minmax(0,1fr)]">
            <form
              onSubmit={handleSaveProfile}
              className="space-y-4 self-start rounded-[24px] border border-slate-200/85 bg-white p-5 shadow-2xs sm:p-6 dark:border-white/10 dark:bg-slate-900"
            >
              <h2 className="text-base font-black text-slate-900 dark:text-white">Prezantimi i Profilit</h2>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                  Emri dhe Mbiemri
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-white/15 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                  Biografia publike
                </label>
                <textarea
                  rows={3}
                  maxLength={200}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Shkruaj shkurt për lagjen ose çështjet që mbështet..."
                  className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-white/15 dark:bg-slate-800 dark:text-white"
                />
                <p className="mt-1 text-right text-[11px] text-slate-400">{bio.length}/200</p>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-200">
                  Komuna ime
                </label>
                <button
                  type="button"
                  onClick={() => setIsPickingMunicipality((v) => !v)}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-100 dark:border-white/15 dark:bg-slate-800 dark:text-white"
                >
                  <span>{displayMunicipality}</span>
                  <MapPin className="h-4 w-4 text-blue-600" />
                </button>
                {isPickingMunicipality && (
                  <div className="mt-2 rounded-xl border border-slate-200 bg-white p-2 shadow-sm dark:border-white/15 dark:bg-slate-900">
                    <input
                      type="text"
                      value={muniQuery}
                      onChange={(e) => setMuniQuery(e.target.value)}
                      placeholder="Kërko komunën..."
                      className="mb-2 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs focus:outline-none dark:border-white/15 dark:bg-slate-800 dark:text-white"
                    />
                    <div className="max-h-40 space-y-0.5 overflow-y-auto">
                      <button
                        type="button"
                        onClick={() => {
                          setUserMunicipality(ALL_SCOPE);
                          setIsPickingMunicipality(false);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <span>Gjithë Kosova (38 komuna)</span>
                        {!isSpecificScope(userMunicipality) && <Check className="h-3.5 w-3.5 text-blue-600" />}
                      </button>
                      {municipalityResults.map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => {
                            setUserMunicipality(m);
                            setIsPickingMunicipality(false);
                          }}
                          className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <span>{m}</span>
                          {scopeKey(userMunicipality) === scopeKey(m) && (
                            <Check className="h-3.5 w-3.5 text-blue-600" />
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={isSaving || isUploading}
                className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-black text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
              >
                {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                <span>Ruaj Profilin</span>
              </button>
            </form>

            <div className="space-y-4">
              {/* Next Phase Motivation Card */}
              <div className="rounded-[24px] border border-slate-200/85 bg-white p-5 shadow-2xs sm:p-6 dark:border-white/10 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-black uppercase tracking-wider text-blue-600 dark:text-cyan-400">
                      Rrugëtimi i Ndikimit Qytetar
                    </p>
                    <h2 className="mt-0.5 text-lg font-black text-slate-900 dark:text-white">
                      {nextPhase
                        ? `Objektivi i radhës: ${nextPhase.code} — ${nextPhase.name}`
                        : 'Ke arritur rangun më të lartë: Ambasador Qytetar ✓'}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('verify')}
                    className="rounded-xl bg-blue-50 px-3.5 py-2 text-xs font-extrabold text-blue-700 hover:bg-blue-100 dark:bg-blue-500/15 dark:text-blue-300"
                  >
                    Shiko 5 Fazat →
                  </button>
                </div>

                <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-blue-600 transition-all"
                    style={{ width: `${Math.max(overallMeritPct, 3)}%` }}
                  />
                </div>
                <p className="mt-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                  <strong>{userPoints.toLocaleString()} / 12,000 pikë</strong> ·{' '}
                  <strong>{myReports.length} / 120 raportime të verifikuara</strong> drejt statusit Ambasador Qytetar ✓.
                </p>
              </div>

              {/* Recent Reports */}
              <div className="rounded-[24px] border border-slate-200/85 bg-white p-5 shadow-2xs sm:p-6 dark:border-white/10 dark:bg-slate-900">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-base font-black text-slate-900 dark:text-white">
                    Raportimet e mia ({myReports.length})
                  </h2>
                  <Link
                    to="/raportet-e-mia"
                    className="text-xs font-bold text-blue-600 hover:underline dark:text-cyan-400"
                  >
                    Të gjitha →
                  </Link>
                </div>

                {myReports.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center dark:border-white/10">
                    <FileText className="mx-auto h-7 w-7 text-slate-400" />
                    <p className="mt-2 text-sm font-bold text-slate-800 dark:text-white">
                      Fillo ndikimin tënd sot
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Çdo raportim i verifikuar të shton +50 pikë dhe të afron me Fazën II.
                    </p>
                    <button
                      type="button"
                      onClick={() => navigate('/raporto')}
                      className="mt-4 inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-blue-600 px-4 text-xs font-black text-white hover:bg-blue-700"
                    >
                      <Plus className="h-4 w-4" />
                      Dërgo Raportimin e Parë
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {myReports.slice(0, 5).map((r) => (
                      <Link
                        key={r.id}
                        to={r.trackingId ? `/trackid/detaje?code=${encodeURIComponent(r.trackingId)}` : '/raportet-e-mia'}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 transition hover:border-blue-300 hover:bg-white dark:border-white/10 dark:bg-slate-800/50"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-slate-900 dark:text-white">{r.title}</p>
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {r.location?.municipality || 'Kosovë'} · {r.category}
                          </p>
                        </div>
                        <span
                          className={cn(
                            'shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold',
                            r.status === 'Resolved' || r.status === 'Closed'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                              : r.status === 'Rejected'
                                ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                                : 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300',
                          )}
                        >
                          {statusLabel(r.status)}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: 5-PHASE PRESTIGE LADDER + PAID VERIFICATION */}
        {tab === 'verify' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
            <div className="space-y-4 rounded-[24px] border border-slate-200/85 bg-white p-5 shadow-2xs sm:p-6 dark:border-white/10 dark:bg-slate-900">
              <div>
                <p className="text-[11px] font-black uppercase tracking-wider text-blue-600 dark:text-cyan-400">
                  Programi i Nderit Qytetar · 100% me Meritë
                </p>
                <h2 className="mt-1 text-xl font-black text-slate-900 dark:text-white">
                  5 Fazat e Ndikimit drejt Shenjës Blu ✓
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-300">
                  Çdo raportim i verifikuar, votë dhe zgjidhje rrit statusin tënd publik. Ngjit fazat një nga një dhe fito përgjithmonë statusin elitë <strong>Ambasador Qytetar ✓</strong>.
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-slate-50 p-4 dark:border-white/10 dark:bg-slate-800/50">
                <div className="flex items-center justify-between text-xs font-extrabold text-slate-800 dark:text-white">
                  <span>Progresi yt drejt Fazës V (Ambasador Qytetar)</span>
                  <span className="font-mono text-blue-600 dark:text-cyan-400">{overallMeritPct}%</span>
                </div>
                <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                  <div
                    className="h-full rounded-full bg-blue-600 transition-all"
                    style={{ width: `${Math.max(overallMeritPct, 3)}%` }}
                  />
                </div>
                <div className="mt-2.5 grid grid-cols-2 gap-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <div>
                    Pikë: <strong className="text-slate-900 dark:text-white">{userPoints.toLocaleString()} / 12,000</strong>
                  </div>
                  <div>
                    Raportime të verifikuara: <strong className="text-slate-900 dark:text-white">{myReports.length} / 120</strong>
                  </div>
                </div>
              </div>

              <ol className="space-y-2.5">
                {CIVIC_PHASES.map((phase, idx) => {
                  const unlocked = idx <= currentPhaseIndex;
                  const isCurrent = idx === currentPhaseIndex;
                  const Icon = phase.icon;
                  return (
                    <li
                      key={phase.code}
                      className={cn(
                        'flex items-start gap-3.5 rounded-2xl border p-4 transition',
                        isCurrent
                          ? 'border-blue-500 bg-blue-50/60 dark:border-blue-500/60 dark:bg-blue-950/30'
                          : unlocked
                            ? 'border-emerald-200 bg-emerald-50/40 dark:border-emerald-500/20 dark:bg-emerald-950/15'
                            : 'border-slate-200/80 bg-white dark:border-white/10 dark:bg-slate-900/50',
                      )}
                    >
                      <span
                        className={cn(
                          'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                          isCurrent
                            ? 'bg-blue-600 text-white'
                            : unlocked
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-100 text-slate-400 dark:bg-slate-800',
                        )}
                      >
                        <Icon className="h-5 w-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-black text-slate-900 dark:text-white">
                            {phase.code} · {phase.name}
                          </p>
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[10.5px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {phase.minPoints === 0
                              ? 'Hapi fillestar'
                              : `${phase.minPoints.toLocaleString()} pikë · ${phase.minReports} raporte`}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{phase.perk}</p>
                      </div>
                    </li>
                  );
                })}
              </ol>

              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-slate-800/40">
                <p className="text-xs font-black text-slate-900 dark:text-white">Si grumbullohen pikët qytetare</p>
                <ul className="mt-2 space-y-1.5">
                  {POINTS_GUIDE.map((item) => (
                    <li key={item.action} className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                      <span>{item.action}</span>
                      <span className="font-mono font-black text-blue-600 dark:text-cyan-400">{item.pts}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Right: Zëri Verified Checkout */}
            <motion.form
              onSubmit={handlePurchaseVerification}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex flex-col justify-between space-y-5 self-start rounded-[24px] border border-blue-200/90 bg-white p-5 shadow-sm sm:p-6 dark:border-blue-500/30 dark:bg-slate-900"
            >
              <div className="space-y-4">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white">
                    <BadgeCheck className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-[11px] font-black uppercase tracking-wider text-blue-600 dark:text-cyan-400">
                      Aktivizim i Menjëhershëm
                    </p>
                    <h3 className="text-lg font-black text-slate-900 dark:text-white">Zëri Verified ✓</h3>
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  Dëshiron Shenjën Blu menjëherë me verifikim zyrtar identiteti brenda 24 orëve? Zgjidh planin tënd:
                </p>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setVerifyPlan('monthly')}
                    className={cn(
                      'rounded-2xl border p-3 text-left transition',
                      verifyPlan === 'monthly'
                        ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600 dark:bg-blue-500/15'
                        : 'border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-slate-800/50',
                    )}
                  >
                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Mujor</p>
                    <p className="mt-0.5 text-lg font-black text-slate-900 dark:text-white">4.99€</p>
                    <p className="text-[10.5px] text-slate-500">/ muaj</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setVerifyPlan('yearly')}
                    className={cn(
                      'relative rounded-2xl border p-3 text-left transition',
                      verifyPlan === 'yearly'
                        ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600 dark:bg-blue-500/15'
                        : 'border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-slate-800/50',
                    )}
                  >
                    <span className="absolute right-2 top-2 rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9px] font-black text-white">
                      -35%
                    </span>
                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Vjetor</p>
                    <p className="mt-0.5 text-lg font-black text-slate-900 dark:text-white">39€</p>
                    <p className="text-[10.5px] text-slate-500">/ vit</p>
                  </button>
                </div>

                <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                  <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 shrink-0 text-blue-600" /><span>Shenja Blu e Verifikimit pranë emrit kudo</span></li>
                  <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 shrink-0 text-blue-600" /><span>Verifikim i shpejtë identiteti (&lt; 24 orë)</span></li>
                  <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 shrink-0 text-blue-600" /><span>Prioritet në Qendrën e Mbështetjes</span></li>
                  <li className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 shrink-0 text-blue-600" /><span>Mbështet direkt pavarësinë e platformës</span></li>
                </ul>

                <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-white/10">
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-200">Mënyra e pagesës</p>
                  <div className="grid grid-cols-1 gap-1.5">
                    {(
                      [
                        { id: 'card', label: 'Kartelë Bankare (Visa / Mastercard)' },
                        { id: 'apple_google', label: 'Apple Pay / Google Pay' },
                        { id: 'bank', label: 'Transfertë Bankare (Kosovë / Diasporë)' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setPaymentMethod(m.id)}
                        className={cn(
                          'flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-bold transition',
                          paymentMethod === m.id
                            ? 'border-blue-600 bg-blue-50/70 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'
                            : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300',
                        )}
                      >
                        <span className="inline-flex items-center gap-2"><CreditCard className="h-3.5 w-3.5" />{m.label}</span>
                        {paymentMethod === m.id && <Check className="h-3.5 w-3.5" />}
                      </button>
                    ))}
                  </div>
                  <input
                    type="tel"
                    value={verifyPhone}
                    onChange={(e) => setVerifyPhone(e.target.value)}
                    placeholder="Nr. telefoni / Viber (opsional për konfirmim)"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-white/15 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              {verifyRefCode ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-center dark:border-emerald-500/30 dark:bg-emerald-950/30">
                  <CheckCircle2 className="mx-auto h-6 w-6 text-emerald-600" />
                  <p className="mt-1.5 text-xs font-black text-emerald-900 dark:text-emerald-200">
                    Porosia u regjistrua · Kodi {verifyRefCode}
                  </p>
                  <p className="mt-1 text-[11px] text-emerald-700 dark:text-emerald-300">
                    Ekipi do t’ju kontaktojë brenda 24 orëve për konfirmim dhe aktivizim.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <button
                    type="submit"
                    disabled={verifySubmitting}
                    className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-black text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
                  >
                    {verifySubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <BadgeCheck className="h-4 w-4" />}
                    <span>Blej Zëri Verified — {verifyPlan === 'yearly' ? '39€ / vit' : '4.99€ / muaj'}</span>
                  </button>
                  {isStaff && (
                    <p className="text-center text-[10.5px] text-slate-400">
                      Si staf/admin, llogaria juaj tashmë ka Shenjën Blu; formulari mbetet aktiv për testim.
                    </p>
                  )}
                </div>
              )}
            </motion.form>
          </div>
        )}

        {/* TAB 3: PRO 2-COLUMN SETTINGS CENTER (Apple / Meta Architecture) */}
        {tab === 'settings' && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
            {/* Left Settings Navigation Rail */}
            <aside className="space-y-1.5 self-start rounded-[24px] border border-slate-200/85 bg-white p-3 shadow-2xs dark:border-white/10 dark:bg-slate-900">
              <p className="px-3 pb-1 pt-1 text-[10.5px] font-black uppercase tracking-wider text-slate-400">
                Qendra e Cilësimeve
              </p>
              {(
                [
                  { id: 'account', label: 'Llogaria & Pamja', icon: Palette },
                  { id: 'security', label: 'Siguria & Qasja', icon: KeyRound },
                  { id: 'notifications', label: 'Njoftimet', icon: Bell },
                  { id: 'visibility', label: 'Dukshmëria & Privatësia', icon: Eye },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSettingsSec(item.id)}
                  className={cn(
                    'flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-extrabold transition',
                    settingsSec === item.id
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800',
                  )}
                >
                  <item.icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              ))}
              <div className="border-t border-slate-100 pt-2 dark:border-white/10">
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-extrabold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/30"
                >
                  <LogOut className="h-4 w-4 shrink-0" />
                  <span>Dil nga llogaria</span>
                </button>
              </div>
            </aside>

            {/* Right Settings Detail Panel */}
            <div className="space-y-4 rounded-[24px] border border-slate-200/85 bg-white p-5 shadow-2xs sm:p-6 dark:border-white/10 dark:bg-slate-900">
              {settingsSec === 'account' && (
                <div className="space-y-5">
                  <div>
                    <h2 className="text-lg font-black text-slate-900 dark:text-white">Llogaria & Personalizimi i Pamjes</h2>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Menaxho temën e profilit, modalitetin Ditë/Natë dhe gjuhën.
                    </p>
                  </div>

                  {/* Cover Banner Theme Picker */}
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-slate-700 dark:text-slate-200">Tema e kopertinës së profilit</p>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      {(Object.keys(COVER_THEMES) as Array<CitizenPrefs['coverTheme']>).map((key) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => savePrefs({ coverTheme: key })}
                          className={cn(
                            'overflow-hidden rounded-2xl border-2 text-left transition',
                            prefs.coverTheme === key ? 'border-blue-600 ring-2 ring-blue-500/20' : 'border-slate-200 dark:border-white/10',
                          )}
                        >
                          <div className={cn('h-12 w-full bg-gradient-to-r', COVER_THEMES[key].cls)} />
                          <p className="px-2.5 py-1.5 text-[11px] font-bold text-slate-800 dark:text-slate-200">
                            {COVER_THEMES[key].label}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 p-4 dark:border-white/10">
                    <div className="flex items-center gap-3">
                      {isDark ? <Moon className="h-5 w-5 text-blue-400" /> : <Sun className="h-5 w-5 text-amber-500" />}
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white">Pamja (Ditë / Natë)</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Aktualisht: {isDark ? 'Modaliteti Natë' : 'Modaliteti Ditë'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={toggleTheme}
                      className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 dark:border-white/15 dark:bg-slate-800 dark:text-white"
                    >
                      Ndërro
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 p-4 dark:border-white/10">
                    <div className="flex items-center gap-3">
                      <Globe className="h-5 w-5 text-blue-600" />
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white">Komuna parazgjedhur</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{displayMunicipality}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTab('profile')}
                      className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 dark:border-white/15 dark:bg-slate-800 dark:text-white"
                    >
                      Ndrysho
                    </button>
                  </div>
                </div>
              )}

              {settingsSec === 'security' && (
                <div className="space-y-4">
                  <div>
                    <h2 className="text-lg font-black text-slate-900 dark:text-white">Siguria & Qasja e Llogarisë</h2>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Email-i yt mbetet gjithmonë privat dhe nuk shfaqet kurrë publikisht.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-slate-800/50">
                    <div className="flex items-center gap-3">
                      <Mail className="h-5 w-5 text-blue-600" />
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white">Email-i i regjistrimit (Privat)</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{currentUser?.email || 'I mbrojtur'}</p>
                      </div>
                    </div>
                    <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-[10px] font-black uppercase text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                      Privat · I Mbrojtur
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 p-4 dark:border-white/10">
                    <div className="flex items-center gap-3">
                      <Lock className="h-5 w-5 text-slate-500" />
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white">Ndërrimi i fjalëkalimit</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Dërgo link të sigurt në email për të vendosur fjalëkalim të ri.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handlePasswordReset}
                      disabled={isSendingReset}
                      className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-black text-white hover:bg-blue-600 dark:bg-white dark:text-slate-950"
                    >
                      {isSendingReset ? 'Duke dërguar...' : 'Dërgo linkun'}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-4 dark:border-emerald-500/20 dark:bg-emerald-950/20">
                    <div className="flex items-center gap-3">
                      <ShieldCheck className="h-5 w-5 text-emerald-600" />
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white">Fshirja automatike e EXIF / GPS</p>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          Çdo foto që ngarkon pastrohet automatikisht nga koordinatat personale para ruajtjes.
                        </p>
                      </div>
                    </div>
                    <span className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[10px] font-black uppercase text-white">
                      Gjithmonë Aktiv
                    </span>
                  </div>
                </div>
              )}

              {settingsSec === 'notifications' && (
                <div className="space-y-3.5">
                  <div>
                    <h2 className="text-lg font-black text-slate-900 dark:text-white">Preferencat e Njoftimeve</h2>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Zgjidh saktësisht çfarë njoftimesh dëshiron të marrësh.
                    </p>
                  </div>

                  {[
                    {
                      key: 'notifyStatus' as const,
                      title: 'Përditësimet e raportimeve të mia',
                      desc: 'Njoftohu menjëherë kur raportimi yt kalon fazë ose merr përgjigje zyrtare.',
                    },
                    {
                      key: 'notifyEmergency' as const,
                      title: 'Njoftimet emergjente të komunës (KEDS / KRU / Rrugë)',
                      desc: 'Sinjalizime të rëndësishme për ndërprerje rryme, uji ose bllokime rrugësh.',
                    },
                    {
                      key: 'notifyWeekly' as const,
                      title: 'Përmbledhja javore e qytetit',
                      desc: 'Raport i shkurtër javor me zgjidhjet dhe renditjen e 38 komunave.',
                    },
                  ].map((item) => (
                    <div key={item.key} className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200/80 p-4 dark:border-white/10">
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white">{item.title}</p>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{item.desc}</p>
                      </div>
                      <ToggleSwitch
                        checked={prefs[item.key]}
                        onChange={() => savePrefs({ [item.key]: !prefs[item.key] })}
                        label={item.title}
                      />
                    </div>
                  ))}
                </div>
              )}

              {settingsSec === 'visibility' && (
                <div className="space-y-3.5">
                  <div>
                    <h2 className="text-lg font-black text-slate-900 dark:text-white">Dukshmëria & Privatësia Publike</h2>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Kontrollo se si shfaqesh para qytetarëve të tjerë në platformë.
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200/80 p-4 dark:border-white/10">
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">Profil publik qytetar</p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Lejo shfaqjen e emrit dhe komunës te idetë dhe kontributet e tua publike.
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={prefs.publicProfile}
                      onChange={() => savePrefs({ publicProfile: !prefs.publicProfile })}
                      label="Profil publik qytetar"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200/80 p-4 dark:border-white/10">
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">Shfaq distinktivin e Fazës Qytetare</p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Trego rangun tënd ({currentPhase.code} · {currentPhase.name}) pranë emrit.
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={prefs.showPhaseBadge}
                      onChange={() => savePrefs({ showPhaseBadge: !prefs.showPhaseBadge })}
                      label="Shfaq Fazën Qytetare"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200/80 p-4 dark:border-white/10">
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">Fshihu nga rrjeti social Debati Qytetar</p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Kur është aktiv, profili yt nuk shfaqet në sugjerimet, kërkimet ose listën e njerëzve në Debati Qytetar.
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={prefs.hideFromDebati}
                      onChange={() => {
                        const nextVal = !prefs.hideFromDebati;
                        savePrefs({ hideFromDebati: nextVal });
                        if (currentUser && !isGuest) {
                          updateDoc(doc(db, 'users', currentUser.id), { hideFromDebati: nextVal }).catch(() => undefined);
                        }
                      }}
                      label="Fshihu nga Debati Qytetar"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: PRIVACY & LAW NO. 06/L-082 RIGHTS */}
        {tab === 'privacy' && (
          <div className="space-y-5 rounded-[24px] border border-slate-200/85 bg-white p-5 shadow-2xs sm:p-7 dark:border-white/10 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4 dark:border-white/10">
              <div>
                <p className="text-[11px] font-black uppercase tracking-wider text-blue-600 dark:text-cyan-400">
                  Ligji Nr. 06/L-082 · Mbrojtja e të Dhënave Personale
                </p>
                <h2 className="mt-0.5 text-xl font-black text-slate-900 dark:text-white">
                  Të drejtat tuaja të plota si subjekt i të dhënave
                </h2>
              </div>
              <Link
                to="/privatesia"
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-blue-700 hover:bg-blue-50 dark:border-white/15 dark:text-cyan-400"
              >
                <span>Politika e plotë</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 p-4 dark:border-white/10">
                <div>
                  <div className="flex items-center gap-2 text-sm font-black text-slate-900 dark:text-white">
                    <Eye className="h-4 w-4 text-blue-600" />
                    <span>E drejta e informimit</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    Shih dhe verifiko çfarë të dhënash ruhen për llogarinë tënde.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleExportMyData}
                  className="mt-3 text-left text-xs font-extrabold text-blue-600 hover:underline dark:text-cyan-400"
                >
                  Shkarko pasqyrën (JSON) →
                </button>
              </div>

              <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 p-4 dark:border-white/10">
                <div>
                  <div className="flex items-center gap-2 text-sm font-black text-slate-900 dark:text-white">
                    <ShieldCheck className="h-4 w-4 text-blue-600" />
                    <span>E drejta e korrigjimit</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    Përditëso emrin, biografinë, foton ose komunën në çdo moment.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('profile')}
                  className="mt-3 text-left text-xs font-extrabold text-blue-600 hover:underline dark:text-cyan-400"
                >
                  Ndrysho të dhënat →
                </button>
              </div>

              <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 p-4 dark:border-white/10">
                <div>
                  <div className="flex items-center gap-2 text-sm font-black text-slate-900 dark:text-white">
                    <Clock className="h-4 w-4 text-blue-600" />
                    <span>Kufizimi i përpunimit</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    Pezullo përkohësisht përpunimin jo-thelbësor të profilit.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => savePrefs({ restrictProcessing: !prefs.restrictProcessing })}
                  className="mt-3 text-left text-xs font-extrabold text-blue-600 hover:underline dark:text-cyan-400"
                >
                  {prefs.restrictProcessing ? 'Aktiv (Kliko për ta hequr)' : 'Aktivizo kufizimin →'}
                </button>
              </div>

              <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 p-4 dark:border-white/10">
                <div>
                  <div className="flex items-center gap-2 text-sm font-black text-slate-900 dark:text-white">
                    <Scale className="h-4 w-4 text-blue-600" />
                    <span>E drejta e portabilitetit</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    Merr të gjitha të dhënat e tua në format të hapur JSON.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleExportMyData}
                  className="mt-3 inline-flex items-center gap-1 text-xs font-extrabold text-blue-600 hover:underline dark:text-cyan-400"
                >
                  <Download className="h-3.5 w-3.5" />
                  Eksporto JSON
                </button>
              </div>

              <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 p-4 dark:border-white/10">
                <div>
                  <div className="flex items-center gap-2 text-sm font-black text-slate-900 dark:text-white">
                    <AlertTriangle className="h-4 w-4 text-blue-600" />
                    <span>E drejta e kundërshtimit</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    Paraqit kundërshtim zyrtar kur mendon se nuk ka bazë ligjore.
                  </p>
                </div>
                <Link
                  to="/kontakt"
                  className="mt-3 inline-block text-xs font-extrabold text-blue-600 hover:underline dark:text-cyan-400"
                >
                  Dërgo kundërshtim zyrtar →
                </Link>
              </div>

              <div className="flex flex-col justify-between rounded-2xl border border-rose-200/80 bg-rose-50/40 p-4 dark:border-rose-500/30 dark:bg-rose-950/20">
                <div>
                  <div className="flex items-center gap-2 text-sm font-black text-rose-700 dark:text-rose-300">
                    <Trash2 className="h-4 w-4" />
                    <span>E drejta e fshirjes (Harimit)</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-rose-700/80 dark:text-rose-200/80">
                    Fshi përgjithmonë llogarinë dhe të dhënat nga serverët tanë.
                  </p>
                </div>
                {!deleteStepOpen ? (
                  <button
                    type="button"
                    onClick={() => setDeleteStepOpen(true)}
                    className="mt-3 text-left text-xs font-black text-rose-700 hover:underline dark:text-rose-300"
                  >
                    Fshi llogarinë time →
                  </button>
                ) : (
                  <div className="mt-3 space-y-2">
                    <input
                      type="text"
                      value={deleteConfirmText}
                      onChange={(e) => setDeleteConfirmText(e.target.value)}
                      placeholder='Shkruani "FSHIJ" për konfirmim'
                      className="w-full rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs text-slate-900 dark:bg-slate-900 dark:text-white"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={handleDeleteAccount}
                        disabled={isDeletingAccount}
                        className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-black text-white hover:bg-rose-700"
                      >
                        {isDeletingAccount ? 'Duke fshirë...' : 'Konfirmo'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteStepOpen(false);
                          setDeleteConfirmText('');
                        }}
                        className="rounded-lg bg-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        Anulo
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </AuraPage>
  );
}
