export type GameId = 'free-fire-max';

export interface GameArena {
  id: GameId;
  name: string;
  shortName: string;
  activeCount: number;
  image: string;
  rulebookSummary: string;
  defaultMode: string;
}

export interface StandingsRow {
  rank: number;
  squad: string;
  kills: number;
  placementPts: number;
  totalPts: number;
  status?: string;
}

export interface Tournament {
  id: string;
  title: string;
  description?: string;
  gameId: GameId;
  gameLabel: string;
  modeLabel: string;
  status: 'live' | 'upcoming' | 'completed';
  featured?: boolean;
  isHeroMajor?: boolean;
  badgeType?: 'free' | 'live' | 'upcoming';
  badgeLabel?: string;
  image: string;
  scheduleLabel: string;
  registrationClosesAt?: string;
  prizePool: string;
  entryFee: string;
  entryFeeInr: number;
  registeredSlots: number;
  maxSlots: number;
  slotUnit: string;
  mapOrFormat: string;
  rulesText?: string;
  eligibilityText?: string;
  countdownSeconds: number;
  liveMeta?: string;
  winnerText?: string;
  standings: StandingsRow[];
}

export interface LeaderboardEntry {
  rank: number;
  squad: string;
  captain: string;
  gameId: GameId;
  gameName: string;
  matches: number;
  winRate: string;
  points: number;
  earnings: string;
}

export interface RegisteredMatch {
  tournamentId: string;
  matchId?: string;
  title: string;
  gameLabel: string;
  scheduleLabel: string;
  roundName?: string;
  matchStatus?: 'upcoming' | 'live' | 'completed' | 'postponed' | 'cancelled';
  squadName: string;
  captainIgn: string;
  roomId: string;
  passcode: string;
  roomUnlocked: boolean;
  roomLockReason?: string;
  roomReleaseScheduledAt?: string;
  roomReleaseAtIso?: string;
  checkedIn: boolean;
  joinedAt: string;
}

export interface PlayerProfile {
  ign: string;
  squadName: string;
  uid: string;
  region: string;
  tacticalRole?: 'Rusher' | 'IGL' | 'Sniper' | 'Support' | 'All-Rounder';
  bio?: string;
  updatedAt?: string;
  googleUid?: string;
  email?: string;
  photoUrl?: string;
  deviceId?: string;
  emailVerified?: boolean;
  badge?: 'user' | 'staff' | 'owner' | null;
  badgeVerified?: boolean;
  badgeVerifiedAt?: string;
  badgeGrantedBy?: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  detail: string;
  timeAgo: string;
  unread: boolean;
}

export const HERO_STAGE_IMAGE = '/src/assets/images/hero_arena_stage_1796130387647.jpg';

export const GAME_ARENAS: GameArena[] = [
  {
    id: 'free-fire-max',
    name: 'Free Fire MAX',
    shortName: 'FF MAX',
    activeCount: 0,
    image: '/src/assets/images/game_freefire_max_1796130387529.jpg',
    rulebookSummary:
      'Handheld devices only. Bermuda, Purgatory, Kalahari & NexTerra rotation with 1 pt/kill scoring and gun attributes disabled.',
    defaultMode: 'SQUAD',
  },
];

export const HERO_MAJOR_TOURNAMENT: Tournament = {
  id: 'arenax-pro-invitational-s4',
  title: 'ArenaX Free Fire Pro Invitational S4',
  gameId: 'free-fire-max',
  gameLabel: 'FEATURED MAJOR · FREE FIRE MAX SQUAD',
  modeLabel: 'FF MAX · SQUAD',
  status: 'upcoming',
  isHeroMajor: true,
  image: HERO_STAGE_IMAGE,
  scheduleLabel: 'Dec 01 · 21:30 IST',
  prizePool: 'Sponsored Trophy + Gear',
  entryFee: '₹499 Event Fee',
  entryFeeInr: 499,
  registeredSlots: 0,
  maxSlots: 48,
  slotUnit: 'Squads',
  mapOrFormat: 'Bermuda + Purgatory (BO4)',
  countdownSeconds: 2 * 3600 + 14 * 60 + 38,
  standings: [],
};

export const INITIAL_TOURNAMENTS: Tournament[] = [
  {
    id: 'apex-clash-series-s4',
    title: 'Apex Clash Series S4',
    gameId: 'free-fire-max',
    gameLabel: 'FREE FIRE MAX · SQUAD',
    modeLabel: 'SQUAD',
    status: 'upcoming',
    featured: true,
    badgeType: 'free',
    badgeLabel: 'FREE ENTRY',
    image: '/src/assets/images/game_freefire_max_1796130387529.jpg',
    scheduleLabel: 'Dec 01 · 20:00 IST',
    prizePool: 'Sponsored S4 Circuit',
    entryFee: 'Free Entry (₹0)',
    entryFeeInr: 0,
    registeredSlots: 0,
    maxSlots: 48,
    slotUnit: 'Slots',
    mapOrFormat: 'Bermuda + Purgatory',
    countdownSeconds: 7845,
    standings: [],
  },
  {
    id: 'cyber-surge-spike-cup',
    title: 'Bermuda Clash Squad Cup',
    gameId: 'free-fire-max',
    gameLabel: 'FREE FIRE MAX · CS 4V4',
    modeLabel: 'SQUAD',
    status: 'live',
    featured: true,
    badgeType: 'live',
    badgeLabel: 'LIVE CHECK-IN',
    image: '/src/assets/images/game_freefire_max_1796130387529.jpg',
    scheduleLabel: 'Dec 01 · 18:30 IST',
    prizePool: 'Pro Scrim Qualifiers',
    entryFee: '₹299 Event Fee',
    entryFeeInr: 299,
    registeredSlots: 0,
    maxSlots: 32,
    slotUnit: 'Squads',
    mapOrFormat: 'Clash Squad BO3 · Bermuda',
    countdownSeconds: 1920,
    liveMeta: 'Registration Open · 0/32 Squads',
    standings: [],
  },
  {
    id: 'blackout-strike-duo-open',
    title: 'Kalahari Rush Duo Open',
    gameId: 'free-fire-max',
    gameLabel: 'FREE FIRE MAX · DUO',
    modeLabel: 'DUO',
    status: 'upcoming',
    featured: true,
    badgeType: 'upcoming',
    badgeLabel: 'UPCOMING',
    image: '/src/assets/images/game_freefire_max_1796130387529.jpg',
    scheduleLabel: 'Dec 02 · 21:00 IST',
    prizePool: 'Sponsored MVP Awards',
    entryFee: '₹149 Event Fee',
    entryFeeInr: 149,
    registeredSlots: 0,
    maxSlots: 48,
    slotUnit: 'Duos',
    mapOrFormat: 'Kalahari + NexTerra',
    countdownSeconds: 18400,
    standings: [],
  },
  {
    id: 'erangel-night-scrim-19',
    title: 'Bermuda Night Scrim #19',
    gameId: 'free-fire-max',
    gameLabel: 'FREE FIRE MAX · SQUAD',
    modeLabel: 'SQUAD',
    status: 'live',
    image: '/src/assets/images/game_freefire_max_1796130387529.jpg',
    scheduleLabel: 'Live Now',
    prizePool: 'Sponsored Scrim',
    entryFee: 'Free Entry (₹0)',
    entryFeeInr: 0,
    registeredSlots: 0,
    maxSlots: 12,
    slotUnit: 'Squads',
    mapOrFormat: 'Bermuda + Purgatory',
    countdownSeconds: 0,
    liveMeta: 'Registration Open · 0/12 Squads',
    standings: [],
  },
  {
    id: 'sanhok-rush-duo-cup',
    title: 'Purgatory Rush Duo Cup',
    gameId: 'free-fire-max',
    gameLabel: 'FREE FIRE MAX · DUO · FREE ENTRY',
    modeLabel: 'DUO',
    status: 'upcoming',
    image: '/src/assets/images/game_freefire_max_1796130387529.jpg',
    scheduleLabel: 'Dec 03, 19:00 IST',
    prizePool: 'Sponsored Trophy',
    entryFee: 'Free Entry (₹0)',
    entryFeeInr: 0,
    registeredSlots: 0,
    maxSlots: 24,
    slotUnit: 'Slots',
    mapOrFormat: 'Purgatory Brasilia Drop',
    countdownSeconds: 34200,
    standings: [],
  },
  {
    id: 'ascent-tactical-qualifier',
    title: 'NexTerra Tactical Qualifier',
    gameId: 'free-fire-max',
    gameLabel: 'FREE FIRE MAX · SQUAD',
    modeLabel: 'SQUAD',
    status: 'upcoming',
    image: '/src/assets/images/game_freefire_max_1796130387529.jpg',
    scheduleLabel: 'Dec 05, 20:30 IST',
    prizePool: 'Pro Circuit Seed',
    entryFee: '₹199 Event Fee',
    entryFeeInr: 199,
    registeredSlots: 0,
    maxSlots: 12,
    slotUnit: 'Teams',
    mapOrFormat: 'NexTerra / Alpine BO3',
    countdownSeconds: 51800,
    standings: [],
  },
];

export const LEADERBOARD_ENTRIES: LeaderboardEntry[] = [];

export const FAQ_ITEMS = [
  {
    id: 'faq-room-ids',
    question: 'How do Room IDs and Passcodes unlock?',
    answer:
      'Confirmed squad captains receive the Room ID and Passcode inside their Match Dashboard 15 minutes before lobby lock once payment or free-entry registration is verified.',
  },
  {
    id: 'faq-emulators',
    question: 'Are emulators allowed in Free Fire MAX tournaments?',
    answer:
      'No. All Free Fire MAX brackets on ArenaX are strictly handheld-only. Emulator detection results in instant disqualification.',
  },
  {
    id: 'faq-payouts',
    question: 'How do registration fees and refunds work?',
    answer:
      'Paid brackets charge a transparent fixed event service fee in INR (₹) for server hosting and marshal operations — never player-funded wagering pools. Full refunds are issued if a tournament is cancelled or requested at least 2 hours before lobby lock.',
  },
];

export const INITIAL_NOTIFICATIONS: NotificationItem[] = [];

export function formatHMS(totalSeconds: number, labeled = false): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const h = String(Math.floor(clamped / 3600)).padStart(2, '0');
  const m = String(Math.floor((clamped % 3600) / 60)).padStart(2, '0');
  const s = String(clamped % 60).padStart(2, '0');
  return labeled ? `${h}h ${m}m ${s}s` : `${h}:${m}:${s}`;
}
