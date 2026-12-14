import { Calendar, CheckCircle2, Clock, Lock, MapPin, ShieldAlert, ShieldCheck, Smartphone, Trophy, Users, X } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { formatHMS, PlayerProfile, Tournament } from '../data/arenaxData';
import { getBadgeMeta, ProfileBadge as ProfileBadgeType } from '../utils/badgeLogic';
import {
  SERVER_REGIONS,
  TACTICAL_ROLES,
  TacticalRole,
  validatePlayerProfileInput,
} from '../utils/profileLogic';
import { ProfileBadge } from './ProfileBadge';
import { ResilientImage } from './ResilientImage';

interface JoinModalProps {
  tournament: Tournament | null;
  profile: PlayerProfile | null;
  alreadyJoined: boolean;
  onClose: () => void;
  onConfirmJoin: (tournament: Tournament, squadName: string, captainIgn: string, uid: string) => void;
}

export function JoinTournamentModal({
  tournament,
  profile,
  alreadyJoined,
  onClose,
  onConfirmJoin,
}: JoinModalProps) {
  const [squadName, setSquadName] = useState(profile?.squadName || '');
  const [captainIgn, setCaptainIgn] = useState(profile?.ign || '');
  const [uid, setUid] = useState(profile?.uid || '');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (tournament) {
      setSquadName(profile?.squadName || '');
      setCaptainIgn(profile?.ign || '');
      setUid(profile?.uid || '');
      setErrorMsg('');
    }
  }, [tournament, profile]);

  if (!tournament) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!squadName.trim() || !captainIgn.trim() || !uid.trim()) {
      setErrorMsg('Please fill in your Squad Name, Captain IGN, and In-Game UID.');
      return;
    }
    setErrorMsg('');
    onConfirmJoin(tournament, squadName.trim(), captainIgn.trim(), uid.trim());
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="join-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1C1512]/55 backdrop-blur-sm"
    >
      <div className="w-full max-w-lg rounded-lg bg-surface-container border-2 border-volt shadow-[6px_6px_0_0] shadow-magenta p-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <span className="font-label text-label-md text-tertiary">{tournament.gameLabel}</span>
            <h3 id="join-modal-title" className="font-headline text-headline-md text-on-surface">
              {tournament.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close registration modal"
            className="p-2 rounded bg-surface-container-high text-on-surface-variant hover:text-on-surface cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 p-3 rounded bg-surface-container-low border border-outline-variant/50">
          <div>
            <span className="block font-label text-label-md text-outline">PRIZE POOL</span>
            <span className="font-mono text-mono-md text-secondary tabular-nums">{tournament.prizePool}</span>
          </div>
          <div>
            <span className="block font-label text-label-md text-outline">ENTRY</span>
            <span className="font-mono text-mono-md text-success">{tournament.entryFee}</span>
          </div>
          <div>
            <span className="block font-label text-label-md text-outline">SLOTS</span>
            <span className="font-mono text-mono-md text-on-surface tabular-nums">
              {tournament.registeredSlots} / {tournament.maxSlots}
            </span>
          </div>
        </div>

        {alreadyJoined ? (
          <div className="p-4 rounded bg-surface-container-high border border-success/50 flex items-center gap-3">
            <CheckCircle2 className="w-6 h-6 text-success shrink-0" aria-hidden="true" />
            <div className="flex flex-col">
              <span className="font-title text-title-md text-on-surface">Already Registered</span>
              <span className="font-body text-body-md text-on-surface-variant">
                Your squad slot is confirmed. Check My Matches below for Room ID &amp; Passcode.
              </span>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="reg-squad" className="font-label text-label-md text-on-surface-variant">
                SQUAD / TEAM NAME
              </label>
              <input
                id="reg-squad"
                type="text"
                value={squadName}
                onChange={(e) => setSquadName(e.target.value)}
                placeholder="e.g. CYBER DRIFT"
                className="w-full px-3 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface focus:outline-none focus:border-tertiary"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="reg-ign" className="font-label text-label-md text-on-surface-variant">
                  CAPTAIN IGN
                </label>
                <input
                  id="reg-ign"
                  type="text"
                  value={captainIgn}
                  onChange={(e) => setCaptainIgn(e.target.value)}
                  placeholder="e.g. Kaze_AX"
                  className="w-full px-3 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface focus:outline-none focus:border-tertiary"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="reg-uid" className="font-label text-label-md text-on-surface-variant">
                  IN-GAME UID
                </label>
                <input
                  id="reg-uid"
                  type="text"
                  value={uid}
                  onChange={(e) => setUid(e.target.value)}
                  placeholder="e.g. 514892031"
                  className="w-full px-3 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface font-mono focus:outline-none focus:border-tertiary"
                />
              </div>
            </div>

            {errorMsg && (
              <p role="alert" className="font-body text-body-md text-error">
                {errorMsg}
              </p>
            )}

            <div className="flex items-center justify-end gap-gutter-sm pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded text-on-surface-variant hover:bg-surface-container-high font-label text-label-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-6 py-2.5 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[3px_3px_0_0] shadow-magenta font-label text-label-lg cursor-pointer"
              >
                Confirm Squad Slot
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

interface StandingsModalProps {
  tournament: Tournament | null;
  onClose: () => void;
}

export function StandingsModal({ tournament, onClose }: StandingsModalProps) {
  useEffect(() => {
    if (!tournament) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tournament, onClose]);

  if (!tournament) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="standings-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1C1512]/55 backdrop-blur-sm"
    >
      <div className="w-full max-w-xl rounded-lg bg-surface-container border-2 border-magenta shadow-[6px_6px_0_0] shadow-tertiary p-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <span className="font-label text-label-md text-secondary">
              {tournament.status === 'live' ? 'LIVE LOBBY STANDINGS' : 'VERIFIED FINAL BRACKET'}
            </span>
            <h3 id="standings-modal-title" className="font-headline text-headline-md text-on-surface">
              {tournament.title}
            </h3>
            <p className="font-mono text-mono-sm text-on-surface-variant">
              {tournament.gameLabel} · {tournament.mapOrFormat}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close standings modal"
            className="p-2 rounded bg-surface-container-high text-on-surface-variant hover:text-on-surface cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="rounded bg-surface-container-low border border-outline-variant/50 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-outline-variant/40 bg-surface-container-lowest">
                <th className="py-2.5 px-2 sm:px-3 font-label text-label-md text-outline">#</th>
                <th className="py-2.5 px-2 sm:px-3 font-label text-label-md text-outline">SQUAD</th>
                <th className="py-2.5 px-2 sm:px-3 font-label text-label-md text-outline text-right">KILLS</th>
                <th className="py-2.5 px-2 sm:px-3 font-label text-label-md text-outline text-right">PTS</th>
                <th className="py-2.5 px-2 sm:px-3 font-label text-label-md text-outline text-right">STATUS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/30">
              {tournament.standings.map((row) => (
                <tr key={row.rank}>
                  <td className="py-2.5 px-2 sm:px-3 font-mono text-mono-md text-tertiary tabular-nums">
                    {row.rank}
                  </td>
                  <td className="py-2.5 px-2 sm:px-3 font-title text-sm sm:text-title-md text-on-surface">{row.squad}</td>
                  <td className="py-2.5 px-2 sm:px-3 font-mono text-mono-md text-on-surface-variant text-right tabular-nums">
                    {row.kills}
                  </td>
                  <td className="py-2.5 px-2 sm:px-3 font-mono text-mono-md text-on-surface font-bold text-right tabular-nums">
                    {row.totalPts}
                  </td>
                  <td className="py-2.5 px-2 sm:px-3 font-mono text-xs sm:text-mono-sm text-secondary text-right whitespace-nowrap">
                    {row.status || 'Verified'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between pt-1">
          <span className="font-mono text-mono-sm text-outline">
            Prize Pool: {tournament.prizePool}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[2px_2px_0_0] shadow-magenta font-label text-label-lg cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

export interface AuthenticatedGoogleUser {
  uid: string;
  email: string;
  displayName?: string;
  photoUrl?: string;
}

export interface DeviceLockStatusInfo {
  locked: boolean;
  boundUid?: string | null;
  boundEmailMasked?: string | null;
}

interface AuthModalProps {
  mode: 'login' | 'signup' | null;
  profile: PlayerProfile | null;
  profileBadge?: ProfileBadgeType | null;
  badgeGrantedBy?: string | null;
  googleUser: AuthenticatedGoogleUser | null;
  deviceId: string;
  deviceStatus: DeviceLockStatusInfo;
  authError: string;
  signingIn: boolean;
  onClose: () => void;
  onGoogleSignIn: () => Promise<void> | void;
  onGoogleRedirectSignIn?: () => Promise<void> | void;
  onSaveProfile: (profile: PlayerProfile) => Promise<boolean | void> | void;
  onSignOut: () => void;
}

export function AuthModal({
  mode,
  profile,
  profileBadge,
  badgeGrantedBy,
  googleUser,
  deviceId,
  deviceStatus,
  authError,
  signingIn,
  onClose,
  onGoogleSignIn,
  onGoogleRedirectSignIn,
  onSaveProfile,
  onSignOut,
}: AuthModalProps) {
  const activeBadge = profileBadge ?? profile?.badge ?? null;
  const badgeMeta = getBadgeMeta(activeBadge);
  const [ign, setIgn] = useState(profile?.ign || '');
  const [squadName, setSquadName] = useState(profile?.squadName || '');
  const [uid, setUid] = useState(profile?.uid || '');
  const [region, setRegion] = useState(profile?.region || SERVER_REGIONS[0]);
  const [tacticalRole, setTacticalRole] = useState<TacticalRole>(
    profile?.tacticalRole || 'Rusher'
  );
  const [bio, setBio] = useState(profile?.bio || '');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (mode) {
      const suggestedIgn =
        profile?.ign ||
        (googleUser?.displayName ? googleUser.displayName.replace(/\s+/g, '_').slice(0, 18) : '');
      setIgn(suggestedIgn);
      setSquadName(profile?.squadName || '');
      setUid(profile?.uid || '');
      setRegion(profile?.region || SERVER_REGIONS[0]);
      setTacticalRole(profile?.tacticalRole || 'Rusher');
      setBio(profile?.bio || '');
      setErrorMsg('');
    }
  }, [mode, profile, googleUser]);

  if (!mode) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!googleUser) {
      setErrorMsg('Sign in with Google first to verify your single-device ArenaX identity.');
      return;
    }
    const validation = validatePlayerProfileInput({
      ign,
      squadName,
      uid,
      region,
      tacticalRole,
      bio,
    });
    if (!validation.valid) {
      setErrorMsg(validation.error);
      return;
    }
    setErrorMsg('');
    void onSaveProfile({
      ign: validation.sanitized.ign,
      squadName: validation.sanitized.squadName,
      uid: validation.sanitized.uid,
      region: validation.sanitized.region,
      tacticalRole: validation.sanitized.tacticalRole,
      bio: validation.sanitized.bio,
      googleUid: googleUser.uid,
      email: googleUser.email,
      photoUrl: googleUser.photoUrl,
      deviceId,
      emailVerified: true,
    });
  };

  const combinedError = authError || errorMsg;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1C1512]/55 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-lg bg-surface-container border-2 border-volt shadow-[6px_6px_0_0] shadow-magenta p-gutter-lg flex flex-col gap-gutter-md max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-tertiary" aria-hidden="true" />
            <h3 id="auth-modal-title" className="font-headline text-headline-md text-on-surface">
              {profile
                ? 'Verified Player Profile'
                : googleUser
                ? 'Complete Player Profile'
                : mode === 'signup'
                ? 'Create ArenaX Account'
                : 'Google Player Sign In'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile dialog"
            className="p-2 rounded bg-surface-container-high text-on-surface-variant hover:text-on-surface cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Single Device Lock Policy Strip */}
        <div className="p-3 rounded bg-surface-container-lowest border border-tertiary/50 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-label text-label-md text-tertiary">
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              1 DEVICE · 1 GOOGLE ACCOUNT
            </span>
            <span className="font-mono text-[11px] text-outline">
              {deviceId ? `${deviceId.slice(0, 14)}...` : 'Syncing Device...'}
            </span>
          </div>
          <p className="font-body text-xs text-on-surface-variant leading-relaxed">
            {deviceStatus.locked && deviceStatus.boundEmailMasked ? (
              <>
                This device is locked to{' '}
                <strong className="text-volt font-mono">{deviceStatus.boundEmailMasked}</strong>.
                Switching to another Google account on this device is blocked for fair play.
              </>
            ) : (
              'Your first Google Sign-In permanently binds this device to one verified Google account to prevent multi-account smurfing.'
            )}
          </p>
        </div>

        {!googleUser ? (
          <div className="flex flex-col gap-4 py-1">
            {combinedError && (
              <div
                role="alert"
                className="p-3 rounded bg-error-container/20 border border-error/60 flex items-start gap-2.5 text-body-md text-error"
              >
                <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{combinedError}</span>
              </div>
            )}

            <button
              type="button"
              disabled={signingIn || !deviceId}
              onClick={() => void onGoogleSignIn()}
              className="w-full py-3 px-4 rounded bg-white text-[#111116] border-2 border-volt shadow-[4px_4px_0_0] shadow-magenta hover:-translate-x-0.5 hover:-translate-y-0.5 transition-transform flex items-center justify-center gap-3 font-label text-label-lg cursor-pointer disabled:opacity-60"
            >
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              <span>{signingIn ? 'Verifying Google & Device Lock...' : 'Continue with Google'}</span>
            </button>

            {onGoogleRedirectSignIn && (
              <button
                type="button"
                disabled={signingIn || !deviceId}
                onClick={() => void onGoogleRedirectSignIn()}
                className="w-full py-2.5 px-4 rounded bg-surface-container-low border border-outline-variant hover:border-tertiary text-on-surface-variant hover:text-tertiary font-label text-label-md transition-colors cursor-pointer disabled:opacity-60"
              >
                Popup blocked or mobile browser? Continue with Redirect
              </button>
            )}

            <div className="flex items-center justify-between text-xs text-outline pt-1">
              <span className="inline-flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-tertiary" aria-hidden="true" />
                Single-Device Verified Auth
              </span>
              <span className="font-mono text-success">Google OAuth 2.0</span>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
            {/* Verified Google Identity Card with Top-Left Corner Profile Badge */}
            <div className="relative mt-2 pt-4 p-3.5 rounded-md bg-surface-container-low border-2 border-volt/70 shadow-[3px_3px_0_0] shadow-primary-container flex flex-col gap-2">
              <ProfileBadge
                badge={activeBadge}
                corner
                showUnverified
                size="sm"
                cornerClassName="-top-3 left-2.5"
              />
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  {googleUser.photoUrl ? (
                    <img
                      src={googleUser.photoUrl}
                      alt=""
                      className="w-10 h-10 rounded-full border-2 border-volt shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-primary-container border-2 border-volt flex items-center justify-center font-headline text-sm text-on-primary-container shrink-0">
                      {(googleUser.email[0] || 'A').toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="font-title text-sm text-on-surface truncate">
                      {profile?.ign || googleUser.displayName || 'Verified Google Player'}
                    </div>
                    <div className="font-mono text-xs text-tertiary truncate">{googleUser.email}</div>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-success/20 border border-success/50 text-success font-mono text-[11px] shrink-0">
                  <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                  Bound
                </span>
              </div>
              <div className="pt-1.5 border-t border-outline-variant/30 flex items-center justify-between gap-2 text-[11px]">
                <span className={badgeMeta.verified ? 'font-label text-volt' : 'font-body text-outline'}>
                  {badgeMeta.verified
                    ? `${badgeMeta.title}${badgeGrantedBy || profile?.badgeGrantedBy ? ` · Verified by Owner` : ''}`
                    : badgeMeta.description}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="auth-ign" className="font-label text-label-md text-on-surface-variant">
                PLAYER IGN
              </label>
              <input
                id="auth-ign"
                type="text"
                value={ign}
                onChange={(e) => setIgn(e.target.value)}
                placeholder="e.g. Kaze_AX"
                className="w-full px-3 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface focus:outline-none focus:border-tertiary"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="auth-squad" className="font-label text-label-md text-on-surface-variant">
                PRIMARY SQUAD NAME
              </label>
              <input
                id="auth-squad"
                type="text"
                value={squadName}
                onChange={(e) => setSquadName(e.target.value)}
                placeholder="e.g. CYBER DRIFT"
                className="w-full px-3 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface focus:outline-none focus:border-tertiary"
              />
            </div>

            <div className="grid grid-cols-2 gap-gutter-md">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="auth-uid" className="font-label text-label-md text-on-surface-variant">
                  ARENA UID
                </label>
                <input
                  id="auth-uid"
                  type="text"
                  value={uid}
                  onChange={(e) => setUid(e.target.value)}
                  placeholder="e.g. 2489104452"
                  className="w-full px-3 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface font-mono focus:outline-none focus:border-tertiary"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="auth-region" className="font-label text-label-md text-on-surface-variant">
                  SERVER REGION
                </label>
                <select
                  id="auth-region"
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  className="w-full px-3 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface focus:outline-none focus:border-tertiary"
                >
                  {SERVER_REGIONS.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="auth-role" className="font-label text-label-md text-on-surface-variant">
                  TACTICAL ROLE
                </label>
                <select
                  id="auth-role"
                  value={tacticalRole}
                  onChange={(e) => setTacticalRole(e.target.value as TacticalRole)}
                  className="w-full px-3 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface focus:outline-none focus:border-tertiary"
                >
                  {TACTICAL_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="auth-bio" className="font-label text-label-md text-on-surface-variant">
                  PLAYER BIO (OPTIONAL)
                </label>
                <input
                  id="auth-bio"
                  type="text"
                  maxLength={160}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Clutch caller · BR Ranked"
                  className="w-full px-3 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface focus:outline-none focus:border-tertiary"
                />
              </div>
            </div>

            {combinedError && (
              <p role="alert" className="font-body text-body-md text-error">
                {combinedError}
              </p>
            )}

            <div className="flex items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={onSignOut}
                className="px-4 py-2 rounded text-error hover:bg-surface-container-high font-label text-label-md cursor-pointer"
              >
                Sign Out
              </button>
              <button
                type="submit"
                className="px-6 py-2.5 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[3px_3px_0_0] shadow-magenta font-label text-label-lg cursor-pointer"
              >
                {profile ? 'Update Profile' : 'Save & Continue'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

interface PolicyModalProps {
  topic: 'fairplay' | 'support' | 'terms' | null;
  onClose: () => void;
}

export function PolicyModal({ topic, onClose }: PolicyModalProps) {
  if (!topic) return null;

  const content = {
    fairplay: {
      title: 'ArenaX Fair Play & Anti-Cheat Policy',
      icon: ShieldAlert,
      body: 'All mobile brackets enforce strict handheld-only play. Emulators, third-party overlays, VPN routing abuse, or teaming across squads result in immediate permanent disqualification and prize forfeiture. Captains must retain full match POV recordings for 48 hours upon marshal request.',
    },
    support: {
      title: '24/7 Marshal & Payout Support',
      icon: Trophy,
      body: 'Need lobby assistance or score dispute review? Open a ticket inside your Match Dashboard during the 15-minute post-match verification window. Verified prize payouts are settled to player wallets within 24 hours of bracket lock.',
    },
    terms: {
      title: 'ArenaX Platform Terms (Season 04)',
      icon: CheckCircle2,
      body: 'Participants must be 16+ or hold verified guardian consent to enter cash-prize brackets. Duplicate accounts or account sharing during Season 04 Ranked Play violates competitive integrity terms.',
    },
  }[topic];

  const Icon = content.icon;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="policy-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1C1512]/55 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-lg bg-surface-container border-2 border-tertiary shadow-[6px_6px_0_0] shadow-magenta p-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2">
            <Icon className="w-5 h-5 text-tertiary" aria-hidden="true" />
            <h3 id="policy-modal-title" className="font-headline text-title-lg text-on-surface">
              {content.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-2 rounded bg-surface-container-high text-on-surface-variant hover:text-on-surface cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
        <p className="font-body text-body-md text-on-surface-variant leading-relaxed">{content.body}</p>
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded bg-primary-container text-on-primary-container font-label text-label-lg cursor-pointer"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
}

interface TournamentDetailsModalProps {
  tournament: (Tournament & { registrationClosed?: boolean }) | null;
  alreadyJoined: boolean;
  onClose: () => void;
  onJoin: (tournament: Tournament) => void;
  onViewStandings: (tournament: Tournament) => void;
}

export function TournamentDetailsModal({
  tournament,
  alreadyJoined,
  onClose,
  onJoin,
  onViewStandings,
}: TournamentDetailsModalProps) {
  useEffect(() => {
    if (!tournament) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tournament, onClose]);

  if (!tournament) return null;

  const remainingSlots = Math.max(0, tournament.maxSlots - tournament.registeredSlots);
  const fillPercent = Math.min(
    100,
    Math.round((tournament.registeredSlots / Math.max(1, tournament.maxSlots)) * 100)
  );
  const closed = Boolean(tournament.registrationClosed);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="details-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1C1512]/55 backdrop-blur-sm"
    >
      <div className="w-full max-w-2xl rounded-lg bg-surface-container border-2 border-tertiary shadow-[6px_6px_0_0] shadow-magenta overflow-hidden flex flex-col max-h-[92vh]">
        <div className="relative h-44 sm:h-52 shrink-0">
          <ResilientImage
            src={tournament.image}
            alt={tournament.title}
            fallbackLabel={tournament.title}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-surface-container via-surface-container/30 to-transparent" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tournament details"
            className="absolute top-3 right-3 p-2 rounded bg-surface-container-lowest/90 text-on-surface border border-outline-variant hover:border-volt cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
          <div className="absolute bottom-3 left-4 right-4 flex flex-wrap items-end justify-between gap-2">
            <div>
              <span className="font-label text-label-md text-volt">{tournament.gameLabel}</span>
              <h3 id="details-modal-title" className="font-headline text-headline-md text-on-surface">
                {tournament.title}
              </h3>
            </div>
            {tournament.countdownSeconds > 0 && (
              <span className="px-2.5 py-1 rounded bg-surface-container-lowest/95 border border-volt/60 font-mono text-mono-sm text-volt tabular-nums">
                {formatHMS(tournament.countdownSeconds)}
              </span>
            )}
          </div>
        </div>

        <div className="p-gutter-lg overflow-y-auto flex flex-col gap-gutter-md">
          {tournament.description && (
            <p className="font-body text-body-md text-on-surface-variant leading-relaxed">
              {tournament.description}
            </p>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 rounded bg-surface-container-low border border-outline-variant/50">
              <span className="flex items-center gap-1 font-label text-label-md text-outline">
                <MapPin className="w-3.5 h-3.5 text-tertiary" aria-hidden="true" />
                MAP / MODE
              </span>
              <span className="font-mono text-xs text-on-surface mt-0.5 block">
                {tournament.mapOrFormat}
              </span>
            </div>
            <div className="p-3 rounded bg-surface-container-low border border-outline-variant/50">
              <span className="flex items-center gap-1 font-label text-label-md text-outline">
                <Calendar className="w-3.5 h-3.5 text-tertiary" aria-hidden="true" />
                SCHEDULE
              </span>
              <span className="font-mono text-xs text-on-surface mt-0.5 block">
                {tournament.scheduleLabel}
              </span>
            </div>
            <div className="p-3 rounded bg-surface-container-low border border-outline-variant/50">
              <span className="flex items-center gap-1 font-label text-label-md text-outline">
                <Trophy className="w-3.5 h-3.5 text-volt" aria-hidden="true" />
                REWARD
              </span>
              <span className="font-mono text-xs text-secondary mt-0.5 block">
                {tournament.prizePool}
              </span>
            </div>
            <div className="p-3 rounded bg-surface-container-low border border-outline-variant/50">
              <span className="flex items-center gap-1 font-label text-label-md text-outline">
                <Clock className="w-3.5 h-3.5 text-magenta" aria-hidden="true" />
                ENTRY PASS
              </span>
              <span className="font-mono text-xs text-volt mt-0.5 block">{tournament.entryFee}</span>
            </div>
          </div>

          <div className="p-3.5 rounded bg-surface-container-low border border-outline-variant/50 flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-label text-label-md text-on-surface">
                AVAILABLE SLOTS ({remainingSlots} LEFT)
              </span>
              <span className="font-mono text-mono-sm text-volt tabular-nums">
                {tournament.registeredSlots} / {tournament.maxSlots} {tournament.slotUnit}
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-surface-container-high overflow-hidden border border-outline-variant/40">
              <div
                className="h-full rounded-full bg-volt transition-all duration-300"
                style={{ width: `${fillPercent}%` }}
              />
            </div>
            {tournament.registrationClosesAt && (
              <span className="font-mono text-xs text-outline">
                Registration Deadline: {tournament.registrationClosesAt}
              </span>
            )}
          </div>

          {tournament.rulesText && (
            <div className="p-3.5 rounded bg-surface-container-lowest border border-outline-variant/50 flex flex-col gap-1">
              <span className="font-label text-label-md text-tertiary">TOURNAMENT RULES</span>
              <p className="font-body text-body-md text-on-surface-variant whitespace-pre-line">
                {tournament.rulesText}
              </p>
            </div>
          )}

          {tournament.eligibilityText && (
            <div className="p-3 rounded bg-surface-container-lowest border border-outline-variant/40 text-xs font-body text-on-surface-variant">
              <strong className="text-on-surface">Eligibility:</strong> {tournament.eligibilityText}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-outline-variant/40">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded bg-surface-container-high text-on-surface font-label text-label-md cursor-pointer"
            >
              Close
            </button>
            {(tournament.status === 'live' || tournament.status === 'completed' || tournament.standings.length > 0) && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onViewStandings(tournament);
                }}
                className="px-4 py-2 rounded bg-surface-container-high border border-tertiary text-tertiary font-label text-label-md cursor-pointer"
              >
                View Standings
              </button>
            )}
            {tournament.status !== 'completed' && (
              <button
                type="button"
                disabled={closed && !alreadyJoined}
                onClick={() => {
                  onClose();
                  onJoin(tournament);
                }}
                className="px-5 py-2 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[3px_3px_0_0] shadow-magenta font-label text-label-lg cursor-pointer disabled:opacity-50"
              >
                {alreadyJoined ? 'Already Registered' : closed ? 'Registration Closed' : 'Register Now'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
