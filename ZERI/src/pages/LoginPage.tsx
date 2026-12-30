import { dt } from '@/src/lib/dt';
import { AuthShell, AuthField, AuthError, AuthDivider, GoogleIcon, authPrimaryBtn, authGoogleBtn, authGhostBtn } from '@/src/components/auth/AuthShell';
import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useStore } from '../lib/store';
import { Lock, Mail, CheckCircle2, ChevronRight } from 'lucide-react';
import { useLanguage } from '../lib/LanguageContext';
import { usePageMeta } from '../lib/usePageMeta';
import { auth, db, signInWithGoogle, readGoogleRedirectResult, getUserRole } from '../lib/firebase';
import { PROFILE_SYNC_FAILED, profileSyncError, syncOrCreateProfile } from '../lib/authSync';
import toast from 'react-hot-toast';
import { signInAsGuest } from '../lib/guestSession';
import { signInWithEmailAndPassword, sendPasswordResetEmail, GoogleAuthProvider, signOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { canAccessAdmin } from '../lib/adminPermissions';
import { homeForRole } from '../lib/roleHome';
import SubmissionOverlay from '../components/SubmissionOverlay';

export default function LoginPage() {
  const { t, language } = useLanguage();
  usePageMeta('Hyrja', 'Hyr në platformën Zëri Qytetarëve me email dhe fjalëkalim ose me Google.');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState<'login' | 'forgot' | 'reset-success'>('login');
  const [resetCooldown, setResetCooldown] = useState(0);

  useEffect(() => {
    if (resetCooldown <= 0) return;
    const timer = window.setTimeout(() => setResetCooldown(v => v - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resetCooldown]);

  const currentUser = useStore(state => state.currentUser);
  const login = useStore(state => state.login);
  const addAuditLog = useStore(state => state.addAuditLog);
  const navigate = useNavigate();

  useEffect(() => {
    // A redirect Google sign-in lands back on this page with the result
    // waiting in the auth session. Complete it here, then run the same
    // backend sync and login the popup path performs.
    let cancelled = false;
    readGoogleRedirectResult()
      .then(async (credential) => {
        if (!credential || cancelled) return;
        const user = credential.user;
        const sync = await syncOrCreateProfile(user, { name: user.displayName || '', avatar: user.photoURL || '' });
        if (!sync.ok) throw profileSyncError(sync);
        const userDoc = await getDoc(doc(db, 'users', user.uid));
        const userData = userDoc.exists() ? userDoc.data() : {};
        if (userData?.isBanned) {
          await signOut(auth);
          setError(t('login_error_banned'));
          addAuditLog('Banned Login Attempt', 'danger', `Banned account tried to sign in`);
          return;
        }
        login({
          id: user.uid,
          name: userData.name || user.displayName || '',
          email: user.email || '',
          role: userData.role || (await getUserRole()) || 'citizen',
          points: userData.points || 0,
          badges: userData.badges || [],
          isVerified: Boolean(userData?.isVerified),
          phone: userData.phone,
          avatar: userData.avatar || user.photoURL || '',
          trustScore: userData.trustScore,
          permissions: userData.permissions,
          isBanned: userData.isBanned,
        });
      })
      .catch((err) => {
        if (!cancelled && err?.code === PROFILE_SYNC_FAILED) {
          setError(err.message);
        } else if (!cancelled && err?.code && err.code !== 'auth/no-auth-event') {
          console.error('[LOGIN] Google redirect sign-in failed:', err?.code, err?.message);
          setError(`Hyrja me Google dështoi (${err?.code}). Provoni përsëri.`);
        }
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    // The app creates an anonymous guest session on first load. Keep guests on
    // the login form instead of redirecting them before they can choose an account.
    if (!currentUser || currentUser.role === 'guest') return;

    /**
     * Send each role to the console it actually uses.
     *
     * Every staff role used to land on `/admin`, including an agent whose job is
     * field work — so an agent signing in arrived at a screen built for
     * administrators, with sections they cannot open, and had to find their own
     * panel from a menu. The desti nation below is the role's home.
     *
     * A grant is honoured too: an agent given the moderation centre by an
     * administrator is sent there rather than to a console they may not use.
     */
    const granted = (name: string) => (currentUser.permissions ?? []).includes(name as never);

    const home = homeForRole(currentUser.role);
    // An agent given monitoring by an administrator works in the manager's place.
    if (home === '/agent' && (granted('monitorim') || granted('monitoring'))) {
      navigate('/menagjer');
      return;
    }
    if (home !== '/') {
      navigate(home);
      return;
    }

    // A citizen carrying a grant still reaches the work they were given.
    if (canAccessAdmin(currentUser)) {
      navigate('/agent');
      return;
    }

    navigate('/');
  }, [currentUser, navigate]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (view === 'login') {
      setLoading(true);
      setError('');

      try {
        const userCredential = await signInWithEmailAndPassword(auth, email, password);
        const userDoc = await getDoc(doc(db, "users", userCredential.user.uid));

        if (userDoc.exists()) {
          const userData = userDoc.data() as any;
          if (userData.isBanned) {
            await signOut(auth);
            setError(t('login_error_banned'));
            addAuditLog('Banned Login Attempt', 'danger', `Banned account tried to sign in`);
          } else {
            login({
              id: userCredential.user.uid,
              name: userData.name || '',
              email: userCredential.user.email || '',
              role: userData.role || 'citizen',
              points: userData.points || 0,
              badges: userData.badges || [],
              isVerified: userCredential.user.emailVerified || userData.isVerified,
              phone: userData.phone,
              avatar: userData.avatar,
              trustScore: userData.trustScore,
              permissions: userData.permissions,
              isBanned: userData.isBanned,
            });
          }
        } else {
          setError(t('login_error_invalid'));
        }
      } catch (err) {
        /**
         * One generic message for every failure mode.
         *
         * Distinguishing "wrong password" from "no such account" is a
         * user-enumeration oracle: an attacker walks a list of emails and learns
         * which are registered, which is the first step of a credential-stuffing
         * run against a national platform. The real cause is logged server-side.
         */
        setError(t('login_error_invalid'));
        addAuditLog('Failed Login', 'danger', 'Invalid credentials');
      }
      setLoading(false);
    } else if (view === 'forgot') {
      const cleanEmail = email.trim();
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        setError('Ju lutem shkruani një adresë email të vlefshme.');
        return;
      }
      setLoading(true);
      setError('');

      try {
        const apiRes = await fetch('/api/v1/auth/request-password-reset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: cleanEmail, lang: language }),
        });
        const apiData = (await apiRes.json().catch(() => ({}))) as { ok?: boolean; sentViaBrandMail?: boolean; fallbackToClient?: boolean; error?: string };

        if (apiRes.status === 429 && apiData.error) {
          setError(apiData.error);
          setLoading(false);
          return;
        }

        if (!apiData.sentViaBrandMail) {
          await sendPasswordResetEmail(auth, cleanEmail, {
            url: `${window.location.origin}/login`,
            handleCodeInApp: false,
          });
        }
        setResetCooldown(60);
        setView('reset-success');
        toast.success('Lidhja për rivendosjen e fjalëkalimit u dërgua në email.');
      } catch (err: any) {
        if (err?.code === 'auth/too-many-requests') {
          setError('Shumë kërkesa të njëpasnjëshme. Ju lutem prisni disa minuta para se të provoni përsëri.');
        } else if (err?.code === 'auth/invalid-email') {
          setError('Adresa e email-it nuk është e vlefshme.');
        } else {
          // Do not reveal whether the email exists — confirm cleanly
          setResetCooldown(60);
          setView('reset-success');
        }
      }
      setLoading(false);
    }
  };

  /**
   * Google sign-in. Firebase returns the profile (name, email, photo), and the
   * backend sync creates the Firestore document server-side so the role is
   * never chosen by the client — the same flow as email registration.
   */
  const handleGoogle = async () => {
    setError('');
    setLoading(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const credential = await signInWithGoogle(provider);
      const user = credential.user;
      const sync = await syncOrCreateProfile(user, { name: user.displayName || '', avatar: user.photoURL || '' });

      // The login effect below reads currentUser and routes: staff to /admin,
      // everyone else to /. If the document does not exist yet the sync call
      // above just created it, so re-reading it here keeps the role fresh.
      const userDoc = await getDoc(doc(db, 'users', user.uid)).catch(() => null);
      // An existing profile (every administrator has one) is enough to continue: the sync only
      // creates first-time profiles. Without a profile and without a sync there is no account.
      if (!userDoc?.exists() && !sync.ok) throw profileSyncError(sync);
      if (!sync.ok) console.warn('[LOGIN] profile sync failed but the profile exists; continuing.', sync.status, sync.serverMessage);
      const userData = userDoc?.exists() ? userDoc.data() : {};
      if (userData?.isBanned) {
        await signOut(auth);
        setError(t('login_error_banned'));
        addAuditLog('Banned Login Attempt', 'danger', `Banned account tried to sign in`);
        return;
      }
      login({
        id: user.uid,
        name: userData.name || user.displayName || '',
        email: user.email || '',
        role: userData.role || (await getUserRole()) || 'citizen',
        points: userData.points || 0,
        badges: userData.badges || [],
        isVerified: Boolean(userData?.isVerified),
        phone: userData.phone,
        avatar: userData.avatar || user.photoURL || '',
        trustScore: userData.trustScore,
        permissions: userData.permissions,
        isBanned: userData.isBanned,
      });
    } catch (err) {
      if (err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request') {
        // The citizen closed the window themselves; not an error worth a banner.
      } else if (err?.code === 'auth/popup-blocked') {
        setError('Shfletësi bllokoi dritaren e Google. Lejo popup dhe provoni përsëri.');
      } else if (err?.code === 'auth/operation-not-allowed') {
        setError('Hyrja me Google nuk është e aktivizuar në projekt. Aktivizoje në Firebase Console → Authentication.');
      } else if (err?.code === 'auth/unauthorized-domain') {
        setError('Ky domain nuk është i autorizuar. Shtoje në Firebase Console → Authentication → Settings → Authorized domains.');
      } else if (err?.code === 'auth/network-request-failed') {
        setError('Problem me rrjetin. Kontrollo internetin dhe provo përsëri.');
      } else if (err?.code === 'auth/firebase-app-check-token-is-invalid') {
        console.error('[LOGIN] App Check is enforced for Authentication but no valid token was sent. Set VITE_FIREBASE_APPCHECK_SITE_KEY (and register the debug token on localhost) or unenforce Authentication in Firebase Console → App Check.');
        setError('Firebase App Check është i detyrueshëm për hyrjen por ky aplikacion nuk po dërgon token të vlefshëm. Kontakto administratorin.');
      } else if (err?.code === 'auth/configuration-not-found' || err?.code === 'auth/invalid-api-key') {
        setError('Konfigurimi i Firebase mungon ose është i gabuar — kontakto administratorin.');
      } else if (err?.code === PROFILE_SYNC_FAILED) {
        setError(err.message);
      } else {
        console.error('[LOGIN] Google sign-in failed:', err?.code, err?.message);
        // Never "unknown": say what the browser was told.
        setError(`Hyrja me Google dështoi (${[err?.name, err?.code, err?.message].filter(Boolean).join(' | ').slice(0, 200) || 'pa përshkrim nga shfletuesi'}). Provoni përsëri.`);
      }
    } finally {
      setLoading(false);
    }
  };

  const isLogin = view === 'login';
  return (
    <>
      <SubmissionOverlay busy={loading} kind="login" />
    <AuthShell
      title={dt(isLogin ? 'Mirësevini' : view === 'reset-success' ? 'Verifikoni Emailin' : 'Rikthe Qasjen')}
      subtitle={isLogin ? dt('Identifikohuni për të vazhduar në platformë.') : view === 'reset-success' ? undefined : dt('Do t\'ju dërgojmë një lidhje të sigurt për fjalëkalimin e ri.')}
      onBack={view !== 'login' ? () => setView('login') : undefined}
      backLabel={t('login_back')}
      footer={isLogin ? <>{dt(`Nuk keni llogari?`)} <Link to="/register" className="ml-1 font-bold text-blue-600 hover:underline dark:text-cyan-400">{dt(`Krijoni llogari`)}</Link></> : undefined}
    >
      {error && <AuthError>{error}</AuthError>}

      {view === 'reset-success' ? (
        <div className="flex flex-col items-center gap-4 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-400">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <div className="space-y-1.5">
            <p className="text-sm font-semibold leading-relaxed text-slate-700 dark:text-slate-200">
              {dt(`Ju kemi dërguar një email me lidhjen e sigurtë për të ndryshuar fjalëkalimin tuaj.`)}
            </p>
            <p className="font-mono text-xs font-black text-blue-700 dark:text-cyan-400">{email.trim()}</p>
          </div>
          <p className="w-full rounded-xl bg-slate-50 px-3.5 py-2.5 text-[11px] font-medium text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
            Hapni email-in dhe klikoni lidhjen për të vendosur fjalëkalimin e ri. Nëse nuk e shihni brenda 1 minute, kontrolloni edhe dosjen Spam/Junk.
          </p>
          <div className="flex w-full flex-col gap-2 pt-1">
            <button
              type="button"
              disabled={resetCooldown > 0 || loading}
              onClick={async () => {
                if (resetCooldown > 0) return;
                setLoading(true);
                try {
                  await sendPasswordResetEmail(auth, email.trim(), {
                    url: `${window.location.origin}/login`,
                    handleCodeInApp: false,
                  });
                  setResetCooldown(60);
                  toast.success('Lidhja u ridërgua në email.');
                } catch {
                  setResetCooldown(60);
                } finally {
                  setLoading(false);
                }
              }}
              className="text-xs font-bold text-blue-600 hover:underline disabled:cursor-not-allowed disabled:text-slate-400 dark:text-cyan-400"
            >
              {resetCooldown > 0 ? `Ridërgo lidhjen pas ${resetCooldown}s` : 'Nuk e morët email-in? Ridërgo lidhjen'}
            </button>
            <button type="button" onClick={() => { setError(''); setView('login'); }} className={authGhostBtn}>
              {dt(`Kthehu tek Hyrja`)}
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleLogin} className="space-y-4">
          <AuthField
            label={dt(`Adresa e Emailit`)}
            icon={Mail}
            required
            type="email"
            autoComplete="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder={dt(`email@shembull.com`)}
          />
          {isLogin && (
            <AuthField
              label={dt(`Fjalëkalimi`)}
              icon={Lock}
              required
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="••••••••"
              action={<button type="button" onClick={() => setView('forgot')} className="text-xs font-bold text-blue-600 hover:underline dark:text-cyan-400">{dt(`Keni harruar?`)}</button>}
            />
          )}

          <button type="submit" disabled={loading} className={`${authPrimaryBtn} mt-2`}>
            {loading
              ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
              : <><span>{dt(isLogin ? 'Kyçu në Sistem' : 'Rikthe Fjalëkalimin')}</span><ChevronRight className="h-4 w-4" /></>}
          </button>

          {isLogin && (
            <>
              <AuthDivider>{dt(`Ose`)}</AuthDivider>
              <button type="button" onClick={handleGoogle} disabled={loading} className={authGoogleBtn}>
                <GoogleIcon /><span>{dt(`Vazhdo me Google`)}</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  const guest = await signInAsGuest();
                  if (guest.ok === false) {
                    toast.error(guest.reason);
                    return;
                  }
                  navigate('/');
                }}
                className={`${authGhostBtn} mt-3`}
              >
                {dt(`Vazhdo si Mysafir (Guest)`)}
              </button>
            </>
          )}
        </form>
      )}
    </AuthShell>
    </>
  );
}
