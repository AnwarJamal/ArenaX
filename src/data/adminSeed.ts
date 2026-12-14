import {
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
import { PaymentTransaction } from '../utils/paymentLogic';

export const SEED_TOURNAMENTS: AdminTournament[] = [];

export const SEED_MATCHES: MatchItem[] = [];

export const SEED_SCORING_RULES: ScoringRules = {
  killPoints: 1,
  placementPointsByRank: {
    1: 12,
    2: 9,
    3: 8,
    4: 7,
    5: 6,
    6: 5,
    7: 4,
    8: 3,
  },
  lateCheckinPenalty: 2,
};

export const SEED_SCORE_AUDITS: ScoreAuditEntry[] = [];

export const SEED_LEADERBOARD_PUBLICATIONS: LeaderboardPublication[] = [];

export const SEED_PLAYERS: RegisteredPlayer[] = [];

export const SEED_TEAMS: TeamRecord[] = [];

export const SEED_TRANSACTIONS: PaymentTransaction[] = [];

export const SEED_REPORTS: PlayerReport[] = [];

export const SEED_ANNOUNCEMENTS: AnnouncementItem[] = [];

export const SEED_WEBSITE_SETTINGS: WebsiteSettings = {
  brandName: 'ARENAX',
  tagline: 'Free Fire MAX Esports Tournaments',
  contactEmail: 'marshals@arenax.esports',
  discordInvite: 'discord.gg/arenax-official',
  heroBadge: 'SEASON 04 · FREE FIRE MAX',
  heroHeadline: 'Compete for Booyah Glory in Free Fire MAX',
  heroSubcopy:
    'Daily verified Free Fire MAX Full Map and Clash Squad tournaments. Free-entry competitive brackets, Google single-device verified accounts, instant custom room credentials, and virtual test credits in Sandbox Mode.',
  heroBannerUrl: '/src/assets/images/hero_arena_stage_1796130387647.jpg',
  featuredTournamentIds: [],
  supportedGames: [
    {
      id: 'free-fire-max',
      name: 'Free Fire MAX',
      shortName: 'FF MAX',
      defaultMode: 'SQUAD',
      rulebookSummary:
        'Handheld devices only. Bermuda, Purgatory, Kalahari & NexTerra rotation with 1 pt/kill scoring and gun attributes disabled.',
      image: '/src/assets/images/game_freefire_max_1796130387529.jpg',
      enabled: true,
    },
  ],
  faqs: [
    {
      id: 'faq-room-ids',
      question: 'How do Free Fire MAX Room IDs and Passcodes unlock?',
      answer:
        'Confirmed squad captains receive the custom Room ID and Passcode inside their Match Dashboard 15 minutes before lobby lock once registration is verified.',
    },
    {
      id: 'faq-emulators',
      question: 'Are emulators or multiple accounts per device allowed?',
      answer:
        'No. ArenaX Free Fire MAX brackets are strictly handheld-only and enforce 1 Google account per device. Emulator use or multi-accounting results in instant disqualification.',
    },
    {
      id: 'faq-payouts',
      question: 'How do Free-Entry tournaments and Sandbox Wallet credits work?',
      answer:
        'All tournaments are 100% Free Entry (₹0). Wallet deposits and withdrawals run strictly in Sandbox Mode using virtual test credits with zero monetary value — real-money payments and cash withdrawals are disabled.',
    },
  ],
  ads: [],
  updatedAt: '2026-12-01T00:00:00.000Z',
};

export const SEED_ADMIN_SETTINGS: AdminSettingsState = {
  requireTwoFactor: true,
  allowSandboxPayments: true,
  staffRoster: [
    {
      id: 'staff-1',
      name: 'Anwar Jamal (Super Admin)',
      email: 'anwarjamal311280@gmail.com',
      role: 'super_admin',
      twoFactorEnabled: true,
      active: true,
    },
    {
      id: 'staff-2',
      name: 'Arjun Mehta (Bracket Ops)',
      email: 'arjun.ops@arenax.esports',
      role: 'tournament_manager',
      twoFactorEnabled: true,
      active: true,
    },
    {
      id: 'staff-3',
      name: 'Riya Nair (Fair Play Marshal)',
      email: 'riya.marshal@arenax.esports',
      role: 'moderator',
      twoFactorEnabled: true,
      active: true,
    },
  ],
};

export const SEED_AUDIT_LOGS: AuditLogEntry[] = [];
