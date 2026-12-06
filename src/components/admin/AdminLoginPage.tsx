import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Lock,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { signInWithGoogleFirebase } from '../../firebase';
import { getRoleLabel } from '../../utils/adminLogic';
import { AdminRole, AdminSessionUser } from '../../utils/adminTypes';

interface AdminLoginPageProps {
  onAuthenticated: (token: string, user: AdminSessionUser) => void;
  onNavigatePublic: () => void;
}

export function AdminLoginPage({
  onAuthenticated,
  onNavigatePublic,
}: AdminLoginPageProps) {
  const [requiresSetup, setRequiresSetup] = useState(false);
  const [statusLoading, setStatusLoading] = useState(true);
  const [step, setStep] = useState<'credentials' | 'two_factor'>('credentials');

  const [role, setRole] = useState<AdminRole>('super_admin');
  const [email, setEmail] = useState('anwarjamal311280@gmail.com');
  const [passcode, setPasscode] = useState('');
  const [adultConfirmed, setAdultConfirmed] = useState(false);

  const [challengeId, setChallengeId] = useState('');
  const [sandboxOtpHint, setSandboxOtpHint] = useState('');
  const [otpInput, setOtpInput] = useState('');

  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/admin/status')
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        setRequiresSetup(Boolean(data.requiresSetup));
      })
      .catch(() => {
        if (active) setErrorMsg('Unable to reach ArenaX Admin Auth server.');
      })
      .finally(() => {
        if (active) setStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleCredentialsSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!passcode.trim()) {
      setErrorMsg('Please enter your administrator passcode.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = requiresSetup ? '/api/admin/bootstrap' : '/api/admin/auth/challenge';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          passcode: passcode.trim(),
          email: email.trim(),
          role,
          adultConfirmed,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Authentication failed.');
        return;
      }

      if (data.requiresTwoFactor) {
        setChallengeId(data.challengeId);
        setSandboxOtpHint(data.sandboxOtpHint || '');
        setStep('two_factor');
        setPasscode('');
        setRequiresSetup(false);
      } else if (data.token && data.user) {
        onAuthenticated(data.token, data.user);
      }
    } catch {
      setErrorMsg('Network error contacting authentication service.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleAdminSignIn = async () => {
    setErrorMsg('');
    setSubmitting(true);
    try {
      const { user, idToken } = await signInWithGoogleFirebase();
      const res = await fetch('/api/admin/auth/firebase', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idToken,
          email: user.email,
          emailVerified: user.emailVerified,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Google Admin verification failed.');
        return;
      }
      setChallengeId(data.challengeId);
      setSandboxOtpHint(data.sandboxOtpHint || '');
      if (data.role) setRole(data.role);
      setStep('two_factor');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Google Sign-In cancelled or unavailable in preview.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyTwoFactor = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!otpInput.trim()) {
      setErrorMsg('Enter the 6-digit 2FA verification code.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/auth/verify-2fa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeId,
          code: otpInput.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Invalid 2FA code.');
        return;
      }
      onAuthenticated(data.token, data.user);
    } catch {
      setErrorMsg('Network error verifying 2FA challenge.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background bg-funky-grid text-on-background flex flex-col justify-between p-4 sm:p-8">
      <div className="max-w-5xl w-full mx-auto flex items-center justify-between">
        <button
          type="button"
          onClick={onNavigatePublic}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded bg-surface-container border border-outline-variant hover:border-tertiary text-on-surface-variant hover:text-on-surface font-label text-label-md cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to Public ArenaX
        </button>

        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-surface-container border border-primary-container text-primary font-mono text-mono-sm">
          <Lock className="w-3.5 h-3.5 text-tertiary" aria-hidden="true" />
          /admin/login · RBAC + 2FA
        </span>
      </div>

      <main className="max-w-md w-full mx-auto my-8">
        <div className="rounded-lg bg-surface-container border-2 border-primary-container shadow-[6px_6px_0_0] shadow-tertiary p-6 sm:p-8 flex flex-col gap-5">
          <div className="flex items-center gap-3 border-b border-outline-variant/40 pb-4">
            <span className="w-11 h-11 rounded bg-primary-container border-2 border-volt flex items-center justify-center shadow-[3px_3px_0_0] shadow-volt shrink-0">
              <ShieldCheck className="w-6 h-6 text-volt" aria-hidden="true" />
            </span>
            <div>
              <span className="font-label text-label-md text-tertiary">
                ARENAX COMMAND CONSOLE
              </span>
              <h1 className="font-headline text-headline-md text-on-surface">
                {step === 'two_factor'
                  ? 'Two-Factor Verification'
                  : requiresSetup
                  ? 'Initialize Admin Access'
                  : 'Administrator Sign In'}
              </h1>
            </div>
          </div>

          {statusLoading ? (
            <div className="py-8 text-center font-mono text-mono-sm text-outline">
              Verifying server security state...
            </div>
          ) : step === 'credentials' ? (
            <form onSubmit={handleCredentialsSubmit} className="flex flex-col gap-4">
              <p className="font-body text-body-md text-on-surface-variant">
                {requiresSetup
                  ? 'First-run admin claim: set a secure organizer passcode (hashed via scrypt on the server) and select your staff role.'
                  : 'Authorized ArenaX staff only. Player accounts cannot access /admin routes.'}
              </p>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="admin-role" className="font-label text-label-md text-on-surface-variant">
                  STAFF ROLE (RBAC)
                </label>
                <select
                  id="admin-role"
                  value={role}
                  onChange={(e) => {
                    const nextRole = e.target.value as AdminRole;
                    setRole(nextRole);
                    if (nextRole === 'super_admin') setEmail('anwarjamal311280@gmail.com');
                    if (nextRole === 'tournament_manager') setEmail('arjun.ops@arenax.esports');
                    if (nextRole === 'moderator') setEmail('riya.marshal@arenax.esports');
                  }}
                  className="w-full px-3 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface focus:outline-none focus:border-tertiary"
                >
                  <option value="super_admin">Super Admin (Full Control &amp; Payments)</option>
                  <option value="tournament_manager">Tournament Manager (Events, Matches &amp; CMS)</option>
                  <option value="moderator">Moderator (Players, Teams &amp; Reports)</option>
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="admin-email" className="font-label text-label-md text-on-surface-variant">
                  AUTHORIZED STAFF EMAIL
                </label>
                <input
                  id="admin-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface focus:outline-none focus:border-tertiary"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="admin-passcode" className="font-label text-label-md text-on-surface-variant">
                  {requiresSetup ? 'CREATE ADMIN PASSCODE (MIN 6 CHARS)' : 'ADMIN PASSCODE'}
                </label>
                <input
                  id="admin-passcode"
                  type="password"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Enter staff passcode"
                  className="w-full px-3 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface focus:outline-none focus:border-tertiary"
                />
              </div>

              {requiresSetup && (
                <label className="flex items-start gap-2.5 text-body-md text-on-surface-variant cursor-pointer">
                  <input
                    type="checkbox"
                    checked={adultConfirmed}
                    onChange={(e) => setAdultConfirmed(e.target.checked)}
                    className="mt-1 rounded border-outline-variant bg-surface-container-lowest text-volt"
                  />
                  <span>
                    I attest that I am an eligible adult (18+) or verified business representative managing ArenaX operations.
                  </span>
                </label>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="flex items-start gap-2 p-2.5 rounded bg-error-container/25 border border-error/60 text-error text-sm"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[3px_3px_0_0] shadow-magenta font-label text-label-lg cursor-pointer disabled:opacity-60"
              >
                {submitting
                  ? 'Verifying...'
                  : requiresSetup
                  ? 'Claim Admin & Send 2FA Code'
                  : 'Continue to 2FA Verification'}
              </button>

              {!requiresSetup && (
                <>
                  <div className="flex items-center gap-3 text-xs text-outline">
                    <span className="h-px flex-1 bg-outline-variant/40" />
                    <span>OR</span>
                    <span className="h-px flex-1 bg-outline-variant/40" />
                  </div>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleGoogleAdminSignIn}
                    className="w-full py-2.5 rounded bg-surface-container-high border-2 border-tertiary text-on-surface hover:text-volt font-label text-label-md cursor-pointer"
                  >
                    Sign in with Google (Firebase Auth)
                  </button>
                </>
              )}
            </form>
          ) : (
            <form onSubmit={handleVerifyTwoFactor} className="flex flex-col gap-4">
              <div className="p-3 rounded bg-surface-container-low border border-tertiary/50 flex flex-col gap-1">
                <span className="font-label text-label-md text-tertiary">
                  ROLE SELECTED: {getRoleLabel(role).toUpperCase()}
                </span>
                <p className="font-body text-body-md text-on-surface-variant">
                  Enter your 6-digit two-factor authentication code to unlock the admin console.
                </p>
              </div>

              {sandboxOtpHint && (
                <div className="p-3 rounded bg-primary-container/20 border border-volt/60 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-volt shrink-0" aria-hidden="true" />
                    <span className="font-body text-body-md text-on-surface">
                      Sandbox 2FA Code:
                    </span>
                  </div>
                  <span
                    data-testid="sandbox-2fa-otp"
                    className="font-mono text-title-md text-volt font-bold tracking-widest tabular-nums"
                  >
                    {sandboxOtpHint}
                  </span>
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <label htmlFor="admin-2fa-otp" className="font-label text-label-md text-on-surface-variant">
                  6-DIGIT 2FA CODE
                </label>
                <div className="relative">
                  <KeyRound
                    className="w-4 h-4 text-tertiary absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    id="admin-2fa-otp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value)}
                    placeholder="Enter 6-digit OTP"
                    className="w-full pl-9 pr-3 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface font-mono tracking-widest focus:outline-none focus:border-volt"
                  />
                </div>
              </div>

              {errorMsg && (
                <p role="alert" className="text-sm text-error">
                  {errorMsg}
                </p>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setStep('credentials');
                    setOtpInput('');
                    setErrorMsg('');
                  }}
                  className="px-4 py-2.5 rounded bg-surface-container-high border border-outline-variant text-on-surface-variant font-label text-label-md cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[3px_3px_0_0] shadow-magenta font-label text-label-lg cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  {submitting ? 'Verifying...' : 'Verify & Open Console'}
                </button>
              </div>
            </form>
          )}
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto text-center font-mono text-mono-sm text-outline">
        Server-Verified RBAC · Zero Hardcoded Credentials · Firebase Security Rules Active
      </footer>
    </div>
  );
}
