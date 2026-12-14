import {
  CheckCircle2,
  Clock,
  Crosshair,
  Edit3,
  Lock,
  LogOut,
  Save,
  ShieldCheck,
  Smartphone,
  Swords,
  Trophy,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { PlayerProfile, RegisteredMatch, Tournament } from '../data/arenaxData';
import { getBadgeMeta, ProfileBadge as ProfileBadgeType } from '../utils/badgeLogic';
import { ManualPaymentSubmission } from '../utils/manualPaymentLogic';
import { formatInr, PaymentTransaction } from '../utils/paymentLogic';
import {
  computePlayerCareerStats,
  getProfileCompletionStatus,
  SERVER_REGIONS,
  TACTICAL_ROLES,
  TacticalRole,
  validatePlayerProfileInput,
} from '../utils/profileLogic';
import { UserWalletSummary } from '../utils/walletLogic';
import { ProfileBadge } from './ProfileBadge';
import { AuthenticatedGoogleUser, DeviceLockStatusInfo } from './TournamentModals';

interface ProfileSectionProps {
  profile: PlayerProfile | null;
  profileBadge?: ProfileBadgeType | null;
  badgeGrantedBy?: string | null;
  googleUser: AuthenticatedGoogleUser | null;
  deviceId: string;
  deviceStatus: DeviceLockStatusInfo;
  wallet: UserWalletSummary | null;
  demoBalance?: number;
  registeredMatches: RegisteredMatch[];
  transactions: PaymentTransaction[];
  manualSubmissions: ManualPaymentSubmission[];
  tournaments: Tournament[];
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onSaveProfile: (profile: PlayerProfile) => Promise<boolean>;
  onSignOut: () => void;
  onJumpToSection: (sectionId: string) => void;
}

type ProfileTab = 'overview' | 'lobbies' | 'passes';

export function ProfileSection({
  profile,
  profileBadge,
  badgeGrantedBy,
  googleUser,
  deviceId,
  deviceStatus,
  wallet,
  demoBalance = 0,
  registeredMatches,
  transactions,
  manualSubmissions,
  tournaments,
  onOpenAuth,
  onSaveProfile,
  onSignOut,
  onJumpToSection,
}: ProfileSectionProps) {
  const [editing, setEditing] = useState(false);
  const [activeTab, setActiveTab] = useState<ProfileTab>('overview');
  const [ign, setIgn] = useState(profile?.ign || '');
  const [squadName, setSquadName] = useState(profile?.squadName || '');
  const [uid, setUid] = useState(profile?.uid || '');
  const [region, setRegion] = useState(profile?.region || SERVER_REGIONS[0]);
  const [tacticalRole, setTacticalRole] = useState<TacticalRole>(
    profile?.tacticalRole || 'Rusher'
  );
  const [bio, setBio] = useState(profile?.bio || '');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const activeBadge = profileBadge ?? profile?.badge ?? null;
  const badgeMeta = getBadgeMeta(activeBadge);

  const stats = useMemo(
    () =>
      computePlayerCareerStats({
        profile,
        registeredMatches,
        transactions,
        manualSubmissions,
        wallet,
        tournaments,
      }),
    [profile, registeredMatches, transactions, manualSubmissions, wallet, tournaments]
  );

  const completion = useMemo(
    () => getProfileCompletionStatus(profile, Boolean(googleUser)),
    [profile, googleUser]
  );

  useEffect(() => {
    setIgn(
      profile?.ign ||
        (googleUser?.displayName ? googleUser.displayName.replace(/\s+/g, '_').slice(0, 18) : '')
    );
    setSquadName(profile?.squadName || '');
    setUid(profile?.uid || '');
    setRegion(profile?.region || SERVER_REGIONS[0]);
    setTacticalRole(profile?.tacticalRole || 'Rusher');
    setBio(profile?.bio || '');
  }, [profile, googleUser]);

  const handleOpenEdit = () => {
    setIgn(
      profile?.ign ||
        (googleUser?.displayName ? googleUser.displayName.replace(/\s+/g, '_').slice(0, 18) : '')
    );
    setSquadName(profile?.squadName || '');
    setUid(profile?.uid || '');
    setRegion(profile?.region || SERVER_REGIONS[0]);
    setTacticalRole(profile?.tacticalRole || 'Rusher');
    setBio(profile?.bio || '');
    setFormError('');
    setEditing(true);
  };

  const handleSubmitProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!googleUser) return;
    setFormError('');

    const validation = validatePlayerProfileInput({
      ign,
      squadName,
      uid,
      region,
      tacticalRole,
      bio,
    });
    if (!validation.valid) {
      setFormError(validation.error);
      return;
    }

    setSaving(true);
    try {
      const saved = await onSaveProfile({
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
      if (saved) {
        setEditing(false);
      } else {
        setFormError('Unable to save profile changes. Please check your details and try again.');
      }
    } finally {
      setSaving(false);
    }
  };

  const displayName =
    profile?.ign || googleUser?.displayName || 'ArenaX Competitor';

  return (
    <section
      id="profile"
      aria-labelledby="profile-section-heading"
      className="max-w-[1280px] w-full mx-auto px-gutter-md md:px-gutter-lg flex flex-col gap-gutter-lg scroll-mt-20"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <div className="flex items-center gap-2">
            <span className="-rotate-1 inline-flex px-2.5 py-0.5 rounded bg-primary-container text-on-primary-container font-label text-label-md border border-volt shadow-[2px_2px_0_0] shadow-tertiary">
              PLAYER IDENTITY
            </span>
          </div>
          <h2
            id="profile-section-heading"
            className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface"
          >
            Player Profile &amp; Career
          </h2>
          <p className="font-body text-body-md text-on-surface-variant">
            Manage your Free Fire MAX IGN, squad details, single-device lock, and Owner-verified badge.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {googleUser ? (
            <>
              <button
                type="button"
                onClick={() => (editing ? setEditing(false) : handleOpenEdit())}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[3px_3px_0_0] shadow-magenta hover:-translate-x-0.5 hover:-translate-y-0.5 transition-transform font-label text-label-md whitespace-nowrap cursor-pointer"
              >
                {editing ? (
                  <>
                    <X className="w-4 h-4" aria-hidden="true" />
                    Cancel Edit
                  </>
                ) : (
                  <>
                    <Edit3 className="w-4 h-4" aria-hidden="true" />
                    {completion.isProfileComplete ? 'Edit Profile' : 'Complete Profile'}
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded bg-surface-container border border-error/60 text-error hover:bg-error/10 font-label text-label-md whitespace-nowrap cursor-pointer"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                Sign Out
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded bg-surface-container border border-tertiary/70 text-tertiary hover:border-volt hover:text-volt font-label text-label-md whitespace-nowrap cursor-pointer"
              >
                <User className="w-4 h-4" aria-hidden="true" />
                Google Login
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('signup')}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[3px_3px_0_0] shadow-magenta hover:-translate-x-0.5 hover:-translate-y-0.5 transition-transform font-label text-label-lg whitespace-nowrap cursor-pointer"
              >
                Create Account
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Profile Card with Top-Left Corner Badge */}
      <div
        data-testid="user-profile-card"
        className="relative mt-2 pt-7 p-gutter-md md:p-gutter-xl rounded-md bg-surface-container border-2 border-volt shadow-[5px_5px_0_0] shadow-magenta flex flex-col gap-gutter-lg"
      >
        <ProfileBadge
          badge={googleUser ? activeBadge : null}
          corner
          showUnverified={Boolean(googleUser)}
          size="md"
          cornerClassName="-top-3.5 left-4"
        />

        {!googleUser ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-center">
            <div className="lg:col-span-7 flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <span className="w-12 h-12 rounded-full bg-primary-container border-2 border-volt flex items-center justify-center shrink-0">
                  <Crosshair className="w-6 h-6 text-on-primary-container" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="font-headline text-title-lg text-on-surface">
                    Sign In to Unlock Your Competitor Profile
                  </h3>
                  <p className="font-mono text-xs text-tertiary">
                    1 Device · 1 Google Account · Free Fire MAX Verified ID
                  </p>
                </div>
              </div>
              <p className="font-body text-body-md text-on-surface-variant max-w-2xl">
                Link your Google account once to register your Free Fire MAX IGN, Squad Name, tactical role, and Game UID. Verified players receive an Owner-granted User, Staff, or Owner badge displayed on the top-left corner of their profile.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[3px_3px_0_0] shadow-magenta font-label text-label-lg whitespace-nowrap cursor-pointer"
                >
                  Sign In with Google
                </button>
                <span className="inline-flex items-center gap-1.5 font-mono text-xs text-on-surface-variant">
                  <Lock className="w-3.5 h-3.5 text-tertiary" aria-hidden="true" />
                  {deviceStatus.locked && deviceStatus.boundEmailMasked
                    ? `Device locked to ${deviceStatus.boundEmailMasked}`
                    : 'Anti-smurf single-device lock ready'}
                </span>
              </div>
            </div>

            <div className="lg:col-span-5 grid grid-cols-2 gap-3 border-t lg:border-t-0 lg:border-l border-outline-variant/40 pt-4 lg:pt-0 lg:pl-6">
              <div className="p-3 rounded bg-surface-container-low border border-outline-variant/40">
                <span className="block font-label text-[11px] text-outline">MATCHES JOINED</span>
                <span className="font-headline text-headline-md text-on-surface tabular-nums">0</span>
              </div>
              <div className="p-3 rounded bg-surface-container-low border border-outline-variant/40">
                <span className="block font-label text-[11px] text-outline">DEMO WALLET CREDITS</span>
                <span className="font-headline text-headline-md text-volt tabular-nums">0 Credits</span>
              </div>
              <div className="p-3 rounded bg-surface-container-low border border-outline-variant/40">
                <span className="block font-label text-[11px] text-outline">BADGE STATUS</span>
                <span className="font-mono text-xs text-on-surface-variant">Sign in required</span>
              </div>
              <div className="p-3 rounded bg-surface-container-low border border-outline-variant/40">
                <span className="block font-label text-[11px] text-outline">SERVER REGION</span>
                <span className="font-mono text-xs text-tertiary">South Asia (IST)</span>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Identity Header */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-outline-variant/40 pb-5">
              <div className="flex items-start sm:items-center gap-4 min-w-0">
                {googleUser.photoUrl ? (
                  <img
                    src={googleUser.photoUrl}
                    alt={displayName}
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 rounded-full border-2 border-volt shrink-0 object-cover"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-full bg-primary-container border-2 border-volt flex items-center justify-center font-headline text-headline-md text-on-primary-container shrink-0">
                    {(displayName[0] || 'A').toUpperCase()}
                  </div>
                )}

                <div className="min-w-0 flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3
                      data-testid="profile-display-ign"
                      className="font-headline text-headline-md text-on-surface truncate"
                    >
                      {displayName}
                    </h3>
                    {profile?.tacticalRole && (
                      <span className="font-label text-label-md text-volt">
                        · {profile.tacticalRole}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-xs text-on-surface-variant">
                    <span>{googleUser.email}</span>
                    {profile?.squadName && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-tertiary font-semibold">{profile.squadName}</span>
                      </>
                    )}
                    {profile?.uid && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">UID {profile.uid}</span>
                      </>
                    )}
                    {profile?.region && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{profile.region}</span>
                      </>
                    )}
                  </div>

                  {profile?.bio && (
                    <p className="font-body text-sm text-on-surface-variant max-w-2xl">
                      {profile.bio}
                    </p>
                  )}

                  <p className="font-body text-xs text-outline">
                    {badgeMeta.verified
                      ? `${badgeMeta.title} · Granted by ${badgeGrantedBy || profile?.badgeGrantedBy || 'Owner'}`
                      : badgeMeta.description}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-container-lowest border border-success/50 font-mono text-xs text-success">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>1-Device Bound</span>
                </span>
                {deviceId && (
                  <span className="font-mono text-[11px] text-outline px-2.5 py-1.5 rounded bg-surface-container-low border border-outline-variant/40 tabular-nums">
                    {deviceId.slice(0, 12)}...
                  </span>
                )}
              </div>
            </div>

            {/* Inline Edit Profile Form OR Career Metrics + Tabs */}
            {editing ? (
              <form
                onSubmit={handleSubmitProfile}
                data-testid="profile-edit-form"
                className="flex flex-col gap-4 bg-surface-container-low border border-tertiary/50 rounded-md p-4 md:p-5"
              >
                <div className="flex items-center justify-between gap-2 border-b border-outline-variant/30 pb-2.5">
                  <h4 className="font-headline text-title-md text-on-surface">
                    Update Competitor Details
                  </h4>
                  <span className="font-mono text-xs text-outline">
                    Synced with ArenaX &amp; Firestore
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="profile-ign"
                      className="font-label text-label-md text-on-surface-variant"
                    >
                      PLAYER IGN
                    </label>
                    <input
                      id="profile-ign"
                      type="text"
                      value={ign}
                      onChange={(e) => setIgn(e.target.value)}
                      placeholder="e.g. Kaze_AX"
                      className="w-full px-3 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface focus:outline-none focus:border-volt"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="profile-squad"
                      className="font-label text-label-md text-on-surface-variant"
                    >
                      PRIMARY SQUAD NAME
                    </label>
                    <input
                      id="profile-squad"
                      type="text"
                      value={squadName}
                      onChange={(e) => setSquadName(e.target.value)}
                      placeholder="e.g. CYBER DRIFT"
                      className="w-full px-3 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface focus:outline-none focus:border-volt"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="profile-uid"
                      className="font-label text-label-md text-on-surface-variant"
                    >
                      FREE FIRE MAX UID
                    </label>
                    <input
                      id="profile-uid"
                      type="text"
                      value={uid}
                      onChange={(e) => setUid(e.target.value)}
                      placeholder="e.g. 2489104452"
                      className="w-full px-3 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface font-mono focus:outline-none focus:border-volt"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="profile-region"
                      className="font-label text-label-md text-on-surface-variant"
                    >
                      SERVER REGION
                    </label>
                    <select
                      id="profile-region"
                      value={region}
                      onChange={(e) => setRegion(e.target.value)}
                      className="w-full px-3 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface focus:outline-none focus:border-volt"
                    >
                      {SERVER_REGIONS.map((reg) => (
                        <option key={reg} value={reg}>
                          {reg}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="profile-role"
                      className="font-label text-label-md text-on-surface-variant"
                    >
                      TACTICAL ROLE
                    </label>
                    <select
                      id="profile-role"
                      value={tacticalRole}
                      onChange={(e) => setTacticalRole(e.target.value as TacticalRole)}
                      className="w-full px-3 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface focus:outline-none focus:border-volt"
                    >
                      {TACTICAL_ROLES.map((roleOption) => (
                        <option key={roleOption} value={roleOption}>
                          {roleOption}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="profile-bio"
                      className="font-label text-label-md text-on-surface-variant"
                    >
                      PLAYER BIO (OPTIONAL)
                    </label>
                    <input
                      id="profile-bio"
                      type="text"
                      maxLength={160}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder="e.g. Bermuda IGL · Clash Squad 4v4"
                      className="w-full px-3 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface focus:outline-none focus:border-volt"
                    />
                  </div>
                </div>

                {formError && (
                  <p role="alert" className="text-sm text-error font-semibold">
                    {formError}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setFormError('');
                      setEditing(false);
                    }}
                    className="px-4 py-2 rounded bg-surface-container-high text-on-surface-variant hover:text-on-surface font-label text-label-md cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[3px_3px_0_0] shadow-magenta font-label text-label-lg cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-4 h-4" aria-hidden="true" />
                    {saving ? 'Saving...' : 'Save Profile Changes'}
                  </button>
                </div>
              </form>
            ) : (
              <>
                {/* 4 Real Career Stat Tiles */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="p-3.5 rounded bg-surface-container-low border border-outline-variant/40 flex flex-col gap-1">
                    <span className="font-label text-[11px] text-outline">MATCHES JOINED</span>
                    <span className="font-headline text-headline-md text-on-surface tabular-nums">
                      {stats.matchesJoined}
                    </span>
                  </div>
                  <div className="p-3.5 rounded bg-surface-container-low border border-outline-variant/40 flex flex-col gap-1">
                    <span className="font-label text-[11px] text-outline">VERIFIED PASSES</span>
                    <span className="font-headline text-headline-md text-tertiary tabular-nums">
                      {stats.verifiedPassesCount}
                    </span>
                  </div>
                  <div className="p-3.5 rounded bg-surface-container-low border border-outline-variant/40 flex flex-col gap-1">
                    <span className="font-label text-[11px] text-outline">TOURNAMENT WINS</span>
                    <span className="font-headline text-headline-md text-volt tabular-nums">
                      {stats.completedWinsCount}
                    </span>
                  </div>
                  <div className="p-3.5 rounded bg-surface-container-low border border-outline-variant/40 flex flex-col gap-1">
                    <span className="font-label text-[11px] text-outline">DEMO WALLET CREDITS</span>
                    <span className="font-headline text-headline-md text-success tabular-nums">
                      {demoBalance.toLocaleString('en-IN')} Credits
                    </span>
                  </div>
                </div>

                {/* Incomplete Profile Prompt */}
                {!completion.isProfileComplete && (
                  <div className="p-3.5 rounded bg-surface-container-low border border-warning/60 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 text-sm text-on-surface">
                      <Clock className="w-4 h-4 text-warning shrink-0" aria-hidden="true" />
                      <span>
                        Profile {completion.completionPercent}% complete — add{' '}
                        <strong className="text-volt">{completion.missingFields.join(', ')}</strong> to join Free Fire MAX brackets.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleOpenEdit}
                      className="px-3.5 py-1.5 rounded bg-volt text-on-volt font-label text-label-md whitespace-nowrap cursor-pointer"
                    >
                      Complete Setup
                    </button>
                  </div>
                )}

                {/* Activity Tabs */}
                <div className="flex flex-col gap-4">
                  <div
                    role="tablist"
                    aria-label="Player profile sections"
                    className="inline-flex max-w-full overflow-x-auto self-start items-center gap-1 p-1 rounded bg-surface-container-low border border-outline-variant/50"
                  >
                    {(
                      [
                        { id: 'overview', label: 'Identity Overview' },
                        { id: 'lobbies', label: `Joined Lobbies (${registeredMatches.length})` },
                        {
                          id: 'passes',
                          label: `Passes & Wallet (${transactions.length + manualSubmissions.length})`,
                        },
                      ] as const
                    ).map((tab) => {
                      const active = activeTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          role="tab"
                          type="button"
                          aria-selected={active}
                          onClick={() => setActiveTab(tab.id)}
                          className={`px-3.5 py-1.5 rounded font-label text-label-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                            active
                              ? 'bg-volt text-on-volt'
                              : 'text-on-surface-variant hover:text-on-surface'
                          }`}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>

                  {activeTab === 'overview' && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="p-4 rounded bg-surface-container-low border border-outline-variant/40 flex flex-col gap-2.5">
                        <span className="font-label text-label-md text-tertiary">
                          ACCOUNT VERIFICATION STATUS
                        </span>
                        <ul className="flex flex-col gap-2 text-sm text-on-surface-variant">
                          <li className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-2">
                              <CheckCircle2 className="w-4 h-4 text-success shrink-0" aria-hidden="true" />
                              Google Verified Account
                            </span>
                            <span className="font-mono text-xs text-success">Verified</span>
                          </li>
                          <li className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-2">
                              <Smartphone className="w-4 h-4 text-tertiary shrink-0" aria-hidden="true" />
                              Single-Device Lock
                            </span>
                            <span className="font-mono text-xs text-tertiary">Active</span>
                          </li>
                          <li className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-2">
                              <Swords className="w-4 h-4 text-volt shrink-0" aria-hidden="true" />
                              Free Fire MAX Competitor ID
                            </span>
                            <span className="font-mono text-xs text-on-surface">
                              {completion.isProfileComplete ? 'Configured' : 'Incomplete'}
                            </span>
                          </li>
                          <li className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-2">
                              <Trophy className="w-4 h-4 text-magenta shrink-0" aria-hidden="true" />
                              Owner Badge
                            </span>
                            <span className="font-mono text-xs text-volt">
                              {badgeMeta.shortLabel}
                            </span>
                          </li>
                        </ul>
                      </div>

                      <div className="p-4 rounded bg-surface-container-low border border-outline-variant/40 flex flex-col justify-between gap-3">
                        <div className="flex flex-col gap-1.5">
                          <span className="font-label text-label-md text-tertiary">
                            QUICK ACTIONS
                          </span>
                          <p className="text-sm text-on-surface-variant">
                            Jump directly to your custom room codes, wallet balance, or open Free Fire MAX brackets.
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => onJumpToSection('tournaments')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-primary-container text-on-primary-container border border-volt font-label text-label-md whitespace-nowrap cursor-pointer"
                          >
                            <Swords className="w-3.5 h-3.5" aria-hidden="true" />
                            Browse Brackets
                          </button>
                          <button
                            type="button"
                            onClick={() => onJumpToSection('wallet')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-surface-container border border-tertiary/60 text-tertiary hover:border-volt hover:text-volt font-label text-label-md whitespace-nowrap cursor-pointer"
                          >
                            <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
                            Open Wallet
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {activeTab === 'lobbies' && (
                    <div className="flex flex-col gap-2.5">
                      {registeredMatches.length === 0 ? (
                        <div className="p-5 rounded bg-surface-container-low border border-outline-variant/40 flex flex-wrap items-center justify-between gap-3">
                          <p className="text-sm text-on-surface-variant">
                            You have not joined any Free Fire MAX lobbies yet.
                          </p>
                          <button
                            type="button"
                            onClick={() => onJumpToSection('tournaments')}
                            className="px-4 py-2 rounded bg-volt text-on-volt font-label text-label-md cursor-pointer"
                          >
                            Find a Tournament
                          </button>
                        </div>
                      ) : (
                        registeredMatches.map((m) => (
                          <div
                            key={m.tournamentId}
                            className="p-3.5 rounded bg-surface-container-low border border-outline-variant/40 flex flex-wrap items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="font-title text-sm text-on-surface truncate">
                                {m.title}
                              </p>
                              <p className="font-mono text-xs text-on-surface-variant">
                                {m.squadName} · {m.scheduleLabel}
                              </p>
                            </div>
                            <div className="flex items-center gap-3 shrink-0">
                              <span className="font-mono text-xs text-tertiary tabular-nums">
                                {m.roomUnlocked ? `Room ${m.roomId}` : 'Room Locked'}
                              </span>
                              <button
                                type="button"
                                onClick={() => onJumpToSection('my-matches')}
                                className="px-3 py-1.5 rounded bg-surface-container border border-outline-variant hover:border-volt text-xs font-label text-on-surface cursor-pointer"
                              >
                                View Lobby
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {activeTab === 'passes' && (
                    <div className="flex flex-col gap-2.5">
                      {transactions.length === 0 && manualSubmissions.length === 0 ? (
                        <div className="p-5 rounded bg-surface-container-low border border-outline-variant/40 flex flex-wrap items-center justify-between gap-3">
                          <p className="text-sm text-on-surface-variant">
                            No event pass payments or manual QR submissions recorded yet.
                          </p>
                          <button
                            type="button"
                            onClick={() => onJumpToSection('payments')}
                            className="px-4 py-2 rounded bg-surface-container border border-tertiary/60 text-tertiary font-label text-label-md cursor-pointer"
                          >
                            View Payments
                          </button>
                        </div>
                      ) : (
                        <>
                          {manualSubmissions.map((sub) => (
                            <div
                              key={sub.id}
                              className="p-3.5 rounded bg-surface-container-low border border-outline-variant/40 flex flex-wrap items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <p className="font-title text-sm text-on-surface truncate">
                                  {sub.tournamentTitle} (Manual UPI)
                                </p>
                                <p className="font-mono text-xs text-on-surface-variant tabular-nums">
                                  UTR {sub.transactionRef} · {formatInr(sub.submittedAmountInr)}
                                </p>
                              </div>
                              <span
                                className={`font-label text-xs uppercase ${
                                  sub.status === 'verified'
                                    ? 'text-success'
                                    : sub.status === 'rejected'
                                    ? 'text-error'
                                    : 'text-warning'
                                }`}
                              >
                                {sub.status}
                              </span>
                            </div>
                          ))}
                          {transactions.map((tx) => (
                            <div
                              key={tx.id}
                              className="p-3.5 rounded bg-surface-container-low border border-outline-variant/40 flex flex-wrap items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <p className="font-title text-sm text-on-surface truncate">
                                  {tx.tournamentTitle}
                                </p>
                                <p className="font-mono text-xs text-on-surface-variant tabular-nums">
                                  {tx.referenceId} · {formatInr(tx.breakdown.totalPayableInr)}
                                </p>
                              </div>
                              <span
                                className={`font-label text-xs uppercase ${
                                  tx.status === 'success'
                                    ? 'text-success'
                                    : tx.status === 'failed' || tx.status === 'refund_rejected'
                                    ? 'text-error'
                                    : 'text-tertiary'
                                }`}
                              >
                                {tx.status.replace(/_/g, ' ')}
                              </span>
                            </div>
                          ))}
                        </>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}
