import { dt } from '@/src/lib/dt';
import { AuthShell, AuthField, AuthError, AuthDivider, GoogleIcon, authPrimaryBtn, authGoogleBtn } from '@/src/components/auth/AuthShell';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useStore } from '../lib/store';
import { Phone, Mail, Lock, User, Calendar, Loader2 } from 'lucide-react';
import { useLanguage } from '../lib/LanguageContext';
import { usePageMeta } from '../lib/usePageMeta';
import { auth, signInWithGoogle, readGoogleRedirectResult } from '../lib/firebase';
import { createUserWithEmailAndPassword, sendEmailVerification, GoogleAuthProvider, EmailAuthProvider, linkWithCredential, linkWithPopup } from 'firebase/auth';
import { isGuestFirebaseUser } from '../lib/guestSession';
import { PROFILE_SYNC_FAILED, profileSyncError, syncOrCreateProfile } from '../lib/authSync';
import { cn } from '../lib/utils';
import {
  normalisePhone,
  validateDateOfBirth,
  validateEmailShape,
  validateName,
  validatePassword,
  validatePhone,
} from '../lib/validation';
import { CheckCircle2 as CheckIcon } from 'lucide-react';
import SubmissionOverlay from '../components/SubmissionOverlay';

export default function RegisterPage() {
  usePageMeta('Regjistrohu', 'Krijo llogari qytetari në Zëri Qytetarëve — raporto probleme, ndiq përgjigjet dhe merr pjesë në debat.');
  const navigate = useNavigate();
  const { t } = useLanguage();
  const register = useStore(state => state.register);

  const [name, setName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [step, setStep] = useState<1 | 2>(1);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [otpBusy, setOtpBusy] = useState(false);
  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);
  /** Every client-side rule is also enforced by Firebase Auth server-side. */
  const [touched, setTouched] = useState({ name: false, dob: false, email: false, phone: false, password: false });
  /** "Ridërgo emailin" cooldown so the button cannot be spammed. */
  const [resendIn, setResendIn] = useState(0);

  const passwordCheck = validatePassword(password);

  const fieldErrors = {
    name: touched.name && !validateName(name) ? 'Shkruani emrin dhe mbiemrin (të paktën dy fjalë).' : '',
    dob: touched.dob && !validateDateOfBirth(dateOfBirth)
      ? 'Shkruani datëlindjen tuaj — duhet të keni të paktën 16 vjet.'
      : '',
    email: touched.email && !validateEmailShape(email) ? 'Shkruani një adresë email të vlefshme.' : '',
    phone: touched.phone && !validatePhone(phone) ? 'Shkruani numrin tuaj, p.sh. +383 44 123 456.' : '',
    password: touched.password && !passwordCheck.ok
      ? passwordCheck.problems[0] ?? 'Fjalëkalimi nuk është i mjaftueshëm.'
      : '',
    confirmPassword: touched.password && confirmPassword.length > 0 && confirmPassword !== password
      ? 'Fjalëkalimet nuk përputhen.'
      : '',
  };

  const isStep1Valid = validateName(name) && validateDateOfBirth(dateOfBirth) && validateEmailShape(email);
  const isFormValid =
    isStep1Valid && validatePhone(phone) && passwordCheck.ok && confirmPassword === password;

  /** 60-second countdown after each resend so Firebase's rate limit is respected. */
  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn(v => v - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  const completeVerifiedRegistration = useCallback(() => {
    const cur = useStore.getState().currentUser;
    if (cur) {
      useStore.getState().setCurrentUser({ ...cur, isVerified: true });
    }
    toast.success('Email-i u verifikua! Mirë se erdhe në Zërin e Qytetarëve.');
    navigate('/profili');
  }, [navigate]);

  /** Background auto-check: if citizen clicks the verification link in email, accept automatically. */
  useEffect(() => {
    if (!isVerifyingOtp) return;
    const interval = window.setInterval(async () => {
      try {
        const user = auth.currentUser;
        if (!user) return;
        await user.reload();
        if (user.emailVerified) {
          window.clearInterval(interval);
          completeVerifiedRegistration();
        }
      } catch {
        /* ignore transient reload errors */
      }
    }, 3000);
    return () => window.clearInterval(interval);
  }, [isVerifyingOtp, completeVerifiedRegistration]);

  const sendOtpCode = async () => {
    try {
      const user = auth.currentUser;
      if (!user) return;
      const token = await user.getIdToken();
      await fetch('/api/v1/auth/send-otp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ email: email.trim() }),
      });
    } catch {
      /* Firebase email verification link still sent as fallback */
    }
  };

  const verifyOtpCode = async (fullCode: string) => {
    if (otpBusy || fullCode.length !== 6) return;
    setOtpBusy(true);
    setError('');
    try {
      const user = auth.currentUser;
      if (!user) {
        setError('Sesioni skadoi. Ju lutem hyni përsëri.');
        return;
      }
      const token = await user.getIdToken();
      const res = await fetch('/api/v1/auth/verify-otp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ code: fullCode }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !body.ok) {
        setError(body.error || 'Kodi është i pasaktë. Provoni përsëri.');
        setOtpDigits(['', '', '', '', '', '']);
        otpRefs.current[0]?.focus();
        return;
      }
      await user.reload().catch(() => {});
      completeVerifiedRegistration();
    } catch {
      setError('Verifikimi dështoi. Kontrolloni lidhjen dhe provoni përsëri.');
    } finally {
      setOtpBusy(false);
    }
  };

  const handleOtpChange = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      setOtpDigits((prev) => {
        const next = [...prev];
        next[index] = '';
        return next;
      });
      return;
    }
    // Support pasting full 6-digit code
    if (cleaned.length > 1) {
      const pasted = cleaned.slice(0, 6).split('');
      const next = ['', '', '', '', '', ''];
      pasted.forEach((d, i) => { next[i] = d; });
      setOtpDigits(next);
      if (pasted.length === 6) {
        void verifyOtpCode(next.join(''));
      } else {
        otpRefs.current[pasted.length]?.focus();
      }
      return;
    }
    const next = [...otpDigits];
    next[index] = cleaned;
    setOtpDigits(next);
    if (index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
    const joined = next.join('');
    if (joined.length === 6) {
      void verifyOtpCode(joined);
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  };

  const handleResendVerification = async () => {
    if (resendIn > 0) return;
    try {
      await sendOtpCode();
      const user = auth.currentUser;
      if (user) await sendEmailVerification(user).catch(() => {});
      setResendIn(60);
      toast.success('Kodi i ri u dërgua në email.');
    } catch (e) {
      console.warn('resend failed:', e);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched({ name: true, dob: true, email: true, phone: true, password: true });
    setError('');

    if (!isFormValid) return;

    setLoading(true);

    try {
      // A guest keeps their uid (reports, Mysafir number): the email sign-in is linked to the
      // guest account. If that is not possible, an ordinary new account is created.
      const guestUser = auth.currentUser && isGuestFirebaseUser(auth.currentUser) ? auth.currentUser : null;
      let userCredential;
      try {
        userCredential = guestUser
          ? await linkWithCredential(guestUser, EmailAuthProvider.credential(email.trim(), password))
          : await createUserWithEmailAndPassword(auth, email.trim(), password);
      } catch (linkError: any) {
        const code = linkError?.code || '';
        if (!guestUser || code === 'auth/email-already-in-use' || code === 'auth/weak-password' || code === 'auth/too-many-requests' || code === 'auth/network-request-failed') throw linkError;
        userCredential = await createUserWithEmailAndPassword(auth, email.trim(), password);
      }
      const user = userCredential.user;
      const token = await user.getIdToken();

      // Sync via backend API. The profile document is created server-side so
      // the role can never be chosen by the client.
      const response = await fetch('/api/v1/auth/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ name: name.trim(), phone: normalisePhone(phone), dateOfBirth })
      });

      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(body?.error || 'Sinkronizimi i profilit me serverin dështoi. Ju lutemi provoni përsëri.');
      }

      try {
        await sendOtpCode();
        await sendEmailVerification(user).catch(() => {});
        setResendIn(60);
      } catch (e) {
        console.warn("sendEmailVerification unavailable:", e);
      }

      const resData = await response.json();
      register({
        name: name.trim(),
        email: email.trim(),
        phone: normalisePhone(phone),
        isVerified: false,
        avatar: ''
      });

      setIsVerifyingOtp(true);
    } catch (err) {
      if (err?.code === 'auth/email-already-in-use') {
        setError(t('register_error_email_exists'));
      } else if (err?.code === 'auth/weak-password') {
        setError('Fjalëkalimi është shumë i dobët. Zgjidhni një fjalëkalim më të gjatë dhe të ndryshëm.');
      } else if (err?.code === 'auth/too-many-requests') {
        setError('Shumë përpjekje nga ky pajisje. Provoni përsëri pas një ore.');
      } else if (err?.code === 'auth/network-request-failed') {
        setError('Nuk kemi lidhje me shërbimin. Kontrolloni internetin dhe provoni përsëri.');
      } else {
        setError(err?.message || t('register_error_failed'));
      }
    } finally {
      setLoading(false);
    }
  };

  /**
   * Google registration. Same server-side sync as email registration: the
   * profile document is created by the backend so the role is never chosen by
   * the client. The user goes straight to verification-required state, which
   * this page treats as a successful signup.
   */
  const finishGoogle = async (user: import('firebase/auth').User) => {
    const sync = await syncOrCreateProfile(user, { name: user.displayName || '', avatar: user.photoURL || '' });
    if (!sync.ok) throw profileSyncError(sync);
    register({
      name: user.displayName || '',
      email: user.email || '',
      isVerified: true,
      avatar: user.photoURL || '',
    });
    // Google has already verified the address — enter the app directly.
    navigate('/');
  };

  // A redirect fallback lands back on this page; complete it here.
  useEffect(() => {
    let cancelled = false;
    readGoogleRedirectResult()
      .then(async (credential) => { if (credential && !cancelled) await finishGoogle(credential.user); })
      .catch((err) => {
        if (cancelled) return;
        if (err?.code === PROFILE_SYNC_FAILED) setError(err.message);
        else if (err?.code && err.code !== 'auth/no-auth-event') setError(`Regjistrimi me Google dështoi (${err.code}). Provoni përsëri.`);
      });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleGoogle = async () => {
    setError('');
    setLoading(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      // A guest links Google to their own account so the uid, reports and number stay theirs;
      // when that Google account already exists, or linking is not possible, sign in the usual way.
      const guestUser = auth.currentUser && isGuestFirebaseUser(auth.currentUser) ? auth.currentUser : null;
      let credential;
      if (guestUser) {
        try {
          credential = await linkWithPopup(guestUser, provider);
        } catch (linkError: any) {
          const code = linkError?.code || '';
          if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request' || code === 'auth/popup-blocked') throw linkError;
          credential = await signInWithGoogle(provider);
        }
      } else {
        credential = await signInWithGoogle(provider);
      }
      const user = credential.user;
      // Registration needs the server to create the profile; a failure is reported with its real cause.
      await finishGoogle(user);
    } catch (err) {
      if (err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request') {
        // The user closed the popup; not an error worth a banner.
      } else if (err?.code === 'auth/popup-blocked') {
        setError('Shfletësi bllokoi dritaren e Google. Lejo popup dhe provoni përsëri.');
      } else if (err?.code === 'auth/operation-not-allowed') {
        setError('Regjistrimi me Google nuk është i aktivizuar në projekt. Aktivizoje në Firebase Console → Authentication.');
      } else if (err?.code === 'auth/firebase-app-check-token-is-invalid') {
        setError('Firebase App Check është i detyrueshëm për hyrjen por ky aplikacion nuk po dërgon token të vlefshëm. Kontakto administratorin.');
      } else if (err?.code === PROFILE_SYNC_FAILED) {
        setError(err.message);
      } else {
        console.error('[REGISTER] Google sign-up failed:', err?.code, err?.message);
        setError(`Regjistrimi me Google dështoi (${[err?.name, err?.code, err?.message].filter(Boolean).join(' | ').slice(0, 200) || 'pa përshkrim nga shfletuesi'}). Provoni përsëri.`);
      }
    } finally {
      setLoading(false);
    }
  };

  const strengthColor = passwordCheck.score <= 1 ? 'bg-rose-400' : passwordCheck.score === 2 ? 'bg-amber-400' : 'bg-emerald-400';
  return (
    <>
      <SubmissionOverlay busy={loading} kind="register" />
    <AuthShell
      title={isVerifyingOtp ? dt('Verifikimi i Email-it') : dt('Krijo Llogarinë')}
      subtitle={isVerifyingOtp ? dt('Ndiqni udhëzimet e dërguara në email.') : dt("Plotësoni të dhënat për t'u bërë pjesë e platformës.")}
      onBack={() => navigate('/login')}
      backLabel={t('login_back')}
      footer={<>{dt(`Keni llogari?`)} <Link to="/login" className="ml-1 font-bold text-blue-600 hover:underline dark:text-cyan-400">{dt(`Identifikohu`)}</Link></>}
    >
      {error && <AuthError>{error}</AuthError>}

      {isVerifyingOtp ? (
        <div className="flex flex-col items-center gap-5 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-cyan-300">
            <Mail className="h-7 w-7" />
          </div>
          <div>
            <p className="text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-300">
              Dërguam kodin 6-shifror në email-in tuaj:
            </p>
            <strong className="mt-1 inline-block break-all text-sm font-black text-slate-900 dark:text-white">{email}</strong>
          </div>

          {/* 6-Digit Auto-Accept OTP Boxes */}
          <div className="w-full space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Shkruani kodin 6-shifror (pranohet automatikisht)
            </p>
            <div className="flex justify-center gap-2">
              {otpDigits.map((digit, idx) => (
                <input
                  key={idx}
                  ref={(el) => { otpRefs.current[idx] = el; }}
                  type="text"
                  inputMode="numeric"
                  autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                  maxLength={6}
                  value={digit}
                  disabled={otpBusy}
                  onChange={(e) => handleOtpChange(idx, e.target.value)}
                  onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                  aria-label={`Shifra ${idx + 1}`}
                  className="h-12 w-11 rounded-xl border border-slate-200 bg-slate-50 text-center font-mono text-lg font-black text-slate-900 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-4 focus:ring-blue-500/15 dark:border-white/15 dark:bg-slate-800 dark:text-white"
                />
              ))}
            </div>
            {otpBusy && (
              <p className="inline-flex items-center gap-1.5 pt-1 text-xs font-bold text-blue-600 dark:text-cyan-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Duke verifikuar kodin...</span>
              </p>
            )}
          </div>

          <p className="rounded-xl bg-slate-50 px-3.5 py-2 text-[11px] font-semibold text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
            Mund ta shkruani kodin 6-shifror ose të klikoni lidhjen në email — sistemi ju fut automatikisht si i regjistruar.
          </p>

          <button
            type="button"
            onClick={handleResendVerification}
            disabled={resendIn > 0}
            className="text-xs font-bold text-blue-600 underline underline-offset-4 hover:text-blue-700 disabled:cursor-not-allowed disabled:text-slate-400 dark:text-cyan-400"
          >
            {resendIn > 0 ? `Ridërgo kodin (${resendIn}s)` : 'Nuk e morët kodin? Ridërgoje'}
          </button>
        </div>
      ) : (
        <form onSubmit={handleRegister} className="space-y-4" noValidate>
          {/* Visual 3-Phase Registration Progress Bar */}
          <div className="mb-2 flex items-center gap-2">
            {[
              { id: 1, label: '1. Identiteti' },
              { id: 2, label: '2. Siguria' },
              { id: 3, label: '3. Verifikimi' },
            ].map((s) => (
              <div key={s.id} className="flex-1">
                <div
                  className={cn(
                    'h-1.5 rounded-full transition-colors',
                    s.id <= step ? 'bg-blue-600' : 'bg-slate-200 dark:bg-slate-700',
                  )}
                />
                <span
                  className={cn(
                    'mt-1 block text-[10px] font-extrabold',
                    s.id === step ? 'text-blue-700 dark:text-cyan-400' : 'text-slate-400',
                  )}
                >
                  {s.label}
                </span>
              </div>
            ))}
          </div>

          {step === 1 ? (
            <>
              <AuthField
                label={t('register_name')}
                icon={User}
                type="text"
                required
                autoComplete="name"
                value={name}
                onChange={e => setName(e.target.value)}
                onBlur={() => setTouched(v => ({ ...v, name: true }))}
                error={fieldErrors.name}
                placeholder={dt(`Emri dhe mbiemri`)}
              />
              <AuthField
                label={dt(`Adresa e Emailit`)}
                icon={Mail}
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                onBlur={() => setTouched(v => ({ ...v, email: true }))}
                error={fieldErrors.email}
                placeholder={dt(`email@shembull.com`)}
              />
              <AuthField
                label={dt(`Data e lindjes`)}
                icon={Calendar}
                type="date"
                required
                autoComplete="bday"
                max={new Date().toISOString().slice(0, 10)}
                value={dateOfBirth}
                onChange={e => setDateOfBirth(e.target.value)}
                onBlur={() => setTouched(v => ({ ...v, dob: true }))}
                error={fieldErrors.dob}
              />

              <button
                type="button"
                onClick={() => {
                  setTouched(v => ({ ...v, name: true, email: true, dob: true }));
                  if (isStep1Valid) {
                    setError('');
                    setStep(2);
                  }
                }}
                className={`${authPrimaryBtn} mt-2`}
              >
                <span>Vazhdo te Hapi 2 →</span>
              </button>

              <AuthDivider>{dt('Ose')}</AuthDivider>
              <button type="button" onClick={handleGoogle} disabled={loading} className={authGoogleBtn}>
                <GoogleIcon /><span>{dt(`Regjistrohu me Google`)}</span>
              </button>
            </>
          ) : (
            <>
              <AuthField
                label={dt(`Numri i telefonit`)}
                icon={Phone}
                type="tel"
                required
                autoComplete="tel"
                inputMode="tel"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                onBlur={() => setTouched(v => ({ ...v, phone: true }))}
                error={fieldErrors.phone}
                placeholder={dt(`+383 44 XXX XXX`)}
              />
              <AuthField
                label={dt(`Fjalëkalimi`)}
                icon={Lock}
                type="password"
                required
                autoComplete="new-password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                onBlur={() => setTouched(v => ({ ...v, password: true }))}
                error={fieldErrors.password}
                placeholder="••••••••"
                hint={password.length > 0 ? (
                  <div id="pwd-meter" className="mt-2 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <div className="flex flex-1 gap-1" role="img" aria-label={`Fuqia e fjalëkalimit: ${passwordCheck.label}`}>
                        {[0, 1, 2, 3].map((index) => (
                          <div key={index} className={cn('h-1.5 flex-1 rounded-full transition-colors', index < passwordCheck.score ? strengthColor : 'bg-slate-200 dark:bg-white/10')} />
                        ))}
                      </div>
                      <span className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">{passwordCheck.label}</span>
                    </div>
                    {[...passwordCheck.problems, ...passwordCheck.suggestions].slice(0, 2).map((line) => (
                      <p key={line} className="flex items-start gap-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                        <CheckIcon className="mt-0.5 h-3 w-3 shrink-0 text-blue-600 dark:text-cyan-300" aria-hidden="true" />{line}
                      </p>
                    ))}
                  </div>
                ) : undefined}
              />
              <AuthField
                label="Konfirmo Fjalëkalimin"
                icon={Lock}
                type="password"
                required
                autoComplete="new-password"
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                onBlur={() => setTouched(v => ({ ...v, password: true }))}
                error={fieldErrors.confirmPassword}
                placeholder="••••••••"
              />

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="flex h-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200"
                >
                  ← Prapa
                </button>
                <button type="submit" disabled={loading} className={`${authPrimaryBtn} flex-1`}>
                  {loading ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : <span>Krijo Llogarinë</span>}
                </button>
              </div>
            </>
          )}
        </form>
      )}
    </AuthShell>
    </>
  );
}
