import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';
import {
  SEED_ADMIN_SETTINGS,
  SEED_ANNOUNCEMENTS,
  SEED_AUDIT_LOGS,
  SEED_LEADERBOARD_PUBLICATIONS,
  SEED_MATCHES,
  SEED_PLAYERS,
  SEED_REPORTS,
  SEED_SCORE_AUDITS,
  SEED_SCORING_RULES,
  SEED_TEAMS,
  SEED_TOURNAMENTS,
  SEED_TRANSACTIONS,
  SEED_WEBSITE_SETTINGS,
} from './src/data/adminSeed';
import {
  addStaffRosterMember,
  AdminAction,
  calculateTeamRankings,
  canViewRoomCredentials,
  computeTeamMatchTotal,
  generateBracketMatches,
  hasPermission,
  isRegistrationClosed,
  removeStaffRosterMember,
  updateStaffRosterRole,
  upsertMatchTeamScore,
  validateStaffRosterReplacement,
  validateTournamentInput,
} from './src/utils/adminLogic';
import {
  AdminRole,
  AdminSessionUser,
  AdminTournament,
  AnnouncementItem,
  AuditLogEntry,
  MatchItem,
  PlayerReport,
  RegisteredPlayer,
  ScoreAuditEntry,
  TeamRecord,
} from './src/utils/adminTypes';
import {
  buildTransactionsCsv,
  calculateFeeBreakdown,
  GatewayConfig,
  hasDuplicateRegistration,
  PaymentMethod,
  PaymentStatus,
  PaymentTransaction,
  validateCheckoutInput,
} from './src/utils/paymentLogic';
import {
  DeviceBindingRecord,
  evaluateDeviceAccountLock,
  isValidDeviceId,
  maskEmailForNotice,
} from './src/utils/deviceAuthLogic';
import {
  applyWalletCredit,
  applyWalletDebit,
  canDebitWallet,
  createEmptyWallet,
  UserWalletSummary,
  validateTopUpAmount,
  WalletLedgerEntry,
  WalletTransactionStatus,
} from './src/utils/walletLogic';
import {
  createDefaultManualMerchantConfig,
  detectDuplicateTransactionReference,
  isValidProofImageUrl,
  ManualMerchantConfig,
  ManualPaymentSubmission,
  ManualVerificationAuditEntry,
  normalizeTransactionRef,
  toPublicManualMerchantInfo,
  validateManualPaymentSubmission,
  validateMerchantConfigActivation,
} from './src/utils/manualPaymentLogic';
import {
  buildLobbyCodeBroadcast,
  buildMatchStatusBroadcast,
  buildTournamentStatusBroadcast,
  buildWinnerDeclaredBroadcast,
  deriveBaselineTickerItems,
  mergeTickerItems,
  TickerBroadcastItem,
} from './src/utils/tickerLogic';
import {
  evaluateBadgeAssignment,
  isOwnerEmail,
  OWNER_EMAIL,
  ProfileBadge,
} from './src/utils/badgeLogic';
import { buildHallOfFameEntries } from './src/utils/hallOfFameLogic';
import {
  applyMatchWinnerSelection,
  clearMatchWinnerSelection,
  resolveMatchFormat,
} from './src/utils/matchWinnerLogic';
import {
  removeTournamentReferences,
  resetTournamentCollections,
} from './src/utils/tournamentResetLogic';
import { TacticalRole, validatePlayerProfileInput } from './src/utils/profileLogic';
import {
  AdminCredentialStore,
  ArenaXFileStore,
  PersistedPlayerProfileRecord,
} from './src/server/persistentStore';
import {
  applySandboxRequestDecision,
  buildSandboxTransactionsCsv,
  buildTransactionNotification,
  computeSandboxAdminStats,
  createDefaultSandboxSettings,
  createEmptySandboxWallet,
  DUMMY_SCREENSHOT_PRESETS,
  filterSandboxRequests,
  generateUniqueSandboxTxId,
  PlayerTransactionNotification,
  SandboxAuditLogEntry,
  SandboxPaymentSettings,
  SandboxTransactionRequest,
  SandboxWalletAccount,
  validateSandboxDepositInput,
  validateSandboxWithdrawalInput,
} from './src/utils/sandboxWalletLogic';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const SESSION_SECRET =
  process.env.ARENAX_SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const persistentStore = new ArenaXFileStore();
let claimedAdminCredential: AdminCredentialStore | null = null;

function getEnvAdminPasscode(): string {
  return (process.env.ARENAX_ADMIN_PASSCODE || '').trim();
}

function hashPassword(password: string, saltHex?: string): AdminCredentialStore {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPassword(password: string, store: AdminCredentialStore): boolean {
  const derived = crypto.scryptSync(password, store.salt, 64);
  const stored = Buffer.from(store.hash, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

interface SignedAdminPayload extends AdminSessionUser {
  iat: number;
  exp: number;
}

function signAdminToken(user: AdminSessionUser): string {
  const payload = Buffer.from(
    JSON.stringify({
      ...user,
      iat: Date.now(),
      exp: Date.now() + 8 * 60 * 60 * 1000,
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(token: string): AdminSessionUser | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8')
    ) as Partial<SignedAdminPayload>;
    if (
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now() ||
      parsed.twoFactorVerified !== true ||
      (parsed.role !== 'super_admin' &&
        parsed.role !== 'tournament_manager' &&
        parsed.role !== 'moderator')
    ) {
      return null;
    }
    return {
      id: String(parsed.id || 'admin-1'),
      name: String(parsed.name || 'ArenaX Staff'),
      email: String(parsed.email || 'staff@arenax.esports'),
      role: parsed.role,
      twoFactorVerified: true,
      adultAttested: Boolean(parsed.adultAttested),
    };
  } catch {
    return null;
  }
}

interface TwoFactorChallenge {
  challengeId: string;
  otp: string;
  user: Omit<AdminSessionUser, 'twoFactorVerified'>;
  expiresAt: number;
}

const pending2faChallenges = new Map<string, TwoFactorChallenge>();
const revokedTokens = new Set<string>();

interface AuthedRequest extends Request {
  adminUser?: AdminSessionUser;
  adminToken?: string;
}

function requireAdminRole(requiredAction?: AdminAction) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Administrator authentication required.' });
      return;
    }
    const token = authHeader.slice(7).trim();
    if (revokedTokens.has(token)) {
      res.status(401).json({ error: 'Administrator session has been signed out.' });
      return;
    }
    const user = verifyAdminToken(token);
    if (!user) {
      res.status(401).json({ error: 'Invalid or expired administrator session.' });
      return;
    }
    const rosterEntry = adminSettings.staffRoster.find(
      (s) => s.email.trim().toLowerCase() === user.email.trim().toLowerCase()
    );
    if (!isOwnerEmail(user.email) && (!rosterEntry || !rosterEntry.active)) {
      res.status(401).json({ error: 'Your administrator role has been removed or deactivated.' });
      return;
    }
    const effectiveUser: AdminSessionUser =
      rosterEntry && rosterEntry.active ? { ...user, role: rosterEntry.role } : user;
    if (requiredAction && !hasPermission(effectiveUser.role, requiredAction)) {
      res.status(403).json({
        error: `Forbidden: role "${effectiveUser.role}" cannot perform action "${requiredAction}".`,
      });
      return;
    }
    req.adminUser = effectiveUser;
    req.adminToken = token;
    next();
  };
}

// Unified persistent server store synchronized across Admin Panel & Public Site
let tournaments: AdminTournament[] = structuredClone(SEED_TOURNAMENTS);
let matches: MatchItem[] = structuredClone(SEED_MATCHES);
let scoringRules = structuredClone(SEED_SCORING_RULES);
let scoreAuditHistory: ScoreAuditEntry[] = structuredClone(SEED_SCORE_AUDITS);
let leaderboardPublications = structuredClone(SEED_LEADERBOARD_PUBLICATIONS);
let players: RegisteredPlayer[] = structuredClone(SEED_PLAYERS);
let teams: TeamRecord[] = structuredClone(SEED_TEAMS);
let transactions: PaymentTransaction[] = structuredClone(SEED_TRANSACTIONS);
let reports: PlayerReport[] = structuredClone(SEED_REPORTS);
let announcements: AnnouncementItem[] = structuredClone(SEED_ANNOUNCEMENTS);
let websiteSettings = structuredClone(SEED_WEBSITE_SETTINGS);
let adminSettings = structuredClone(SEED_ADMIN_SETTINGS);
let auditLogs: AuditLogEntry[] = structuredClone(SEED_AUDIT_LOGS);

let tickerBroadcasts: TickerBroadcastItem[] = [];
const tickerSseClients = new Set<Response>();

function getPublicTickerFeed(): TickerBroadcastItem[] {
  const aggregatedRankings = calculateTeamRankings(matches, scoringRules).map((r) => ({
    rank: r.rank,
    squad: r.teamName,
    points: r.totalPts,
  }));
  const baseline = deriveBaselineTickerItems(tournaments, aggregatedRankings);
  return mergeTickerItems(tickerBroadcasts, baseline, 12);
}

function pushTickerBroadcast(item: TickerBroadcastItem) {
  const existingIdx = tickerBroadcasts.findIndex((t) => t.id === item.id);
  if (existingIdx !== -1) {
    tickerBroadcasts.splice(existingIdx, 1);
  }
  tickerBroadcasts.unshift(item);
  if (tickerBroadcasts.length > 30) {
    tickerBroadcasts.length = 30;
  }
  const feed = getPublicTickerFeed();
  const payload = JSON.stringify({ event: item, items: feed });
  for (const client of tickerSseClients) {
    try {
      client.write(`event: ticker\ndata: ${payload}\n\n`);
    } catch {
      tickerSseClients.delete(client);
    }
  }
}

function broadcastTickerSnapshot() {
  const feed = getPublicTickerFeed();
  const payload = JSON.stringify({ items: feed });
  for (const client of tickerSseClients) {
    try {
      client.write(`event: ticker\ndata: ${payload}\n\n`);
    } catch {
      tickerSseClients.delete(client);
    }
  }
}

function recordAudit(user: AdminSessionUser, action: string, target: string, details: string) {
  auditLogs.unshift({
    id: `aud-${crypto.randomBytes(4).toString('hex')}`,
    actorName: user.name,
    actorRole: user.role,
    action,
    target,
    details,
    timestamp: new Date().toISOString(),
  });
  if (auditLogs.length > 500) {
    auditLogs.length = 500;
  }
}

interface PendingOrder {
  orderId: string;
  tournamentId: string;
  squadName: string;
  captainIgn: string;
  playerUid: string;
  ownerUid?: string;
  ageCategory: 'adult_18_plus' | 'minor_with_consent';
  guardianName?: string;
  breakdown: ReturnType<typeof calculateFeeBreakdown>;
  hmacNonce: string;
  createdAt: string;
}

const pendingOrders = new Map<string, PendingOrder>();

interface PendingWalletTopup {
  orderId: string;
  uid: string;
  email: string;
  amountInr: number;
  hmacNonce: string;
  createdAt: string;
}

const userWallets = new Map<string, UserWalletSummary>();
const walletLedgers = new Map<string, WalletLedgerEntry[]>();
const pendingWalletTopups = new Map<string, PendingWalletTopup>();

// Authoritative single-device-per-Google-account lock store
const deviceBindings = new Map<string, DeviceBindingRecord>();
const accountDevices = new Map<string, string>();
const playerProfilesByUid = new Map<string, PersistedPlayerProfileRecord>();

let gatewayConfig: GatewayConfig = {
  provider: 'Razorpay',
  mode: process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET ? 'live' : 'sandbox',
  hostedCheckoutOnly: true,
  enabledMethods: {
    upi: true,
    qr: true,
    debit_card: true,
    credit_card: true,
    net_banking: true,
  },
  businessEntityName: 'ArenaX Esports Events Pvt. Ltd.',
  adultEligibilityAttested: true,
  gstinMasked: '27AABCA9021K1Z5',
  updatedAt: new Date().toISOString(),
};

const VALID_METHODS = new Set<PaymentMethod>([
  'upi',
  'qr',
  'debit_card',
  'credit_card',
  'net_banking',
]);

// Manual UPI QR verification module (disabled by default until configured by eligible adult Super Admin)
let manualMerchantConfig: ManualMerchantConfig = createDefaultManualMerchantConfig();
let manualPayments: ManualPaymentSubmission[] = [];
let manualVerificationLogs: ManualVerificationAuditEntry[] = [];

// Sandbox-mode Virtual Test Credits Wallet & Request Center (no real money)
const sandboxWallets = new Map<string, SandboxWalletAccount>();
let sandboxRequests: SandboxTransactionRequest[] = [];
let sandboxSettings: SandboxPaymentSettings = createDefaultSandboxSettings();
let sandboxAuditLogs: SandboxAuditLogEntry[] = [];
const playerNotificationsByUid = new Map<string, PlayerTransactionNotification[]>();

function getOrCreateSandboxWallet(uid: string, email = '', displayName = 'ArenaX Player'): SandboxWalletAccount {
  const existing = sandboxWallets.get(uid);
  if (existing) {
    if ((email && !existing.email) || (displayName && existing.displayName === 'ArenaX Player')) {
      const updated = {
        ...existing,
        email: existing.email || email,
        displayName: existing.displayName === 'ArenaX Player' && displayName ? displayName : existing.displayName,
      };
      sandboxWallets.set(uid, updated);
      return updated;
    }
    return existing;
  }
  const created = createEmptySandboxWallet(uid, email, displayName);
  sandboxWallets.set(uid, created);
  return created;
}

function pushPlayerNotification(userUid: string, notification: PlayerTransactionNotification) {
  const list = playerNotificationsByUid.get(userUid) || [];
  list.unshift(notification);
  if (list.length > 100) list.length = 100;
  playerNotificationsByUid.set(userUid, list);
}

function recordSandboxAudit(entry: Omit<SandboxAuditLogEntry, 'id' | 'createdAt'>) {
  sandboxAuditLogs.unshift({
    id: `sbxaud-${crypto.randomBytes(4).toString('hex')}`,
    ...entry,
    createdAt: new Date().toISOString(),
  });
  if (sandboxAuditLogs.length > 500) {
    sandboxAuditLogs.length = 500;
  }
}

function hydratePersistentState() {
  const hydrated = persistentStore.load({
    claimedAdminCredential,
    tournaments,
    matches,
    scoringRules,
    scoreAuditHistory,
    leaderboardPublications,
    players,
    teams,
    transactions,
    reports,
    announcements,
    websiteSettings,
    adminSettings,
    auditLogs,
    gatewayConfig,
    manualMerchantConfig,
    manualPayments,
    manualVerificationLogs,
    userWallets: Object.fromEntries(userWallets.entries()),
    walletLedgers: Object.fromEntries(walletLedgers.entries()),
    deviceBindings: Object.fromEntries(deviceBindings.entries()),
    accountDevices: Object.fromEntries(accountDevices.entries()),
    playerProfilesByUid: Object.fromEntries(playerProfilesByUid.entries()),
    tickerBroadcasts,
    sandboxWallets: Object.fromEntries(sandboxWallets.entries()),
    sandboxRequests,
    sandboxSettings,
    sandboxAuditLogs,
    playerNotificationsByUid: Object.fromEntries(playerNotificationsByUid.entries()),
  });

  claimedAdminCredential = hydrated.claimedAdminCredential;
  tournaments = hydrated.tournaments;
  matches = hydrated.matches;
  scoringRules = hydrated.scoringRules;
  scoreAuditHistory = hydrated.scoreAuditHistory;
  leaderboardPublications = hydrated.leaderboardPublications;
  players = hydrated.players;
  teams = hydrated.teams;
  transactions = hydrated.transactions;
  reports = hydrated.reports;
  announcements = hydrated.announcements;
  websiteSettings = hydrated.websiteSettings;
  adminSettings = hydrated.adminSettings;
  auditLogs = hydrated.auditLogs;
  gatewayConfig = {
    ...hydrated.gatewayConfig,
    mode: 'sandbox',
  };
  manualMerchantConfig = {
    ...hydrated.manualMerchantConfig,
    enabled: false,
  };
  manualPayments = hydrated.manualPayments;
  manualVerificationLogs = hydrated.manualVerificationLogs;
  tickerBroadcasts = hydrated.tickerBroadcasts;
  sandboxRequests = hydrated.sandboxRequests || [];
  sandboxSettings = hydrated.sandboxSettings || createDefaultSandboxSettings();
  sandboxAuditLogs = hydrated.sandboxAuditLogs || [];

  userWallets.clear();
  for (const [k, v] of Object.entries(hydrated.userWallets)) userWallets.set(k, v);
  walletLedgers.clear();
  for (const [k, v] of Object.entries(hydrated.walletLedgers)) walletLedgers.set(k, v);
  deviceBindings.clear();
  for (const [k, v] of Object.entries(hydrated.deviceBindings)) deviceBindings.set(k, v);
  accountDevices.clear();
  for (const [k, v] of Object.entries(hydrated.accountDevices)) accountDevices.set(k, v);
  playerProfilesByUid.clear();
  for (const [k, v] of Object.entries(hydrated.playerProfilesByUid)) playerProfilesByUid.set(k, v);
  sandboxWallets.clear();
  for (const [k, v] of Object.entries(hydrated.sandboxWallets || {})) sandboxWallets.set(k, v);
  playerNotificationsByUid.clear();
  for (const [k, v] of Object.entries(hydrated.playerNotificationsByUid || {})) {
    playerNotificationsByUid.set(k, v);
  }

  persistentStore.bindSnapshotProvider(() => ({
    claimedAdminCredential,
    tournaments,
    matches,
    scoringRules,
    scoreAuditHistory,
    leaderboardPublications,
    players,
    teams,
    transactions,
    reports,
    announcements,
    websiteSettings,
    adminSettings,
    auditLogs,
    gatewayConfig,
    manualMerchantConfig,
    manualPayments,
    manualVerificationLogs,
    userWallets: Object.fromEntries(userWallets.entries()),
    walletLedgers: Object.fromEntries(walletLedgers.entries()),
    deviceBindings: Object.fromEntries(deviceBindings.entries()),
    accountDevices: Object.fromEntries(accountDevices.entries()),
    playerProfilesByUid: Object.fromEntries(playerProfilesByUid.entries()),
    tickerBroadcasts,
    sandboxWallets: Object.fromEntries(sandboxWallets.entries()),
    sandboxRequests,
    sandboxSettings,
    sandboxAuditLogs,
    playerNotificationsByUid: Object.fromEntries(playerNotificationsByUid.entries()),
  }));
}

function recordManualAudit(entry: Omit<ManualVerificationAuditEntry, 'id' | 'timestamp'>) {
  manualVerificationLogs.unshift({
    id: `manaud-${crypto.randomBytes(4).toString('hex')}`,
    ...entry,
    timestamp: new Date().toISOString(),
  });
  if (manualVerificationLogs.length > 500) {
    manualVerificationLogs.length = 500;
  }
}

function syncPublishedTournamentRankings(tournamentId: string) {
  const tournamentMatches = matches.filter((m) => m.tournamentId === tournamentId);
  return calculateTeamRankings(tournamentMatches, scoringRules);
}

function getOrCreateUserWallet(uid: string, email = ''): UserWalletSummary {
  const existing = userWallets.get(uid);
  if (existing) {
    if (email && !existing.email) {
      existing.email = email;
    }
    return existing;
  }
  const created = createEmptyWallet(uid, email);
  userWallets.set(uid, created);
  return created;
}

function appendWalletLedgerEntry(uid: string, entry: WalletLedgerEntry) {
  const list = walletLedgers.get(uid) || [];
  list.unshift(entry);
  walletLedgers.set(uid, list);
}

function verifyWalletIdentityBinding(uid: string, deviceId: string): { ok: boolean; error?: string; email?: string } {
  if (!uid) {
    return { ok: false, error: 'Verified Google login is required to access ArenaX Wallet.' };
  }
  if (!isValidDeviceId(deviceId)) {
    return { ok: false, error: 'Valid single-device identifier is required.' };
  }
  const binding = deviceBindings.get(deviceId);
  if (!binding || binding.ownerUid !== uid) {
    return {
      ok: false,
      error: 'Wallet access requires your device to be bound to this verified Google account.',
    };
  }
  const mappedDevice = accountDevices.get(uid);
  if (mappedDevice && mappedDevice !== deviceId) {
    return {
      ok: false,
      error: 'This Google account is bound to another device.',
    };
  }
  return { ok: true, email: binding.email };
}

function registerSquadInUnifiedStore(input: {
  tournament: AdminTournament;
  squadName: string;
  captainIgn: string;
  playerUid: string;
  ageCategory: 'adult_18_plus' | 'minor_with_consent';
  googleUid?: string;
  email?: string;
  deviceId?: string;
}) {
  const { tournament, squadName, captainIgn, playerUid, ageCategory, googleUid, email, deviceId } =
    input;
  tournament.registeredSlots = Math.min(tournament.maxSlots, tournament.registeredSlots + 1);
  tournament.updatedAt = new Date().toISOString();

  const teamId = `team-${crypto.randomBytes(3).toString('hex')}`;
  if (!players.some((p) => p.gameUid.toLowerCase() === playerUid.toLowerCase() && p.tournamentId === tournament.id)) {
    const existingAccountPlayer = players.find(
      (p) =>
        (googleUid && p.googleUid === googleUid) ||
        (email && p.email.toLowerCase() === email.toLowerCase())
    );
    const ownerAutoBadge = isOwnerEmail(email) ? ('owner' as const) : null;
    players.unshift({
      id: `pl-${crypto.randomBytes(3).toString('hex')}`,
      ign: captainIgn,
      gameUid: playerUid,
      email: email || `${captainIgn.toLowerCase().replace(/[^a-z0-9]/g, '')}@players.arenax`,
      googleUid,
      boundDeviceId: deviceId,
      gameId: tournament.gameId,
      teamId,
      teamName: squadName,
      tournamentId: tournament.id,
      tournamentTitle: tournament.title,
      verificationStatus: existingAccountPlayer?.verificationStatus || (ownerAutoBadge ? 'verified' : 'pending'),
      badge: existingAccountPlayer?.badge ?? ownerAutoBadge,
      badgeVerified: existingAccountPlayer?.badgeVerified ?? Boolean(ownerAutoBadge),
      badgeVerifiedAt:
        existingAccountPlayer?.badgeVerifiedAt || (ownerAutoBadge ? new Date().toISOString() : undefined),
      badgeGrantedBy:
        existingAccountPlayer?.badgeGrantedBy || (ownerAutoBadge ? OWNER_EMAIL : undefined),
      registrationApproved: true,
      ageCategory,
      joinedAt: new Date().toISOString(),
    });
  }

  if (!teams.some((t) => t.name.toLowerCase() === squadName.toLowerCase() && t.tournamentId === tournament.id)) {
    teams.unshift({
      id: teamId,
      name: squadName,
      gameId: tournament.gameId,
      captainIgn,
      captainUid: playerUid,
      tournamentId: tournament.id,
      tournamentTitle: tournament.title,
      groupName: 'Group A',
      members: [{ ign: captainIgn, gameUid: playerUid, role: 'Captain' }],
      status: 'approved',
      createdAt: new Date().toISOString(),
    });
  }
  persistentStore.scheduleSave();
}

function resolveRegistrationRoomAccess(input: {
  tournamentId: string;
  squadName: string;
  verified?: boolean;
}): {
  roomId: string;
  passcode: string;
  roomUnlocked: boolean;
  roomLockReason?: string;
} {
  const tournamentMatches = matches.filter((m) => m.tournamentId === input.tournamentId);
  const assignedMatch =
    tournamentMatches.find((m) =>
      m.teamScores.some((ts) => ts.teamName.toLowerCase() === input.squadName.trim().toLowerCase())
    ) ||
    tournamentMatches.find((m) => m.status === 'live') ||
    tournamentMatches.find((m) => m.status === 'upcoming') ||
    tournamentMatches[0];

  if (!assignedMatch) {
    return {
      roomId: '',
      passcode: '',
      roomUnlocked: false,
      roomLockReason: 'Room credentials will unlock once admin creates and publishes the match lobby.',
    };
  }

  const nowMs = Date.now();
  const isParticipantVerified = input.verified !== false;
  const unlocked = canViewRoomCredentials({
    match: assignedMatch,
    isParticipantVerified,
    isStaffViewer: false,
    nowMs,
  });

  if (unlocked) {
    return {
      roomId: assignedMatch.roomId,
      passcode: assignedMatch.passcode,
      roomUnlocked: true,
    };
  }

  let roomLockReason = 'Room credentials locked.';
  if (assignedMatch.status === 'cancelled') {
    roomLockReason = 'This match has been cancelled.';
  } else if (assignedMatch.status === 'postponed') {
    roomLockReason = 'Match postponed by tournament admin.';
  } else if (!isParticipantVerified) {
    roomLockReason = 'Your registration must be approved/verified to view room details.';
  } else if (!assignedMatch.roomReleased) {
    roomLockReason = assignedMatch.roomReleaseScheduledAt
      ? `Unlocks ${assignedMatch.roomReleaseScheduledAt}`
      : 'Room credentials have not been published by admin yet.';
  } else if (assignedMatch.roomReleaseAtIso && nowMs < Date.parse(assignedMatch.roomReleaseAtIso)) {
    roomLockReason = `Scheduled release: ${new Date(assignedMatch.roomReleaseAtIso).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      dateStyle: 'medium',
      timeStyle: 'short',
    })} IST`;
  }

  return {
    roomId: '',
    passcode: '',
    roomUnlocked: false,
    roomLockReason,
  };
}

function extractVerifiedGoogleIdentity(body: {
  idToken?: string;
  uid?: string;
  email?: string;
  displayName?: string;
  emailVerified?: boolean;
}) {
  const token = String(body.idToken || '').trim();
  if (token && token.split('.').length === 3) {
    try {
      const payload = JSON.parse(
        Buffer.from(token.split('.')[1], 'base64url').toString('utf8')
      ) as {
        sub?: string;
        user_id?: string;
        email?: string;
        name?: string;
        email_verified?: boolean;
      };
      return {
        uid: String(payload.sub || payload.user_id || body.uid || '').trim(),
        email: String(payload.email || body.email || '').trim().toLowerCase(),
        displayName: String(payload.name || body.displayName || '').trim(),
        emailVerified:
          typeof payload.email_verified === 'boolean'
            ? payload.email_verified
            : body.emailVerified !== false,
      };
    } catch {
      // Fall through to structured fields validation
    }
  }
  return {
    uid: String(body.uid || '').trim(),
    email: String(body.email || '').trim().toLowerCase(),
    displayName: String(body.displayName || '').trim(),
    emailVerified: body.emailVerified !== false,
  };
}

async function startServer() {
  hydratePersistentState();
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));

  // Auto-persist any successful state-changing API mutation atomically
  app.use('/api', (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
      res.on('finish', () => {
        if (res.statusCode < 400) {
          persistentStore.scheduleSave();
        }
      });
    }
    next();
  });

  // ==========================================================
  // GOOGLE PLAYER AUTHENTICATION & 1-DEVICE-1-ACCOUNT LOCK
  // ==========================================================
  app.get('/api/auth/device-status', (req, res) => {
    const deviceId = String(req.query.deviceId || '').trim();
    if (!isValidDeviceId(deviceId)) {
      res.status(400).json({ valid: false, locked: false, error: 'Invalid device ID.' });
      return;
    }
    const existing = deviceBindings.get(deviceId);
    res.json({
      valid: true,
      deviceId,
      locked: Boolean(existing),
      boundUid: existing?.ownerUid || null,
      boundEmailMasked: existing?.emailMasked || null,
      boundAt: existing?.boundAt || null,
    });
  });

  app.post('/api/auth/google-session', (req, res) => {
    const body = req.body as {
      deviceId?: string;
      idToken?: string;
      uid?: string;
      email?: string;
      displayName?: string;
      emailVerified?: boolean;
    };
    const deviceId = String(body.deviceId || '').trim();
    const identity = extractVerifiedGoogleIdentity(body);

    const existingDeviceBinding = deviceBindings.get(deviceId) || null;
    const existingAccountDeviceId = identity.uid ? accountDevices.get(identity.uid) || null : null;

    const evaluation = evaluateDeviceAccountLock({
      deviceId,
      incomingAccount: identity,
      existingDeviceBinding,
      existingAccountDeviceId,
    });

    if (!evaluation.allowed) {
      const statusCode =
        evaluation.reason === 'INVALID_DEVICE_ID' || evaluation.reason === 'INVALID_GOOGLE_ACCOUNT'
          ? 400
          : evaluation.reason === 'EMAIL_NOT_VERIFIED'
          ? 403
          : 409;
      res.status(statusCode).json({
        error: evaluation.message,
        reason: evaluation.reason,
        boundEmailMasked: evaluation.boundEmailMasked || null,
      });
      return;
    }

    const binding: DeviceBindingRecord = existingDeviceBinding || {
      deviceId,
      ownerUid: identity.uid,
      email: identity.email,
      emailMasked: maskEmailForNotice(identity.email),
      displayName: identity.displayName || undefined,
      boundAt: new Date().toISOString(),
    };

    deviceBindings.set(deviceId, binding);
    accountDevices.set(identity.uid, deviceId);

    let matchedPlayer = players.find(
      (p) =>
        (p.googleUid && p.googleUid === identity.uid) ||
        p.email.toLowerCase() === identity.email
    );
    const ownerAutoBadge =
      isOwnerEmail(identity.email) && identity.emailVerified ? ('owner' as const) : null;

    if (matchedPlayer) {
      matchedPlayer.googleUid = identity.uid;
      matchedPlayer.boundDeviceId = deviceId;
      if (ownerAutoBadge && !matchedPlayer.badge) {
        matchedPlayer.badge = 'owner';
        matchedPlayer.badgeVerified = true;
        matchedPlayer.badgeVerifiedAt = new Date().toISOString();
        matchedPlayer.badgeGrantedBy = OWNER_EMAIL;
        matchedPlayer.verificationStatus = 'verified';
      }
    } else {
      const savedProfile = playerProfilesByUid.get(identity.uid);
      matchedPlayer = {
        id: `pl-${crypto.randomBytes(3).toString('hex')}`,
        ign: savedProfile?.ign || identity.displayName || identity.email.split('@')[0] || 'Player',
        gameUid: savedProfile?.uid || '',
        email: identity.email,
        googleUid: identity.uid,
        boundDeviceId: deviceId,
        gameId: 'free-fire-max',
        teamId: 'unassigned',
        teamName: savedProfile?.squadName || 'Unassigned',
        tournamentId: 'account',
        tournamentTitle: 'Verified Google Account',
        verificationStatus: ownerAutoBadge ? 'verified' : 'pending',
        badge: savedProfile?.badge ?? ownerAutoBadge,
        badgeVerified: savedProfile?.badgeVerified ?? Boolean(ownerAutoBadge),
        badgeVerifiedAt:
          savedProfile?.badgeVerifiedAt || (ownerAutoBadge ? new Date().toISOString() : undefined),
        badgeGrantedBy:
          savedProfile?.badgeGrantedBy || (ownerAutoBadge ? OWNER_EMAIL : undefined),
        registrationApproved: false,
        ageCategory: 'adult_18_plus',
        joinedAt: new Date().toISOString(),
      };
      players.unshift(matchedPlayer);
    }

    const existingStoredProfile = playerProfilesByUid.get(identity.uid) || null;
    const hydratedProfile = existingStoredProfile
      ? {
          ...existingStoredProfile,
          badge: matchedPlayer.badge ?? existingStoredProfile.badge ?? null,
          badgeVerified: Boolean(matchedPlayer.badgeVerified ?? existingStoredProfile.badgeVerified),
          badgeVerifiedAt: matchedPlayer.badgeVerifiedAt || existingStoredProfile.badgeVerifiedAt,
          badgeGrantedBy: matchedPlayer.badgeGrantedBy || existingStoredProfile.badgeGrantedBy,
        }
      : null;
    if (hydratedProfile) {
      playerProfilesByUid.set(identity.uid, hydratedProfile);
    }

    const wallet = getOrCreateUserWallet(identity.uid, identity.email);

    res.json({
      ok: true,
      newlyBound: Boolean(evaluation.newlyBound),
      binding: {
        deviceId: binding.deviceId,
        ownerUid: binding.ownerUid,
        emailMasked: binding.emailMasked,
        boundAt: binding.boundAt,
      },
      profile: hydratedProfile,
      badgeInfo: {
        badge: matchedPlayer.badge ?? null,
        badgeVerified: Boolean(matchedPlayer.badgeVerified),
        badgeVerifiedAt: matchedPlayer.badgeVerifiedAt,
        badgeGrantedBy: matchedPlayer.badgeGrantedBy,
      },
      wallet,
    });
  });

  app.get('/api/auth/profile', (req, res) => {
    const googleUid = String(req.query.googleUid || '').trim();
    const deviceId = String(req.query.deviceId || '').trim();
    if (!isValidDeviceId(deviceId) || !googleUid) {
      res.status(401).json({ error: 'Verified Google login and device lock are required.' });
      return;
    }
    const binding = deviceBindings.get(deviceId);
    if (!binding || binding.ownerUid !== googleUid) {
      res.status(403).json({ error: 'Device binding mismatch for requested profile.' });
      return;
    }

    const matchedPlayer = players.find(
      (p) => p.googleUid === googleUid || p.email.toLowerCase() === binding.email.toLowerCase()
    );
    const storedProfile = playerProfilesByUid.get(googleUid) || null;
    const badge = matchedPlayer?.badge ?? storedProfile?.badge ?? null;
    const badgeVerified = Boolean(matchedPlayer?.badgeVerified ?? storedProfile?.badgeVerified);
    const badgeVerifiedAt = matchedPlayer?.badgeVerifiedAt || storedProfile?.badgeVerifiedAt;
    const badgeGrantedBy = matchedPlayer?.badgeGrantedBy || storedProfile?.badgeGrantedBy;

    const hydratedProfile = storedProfile
      ? {
          ...storedProfile,
          badge,
          badgeVerified,
          badgeVerifiedAt,
          badgeGrantedBy,
        }
      : null;

    res.json({
      profile: hydratedProfile,
      badgeInfo: {
        badge,
        badgeVerified,
        badgeVerifiedAt,
        badgeGrantedBy,
      },
    });
  });

  app.post('/api/auth/profile', (req, res) => {
    const body = req.body as {
      deviceId?: string;
      googleUid?: string;
      email?: string;
      ign?: string;
      squadName?: string;
      uid?: string;
      region?: string;
      tacticalRole?: string;
      bio?: string;
    };
    const deviceId = String(body.deviceId || '').trim();
    const googleUid = String(body.googleUid || '').trim();
    const email = String(body.email || '').trim().toLowerCase();

    if (!isValidDeviceId(deviceId) || !googleUid) {
      res.status(401).json({ error: 'Verified Google login and device lock are required.' });
      return;
    }
    const binding = deviceBindings.get(deviceId);
    if (!binding || binding.ownerUid !== googleUid) {
      res.status(409).json({
        error: 'This device is bound to a different Google account. Profile update rejected.',
      });
      return;
    }

    const validation = validatePlayerProfileInput({
      ign: String(body.ign || ''),
      squadName: String(body.squadName || ''),
      uid: String(body.uid || ''),
      region: String(body.region || 'South Asia (IST)'),
      tacticalRole: body.tacticalRole,
      bio: body.bio,
    });
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }
    const { ign, squadName, uid: gameUid, region, tacticalRole, bio } = validation.sanitized;

    const resolvedEmail = email || binding.email;
    const existingPlayer = players.find(
      (p) =>
        p.googleUid === googleUid ||
        (gameUid && p.gameUid.toLowerCase() === gameUid.toLowerCase())
    );
    const previousStored = playerProfilesByUid.get(googleUid);
    const ownerAutoBadge = isOwnerEmail(resolvedEmail) ? ('owner' as const) : null;
    const authoritativeBadge = existingPlayer?.badge ?? previousStored?.badge ?? ownerAutoBadge;
    const authoritativeBadgeVerified = Boolean(
      existingPlayer?.badgeVerified ?? previousStored?.badgeVerified ?? ownerAutoBadge
    );
    const authoritativeVerifiedAt =
      existingPlayer?.badgeVerifiedAt ||
      previousStored?.badgeVerifiedAt ||
      (ownerAutoBadge ? new Date().toISOString() : undefined);
    const authoritativeGrantedBy =
      existingPlayer?.badgeGrantedBy ||
      previousStored?.badgeGrantedBy ||
      (ownerAutoBadge ? OWNER_EMAIL : undefined);

    const saved = {
      ign,
      squadName,
      uid: gameUid,
      region,
      tacticalRole,
      bio,
      updatedAt: new Date().toISOString(),
      googleUid,
      email: resolvedEmail,
      deviceId,
      badge: authoritativeBadge,
      badgeVerified: authoritativeBadgeVerified,
      badgeVerifiedAt: authoritativeVerifiedAt,
      badgeGrantedBy: authoritativeGrantedBy,
    };
    playerProfilesByUid.set(googleUid, saved);

    if (existingPlayer) {
      existingPlayer.ign = ign;
      existingPlayer.teamName = squadName;
      existingPlayer.gameUid = gameUid;
      existingPlayer.googleUid = googleUid;
      existingPlayer.boundDeviceId = deviceId;
      existingPlayer.email = saved.email;
    } else {
      players.unshift({
        id: `pl-${crypto.randomBytes(3).toString('hex')}`,
        ign,
        gameUid,
        email: saved.email,
        googleUid,
        boundDeviceId: deviceId,
        gameId: 'free-fire-max',
        teamId: 'unassigned',
        teamName: squadName,
        tournamentId: 'account',
        tournamentTitle: 'Verified Google Account',
        verificationStatus: authoritativeBadgeVerified ? 'verified' : 'pending',
        badge: authoritativeBadge,
        badgeVerified: authoritativeBadgeVerified,
        badgeVerifiedAt: authoritativeVerifiedAt,
        badgeGrantedBy: authoritativeGrantedBy,
        registrationApproved: false,
        ageCategory: 'adult_18_plus',
        joinedAt: new Date().toISOString(),
      });
    }

    res.json({ profile: saved });
  });

  // ==========================================================
  // PUBLIC SITE SYNC & PAYMENT CHECKOUT ROUTES
  // ==========================================================
  app.get('/api/public/site-state', (_req, res) => {
    const publicTournaments = tournaments
      .filter((t) => t.published && t.status !== 'draft')
      .map((t) => {
        const rankings = syncPublishedTournamentRankings(t.id);
        return {
          ...t,
          registrationClosed: isRegistrationClosed(t),
          standings: rankings.map((r) => ({
            rank: r.rank,
            squad: r.teamName,
            kills: r.kills,
            placementPts: r.placementPts,
            totalPts: r.totalPts,
            status: t.status === 'completed' && r.rank === 1 ? 'Champion' : 'Verified',
          })),
        };
      });

    const publicAnnouncements = announcements.filter((a) => a.published);
    const verifiedRevenueInr = transactions
      .filter((t) => t.status === 'success')
      .reduce((sum, t) => sum + t.breakdown.totalPayableInr, 0);

    const aggregatedRankings = calculateTeamRankings(matches, scoringRules);
    const leaderboard = aggregatedRankings.map((r) => {
      const team = teams.find((tm) => tm.name.toLowerCase() === r.teamName.toLowerCase());
      const playedMatches = matches.filter((m) =>
        m.teamScores.some((ts) => ts.teamName.toLowerCase() === r.teamName.toLowerCase())
      );
      const totalPlayed = Math.max(1, playedMatches.length);
      const wins = playedMatches.filter((m) =>
        m.teamScores.some(
          (ts) => ts.teamName.toLowerCase() === r.teamName.toLowerCase() && ts.placementRank === 1
        )
      ).length;
      return {
        rank: r.rank,
        squad: r.teamName,
        captain: team?.captainIgn || r.teamName,
        gameId: 'free-fire-max' as const,
        gameName: 'Free Fire MAX',
        matches: totalPlayed,
        winRate: `${Math.round((wins / totalPlayed) * 100)}%`,
        points: r.totalPts,
        earnings: 'Verified',
      };
    });

    res.json({
      tournaments: publicTournaments,
      announcements: publicAnnouncements,
      website: websiteSettings,
      stats: {
        activePlayers: players.length,
        tournamentsHosted: publicTournaments.length,
        verifiedRevenueInr,
        activeMatches: matches.length,
      },
      leaderboard,
      manualMerchant: toPublicManualMerchantInfo(manualMerchantConfig),
      tickerItems: getPublicTickerFeed(),
    });
  });

  app.get('/api/public/my-matches', (req, res) => {
    const googleUid = String(req.query.googleUid || '').trim();
    const deviceId = String(req.query.deviceId || '').trim();
    const playerUid = String(req.query.uid || '').trim().toLowerCase();
    const squad = String(req.query.squad || '').trim().toLowerCase();

    if (googleUid && deviceId) {
      const bound = deviceBindings.get(deviceId);
      if (bound && bound.ownerUid !== googleUid) {
        res.status(403).json({ error: 'Device binding mismatch.' });
        return;
      }
    }

    const matchingTxs = transactions.filter(
      (tx) =>
        tx.status === 'success' &&
        ((googleUid && tx.ownerUid === googleUid) ||
          (playerUid && tx.playerUid.toLowerCase() === playerUid) ||
          (squad && tx.squadName.toLowerCase() === squad))
    );

    const matchingPlayers = players.filter(
      (p) =>
        (googleUid && p.googleUid === googleUid) ||
        (playerUid && p.gameUid.toLowerCase() === playerUid) ||
        (squad && p.teamName.toLowerCase() === squad)
    );

    const registeredTournamentMap = new Map<
      string,
      {
        tournamentId: string;
        squadName: string;
        captainIgn: string;
        joinedAt: string;
        verified: boolean;
      }
    >();

    for (const tx of matchingTxs) {
      const linkedPlayer = matchingPlayers.find((p) => p.tournamentId === tx.tournamentId);
      const isRejectedOrBanned =
        linkedPlayer &&
        (linkedPlayer.verificationStatus === 'rejected' ||
          linkedPlayer.verificationStatus === 'disqualified' ||
          linkedPlayer.verificationStatus === 'suspended' ||
          linkedPlayer.verificationStatus === 'banned');
      registeredTournamentMap.set(tx.tournamentId, {
        tournamentId: tx.tournamentId,
        squadName: tx.squadName,
        captainIgn: tx.captainIgn,
        joinedAt: tx.createdAt,
        verified: !isRejectedOrBanned && (linkedPlayer ? linkedPlayer.registrationApproved : true),
      });
    }

    for (const pl of matchingPlayers) {
      if (pl.tournamentId === 'account') continue;
      const isRejectedOrBanned =
        pl.verificationStatus === 'rejected' ||
        pl.verificationStatus === 'disqualified' ||
        pl.verificationStatus === 'suspended' ||
        pl.verificationStatus === 'banned';
      if (!registeredTournamentMap.has(pl.tournamentId)) {
        registeredTournamentMap.set(pl.tournamentId, {
          tournamentId: pl.tournamentId,
          squadName: pl.teamName,
          captainIgn: pl.ign,
          joinedAt: pl.joinedAt,
          verified: !isRejectedOrBanned && pl.registrationApproved,
        });
      }
    }

    const nowMs = Date.now();
    const myMatches = Array.from(registeredTournamentMap.values()).map((reg) => {
      const tournament = tournaments.find((t) => t.id === reg.tournamentId);
      const tournamentMatches = matches.filter((m) => m.tournamentId === reg.tournamentId);
      const assignedMatch =
        tournamentMatches.find((m) =>
          m.teamScores.some((ts) => ts.teamName.toLowerCase() === reg.squadName.toLowerCase())
        ) ||
        tournamentMatches.find((m) => m.status === 'live') ||
        tournamentMatches.find((m) => m.status === 'upcoming') ||
        tournamentMatches[0];

      if (!assignedMatch) {
        return {
          tournamentId: reg.tournamentId,
          title: tournament?.title || reg.tournamentId,
          gameLabel: tournament?.gameLabel || 'FREE FIRE MAX',
          scheduleLabel: tournament?.scheduleLabel || tournament?.matchDateTimeIst || 'Scheduled',
          squadName: reg.squadName,
          captainIgn: reg.captainIgn,
          roomId: '',
          passcode: '',
          roomUnlocked: false,
          roomLockReason: reg.verified
            ? 'Match lobby has not been created by admin yet.'
            : 'Registration awaiting verification by admin.',
          checkedIn: reg.verified,
          joinedAt: reg.joinedAt,
        };
      }

      const unlocked = canViewRoomCredentials({
        match: assignedMatch,
        isParticipantVerified: reg.verified,
        isStaffViewer: false,
        nowMs,
      });

      let lockReason = '';
      if (!unlocked) {
        if (assignedMatch.status === 'cancelled') {
          lockReason = 'This match has been cancelled.';
        } else if (assignedMatch.status === 'postponed') {
          lockReason = 'Match postponed by tournament admin.';
        } else if (!reg.verified) {
          lockReason = 'Your registration must be approved/verified to view room details.';
        } else if (!assignedMatch.roomReleased) {
          lockReason = assignedMatch.roomReleaseScheduledAt
            ? `Unlocks ${assignedMatch.roomReleaseScheduledAt}`
            : 'Room credentials have not been published yet.';
        } else if (assignedMatch.roomReleaseAtIso && nowMs < Date.parse(assignedMatch.roomReleaseAtIso)) {
          lockReason = `Scheduled release: ${new Date(assignedMatch.roomReleaseAtIso).toLocaleString('en-IN', {
            timeZone: 'Asia/Kolkata',
            dateStyle: 'medium',
            timeStyle: 'short',
          })} IST`;
        } else {
          lockReason = 'Room credentials locked.';
        }
      }

      return {
        tournamentId: reg.tournamentId,
        matchId: assignedMatch.id,
        title: tournament?.title || assignedMatch.tournamentTitle,
        gameLabel: tournament?.gameLabel || 'FREE FIRE MAX',
        scheduleLabel: assignedMatch.matchDateTimeIst || tournament?.scheduleLabel || 'Scheduled',
        roundName: assignedMatch.roundName,
        matchStatus: assignedMatch.status,
        squadName: reg.squadName,
        captainIgn: reg.captainIgn,
        roomId: unlocked ? assignedMatch.roomId : '',
        passcode: unlocked ? assignedMatch.passcode : '',
        roomUnlocked: unlocked,
        roomLockReason: unlocked ? undefined : lockReason,
        roomReleaseScheduledAt: assignedMatch.roomReleaseScheduledAt,
        roomReleaseAtIso: assignedMatch.roomReleaseAtIso,
        checkedIn: reg.verified,
        joinedAt: reg.joinedAt,
      };
    });

    res.json({ matches: myMatches });
  });

  app.get('/api/public/hall-of-fame', (_req, res) => {
    const entries = buildHallOfFameEntries({
      tournaments,
      matches,
      teams,
      players,
      publications: leaderboardPublications,
      scoringRules,
    });
    res.json({
      entries,
      total: entries.length,
      updatedAt: new Date().toISOString(),
    });
  });

  app.get('/api/public/ticker', (_req, res) => {
    res.json({ items: getPublicTickerFeed() });
  });

  app.get('/api/public/ticker/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    tickerSseClients.add(res);
    const initialPayload = JSON.stringify({ items: getPublicTickerFeed() });
    res.write(`event: ticker\ndata: ${initialPayload}\n\n`);

    const heartbeat = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(heartbeat);
        tickerSseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      tickerSseClients.delete(res);
    });
  });

  app.get('/api/payments/gateway-info', (_req, res) => {
    res.json({
      provider: 'Sandbox Virtual Credits',
      mode: 'sandbox',
      sandboxMode: true,
      realMoneyDisabled: true,
      paidTournamentsDisabled: true,
      cashWithdrawalsDisabled: true,
      paymentGatewayDisabled: true,
      hostedCheckoutOnly: true,
      enabledMethods: gatewayConfig.enabledMethods,
      currency: 'CREDITS',
      razorpayKeyIdMasked: 'DISABLED_IN_SANDBOX',
      liveCredentialsConfigured: false,
      manualMerchant: {
        ...toPublicManualMerchantInfo(manualMerchantConfig),
        enabled: false,
      },
    });
  });

  app.post('/api/payments/create-order', (req, res) => {
    const body = req.body as {
      tournamentId?: string;
      squadName?: string;
      captainIgn?: string;
      playerUid?: string;
      googleUid?: string;
      googleEmail?: string;
      deviceId?: string;
      ageConfirmed?: boolean;
      ageCategory?: 'adult_18_plus' | 'minor_with_consent';
      guardianName?: string;
      policyAccepted?: boolean;
    };

    const googleUid = String(body.googleUid || '').trim();
    const googleEmail = String(body.googleEmail || '').trim().toLowerCase();
    const deviceId = String(body.deviceId || '').trim();

    if (deviceId) {
      const bound = deviceBindings.get(deviceId);
      if (bound && googleUid && bound.ownerUid !== googleUid) {
        res.status(409).json({
          error: `Device lock violation: this device is bound to ${bound.emailMasked}.`,
        });
        return;
      }
      if (googleUid) {
        const accountBoundDevice = accountDevices.get(googleUid);
        if (accountBoundDevice && accountBoundDevice !== deviceId) {
          res.status(409).json({
            error: 'This Google account is bound to a different device.',
          });
          return;
        }
      }
    }

    const tournamentId = String(body.tournamentId || '').trim();
    const tournament = tournaments.find((t) => t.id === tournamentId && t.published);
    if (!tournament) {
      res.status(404).json({ error: 'Selected tournament was not found.' });
      return;
    }

    if (isRegistrationClosed(tournament)) {
      res.status(409).json({
        error: 'Registration for this tournament is closed or slots are full.',
      });
      return;
    }

    const squadName = String(body.squadName || '').trim();
    const captainIgn = String(body.captainIgn || '').trim();
    const playerUid = String(body.playerUid || '').trim();
    const ageCategory =
      body.ageCategory === 'minor_with_consent' ? 'minor_with_consent' : 'adult_18_plus';
    const guardianName = body.guardianName ? String(body.guardianName).trim() : undefined;

    const validation = validateCheckoutInput({
      squadName,
      captainIgn,
      playerUid,
      ageConfirmed: Boolean(body.ageConfirmed),
      ageCategory,
      guardianName,
      policyAccepted: Boolean(body.policyAccepted),
    });
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    if (hasDuplicateRegistration(transactions, tournamentId, playerUid, squadName)) {
      res.status(409).json({
        error:
          'Duplicate registration blocked: this squad or player UID already has an active or pending entry for this tournament.',
      });
      return;
    }

    const breakdown = calculateFeeBreakdown(tournament.entryFeeInr);
    const orderId = `ord_AX${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const hmacNonce = crypto.randomBytes(16).toString('hex');
    const createdAt = new Date().toISOString();

    if (breakdown.isFreeEntry) {
      const referenceId = `free_AX${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const freeTx: PaymentTransaction = {
        id: `tx-${crypto.randomUUID()}`,
        orderId,
        referenceId,
        tournamentId,
        tournamentTitle: tournament.title,
        gameLabel: tournament.gameLabel,
        squadName,
        captainIgn,
        playerUid,
        ageCategory,
        guardianName,
        method: 'free_entry',
        status: 'success',
        breakdown,
        gateway: 'free_pass',
        ownerUid: googleUid || undefined,
        createdAt,
        updatedAt: createdAt,
      };
      transactions.unshift(freeTx);
      registerSquadInUnifiedStore({
        tournament,
        squadName,
        captainIgn,
        playerUid,
        ageCategory,
        googleUid: googleUid || undefined,
        email: googleEmail || undefined,
        deviceId: deviceId || undefined,
      });

      const roomAccess = resolveRegistrationRoomAccess({
        tournamentId,
        squadName,
        verified: true,
      });

      res.json({
        freeEntryConfirmed: true,
        transaction: freeTx,
        ...roomAccess,
      });
      return;
    }

    res.status(403).json({
      error:
        'Paid tournament entry and real-money checkout are disabled in Sandbox Mode. Join Free Entry tournaments instead.',
    });
  });

  app.post('/api/payments/verify', (_req, res) => {
    res.status(403).json({
      error: 'Real-money payment gateway checkout is disabled in Sandbox Mode.',
    });
  });

  app.post('/api/payments/_legacy_verify_disabled', (req, res) => {
    const body = req.body as {
      orderId?: string;
      orderSignature?: string;
      method?: PaymentMethod;
      outcome?: 'success' | 'failed' | 'cancelled' | 'pending';
    };

    const orderId = String(body.orderId || '').trim();
    const order = pendingOrders.get(orderId);
    if (!order) {
      res.status(404).json({ error: 'Order session expired or already processed.' });
      return;
    }

    const expectedSig = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET || SESSION_SECRET)
      .update(`${order.orderId}|${order.breakdown.totalPayableInr}|${order.hmacNonce}`)
      .digest('hex');

    const providedSig = String(body.orderSignature || '');
    const sigMatch =
      providedSig.length === expectedSig.length &&
      crypto.timingSafeEqual(Buffer.from(providedSig), Buffer.from(expectedSig));

    if (!sigMatch) {
      res.status(400).json({ error: 'Invalid payment order signature.' });
      return;
    }

    const method = body.method && VALID_METHODS.has(body.method) ? body.method : 'upi';
    if (!gatewayConfig.enabledMethods[method]) {
      res.status(400).json({ error: `Payment method "${method}" is currently disabled by admin.` });
      return;
    }

    if (hasDuplicateRegistration(transactions, order.tournamentId, order.playerUid, order.squadName)) {
      pendingOrders.delete(orderId);
      res.status(409).json({
        error: 'Duplicate registration prevented during backend verification.',
      });
      return;
    }

    const outcome: PaymentStatus =
      body.outcome === 'failed' || body.outcome === 'cancelled' || body.outcome === 'pending'
        ? body.outcome
        : 'success';

    const tournament = tournaments.find((t) => t.id === order.tournamentId);
    const now = new Date().toISOString();
    const referenceId =
      outcome === 'cancelled'
        ? `can_AX${crypto.randomBytes(4).toString('hex').toUpperCase()}`
        : `pay_RZP_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    const failureReason =
      outcome === 'failed'
        ? 'Gateway authorization failed or bank declined request. No funds were captured.'
        : outcome === 'cancelled'
        ? 'Hosted checkout closed by user before payment completion.'
        : undefined;

    const tx: PaymentTransaction = {
      id: `tx-${crypto.randomUUID()}`,
      orderId: order.orderId,
      referenceId,
      tournamentId: order.tournamentId,
      tournamentTitle: tournament?.title || order.tournamentId,
      gameLabel: tournament?.gameLabel || 'ARENAX',
      squadName: order.squadName,
      captainIgn: order.captainIgn,
      playerUid: order.playerUid,
      ageCategory: order.ageCategory,
      guardianName: order.guardianName,
      method,
      status: outcome,
      breakdown: order.breakdown,
      gateway: gatewayConfig.mode === 'live' ? 'razorpay_live' : 'razorpay_sandbox',
      ownerUid: order.ownerUid,
      createdAt: order.createdAt,
      updatedAt: now,
      failureReason,
    };

    transactions.unshift(tx);
    if (outcome !== 'pending') {
      pendingOrders.delete(orderId);
    }
    if (outcome === 'success' && tournament) {
      registerSquadInUnifiedStore({
        tournament,
        squadName: order.squadName,
        captainIgn: order.captainIgn,
        playerUid: order.playerUid,
        ageCategory: order.ageCategory,
      });
    }

    const roomAccess =
      outcome === 'success'
        ? resolveRegistrationRoomAccess({
            tournamentId: order.tournamentId,
            squadName: order.squadName,
            verified: true,
          })
        : { roomId: '', passcode: '', roomUnlocked: false };

    res.json({
      verified: outcome === 'success',
      transaction: tx,
      registrationConfirmed: outcome === 'success',
      ...roomAccess,
    });
  });

  app.post('/api/payments/retry-status', (req, res) => {
    const txId = String((req.body as { txId?: string }).txId || '').trim();
    const tx = transactions.find((item) => item.id === txId);
    if (!tx) {
      res.status(404).json({ error: 'Transaction not found.' });
      return;
    }
    if (tx.status !== 'pending') {
      const roomAccess =
        tx.status === 'success'
          ? resolveRegistrationRoomAccess({
              tournamentId: tx.tournamentId,
              squadName: tx.squadName,
              verified: true,
            })
          : { roomId: '', passcode: '', roomUnlocked: false };
      res.json({ transaction: tx, registrationConfirmed: tx.status === 'success', ...roomAccess });
      return;
    }

    tx.status = 'success';
    tx.updatedAt = new Date().toISOString();
    pendingOrders.delete(tx.orderId);

    const tournament = tournaments.find((t) => t.id === tx.tournamentId);
    if (tournament) {
      registerSquadInUnifiedStore({
        tournament,
        squadName: tx.squadName,
        captainIgn: tx.captainIgn,
        playerUid: tx.playerUid,
        ageCategory: tx.ageCategory,
      });
    }

    const roomAccess = resolveRegistrationRoomAccess({
      tournamentId: tx.tournamentId,
      squadName: tx.squadName,
      verified: true,
    });

    res.json({
      transaction: tx,
      registrationConfirmed: true,
      ...roomAccess,
    });
  });

  app.get('/api/payments/player', (req, res) => {
    const playerUid = String(req.query.uid || '').trim().toLowerCase();
    const squad = String(req.query.squad || '').trim().toLowerCase();
    const googleUid = String(req.query.googleUid || '').trim();

    const filtered =
      playerUid || squad || googleUid
        ? transactions.filter(
            (tx) =>
              (googleUid && tx.ownerUid === googleUid) ||
              (playerUid && tx.playerUid.toLowerCase() === playerUid) ||
              (squad && tx.squadName.toLowerCase() === squad)
          )
        : transactions;

    const filteredManual =
      playerUid || squad || googleUid
        ? manualPayments.filter(
            (sub) =>
              (googleUid && sub.ownerUid === googleUid) ||
              (playerUid && sub.playerUid.toLowerCase() === playerUid) ||
              (squad && sub.squadName.toLowerCase() === squad)
          )
        : manualPayments;

    res.json({
      transactions: filtered,
      manualSubmissions: filteredManual,
      manualMerchant: toPublicManualMerchantInfo(manualMerchantConfig),
    });
  });

  // ==========================================================
  // MANUAL PAYMENT VERIFICATION (PLAYER UPLOAD & PROOF SUBMIT)
  // ==========================================================
  app.post('/api/payments/manual/upload-proof', (req, res) => {
    const { dataUrl } = req.body as { dataUrl?: string };
    const value = String(dataUrl || '').trim();
    if (!isValidProofImageUrl(value) || !value.startsWith('data:image/')) {
      res.status(400).json({
        error: 'Only valid PNG, JPEG, or WebP payment screenshots under 2MB are accepted.',
      });
      return;
    }
    res.json({ url: value });
  });

  app.get('/api/payments/manual/player', (req, res) => {
    const playerUid = String(req.query.uid || '').trim().toLowerCase();
    const squad = String(req.query.squad || '').trim().toLowerCase();
    const googleUid = String(req.query.googleUid || '').trim();

    const submissions =
      playerUid || squad || googleUid
        ? manualPayments.filter(
            (sub) =>
              (googleUid && sub.ownerUid === googleUid) ||
              (playerUid && sub.playerUid.toLowerCase() === playerUid) ||
              (squad && sub.squadName.toLowerCase() === squad)
          )
        : manualPayments;

    res.json({
      submissions,
      manualMerchant: toPublicManualMerchantInfo(manualMerchantConfig),
    });
  });

  app.post('/api/payments/manual/submit', (_req, res) => {
    res.status(403).json({
      error:
        'Real-money tournament QR payments are disabled in Sandbox Mode. Use the Player Wallet Manual Payment Demo with virtual test credits.',
    });
  });

  app.post('/api/payments/manual/_legacy_submit_disabled', (req, res) => {

    const body = req.body as {
      tournamentId?: string;
      squadName?: string;
      captainIgn?: string;
      playerUid?: string;
      googleUid?: string;
      googleEmail?: string;
      deviceId?: string;
      ageCategory?: 'adult_18_plus' | 'minor_with_consent';
      ageConfirmed?: boolean;
      guardianName?: string;
      policyAccepted?: boolean;
      transactionRef?: string;
      submittedAmountInr?: number;
      proofImageUrl?: string;
    };

    const googleUid = String(body.googleUid || '').trim();
    const googleEmail = String(body.googleEmail || '').trim().toLowerCase();
    const deviceId = String(body.deviceId || '').trim();

    if (deviceId) {
      const bound = deviceBindings.get(deviceId);
      if (bound && googleUid && bound.ownerUid !== googleUid) {
        res.status(409).json({
          error: `Device lock violation: this device is bound to ${bound.emailMasked}.`,
        });
        return;
      }
      if (googleUid) {
        const accountBoundDevice = accountDevices.get(googleUid);
        if (accountBoundDevice && accountBoundDevice !== deviceId) {
          res.status(409).json({
            error: 'This Google account is bound to a different device.',
          });
          return;
        }
      }
    }

    const tournamentId = String(body.tournamentId || '').trim();
    const tournament = tournaments.find((t) => t.id === tournamentId && t.published);
    if (!tournament) {
      res.status(404).json({ error: 'Selected tournament was not found.' });
      return;
    }
    if (isRegistrationClosed(tournament)) {
      res.status(409).json({
        error: 'Registration for this tournament is closed or slots are full.',
      });
      return;
    }

    const squadName = String(body.squadName || '').trim();
    const captainIgn = String(body.captainIgn || '').trim();
    const playerUid = String(body.playerUid || '').trim();
    const ageCategory =
      body.ageCategory === 'minor_with_consent' ? 'minor_with_consent' : 'adult_18_plus';
    const guardianName = body.guardianName ? String(body.guardianName).trim() : undefined;

    const checkoutValidation = validateCheckoutInput({
      squadName,
      captainIgn,
      playerUid,
      ageConfirmed: Boolean(body.ageConfirmed),
      ageCategory,
      guardianName,
      policyAccepted: Boolean(body.policyAccepted),
    });
    if (!checkoutValidation.valid) {
      res.status(400).json({ error: checkoutValidation.error });
      return;
    }

    const breakdown = calculateFeeBreakdown(tournament.entryFeeInr);
    if (breakdown.isFreeEntry) {
      res.status(400).json({ error: 'Free-entry tournaments do not require manual payment.' });
      return;
    }

    if (hasDuplicateRegistration(transactions, tournamentId, playerUid, squadName)) {
      res.status(409).json({
        error:
          'Duplicate registration blocked: this squad or player UID already has an active or pending entry for this tournament.',
      });
      return;
    }

    const manualValidation = validateManualPaymentSubmission({
      transactionRef: String(body.transactionRef || ''),
      submittedAmountInr: Number(body.submittedAmountInr),
      expectedAmountInr: breakdown.totalPayableInr,
      proofImageUrl: String(body.proofImageUrl || ''),
    });
    if (!manualValidation.valid) {
      res.status(400).json({ error: manualValidation.error });
      return;
    }

    const dupCheck = detectDuplicateTransactionReference(
      manualPayments,
      transactions,
      manualValidation.normalizedRef
    );
    if (dupCheck.severity === 'blocking') {
      recordManualAudit({
        submissionId: 'blocked',
        transactionRef: manualValidation.normalizedRef,
        action: 'DUPLICATE_FLAGGED',
        actorName: captainIgn || squadName,
        actorRole: 'player',
        details: `Blocked duplicate UTR ${manualValidation.normalizedRef} on ${tournament.title} (${dupCheck.matches.length} existing match)`,
      });
      res.status(409).json({
        error: `Duplicate transaction reference detected (${manualValidation.normalizedRef}). This UTR is already pending or verified.`,
        duplicateCheck: dupCheck,
      });
      return;
    }

    const now = new Date().toISOString();
    const submissionId = `man-${crypto.randomBytes(4).toString('hex')}`;
    const txId = `tx-${crypto.randomUUID()}`;
    const orderId = `man_ord_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    const tx: PaymentTransaction = {
      id: txId,
      orderId,
      referenceId: manualValidation.normalizedRef,
      tournamentId: tournament.id,
      tournamentTitle: tournament.title,
      gameLabel: tournament.gameLabel,
      squadName,
      captainIgn,
      playerUid,
      ageCategory,
      guardianName,
      method: 'manual_qr',
      status: 'pending',
      breakdown,
      gateway: 'manual_upi',
      ownerUid: googleUid || undefined,
      manualSubmissionId: submissionId,
      manualStatus: 'pending',
      createdAt: now,
      updatedAt: now,
    };

    const submission: ManualPaymentSubmission = {
      id: submissionId,
      transactionId: txId,
      referenceId: manualValidation.normalizedRef,
      transactionRef: String(body.transactionRef || '').trim(),
      normalizedRef: manualValidation.normalizedRef,
      tournamentId: tournament.id,
      tournamentTitle: tournament.title,
      gameLabel: tournament.gameLabel,
      squadName,
      captainIgn,
      playerUid,
      ownerUid: googleUid || undefined,
      expectedAmountInr: breakdown.totalPayableInr,
      submittedAmountInr: Math.round(Number(body.submittedAmountInr)),
      proofImageUrl: String(body.proofImageUrl || '').trim(),
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    };

    transactions.unshift(tx);
    manualPayments.unshift(submission);
    recordManualAudit({
      submissionId: submission.id,
      transactionRef: submission.normalizedRef,
      action: 'SUBMITTED',
      actorName: `${captainIgn} (${squadName})`,
      actorRole: 'player',
      details: `Submitted ₹${submission.submittedAmountInr.toLocaleString('en-IN')} proof for ${tournament.title}${googleEmail ? ` · ${googleEmail}` : ''}`,
    });

    res.status(201).json({
      submission,
      transaction: tx,
      registrationConfirmed: false,
    });
  });

  app.post('/api/payments/refund-request', (req, res) => {
    const { txId, reason, playerUid } = req.body as {
      txId?: string;
      reason?: string;
      playerUid?: string;
    };
    const tx = transactions.find((item) => item.id === String(txId || '').trim());
    if (!tx) {
      res.status(404).json({ error: 'Transaction record not found.' });
      return;
    }
    if (playerUid && tx.playerUid.toLowerCase() !== String(playerUid).trim().toLowerCase()) {
      res.status(403).json({ error: 'Only the registering squad captain can request a refund.' });
      return;
    }
    if (tx.status !== 'success') {
      res.status(400).json({ error: 'Only completed payments are eligible for a refund request.' });
      return;
    }
    if (tx.breakdown.isFreeEntry) {
      res.status(400).json({ error: 'Free entry passes do not have a refundable charge.' });
      return;
    }
    const cleanReason = String(reason || '').trim();
    if (!cleanReason) {
      res.status(400).json({ error: 'Please provide a brief reason for your refund request.' });
      return;
    }

    tx.status = 'refund_requested';
    tx.refundReason = cleanReason;
    tx.refundUpdatedAt = new Date().toISOString();
    tx.updatedAt = tx.refundUpdatedAt;

    res.json({ transaction: tx });
  });

  // ==========================================================
  // ARENAX USER WALLET API ROUTES (INR BALANCE, TOP-UP & PAY)
  // ==========================================================
  app.get('/api/wallet', (req, res) => {
    const uid = String(req.query.uid || '').trim();
    const deviceId = String(req.query.deviceId || '').trim();
    const check = verifyWalletIdentityBinding(uid, deviceId);
    if (!check.ok) {
      res.status(401).json({ error: check.error });
      return;
    }
    const wallet = getOrCreateUserWallet(uid, check.email || '');
    const ledger = walletLedgers.get(uid) || [];
    res.json({ wallet, ledger });
  });

  app.post('/api/wallet/create-topup', (_req, res) => {
    res.status(403).json({
      error:
        'Real-money wallet top-ups are disabled in Sandbox Mode. Submit a simulated deposit request in the Player Wallet instead.',
    });
  });

  app.post('/api/wallet/_legacy_create_topup_disabled', (req, res) => {
    const body = req.body as {
      uid?: string;
      deviceId?: string;
      amountInr?: number;
    };
    const uid = String(body.uid || '').trim();
    const deviceId = String(body.deviceId || '').trim();
    const check = verifyWalletIdentityBinding(uid, deviceId);
    if (!check.ok) {
      res.status(401).json({ error: check.error });
      return;
    }

    const wallet = getOrCreateUserWallet(uid, check.email || '');
    if (wallet.status === 'frozen') {
      res.status(403).json({
        error: 'Your ArenaX Wallet is currently frozen. Top-ups are disabled.',
      });
      return;
    }

    const amountCheck = validateTopUpAmount(Number(body.amountInr));
    if (!amountCheck.valid) {
      res.status(400).json({ error: amountCheck.error });
      return;
    }

    const orderId = `wal_ord_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const hmacNonce = crypto.randomBytes(16).toString('hex');
    const createdAt = new Date().toISOString();

    pendingWalletTopups.set(orderId, {
      orderId,
      uid,
      email: wallet.email,
      amountInr: amountCheck.amount,
      hmacNonce,
      createdAt,
    });

    const orderSignature = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET || SESSION_SECRET)
      .update(`${orderId}|${uid}|${amountCheck.amount}|${hmacNonce}`)
      .digest('hex');

    res.json({
      orderId,
      orderSignature,
      amountInr: amountCheck.amount,
      currency: 'INR',
      upiIntentUri: `upi://pay?pa=arenax.events@okaxis&pn=ArenaX%20Wallet&am=${amountCheck.amount}&cu=INR&tn=${orderId}`,
    });
  });

  app.post('/api/wallet/verify-topup', (_req, res) => {
    res.status(403).json({
      error: 'Real-money wallet top-ups are disabled in Sandbox Mode.',
    });
  });

  app.post('/api/wallet/_legacy_verify_topup_disabled', (req, res) => {
    const body = req.body as {
      orderId?: string;
      orderSignature?: string;
      uid?: string;
      deviceId?: string;
      method?: PaymentMethod;
      outcome?: 'success' | 'failed' | 'cancelled' | 'pending';
    };

    const uid = String(body.uid || '').trim();
    const deviceId = String(body.deviceId || '').trim();
    const check = verifyWalletIdentityBinding(uid, deviceId);
    if (!check.ok) {
      res.status(401).json({ error: check.error });
      return;
    }

    const orderId = String(body.orderId || '').trim();
    const pendingOrder = pendingWalletTopups.get(orderId);
    if (!pendingOrder || pendingOrder.uid !== uid) {
      res.status(404).json({ error: 'Wallet top-up session expired or already processed.' });
      return;
    }

    const expectedSig = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET || SESSION_SECRET)
      .update(`${pendingOrder.orderId}|${pendingOrder.uid}|${pendingOrder.amountInr}|${pendingOrder.hmacNonce}`)
      .digest('hex');
    const providedSig = String(body.orderSignature || '');
    const sigMatch =
      providedSig.length === expectedSig.length &&
      crypto.timingSafeEqual(Buffer.from(providedSig), Buffer.from(expectedSig));
    if (!sigMatch) {
      res.status(400).json({ error: 'Invalid wallet top-up order signature.' });
      return;
    }

    const method = body.method && VALID_METHODS.has(body.method) ? body.method : 'upi';
    if (!gatewayConfig.enabledMethods[method]) {
      res.status(400).json({ error: `Payment method "${method}" is currently disabled.` });
      return;
    }

    const outcome =
      body.outcome === 'failed' || body.outcome === 'cancelled' || body.outcome === 'pending'
        ? body.outcome
        : 'success';
    const ledgerStatus: WalletTransactionStatus =
      outcome === 'success' ? 'completed' : outcome;

    let wallet = getOrCreateUserWallet(uid, check.email || '');
    const beforeBalance = wallet.balanceInr;
    if (outcome === 'success') {
      wallet = applyWalletCredit(wallet, pendingOrder.amountInr, 'topup');
      userWallets.set(uid, wallet);
    }
    if (outcome !== 'pending') {
      pendingWalletTopups.delete(orderId);
    }

    const now = new Date().toISOString();
    const referenceId =
      outcome === 'cancelled'
        ? `wal_CAN_${crypto.randomBytes(4).toString('hex').toUpperCase()}`
        : `wal_RZP_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    const entry: WalletLedgerEntry = {
      id: `wl-${crypto.randomUUID()}`,
      uid,
      type: 'topup',
      amountInr: pendingOrder.amountInr,
      balanceBeforeInr: beforeBalance,
      balanceAfterInr: wallet.balanceInr,
      referenceId,
      orderId,
      method,
      status: ledgerStatus,
      description: `Added ₹${pendingOrder.amountInr.toLocaleString('en-IN')} via ${method.toUpperCase()}`,
      failureReason:
        outcome === 'failed'
          ? 'Gateway authorization declined. Balance unchanged.'
          : outcome === 'cancelled'
          ? 'Top-up checkout cancelled before capture.'
          : undefined,
      createdAt: pendingOrder.createdAt,
      updatedAt: now,
    };
    appendWalletLedgerEntry(uid, entry);

    res.json({
      verified: outcome === 'success',
      wallet,
      entry,
      ledger: walletLedgers.get(uid) || [],
    });
  });

  app.post('/api/wallet/retry-topup', (req, res) => {
    const body = req.body as { uid?: string; deviceId?: string; entryId?: string };
    const uid = String(body.uid || '').trim();
    const deviceId = String(body.deviceId || '').trim();
    const check = verifyWalletIdentityBinding(uid, deviceId);
    if (!check.ok) {
      res.status(401).json({ error: check.error });
      return;
    }

    const list = walletLedgers.get(uid) || [];
    const entry = list.find((e) => e.id === String(body.entryId || '').trim());
    if (!entry) {
      res.status(404).json({ error: 'Wallet ledger entry not found.' });
      return;
    }
    if (entry.status !== 'pending') {
      res.json({
        wallet: getOrCreateUserWallet(uid, check.email || ''),
        entry,
        ledger: list,
      });
      return;
    }

    let wallet = getOrCreateUserWallet(uid, check.email || '');
    const before = wallet.balanceInr;
    wallet = applyWalletCredit(wallet, entry.amountInr, 'topup');
    userWallets.set(uid, wallet);

    entry.status = 'completed';
    entry.balanceBeforeInr = before;
    entry.balanceAfterInr = wallet.balanceInr;
    entry.updatedAt = new Date().toISOString();
    if (entry.orderId) {
      pendingWalletTopups.delete(entry.orderId);
    }

    res.json({ wallet, entry, ledger: list });
  });

  app.post('/api/payments/wallet-pay', (_req, res) => {
    res.status(403).json({
      error: 'Paid tournament entries via wallet are disabled in Sandbox Mode. All tournaments are Free Entry.',
    });
  });

  app.post('/api/payments/_legacy_wallet_pay_disabled', (req, res) => {
    const body = req.body as {
      tournamentId?: string;
      squadName?: string;
      captainIgn?: string;
      playerUid?: string;
      googleUid?: string;
      googleEmail?: string;
      deviceId?: string;
      ageConfirmed?: boolean;
      ageCategory?: 'adult_18_plus' | 'minor_with_consent';
      guardianName?: string;
      policyAccepted?: boolean;
    };

    const googleUid = String(body.googleUid || '').trim();
    const deviceId = String(body.deviceId || '').trim();
    const identityCheck = verifyWalletIdentityBinding(googleUid, deviceId);
    if (!identityCheck.ok) {
      res.status(401).json({ error: identityCheck.error });
      return;
    }

    const tournamentId = String(body.tournamentId || '').trim();
    const tournament = tournaments.find((t) => t.id === tournamentId && t.published);
    if (!tournament) {
      res.status(404).json({ error: 'Selected tournament was not found.' });
      return;
    }
    if (isRegistrationClosed(tournament)) {
      res.status(409).json({
        error: 'Registration for this tournament is closed or slots are full.',
      });
      return;
    }

    const squadName = String(body.squadName || '').trim();
    const captainIgn = String(body.captainIgn || '').trim();
    const playerUid = String(body.playerUid || '').trim();
    const ageCategory =
      body.ageCategory === 'minor_with_consent' ? 'minor_with_consent' : 'adult_18_plus';
    const guardianName = body.guardianName ? String(body.guardianName).trim() : undefined;

    const validation = validateCheckoutInput({
      squadName,
      captainIgn,
      playerUid,
      ageConfirmed: Boolean(body.ageConfirmed),
      ageCategory,
      guardianName,
      policyAccepted: Boolean(body.policyAccepted),
    });
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    if (hasDuplicateRegistration(transactions, tournamentId, playerUid, squadName)) {
      res.status(409).json({
        error:
          'Duplicate registration blocked: this squad or player UID already has an active or pending entry for this tournament.',
      });
      return;
    }

    const breakdown = calculateFeeBreakdown(tournament.entryFeeInr);
    if (breakdown.isFreeEntry) {
      res.status(400).json({ error: 'Free tournaments do not require wallet payment.' });
      return;
    }

    let wallet = getOrCreateUserWallet(googleUid, identityCheck.email || body.googleEmail || '');
    const debitCheck = canDebitWallet(wallet.balanceInr, breakdown.totalPayableInr, wallet.status);
    if (!debitCheck.allowed) {
      res.status(402).json({
        error: debitCheck.error,
        shortfallInr: debitCheck.shortfallInr,
        balanceInr: wallet.balanceInr,
      });
      return;
    }

    const beforeBalance = wallet.balanceInr;
    wallet = applyWalletDebit(wallet, breakdown.totalPayableInr);
    userWallets.set(googleUid, wallet);

    const now = new Date().toISOString();
    const orderId = `wal_pay_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const referenceId = `pay_WAL_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    const tx: PaymentTransaction = {
      id: `tx-${crypto.randomUUID()}`,
      orderId,
      referenceId,
      tournamentId,
      tournamentTitle: tournament.title,
      gameLabel: tournament.gameLabel,
      squadName,
      captainIgn,
      playerUid,
      ageCategory,
      guardianName,
      method: 'wallet',
      status: 'success',
      breakdown,
      gateway: 'arenax_wallet',
      ownerUid: googleUid,
      createdAt: now,
      updatedAt: now,
    };
    transactions.unshift(tx);

    const ledgerEntry: WalletLedgerEntry = {
      id: `wl-${crypto.randomUUID()}`,
      uid: googleUid,
      type: 'tournament_debit',
      amountInr: breakdown.totalPayableInr,
      balanceBeforeInr: beforeBalance,
      balanceAfterInr: wallet.balanceInr,
      referenceId,
      orderId,
      tournamentId,
      tournamentTitle: tournament.title,
      method: 'wallet',
      status: 'completed',
      description: `Entry Pass · ${tournament.title} (${squadName})`,
      createdAt: now,
      updatedAt: now,
    };
    appendWalletLedgerEntry(googleUid, ledgerEntry);

    registerSquadInUnifiedStore({
      tournament,
      squadName,
      captainIgn,
      playerUid,
      ageCategory,
      googleUid,
      email: identityCheck.email || body.googleEmail || undefined,
      deviceId,
    });

    const roomAccess = resolveRegistrationRoomAccess({
      tournamentId,
      squadName,
      verified: true,
    });

    res.json({
      verified: true,
      registrationConfirmed: true,
      transaction: tx,
      wallet,
      ledger: walletLedgers.get(googleUid) || [],
      ...roomAccess,
    });
  });

  // ==========================================================
  // ADMIN AUTHENTICATION (RBAC + 2FA + FIREBASE EMAIL SUPPORT)
  // ==========================================================
  app.get('/api/admin/status', (_req, res) => {
    const envConfigured = Boolean(getEnvAdminPasscode());
    const claimed = Boolean(claimedAdminCredential);
    res.json({
      configured: envConfigured || claimed,
      requiresSetup: !envConfigured && !claimed,
      requireTwoFactor: adminSettings.requireTwoFactor,
    });
  });

  app.post('/api/admin/bootstrap', (req, res) => {
    if (getEnvAdminPasscode() || claimedAdminCredential) {
      res.status(403).json({ error: 'Administrator passcode is already configured.' });
      return;
    }
    const body = req.body as {
      passcode?: string;
      adultConfirmed?: boolean;
      email?: string;
      role?: AdminRole;
    };
    const passcode = String(body.passcode || '');
    if (!body.adultConfirmed) {
      res.status(400).json({
        error: 'An eligible adult (18+) or verified business account representative must confirm eligibility.',
      });
      return;
    }
    if (passcode.trim().length < 6) {
      res.status(400).json({ error: 'Admin passcode must be at least 6 characters.' });
      return;
    }

    claimedAdminCredential = hashPassword(passcode);
    const email = String(body.email || 'anwarjamal311280@gmail.com').trim();
    const role: AdminRole =
      body.role === 'tournament_manager' || body.role === 'moderator'
        ? body.role
        : 'super_admin';

    const otp = String(crypto.randomInt(100000, 999999));
    const challengeId = `2fa-${crypto.randomBytes(6).toString('hex')}`;
    const staffEntry = adminSettings.staffRoster.find((s) => s.role === role);

    pending2faChallenges.set(challengeId, {
      challengeId,
      otp,
      user: {
        id: staffEntry?.id || 'admin-1',
        name: staffEntry?.name || 'ArenaX Super Admin',
        email,
        role,
        adultAttested: true,
      },
      expiresAt: Date.now() + 5 * 60 * 1000,
    });

    res.json({
      requiresTwoFactor: true,
      challengeId,
      sandboxOtpHint: otp,
      configured: true,
    });
  });

  app.post('/api/admin/auth/challenge', (req, res) => {
    const body = req.body as {
      passcode?: string;
      email?: string;
      role?: AdminRole;
    };
    const passcode = String(body.passcode || '');
    const envPass = getEnvAdminPasscode();

    let valid = false;
    if (envPass) {
      const a = Buffer.from(passcode);
      const b = Buffer.from(envPass);
      valid = a.length === b.length && crypto.timingSafeEqual(a, b);
    } else if (claimedAdminCredential) {
      valid = verifyPassword(passcode, claimedAdminCredential);
    } else {
      res.status(400).json({ error: 'First-run admin setup required before login.' });
      return;
    }

    if (!valid) {
      res.status(401).json({ error: 'Invalid administrator passcode.' });
      return;
    }

    const role: AdminRole =
      body.role === 'tournament_manager' || body.role === 'moderator'
        ? body.role
        : 'super_admin';
    const staffEntry = adminSettings.staffRoster.find((s) => s.role === role);
    const email = String(body.email || staffEntry?.email || 'anwarjamal311280@gmail.com').trim();

    if (!adminSettings.requireTwoFactor) {
      const sessionUser: AdminSessionUser = {
        id: staffEntry?.id || 'admin-1',
        name: staffEntry?.name || 'ArenaX Staff',
        email,
        role,
        twoFactorVerified: true,
        adultAttested: true,
      };
      recordAudit(sessionUser, 'ADMIN_LOGIN', '/admin', `Signed in as ${role}`);
      res.json({ requiresTwoFactor: false, token: signAdminToken(sessionUser), user: sessionUser });
      return;
    }

    const otp = String(crypto.randomInt(100000, 999999));
    const challengeId = `2fa-${crypto.randomBytes(6).toString('hex')}`;
    pending2faChallenges.set(challengeId, {
      challengeId,
      otp,
      user: {
        id: staffEntry?.id || 'admin-1',
        name: staffEntry?.name || 'ArenaX Staff',
        email,
        role,
        adultAttested: true,
      },
      expiresAt: Date.now() + 5 * 60 * 1000,
    });

    res.json({
      requiresTwoFactor: true,
      challengeId,
      sandboxOtpHint: otp,
    });
  });

  app.post('/api/admin/auth/verify-2fa', (req, res) => {
    const body = req.body as { challengeId?: string; code?: string };
    const challengeId = String(body.challengeId || '').trim();
    const code = String(body.code || '').trim();

    const challenge = pending2faChallenges.get(challengeId);
    if (!challenge || challenge.expiresAt < Date.now()) {
      pending2faChallenges.delete(challengeId);
      res.status(401).json({ error: '2FA challenge expired. Please sign in again.' });
      return;
    }

    const a = Buffer.from(code);
    const b = Buffer.from(challenge.otp);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(401).json({ error: 'Incorrect 6-digit 2FA verification code.' });
      return;
    }

    pending2faChallenges.delete(challengeId);
    const sessionUser: AdminSessionUser = {
      ...challenge.user,
      twoFactorVerified: true,
    };
    const token = signAdminToken(sessionUser);
    recordAudit(sessionUser, 'ADMIN_2FA_VERIFIED', '/admin', `Verified 2FA (${sessionUser.role})`);
    res.json({ token, user: sessionUser });
  });

  app.post('/api/admin/auth/logout', requireAdminRole(), (req: AuthedRequest, res) => {
    if (req.adminToken) {
      revokedTokens.add(req.adminToken);
    }
    if (req.adminUser) {
      recordAudit(req.adminUser, 'ADMIN_LOGOUT', '/admin/login', 'Ended admin session');
    }
    res.json({ ok: true });
  });

  // ==========================================================
  // ADMIN DASHBOARD SNAPSHOT (ALL SECTIONS)
  // ==========================================================
  app.get('/api/admin/dashboard', requireAdminRole('view_overview'), (req: AuthedRequest, res) => {
    const user = req.adminUser!;
    const completedTxs = transactions.filter((t) => t.status === 'success');
    const pendingTxs = transactions.filter((t) => t.status === 'pending');
    const totalRevenueInr = completedTxs.reduce(
      (sum, t) => sum + t.breakdown.totalPayableInr,
      0
    );
    const totalRegistrations = tournaments.reduce((sum, t) => sum + t.registeredSlots, 0);

    const canViewFinancials = hasPermission(user.role, 'manage_payments');

    const gameMap = new Map<string, { game: string; tournaments: number; registrations: number }>();
    for (const t of tournaments) {
      const current = gameMap.get(t.gameId) || {
        game: t.gameId.toUpperCase(),
        tournaments: 0,
        registrations: 0,
      };
      current.tournaments += 1;
      current.registrations += t.registeredSlots;
      gameMap.set(t.gameId, current);
    }

    const dayLabels: string[] = [];
    const now = new Date();
    for (let offset = 5; offset >= 0; offset -= 1) {
      const d = new Date(now);
      d.setDate(now.getDate() - offset);
      dayLabels.push(d.toLocaleDateString('en-US', { month: 'short', day: '2-digit' }));
    }
    const dailySeries = dayLabels.map((label, idx) => {
      const isToday = idx === dayLabels.length - 1;
      return {
        label,
        registrations: isToday ? totalRegistrations : 0,
        revenueInr: isToday ? totalRevenueInr : 0,
      };
    });

    res.json({
      user,
      kpis: {
        totalPlayers: players.length,
        totalTournaments: tournaments.length,
        activeTournaments: tournaments.filter((t) => t.status === 'live').length,
        upcomingTournaments: tournaments.filter((t) => t.status === 'upcoming').length,
        upcomingMatches: matches.filter((m) => m.status === 'upcoming').length,
        completedTournaments: tournaments.filter((t) => t.status === 'completed').length,
        completedMatches: matches.filter((m) => m.status === 'completed').length,
        pendingApprovals:
          players.filter((p) => p.verificationStatus === 'pending' || !p.registrationApproved).length +
          sandboxRequests.filter((r) => r.status === 'pending').length,
        totalRegistrations,
        totalRevenueInr: canViewFinancials ? totalRevenueInr : 0,
        pendingPayments: canViewFinancials
          ? sandboxRequests.filter((r) => r.status === 'pending').length + pendingTxs.length
          : 0,
        sandboxPendingDeposits: canViewFinancials
          ? sandboxRequests.filter((r) => r.kind === 'deposit' && r.status === 'pending').length
          : 0,
        sandboxPendingWithdrawals: canViewFinancials
          ? sandboxRequests.filter((r) => r.kind === 'withdrawal' && r.status === 'pending').length
          : 0,
        openReports: reports.filter((r) => r.status === 'open' || r.status === 'under_review').length,
      },
      analytics: {
        dailySeries,
        gameBreakdown: Array.from(gameMap.values()),
      },
      tournaments,
      matches,
      scoringRules,
      scoreAuditHistory,
      leaderboardPublications,
      players,
      teams,
      transactions: canViewFinancials ? transactions : [],
      gatewayConfig: canViewFinancials ? gatewayConfig : null,
      manualMerchantConfig: canViewFinancials ? manualMerchantConfig : null,
      manualPayments: canViewFinancials ? manualPayments : [],
      manualVerificationLogs: canViewFinancials ? manualVerificationLogs : [],
      reports,
      announcements,
      website: websiteSettings,
      settings: adminSettings,
      auditLogs,
    });
  });

  // ==========================================================
  // TOURNAMENT MANAGEMENT (CREATE, EDIT, DUPLICATE, CANCEL, DELETE)
  // ==========================================================
  app.post(
    '/api/admin/tournaments',
    requireAdminRole('manage_tournaments'),
    (req: AuthedRequest, res) => {
      const body = req.body as Partial<AdminTournament>;
      const requestedFee = Math.max(0, Math.round(Number(body.entryFeeInr || 0)));
      if (requestedFee > 0) {
        res.status(400).json({
          error: 'Paid tournament entry fees are disabled in Sandbox Mode. Set entry fee to ₹0 (Free Entry).',
        });
        return;
      }
      const check = validateTournamentInput({
        title: String(body.title || ''),
        maxSlots: Number(body.maxSlots || 0),
        maxPlayers: Number(body.maxPlayers || 0),
        entryFeeInr: 0,
        matchDateTimeIst: String(body.matchDateTimeIst || ''),
        sponsorReward: String(body.sponsorReward || ''),
      });
      if (!check.valid) {
        res.status(400).json({ error: check.error });
        return;
      }

      const id =
        String(body.title || '')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 42) +
        '-' +
        crypto.randomBytes(2).toString('hex');

      const now = new Date().toISOString();
      const gameId = 'free-fire-max';
      const format = body.format || 'Squad';
      const published = Boolean(body.published);
      const status = published
        ? body.status === 'live'
          ? 'live'
          : 'upcoming'
        : 'draft';

      const created: AdminTournament = {
        id,
        title: String(body.title).trim(),
        description: String(
          body.description || `${String(body.title).trim()} — Official Free Fire MAX ArenaX bracket.`
        ).trim(),
        gameId,
        gameLabel: `FREE FIRE MAX · ${format.toUpperCase()}`,
        format,
        mapOrFormat: String(body.mapOrFormat || 'Bermuda + Purgatory').trim(),
        matchMode: String(body.matchMode || `${format} Competitive`).trim(),
        status,
        published,
        featured: Boolean(body.featured),
        bannerUrl: String(body.bannerUrl || '/src/assets/images/game_freefire_max_1796130387529.jpg'),
        registrationOpensAt: String(body.registrationOpensAt || now.slice(0, 16)),
        registrationClosesAt: String(body.registrationClosesAt || now.slice(0, 16)),
        matchDateTimeIst: String(body.matchDateTimeIst).trim(),
        scheduleLabel: String(body.matchDateTimeIst).trim(),
        entryFeeInr: Math.max(0, Math.round(Number(body.entryFeeInr || 0))),
        sponsorReward: String(body.sponsorReward).trim(),
        rulesText: String(body.rulesText || 'Standard ArenaX Fair Play rules apply.').trim(),
        eligibilityText: String(
          body.eligibilityText || '18+ or ages 13–17 with verified parent/guardian consent.'
        ).trim(),
        maxPlayers: Math.round(Number(body.maxPlayers)),
        maxSlots: Math.round(Number(body.maxSlots)),
        registeredSlots: 0,
        slotUnit: format === 'Solo' ? 'Players' : format === 'Duo' ? 'Duos' : 'Squads',
        autoCloseOnFull: body.autoCloseOnFull !== false,
        createdAt: now,
        updatedAt: now,
      };

      tournaments.unshift(created);
      if (created.published && created.status !== 'draft') {
        pushTickerBroadcast(
          buildTournamentStatusBroadcast({
            tournamentId: created.id,
            tournamentTitle: created.title,
            statusLabel: created.status === 'live' ? 'LIVE NOW' : 'NEW BRACKET',
            detail:
              created.entryFeeInr === 0
                ? 'Free Entry (₹0) Open'
                : `₹${created.entryFeeInr} Event Pass · ${created.matchDateTimeIst}`,
          })
        );
      }
      recordAudit(
        req.adminUser!,
        published ? 'PUBLISH_TOURNAMENT' : 'CREATE_DRAFT_TOURNAMENT',
        created.title,
        `Fee ₹${created.entryFeeInr} · ${created.maxSlots} slots`
      );
      res.status(201).json({ tournament: created });
    }
  );

  app.patch(
    '/api/admin/tournaments/:id',
    requireAdminRole('manage_tournaments'),
    (req: AuthedRequest, res) => {
      const idx = tournaments.findIndex((t) => t.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Tournament not found.' });
        return;
      }
      const existing = tournaments[idx];
      const body = req.body as Partial<AdminTournament>;

      const nextTitle = body.title !== undefined ? String(body.title).trim() : existing.title;
      const nextMaxSlots =
        body.maxSlots !== undefined ? Math.round(Number(body.maxSlots)) : existing.maxSlots;
      const nextMaxPlayers =
        body.maxPlayers !== undefined ? Math.round(Number(body.maxPlayers)) : existing.maxPlayers;
      const nextFee =
        body.entryFeeInr !== undefined
          ? Math.max(0, Math.round(Number(body.entryFeeInr)))
          : existing.entryFeeInr;
      if (nextFee > 0) {
        res.status(400).json({
          error: 'Paid tournament entry fees are disabled in Sandbox Mode. Keep entry fee at ₹0 (Free Entry).',
        });
        return;
      }
      const nextDateIst =
        body.matchDateTimeIst !== undefined
          ? String(body.matchDateTimeIst).trim()
          : existing.matchDateTimeIst;
      const nextSponsor =
        body.sponsorReward !== undefined
          ? String(body.sponsorReward).trim()
          : existing.sponsorReward;

      const check = validateTournamentInput({
        title: nextTitle,
        maxSlots: nextMaxSlots,
        maxPlayers: nextMaxPlayers,
        entryFeeInr: nextFee,
        matchDateTimeIst: nextDateIst,
        sponsorReward: nextSponsor,
      });
      if (!check.valid) {
        res.status(400).json({ error: check.error });
        return;
      }

      const published = body.published !== undefined ? Boolean(body.published) : existing.published;
      const status = body.status || (published && existing.status === 'draft' ? 'upcoming' : existing.status);

      const updated: AdminTournament = {
        ...existing,
        ...body,
        title: nextTitle,
        maxSlots: nextMaxSlots,
        maxPlayers: nextMaxPlayers,
        entryFeeInr: nextFee,
        matchDateTimeIst: nextDateIst,
        scheduleLabel: nextDateIst,
        sponsorReward: nextSponsor,
        published,
        status,
        gameLabel: `${(body.gameId || existing.gameId).toUpperCase()} · ${(body.format || existing.format).toUpperCase()}`,
        updatedAt: new Date().toISOString(),
      };
      tournaments[idx] = updated;
      if (updated.published && updated.status === 'completed') {
        const top = syncPublishedTournamentRankings(updated.id)[0];
        pushTickerBroadcast(
          buildWinnerDeclaredBroadcast({
            tournamentId: updated.id,
            tournamentTitle: updated.title,
            winnerSquad: top?.teamName,
          })
        );
      } else if (updated.published && updated.status === 'live' && existing.status !== 'live') {
        pushTickerBroadcast(
          buildTournamentStatusBroadcast({
            tournamentId: updated.id,
            tournamentTitle: updated.title,
            statusLabel: 'LIVE CHECK-IN',
            detail: `${updated.registeredSlots}/${updated.maxSlots} ${updated.slotUnit || 'Teams'} Ready`,
          })
        );
      }
      recordAudit(req.adminUser!, 'UPDATE_TOURNAMENT', updated.title, `Status: ${updated.status}`);
      res.json({ tournament: updated });
    }
  );

  app.post(
    '/api/admin/tournaments/:id/duplicate',
    requireAdminRole('manage_tournaments'),
    (req: AuthedRequest, res) => {
      const src = tournaments.find((t) => t.id === req.params.id);
      if (!src) {
        res.status(404).json({ error: 'Tournament not found.' });
        return;
      }
      const now = new Date().toISOString();
      const copy: AdminTournament = {
        ...structuredClone(src),
        id: `${src.id.slice(0, 32)}-copy-${crypto.randomBytes(2).toString('hex')}`,
        title: `${src.title} (Copy)`,
        status: 'draft',
        published: false,
        featured: false,
        isHeroMajor: false,
        registeredSlots: 0,
        createdAt: now,
        updatedAt: now,
      };
      tournaments.unshift(copy);
      recordAudit(req.adminUser!, 'DUPLICATE_TOURNAMENT', copy.title, `Cloned from ${src.title}`);
      res.status(201).json({ tournament: copy });
    }
  );

  app.post(
    '/api/admin/tournaments/:id/cancel',
    requireAdminRole('manage_tournaments'),
    (req: AuthedRequest, res) => {
      const target = tournaments.find((t) => t.id === req.params.id);
      if (!target) {
        res.status(404).json({ error: 'Tournament not found.' });
        return;
      }
      target.status = 'cancelled';
      target.updatedAt = new Date().toISOString();
      pushTickerBroadcast(
        buildTournamentStatusBroadcast({
          tournamentId: target.id,
          tournamentTitle: target.title,
          statusLabel: 'CANCELLED',
          detail: 'Bracket Cancelled · Refunds Automated',
        })
      );
      recordAudit(req.adminUser!, 'CANCEL_TOURNAMENT', target.title, 'Marked cancelled');
      res.json({ tournament: target });
    }
  );

  app.post(
    '/api/admin/tournaments/reset',
    requireAdminRole('delete_tournament'),
    (req: AuthedRequest, res) => {
      const next = resetTournamentCollections({
        tournaments,
        matches,
        scoreAuditHistory,
        leaderboardPublications,
        tickerBroadcasts,
        websiteSettings,
      });
      tournaments = next.tournaments;
      matches = next.matches;
      scoreAuditHistory = next.scoreAuditHistory;
      leaderboardPublications = next.leaderboardPublications;
      tickerBroadcasts = next.tickerBroadcasts;
      websiteSettings = {
        ...next.websiteSettings,
        updatedAt: new Date().toISOString(),
      };

      broadcastTickerSnapshot();
      recordAudit(
        req.adminUser!,
        'RESET_ALL_TOURNAMENTS',
        'All Tournaments',
        `Cleared ${next.counts.tournamentsCleared} tournaments, ${next.counts.matchesCleared} matches, and ${next.counts.leaderboardCleared} leaderboard records`
      );
      persistentStore.flushNow();
      res.json({ reset: true, counts: next.counts });
    }
  );

  app.delete(
    '/api/admin/tournaments/:id',
    requireAdminRole('delete_tournament'),
    (req: AuthedRequest, res) => {
      const idx = tournaments.findIndex((t) => t.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Tournament not found.' });
        return;
      }
      const [removed] = tournaments.splice(idx, 1);
      const cleaned = removeTournamentReferences(removed.id, {
        matches,
        leaderboardPublications,
        tickerBroadcasts,
        websiteSettings,
      });
      matches = cleaned.matches;
      leaderboardPublications = cleaned.leaderboardPublications;
      tickerBroadcasts = cleaned.tickerBroadcasts;
      websiteSettings = cleaned.websiteSettings;
      broadcastTickerSnapshot();
      recordAudit(req.adminUser!, 'DELETE_TOURNAMENT', removed.title, `Deleted ID ${removed.id}`);
      persistentStore.flushNow();
      res.json({ deletedId: removed.id });
    }
  );

  // ==========================================================
  // MATCH MANAGEMENT & BRACKET GENERATOR
  // ==========================================================
  app.post(
    '/api/admin/matches/generate-bracket',
    requireAdminRole('manage_matches'),
    (req: AuthedRequest, res) => {
      const { tournamentId, groupCount } = req.body as {
        tournamentId?: string;
        groupCount?: number;
      };
      const tournament = tournaments.find((t) => t.id === String(tournamentId || ''));
      if (!tournament) {
        res.status(404).json({ error: 'Tournament not found.' });
        return;
      }
      const tournamentTeams = teams.filter(
        (t) => t.tournamentId === tournament.id && t.status !== 'rejected' && t.status !== 'suspended'
      );
      const roster =
        tournamentTeams.length > 0
          ? tournamentTeams.map((t) => ({ id: t.id, name: t.name }))
          : [
              { id: 'seed-1', name: 'TEAM VANGUARD' },
              { id: 'seed-2', name: 'CYBER DRIFT' },
              { id: 'seed-3', name: 'ORBITAL SQUAD' },
              { id: 'seed-4', name: 'SOLAR ECLIPSE' },
            ];

      const generated = generateBracketMatches({
        tournamentId: tournament.id,
        tournamentTitle: tournament.title,
        format: tournament.format,
        groupCount: Number(groupCount || 2),
        teams: roster,
        matchDateTimeIst: tournament.matchDateTimeIst,
      });

      matches = [...generated, ...matches.filter((m) => m.tournamentId !== tournament.id)];
      pushTickerBroadcast(
        buildTournamentStatusBroadcast({
          tournamentId: tournament.id,
          tournamentTitle: tournament.title,
          statusLabel: 'BRACKET READY',
          detail: `${generated.length} Match Groups Generated`,
        })
      );
      recordAudit(
        req.adminUser!,
        'GENERATE_BRACKET',
        tournament.title,
        `Generated ${generated.length} bracket groups`
      );
      res.json({ matches: generated });
    }
  );

  app.post(
    '/api/admin/matches',
    requireAdminRole('manage_matches'),
    (req: AuthedRequest, res) => {
      const body = req.body as Partial<MatchItem>;
      const tournament = tournaments.find((t) => t.id === body.tournamentId);
      if (!tournament) {
        res.status(404).json({ error: 'Valid tournament is required for match creation.' });
        return;
      }
      const newMatch: MatchItem = {
        id: `m-${crypto.randomBytes(4).toString('hex')}`,
        tournamentId: tournament.id,
        tournamentTitle: tournament.title,
        format: tournament.format,
        roundNumber: Number(body.roundNumber || 1),
        roundName: String(body.roundName || 'Round 1').trim(),
        groupName: String(body.groupName || 'Group A').trim(),
        bracketSlot: String(body.bracketSlot || `${body.groupName || 'Group A'} · Match`).trim(),
        matchDateTimeIst: String(body.matchDateTimeIst || tournament.matchDateTimeIst).trim(),
        status: body.status || 'upcoming',
        roomId: String(body.roomId || `AX-${Math.floor(100000 + Math.random() * 899999)}`).trim(),
        passcode: String(body.passcode || `${Math.floor(1000 + Math.random() * 8999)}`).trim(),
        roomReleaseScheduledAt: String(
          body.roomReleaseScheduledAt || '15 mins prior to lobby lock (IST)'
        ).trim(),
        roomReleaseAtIso: body.roomReleaseAtIso ? String(body.roomReleaseAtIso).trim() : undefined,
        roomReleased: Boolean(body.roomReleased),
        verifiedParticipantsOnly: body.verifiedParticipantsOnly !== false,
        teamScores: Array.isArray(body.teamScores) ? body.teamScores : [],
        updatedAt: new Date().toISOString(),
      };
      matches.unshift(newMatch);
      if (newMatch.roomReleased) {
        pushTickerBroadcast(
          buildLobbyCodeBroadcast({
            matchId: newMatch.id,
            roomId: newMatch.roomId,
            tournamentId: tournament.id,
            tournamentTitle: tournament.title,
            roundName: newMatch.roundName,
          })
        );
      } else {
        pushTickerBroadcast(
          buildMatchStatusBroadcast({
            matchId: newMatch.id,
            roomId: newMatch.roomId,
            status: newMatch.status,
            tournamentId: tournament.id,
            tournamentTitle: tournament.title,
            roundName: newMatch.roundName,
          })
        );
      }
      recordAudit(
        req.adminUser!,
        'CREATE_MATCH',
        `${tournament.title} · ${newMatch.roundName}`,
        `Group ${newMatch.groupName}`
      );
      res.status(201).json({ match: newMatch });
    }
  );

  app.patch(
    '/api/admin/matches/:id',
    requireAdminRole('manage_matches'),
    (req: AuthedRequest, res) => {
      const idx = matches.findIndex((m) => m.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      const existing = matches[idx];
      const body = req.body as Partial<MatchItem> & { scoreAuditReason?: string };

      let updatedScores = existing.teamScores;
      if (Array.isArray(body.teamScores)) {
        updatedScores = body.teamScores.map((s) => {
          const calc = computeTeamMatchTotal(s.kills, s.placementRank, s.penaltyPts, scoringRules);
          const prev = existing.teamScores.find((e) => e.teamName === s.teamName);
          if (prev && prev.totalPts !== calc.totalPts) {
            scoreAuditHistory.unshift({
              id: `sa-${crypto.randomBytes(3).toString('hex')}`,
              tournamentId: existing.tournamentId,
              tournamentTitle: existing.tournamentTitle,
              matchId: existing.id,
              teamName: s.teamName,
              previousTotal: prev.totalPts,
              newTotal: calc.totalPts,
              reason: body.scoreAuditReason || 'Match score entry updated',
              actorName: req.adminUser!.name,
              actorRole: req.adminUser!.role,
              timestamp: new Date().toISOString(),
            });
          }
          return {
            ...s,
            placementPts: calc.placementPts,
            totalPts: calc.totalPts,
          };
        });
      }

      const updated: MatchItem = {
        ...existing,
        ...body,
        teamScores: updatedScores,
        updatedAt: new Date().toISOString(),
      };
      matches[idx] = updated;

      if (updated.roomReleased && (!existing.roomReleased || updated.roomId !== existing.roomId)) {
        pushTickerBroadcast(
          buildLobbyCodeBroadcast({
            matchId: updated.id,
            roomId: updated.roomId,
            tournamentId: updated.tournamentId,
            tournamentTitle: updated.tournamentTitle,
            roundName: updated.roundName,
          })
        );
      } else if (updated.status === 'completed') {
        const matchWinner =
          updated.winnerName ||
          [...updated.teamScores].sort((a, b) => b.totalPts - a.totalPts)[0]?.teamName;
        if (matchWinner) {
          pushTickerBroadcast(
            buildWinnerDeclaredBroadcast({
              tournamentId: updated.tournamentId,
              tournamentTitle: updated.tournamentTitle,
              winnerSquad: matchWinner,
              matchId: updated.id,
            })
          );
        } else {
          pushTickerBroadcast(
            buildMatchStatusBroadcast({
              matchId: updated.id,
              roomId: updated.roomId,
              status: 'completed',
              tournamentId: updated.tournamentId,
              tournamentTitle: updated.tournamentTitle,
              roundName: updated.roundName,
            })
          );
        }
      } else if (updated.status !== existing.status) {
        pushTickerBroadcast(
          buildMatchStatusBroadcast({
            matchId: updated.id,
            roomId: updated.roomId,
            status: updated.status,
            tournamentId: updated.tournamentId,
            tournamentTitle: updated.tournamentTitle,
            roundName: updated.roundName,
          })
        );
      }

      recordAudit(
        req.adminUser!,
        'UPDATE_MATCH',
        `${updated.tournamentTitle} · ${updated.roundName}`,
        `Status: ${updated.status} · Room released: ${updated.roomReleased}`
      );
      res.json({ match: updated });
    }
  );

  app.post(
    '/api/admin/matches/:id/winner',
    requireAdminRole('manage_matches'),
    (req: AuthedRequest, res) => {
      const idx = matches.findIndex((m) => m.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      const existing = matches[idx];
      const tournament = tournaments.find((t) => t.id === existing.tournamentId);
      const format = resolveMatchFormat(existing, tournament);

      const body = req.body as {
        winnerId?: string;
        winnerName?: string;
        runnerUpId?: string;
        runnerUpName?: string;
        winnerKills?: number | string;
        scoreline?: string;
        completeTournament?: boolean;
      };

      const parsedKills =
        body.winnerKills !== undefined && body.winnerKills !== ''
          ? Number(body.winnerKills)
          : undefined;

      const result = applyMatchWinnerSelection({
        match: existing,
        format,
        winnerId: body.winnerId,
        winnerName: String(body.winnerName || ''),
        runnerUpId: body.runnerUpId,
        runnerUpName: body.runnerUpName ? String(body.runnerUpName) : undefined,
        winnerKills: parsedKills,
        scoreline: body.scoreline ? String(body.scoreline) : undefined,
        actorName: req.adminUser!.name,
        scoringRules,
        matchMode: tournament?.matchMode,
        mapOrFormat: tournament?.mapOrFormat,
      });

      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }

      matches[idx] = result.updatedMatch;

      for (const change of result.scoreChanges) {
        scoreAuditHistory.unshift({
          id: `sa-${crypto.randomBytes(3).toString('hex')}`,
          tournamentId: existing.tournamentId,
          tournamentTitle: existing.tournamentTitle,
          matchId: existing.id,
          teamName: change.teamName,
          previousTotal: change.previousTotal,
          newTotal: change.newTotal,
          reason: `Format-based match winner declared (${format})`,
          actorName: req.adminUser!.name,
          actorRole: req.adminUser!.role,
          timestamp: result.updatedMatch.updatedAt,
        });
      }

      if (Boolean(body.completeTournament) && tournament) {
        tournament.status = 'completed';
        tournament.published = true;
        tournament.winnerSquad = result.updatedMatch.winnerName;
        tournament.updatedAt = result.updatedMatch.updatedAt;

        const existingPub = leaderboardPublications.find((p) => p.tournamentId === tournament.id);
        if (existingPub) {
          existingPub.published = true;
          existingPub.updatedAt = result.updatedMatch.updatedAt;
          existingPub.updatedBy = req.adminUser!.name;
        } else {
          leaderboardPublications.unshift({
            tournamentId: tournament.id,
            tournamentTitle: tournament.title,
            published: true,
            resultScreenshotUrl: tournament.bannerUrl,
            updatedAt: result.updatedMatch.updatedAt,
            updatedBy: req.adminUser!.name,
          });
        }
      }

      pushTickerBroadcast(
        buildWinnerDeclaredBroadcast({
          tournamentId: result.updatedMatch.tournamentId,
          tournamentTitle: result.updatedMatch.tournamentTitle,
          winnerSquad: result.updatedMatch.winnerName,
          matchId: result.updatedMatch.id,
        })
      );

      recordAudit(
        req.adminUser!,
        'DECLARE_MATCH_WINNER',
        `${result.updatedMatch.tournamentTitle} · ${result.updatedMatch.roundName}`,
        `Format: ${format} · Winner: ${result.updatedMatch.winnerName}${
          result.updatedMatch.runnerUpName ? ` · Runner-Up: ${result.updatedMatch.runnerUpName}` : ''
        }${result.updatedMatch.winnerScoreline ? ` · ${result.updatedMatch.winnerScoreline}` : ''}`
      );

      res.json({
        match: result.updatedMatch,
        tournament: tournament || null,
      });
    }
  );

  app.delete(
    '/api/admin/matches/:id/winner',
    requireAdminRole('manage_matches'),
    (req: AuthedRequest, res) => {
      const idx = matches.findIndex((m) => m.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      const existing = matches[idx];
      const cleared = clearMatchWinnerSelection(existing);
      matches[idx] = cleared;

      recordAudit(
        req.adminUser!,
        'CLEAR_MATCH_WINNER',
        `${cleared.tournamentTitle} · ${cleared.roundName}`,
        `Cleared previously declared winner (${existing.winnerName || 'None'})`
      );
      res.json({ match: cleared });
    }
  );

  // ==========================================================
  // LEADERBOARDS & SCORING SYSTEM
  // ==========================================================
  app.patch(
    '/api/admin/leaderboards/scoring',
    requireAdminRole('manage_leaderboards'),
    (req: AuthedRequest, res) => {
      const body = req.body as {
        killPoints?: number;
        lateCheckinPenalty?: number;
        placementPointsByRank?: Record<number, number>;
      };
      scoringRules = {
        killPoints: Math.max(0, Number(body.killPoints ?? scoringRules.killPoints)),
        lateCheckinPenalty: Math.max(
          0,
          Number(body.lateCheckinPenalty ?? scoringRules.lateCheckinPenalty)
        ),
        placementPointsByRank: body.placementPointsByRank || scoringRules.placementPointsByRank,
      };
      matches = matches.map((m) => ({
        ...m,
        teamScores: m.teamScores.map((s) => {
          const calc = computeTeamMatchTotal(s.kills, s.placementRank, s.penaltyPts, scoringRules);
          return { ...s, placementPts: calc.placementPts, totalPts: calc.totalPts };
        }),
      }));
      recordAudit(
        req.adminUser!,
        'UPDATE_SCORING_RULES',
        'Global Scoring System',
        `Kill pts: ${scoringRules.killPoints}, Late penalty: ${scoringRules.lateCheckinPenalty}`
      );
      res.json({ scoringRules, matches });
    }
  );

  app.post(
    '/api/admin/leaderboards/publish',
    requireAdminRole('manage_leaderboards'),
    (req: AuthedRequest, res) => {
      const { tournamentId, published, resultScreenshotUrl } = req.body as {
        tournamentId?: string;
        published?: boolean;
        resultScreenshotUrl?: string;
      };
      const tournament = tournaments.find((t) => t.id === String(tournamentId || ''));
      if (!tournament) {
        res.status(404).json({ error: 'Tournament not found.' });
        return;
      }
      const existing = leaderboardPublications.find((p) => p.tournamentId === tournament.id);
      const now = new Date().toISOString();
      if (existing) {
        existing.published = published !== false;
        if (resultScreenshotUrl) existing.resultScreenshotUrl = resultScreenshotUrl;
        existing.updatedAt = now;
        existing.updatedBy = req.adminUser!.name;
      } else {
        leaderboardPublications.unshift({
          tournamentId: tournament.id,
          tournamentTitle: tournament.title,
          published: published !== false,
          resultScreenshotUrl: resultScreenshotUrl || tournament.bannerUrl,
          updatedAt: now,
          updatedBy: req.adminUser!.name,
        });
      }
      if (published !== false) {
        const rankings = syncPublishedTournamentRankings(tournament.id);
        pushTickerBroadcast(
          buildWinnerDeclaredBroadcast({
            tournamentId: tournament.id,
            tournamentTitle: tournament.title,
            winnerSquad: rankings[0]?.teamName,
          })
        );
      }
      recordAudit(
        req.adminUser!,
        published === false ? 'UNPUBLISH_RESULTS' : 'PUBLISH_RESULTS',
        tournament.title,
        'Leaderboard snapshot synchronized with public site'
      );
      res.json({ leaderboardPublications });
    }
  );

  app.post(
    '/api/admin/leaderboards/score-entry',
    requireAdminRole('manage_leaderboards'),
    (req: AuthedRequest, res) => {
      const body = req.body as {
        matchId?: string;
        teamId?: string;
        teamName?: string;
        kills?: number;
        placementRank?: number;
        penaltyPts?: number;
        scoreAuditReason?: string;
      };
      const idx = matches.findIndex((m) => m.id === String(body.matchId || '').trim());
      if (idx === -1) {
        res.status(404).json({ error: 'Selected match not found.' });
        return;
      }
      const cleanTeamName = String(body.teamName || '').trim();
      if (!cleanTeamName) {
        res.status(400).json({ error: 'Team or player name is required for score entry.' });
        return;
      }

      const existingMatch = matches[idx];
      const prevRow = existingMatch.teamScores.find(
        (r) =>
          (body.teamId && r.teamId === body.teamId) ||
          r.teamName.trim().toLowerCase() === cleanTeamName.toLowerCase()
      );
      const nextScores = upsertMatchTeamScore(
        existingMatch.teamScores,
        {
          teamId: body.teamId,
          teamName: cleanTeamName,
          kills: Number(body.kills ?? 0),
          placementRank: Number(body.placementRank ?? 1),
          penaltyPts: Number(body.penaltyPts ?? 0),
        },
        scoringRules
      );

      const updatedRow = nextScores.find(
        (r) => r.teamName.trim().toLowerCase() === cleanTeamName.toLowerCase()
      );
      if (updatedRow && prevRow?.totalPts !== updatedRow.totalPts) {
        scoreAuditHistory.unshift({
          id: `sa-${crypto.randomBytes(3).toString('hex')}`,
          tournamentId: existingMatch.tournamentId,
          tournamentTitle: existingMatch.tournamentTitle,
          matchId: existingMatch.id,
          teamName: updatedRow.teamName,
          previousTotal: prevRow?.totalPts ?? 0,
          newTotal: updatedRow.totalPts,
          reason: String(body.scoreAuditReason || 'Result score entry submitted').trim(),
          actorName: req.adminUser!.name,
          actorRole: req.adminUser!.role,
          timestamp: new Date().toISOString(),
        });
      }

      const updatedMatch: MatchItem = {
        ...existingMatch,
        teamScores: nextScores,
        updatedAt: new Date().toISOString(),
      };
      matches[idx] = updatedMatch;

      recordAudit(
        req.adminUser!,
        'ENTER_MATCH_SCORE',
        `${updatedMatch.tournamentTitle} · ${cleanTeamName}`,
        `Kills: ${updatedRow?.kills ?? 0} · Rank #${updatedRow?.placementRank ?? 1} · Total: ${updatedRow?.totalPts ?? 0} pts`
      );
      res.json({
        match: updatedMatch,
        rankings: syncPublishedTournamentRankings(updatedMatch.tournamentId),
      });
    }
  );

  // ==========================================================
  // PLAYERS, TEAMS & REPORTS MODERATION
  // ==========================================================
  app.patch(
    '/api/admin/players/:id',
    requireAdminRole('manage_players'),
    (req: AuthedRequest, res) => {
      const player = players.find((p) => p.id === req.params.id);
      if (!player) {
        res.status(404).json({ error: 'Player record not found.' });
        return;
      }
      const body = req.body as Partial<RegisteredPlayer>;
      if (
        (body.verificationStatus === 'suspended' ||
          body.verificationStatus === 'banned' ||
          body.verificationStatus === 'disqualified') &&
        !hasPermission(req.adminUser!.role, 'ban_player')
      ) {
        res.status(403).json({ error: 'Role lacks permission to disqualify, suspend, or ban players.' });
        return;
      }
      if (body.verificationStatus) player.verificationStatus = body.verificationStatus;
      if (typeof body.registrationApproved === 'boolean') {
        player.registrationApproved = body.registrationApproved;
      }
      if (typeof body.banReason === 'string') {
        player.banReason = body.banReason.trim();
      }

      // Sync linked team registration status when moderating participant
      const linkedTeam = teams.find(
        (t) => t.id === player.teamId || (t.name === player.teamName && t.tournamentId === player.tournamentId)
      );
      if (linkedTeam) {
        if (player.registrationApproved && player.verificationStatus === 'verified') {
          linkedTeam.status = 'approved';
        } else if (player.verificationStatus === 'rejected') {
          linkedTeam.status = 'rejected';
        } else if (
          player.verificationStatus === 'disqualified' ||
          player.verificationStatus === 'suspended' ||
          player.verificationStatus === 'banned'
        ) {
          linkedTeam.status = 'suspended';
        }
      }

      recordAudit(
        req.adminUser!,
        'MODERATE_PLAYER',
        `${player.ign} (${player.gameUid})`,
        `Status: ${player.verificationStatus} · Reg Approved: ${player.registrationApproved}`
      );
      res.json({ player });
    }
  );

  const handlePlayerBadgeMutation = (
    req: AuthedRequest,
    res: Response,
    requestedBadge: ProfileBadge | null
  ) => {
    const player = players.find((p) => p.id === req.params.id);
    if (!player) {
      res.status(404).json({ error: 'Player record not found.' });
      return;
    }

    const previousBadge = player.badge ?? null;
    const evaluation = evaluateBadgeAssignment({
      actorRole: req.adminUser!.role,
      actorEmail: req.adminUser!.email,
      requestedBadge,
      targetBadge: previousBadge,
      targetEmail: player.email,
    });

    if (!evaluation.ok) {
      res.status(evaluation.statusCode).json({ error: evaluation.error });
      return;
    }

    const applyToPlayer = (target: RegisteredPlayer) => {
      target.badge = evaluation.badge;
      target.badgeVerified = evaluation.badgeVerified;
      target.badgeVerifiedAt = evaluation.badgeVerifiedAt;
      target.badgeGrantedBy = evaluation.badgeGrantedBy;
      if (evaluation.badgeVerified) {
        target.verificationStatus = 'verified';
      } else if (target.verificationStatus === 'verified') {
        target.verificationStatus = 'pending';
      }
    };

    applyToPlayer(player);

    if (player.googleUid) {
      for (const p of players) {
        if (p.id !== player.id && p.googleUid === player.googleUid) {
          applyToPlayer(p);
        }
      }
      const storedProfile = playerProfilesByUid.get(player.googleUid);
      if (storedProfile) {
        storedProfile.badge = evaluation.badge;
        storedProfile.badgeVerified = evaluation.badgeVerified;
        storedProfile.badgeVerifiedAt = evaluation.badgeVerifiedAt;
        storedProfile.badgeGrantedBy = evaluation.badgeGrantedBy;
      }
    }

    recordAudit(
      req.adminUser!,
      evaluation.badge ? 'VERIFY_PLAYER_BADGE' : 'REVOKE_PLAYER_BADGE',
      `${player.ign} (${player.gameUid || player.email})`,
      evaluation.badge
        ? `Owner verified user and granted "${evaluation.badge.toUpperCase()}" profile badge`
        : `${req.adminUser!.name} removed ${previousBadge ? previousBadge.toUpperCase() : 'profile'} role`
    );

    res.json({ player });
  };

  app.post(
    '/api/admin/players/:id/verify-badge',
    requireAdminRole('manage_badges'),
    (req: AuthedRequest, res) => {
      const body = req.body as { badge?: ProfileBadge | null };
      handlePlayerBadgeMutation(req, res, body.badge ?? null);
    }
  );

  app.delete(
    '/api/admin/players/:id/badge',
    requireAdminRole('manage_badges'),
    (req: AuthedRequest, res) => {
      handlePlayerBadgeMutation(req, res, null);
    }
  );

  app.post(
    '/api/admin/players/:id/reset-device',
    requireAdminRole('manage_players'),
    (req: AuthedRequest, res) => {
      const player = players.find((p) => p.id === req.params.id);
      if (!player) {
        res.status(404).json({ error: 'Player record not found.' });
        return;
      }
      const oldDevice = player.boundDeviceId;
      if (oldDevice) {
        deviceBindings.delete(oldDevice);
      }
      if (player.googleUid) {
        const mapped = accountDevices.get(player.googleUid);
        if (mapped) {
          deviceBindings.delete(mapped);
          accountDevices.delete(player.googleUid);
        }
      }
      player.boundDeviceId = undefined;
      recordAudit(
        req.adminUser!,
        'RESET_DEVICE_LOCK',
        `${player.ign} (${player.gameUid})`,
        oldDevice ? `Unbound device ${oldDevice}` : 'Cleared device lock'
      );
      res.json({ player });
    }
  );

  app.patch(
    '/api/admin/teams/:id',
    requireAdminRole('manage_players'),
    (req: AuthedRequest, res) => {
      const team = teams.find((t) => t.id === req.params.id);
      if (!team) {
        res.status(404).json({ error: 'Team record not found.' });
        return;
      }
      const body = req.body as Partial<TeamRecord>;
      if (body.status) team.status = body.status;
      if (body.groupName) team.groupName = body.groupName.trim();
      if (Array.isArray(body.members)) team.members = body.members;
      recordAudit(
        req.adminUser!,
        'UPDATE_TEAM',
        team.name,
        `Status: ${team.status} · Group: ${team.groupName}`
      );
      res.json({ team });
    }
  );

  app.patch(
    '/api/admin/reports/:id',
    requireAdminRole('manage_reports'),
    (req: AuthedRequest, res) => {
      const report = reports.find((r) => r.id === req.params.id);
      if (!report) {
        res.status(404).json({ error: 'Report not found.' });
        return;
      }
      const body = req.body as Partial<PlayerReport>;
      if (body.status) report.status = body.status;
      if (typeof body.resolutionNote === 'string') {
        report.resolutionNote = body.resolutionNote.trim();
      }
      report.updatedAt = new Date().toISOString();
      recordAudit(
        req.adminUser!,
        'UPDATE_REPORT',
        `${report.type} · ${report.targetName}`,
        `Status: ${report.status}`
      );
      res.json({ report });
    }
  );

  // ==========================================================
  // PAYMENTS, REFUNDS & GATEWAY CONFIG (SUPER ADMIN ONLY)
  // ==========================================================
  app.get('/api/admin/overview', requireAdminRole('manage_payments'), (_req, res) => {
    const completed = transactions.filter((t) => t.status === 'success');
    const pending = transactions.filter((t) => t.status === 'pending');
    const failed = transactions.filter((t) => t.status === 'failed' || t.status === 'cancelled');
    const refundQueue = transactions.filter((t) => t.status === 'refund_requested');
    const refunded = transactions.filter((t) => t.status === 'refunded');
    const totalRevenueInr = completed.reduce((acc, t) => acc + t.breakdown.totalPayableInr, 0);

    res.json({
      stats: {
        totalRevenueInr,
        completedCount: completed.length,
        pendingCount: pending.length,
        failedCount: failed.length,
        refundQueueCount: refundQueue.length,
        refundedCount: refunded.length,
      },
      transactions,
      gatewayConfig,
    });
  });

  app.post(
    '/api/admin/refunds/:txId',
    requireAdminRole('manage_refunds'),
    (req: AuthedRequest, res) => {
      const tx = transactions.find((item) => item.id === req.params.txId);
      if (!tx) {
        res.status(404).json({ error: 'Transaction not found.' });
        return;
      }
      const decision = (req.body as { decision?: string }).decision;
      if (decision !== 'approve' && decision !== 'reject') {
        res.status(400).json({ error: 'Decision must be approve or reject.' });
        return;
      }
      if (tx.status !== 'refund_requested') {
        res.status(400).json({ error: 'Transaction does not have a pending refund request.' });
        return;
      }

      tx.status = decision === 'approve' ? 'refunded' : 'refund_rejected';
      tx.refundUpdatedAt = new Date().toISOString();
      tx.updatedAt = tx.refundUpdatedAt;

      if (decision === 'approve' && tx.ownerUid && tx.method === 'wallet') {
        let wallet = getOrCreateUserWallet(tx.ownerUid);
        const before = wallet.balanceInr;
        wallet = applyWalletCredit(wallet, tx.breakdown.totalPayableInr, 'refund_credit');
        userWallets.set(tx.ownerUid, wallet);
        appendWalletLedgerEntry(tx.ownerUid, {
          id: `wl-${crypto.randomUUID()}`,
          uid: tx.ownerUid,
          type: 'refund_credit',
          amountInr: tx.breakdown.totalPayableInr,
          balanceBeforeInr: before,
          balanceAfterInr: wallet.balanceInr,
          referenceId: `ref_WAL_${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
          orderId: tx.orderId,
          tournamentId: tx.tournamentId,
          tournamentTitle: tx.tournamentTitle,
          method: 'refund',
          status: 'completed',
          description: `Refund Credited · ${tx.tournamentTitle}`,
          createdAt: tx.refundUpdatedAt,
          updatedAt: tx.refundUpdatedAt,
        });
      }

      recordAudit(
        req.adminUser!,
        decision === 'approve' ? 'APPROVE_REFUND' : 'DECLINE_REFUND',
        tx.referenceId,
        `${tx.squadName} · ₹${tx.breakdown.totalPayableInr}`
      );
      res.json({ transaction: tx });
    }
  );

  app.patch(
    '/api/admin/gateway-config',
    requireAdminRole('manage_gateway'),
    (req: AuthedRequest, res) => {
      const body = req.body as Partial<GatewayConfig>;
      if (body.mode === 'live') {
        res.status(403).json({
          error: 'Live payment gateway activation is permanently disabled in Sandbox Mode.',
        });
        return;
      }
      if (body.adultEligibilityAttested === false) {
        res.status(400).json({
          error: 'An eligible adult or verified business account is mandatory to manage payments.',
        });
        return;
      }

      gatewayConfig = {
        ...gatewayConfig,
        mode: 'sandbox',
        businessEntityName:
          typeof body.businessEntityName === 'string' && body.businessEntityName.trim()
            ? body.businessEntityName.trim()
            : gatewayConfig.businessEntityName,
        gstinMasked:
          typeof body.gstinMasked === 'string' && body.gstinMasked.trim()
            ? body.gstinMasked.trim()
            : gatewayConfig.gstinMasked,
        enabledMethods: body.enabledMethods
          ? {
              upi: Boolean(body.enabledMethods.upi),
              qr: Boolean(body.enabledMethods.qr),
              debit_card: Boolean(body.enabledMethods.debit_card),
              credit_card: Boolean(body.enabledMethods.credit_card),
              net_banking: Boolean(body.enabledMethods.net_banking),
            }
          : gatewayConfig.enabledMethods,
        updatedAt: new Date().toISOString(),
      };

      recordAudit(
        req.adminUser!,
        'UPDATE_GATEWAY_CONFIG',
        'Razorpay Hosted Gateway',
        `Mode: ${gatewayConfig.mode}`
      );
      res.json({ gatewayConfig });
    }
  );

  app.get('/api/admin/export', requireAdminRole('manage_payments'), (req: AuthedRequest, res) => {
    const csv = buildTransactionsCsv(transactions);
    recordAudit(req.adminUser!, 'EXPORT_CSV_REPORT', 'Transactions CSV', `${transactions.length} rows`);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="arenax-transactions-report.csv"'
    );
    res.send(csv);
  });

  // ==========================================================
  // ADMIN MANUAL PAYMENT VERIFICATION (/admin/payments)
  // ==========================================================
  app.get(
    '/api/admin/payments/manual',
    requireAdminRole('manage_payments'),
    (_req: AuthedRequest, res) => {
      const enriched = manualPayments.map((sub) => ({
        ...sub,
        duplicateCheck: detectDuplicateTransactionReference(
          manualPayments,
          transactions,
          sub.normalizedRef,
          sub.id
        ),
      }));
      res.json({
        merchantConfig: manualMerchantConfig,
        submissions: enriched,
        verificationLogs: manualVerificationLogs,
      });
    }
  );

  app.get(
    '/api/admin/payments/manual/check-ref',
    requireAdminRole('manage_payments'),
    (req: AuthedRequest, res) => {
      const ref = String(req.query.ref || '').trim();
      const excludeId = req.query.excludeId ? String(req.query.excludeId).trim() : undefined;
      const result = detectDuplicateTransactionReference(
        manualPayments,
        transactions,
        ref,
        excludeId
      );
      res.json(result);
    }
  );

  app.patch(
    '/api/admin/payments/manual/merchant-config',
    requireAdminRole('manage_gateway'),
    (req: AuthedRequest, res) => {
      const body = req.body as Partial<ManualMerchantConfig>;
      if (body.enabled === true) {
        res.status(403).json({
          error:
            'Real-money merchant QR collection is permanently disabled in Sandbox Mode. Use Sandbox Payment Requests instead.',
        });
        return;
      }
      const nextCfg: ManualMerchantConfig = {
        enabled: body.enabled !== undefined ? Boolean(body.enabled) : manualMerchantConfig.enabled,
        merchantName:
          typeof body.merchantName === 'string'
            ? body.merchantName.trim()
            : manualMerchantConfig.merchantName,
        upiVpa: typeof body.upiVpa === 'string' ? body.upiVpa.trim() : manualMerchantConfig.upiVpa,
        accountHolderLegalName:
          typeof body.accountHolderLegalName === 'string'
            ? body.accountHolderLegalName.trim()
            : manualMerchantConfig.accountHolderLegalName,
        adultAgeConfirmed:
          body.adultAgeConfirmed !== undefined
            ? Boolean(body.adultAgeConfirmed)
            : manualMerchantConfig.adultAgeConfirmed,
        merchantKycVerified:
          body.merchantKycVerified !== undefined
            ? Boolean(body.merchantKycVerified)
            : manualMerchantConfig.merchantKycVerified,
        panMasked:
          typeof body.panMasked === 'string' ? body.panMasked.trim() : manualMerchantConfig.panMasked,
        instructions:
          typeof body.instructions === 'string' && body.instructions.trim()
            ? body.instructions.trim()
            : manualMerchantConfig.instructions,
        updatedByEmail: req.adminUser!.email,
        updatedAt: new Date().toISOString(),
      };

      const check = validateMerchantConfigActivation(nextCfg);
      if (!check.valid) {
        res.status(400).json({ error: check.error });
        return;
      }

      manualMerchantConfig = nextCfg;
      recordManualAudit({
        submissionId: 'merchant-config',
        transactionRef: nextCfg.upiVpa || 'UNSET',
        action: 'MERCHANT_CONFIG_UPDATED',
        actorName: req.adminUser!.name,
        actorRole: req.adminUser!.role,
        details: `Manual QR ${nextCfg.enabled ? 'ENABLED' : 'DISABLED'} · Merchant: ${nextCfg.merchantName || 'Unconfigured'} · KYC: ${nextCfg.merchantKycVerified ? 'Verified' : 'Pending'}`,
      });
      recordAudit(
        req.adminUser!,
        'UPDATE_MANUAL_MERCHANT',
        nextCfg.merchantName || 'Manual Merchant QR',
        `Enabled: ${nextCfg.enabled} · VPA: ${nextCfg.upiVpa || 'None'}`
      );

      res.json({
        merchantConfig: manualMerchantConfig,
        publicMerchant: toPublicManualMerchantInfo(manualMerchantConfig),
      });
    }
  );

  app.post(
    '/api/admin/payments/manual/:submissionId/verify',
    requireAdminRole('manage_payments'),
    (req: AuthedRequest, res) => {
      const sub = manualPayments.find((s) => s.id === req.params.submissionId);
      if (!sub) {
        res.status(404).json({ error: 'Manual payment submission not found.' });
        return;
      }
      if (sub.status !== 'pending') {
        res.status(400).json({
          error: `Submission is already finalized with status "${sub.status}".`,
        });
        return;
      }

      const body = req.body as { decision?: string; rejectionReason?: string };
      const decision = body.decision === 'approve' ? 'approve' : body.decision === 'reject' ? 'reject' : '';
      if (!decision) {
        res.status(400).json({ error: 'Decision must be either "approve" or "reject".' });
        return;
      }

      const linkedTx = transactions.find((t) => t.id === sub.transactionId);
      const now = new Date().toISOString();

      if (decision === 'approve') {
        const dupCheck = detectDuplicateTransactionReference(
          manualPayments,
          transactions,
          sub.normalizedRef,
          sub.id
        );
        if (dupCheck.severity === 'blocking') {
          recordManualAudit({
            submissionId: sub.id,
            transactionRef: sub.normalizedRef,
            action: 'DUPLICATE_FLAGGED',
            actorName: req.adminUser!.name,
            actorRole: req.adminUser!.role,
            details: `Approval blocked: duplicate UTR ${sub.normalizedRef} found in ${dupCheck.matches.length} active/verified record(s).`,
          });
          res.status(409).json({
            error: `Cannot approve: duplicate transaction reference ${sub.normalizedRef} is already pending or verified.`,
            duplicateCheck: dupCheck,
          });
          return;
        }

        const tournament = tournaments.find((t) => t.id === sub.tournamentId);
        if (!tournament) {
          res.status(404).json({ error: 'Target tournament no longer exists.' });
          return;
        }
        if (isRegistrationClosed(tournament)) {
          res.status(409).json({ error: 'Tournament registration is closed or slots are full.' });
          return;
        }

        sub.status = 'verified';
        sub.reviewedByName = req.adminUser!.name;
        sub.reviewedByRole = req.adminUser!.role;
        sub.reviewedAt = now;
        sub.updatedAt = now;

        if (linkedTx) {
          linkedTx.status = 'success';
          linkedTx.manualStatus = 'verified';
          linkedTx.updatedAt = now;
        }

        registerSquadInUnifiedStore({
          tournament,
          squadName: sub.squadName,
          captainIgn: sub.captainIgn,
          playerUid: sub.playerUid,
          ageCategory: linkedTx?.ageCategory || 'adult_18_plus',
          googleUid: sub.ownerUid,
        });

        recordManualAudit({
          submissionId: sub.id,
          transactionRef: sub.normalizedRef,
          action: 'APPROVED',
          actorName: req.adminUser!.name,
          actorRole: req.adminUser!.role,
          details: `Verified ₹${sub.submittedAmountInr.toLocaleString('en-IN')} · Confirmed ${sub.squadName} in ${sub.tournamentTitle}`,
        });
        recordAudit(
          req.adminUser!,
          'APPROVE_MANUAL_PAYMENT',
          sub.normalizedRef,
          `${sub.squadName} · ₹${sub.submittedAmountInr} · ${sub.tournamentTitle}`
        );

        const roomAccess = resolveRegistrationRoomAccess({
          tournamentId: tournament.id,
          squadName: sub.squadName,
          verified: true,
        });

        if (roomAccess.roomUnlocked && roomAccess.roomId) {
          pushTickerBroadcast(
            buildLobbyCodeBroadcast({
              matchId: sub.id,
              roomId: roomAccess.roomId,
              tournamentId: tournament.id,
              tournamentTitle: tournament.title,
              roundName: `${sub.squadName} Verified`,
            })
          );
        }

        res.json({
          submission: sub,
          transaction: linkedTx || null,
          registrationConfirmed: true,
          ...roomAccess,
        });
        return;
      }

      const cleanReason = String(body.rejectionReason || '').trim();
      if (cleanReason.length < 4) {
        res.status(400).json({
          error: 'Please enter a clear rejection reason (at least 4 characters).',
        });
        return;
      }

      sub.status = 'rejected';
      sub.rejectionReason = cleanReason;
      sub.reviewedByName = req.adminUser!.name;
      sub.reviewedByRole = req.adminUser!.role;
      sub.reviewedAt = now;
      sub.updatedAt = now;

      if (linkedTx) {
        linkedTx.status = 'failed';
        linkedTx.manualStatus = 'rejected';
        linkedTx.failureReason = `Manual verification rejected: ${cleanReason}`;
        linkedTx.updatedAt = now;
      }

      recordManualAudit({
        submissionId: sub.id,
        transactionRef: sub.normalizedRef,
        action: 'REJECTED',
        actorName: req.adminUser!.name,
        actorRole: req.adminUser!.role,
        details: `Rejected ₹${sub.submittedAmountInr.toLocaleString('en-IN')} for ${sub.squadName} · Reason: ${cleanReason}`,
      });
      recordAudit(
        req.adminUser!,
        'REJECT_MANUAL_PAYMENT',
        sub.normalizedRef,
        `${sub.squadName} · Reason: ${cleanReason}`
      );

      res.json({
        submission: sub,
        transaction: linkedTx || null,
        registrationConfirmed: false,
      });
    }
  );

  app.post(
    '/api/admin/payments/manual/simulate',
    requireAdminRole('manage_payments'),
    (req: AuthedRequest, res) => {
      const body = req.body as { simulateDuplicate?: boolean; tournamentId?: string };
      const targetTournament =
        tournaments.find((t) => t.id === body.tournamentId && t.entryFeeInr > 0) ||
        tournaments.find((t) => t.published && t.entryFeeInr > 0) ||
        tournaments[0];

      if (!targetTournament) {
        res.status(400).json({ error: 'No tournament available for simulation.' });
        return;
      }

      const breakdown = calculateFeeBreakdown(Math.max(100, targetTournament.entryFeeInr || 100));
      const useDup = Boolean(body.simulateDuplicate) && manualPayments.length > 0;
      const sampleRef = useDup
        ? manualPayments[0].normalizedRef
        : `SIMUTR${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const normalizedRef = normalizeTransactionRef(sampleRef);
      const now = new Date().toISOString();
      const submissionId = `man-sim-${crypto.randomBytes(3).toString('hex')}`;
      const txId = `tx-sim-${crypto.randomBytes(4).toString('hex')}`;
      const squadSuffix = crypto.randomBytes(2).toString('hex').toUpperCase();
      const samplePngProof =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC';

      const tx: PaymentTransaction = {
        id: txId,
        orderId: `sim_ord_${squadSuffix}`,
        referenceId: normalizedRef,
        tournamentId: targetTournament.id,
        tournamentTitle: targetTournament.title,
        gameLabel: targetTournament.gameLabel,
        squadName: useDup ? `DUP SQUAD ${squadSuffix}` : `SIM SQUAD ${squadSuffix}`,
        captainIgn: `SimCaptain_${squadSuffix}`,
        playerUid: `FFSIM${squadSuffix}`,
        ageCategory: 'adult_18_plus',
        method: 'manual_qr',
        status: 'pending',
        breakdown,
        gateway: 'manual_upi',
        manualSubmissionId: submissionId,
        manualStatus: 'pending',
        createdAt: now,
        updatedAt: now,
      };

      const submission: ManualPaymentSubmission = {
        id: submissionId,
        transactionId: txId,
        referenceId: normalizedRef,
        transactionRef: sampleRef,
        normalizedRef,
        tournamentId: targetTournament.id,
        tournamentTitle: targetTournament.title,
        gameLabel: targetTournament.gameLabel,
        squadName: tx.squadName,
        captainIgn: tx.captainIgn,
        playerUid: tx.playerUid,
        expectedAmountInr: breakdown.totalPayableInr,
        submittedAmountInr: breakdown.totalPayableInr,
        proofImageUrl: samplePngProof,
        status: 'pending',
        createdAt: now,
        updatedAt: now,
      };

      transactions.unshift(tx);
      manualPayments.unshift(submission);
      recordManualAudit({
        submissionId,
        transactionRef: normalizedRef,
        action: useDup ? 'DUPLICATE_FLAGGED' : 'SUBMITTED',
        actorName: req.adminUser!.name,
        actorRole: req.adminUser!.role,
        details: useDup
          ? `Simulated duplicate UTR submission (${normalizedRef}) for admin review testing`
          : `Simulated manual QR payment (₹${breakdown.totalPayableInr}) for verification queue testing`,
      });

      res.status(201).json({
        submission,
        transaction: tx,
        duplicateCheck: detectDuplicateTransactionReference(
          manualPayments,
          transactions,
          normalizedRef,
          submissionId
        ),
      });
    }
  );

  // ==========================================================
  // SANDBOX PLAYER WALLET, DEPOSIT & WITHDRAWAL DEMO ROUTES
  // ==========================================================
  app.get('/api/sandbox/wallet', (req, res) => {
    const uid = String(req.query.uid || '').trim();
    const deviceId = String(req.query.deviceId || '').trim();
    const check = verifyWalletIdentityBinding(uid, deviceId);
    if (!check.ok) {
      res.status(401).json({ error: check.error });
      return;
    }
    const profile = playerProfilesByUid.get(uid);
    const wallet = getOrCreateSandboxWallet(uid, check.email || profile?.email || '', profile?.ign || 'ArenaX Player');
    const requests = sandboxRequests.filter((r) => r.userUid === uid);
    const notifications = playerNotificationsByUid.get(uid) || [];
    res.json({
      wallet,
      requests,
      settings: sandboxSettings,
      notifications,
    });
  });

  app.post('/api/sandbox/deposit-request', (req, res) => {
    const body = req.body as {
      uid?: string;
      deviceId?: string;
      amount?: number;
      reference?: string;
      screenshotUrl?: string;
      screenshotLabel?: string;
      note?: string;
    };
    const uid = String(body.uid || '').trim();
    const deviceId = String(body.deviceId || '').trim();
    const check = verifyWalletIdentityBinding(uid, deviceId);
    if (!check.ok) {
      res.status(401).json({ error: check.error });
      return;
    }

    const profile = playerProfilesByUid.get(uid);
    const wallet = getOrCreateSandboxWallet(uid, check.email || profile?.email || '', profile?.ign || 'ArenaX Player');
    const validation = validateSandboxDepositInput({
      amount: Number(body.amount),
      reference: String(body.reference || ''),
      screenshotUrl: String(body.screenshotUrl || ''),
      settings: sandboxSettings,
      existingRequests: sandboxRequests,
    });
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const now = new Date().toISOString();
    const existingIds = new Set(sandboxRequests.map((r) => r.txId));
    const txId = generateUniqueSandboxTxId('deposit', existingIds);
    const created: SandboxTransactionRequest = {
      id: `sbx-${crypto.randomBytes(4).toString('hex')}`,
      txId,
      kind: 'deposit',
      userUid: uid,
      userEmail: wallet.email,
      userName: wallet.displayName,
      amount: validation.amount,
      reference: validation.reference,
      screenshotUrl: String(body.screenshotUrl || '').trim().slice(0, 800000),
      screenshotLabel: String(body.screenshotLabel || 'Dummy Payment Screenshot').trim().slice(0, 120),
      note: String(body.note || '').trim().slice(0, 240),
      status: 'pending',
      adminVerificationStatus: 'awaiting_review',
      adminRemark: '',
      reviewedBy: null,
      reviewedAt: null,
      createdAt: now,
      updatedAt: now,
      balanceBefore: wallet.demoBalance,
      balanceAfter: null,
      isSimulated: true,
    };

    sandboxRequests.unshift(created);
    const notification = buildTransactionNotification({ request: created, nowIso: now });
    pushPlayerNotification(uid, notification);
    recordSandboxAudit({
      actorUid: uid,
      actorEmail: wallet.email,
      actorRole: 'player',
      action: 'SUBMIT_SANDBOX_DEPOSIT',
      targetType: 'deposit_request',
      targetId: created.txId,
      detail: `Submitted ${created.amount} demo credits deposit (${created.reference})`,
    });

    res.status(201).json({
      request: created,
      wallet,
      requests: sandboxRequests.filter((r) => r.userUid === uid),
      notification,
      notifications: playerNotificationsByUid.get(uid) || [],
    });
  });

  app.post('/api/sandbox/withdrawal-request', (req, res) => {
    const body = req.body as {
      uid?: string;
      deviceId?: string;
      amount?: number;
      note?: string;
    };
    const uid = String(body.uid || '').trim();
    const deviceId = String(body.deviceId || '').trim();
    const check = verifyWalletIdentityBinding(uid, deviceId);
    if (!check.ok) {
      res.status(401).json({ error: check.error });
      return;
    }

    const profile = playerProfilesByUid.get(uid);
    const wallet = getOrCreateSandboxWallet(uid, check.email || profile?.email || '', profile?.ign || 'ArenaX Player');
    const validation = validateSandboxWithdrawalInput({
      amount: Number(body.amount),
      wallet,
      settings: sandboxSettings,
      existingRequests: sandboxRequests,
      note: String(body.note || ''),
    });
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const now = new Date().toISOString();
    const existingIds = new Set(sandboxRequests.map((r) => r.txId));
    const txId = generateUniqueSandboxTxId('withdrawal', existingIds);
    const created: SandboxTransactionRequest = {
      id: `sbx-${crypto.randomBytes(4).toString('hex')}`,
      txId,
      kind: 'withdrawal',
      userUid: uid,
      userEmail: wallet.email,
      userName: wallet.displayName,
      amount: validation.amount,
      reference: validation.reference,
      screenshotUrl: '',
      screenshotLabel: '',
      note: String(body.note || 'Simulated sandbox withdrawal request').trim().slice(0, 240),
      status: 'pending',
      adminVerificationStatus: 'awaiting_review',
      adminRemark: '',
      reviewedBy: null,
      reviewedAt: null,
      createdAt: now,
      updatedAt: now,
      balanceBefore: wallet.demoBalance,
      balanceAfter: null,
      isSimulated: true,
    };

    sandboxRequests.unshift(created);
    const notification = buildTransactionNotification({ request: created, nowIso: now });
    pushPlayerNotification(uid, notification);
    recordSandboxAudit({
      actorUid: uid,
      actorEmail: wallet.email,
      actorRole: 'player',
      action: 'SUBMIT_SANDBOX_WITHDRAWAL',
      targetType: 'withdrawal_request',
      targetId: created.txId,
      detail: `Requested ${created.amount} demo credits withdrawal (Available: ${wallet.demoBalance})`,
    });

    res.status(201).json({
      request: created,
      wallet,
      requests: sandboxRequests.filter((r) => r.userUid === uid),
      notification,
      notifications: playerNotificationsByUid.get(uid) || [],
    });
  });

  app.post('/api/sandbox/requests/:requestId/cancel', (req, res) => {
    const body = req.body as { uid?: string; deviceId?: string };
    const uid = String(body.uid || '').trim();
    const deviceId = String(body.deviceId || '').trim();
    const check = verifyWalletIdentityBinding(uid, deviceId);
    if (!check.ok) {
      res.status(401).json({ error: check.error });
      return;
    }
    const idx = sandboxRequests.findIndex((r) => r.id === req.params.requestId);
    if (idx === -1) {
      res.status(404).json({ error: 'Sandbox request not found.' });
      return;
    }
    const target = sandboxRequests[idx];
    if (target.userUid !== uid) {
      res.status(403).json({ error: 'You can only cancel your own pending sandbox requests.' });
      return;
    }
    const wallet = getOrCreateSandboxWallet(uid, target.userEmail, target.userName);
    const result = applySandboxRequestDecision({
      request: target,
      wallet,
      action: 'cancel',
      actorEmail: check.email || wallet.email,
      actorIsAdmin: false,
      settings: sandboxSettings,
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    sandboxRequests[idx] = result.updatedRequest;
    const notification = buildTransactionNotification({ request: result.updatedRequest });
    pushPlayerNotification(uid, notification);
    recordSandboxAudit({
      actorUid: uid,
      actorEmail: wallet.email,
      actorRole: 'player',
      action: 'CANCEL_SANDBOX_REQUEST',
      targetType: target.kind === 'deposit' ? 'deposit_request' : 'withdrawal_request',
      targetId: target.txId,
      detail: `Player cancelled ${target.kind} request (${target.amount} demo credits)`,
    });

    res.json({
      request: result.updatedRequest,
      wallet,
      requests: sandboxRequests.filter((r) => r.userUid === uid),
      notification,
      notifications: playerNotificationsByUid.get(uid) || [],
    });
  });

  app.post('/api/sandbox/notifications/read', (req, res) => {
    const body = req.body as { uid?: string; deviceId?: string };
    const uid = String(body.uid || '').trim();
    const deviceId = String(body.deviceId || '').trim();
    const check = verifyWalletIdentityBinding(uid, deviceId);
    if (!check.ok) {
      res.status(401).json({ error: check.error });
      return;
    }
    const updated = (playerNotificationsByUid.get(uid) || []).map((n) => ({ ...n, read: true }));
    playerNotificationsByUid.set(uid, updated);
    res.json({ notifications: updated });
  });

  // ==========================================================
  // ADMIN SANDBOX PAYMENTS & REQUESTS SECTION
  // ==========================================================
  app.get(
    '/api/admin/sandbox/payments',
    requireAdminRole('manage_payments'),
    (req: AuthedRequest, res) => {
      const kind = String(req.query.kind || 'all') as 'all' | 'deposit' | 'withdrawal';
      const status = String(req.query.status || 'all') as
        | 'all'
        | 'pending'
        | 'approved'
        | 'rejected'
        | 'cancelled';
      const search = String(req.query.search || '');
      const dateFrom = String(req.query.dateFrom || '');
      const dateTo = String(req.query.dateTo || '');

      const filtered = filterSandboxRequests(sandboxRequests, {
        kind,
        status,
        search,
        dateFrom,
        dateTo,
      });

      res.json({
        requests: filtered,
        allRequests: sandboxRequests,
        stats: computeSandboxAdminStats(sandboxRequests),
        settings: sandboxSettings,
        auditLogs: sandboxAuditLogs,
        wallets: Array.from(sandboxWallets.values()),
      });
    }
  );

  app.post(
    '/api/admin/sandbox/requests/:requestId/decision',
    requireAdminRole('manage_payments'),
    (req: AuthedRequest, res) => {
      const idx = sandboxRequests.findIndex((r) => r.id === req.params.requestId);
      if (idx === -1) {
        res.status(404).json({ error: 'Sandbox payment/withdrawal request not found.' });
        return;
      }
      const target = sandboxRequests[idx];
      const body = req.body as { action?: 'approve' | 'reject' | 'cancel'; remark?: string };
      const action =
        body.action === 'approve' || body.action === 'reject' || body.action === 'cancel'
          ? body.action
          : null;
      if (!action) {
        res.status(400).json({ error: 'Action must be approve, reject, or cancel.' });
        return;
      }

      const wallet = getOrCreateSandboxWallet(target.userUid, target.userEmail, target.userName);
      const result = applySandboxRequestDecision({
        request: target,
        wallet,
        action,
        actorEmail: req.adminUser!.email,
        actorIsAdmin: true,
        remark: body.remark,
        settings: sandboxSettings,
      });
      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }

      sandboxRequests[idx] = result.updatedRequest;
      sandboxWallets.set(target.userUid, result.updatedWallet);

      const notification = buildTransactionNotification({ request: result.updatedRequest });
      pushPlayerNotification(target.userUid, notification);

      const actionLabel =
        action === 'approve'
          ? `APPROVE_SANDBOX_${target.kind.toUpperCase()}`
          : action === 'reject'
          ? `REJECT_SANDBOX_${target.kind.toUpperCase()}`
          : `CANCEL_SANDBOX_${target.kind.toUpperCase()}`;

      recordSandboxAudit({
        actorUid: req.adminUser!.id,
        actorEmail: req.adminUser!.email,
        actorRole: req.adminUser!.role,
        action: actionLabel,
        targetType: target.kind === 'deposit' ? 'deposit_request' : 'withdrawal_request',
        targetId: target.txId,
        detail: `${result.updatedRequest.adminRemark} (Player: ${target.userName})`,
      });
      recordAudit(
        req.adminUser!,
        actionLabel,
        target.txId,
        `${target.userName} · ${target.amount} demo credits · ${result.updatedRequest.adminRemark}`
      );

      res.json({
        request: result.updatedRequest,
        wallet: result.updatedWallet,
        notification,
        stats: computeSandboxAdminStats(sandboxRequests),
      });
    }
  );

  app.post(
    '/api/admin/sandbox/requests/simulate',
    requireAdminRole('manage_payments'),
    (req: AuthedRequest, res) => {
      const body = req.body as { kind?: 'deposit' | 'withdrawal'; amount?: number };
      const kind = body.kind === 'withdrawal' ? 'withdrawal' : 'deposit';
      const amount = Math.min(2500, Math.max(100, Math.round(Number(body.amount) || (kind === 'deposit' ? 500 : 250))));
      const now = new Date().toISOString();

      // Use a stable demo test player wallet (or first registered sandbox wallet with balance for withdrawal)
      const existingList = Array.from(sandboxWallets.values());
      let demoUid = 'sandbox-qa-player';
      let demoEmail = 'qa.player@arenax.demo';
      let demoName = 'QA Test Squad';
      if (kind === 'withdrawal') {
        const funded = existingList.find((w) => w.demoBalance >= amount);
        if (funded) {
          demoUid = funded.uid;
          demoEmail = funded.email || demoEmail;
          demoName = funded.displayName || demoName;
        }
      }
      let wallet = getOrCreateSandboxWallet(demoUid, demoEmail, demoName);
      if (kind === 'withdrawal' && wallet.demoBalance < amount) {
        wallet = {
          ...wallet,
          demoBalance: wallet.demoBalance + 1000,
          updatedAt: now,
        };
        sandboxWallets.set(demoUid, wallet);
      }

      const txId = generateUniqueSandboxTxId(kind, new Set(sandboxRequests.map((r) => r.txId)));
      const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
      const preset = DUMMY_SCREENSHOT_PRESETS[0];

      const created: SandboxTransactionRequest = {
        id: `sbx-sim-${crypto.randomBytes(4).toString('hex')}`,
        txId,
        kind,
        userUid: demoUid,
        userEmail: wallet.email,
        userName: wallet.displayName,
        amount,
        reference: kind === 'deposit' ? `DEMO-REF-${suffix}` : `WDR-DEMO-${suffix}`,
        screenshotUrl: kind === 'deposit' ? preset.dataUrl : '',
        screenshotLabel: kind === 'deposit' ? preset.label : '',
        note: `Simulated ${kind} request created for Sandbox QA review`,
        status: 'pending',
        adminVerificationStatus: 'awaiting_review',
        adminRemark: '',
        reviewedBy: null,
        reviewedAt: null,
        createdAt: now,
        updatedAt: now,
        balanceBefore: wallet.demoBalance,
        balanceAfter: null,
        isSimulated: true,
      };

      sandboxRequests.unshift(created);
      pushPlayerNotification(demoUid, buildTransactionNotification({ request: created, nowIso: now }));
      recordSandboxAudit({
        actorUid: req.adminUser!.id,
        actorEmail: req.adminUser!.email,
        actorRole: req.adminUser!.role,
        action: `SIMULATE_${kind.toUpperCase()}_REQUEST`,
        targetType: kind === 'deposit' ? 'deposit_request' : 'withdrawal_request',
        targetId: created.txId,
        detail: `Generated simulated ${kind} request for ${created.amount} demo credits`,
      });

      res.status(201).json({
        request: created,
        wallet,
        stats: computeSandboxAdminStats(sandboxRequests),
      });
    }
  );

  app.patch(
    '/api/admin/sandbox/settings',
    requireAdminRole('manage_gateway'),
    (req: AuthedRequest, res) => {
      const body = req.body as Partial<SandboxPaymentSettings>;
      const minDep = Math.max(10, Math.round(Number(body.minDepositCredits ?? sandboxSettings.minDepositCredits)));
      const maxDep = Math.max(minDep, Math.min(100000, Math.round(Number(body.maxDepositCredits ?? sandboxSettings.maxDepositCredits))));
      const minWdr = Math.max(10, Math.round(Number(body.minWithdrawalCredits ?? sandboxSettings.minWithdrawalCredits)));
      const maxWdr = Math.max(minWdr, Math.min(100000, Math.round(Number(body.maxWithdrawalCredits ?? sandboxSettings.maxWithdrawalCredits))));
      const bonus = Math.min(50, Math.max(0, Math.round(Number(body.depositRewardBonusPercent ?? sandboxSettings.depositRewardBonusPercent))));

      sandboxSettings = {
        ...sandboxSettings,
        sandboxMode: true,
        realMoneyDisabled: true,
        paidTournamentsDisabled: true,
        cashWithdrawalsDisabled: true,
        paymentGatewayDisabled: true,
        depositsEnabled:
          typeof body.depositsEnabled === 'boolean'
            ? body.depositsEnabled
            : sandboxSettings.depositsEnabled,
        withdrawalsEnabled:
          typeof body.withdrawalsEnabled === 'boolean'
            ? body.withdrawalsEnabled
            : sandboxSettings.withdrawalsEnabled,
        preventDuplicatePendingWithdrawals:
          typeof body.preventDuplicatePendingWithdrawals === 'boolean'
            ? body.preventDuplicatePendingWithdrawals
            : sandboxSettings.preventDuplicatePendingWithdrawals,
        minDepositCredits: minDep,
        maxDepositCredits: maxDep,
        minWithdrawalCredits: minWdr,
        maxWithdrawalCredits: maxWdr,
        depositRewardBonusPercent: bonus,
        updatedAt: new Date().toISOString(),
        updatedBy: req.adminUser!.email,
      };

      recordSandboxAudit({
        actorUid: req.adminUser!.id,
        actorEmail: req.adminUser!.email,
        actorRole: req.adminUser!.role,
        action: 'UPDATE_SANDBOX_SETTINGS',
        targetType: 'sandbox_settings',
        targetId: 'sandbox-config',
        detail: `Deposits: ${sandboxSettings.depositsEnabled ? 'ON' : 'OFF'} · Withdrawals: ${sandboxSettings.withdrawalsEnabled ? 'ON' : 'OFF'} · Bonus: ${sandboxSettings.depositRewardBonusPercent}%`,
      });
      recordAudit(
        req.adminUser!,
        'UPDATE_SANDBOX_SETTINGS',
        'Sandbox Payments & Requests',
        `Deposits ${sandboxSettings.depositsEnabled ? 'enabled' : 'paused'}, Withdrawals ${sandboxSettings.withdrawalsEnabled ? 'enabled' : 'paused'}`
      );

      res.json({ settings: sandboxSettings });
    }
  );

  app.get(
    '/api/admin/sandbox/export',
    requireAdminRole('manage_payments'),
    (req: AuthedRequest, res) => {
      const kind = String(req.query.kind || 'all') as 'all' | 'deposit' | 'withdrawal';
      const status = String(req.query.status || 'all') as
        | 'all'
        | 'pending'
        | 'approved'
        | 'rejected'
        | 'cancelled';
      const search = String(req.query.search || '');
      const dateFrom = String(req.query.dateFrom || '');
      const dateTo = String(req.query.dateTo || '');

      const filtered = filterSandboxRequests(sandboxRequests, {
        kind,
        status,
        search,
        dateFrom,
        dateTo,
      });
      const csv = buildSandboxTransactionsCsv(filtered);
      recordSandboxAudit({
        actorUid: req.adminUser!.id,
        actorEmail: req.adminUser!.email,
        actorRole: req.adminUser!.role,
        action: 'EXPORT_SANDBOX_CSV',
        targetType: 'sandbox_wallet',
        targetId: 'csv-export',
        detail: `Exported ${filtered.length} simulated transaction rows`,
      });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="arenax-sandbox-transactions.csv"'
      );
      res.send(csv);
    }
  );

  // ==========================================================
  // ANNOUNCEMENTS, WEBSITE CMS, SETTINGS & MEDIA UPLOAD
  // ==========================================================
  app.post(
    '/api/admin/announcements',
    requireAdminRole('manage_announcements'),
    (req: AuthedRequest, res) => {
      const body = req.body as Partial<AnnouncementItem>;
      const title = String(body.title || '').trim();
      const message = String(body.message || '').trim();
      if (!title || !message) {
        res.status(400).json({ error: 'Announcement title and message are required.' });
        return;
      }
      const audience =
        body.audience === 'tournament_participants' && body.tournamentId
          ? 'tournament_participants'
          : 'all';
      const targetTournament = body.tournamentId
        ? tournaments.find((t) => t.id === body.tournamentId)
        : undefined;
      const created: AnnouncementItem = {
        id: `notif-${crypto.randomBytes(3).toString('hex')}`,
        title,
        message,
        category: body.category || 'announcement',
        audience,
        tournamentId: audience === 'tournament_participants' ? body.tournamentId : body.tournamentId || undefined,
        tournamentTitle: targetTournament?.title || body.tournamentTitle,
        published: body.published !== false,
        sentAt: new Date().toISOString(),
        authorName: req.adminUser!.name,
      };
      announcements.unshift(created);
      if (created.published && audience === 'all') {
        pushTickerBroadcast({
          id: `tick-ann-${created.id}`,
          type: 'announcement',
          tag: created.category.toUpperCase(),
          message: `${created.title} — ${created.message}`,
          targetSection: 'tournaments',
          tournamentId: created.tournamentId,
          timestamp: created.sentAt,
          isLiveEvent: true,
        });
      }
      recordAudit(
        req.adminUser!,
        'SEND_NOTIFICATION',
        created.title,
        `Category: ${created.category} · Audience: ${audience}${targetTournament ? ` (${targetTournament.title})` : ''}`
      );
      res.status(201).json({ announcement: created });
    }
  );

  app.patch(
    '/api/admin/website',
    requireAdminRole('manage_website'),
    (req: AuthedRequest, res) => {
      const body = req.body as Partial<typeof websiteSettings>;
      websiteSettings = {
        ...websiteSettings,
        ...body,
        brandName: String(body.brandName ?? websiteSettings.brandName).trim() || 'ARENAX',
        heroHeadline:
          String(body.heroHeadline ?? websiteSettings.heroHeadline).trim() ||
          websiteSettings.heroHeadline,
        contactEmail:
          String(body.contactEmail ?? websiteSettings.contactEmail).trim() ||
          websiteSettings.contactEmail,
        updatedAt: new Date().toISOString(),
      };
      if (Array.isArray(body.featuredTournamentIds)) {
        const set = new Set(body.featuredTournamentIds);
        tournaments = tournaments.map((t) => ({
          ...t,
          featured: set.has(t.id),
        }));
      }
      recordAudit(req.adminUser!, 'UPDATE_WEBSITE_CMS', 'Public Website Config', 'Synced CMS changes');
      res.json({ website: websiteSettings, tournaments });
    }
  );

  app.post(
    '/api/admin/staff',
    requireAdminRole('manage_settings'),
    (req: AuthedRequest, res) => {
      const body = req.body as { name?: string; email?: string; role?: AdminRole };
      const result = addStaffRosterMember(
        adminSettings.staffRoster,
        {
          name: String(body.name || ''),
          email: String(body.email || ''),
          role: body.role,
        },
        `staff-${crypto.randomBytes(3).toString('hex')}`
      );
      if (!result.ok) {
        res.status(result.statusCode).json({ error: result.error });
        return;
      }
      adminSettings = { ...adminSettings, staffRoster: result.roster };
      recordAudit(
        req.adminUser!,
        'GRANT_STAFF_ROLE',
        `${result.added.name} (${result.added.email})`,
        `Assigned RBAC role: ${result.added.role}`
      );
      res.status(201).json({ staff: result.added, settings: adminSettings });
    }
  );

  app.patch(
    '/api/admin/staff/:id',
    requireAdminRole('manage_settings'),
    (req: AuthedRequest, res) => {
      const body = req.body as { role?: AdminRole };
      const result = updateStaffRosterRole(
        adminSettings.staffRoster,
        String(req.params.id || ''),
        body.role,
        OWNER_EMAIL
      );
      if (!result.ok) {
        res.status(result.statusCode).json({ error: result.error });
        return;
      }
      adminSettings = { ...adminSettings, staffRoster: result.roster };
      recordAudit(
        req.adminUser!,
        'UPDATE_STAFF_ROLE',
        `${result.updated.name} (${result.updated.email})`,
        `Changed RBAC role to ${result.updated.role}`
      );
      res.json({ staff: result.updated, settings: adminSettings });
    }
  );

  app.delete(
    '/api/admin/staff/:id',
    requireAdminRole('manage_settings'),
    (req: AuthedRequest, res) => {
      const result = removeStaffRosterMember(
        adminSettings.staffRoster,
        String(req.params.id || ''),
        req.adminUser!.email,
        OWNER_EMAIL
      );
      if (!result.ok) {
        res.status(result.statusCode).json({ error: result.error });
        return;
      }
      adminSettings = { ...adminSettings, staffRoster: result.roster };
      recordAudit(
        req.adminUser!,
        'REMOVE_STAFF_ROLE',
        `${result.removed.name} (${result.removed.email})`,
        `Removed "${result.removed.role}" role from ${result.removed.email}`
      );
      res.json({ removed: result.removed, settings: adminSettings });
    }
  );

  app.patch(
    '/api/admin/settings',
    requireAdminRole('manage_settings'),
    (req: AuthedRequest, res) => {
      const body = req.body as Partial<typeof adminSettings>;
      let nextRoster = adminSettings.staffRoster;
      if (body.staffRoster !== undefined) {
        const validation = validateStaffRosterReplacement(
          adminSettings.staffRoster,
          body.staffRoster,
          req.adminUser!.email,
          OWNER_EMAIL
        );
        if (!validation.ok) {
          res.status(validation.statusCode).json({ error: validation.error });
          return;
        }
        nextRoster = validation.roster;
        for (const removed of validation.removedMembers) {
          recordAudit(
            req.adminUser!,
            'REMOVE_STAFF_ROLE',
            `${removed.name} (${removed.email})`,
            `Removed "${removed.role}" role via settings update`
          );
        }
      }
      adminSettings = {
        ...adminSettings,
        requireTwoFactor:
          typeof body.requireTwoFactor === 'boolean'
            ? body.requireTwoFactor
            : adminSettings.requireTwoFactor,
        allowSandboxPayments:
          typeof body.allowSandboxPayments === 'boolean'
            ? body.allowSandboxPayments
            : adminSettings.allowSandboxPayments,
        staffRoster: nextRoster,
      };
      recordAudit(
        req.adminUser!,
        'UPDATE_ADMIN_SETTINGS',
        'RBAC & Security Settings',
        `2FA Required: ${adminSettings.requireTwoFactor}`
      );
      res.json({ settings: adminSettings });
    }
  );

  app.post('/api/admin/upload', requireAdminRole('manage_matches'), (req: AuthedRequest, res) => {
    const { dataUrl, filename } = req.body as { dataUrl?: string; filename?: string };
    const value = String(dataUrl || '');
    if (!/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(value)) {
      res.status(400).json({ error: 'Only PNG, JPEG, or WebP image uploads are permitted.' });
      return;
    }
    if (value.length > 3_000_000) {
      res.status(400).json({ error: 'Uploaded image exceeds 2MB size limit.' });
      return;
    }
    recordAudit(
      req.adminUser!,
      'UPLOAD_MEDIA',
      String(filename || 'image'),
      'Validated media asset'
    );
    res.json({ url: value });
  });

  // Return JSON 404 for unknown API paths instead of SPA HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Vite dev middleware or static production build (SPA handles /, /admin, /admin/*)
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        maxAge: '1d',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`ArenaX full-stack server running on http://0.0.0.0:${PORT}`);
  });

  const handleShutdown = () => {
    persistentStore.flushNow();
    server.close(() => process.exit(0));
  };
  process.once('SIGINT', handleShutdown);
  process.once('SIGTERM', handleShutdown);
}

startServer();
