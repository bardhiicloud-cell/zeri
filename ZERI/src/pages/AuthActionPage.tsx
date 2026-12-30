import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { applyActionCode, confirmPasswordReset, verifyPasswordResetCode } from 'firebase/auth';
import { CheckCircle2, Lock, AlertTriangle, ChevronRight, ShieldCheck, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { auth } from '../lib/firebase';
import { validatePassword } from '../lib/validation';
import { usePageMeta } from '../lib/usePageMeta';
import { cn } from '../lib/utils';
import { AuthShell, AuthField, AuthError, authPrimaryBtn, authGhostBtn } from '../components/auth/AuthShell';

type ActionStatus = 'verifying' | 'reset-form' | 'reset-done' | 'email-verified' | 'invalid';

export default function AuthActionPage() {
  usePageMeta('Siguria e Llogarisë', 'Vendosni fjalëkalimin e ri ose verifikoni email-in tuaj në Zëri i Qytetarëve.');
  const [params] = useSearchParams();
  const navigate = useNavigate();

  const mode = params.get('mode') || 'resetPassword';
  const oobCode = params.get('oobCode') || '';

  const [status, setStatus] = useState<ActionStatus>('verifying');
  const [accountEmail, setAccountEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const passwordCheck = validatePassword(password);
  const strengthColor =
    passwordCheck.score <= 1 ? 'bg-rose-400' : passwordCheck.score === 2 ? 'bg-amber-400' : 'bg-emerald-500';

  useEffect(() => {
    let cancelled = false;
    async function runCheck() {
      if (!oobCode) {
        setStatus('invalid');
        setError('Lidhja e sigurisë mungon ose është e paplotë.');
        return;
      }

      if (mode === 'verifyEmail') {
        try {
          await applyActionCode(auth, oobCode);
          if (!cancelled) setStatus('email-verified');
        } catch {
          if (!cancelled) {
            setStatus('invalid');
            setError('Lidhja e verifikimit ka skaduar ose është përdorur më parë.');
          }
        }
        return;
      }

      // Default: resetPassword
      try {
        const email = await verifyPasswordResetCode(auth, oobCode);
        if (!cancelled) {
          setAccountEmail(email);
          setStatus('reset-form');
        }
      } catch {
        if (!cancelled) {
          setStatus('invalid');
          setError('Lidhja për rivendosjen e fjalëkalimit ka skaduar ose është përdorur tashmë.');
        }
      }
    }

    void runCheck();
    return () => {
      cancelled = true;
    };
  }, [mode, oobCode]);

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!passwordCheck.ok) {
      setError(passwordCheck.problems[0] || 'Fjalëkalimi duhet të jetë më i fortë.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Fjalëkalimet nuk përputhen. Ju lutem kontrollojini sërish.');
      return;
    }

    setSubmitting(true);
    try {
      await confirmPasswordReset(auth, oobCode, password);
      setStatus('reset-done');
      toast.success('Fjalëkalimi u ndryshua me sukses!');
    } catch (err: any) {
      if (err?.code === 'auth/expired-action-code' || err?.code === 'auth/invalid-action-code') {
        setStatus('invalid');
        setError('Kjo lidhje ka skaduar. Ju lutem kërkoni një lidhje të re.');
      } else if (err?.code === 'auth/weak-password') {
        setError('Fjalëkalimi është shumë i dobët. Zgjidhni një fjalëkalim më të sigurt.');
      } else {
        setError('Ndryshimi i fjalëkalimit dështoi. Provoni përsëri.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const title =
    status === 'verifying'
      ? 'Po verifikohet lidhja…'
      : status === 'reset-form'
        ? 'Vendos Fjalëkalimin e Ri'
        : status === 'reset-done'
          ? 'Fjalëkalimi u Ndryshua'
          : status === 'email-verified'
            ? 'Email-i u Verifikua'
            : 'Lidhja ka Skaduar';

  const subtitle =
    status === 'reset-form' && accountEmail
      ? `Për llogarinë: ${accountEmail}`
      : status === 'verifying'
        ? 'Ju lutem prisni një moment derisa të verifikojmë sigurinë e lidhjes.'
        : undefined;

  return (
    <AuthShell
      title={title}
      subtitle={subtitle}
      onBack={() => navigate('/login')}
      backLabel="Kthehu te Hyrja"
    >
      {error && status !== 'invalid' && <AuthError>{error}</AuthError>}

      {status === 'verifying' && (
        <div className="flex flex-col items-center gap-3 py-8 text-center">
          <Loader2 className="h-9 w-9 animate-spin text-blue-600" />
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Duke verifikuar kodin e sigurisë në Zëri i Qytetarëve…
          </p>
        </div>
      )}

      {status === 'reset-form' && (
        <form onSubmit={handleConfirmReset} className="space-y-4">
          <div className="flex items-center gap-2.5 rounded-xl border border-blue-200/80 bg-blue-50/70 px-3.5 py-2.5 text-xs font-semibold text-blue-900 dark:border-blue-500/30 dark:bg-blue-950/30 dark:text-blue-200">
            <ShieldCheck className="h-4 w-4 shrink-0 text-blue-600 dark:text-cyan-400" />
            <span>Lidhja u verifikua. Zgjidhni një fjalëkalim të ri e të sigurt.</span>
          </div>

          <AuthField
            label="Fjalëkalimi i Ri"
            icon={Lock}
            type="password"
            required
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            hint={
              password.length > 0 ? (
                <div className="mt-2 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <div className="flex flex-1 gap-1">
                      {[0, 1, 2, 3].map((idx) => (
                        <div
                          key={idx}
                          className={cn(
                            'h-1.5 flex-1 rounded-full transition-colors',
                            idx < passwordCheck.score ? strengthColor : 'bg-slate-200 dark:bg-white/10',
                          )}
                        />
                      ))}
                    </div>
                    <span className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      {passwordCheck.label}
                    </span>
                  </div>
                  {passwordCheck.problems.slice(0, 2).map((line) => (
                    <p key={line} className="text-xs text-slate-500 dark:text-slate-400">
                      • {line}
                    </p>
                  ))}
                </div>
              ) : undefined
            }
          />

          <AuthField
            label="Konfirmo Fjalëkalimin e Ri"
            icon={Lock}
            type="password"
            required
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            error={
              confirmPassword.length > 0 && confirmPassword !== password
                ? 'Fjalëkalimet nuk përputhen.'
                : ''
            }
            placeholder="••••••••"
          />

          <button type="submit" disabled={submitting} className={`${authPrimaryBtn} mt-2`}>
            {submitting ? (
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
            ) : (
              <>
                <span>Ruaj Fjalëkalimin e Ri</span>
                <ChevronRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>
      )}

      {status === 'reset-done' && (
        <div className="flex flex-col items-center gap-5 py-2 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-400">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Fjalëkalimi i llogarisë suaj u përditësua me sukses. Tani mund të kyçeni menjëherë me fjalëkalimin e ri.
          </p>
          <Link to="/login" className={authPrimaryBtn}>
            <span>Hyr me Fjalëkalimin e Ri</span>
            <ChevronRight className="h-4 w-4" />
          </Link>
        </div>
      )}

      {status === 'email-verified' && (
        <div className="flex flex-col items-center gap-5 py-2 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-400">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Adresa juaj e email-it u verifikua me sukses në Zëri i Qytetarëve.
          </p>
          <Link to="/profili" className={authPrimaryBtn}>
            <span>Vazhdo në Platformë</span>
            <ChevronRight className="h-4 w-4" />
          </Link>
        </div>
      )}

      {status === 'invalid' && (
        <div className="flex flex-col items-center gap-4 py-2 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-rose-200 bg-rose-50 text-rose-600 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-400">
            <AlertTriangle className="h-8 w-8" />
          </div>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {error || 'Kjo lidhje nuk është më e vlefshme ose ka skaduar.'}
          </p>
          <Link to="/login" className={authGhostBtn}>
            Kërko një lidhje të re te Hyrja
          </Link>
        </div>
      )}
    </AuthShell>
  );
}
