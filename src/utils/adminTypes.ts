import { GameId } from '../data/arenaxData';
import { ProfileBadge } from './badgeLogic';
import { GatewayConfig, PaymentTransaction } from './paymentLogic';

export type AdminRole = 'super_admin' | 'tournament_manager' | 'moderator';

export type AdminSection =
  | 'overview'
  | 'tournaments'
  | 'players_teams'
  | 'matches'
  | 'players'
  | 'teams'
  | 'leaderboards'
  | 'transactions'
  | 'reports'
  | 'announcements'
  | 'website'
  | 'settings'
  | 'audit_logs';

export type TournamentFormat = 'Solo' | 'Duo' | 'Squad' | '5v5';
export type AdminTournamentStatus = 'draft' | 'upcoming' | 'live' | 'completed' | 'cancelled';

export interface AdminTournament {
  id: string;
  title: string;
  description?: string;
  gameId: GameId;
  gameLabel: string;
  format: TournamentFormat;
  mapOrFormat: string;
  matchMode: string;
  status: AdminTournamentStatus;
  published: boolean;
  featured: boolean;
  isHeroMajor?: boolean;
  bannerUrl: string;
  registrationOpensAt: string;
  registrationClosesAt: string;
  matchDateTimeIst: string;
  scheduleLabel: string;
  entryFeeInr: number;
  sponsorReward: string;
  rulesText: string;
  eligibilityText: string;
  maxPlayers: number;
  maxSlots: number;
  registeredSlots: number;
  slotUnit: string;
  autoCloseOnFull: boolean;
  winnerSquad?: string;
  createdAt: string;
  updatedAt: string;
}

export type MatchStatus = 'upcoming' | 'live' | 'completed' | 'postponed' | 'cancelled';

export interface MatchTeamScore {
  teamId: string;
  teamName: string;
  kills: number;
  placementRank: number;
  placementPts: number;
  penaltyPts: number;
  totalPts: number;
}

export interface MatchItem {
  id: string;
  tournamentId: string;
  tournamentTitle: string;
  format?: TournamentFormat;
  roundNumber: number;
  roundName: string;
  groupName: string;
  bracketSlot: string;
  matchDateTimeIst: string;
  status: MatchStatus;
  roomId: string;
  passcode: string;
  roomReleaseScheduledAt: string;
  roomReleaseAtIso?: string;
  roomReleased: boolean;
  verifiedParticipantsOnly: boolean;
  teamScores: MatchTeamScore[];
  winnerId?: string;
  winnerName?: string;
  winnerFormat?: TournamentFormat;
  runnerUpId?: string;
  runnerUpName?: string;
  winnerScoreline?: string;
  winnerDeclaredAt?: string;
  winnerDeclaredBy?: string;
  updatedAt: string;
}

export interface ScoringRules {
  killPoints: number;
  placementPointsByRank: Record<number, number>;
  lateCheckinPenalty: number;
}

export interface ScoreAuditEntry {
  id: string;
  tournamentId: string;
  tournamentTitle: string;
  matchId: string;
  teamName: string;
  previousTotal: number;
  newTotal: number;
  reason: string;
  actorName: string;
  actorRole: AdminRole;
  timestamp: string;
}

export interface LeaderboardPublication {
  tournamentId: string;
  tournamentTitle: string;
  published: boolean;
  resultScreenshotUrl: string;
  updatedAt: string;
  updatedBy: string;
}

export type PlayerVerificationStatus =
  | 'pending'
  | 'verified'
  | 'rejected'
  | 'disqualified'
  | 'suspended'
  | 'banned';

export interface RegisteredPlayer {
  id: string;
  ign: string;
  gameUid: string;
  email: string;
  googleUid?: string;
  boundDeviceId?: string;
  gameId: GameId;
  teamId: string;
  teamName: string;
  tournamentId: string;
  tournamentTitle: string;
  verificationStatus: PlayerVerificationStatus;
  badge?: ProfileBadge | null;
  badgeVerified?: boolean;
  badgeVerifiedAt?: string;
  badgeGrantedBy?: string;
  registrationApproved: boolean;
  ageCategory: 'adult_18_plus' | 'minor_with_consent';
  banReason?: string;
  joinedAt: string;
}

export interface TeamRecord {
  id: string;
  name: string;
  gameId: GameId;
  captainIgn: string;
  captainUid: string;
  tournamentId: string;
  tournamentTitle: string;
  groupName: string;
  members: { ign: string; gameUid: string; role: string }[];
  status: 'pending' | 'approved' | 'rejected' | 'suspended';
  createdAt: string;
}

export type ReportType = 'cheating' | 'harassment' | 'score_dispute' | 'ban_appeal';
export type ReportStatus = 'open' | 'under_review' | 'resolved' | 'dismissed';

export interface PlayerReport {
  id: string;
  type: ReportType;
  reporterIgn: string;
  targetName: string;
  tournamentTitle: string;
  summary: string;
  status: ReportStatus;
  resolutionNote?: string;
  createdAt: string;
  updatedAt: string;
}

export type AnnouncementCategory =
  | 'announcement'
  | 'registration'
  | 'room_credentials'
  | 'reminder'
  | 'results';

export type AnnouncementAudience = 'all' | 'tournament_participants';

export interface AnnouncementItem {
  id: string;
  title: string;
  message: string;
  category: AnnouncementCategory;
  audience?: AnnouncementAudience;
  tournamentId?: string;
  tournamentTitle?: string;
  published: boolean;
  sentAt: string;
  authorName: string;
}

export interface SupportedGameConfig {
  id: GameId;
  name: string;
  shortName: string;
  defaultMode: string;
  rulebookSummary: string;
  image: string;
  enabled: boolean;
}

export interface FaqContentItem {
  id: string;
  question: string;
  answer: string;
}

export interface AdSlotConfig {
  id: string;
  title: string;
  sponsorName: string;
  ctaLabel: string;
  placement: 'hero_strip' | 'schedule_banner' | 'footer_partner';
  active: boolean;
}

export interface WebsiteSettings {
  brandName: string;
  tagline: string;
  contactEmail: string;
  discordInvite: string;
  heroBadge: string;
  heroHeadline: string;
  heroSubcopy: string;
  heroBannerUrl: string;
  featuredTournamentIds: string[];
  supportedGames: SupportedGameConfig[];
  faqs: FaqContentItem[];
  ads: AdSlotConfig[];
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorName: string;
  actorRole: AdminRole;
  action: string;
  target: string;
  details: string;
  timestamp: string;
}

export interface AdminSessionUser {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  twoFactorVerified: boolean;
  adultAttested: boolean;
}

export interface AdminSettingsState {
  requireTwoFactor: boolean;
  allowSandboxPayments: boolean;
  staffRoster: {
    id: string;
    name: string;
    email: string;
    role: AdminRole;
    twoFactorEnabled: boolean;
    active: boolean;
  }[];
}

export interface AdminDashboardSnapshot {
  user: AdminSessionUser;
  kpis: {
    totalPlayers: number;
    totalTournaments: number;
    activeTournaments: number;
    upcomingTournaments: number;
    upcomingMatches: number;
    completedTournaments: number;
    completedMatches: number;
    pendingApprovals: number;
    totalRegistrations: number;
    totalRevenueInr: number;
    pendingPayments: number;
    sandboxPendingDeposits?: number;
    sandboxPendingWithdrawals?: number;
    openReports: number;
  };
  analytics: {
    dailySeries: { label: string; registrations: number; revenueInr: number }[];
    gameBreakdown: { game: string; tournaments: number; registrations: number }[];
  };
  tournaments: AdminTournament[];
  matches: MatchItem[];
  scoringRules: ScoringRules;
  scoreAuditHistory: ScoreAuditEntry[];
  leaderboardPublications: LeaderboardPublication[];
  players: RegisteredPlayer[];
  teams: TeamRecord[];
  transactions: PaymentTransaction[];
  gatewayConfig: GatewayConfig;
  reports: PlayerReport[];
  announcements: AnnouncementItem[];
  website: WebsiteSettings;
  settings: AdminSettingsState;
  auditLogs: AuditLogEntry[];
}
