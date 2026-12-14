import {
  ArrowRight,
  ChevronDown,
  Radio,
  ShieldCheck,
  Swords,
  Trophy,
  Users,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdminConsole, AdminMemorySession } from './components/admin/AdminConsole';
import { HallOfFameCarousel } from './components/HallOfFameCarousel';
import { LeaderboardAndMatches } from './components/LeaderboardAndMatches';
import { LiveMatchTicker } from './components/LiveMatchTicker';
import { MobileBottomNav, MobileNavTab } from './components/MobileBottomNav';
import { Navbar } from './components/Navbar';
import { PaymentCheckoutModal } from './components/PaymentCheckoutModal';
import { PlayerPaymentDashboard } from './components/PlayerPaymentDashboard';
import { ProfileSection } from './components/ProfileSection';
import { ReceiptModal } from './components/ReceiptModal';
import { ResilientImage } from './components/ResilientImage';
import { WalletSection } from './components/WalletSection';
import { WalletTopUpModal } from './components/WalletTopUpModal';
import {
  AuthenticatedGoogleUser,
  AuthModal,
  DeviceLockStatusInfo,
  PolicyModal,
  StandingsModal,
  TournamentDetailsModal,
} from './components/TournamentModals';
import {
  FAQ_ITEMS,
  formatHMS,
  GAME_ARENAS,
  GameArena,
  GameId,
  HERO_STAGE_IMAGE,
  INITIAL_NOTIFICATIONS,
  INITIAL_TOURNAMENTS,
  LEADERBOARD_ENTRIES,
  LeaderboardEntry,
  NotificationItem,
  PlayerProfile,
  RegisteredMatch,
  StandingsRow,
  Tournament,
} from './data/arenaxData';
import {
  auth,
  consumeGoogleRedirectResult,
  cancelSandboxRequestInFirestore,
  ensureSandboxWalletInFirestore,
  ensureUserWalletInFirestore,
  fetchPlayerBadgeFromFirestore,
  getOrCreatePersistentDeviceId,
  signInWithGoogleFirebase,
  signInWithGoogleRedirectFirebase,
  signOutFirebase,
  submitSandboxRequestToFirestore,
  subscribeToAuthState,
  syncPlayerProfileToFirestore,
  verifyAndBindDeviceInFirestore,
} from './firebase';
import { filterAnnouncementsForPlayer } from './utils/adminLogic';
import { AdminTournament, AnnouncementItem, WebsiteSettings } from './utils/adminTypes';
import { ProfileBadge as ProfileBadgeType } from './utils/badgeLogic';
import { classifyGoogleAuthError } from './utils/googleAuthHelpers';
import { formatInr, PaymentMethod, PaymentTransaction } from './utils/paymentLogic';
import { ManualPaymentSubmission, PublicManualMerchantInfo } from './utils/manualPaymentLogic';
import { TickerBroadcastItem } from './utils/tickerLogic';
import { HallOfFameEntry } from './utils/hallOfFameLogic';
import {
  createDefaultSandboxSettings,
  PlayerTransactionNotification,
  SandboxPaymentSettings,
  SandboxTransactionRequest,
  SandboxWalletAccount,
} from './utils/sandboxWalletLogic';
import { UserWalletSummary, WalletLedgerEntry } from './utils/walletLogic';

const STORAGE_PROFILE_KEY = 'arenax_player_profile_v1';
const STORAGE_MATCHES_KEY = 'arenax_registered_matches_v1';

interface PublicTournamentPayload extends AdminTournament {
  registrationClosed?: boolean;
  standings?: StandingsRow[];
}

interface PublicSiteStats {
  activePlayers: number;
  tournamentsHosted: number;
  verifiedRevenueInr: number;
  activeMatches: number;
}

const DEFAULT_ENABLED_METHODS: Record<PaymentMethod, boolean> = {
  upi: true,
  qr: true,
  debit_card: true,
  credit_card: true,
  net_banking: true,
};

const DEFAULT_MANUAL_MERCHANT: PublicManualMerchantInfo = {
  enabled: false,
  merchantName: '',
  upiVpa: '',
  accountHolderLegalName: '',
  adultAgeConfirmed: false,
  merchantKycVerified: false,
  instructions:
    'Scan the verified ArenaX merchant QR using any UPI app, pay the exact INR event fee shown, then enter your 12-digit UTR / transaction reference and upload a screenshot.',
};

function mapAdminTournamentToPublic(
  item: PublicTournamentPayload,
  existingMap: Map<string, Tournament>
): Tournament & { registrationClosed?: boolean } {
  const existing = existingMap.get(item.id);
  const mappedStatus: Tournament['status'] =
    item.status === 'live'
      ? 'live'
      : item.status === 'completed'
      ? 'completed'
      : 'upcoming';

  const badgeType: Tournament['badgeType'] =
    mappedStatus === 'live'
      ? 'live'
      : item.entryFeeInr === 0
      ? 'free'
      : 'upcoming';

  const badgeLabel =
    mappedStatus === 'live'
      ? 'LIVE CHECK-IN'
      : item.entryFeeInr === 0
      ? 'FREE ENTRY'
      : 'UPCOMING';

  const fallbackCountdown =
    mappedStatus === 'upcoming' ? 14400 : mappedStatus === 'live' ? 1800 : 0;

  return {
    id: item.id,
    title: item.title,
    description: item.description,
    gameId: item.gameId,
    gameLabel: item.gameLabel,
    modeLabel: item.format.toUpperCase(),
    status: mappedStatus,
    featured: item.featured,
    isHeroMajor: item.isHeroMajor,
    badgeType,
    badgeLabel,
    image: item.bannerUrl || existing?.image || HERO_STAGE_IMAGE,
    scheduleLabel: item.scheduleLabel || item.matchDateTimeIst,
    registrationClosesAt: item.registrationClosesAt,
    prizePool: item.sponsorReward,
    entryFee: item.entryFeeInr === 0 ? 'Free Entry (₹0)' : `₹${item.entryFeeInr} Event Fee`,
    entryFeeInr: item.entryFeeInr,
    registeredSlots: item.registeredSlots,
    maxSlots: item.maxSlots,
    slotUnit: item.slotUnit || 'Teams',
    mapOrFormat: item.mapOrFormat,
    rulesText: item.rulesText,
    eligibilityText: item.eligibilityText,
    countdownSeconds:
      existing && existing.countdownSeconds > 0
        ? existing.countdownSeconds
        : fallbackCountdown,
    liveMeta: `${
      mappedStatus === 'live' ? 'Lobby Open' : 'Registration Open'
    } · ${item.registeredSlots}/${item.maxSlots} ${item.slotUnit || 'Teams'}`,
    winnerText:
      existing?.winnerText ||
      (mappedStatus === 'completed' && item.standings && item.standings[0]
        ? `Winner: ${item.standings[0].squad}`
        : undefined),
    standings:
      item.standings && item.standings.length > 0
        ? item.standings
        : existing?.standings || [],
    registrationClosed:
      item.registrationClosed ??
      (item.autoCloseOnFull && item.registeredSlots >= item.maxSlots),
  };
}

export default function App() {
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname || '/' : '/'
  );
  // Admin bearer token kept strictly in React memory across SPA navigation (cleared on Logout/reload)
  const [adminSession, setAdminSession] = useState<AdminMemorySession | null>(null);

  const navigate = useCallback((nextPath: string) => {
    const clean = nextPath.startsWith('/') ? nextPath : `/${nextPath}`;
    if (window.location.pathname !== clean) {
      window.history.pushState({}, '', clean);
    }
    setPathname(clean);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setPathname(window.location.pathname || '/');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const [tournaments, setTournaments] = useState<
    (Tournament & { registrationClosed?: boolean })[]
  >(INITIAL_TOURNAMENTS);
  const [heroMajor, setHeroMajor] = useState<
    (Tournament & { registrationClosed?: boolean }) | null
  >(null);
  const [websiteCms, setWebsiteCms] = useState<WebsiteSettings | null>(null);
  const [publicStats, setPublicStats] = useState<PublicSiteStats>({
    activePlayers: 0,
    tournamentsHosted: INITIAL_TOURNAMENTS.length,
    verifiedRevenueInr: 0,
    activeMatches: 0,
  });
  const [leaderboardEntries, setLeaderboardEntries] =
    useState<LeaderboardEntry[]>(LEADERBOARD_ENTRIES);

  const [scheduleTab, setScheduleTab] = useState<'live' | 'upcoming' | 'completed'>('live');
  const [selectedGameFilter, setSelectedGameFilter] = useState<GameId | 'all'>('all');
  const [mobileNavTab, setMobileNavTab] = useState<MobileNavTab>('home');
  const [openFaqId, setOpenFaqId] = useState<string | null>('faq-room-ids');

  const [joinTarget, setJoinTarget] = useState<Tournament | null>(null);
  const [detailsTarget, setDetailsTarget] = useState<
    (Tournament & { registrationClosed?: boolean }) | null
  >(null);
  const [standingsTarget, setStandingsTarget] = useState<Tournament | null>(null);
  const [authMode, setAuthMode] = useState<'login' | 'signup' | null>(null);
  const [policyTopic, setPolicyTopic] = useState<'fairplay' | 'support' | 'terms' | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [siteLoading, setSiteLoading] = useState<boolean>(true);
  const [siteError, setSiteError] = useState<string | null>(null);
  const [rawAnnouncements, setRawAnnouncements] = useState<AnnouncementItem[]>([]);

  const [notifications, setNotifications] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);
  const [transactions, setTransactions] = useState<PaymentTransaction[]>([]);
  const [manualSubmissions, setManualSubmissions] = useState<ManualPaymentSubmission[]>([]);
  const [manualMerchant, setManualMerchant] =
    useState<PublicManualMerchantInfo>(DEFAULT_MANUAL_MERCHANT);
  const [receiptTx, setReceiptTx] = useState<PaymentTransaction | null>(null);
  const [enabledMethods, setEnabledMethods] = useState<Record<PaymentMethod, boolean>>(
    DEFAULT_ENABLED_METHODS
  );
  const [tickerItems, setTickerItems] = useState<TickerBroadcastItem[]>([]);
  const [tickerStreamConnected, setTickerStreamConnected] = useState<boolean>(false);
  const [hallOfFameRefresh, setHallOfFameRefresh] = useState<number>(0);

  const [deviceId, setDeviceId] = useState<string>('');
  const [deviceStatus, setDeviceStatus] = useState<DeviceLockStatusInfo>({ locked: false });
  const [googleUser, setGoogleUser] = useState<AuthenticatedGoogleUser | null>(null);
  const [wallet, setWallet] = useState<UserWalletSummary | null>(null);
  const [walletLedger, setWalletLedger] = useState<WalletLedgerEntry[]>([]);
  const [sandboxWallet, setSandboxWallet] = useState<SandboxWalletAccount | null>(null);
  const [sandboxRequests, setSandboxRequests] = useState<SandboxTransactionRequest[]>([]);
  const [sandboxSettings, setSandboxSettings] = useState<SandboxPaymentSettings>(() =>
    createDefaultSandboxSettings()
  );
  const [sandboxNotifications, setSandboxNotifications] = useState<
    PlayerTransactionNotification[]
  >([]);
  const [walletTopUpOpen, setWalletTopUpOpen] = useState<boolean>(false);
  const [walletTopUpInitialAmount, setWalletTopUpInitialAmount] = useState<number | undefined>(
    undefined
  );
  const [authError, setAuthError] = useState<string>('');
  const [signingIn, setSigningIn] = useState<boolean>(false);

  const [profile, setProfile] = useState<PlayerProfile | null>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_PROFILE_KEY);
      if (!saved) return null;
      const parsed = JSON.parse(saved) as PlayerProfile;
      return parsed?.googleUid ? parsed : null;
    } catch {
      return null;
    }
  });
  const [profileBadgeInfo, setProfileBadgeInfo] = useState<{
    badge: ProfileBadgeType | null;
    badgeVerified: boolean;
    badgeGrantedBy?: string | null;
  }>({
    badge: profile?.badge ?? null,
    badgeVerified: Boolean(profile?.badgeVerified),
    badgeGrantedBy: profile?.badgeGrantedBy ?? null,
  });

  const [registeredMatches, setRegisteredMatches] = useState<RegisteredMatch[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_MATCHES_KEY);
      return saved ? (JSON.parse(saved) as RegisteredMatch[]) : [];
    } catch {
      return [];
    }
  });

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((current) => (current === msg ? null : current));
    }, 3600);
  }, []);

  const fetchPublicSiteState = useCallback(async () => {
    setSiteError(null);
    try {
      const [siteRes, gwRes] = await Promise.all([
        fetch('/api/public/site-state'),
        fetch('/api/payments/gateway-info'),
      ]);

      if (!siteRes.ok) {
        setSiteError('Unable to load live tournaments from ArenaX server. Showing saved schedule.');
      }

      if (siteRes.ok) {
        const siteData = (await siteRes.json()) as {
          tournaments?: PublicTournamentPayload[];
          announcements?: AnnouncementItem[];
          website?: WebsiteSettings;
          stats?: PublicSiteStats;
          leaderboard?: LeaderboardEntry[];
          tickerItems?: TickerBroadcastItem[];
        };

        if (Array.isArray(siteData.tournaments)) {
          const incomingTournaments = siteData.tournaments;
          const activeIds = new Set(incomingTournaments.map((t) => t.id));

          setTournaments((prev) => {
            const existingMap = new Map<string, Tournament>();
            prev.forEach((t) => existingMap.set(t.id, t));
            return incomingTournaments
              .filter((t) => !t.isHeroMajor)
              .map((t) => mapAdminTournamentToPublic(t, existingMap));
          });

          const heroPayload = incomingTournaments.find((t) => t.isHeroMajor);
          setHeroMajor((prev) => {
            if (!heroPayload) return null;
            const map = prev ? new Map<string, Tournament>([[prev.id, prev]]) : new Map();
            return mapAdminTournamentToPublic(heroPayload, map);
          });

          setRegisteredMatches((prev) => {
            const filtered = prev.filter((m) => activeIds.has(m.tournamentId));
            if (filtered.length !== prev.length) {
              try {
                localStorage.setItem(STORAGE_MATCHES_KEY, JSON.stringify(filtered));
              } catch {
                // ignore storage errors
              }
              return filtered;
            }
            return prev;
          });
        }

        if (siteData.announcements) {
          setRawAnnouncements(siteData.announcements);
        }

        if (siteData.website) {
          setWebsiteCms(siteData.website);
        }
        if (siteData.stats) {
          setPublicStats(siteData.stats);
        }
        if (Array.isArray(siteData.leaderboard)) {
          setLeaderboardEntries(siteData.leaderboard);
        }
        if ((siteData as { manualMerchant?: PublicManualMerchantInfo }).manualMerchant) {
          setManualMerchant(
            (siteData as { manualMerchant: PublicManualMerchantInfo }).manualMerchant
          );
        }
        if (Array.isArray(siteData.tickerItems)) {
          setTickerItems(siteData.tickerItems);
        }
        setHallOfFameRefresh((n) => n + 1);
      }

      if (gwRes.ok) {
        const gwData = (await gwRes.json()) as {
          enabledMethods?: Record<PaymentMethod, boolean>;
          manualMerchant?: PublicManualMerchantInfo;
        };
        if (gwData.enabledMethods) {
          setEnabledMethods(gwData.enabledMethods);
        }
        if (gwData.manualMerchant) {
          setManualMerchant(gwData.manualMerchant);
        }
      }
    } catch {
      setSiteError('Network error syncing ArenaX brackets. Showing cached schedule.');
    } finally {
      setSiteLoading(false);
    }
  }, []);

  const fetchMyMatches = useCallback(
    async (opts?: { uid?: string; squad?: string; googleUid?: string; devId?: string }) => {
      const googleUid = opts?.googleUid;
      const uid = opts?.uid;
      const squad = opts?.squad;
      const devId = opts?.devId;
      if (!googleUid && !uid && !squad) return;
      try {
        const params = new URLSearchParams();
        if (googleUid) params.set('googleUid', googleUid);
        if (devId) params.set('deviceId', devId);
        if (uid) params.set('uid', uid);
        if (squad) params.set('squad', squad);
        const res = await fetch(`/api/public/my-matches?${params.toString()}`);
        if (!res.ok) return;
        const data = (await res.json()) as { matches?: RegisteredMatch[] };
        if (!Array.isArray(data.matches)) return;
        setRegisteredMatches((prev) => {
          const serverByTournament = new Map(data.matches!.map((m) => [m.tournamentId, m]));
          const next: RegisteredMatch[] = [...data.matches!];
          for (const localMatch of prev) {
            if (!serverByTournament.has(localMatch.tournamentId)) {
              next.push({
                ...localMatch,
                roomId: '',
                passcode: '',
                roomUnlocked: false,
                roomLockReason:
                  localMatch.roomLockReason ||
                  'Waiting for tournament match credentials from server.',
              });
            }
          }
          try {
            localStorage.setItem(STORAGE_MATCHES_KEY, JSON.stringify(next));
          } catch {
            // ignore
          }
          return next;
        });
      } catch {
        // ignore transient match sync error
      }
    },
    []
  );

  const fetchPlayerPayments = useCallback(
    async (uid?: string, squad?: string, googleUid?: string, devId?: string) => {
      try {
        const params = new URLSearchParams();
        if (uid) params.set('uid', uid);
        if (squad) params.set('squad', squad);
        if (googleUid) params.set('googleUid', googleUid);
        const query = params.toString();
        const res = await fetch(`/api/payments/player${query ? `?${query}` : ''}`);
        if (res.ok) {
          const data = (await res.json()) as {
            transactions?: PaymentTransaction[];
            manualSubmissions?: ManualPaymentSubmission[];
            manualMerchant?: PublicManualMerchantInfo;
          };
          if (Array.isArray(data.transactions)) {
            setTransactions(data.transactions);
          }
          if (Array.isArray(data.manualSubmissions)) {
            setManualSubmissions(data.manualSubmissions);
            const verifiedSubs = data.manualSubmissions.filter((s) => s.status === 'verified');
            if (verifiedSubs.length > 0) {
              setRegisteredMatches((prev) => {
                let changed = false;
                const next = [...prev];
                for (const sub of verifiedSubs) {
                  if (!next.some((m) => m.tournamentId === sub.tournamentId)) {
                    changed = true;
                    next.unshift({
                      tournamentId: sub.tournamentId,
                      title: sub.tournamentTitle,
                      gameLabel: sub.gameLabel,
                      scheduleLabel: 'IST Verified Bracket',
                      squadName: sub.squadName,
                      captainIgn: sub.captainIgn,
                      roomId: '',
                      passcode: '',
                      roomUnlocked: false,
                      roomLockReason: 'Credentials unlock once admin publishes the match lobby.',
                      checkedIn: true,
                      joinedAt: 'Verified',
                    });
                  }
                }
                if (changed) {
                  try {
                    localStorage.setItem(STORAGE_MATCHES_KEY, JSON.stringify(next));
                  } catch {
                    // ignore
                  }
                }
                return changed ? next : prev;
              });
              void fetchMyMatches({ uid, squad, googleUid, devId });
            }
          }
          if (data.manualMerchant) {
            setManualMerchant(data.manualMerchant);
          }
        }
      } catch {
        // ignore transient errors
      }
    },
    [fetchMyMatches]
  );

  const fetchPlayerWallet = useCallback(async (uid?: string, devId?: string) => {
    if (!uid || !devId) return;
    try {
      const res = await fetch(
        `/api/wallet?uid=${encodeURIComponent(uid)}&deviceId=${encodeURIComponent(devId)}`
      );
      if (res.ok) {
        const data = (await res.json()) as {
          wallet?: UserWalletSummary;
          ledger?: WalletLedgerEntry[];
        };
        if (data.wallet) setWallet(data.wallet);
        if (Array.isArray(data.ledger)) setWalletLedger(data.ledger);
      }
    } catch {
      // ignore transient wallet sync error
    }
  }, []);

  const fetchPlayerSandboxWallet = useCallback(async (uid?: string, devId?: string) => {
    if (!uid || !devId) return;
    try {
      const res = await fetch(
        `/api/sandbox/wallet?uid=${encodeURIComponent(uid)}&deviceId=${encodeURIComponent(devId)}`
      );
      if (res.ok) {
        const data = (await res.json()) as {
          wallet?: SandboxWalletAccount;
          requests?: SandboxTransactionRequest[];
          settings?: SandboxPaymentSettings;
          notifications?: PlayerTransactionNotification[];
        };
        if (data.wallet) setSandboxWallet(data.wallet);
        if (Array.isArray(data.requests)) setSandboxRequests(data.requests);
        if (data.settings) setSandboxSettings(data.settings);
        if (Array.isArray(data.notifications)) setSandboxNotifications(data.notifications);
      }
    } catch {
      // ignore transient sandbox wallet sync error
    }
  }, []);

  const fetchPlayerProfileBadge = useCallback(async (uid?: string, devId?: string) => {
    if (!uid || !devId) return;
    try {
      if (auth.currentUser?.uid !== uid) return;
      const res = await fetch(
        `/api/auth/profile?googleUid=${encodeURIComponent(uid)}&deviceId=${encodeURIComponent(devId)}`,
        { headers: { Authorization: `Bearer ${await auth.currentUser.getIdToken()}` } }
      );
      if (res.ok) {
        const data = (await res.json()) as {
          profile?: PlayerProfile | null;
          badgeInfo?: {
            badge: ProfileBadgeType | null;
            badgeVerified: boolean;
            badgeVerifiedAt?: string;
            badgeGrantedBy?: string;
          };
        };
        if (data.badgeInfo) {
          setProfileBadgeInfo({
            badge: data.badgeInfo.badge ?? null,
            badgeVerified: Boolean(data.badgeInfo.badgeVerified),
            badgeGrantedBy: data.badgeInfo.badgeGrantedBy ?? null,
          });
          setProfile((prev) => {
            const next = data.profile || prev;
            if (!next) return null;
            const merged: PlayerProfile = {
              ...next,
              badge: data.badgeInfo?.badge ?? next.badge ?? null,
              badgeVerified: Boolean(data.badgeInfo?.badgeVerified ?? next.badgeVerified),
              badgeVerifiedAt: data.badgeInfo?.badgeVerifiedAt || next.badgeVerifiedAt,
              badgeGrantedBy: data.badgeInfo?.badgeGrantedBy || next.badgeGrantedBy,
            };
            try {
              localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(merged));
            } catch {
              // ignore
            }
            return merged;
          });
        }
      }
      const fsBadge = await fetchPlayerBadgeFromFirestore(uid);
      if (fsBadge && fsBadge.badge) {
        setProfileBadgeInfo((prev) => ({
          badge: prev.badge ?? fsBadge.badge,
          badgeVerified: prev.badgeVerified || fsBadge.badgeVerified,
          badgeGrantedBy: prev.badgeGrantedBy || fsBadge.badgeGrantedBy || null,
        }));
      }
    } catch {
      // ignore transient badge sync error
    }
  }, []);

  const refreshDeviceStatus = useCallback(async (devId: string) => {
    if (!devId) return;
    try {
      const res = await fetch(`/api/auth/device-status?deviceId=${encodeURIComponent(devId)}`);
      if (res.ok) {
        const data = (await res.json()) as DeviceLockStatusInfo;
        setDeviceStatus({
          locked: Boolean(data.locked),
          boundUid: data.boundUid ?? null,
          boundEmailMasked: data.boundEmailMasked ?? null,
        });
      }
    } catch {
      // ignore transient device-status error
    }
  }, []);

  const verifySession = useCallback(
    async (
      fbUser: {
        uid: string;
        email: string | null;
        displayName: string | null;
        photoURL: string | null;
        emailVerified: boolean;
        getIdToken: () => Promise<string>;
      },
      activeDeviceId: string
    ): Promise<boolean> => {
      try {
        const email = fbUser.email || '';
        const idToken = await fbUser.getIdToken();
        const res = await fetch('/api/auth/google-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idToken,
            uid: fbUser.uid,
            email,
            displayName: fbUser.displayName || '',
            photoUrl: fbUser.photoURL || '',
            emailVerified: fbUser.emailVerified,
            deviceId: activeDeviceId,
          }),
        });
        if (!res.headers.get('content-type')?.includes('application/json')) {
          throw new Error(`ArenaX login service unavailable (HTTP ${res.status}). Please try again later.`);
        }
        const data = (await res.json()) as {
          firestoreSynced?: boolean;
          error?: string;
          reason?: string;
          locked?: boolean;
          boundUid?: string;
          boundEmailMasked?: string;
          profile?: PlayerProfile | null;
          badgeInfo?: {
            badge: ProfileBadgeType | null;
            badgeVerified: boolean;
            badgeVerifiedAt?: string;
            badgeGrantedBy?: string;
          };
          wallet?: UserWalletSummary | null;
        };

        if (!res.ok) {
          await signOutFirebase().catch(() => undefined);
          setGoogleUser(null);
          setProfile(null);
          setProfileBadgeInfo({ badge: null, badgeVerified: false, badgeGrantedBy: null });
          setWallet(null);
          setWalletLedger([]);
          setSandboxWallet(null);
          setSandboxRequests([]);
          setSandboxNotifications([]);
          try {
            localStorage.removeItem(STORAGE_PROFILE_KEY);
          } catch {
            // ignore
          }
          if (data.boundEmailMasked || data.locked !== undefined) {
            setDeviceStatus({
              locked: Boolean(data.locked ?? true),
              boundUid: data.boundUid ?? null,
              boundEmailMasked: data.boundEmailMasked ?? null,
            });
          }
          setAuthError(
            data.error ||
              'Single-device policy violation: Only 1 Google account is allowed per device.'
          );
          setAuthMode('login');
          return false;
        }

        if (auth.currentUser?.uid !== fbUser.uid) return false;
        const fsCheck = data.firestoreSynced ? { ok: true, message: undefined } : await verifyAndBindDeviceInFirestore(
          fbUser as Parameters<typeof verifyAndBindDeviceInFirestore>[0],
          activeDeviceId
        );
        if (!fsCheck.ok) {
          await signOutFirebase().catch(() => undefined);
          setGoogleUser(null);
          setProfile(null);
          setProfileBadgeInfo({ badge: null, badgeVerified: false, badgeGrantedBy: null });
          setWallet(null);
          setWalletLedger([]);
          setSandboxWallet(null);
          setSandboxRequests([]);
          setSandboxNotifications([]);
          setAuthError(
            fsCheck.message ||
              'This device is permanently bound to a different Google account.'
          );
          setAuthMode('login');
          return false;
        }

        const verifiedUser: AuthenticatedGoogleUser = {
          uid: fbUser.uid,
          email,
          displayName: fbUser.displayName || undefined,
          photoUrl: fbUser.photoURL || undefined,
        };
        setGoogleUser(verifiedUser);
        setAuthError('');
        setDeviceStatus({
          locked: true,
          boundUid: fbUser.uid,
          boundEmailMasked: data.boundEmailMasked ?? null,
        });

        if (data.badgeInfo) {
          setProfileBadgeInfo({
            badge: data.badgeInfo.badge ?? null,
            badgeVerified: Boolean(data.badgeInfo.badgeVerified),
            badgeGrantedBy: data.badgeInfo.badgeGrantedBy ?? null,
          });
        }

        if (data.wallet) {
          setWallet(data.wallet);
        }
        void ensureUserWalletInFirestore(
          fbUser as Parameters<typeof ensureUserWalletInFirestore>[0]
        );
        void ensureSandboxWalletInFirestore(
          fbUser as Parameters<typeof ensureSandboxWalletInFirestore>[0]
        );
        void fetchPlayerWallet(fbUser.uid, activeDeviceId);
        void fetchPlayerSandboxWallet(fbUser.uid, activeDeviceId);
        void fetchPlayerProfileBadge(fbUser.uid, activeDeviceId);

        if (data.profile) {
          setProfile(data.profile);
          try {
            localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(data.profile));
          } catch {
            // ignore
          }
        } else {
          setProfile((prev) => {
            if (!data.firestoreSynced && prev && prev.googleUid === fbUser.uid) {
              return prev;
            }
            try {
              localStorage.removeItem(STORAGE_PROFILE_KEY);
            } catch {
              // ignore
            }
            return null;
          });
        }
        setAuthMode(mode => mode ? (data.profile ? null : 'signup') : null);
        void fetchPublicSiteState();
        return true;
      } catch (err) {
        await signOutFirebase().catch(() => undefined);
        setAuthMode('login');
        setAuthError(
          err instanceof Error ? err.message : 'Unable to verify Google device binding.'
        );
        return false;
      }
    },
    [fetchPlayerProfileBadge, fetchPlayerSandboxWallet, fetchPlayerWallet, fetchPublicSiteState]
  );

  const pendingSessions = useRef(new Map<string, Promise<boolean>>());
  const verifyGoogleAccountWithDevice = useCallback(
    (user: Parameters<typeof verifySession>[0], devId: string) => {
      const key = user.uid + ':' + devId;
      const existing = pendingSessions.current.get(key);
      if (existing) return existing;
      const request = verifySession(user, devId).finally(() => {
        pendingSessions.current.delete(key);
      });
      pendingSessions.current.set(key, request);
      return request;
    },
    [verifySession]
  );

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | null = null;

    void (async () => {
      const devId = await getOrCreatePersistentDeviceId();
      if (!active) return;
      setDeviceId(devId);
      await refreshDeviceStatus(devId);

      try {
        const redirectAuth = await consumeGoogleRedirectResult();
        if (active && redirectAuth?.user) {
          await verifyGoogleAccountWithDevice(redirectAuth.user, devId);
        }
      } catch (err) {
        if (active) {
          const classified = classifyGoogleAuthError(err, window.location.hostname);
          setAuthError(classified.message);
          setAuthMode('login');
        }
      }

      unsubscribe = subscribeToAuthState((fbUser) => {
        if (!active) return;
        if (!fbUser) {
          setGoogleUser(null);
          setProfile(null);
          setProfileBadgeInfo({ badge: null, badgeVerified: false, badgeGrantedBy: null });
          setWallet(null);
          setWalletLedger([]);
          setSandboxWallet(null);
          setSandboxRequests([]);
          setSandboxNotifications([]);
          return;
        }
        void verifyGoogleAccountWithDevice(fbUser, devId);
      });
    })();

    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  }, [refreshDeviceStatus, verifyGoogleAccountWithDevice]);

  useEffect(() => {
    void fetchPublicSiteState();
  }, [fetchPublicSiteState]);

  useEffect(() => {
    const joinedIds = registeredMatches.map((m) => m.tournamentId);
    const targeted = filterAnnouncementsForPlayer(rawAnnouncements, joinedIds);
    setNotifications((prev) => {
      const readSet = new Set(prev.filter((n) => !n.unread).map((n) => n.id));
      const fromServer: NotificationItem[] = targeted.map((a) => ({
        id: a.id,
        title: a.title,
        detail: a.message,
        timeAgo: 'Live Alert',
        unread: !readSet.has(a.id),
      }));
      const serverIds = new Set(fromServer.map((n) => n.id));
      const fallbackTail = INITIAL_NOTIFICATIONS.filter((n) => !serverIds.has(n.id));
      return [...fromServer, ...fallbackTail];
    });
  }, [rawAnnouncements, registeredMatches]);

  useEffect(() => {
    void fetchPlayerPayments(profile?.uid, profile?.squadName, googleUser?.uid, deviceId);
    void fetchMyMatches({
      uid: profile?.uid,
      squad: profile?.squadName,
      googleUid: googleUser?.uid,
      devId: deviceId,
    });
    if (googleUser?.uid && deviceId && !pathname.startsWith('/admin')) {
      void fetchPlayerProfileBadge(googleUser.uid, deviceId);
      void fetchPlayerSandboxWallet(googleUser.uid, deviceId);
    }
  }, [
    fetchPlayerPayments,
    fetchMyMatches,
    fetchPlayerProfileBadge,
    fetchPlayerSandboxWallet,
    profile?.uid,
    profile?.squadName,
    googleUser?.uid,
    deviceId,
    pathname,
  ]);

  // Real-time SSE broadcast feed for live match updates
  useEffect(() => {
    if (pathname.startsWith('/admin') || typeof EventSource === 'undefined') {
      return;
    }
    const source = new EventSource('/api/public/ticker/stream');
    source.onopen = () => {
      setTickerStreamConnected(true);
    };
    source.addEventListener('ticker', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent<string>).data) as {
          items?: TickerBroadcastItem[];
        };
        if (Array.isArray(data.items)) {
          setTickerItems(data.items);
          setTickerStreamConnected(true);
          if (data.items.some((item) => item.type === 'winner_declared')) {
            setHallOfFameRefresh((n) => n + 1);
          }
        }
      } catch {
        // ignore malformed stream frame
      }
    });
    source.onerror = () => {
      setTickerStreamConnected(false);
    };
    return () => {
      source.close();
      setTickerStreamConnected(false);
    };
  }, [pathname]);

  // Live 1-second countdown tick for Hero Major and all Featured / Upcoming tournaments
  useEffect(() => {
    if (pathname.startsWith('/admin')) return;
    const timer = window.setInterval(() => {
      setHeroMajor((prev) =>
        prev
          ? {
              ...prev,
              countdownSeconds: prev.countdownSeconds > 0 ? prev.countdownSeconds - 1 : 0,
            }
          : null
      );
      setTournaments((prev) =>
        prev.map((item) =>
          item.countdownSeconds > 0
            ? { ...item, countdownSeconds: item.countdownSeconds - 1 }
            : item
        )
      );
    }, 1000);
    return () => window.clearInterval(timer);
  }, [pathname]);

  const gameArenas: GameArena[] = useMemo(() => {
    if (!websiteCms?.supportedGames || websiteCms.supportedGames.length === 0) {
      return GAME_ARENAS;
    }
    return websiteCms.supportedGames
      .filter((g) => g.enabled)
      .map((g) => {
        const seed = GAME_ARENAS.find((s) => s.id === g.id);
        const liveCount = tournaments.filter(
          (t) => t.gameId === g.id && t.status !== 'completed'
        ).length;
        return {
          id: g.id,
          name: g.name,
          shortName: g.shortName,
          activeCount: liveCount,
          image: g.image || seed?.image || HERO_STAGE_IMAGE,
          rulebookSummary: g.rulebookSummary || seed?.rulebookSummary || '',
          defaultMode: g.defaultMode || seed?.defaultMode || 'SQUAD',
        };
      });
  }, [websiteCms, tournaments]);

  const faqItems = useMemo(
    () => (websiteCms?.faqs && websiteCms.faqs.length > 0 ? websiteCms.faqs : FAQ_ITEMS),
    [websiteCms]
  );

  const activeBannerAds = useMemo(
    () => (websiteCms?.ads || []).filter((a) => a.active),
    [websiteCms]
  );

  const featuredTournaments = useMemo(
    () => tournaments.filter((t) => t.featured),
    [tournaments]
  );

  const scheduleByStatus = useMemo(() => {
    const applyGameFilter = (list: (Tournament & { registrationClosed?: boolean })[]) =>
      selectedGameFilter === 'all'
        ? list
        : list.filter((t) => t.gameId === selectedGameFilter);

    return {
      live: applyGameFilter(tournaments.filter((t) => t.status === 'live')),
      upcoming: applyGameFilter(tournaments.filter((t) => t.status === 'upcoming')),
      completed: applyGameFilter(tournaments.filter((t) => t.status === 'completed')),
    };
  }, [tournaments, selectedGameFilter]);

  const activeScheduleList = scheduleByStatus[scheduleTab];

  const isJoined = (tournamentId: string) =>
    registeredMatches.some((m) => m.tournamentId === tournamentId);

  const handleTransactionRecorded = (tx: PaymentTransaction) => {
    setTransactions((prev) => [tx, ...prev.filter((item) => item.id !== tx.id)]);
  };

  const handleRegistrationComplete = (payload: {
    tournament: Tournament;
    squadName: string;
    captainIgn: string;
    uid: string;
    roomId: string;
    passcode: string;
    roomUnlocked?: boolean;
    roomLockReason?: string;
    transaction: PaymentTransaction;
  }) => {
    const {
      tournament,
      squadName,
      captainIgn,
      uid,
      roomId,
      passcode,
      roomUnlocked = false,
      roomLockReason,
      transaction,
    } = payload;

    const nextProfile: PlayerProfile = {
      ign: captainIgn,
      squadName,
      uid,
      region: profile?.region || 'South Asia (IST)',
      googleUid: googleUser?.uid || profile?.googleUid,
      email: googleUser?.email || profile?.email,
      photoUrl: googleUser?.photoUrl || profile?.photoUrl,
      deviceId: deviceId || profile?.deviceId,
      emailVerified: Boolean(googleUser || profile?.emailVerified),
    };
    setProfile(nextProfile);
    try {
      localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(nextProfile));
    } catch {
      // ignore storage errors
    }

    const newMatch: RegisteredMatch = {
      tournamentId: tournament.id,
      title: tournament.title,
      gameLabel: tournament.gameLabel,
      scheduleLabel: tournament.scheduleLabel,
      squadName,
      captainIgn,
      roomId: roomUnlocked ? roomId : '',
      passcode: roomUnlocked ? passcode : '',
      roomUnlocked,
      roomLockReason,
      checkedIn: true,
      joinedAt: 'Just now',
    };

    const updatedMatches = [
      newMatch,
      ...registeredMatches.filter((m) => m.tournamentId !== tournament.id),
    ];
    setRegisteredMatches(updatedMatches);
    try {
      localStorage.setItem(STORAGE_MATCHES_KEY, JSON.stringify(updatedMatches));
    } catch {
      // ignore storage errors
    }

    handleTransactionRecorded(transaction);

    if (heroMajor && tournament.id === heroMajor.id) {
      setHeroMajor((prev) =>
        prev
          ? {
              ...prev,
              registeredSlots: Math.min(prev.maxSlots, prev.registeredSlots + 1),
            }
          : null
      );
    } else {
      setTournaments((prev) =>
        prev.map((item) =>
          item.id === tournament.id
            ? {
                ...item,
                registeredSlots: Math.min(item.maxSlots, item.registeredSlots + 1),
              }
            : item
        )
      );
    }

    void fetchPublicSiteState();
    void fetchMyMatches({
      uid,
      squad: squadName,
      googleUid: googleUser?.uid,
      devId: deviceId,
    });
    showToast(`Slot confirmed for ${squadName} (${transaction.referenceId})`);
  };

  const handleRetryPending = async (txId: string) => {
    const res = await fetch('/api/payments/retry-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ txId }),
    });
    const data = await res.json();
    if (!res.ok || !data.transaction) {
      showToast(data.error || 'Unable to verify payment status.');
      return;
    }

    const updatedTx = data.transaction as PaymentTransaction;
    handleTransactionRecorded(updatedTx);

    if (data.registrationConfirmed) {
      const targetTournament =
        [...(heroMajor ? [heroMajor] : []), ...tournaments].find(
          (t) => t.id === updatedTx.tournamentId
        ) || null;
      if (targetTournament && !isJoined(targetTournament.id)) {
        const unlocked = Boolean(data.roomUnlocked);
        const newMatch: RegisteredMatch = {
          tournamentId: targetTournament.id,
          title: targetTournament.title,
          gameLabel: targetTournament.gameLabel,
          scheduleLabel: targetTournament.scheduleLabel,
          squadName: updatedTx.squadName,
          captainIgn: updatedTx.captainIgn,
          roomId: unlocked ? data.roomId || '' : '',
          passcode: unlocked ? data.passcode || '' : '',
          roomUnlocked: unlocked,
          roomLockReason: data.roomLockReason,
          checkedIn: true,
          joinedAt: 'Just now',
        };
        const nextMatches = [newMatch, ...registeredMatches];
        setRegisteredMatches(nextMatches);
        try {
          localStorage.setItem(STORAGE_MATCHES_KEY, JSON.stringify(nextMatches));
        } catch {
          // ignore
        }
      }
      void fetchPublicSiteState();
      void fetchMyMatches({
        uid: updatedTx.playerUid,
        squad: updatedTx.squadName,
        googleUid: googleUser?.uid,
        devId: deviceId,
      });
      showToast(`Payment verified (${updatedTx.referenceId}). Match slot locked.`);
    }
  };

  const handleRequestRefund = async (txId: string, reason: string) => {
    const res = await fetch('/api/payments/refund-request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        txId,
        reason,
        playerUid: profile?.uid,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.transaction) {
      throw new Error(data.error || 'Refund request could not be submitted.');
    }
    handleTransactionRecorded(data.transaction as PaymentTransaction);
    if (googleUser && deviceId) {
      void fetchPlayerWallet(googleUser.uid, deviceId);
    }
    showToast('Refund request submitted for organizer review.');
  };

  const handleOpenWalletTopUp = () => {
    if (!googleUser) {
      setAuthError('');
      setAuthMode('login');
      return;
    }
    document.getElementById('wallet')?.scrollIntoView({ behavior: 'smooth' });
    showToast('Sandbox Mode active — use Manual Payment Demo in Wallet for test credits.');
  };

  const handleRetryPendingWalletTopup = async (entryId: string) => {
    if (!googleUser || !deviceId) return;
    try {
      const res = await fetch('/api/wallet/retry-topup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid: googleUser.uid,
          deviceId,
          entryId,
        }),
      });
      const data = await res.json();
      if (res.ok && data.wallet) {
        setWallet(data.wallet);
        if (Array.isArray(data.ledger)) setWalletLedger(data.ledger);
        if (data.entry) {
          showToast(`Deposit verified: ${formatInr(data.entry.amountInr)} credited to Wallet.`);
        }
      } else {
        showToast(data.error || 'Unable to verify wallet deposit status.');
      }
    } catch {
      showToast('Network error verifying wallet deposit.');
    }
  };

  const handleSubmitSandboxDeposit = async (input: {
    amount: number;
    reference: string;
    screenshotUrl: string;
    screenshotLabel: string;
    note?: string;
  }): Promise<{ ok: boolean; error?: string }> => {
    if (!googleUser || !deviceId) {
      return { ok: false, error: 'Sign in with Google first to submit a test deposit.' };
    }
    try {
      const res = await fetch('/api/sandbox/deposit-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid: googleUser.uid,
          deviceId,
          ...input,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        request?: SandboxTransactionRequest;
        wallet?: SandboxWalletAccount;
        requests?: SandboxTransactionRequest[];
        notification?: PlayerTransactionNotification;
        notifications?: PlayerTransactionNotification[];
      };
      if (!res.ok) {
        return { ok: false, error: data.error || 'Unable to submit simulated deposit request.' };
      }
      if (data.wallet) setSandboxWallet(data.wallet);
      if (Array.isArray(data.requests)) setSandboxRequests(data.requests);
      if (Array.isArray(data.notifications)) setSandboxNotifications(data.notifications);
      if (data.request) {
        void submitSandboxRequestToFirestore(data.request).catch(() => undefined);
      }
      if (data.notification?.message) showToast(data.notification.message);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error submitting simulated deposit request.' };
    }
  };

  const handleSubmitSandboxWithdrawal = async (input: {
    amount: number;
    note?: string;
  }): Promise<{ ok: boolean; error?: string }> => {
    if (!googleUser || !deviceId) {
      return { ok: false, error: 'Sign in with Google first to submit a test withdrawal.' };
    }
    try {
      const res = await fetch('/api/sandbox/withdrawal-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid: googleUser.uid,
          deviceId,
          ...input,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        request?: SandboxTransactionRequest;
        wallet?: SandboxWalletAccount;
        requests?: SandboxTransactionRequest[];
        notification?: PlayerTransactionNotification;
        notifications?: PlayerTransactionNotification[];
      };
      if (!res.ok) {
        return { ok: false, error: data.error || 'Unable to submit simulated withdrawal request.' };
      }
      if (data.wallet) setSandboxWallet(data.wallet);
      if (Array.isArray(data.requests)) setSandboxRequests(data.requests);
      if (Array.isArray(data.notifications)) setSandboxNotifications(data.notifications);
      if (data.request) {
        void submitSandboxRequestToFirestore(data.request).catch(() => undefined);
      }
      if (data.notification?.message) showToast(data.notification.message);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error submitting simulated withdrawal request.' };
    }
  };

  const handleCancelSandboxRequest = async (
    requestId: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!googleUser || !deviceId) {
      return { ok: false, error: 'Google sign-in is required.' };
    }
    try {
      const res = await fetch(`/api/sandbox/requests/${encodeURIComponent(requestId)}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: googleUser.uid, deviceId }),
      });
      const data = (await res.json()) as {
        error?: string;
        wallet?: SandboxWalletAccount;
        requests?: SandboxTransactionRequest[];
        notification?: PlayerTransactionNotification;
        notifications?: PlayerTransactionNotification[];
      };
      if (!res.ok) {
        const errMsg = data.error || 'Unable to cancel sandbox request.';
        showToast(errMsg);
        return { ok: false, error: errMsg };
      }
      if (data.wallet) setSandboxWallet(data.wallet);
      if (Array.isArray(data.requests)) setSandboxRequests(data.requests);
      if (Array.isArray(data.notifications)) setSandboxNotifications(data.notifications);
      void cancelSandboxRequestInFirestore(requestId).catch(() => undefined);
      if (data.notification?.message) showToast(data.notification.message);
      return { ok: true };
    } catch {
      showToast('Network error cancelling sandbox request.');
      return { ok: false, error: 'Network error cancelling sandbox request.' };
    }
  };

  const handleMarkSandboxNotificationsRead = async () => {
    if (!googleUser || !deviceId) return;
    try {
      const res = await fetch('/api/sandbox/notifications/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: googleUser.uid, deviceId }),
      });
      if (res.ok) {
        const data = (await res.json()) as { notifications?: PlayerTransactionNotification[] };
        if (Array.isArray(data.notifications)) setSandboxNotifications(data.notifications);
      }
    } catch {
      // ignore
    }
  };

  const handleLeaveMatch = (tournamentId: string) => {
    const updatedMatches = registeredMatches.filter((m) => m.tournamentId !== tournamentId);
    setRegisteredMatches(updatedMatches);
    try {
      localStorage.setItem(STORAGE_MATCHES_KEY, JSON.stringify(updatedMatches));
    } catch {
      // ignore storage errors
    }

    if (heroMajor && tournamentId === heroMajor.id) {
      setHeroMajor((prev) =>
        prev
          ? {
              ...prev,
              registeredSlots: Math.max(0, prev.registeredSlots - 1),
            }
          : null
      );
    } else {
      setTournaments((prev) =>
        prev.map((item) =>
          item.id === tournamentId
            ? { ...item, registeredSlots: Math.max(0, item.registeredSlots - 1) }
            : item
        )
      );
    }
    showToast('Squad slot released.');
  };

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setAuthError('');
    try {
      const activeDevId = deviceId || (await getOrCreatePersistentDeviceId());
      if (!deviceId) setDeviceId(activeDevId);
      const { user } = await signInWithGoogleFirebase();
      const verified = await verifyGoogleAccountWithDevice(user, activeDevId);
      if (verified) {
        showToast(`Google verified: ${user.email || 'Account locked to device'}`);
      }
    } catch (err) {
      const classified = classifyGoogleAuthError(err, window.location.hostname);
      setAuthError(classified.message);
    } finally {
      setSigningIn(false);
    }
  };

  const handleGoogleRedirectSignIn = async () => {
    setSigningIn(true);
    setAuthError('');
    try {
      const activeDevId = deviceId || (await getOrCreatePersistentDeviceId());
      if (!deviceId) setDeviceId(activeDevId);
      await signInWithGoogleRedirectFirebase();
    } catch (err) {
      const classified = classifyGoogleAuthError(err, window.location.hostname);
      setAuthError(classified.message);
      setSigningIn(false);
    }
  };

  const handleSaveProfile = async (nextProfile: PlayerProfile): Promise<boolean> => {
    if (!googleUser) {
      setAuthError('Sign in with Google first to bind your Free Fire MAX squad profile.');
      return false;
    }
    const activeDevId = deviceId || (await getOrCreatePersistentDeviceId());
    try {
      if (auth.currentUser?.uid !== googleUser.uid) throw new Error('Please sign in again.');
      const res = await fetch('/api/auth/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await auth.currentUser.getIdToken()}` },
        body: JSON.stringify({
          googleUid: googleUser.uid,
          email: googleUser.email,
          deviceId: activeDevId,
          ign: nextProfile.ign,
          squadName: nextProfile.squadName,
          uid: nextProfile.uid,
          region: nextProfile.region,
          tacticalRole: nextProfile.tacticalRole,
          bio: nextProfile.bio,
        }),
      });
      const data = (await res.json()) as { error?: string; profile?: PlayerProfile; firestoreSynced?: boolean };
      if (!res.ok) {
        setAuthError(data.error || 'Unable to save verified player profile.');
        return false;
      }

      const savedProfile: PlayerProfile = data.profile || {
        ...nextProfile,
        googleUid: googleUser.uid,
        email: googleUser.email,
        deviceId: activeDevId,
        emailVerified: true,
        badge: profileBadgeInfo.badge,
        badgeVerified: profileBadgeInfo.badgeVerified,
        badgeGrantedBy: profileBadgeInfo.badgeGrantedBy || undefined,
      };
      setProfile(savedProfile);
      if (savedProfile.badge !== undefined) {
        setProfileBadgeInfo({
          badge: savedProfile.badge ?? null,
          badgeVerified: Boolean(savedProfile.badgeVerified),
          badgeGrantedBy: savedProfile.badgeGrantedBy ?? null,
        });
      }
      try {
        localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(savedProfile));
      } catch {
        // ignore storage errors
      }
      if (!data.firestoreSynced) await syncPlayerProfileToFirestore(
        {
          uid: googleUser.uid,
          email: googleUser.email,
        } as Parameters<typeof syncPlayerProfileToFirestore>[0],
        activeDevId,
        savedProfile
      );
      setAuthError('');
      setAuthMode(null);
      void fetchPublicSiteState();
      showToast(`Verified Free Fire MAX squad saved: ${savedProfile.ign} (${savedProfile.squadName})`);
      return true;
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to save player profile.');
      return false;
    }
  };

  const handleSignOut = () => {
    void signOutFirebase().catch(() => undefined);
    setGoogleUser(null);
    setProfile(null);
    setProfileBadgeInfo({ badge: null, badgeVerified: false, badgeGrantedBy: null });
    setWallet(null);
    setWalletLedger([]);
    setSandboxWallet(null);
    setSandboxRequests([]);
    setSandboxNotifications([]);
    setWalletTopUpOpen(false);
    setAuthError('');
    try {
      localStorage.removeItem(STORAGE_PROFILE_KEY);
    } catch {
      // ignore storage errors
    }
    if (deviceId) {
      void refreshDeviceStatus(deviceId);
    }
    setAuthMode(null);
    showToast('Signed out. This device remains locked to your verified Google account.');
  };

  const handleSelectGameArena = (gameId: GameId) => {
    setSelectedGameFilter(gameId);
    const matchingLive = tournaments.filter((t) => t.gameId === gameId && t.status === 'live');
    const matchingUpcoming = tournaments.filter(
      (t) => t.gameId === gameId && t.status === 'upcoming'
    );
    if (matchingLive.length > 0) {
      setScheduleTab('live');
    } else if (matchingUpcoming.length > 0) {
      setScheduleTab('upcoming');
    } else {
      setScheduleTab('completed');
    }
    document.getElementById('tournaments')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleMobileNav = (tab: MobileNavTab) => {
    setMobileNavTab(tab);
    if (tab === 'home') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (tab === 'events') {
      document.getElementById('tournaments')?.scrollIntoView({ behavior: 'smooth' });
    } else if (tab === 'ranks') {
      document.getElementById('leaderboard')?.scrollIntoView({ behavior: 'smooth' });
    } else if (tab === 'matches') {
      document.getElementById('my-matches')?.scrollIntoView({ behavior: 'smooth' });
    } else if (tab === 'profile') {
      document.getElementById('profile')?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  // Route /admin and /admin/* to the protected Admin Console
  if (pathname.startsWith('/admin')) {
    return (
      <AdminConsole
        pathname={pathname}
        session={adminSession}
        onSessionChange={setAdminSession}
        onNavigate={navigate}
        onPublicDataChanged={fetchPublicSiteState}
      />
    );
  }

  const selectedArenaInfo = gameArenas.find((g) => g.id === selectedGameFilter);
  const heroBanner = websiteCms?.heroBannerUrl || HERO_STAGE_IMAGE;
  const heroBadge = websiteCms?.heroBadge || 'SEASON 04 · FREE FIRE MAX';
  const heroHeadline = websiteCms?.heroHeadline || 'Compete for Booyah Glory in Free Fire MAX';
  const heroSubcopy =
    websiteCms?.heroSubcopy ||
    'Daily verified Free Fire MAX Full Map and Clash Squad tournaments. Google single-device verified accounts, instant custom room codes, free-entry brackets, and anti-cheat marshals.';

  return (
    <div className="min-h-screen flex flex-col bg-background text-on-background">
      <Navbar
        profile={profile}
        profileBadge={profileBadgeInfo.badge}
        googleEmail={googleUser?.email || null}
        demoBalanceCredits={googleUser ? sandboxWallet?.demoBalance ?? 0 : null}
        notifications={[
          ...sandboxNotifications.slice(0, 4).map((n) => ({
            id: n.id,
            title: n.title,
            detail: n.message,
            timeAgo: n.status.toUpperCase(),
            unread: !n.read,
          })),
          ...notifications,
        ]}
        brandName={websiteCms?.brandName}
        onMarkAllRead={() => {
          setNotifications((prev) => prev.map((item) => ({ ...item, unread: false })));
          void handleMarkSandboxNotificationsRead();
        }}
        onOpenAuth={(mode) => {
          setAuthError('');
          setAuthMode(mode);
        }}
        onSignOut={handleSignOut}
        onNavigateAdmin={() => navigate('/admin')}
      />

      <main
        id="top"
        className="flex-1 flex flex-col pb-24 md:pb-section"
      >
        <LiveMatchTicker
          items={tickerItems}
          streamConnected={tickerStreamConnected}
          onSelectItem={(item) => {
            if (item.type === 'match_live') {
              setScheduleTab('live');
            } else if (item.type === 'winner_declared') {
              setScheduleTab('completed');
            }
            document
              .getElementById(item.targetSection)
              ?.scrollIntoView({ behavior: 'smooth' });
          }}
        />

        {siteError && (
          <div
            role="alert"
            className="max-w-[1280px] w-full mx-auto px-gutter-md md:px-gutter-lg pt-3"
          >
            <div className="px-4 py-2.5 rounded bg-surface-container border border-warning/60 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-body text-warning">{siteError}</span>
              <button
                type="button"
                onClick={() => void fetchPublicSiteState()}
                className="px-3 py-1 rounded bg-warning/15 border border-warning/50 text-warning font-label cursor-pointer"
              >
                Retry Sync
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-col gap-gutter-xl md:gap-section">
        {/* Cinematic Esports Hero Section */}
        <section className="relative overflow-hidden border-b-2 border-tertiary/50 bg-surface-container-lowest bg-funky-grid">
          <div className="max-w-[1280px] mx-auto px-gutter-md md:px-gutter-lg py-gutter-md md:py-gutter-xl lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
            {/* Desktop Hero Left Copy */}
            <div className="hidden lg:flex lg:col-span-6 flex-col gap-gutter-lg z-10">
              <div className="inline-flex items-center gap-gutter-md self-start">
                <span
                  role="status"
                  className="-rotate-2 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-volt text-on-volt border-2 border-on-volt shadow-[3px_3px_0_0] shadow-magenta"
                >
                  <Radio className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="font-label text-label-md">{heroBadge}</span>
                </span>
                <span className="rotate-1 inline-flex px-2.5 py-1 rounded bg-surface-container border border-tertiary font-mono text-mono-sm text-tertiary tabular-nums">
                  {tournaments.length + (heroMajor ? 1 : 0)} VERIFIED BRACKETS
                </span>
              </div>

              <h1 className="font-headline text-display-lg text-on-surface text-balance">
                {heroHeadline === 'Compete for Booyah Glory in Free Fire MAX' ? (
                  <>
                    Compete for{' '}
                    <span className="text-volt underline decoration-magenta decoration-4 underline-offset-4">
                      Booyah
                    </span>{' '}
                    Glory in Free Fire MAX
                  </>
                ) : (
                  heroHeadline
                )}
              </h1>

              <p className="font-body text-body-lg text-on-surface-variant max-w-prose text-pretty">
                {heroSubcopy}
              </p>

              <div className="flex flex-wrap items-center gap-gutter-md">
                <button
                  type="button"
                  onClick={() =>
                    document.getElementById('tournaments')?.scrollIntoView({ behavior: 'smooth' })
                  }
                  className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-3 rounded bg-primary-container text-on-primary-container border-2 border-volt shadow-[4px_4px_0_0] shadow-volt hover:-translate-x-0.5 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-volt transition-transform duration-150 whitespace-nowrap cursor-pointer"
                >
                  <Swords className="w-4 h-4 text-on-primary-container" aria-hidden="true" />
                  <span className="font-label text-label-lg">Browse Tournaments</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    document.getElementById('leaderboard')?.scrollIntoView({ behavior: 'smooth' })
                  }
                  className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-3 rounded bg-surface-container-high text-on-surface border-2 border-magenta shadow-[4px_4px_0_0] shadow-tertiary hover:-translate-x-0.5 hover:-translate-y-0.5 hover:text-volt focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tertiary transition-all duration-150 whitespace-nowrap cursor-pointer"
                >
                  <span className="font-label text-label-lg">View Leaderboard</span>
                </button>
              </div>
            </div>

            {/* Hero Stage Card (Desktop Right / Mobile Integrated Banner) */}
            <div className="lg:col-span-6 relative">
              <div className="relative rounded-lg overflow-hidden border-2 border-volt bg-surface-container shadow-[5px_5px_0_0] lg:shadow-[7px_7px_0_0] shadow-magenta">
                <ResilientImage
                  src={heroBanner}
                  alt="ArenaX futuristic esports tournament stage"
                  fallbackLabel="ArenaX Pro Invitational Stage"
                  loading="eager"
                  className="w-full h-44 sm:h-64 lg:h-[360px] object-cover"
                />

                {/* Mobile Hero Body */}
                <div className="lg:hidden p-gutter-md flex flex-col gap-gutter-sm bg-surface-container-low/95 border-t-2 border-volt/80">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span
                      role="status"
                      className="-rotate-1 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-volt text-on-volt border border-on-volt shadow-[2px_2px_0_0] shadow-magenta whitespace-nowrap shrink-0"
                    >
                      <Radio className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span className="font-label text-[11px] leading-none tracking-wide whitespace-nowrap">
                        {heroBadge}
                      </span>
                    </span>
                    <span className="font-mono text-mono-sm text-tertiary tabular-nums whitespace-nowrap shrink-0">
                      {heroMajor ? heroMajor.entryFee : '0 ACTIVE BRACKETS'}
                    </span>
                  </div>
                  <h1 className="font-headline text-display-lg-mobile text-on-surface text-balance">
                    {heroHeadline}
                  </h1>
                  <p className="font-body text-body-md text-on-surface-variant text-pretty">
                    Verified Free Fire MAX tournaments with Google single-device lock, instant custom room codes, and Sandbox Mode wallet credits.
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        document.getElementById('tournaments')?.scrollIntoView({ behavior: 'smooth' })
                      }
                      className="flex-1 inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-3 rounded bg-primary-container text-on-primary-container border-2 border-volt shadow-[3px_3px_0_0] shadow-volt cursor-pointer"
                    >
                      <Swords className="w-4 h-4 text-on-primary-container" aria-hidden="true" />
                      <span className="font-label text-label-lg">Browse Tournaments</span>
                    </button>
                    {heroMajor ? (
                      <button
                        type="button"
                        disabled={Boolean(heroMajor.registrationClosed)}
                        onClick={() => setJoinTarget(heroMajor)}
                        className="inline-flex items-center justify-center px-gutter-md py-3 rounded bg-magenta text-on-magenta border-2 border-on-magenta shadow-[3px_3px_0_0] shadow-tertiary cursor-pointer disabled:opacity-50"
                      >
                        <span className="font-label text-label-lg">
                          {isJoined(heroMajor.id)
                            ? 'Major Joined'
                            : heroMajor.registrationClosed
                            ? 'Slots Full'
                            : `Join · ${heroMajor.entryFee}`}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => navigate('/admin')}
                        className="inline-flex items-center justify-center px-gutter-md py-3 rounded bg-surface-container-high text-on-surface border-2 border-tertiary shadow-[3px_3px_0_0] shadow-tertiary cursor-pointer"
                      >
                        <span className="font-label text-label-lg">Admin Portal</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Desktop Hero Overlay Strip */}
                {heroMajor ? (
                  <div className="hidden lg:flex absolute inset-x-0 bottom-0 px-gutter-md py-gutter-md bg-surface-container-lowest/92 backdrop-blur-md border-t-2 border-volt/80 items-center justify-between gap-3">
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <span className="font-label text-[11px] tracking-wider text-magenta truncate">
                        {heroMajor.gameLabel} · {heroMajor.entryFee}
                      </span>
                      <p className="font-headline text-title-md text-on-surface leading-snug truncate">
                        {heroMajor.title}
                      </p>
                    </div>
                    <div className="flex items-center gap-gutter-md shrink-0">
                      <div className="flex flex-col items-end">
                        <span className="font-label text-label-md text-outline">STARTS IN</span>
                        <span className="font-mono text-mono-md text-volt tabular-nums">
                          {formatHMS(heroMajor.countdownSeconds, true)}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={Boolean(heroMajor.registrationClosed)}
                        onClick={() => setJoinTarget(heroMajor)}
                        className="inline-flex items-center justify-center px-gutter-md py-2.5 rounded bg-secondary-container text-on-secondary-container border-2 border-warning shadow-[3px_3px_0_0] shadow-volt hover:-translate-x-0.5 hover:-translate-y-0.5 transition-transform duration-150 whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        <span className="font-label text-label-lg">
                          {isJoined(heroMajor.id)
                            ? 'Registered'
                            : heroMajor.registrationClosed
                            ? 'Slots Full'
                            : 'Join Now'}
                        </span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="hidden lg:flex absolute inset-x-0 bottom-0 px-gutter-md py-gutter-md bg-surface-container-lowest/92 backdrop-blur-md border-t-2 border-volt/80 items-center justify-between gap-3">
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <span className="font-label text-[11px] tracking-wider text-tertiary truncate">
                        FREE FIRE MAX · SEASON 04 STAGE
                      </span>
                      <p className="font-headline text-title-md text-on-surface leading-snug truncate">
                        No Active Major Bracket Right Now
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        document.getElementById('tournaments')?.scrollIntoView({ behavior: 'smooth' })
                      }
                      className="inline-flex items-center justify-center px-gutter-md py-2.5 rounded bg-secondary-container text-on-secondary-container border-2 border-warning shadow-[3px_3px_0_0] shadow-volt hover:-translate-x-0.5 hover:-translate-y-0.5 transition-transform duration-150 whitespace-nowrap cursor-pointer shrink-0"
                    >
                      <span className="font-label text-label-lg">View Schedule</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Active Sponsor Banner Strip (CMS Controlled) */}
        {activeBannerAds.length > 0 && (
          <section className="max-w-[1280px] w-full mx-auto px-gutter-md md:px-gutter-lg -mt-4">
            <div className="p-3 sm:px-5 rounded-md bg-surface-container border border-tertiary/50 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="px-2 py-0.5 rounded bg-tertiary text-on-tertiary font-mono text-[10px] font-bold uppercase shrink-0">
                  SPONSORED
                </span>
                <p className="font-body text-body-md text-on-surface truncate">
                  <strong className="text-volt">{activeBannerAds[0].sponsorName}:</strong>{' '}
                  {activeBannerAds[0].title}
                </p>
              </div>
              <a
                href="#tournaments"
                className="font-label text-label-md text-tertiary hover:text-volt whitespace-nowrap"
              >
                {activeBannerAds[0].ctaLabel} →
              </a>
            </div>
          </section>
        )}

        {/* Featured Tournaments with Countdown Timers */}
        <section className="max-w-[1280px] w-full mx-auto px-gutter-md md:px-gutter-lg flex flex-col gap-gutter-lg">
          <div className="flex flex-wrap items-end justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <div className="flex items-center gap-2">
                <span className="-rotate-2 inline-flex px-2.5 py-0.5 rounded bg-volt text-on-volt font-label text-label-md border border-on-volt shadow-[2px_2px_0_0] shadow-primary-container">
                  HOT DROPS
                </span>
              </div>
              <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
                Featured Tournaments
              </h2>
              <p className="font-body text-body-md text-on-surface-variant">
                Verified sponsor-funded Free Fire MAX brackets with free entry (₹0) and live lobby updates.
              </p>
            </div>
            <a
              href="#tournaments"
              className="inline-flex items-center gap-1.5 font-label text-label-lg text-volt hover:underline whitespace-nowrap"
            >
              <span>All Tournaments</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </a>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-lg items-stretch">
            {siteLoading ? (
              Array.from({ length: 3 }).map((_, idx) => (
                <div
                  key={`feat-skeleton-${idx}`}
                  aria-hidden="true"
                  className="h-96 rounded-md bg-surface-container border-2 border-outline-variant/40 overflow-hidden animate-pulse flex flex-col justify-between"
                >
                  <div className="h-44 bg-surface-container-high" />
                  <div className="p-gutter-lg flex flex-col gap-3">
                    <div className="h-3 w-28 rounded bg-surface-container-high" />
                    <div className="h-6 w-3/4 rounded bg-surface-container-high" />
                    <div className="h-4 w-full rounded bg-surface-container-high" />
                    <div className="h-2 w-full rounded bg-surface-container-high" />
                  </div>
                  <div className="px-gutter-lg pb-gutter-lg flex justify-between">
                    <div className="h-4 w-24 rounded bg-surface-container-high" />
                    <div className="h-9 w-28 rounded bg-surface-container-high" />
                  </div>
                </div>
              ))
            ) : featuredTournaments.length === 0 ? (
              <div className="col-span-full p-gutter-xl rounded-md bg-surface-container border-2 border-outline-variant/60 shadow-[4px_4px_0_0] shadow-primary-container flex flex-col items-center text-center gap-3">
                <Trophy className="w-8 h-8 text-volt" aria-hidden="true" />
                <h3 className="font-headline text-title-lg text-on-surface">
                  No Featured Tournaments Right Now
                </h3>
                <p className="font-body text-body-md text-on-surface-variant max-w-md">
                  All tournament brackets have been cleared. New Free Fire MAX matches will appear here as soon as an organizer publishes them.
                </p>
                <a
                  href="#tournaments"
                  className="px-4 py-2 rounded bg-volt text-on-volt font-label text-label-md border border-on-volt shadow-[2px_2px_0_0] shadow-magenta"
                >
                  Check Live Schedule
                </a>
              </div>
            ) : (
              featuredTournaments.map((t, index) => {
                const fillPercent = Math.min(
                  100,
                  Math.round((t.registeredSlots / Math.max(1, t.maxSlots)) * 100)
                );
                const remainingSlots = Math.max(0, t.maxSlots - t.registeredSlots);
                const joined = isJoined(t.id);
                const closed = Boolean(t.registrationClosed);
                const cardBorderShadow =
                  index % 3 === 0
                    ? 'border-2 border-volt shadow-[5px_5px_0_0] shadow-primary-container hover:shadow-[7px_7px_0_0]'
                    : index % 3 === 1
                    ? 'border-2 border-magenta shadow-[5px_5px_0_0] shadow-tertiary hover:shadow-[7px_7px_0_0]'
                    : 'border-2 border-tertiary shadow-[5px_5px_0_0] shadow-secondary-container hover:shadow-[7px_7px_0_0]';

                return (
                  <article
                    key={t.id}
                    className={`h-full bg-surface-container/95 backdrop-blur-md rounded-md overflow-hidden flex flex-col justify-between transition-all duration-200 hover:-translate-y-0.5 ${cardBorderShadow}`}
                  >
                    <div>
                      <div className="relative">
                        <ResilientImage
                          src={t.image}
                          alt={t.title}
                          fallbackLabel={t.title}
                          className="w-full h-44 object-cover"
                        />
                        <div className="absolute top-3 left-3 flex items-center gap-2">
                          {t.badgeType === 'free' && (
                            <span
                              role="status"
                              className="-rotate-2 inline-flex items-center px-3 py-1 rounded-full bg-volt text-on-volt border-2 border-on-volt shadow-[2px_2px_0_0] shadow-primary-container"
                            >
                              <span className="font-label text-label-md">{t.badgeLabel}</span>
                            </span>
                          )}
                          {t.badgeType === 'live' && (
                            <span
                              role="status"
                              className="-rotate-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-magenta text-on-magenta border-2 border-on-magenta shadow-[2px_2px_0_0] shadow-volt"
                            >
                              <Radio className="w-3.5 h-3.5" aria-hidden="true" />
                              <span className="font-label text-label-md">{t.badgeLabel}</span>
                            </span>
                          )}
                          {t.badgeType === 'upcoming' && (
                            <span
                              role="status"
                              className="rotate-1 inline-flex items-center px-3 py-1 rounded-full bg-tertiary text-on-tertiary border-2 border-on-tertiary shadow-[2px_2px_0_0] shadow-secondary-container"
                            >
                              <span className="font-label text-label-md">{t.badgeLabel}</span>
                            </span>
                          )}
                        </div>
                        <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-surface-container-lowest/95 border border-volt/60">
                          <span
                            className={`font-mono text-mono-sm tabular-nums ${
                              t.badgeType === 'live' ? 'text-magenta' : 'text-volt'
                            }`}
                          >
                            {formatHMS(t.countdownSeconds)}
                          </span>
                        </div>
                      </div>

                      <div className="p-gutter-lg flex flex-col gap-gutter-md">
                        <header className="flex flex-col gap-gutter-xs">
                          <span className="font-label text-label-md text-tertiary">{t.gameLabel}</span>
                          <h3 className="font-headline text-title-lg text-on-surface">{t.title}</h3>
                        </header>
                        <div className="flex items-center justify-between text-body-md text-on-surface-variant gap-2">
                          <span>{t.scheduleLabel}</span>
                          <span
                            className={`font-mono text-mono-sm font-semibold tabular-nums ${
                              t.entryFeeInr === 0 ? 'text-success' : 'text-volt'
                            }`}
                          >
                            {t.entryFee}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-xs text-outline">
                          <span>Reward</span>
                          <span className="font-mono text-secondary">{t.prizePool}</span>
                        </div>
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center justify-between">
                            <span className="font-label text-label-md text-on-surface-variant">
                              {remainingSlots} {t.slotUnit} Left
                            </span>
                            <span className="font-mono text-mono-sm text-on-surface tabular-nums">
                              {t.registeredSlots} / {t.maxSlots} {t.slotUnit}
                            </span>
                          </div>
                          <div className="w-full h-2 rounded-full bg-surface-container-high overflow-hidden border border-outline-variant/40">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                t.badgeType === 'live'
                                  ? 'bg-magenta'
                                  : t.badgeType === 'upcoming'
                                  ? 'bg-tertiary'
                                  : 'bg-volt'
                              }`}
                              style={{ width: `${fillPercent}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    <footer className="px-gutter-lg pb-gutter-lg pt-gutter-sm border-t border-outline-variant/30 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-label text-label-md text-outline truncate">
                        {t.mapOrFormat}
                      </span>
                      <div className="flex items-center gap-2 ml-auto">
                        <button
                          type="button"
                          onClick={() => setDetailsTarget(t)}
                          className="px-3 py-2 rounded bg-surface-container-high border border-outline-variant hover:border-tertiary text-on-surface-variant hover:text-tertiary font-label text-label-md cursor-pointer"
                        >
                          Details
                        </button>
                        <button
                          type="button"
                          disabled={closed && !joined}
                          onClick={() => setJoinTarget(t)}
                          className={`inline-flex items-center justify-center px-gutter-md py-2 rounded transition-transform duration-150 whitespace-nowrap cursor-pointer border-2 disabled:opacity-50 disabled:cursor-not-allowed ${
                            joined
                              ? 'bg-surface-container-high text-success border-success'
                              : 'bg-primary-container text-on-primary-container border-volt shadow-[2px_2px_0_0] shadow-volt hover:-translate-x-0.5 hover:-translate-y-0.5'
                          }`}
                        >
                          <span className="font-label text-label-lg">
                            {joined
                              ? 'Slot Confirmed'
                              : closed
                              ? 'Reg Closed'
                              : 'Join Tournament'}
                          </span>
                        </button>
                      </div>
                    </footer>
                  </article>
                );
              })
            )}
          </div>
        </section>

        {/* Tournament Schedule (Live / Upcoming / Completed) */}
        <section
          id="tournaments"
          className="max-w-[1280px] w-full mx-auto px-gutter-md md:px-gutter-lg flex flex-col gap-gutter-lg scroll-mt-20"
        >
          <div className="flex flex-wrap items-end justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <div className="flex items-center gap-2">
                <span className="rotate-1 inline-flex px-2.5 py-0.5 rounded bg-secondary-container text-on-secondary-container font-label text-label-md border border-warning shadow-[2px_2px_0_0] shadow-warning">
                  LIVE FEED
                </span>
              </div>
              <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
                Tournament Schedule
              </h2>
              <p className="font-body text-body-md text-on-surface-variant">
                Switch between live lobbies, upcoming brackets, and verified match results.
              </p>
            </div>

            {selectedArenaInfo && (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded bg-surface-container border-2 border-volt shadow-[3px_3px_0_0] shadow-magenta">
                <span className="font-label text-label-md text-volt">
                  Filtered: {selectedArenaInfo.name}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedGameFilter('all')}
                  aria-label="Clear game filter"
                  className="text-on-surface-variant hover:text-on-surface cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-gutter-lg">
            <div
              role="tablist"
              aria-label="Tournament status"
              className="inline-flex max-w-full overflow-x-auto self-start items-center gap-1 sm:gap-gutter-xs p-1.5 rounded bg-surface-container-low border-2 border-primary-container/60 shadow-[3px_3px_0_0] shadow-tertiary"
            >
              {(
                [
                  { id: 'live', label: `Live (${scheduleByStatus.live.length})` },
                  { id: 'upcoming', label: `Upcoming (${scheduleByStatus.upcoming.length})` },
                  { id: 'completed', label: `Completed (${scheduleByStatus.completed.length})` },
                ] as const
              ).map((tab) => {
                const selected = scheduleTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    role="tab"
                    type="button"
                    aria-selected={selected}
                    onClick={() => setScheduleTab(tab.id)}
                    className={`px-2.5 sm:px-gutter-md py-2 rounded transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                      selected
                        ? 'bg-volt text-on-volt'
                        : 'text-on-surface-variant hover:text-tertiary'
                    }`}
                  >
                    <span className="font-label text-label-md sm:text-label-lg">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {siteLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md" aria-hidden="true">
                {Array.from({ length: 2 }).map((_, idx) => (
                  <div
                    key={`sched-skeleton-${idx}`}
                    className="h-28 rounded-md bg-surface-container border-2 border-outline-variant/40 animate-pulse p-gutter-lg flex items-center justify-between"
                  >
                    <div className="space-y-2 w-2/3">
                      <div className="h-3 w-32 rounded bg-surface-container-high" />
                      <div className="h-5 w-48 rounded bg-surface-container-high" />
                      <div className="h-3 w-40 rounded bg-surface-container-high" />
                    </div>
                    <div className="h-9 w-28 rounded bg-surface-container-high" />
                  </div>
                ))}
              </div>
            ) : activeScheduleList.length === 0 ? (
              <div className="p-gutter-xl rounded-md bg-surface-container border-2 border-outline-variant/60 flex flex-col items-center gap-3 text-center">
                <p className="font-title text-title-md text-on-surface">
                  {tournaments.length === 0
                    ? `No ${scheduleTab} tournaments published right now.`
                    : `No ${scheduleTab} tournaments for ${selectedArenaInfo?.name || 'this filter'}.`}
                </p>
                {selectedGameFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setSelectedGameFilter('all')}
                    className="px-4 py-2 rounded bg-volt text-on-volt font-label text-label-md cursor-pointer"
                  >
                    Show All Titles
                  </button>
                )}
              </div>
            ) : (
              <div role="tabpanel" className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                {activeScheduleList.map((item) => {
                  const joined = isJoined(item.id);
                  const closed = Boolean(item.registrationClosed);
                  const remainingSlots = Math.max(0, item.maxSlots - item.registeredSlots);
                  return (
                    <div
                      key={item.id}
                      className="p-gutter-lg rounded-md bg-surface-container border-2 border-outline-variant/60 hover:border-tertiary shadow-[4px_4px_0_0] shadow-surface-container-highest hover:shadow-primary-container transition-all duration-150 flex flex-wrap sm:flex-nowrap items-center justify-between gap-gutter-md"
                    >
                      <div className="flex flex-col gap-gutter-xs min-w-0">
                        <div className="flex flex-wrap items-center gap-gutter-sm">
                          {item.status === 'live' && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-magenta text-on-magenta font-label text-label-md">
                              LIVE
                            </span>
                          )}
                          {item.status === 'completed' && (
                            <span className="font-label text-label-md text-success">
                              COMPLETED · VERIFIED
                            </span>
                          )}
                          <span className="font-label text-label-md text-tertiary">
                            {item.gameLabel}
                          </span>
                          <span
                            className={`font-mono text-mono-sm ${
                              item.entryFeeInr === 0 ? 'text-success' : 'text-volt'
                            }`}
                          >
                            {item.entryFee}
                          </span>
                        </div>
                        <h3 className="font-headline text-title-lg text-on-surface">
                          {item.title}
                        </h3>
                        <p className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                          {item.status === 'live' &&
                            (item.liveMeta || `${item.scheduleLabel} · ${item.prizePool}`)}
                          {item.status === 'upcoming' &&
                            `${item.scheduleLabel} · ${remainingSlots} ${item.slotUnit} left (${item.registeredSlots}/${item.maxSlots})`}
                          {item.status === 'completed' && (item.winnerText || item.prizePool)}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setDetailsTarget(item)}
                          className="px-3 py-2 rounded bg-surface-container-low border border-outline-variant hover:border-tertiary text-on-surface-variant hover:text-tertiary font-label text-label-md cursor-pointer"
                        >
                          Details
                        </button>

                        {item.status === 'live' && (
                          <button
                            type="button"
                            onClick={() => setStandingsTarget(item)}
                            className="px-gutter-md py-2 rounded bg-surface-container-high border-2 border-tertiary text-tertiary hover:bg-tertiary hover:text-on-tertiary font-label text-label-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Watch Standings
                          </button>
                        )}

                        {item.status === 'upcoming' && (
                          <button
                            type="button"
                            disabled={closed && !joined}
                            onClick={() => setJoinTarget(item)}
                            className={`px-gutter-md py-2 rounded font-label text-label-lg transition-transform duration-150 whitespace-nowrap shrink-0 cursor-pointer border-2 disabled:opacity-50 disabled:cursor-not-allowed ${
                              joined
                                ? 'bg-surface-container-high text-success border-success'
                                : 'bg-primary-container text-on-primary-container border-volt shadow-[2px_2px_0_0] shadow-volt hover:-translate-x-0.5 hover:-translate-y-0.5'
                            }`}
                          >
                            {joined ? 'Slot Confirmed' : closed ? 'Slots Full' : 'Join Tournament'}
                          </button>
                        )}

                        {item.status === 'completed' && (
                          <button
                            type="button"
                            onClick={() => setStandingsTarget(item)}
                            className="px-gutter-md py-2 rounded bg-surface-container-high border-2 border-primary text-primary hover:bg-primary hover:text-on-primary font-label text-label-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Final Bracket
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Free Fire MAX Dedicated Arena Spotlight */}
        <section className="max-w-[1280px] w-full mx-auto px-gutter-md md:px-gutter-lg flex flex-col gap-gutter-lg">
          <div className="flex flex-col gap-gutter-xs">
            <div className="flex items-center gap-2">
              <span className="-rotate-1 inline-flex px-2.5 py-0.5 rounded bg-tertiary text-on-tertiary font-label text-label-md border border-on-tertiary shadow-[2px_2px_0_0] shadow-magenta">
                EXCLUSIVE TITLE
              </span>
            </div>
            <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
              Official Arena: Free Fire MAX
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">
              Dedicated custom rooms, verified handheld lobbies, and official Bermuda / Purgatory / Kalahari / NexTerra brackets.
            </p>
          </div>

          {gameArenas.length === 1 ? (
            <div className="bg-surface-container-low border-2 border-volt rounded-md overflow-hidden shadow-[6px_6px_0_0] shadow-magenta grid grid-cols-1 lg:grid-cols-12 items-stretch">
              <div className="lg:col-span-5 relative">
                <ResilientImage
                  src={gameArenas[0].image}
                  alt={gameArenas[0].name}
                  fallbackLabel={gameArenas[0].name}
                  className="w-full h-56 lg:h-full min-h-[240px] object-cover"
                />
                <span className="absolute top-3 left-3 px-3 py-1 rounded bg-volt text-on-volt border-2 border-on-volt font-label text-label-md shadow-[2px_2px_0_0] shadow-magenta">
                  {gameArenas[0].shortName} · {gameArenas[0].defaultMode}
                </span>
              </div>
              <div className="lg:col-span-7 p-gutter-lg md:p-gutter-xl flex flex-col justify-between gap-gutter-md">
                <div className="flex flex-col gap-gutter-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-headline text-headline-md text-on-surface">
                      {gameArenas[0].name}
                    </h3>
                    <span className="font-mono text-mono-sm text-tertiary px-2.5 py-1 rounded bg-surface-container border border-tertiary/50 tabular-nums">
                      {gameArenas[0].activeCount} Active Brackets
                    </span>
                  </div>
                  <p className="font-body text-body-md text-on-surface-variant">
                    {gameArenas[0].rulebookSummary}
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                    <div className="p-2.5 rounded bg-surface-container border border-outline-variant/40">
                      <p className="font-label text-label-md text-outline">MODES</p>
                      <p className="font-mono text-mono-sm text-volt">Squad · Duo · CS 4v4</p>
                    </div>
                    <div className="p-2.5 rounded bg-surface-container border border-outline-variant/40">
                      <p className="font-label text-label-md text-outline">FAIR PLAY</p>
                      <p className="font-mono text-mono-sm text-tertiary">1 Device · 1 Google</p>
                    </div>
                    <div className="p-2.5 rounded bg-surface-container border border-outline-variant/40 col-span-2 sm:col-span-1">
                      <p className="font-label text-label-md text-outline">GUN ATTRIBUTES</p>
                      <p className="font-mono text-mono-sm text-magenta">Disabled (Pro)</p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-outline-variant/30">
                  <span className="font-mono text-mono-sm text-on-surface-variant">
                    Handheld-only verification enforced across all rooms
                  </span>
                  <button
                    type="button"
                    onClick={() => handleSelectGameArena(gameArenas[0].id)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-primary-container text-on-primary-container border-2 border-volt shadow-[3px_3px_0_0] shadow-volt hover:-translate-x-0.5 hover:-translate-y-0.5 transition-transform font-label text-label-lg cursor-pointer"
                  >
                    <span>Explore Free Fire MAX Brackets</span>
                    <ArrowRight className="w-4 h-4 text-on-primary-container" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-sm md:gap-gutter-lg items-stretch">
              {gameArenas.map((arena, idx) => {
                const active = selectedGameFilter === arena.id;
                const accentClass =
                  idx === 0
                    ? 'border-secondary-container/80 shadow-secondary-container'
                    : 'border-volt/80 shadow-volt';
                return (
                  <button
                    key={arena.id}
                    type="button"
                    onClick={() => handleSelectGameArena(arena.id)}
                    className={`h-full text-left group bg-surface-container-low border-2 rounded-md overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-volt cursor-pointer ${
                      active
                        ? 'border-volt shadow-[5px_5px_0_0] shadow-magenta'
                        : `${accentClass} shadow-[4px_4px_0_0]`
                    }`}
                  >
                    <ResilientImage
                      src={arena.image}
                      alt={arena.name}
                      fallbackLabel={arena.name}
                      className="w-full h-24 md:h-40 object-cover group-hover:scale-[1.03] transition-transform duration-200"
                    />
                    <div className="p-gutter-sm md:p-gutter-md flex flex-col gap-gutter-xs">
                      <h3 className="font-headline text-title-md md:text-title-lg text-on-surface">
                        {arena.name}
                      </h3>
                      <p className="font-body text-label-md md:text-body-md text-volt md:text-tertiary tabular-nums">
                        {arena.activeCount} Active Tournaments
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Community Statistics (Live Counters) */}
        <section className="max-w-[1280px] w-full mx-auto px-gutter-md md:px-gutter-lg flex flex-col gap-gutter-lg">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-sm md:gap-gutter-lg items-stretch">
            <article className="h-full bg-surface-container border-2 border-tertiary rounded-md p-gutter-md md:p-gutter-lg shadow-[4px_4px_0_0] shadow-tertiary flex flex-col gap-gutter-sm">
              <header className="flex items-center justify-between gap-2">
                <span className="font-label text-label-md text-on-surface-variant">
                  VERIFIED PLAYERS
                </span>
                <Users className="w-5 h-5 text-tertiary shrink-0" aria-hidden="true" />
              </header>
              <p className="font-headline text-headline-md text-tertiary tabular-nums">
                {publicStats.activePlayers.toLocaleString('en-IN')}
              </p>
            </article>

            <article className="h-full bg-surface-container border-2 border-volt rounded-md p-gutter-md md:p-gutter-lg shadow-[4px_4px_0_0] shadow-volt flex flex-col gap-gutter-sm">
              <header className="flex items-center justify-between gap-2">
                <span className="font-label text-label-md text-on-surface-variant">
                  PUBLISHED BRACKETS
                </span>
                <Trophy className="w-5 h-5 text-volt shrink-0" aria-hidden="true" />
              </header>
              <p className="font-headline text-headline-md text-volt tabular-nums">
                {publicStats.tournamentsHosted.toLocaleString('en-IN')}
              </p>
            </article>

            <article className="h-full bg-surface-container border-2 border-magenta rounded-md p-gutter-md md:p-gutter-lg shadow-[4px_4px_0_0] shadow-magenta flex flex-col gap-gutter-sm">
              <header className="flex items-center justify-between gap-2">
                <span className="font-label text-label-md text-on-surface-variant">
                  VERIFIED VOLUME (INR)
                </span>
                <Wallet className="w-5 h-5 text-magenta shrink-0" aria-hidden="true" />
              </header>
              <p className="font-headline text-headline-md text-magenta tabular-nums">
                {formatInr(publicStats.verifiedRevenueInr)}
              </p>
            </article>

            <article className="h-full bg-surface-container border-2 border-secondary-container rounded-md p-gutter-md md:p-gutter-lg shadow-[4px_4px_0_0] shadow-secondary-container flex flex-col gap-gutter-sm">
              <header className="flex items-center justify-between gap-2">
                <span className="font-label text-label-md text-on-surface-variant">
                  SCHEDULED MATCHES
                </span>
                <Zap className="w-5 h-5 text-secondary shrink-0" aria-hidden="true" />
              </header>
              <p className="font-headline text-headline-md text-secondary tabular-nums">
                {publicStats.activeMatches.toLocaleString('en-IN')}
              </p>
            </article>
          </div>
        </section>

        {/* Leaderboard & My Matches */}
        <LeaderboardAndMatches
          registeredMatches={registeredMatches}
          leaderboardEntries={leaderboardEntries}
          onLeaveMatch={handleLeaveMatch}
          onBrowseTournaments={() =>
            document.getElementById('tournaments')?.scrollIntoView({ behavior: 'smooth' })
          }
        />

        {/* Hall of Fame Past Tournament Winners Carousel */}
        <HallOfFameCarousel
          refreshSignal={hallOfFameRefresh}
          onInspectWinner={(entry: HallOfFameEntry) => {
            const matched = tournaments.find((t) => t.id === entry.tournamentId);
            if (matched) {
              setStandingsTarget({
                ...matched,
                winnerText: matched.winnerText || `Winner: ${entry.championSquad}`,
                standings:
                  entry.standings.length > 0 ? entry.standings : matched.standings,
              });
              return;
            }
            setStandingsTarget({
              id: entry.tournamentId,
              title: entry.tournamentTitle,
              gameId: 'free-fire-max',
              gameLabel: entry.gameLabel,
              modeLabel: entry.format.toUpperCase(),
              status: 'completed',
              image: entry.resultScreenshotUrl || entry.bannerUrl,
              scheduleLabel: entry.scheduleLabel,
              prizePool: entry.sponsorReward,
              entryFee: 'Completed',
              entryFeeInr: 0,
              registeredSlots: entry.participantsCount,
              maxSlots: entry.participantsCount,
              slotUnit: 'Squads',
              mapOrFormat: entry.mapOrFormat,
              countdownSeconds: 0,
              winnerText: `Winner: ${entry.championSquad}`,
              standings: entry.standings,
            });
          }}
          onBrowseTournaments={() =>
            document.getElementById('tournaments')?.scrollIntoView({ behavior: 'smooth' })
          }
        />

        {/* Dedicated Player Profile & Career Section */}
        <ProfileSection
          profile={profile}
          profileBadge={profileBadgeInfo.badge}
          badgeGrantedBy={profileBadgeInfo.badgeGrantedBy}
          googleUser={googleUser}
          deviceId={deviceId}
          deviceStatus={deviceStatus}
          wallet={wallet}
          demoBalance={sandboxWallet?.demoBalance ?? 0}
          registeredMatches={registeredMatches}
          transactions={transactions}
          manualSubmissions={manualSubmissions}
          tournaments={tournaments}
          onOpenAuth={(mode) => {
            setAuthError('');
            setAuthMode(mode);
          }}
          onSaveProfile={handleSaveProfile}
          onSignOut={handleSignOut}
          onJumpToSection={(sectionId) => {
            document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
          }}
        />

        {/* ArenaX Sandbox Demo Wallet, Manual Payment Demo & Withdrawal Demo */}
        <WalletSection
          wallet={sandboxWallet}
          requests={sandboxRequests}
          settings={sandboxSettings}
          notifications={sandboxNotifications}
          isSignedIn={Boolean(googleUser)}
          googleEmail={googleUser?.email || null}
          onOpenAuth={() => {
            setAuthError('');
            setAuthMode('login');
          }}
          onSubmitDeposit={handleSubmitSandboxDeposit}
          onSubmitWithdrawal={handleSubmitSandboxWithdrawal}
          onCancelRequest={handleCancelSandboxRequest}
          onMarkNotificationsRead={handleMarkSandboxNotificationsRead}
        />

        {/* Player Payment Dashboard (INR Receipts, Status & Refunds) */}
        <PlayerPaymentDashboard
          transactions={transactions}
          manualSubmissions={manualSubmissions}
          onOpenReceipt={(tx) => setReceiptTx(tx)}
          onRetryPending={handleRetryPending}
          onRequestRefund={handleRequestRefund}
        />

        {/* Tournament Rules & FAQ */}
        <section className="max-w-[1280px] w-full mx-auto px-gutter-md md:px-gutter-lg grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
          <div className="lg:col-span-4 flex flex-col gap-gutter-sm">
            <div className="flex items-center gap-2">
              <span className="-rotate-2 inline-flex px-2.5 py-0.5 rounded bg-primary-container text-on-primary-container font-label text-label-md border border-volt shadow-[2px_2px_0_0] shadow-volt">
                RULEBOOK
              </span>
            </div>
            <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
              Rules &amp; FAQ
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">
              Clear match integrity standards, lobby check-in windows, and free-entry sandbox credit guidelines.
            </p>
          </div>

          <div className="lg:col-span-8 flex flex-col gap-3">
            {faqItems.map((faq) => {
              const isOpen = openFaqId === faq.id;
              return (
                <div
                  key={faq.id}
                  className={`bg-surface-container rounded-md overflow-hidden border-2 transition-colors ${
                    isOpen
                      ? 'border-volt shadow-[4px_4px_0_0] shadow-primary-container'
                      : 'border-outline-variant/50'
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                    className="w-full flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md text-left hover:bg-surface-container-high transition-colors duration-150 cursor-pointer"
                  >
                    <span className="font-title text-title-md text-on-surface">{faq.question}</span>
                    <ChevronDown
                      className={`w-5 h-5 text-volt shrink-0 transition-transform duration-150 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {isOpen && (
                    <div className="px-gutter-lg pb-gutter-md pt-gutter-xs border-t border-outline-variant/30">
                      <p className="font-body text-body-md text-on-surface-variant">{faq.answer}</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t-2 border-primary-container/60 bg-surface-container-lowest mb-16 md:mb-0">
        <div className="max-w-[1280px] mx-auto px-gutter-md md:px-gutter-lg py-gutter-xl flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <span className="font-headline text-title-md text-on-surface">
              {websiteCms?.brandName || (
                <>
                  ARENA<span className="text-volt">X</span>
                </>
              )}
            </span>
            <span className="font-body text-body-md text-outline">
              © 2026 ArenaX Esports Platform · {websiteCms?.contactEmail || 'ops@arenax.esports'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-gutter-lg">
            <button
              type="button"
              onClick={() => setPolicyTopic('fairplay')}
              className="font-label text-label-md text-on-surface-variant hover:text-volt cursor-pointer"
            >
              Fair Play Policy
            </button>
            <button
              type="button"
              onClick={() => setPolicyTopic('support')}
              className="font-label text-label-md text-on-surface-variant hover:text-tertiary cursor-pointer"
            >
              Support
            </button>
            <button
              type="button"
              onClick={() => setPolicyTopic('terms')}
              className="font-label text-label-md text-on-surface-variant hover:text-magenta cursor-pointer"
            >
              Terms
            </button>
            <button
              type="button"
              onClick={() => navigate('/admin')}
              className="inline-flex items-center gap-1.5 font-label text-label-md text-tertiary hover:text-volt cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              Admin Portal
            </button>
          </div>
        </div>
      </footer>

      <MobileBottomNav activeTab={mobileNavTab} onSelectTab={handleMobileNav} />

      {/* Modals */}
      <PaymentCheckoutModal
        tournament={joinTarget}
        profile={profile}
        googleUser={googleUser}
        deviceId={deviceId}
        wallet={wallet}
        alreadyJoined={joinTarget ? isJoined(joinTarget.id) : false}
        enabledMethods={enabledMethods}
        manualMerchant={manualMerchant}
        onClose={() => setJoinTarget(null)}
        onRequireGoogleAuth={() => {
          setJoinTarget(null);
          setAuthError('');
          setAuthMode('login');
        }}
        onOpenTopUp={() => {
          setJoinTarget(null);
          handleOpenWalletTopUp();
        }}
        onWalletCheckoutUpdated={(nextWallet, nextLedger) => {
          setWallet(nextWallet);
          setWalletLedger(nextLedger);
        }}
        onManualSubmissionCreated={(submission) => {
          setManualSubmissions((prev) => [
            submission,
            ...prev.filter((item) => item.id !== submission.id),
          ]);
        }}
        onRegistrationComplete={handleRegistrationComplete}
        onTransactionRecorded={handleTransactionRecorded}
        onViewPaymentsDashboard={() => {
          setJoinTarget(null);
          document.getElementById('payments')?.scrollIntoView({ behavior: 'smooth' });
        }}
      />

      <WalletTopUpModal
        isOpen={walletTopUpOpen}
        initialAmount={walletTopUpInitialAmount}
        wallet={wallet}
        googleUser={googleUser}
        deviceId={deviceId}
        enabledMethods={enabledMethods}
        onClose={() => setWalletTopUpOpen(false)}
        onSuccess={(nextWallet, nextLedger, msg) => {
          setWallet(nextWallet);
          setWalletLedger(nextLedger);
          if (msg) showToast(msg);
        }}
      />

      <ReceiptModal transaction={receiptTx} onClose={() => setReceiptTx(null)} />

      <TournamentDetailsModal
        tournament={detailsTarget}
        alreadyJoined={detailsTarget ? isJoined(detailsTarget.id) : false}
        onClose={() => setDetailsTarget(null)}
        onJoin={(t) => setJoinTarget(t)}
        onViewStandings={(t) => setStandingsTarget(t)}
      />

      <StandingsModal
        tournament={standingsTarget}
        onClose={() => setStandingsTarget(null)}
      />

      <AuthModal
        mode={authMode}
        profile={profile}
        profileBadge={profileBadgeInfo.badge}
        badgeGrantedBy={profileBadgeInfo.badgeGrantedBy}
        googleUser={googleUser}
        deviceId={deviceId}
        deviceStatus={deviceStatus}
        authError={authError}
        signingIn={signingIn}
        onClose={() => setAuthMode(null)}
        onGoogleSignIn={handleGoogleSignIn}
        onGoogleRedirectSignIn={handleGoogleRedirectSignIn}
        onSaveProfile={handleSaveProfile}
        onSignOut={handleSignOut}
      />

      <PolicyModal topic={policyTopic} onClose={() => setPolicyTopic(null)} />

      {/* Confirmation Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 right-4 md:right-6 z-50 px-4 py-3 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[4px_4px_0_0] shadow-magenta font-label text-label-lg"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
