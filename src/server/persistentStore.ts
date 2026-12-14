import fs from 'node:fs';
import path from 'node:path';
import type {
  AdminSettingsState,
  AdminTournament,
  AnnouncementItem,
  AuditLogEntry,
  LeaderboardPublication,
  MatchItem,
  PlayerReport,
  RegisteredPlayer,
  ScoreAuditEntry,
  ScoringRules,
  TeamRecord,
  WebsiteSettings,
} from '../utils/adminTypes';
import type { ProfileBadge } from '../utils/badgeLogic';
import type { DeviceBindingRecord } from '../utils/deviceAuthLogic';
import type {
  ManualMerchantConfig,
  ManualPaymentSubmission,
  ManualVerificationAuditEntry,
} from '../utils/manualPaymentLogic';
import type { GatewayConfig, PaymentTransaction } from '../utils/paymentLogic';
import type { TacticalRole } from '../utils/profileLogic';
import type { TickerBroadcastItem } from '../utils/tickerLogic';
import type { UserWalletSummary, WalletLedgerEntry } from '../utils/walletLogic';
import {
  createDefaultSandboxSettings,
  type PlayerTransactionNotification,
  type SandboxAuditLogEntry,
  type SandboxPaymentSettings,
  type SandboxTransactionRequest,
  type SandboxWalletAccount,
} from '../utils/sandboxWalletLogic';

export const PERSISTENT_STORE_SCHEMA_VERSION = 2;

export interface AdminCredentialStore {
  salt: string;
  hash: string;
}

export interface PersistedPlayerProfileRecord {
  ign: string;
  squadName: string;
  uid: string;
  region: string;
  tacticalRole?: TacticalRole;
  bio?: string;
  updatedAt?: string;
  googleUid: string;
  email: string;
  deviceId: string;
  badge?: ProfileBadge | null;
  badgeVerified?: boolean;
  badgeVerifiedAt?: string;
  badgeGrantedBy?: string;
}

export interface PersistedArenaXState {
  schemaVersion: number;
  savedAt: string;
  claimedAdminCredential: AdminCredentialStore | null;
  tournaments: AdminTournament[];
  matches: MatchItem[];
  scoringRules: ScoringRules;
  scoreAuditHistory: ScoreAuditEntry[];
  leaderboardPublications: LeaderboardPublication[];
  players: RegisteredPlayer[];
  teams: TeamRecord[];
  transactions: PaymentTransaction[];
  reports: PlayerReport[];
  announcements: AnnouncementItem[];
  websiteSettings: WebsiteSettings;
  adminSettings: AdminSettingsState;
  auditLogs: AuditLogEntry[];
  gatewayConfig: GatewayConfig;
  manualMerchantConfig: ManualMerchantConfig;
  manualPayments: ManualPaymentSubmission[];
  manualVerificationLogs: ManualVerificationAuditEntry[];
  userWallets: Record<string, UserWalletSummary>;
  walletLedgers: Record<string, WalletLedgerEntry[]>;
  deviceBindings: Record<string, DeviceBindingRecord>;
  accountDevices: Record<string, string>;
  playerProfilesByUid: Record<string, PersistedPlayerProfileRecord>;
  tickerBroadcasts: TickerBroadcastItem[];
  sandboxWallets?: Record<string, SandboxWalletAccount>;
  sandboxRequests?: SandboxTransactionRequest[];
  sandboxSettings?: SandboxPaymentSettings;
  sandboxAuditLogs?: SandboxAuditLogEntry[];
  playerNotificationsByUid?: Record<string, PlayerTransactionNotification[]>;
}

export function migratePersistedState(
  raw: unknown,
  defaults: Omit<PersistedArenaXState, 'schemaVersion' | 'savedAt'>
): PersistedArenaXState {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Partial<PersistedArenaXState>;

  const tournaments = Array.isArray(input.tournaments)
    ? input.tournaments.map((t) => ({
        ...t,
        entryFeeInr: 0,
        description:
          typeof t.description === 'string'
            ? t.description
            : `${t.title} — ${t.mapOrFormat || 'Free Fire MAX'} competitive bracket.`,
        format: t.format || 'Squad',
      }))
    : structuredClone(defaults.tournaments);

  const matches = Array.isArray(input.matches)
    ? input.matches.map((m) => ({
        ...m,
        teamScores: Array.isArray(m.teamScores) ? m.teamScores : [],
      }))
    : structuredClone(defaults.matches);

  const announcements = Array.isArray(input.announcements)
    ? input.announcements.map((a) => ({
        ...a,
        audience: a.audience || (a.tournamentId ? 'tournament_participants' : 'all'),
      }))
    : structuredClone(defaults.announcements);

  return {
    schemaVersion: PERSISTENT_STORE_SCHEMA_VERSION,
    savedAt: typeof input.savedAt === 'string' ? input.savedAt : new Date().toISOString(),
    claimedAdminCredential:
      input.claimedAdminCredential &&
      typeof input.claimedAdminCredential.salt === 'string' &&
      typeof input.claimedAdminCredential.hash === 'string'
        ? input.claimedAdminCredential
        : defaults.claimedAdminCredential,
    tournaments,
    matches,
    scoringRules:
      input.scoringRules && typeof input.scoringRules === 'object'
        ? {
            killPoints: Number(input.scoringRules.killPoints ?? defaults.scoringRules.killPoints),
            lateCheckinPenalty: Number(
              input.scoringRules.lateCheckinPenalty ?? defaults.scoringRules.lateCheckinPenalty
            ),
            placementPointsByRank:
              input.scoringRules.placementPointsByRank ||
              structuredClone(defaults.scoringRules.placementPointsByRank),
          }
        : structuredClone(defaults.scoringRules),
    scoreAuditHistory: Array.isArray(input.scoreAuditHistory)
      ? input.scoreAuditHistory.slice(0, 300)
      : structuredClone(defaults.scoreAuditHistory),
    leaderboardPublications: Array.isArray(input.leaderboardPublications)
      ? input.leaderboardPublications
      : structuredClone(defaults.leaderboardPublications),
    players: Array.isArray(input.players) ? input.players : structuredClone(defaults.players),
    teams: Array.isArray(input.teams) ? input.teams : structuredClone(defaults.teams),
    transactions: Array.isArray(input.transactions)
      ? input.transactions
      : structuredClone(defaults.transactions),
    reports: Array.isArray(input.reports) ? input.reports : structuredClone(defaults.reports),
    announcements,
    websiteSettings:
      input.websiteSettings && typeof input.websiteSettings === 'object'
        ? { ...structuredClone(defaults.websiteSettings), ...input.websiteSettings }
        : structuredClone(defaults.websiteSettings),
    adminSettings:
      input.adminSettings && typeof input.adminSettings === 'object'
        ? {
            ...structuredClone(defaults.adminSettings),
            ...input.adminSettings,
            staffRoster: Array.isArray(input.adminSettings.staffRoster)
              ? input.adminSettings.staffRoster
              : structuredClone(defaults.adminSettings.staffRoster),
          }
        : structuredClone(defaults.adminSettings),
    auditLogs: Array.isArray(input.auditLogs)
      ? input.auditLogs.slice(0, 500)
      : structuredClone(defaults.auditLogs),
    gatewayConfig:
      input.gatewayConfig && typeof input.gatewayConfig === 'object'
        ? { ...structuredClone(defaults.gatewayConfig), ...input.gatewayConfig }
        : structuredClone(defaults.gatewayConfig),
    manualMerchantConfig:
      input.manualMerchantConfig && typeof input.manualMerchantConfig === 'object'
        ? { ...structuredClone(defaults.manualMerchantConfig), ...input.manualMerchantConfig }
        : structuredClone(defaults.manualMerchantConfig),
    manualPayments: Array.isArray(input.manualPayments)
      ? input.manualPayments
      : structuredClone(defaults.manualPayments),
    manualVerificationLogs: Array.isArray(input.manualVerificationLogs)
      ? input.manualVerificationLogs.slice(0, 500)
      : structuredClone(defaults.manualVerificationLogs),
    userWallets:
      input.userWallets && typeof input.userWallets === 'object'
        ? input.userWallets
        : structuredClone(defaults.userWallets),
    walletLedgers:
      input.walletLedgers && typeof input.walletLedgers === 'object'
        ? input.walletLedgers
        : structuredClone(defaults.walletLedgers),
    deviceBindings:
      input.deviceBindings && typeof input.deviceBindings === 'object'
        ? input.deviceBindings
        : structuredClone(defaults.deviceBindings),
    accountDevices:
      input.accountDevices && typeof input.accountDevices === 'object'
        ? input.accountDevices
        : structuredClone(defaults.accountDevices),
    playerProfilesByUid:
      input.playerProfilesByUid && typeof input.playerProfilesByUid === 'object'
        ? input.playerProfilesByUid
        : structuredClone(defaults.playerProfilesByUid),
    tickerBroadcasts: Array.isArray(input.tickerBroadcasts)
      ? input.tickerBroadcasts.slice(0, 30)
      : structuredClone(defaults.tickerBroadcasts),
    sandboxWallets:
      input.sandboxWallets && typeof input.sandboxWallets === 'object'
        ? input.sandboxWallets
        : structuredClone(defaults.sandboxWallets || {}),
    sandboxRequests: Array.isArray(input.sandboxRequests)
      ? input.sandboxRequests
      : structuredClone(defaults.sandboxRequests || []),
    sandboxSettings:
      input.sandboxSettings && typeof input.sandboxSettings === 'object'
        ? {
            ...createDefaultSandboxSettings(),
            ...input.sandboxSettings,
            sandboxMode: true,
            realMoneyDisabled: true,
            paidTournamentsDisabled: true,
            cashWithdrawalsDisabled: true,
            paymentGatewayDisabled: true,
          }
        : structuredClone(defaults.sandboxSettings || createDefaultSandboxSettings()),
    sandboxAuditLogs: Array.isArray(input.sandboxAuditLogs)
      ? input.sandboxAuditLogs.slice(0, 500)
      : structuredClone(defaults.sandboxAuditLogs || []),
    playerNotificationsByUid:
      input.playerNotificationsByUid && typeof input.playerNotificationsByUid === 'object'
        ? input.playerNotificationsByUid
        : structuredClone(defaults.playerNotificationsByUid || {}),
  };
}

export class ArenaXFileStore {
  public readonly filePath: string;
  private timer: NodeJS.Timeout | null = null;
  private getSnapshot: (() => Omit<PersistedArenaXState, 'schemaVersion' | 'savedAt'>) | null = null;

  constructor(dataDir?: string) {
    const resolvedDir =
      dataDir || process.env.ARENAX_DATA_DIR || path.join(process.cwd(), '.arenax-data');
    this.filePath = path.join(resolvedDir, 'arenax-db.json');
  }

  public load(
    defaults: Omit<PersistedArenaXState, 'schemaVersion' | 'savedAt'>
  ): PersistedArenaXState {
    try {
      if (!fs.existsSync(this.filePath)) {
        return migratePersistedState({}, defaults);
      }
      const rawText = fs.readFileSync(this.filePath, 'utf8');
      if (!rawText.trim()) {
        return migratePersistedState({}, defaults);
      }
      const parsed = JSON.parse(rawText) as unknown;
      return migratePersistedState(parsed, defaults);
    } catch (err) {
      console.warn('[ArenaX Store] Failed to parse persisted state, initializing defaults:', err);
      return migratePersistedState({}, defaults);
    }
  }

  public bindSnapshotProvider(
    provider: () => Omit<PersistedArenaXState, 'schemaVersion' | 'savedAt'>
  ) {
    this.getSnapshot = provider;
  }

  public scheduleSave(delayMs = 180) {
    if (!this.getSnapshot) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flushNow();
    }, delayMs);
    this.timer.unref?.();
  }

  public flushNow() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (!this.getSnapshot) return;
    try {
      const dir = path.dirname(this.filePath);
      fs.mkdirSync(dir, { recursive: true });
      const payload: PersistedArenaXState = {
        ...this.getSnapshot(),
        schemaVersion: PERSISTENT_STORE_SCHEMA_VERSION,
        savedAt: new Date().toISOString(),
        auditLogs: this.getSnapshot().auditLogs.slice(0, 500),
        manualVerificationLogs: this.getSnapshot().manualVerificationLogs.slice(0, 500),
        scoreAuditHistory: this.getSnapshot().scoreAuditHistory.slice(0, 300),
        tickerBroadcasts: this.getSnapshot().tickerBroadcasts.slice(0, 30),
        sandboxAuditLogs: (this.getSnapshot().sandboxAuditLogs || []).slice(0, 500),
      };
      const tmpPath = `${this.filePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(payload), 'utf8');
      fs.renameSync(tmpPath, this.filePath);
    } catch (err) {
      console.error('[ArenaX Store] Failed to persist state to disk:', err);
    }
  }
}
