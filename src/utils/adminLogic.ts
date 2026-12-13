import {
  AdminRole,
  AdminSection,
  AdminTournament,
  AnnouncementItem,
  MatchItem,
  MatchTeamScore,
  ScoringRules,
  TournamentFormat,
} from './adminTypes';

export type AdminAction =
  | 'view_overview'
  | 'manage_tournaments'
  | 'delete_tournament'
  | 'manage_matches'
  | 'manage_players'
  | 'manage_badges'
  | 'ban_player'
  | 'manage_leaderboards'
  | 'manage_payments'
  | 'manage_refunds'
  | 'manage_gateway'
  | 'manage_reports'
  | 'manage_announcements'
  | 'manage_website'
  | 'manage_settings'
  | 'view_audit_logs';

const ROLE_SECTION_ACCESS: Record<AdminRole, AdminSection[]> = {
  super_admin: [
    'overview',
    'tournaments',
    'players_teams',
    'matches',
    'players',
    'teams',
    'leaderboards',
    'transactions',
    'reports',
    'announcements',
    'website',
    'settings',
    'audit_logs',
  ],
  tournament_manager: [
    'overview',
    'tournaments',
    'players_teams',
    'matches',
    'players',
    'teams',
    'leaderboards',
    'reports',
    'announcements',
    'website',
    'audit_logs',
  ],
  moderator: [
    'overview',
    'players_teams',
    'matches',
    'players',
    'teams',
    'reports',
    'announcements',
    'audit_logs',
  ],
};

const ROLE_PERMISSIONS: Record<AdminRole, Set<AdminAction>> = {
  super_admin: new Set<AdminAction>([
    'view_overview',
    'manage_tournaments',
    'delete_tournament',
    'manage_matches',
    'manage_players',
    'manage_badges',
    'ban_player',
    'manage_leaderboards',
    'manage_payments',
    'manage_refunds',
    'manage_gateway',
    'manage_reports',
    'manage_announcements',
    'manage_website',
    'manage_settings',
    'view_audit_logs',
  ]),
  tournament_manager: new Set<AdminAction>([
    'view_overview',
    'manage_tournaments',
    'manage_matches',
    'manage_players',
    'manage_leaderboards',
    'manage_reports',
    'manage_announcements',
    'manage_website',
    'view_audit_logs',
  ]),
  moderator: new Set<AdminAction>([
    'view_overview',
    'manage_matches',
    'manage_players',
    'ban_player',
    'manage_reports',
    'manage_announcements',
    'view_audit_logs',
  ]),
};

export function canAccessSection(role: AdminRole, section: AdminSection): boolean {
  return ROLE_SECTION_ACCESS[role].includes(section);
}

export function hasPermission(role: AdminRole, action: AdminAction): boolean {
  return ROLE_PERMISSIONS[role].has(action);
}

export function getRoleLabel(role: AdminRole): string {
  switch (role) {
    case 'super_admin':
      return 'Super Admin';
    case 'tournament_manager':
      return 'Tournament Manager';
    case 'moderator':
      return 'Moderator';
  }
}

export function isRegistrationClosed(tournament: Pick<AdminTournament, 'status' | 'published' | 'registeredSlots' | 'maxSlots' | 'autoCloseOnFull'>): boolean {
  if (!tournament.published || tournament.status === 'draft' || tournament.status === 'cancelled' || tournament.status === 'completed') {
    return true;
  }
  if (tournament.autoCloseOnFull && tournament.registeredSlots >= tournament.maxSlots) {
    return true;
  }
  return false;
}

export function canViewRoomCredentials(input: {
  match: Pick<MatchItem, 'roomReleased' | 'verifiedParticipantsOnly' | 'status' | 'roomReleaseAtIso'>;
  isParticipantVerified: boolean;
  isStaffViewer?: boolean;
  nowMs?: number;
}): boolean {
  if (input.isStaffViewer) return true;
  if (input.match.status === 'cancelled' || input.match.status === 'postponed') return false;
  if (!input.match.roomReleased) return false;
  if (input.match.roomReleaseAtIso) {
    const scheduledMs = Date.parse(input.match.roomReleaseAtIso);
    if (Number.isFinite(scheduledMs)) {
      const now = input.nowMs ?? Date.now();
      if (now < scheduledMs) return false;
    }
  }
  if (input.match.verifiedParticipantsOnly && !input.isParticipantVerified) return false;
  return true;
}

export function computeTeamMatchTotal(
  kills: number,
  placementRank: number,
  penaltyPts: number,
  rules: ScoringRules
): { placementPts: number; totalPts: number } {
  const safeKills = Math.max(0, Math.floor(kills));
  const safePenalty = Math.max(0, Math.floor(penaltyPts));
  const placementPts = rules.placementPointsByRank[placementRank] ?? 0;
  const totalPts = Math.max(0, safeKills * rules.killPoints + placementPts - safePenalty);
  return { placementPts, totalPts };
}

export function upsertMatchTeamScore(
  teamScores: MatchTeamScore[],
  input: {
    teamId?: string;
    teamName: string;
    kills: number;
    placementRank: number;
    penaltyPts: number;
  },
  rules: ScoringRules
): MatchTeamScore[] {
  const cleanName = input.teamName.trim();
  const cleanId = (input.teamId || cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-')).trim();
  const safeKills = Math.max(0, Math.floor(Number(input.kills) || 0));
  const safeRank = Math.max(1, Math.min(64, Math.floor(Number(input.placementRank) || 1)));
  const safePenalty = Math.max(0, Math.floor(Number(input.penaltyPts) || 0));
  const computed = computeTeamMatchTotal(safeKills, safeRank, safePenalty, rules);

  const nextRow: MatchTeamScore = {
    teamId: cleanId || `team-${Date.now()}`,
    teamName: cleanName,
    kills: safeKills,
    placementRank: safeRank,
    placementPts: computed.placementPts,
    penaltyPts: safePenalty,
    totalPts: computed.totalPts,
  };

  const existingIdx = teamScores.findIndex(
    (row) =>
      (input.teamId && row.teamId === input.teamId) ||
      row.teamName.trim().toLowerCase() === cleanName.toLowerCase()
  );

  if (existingIdx === -1) {
    return [...teamScores, nextRow].sort((a, b) => a.placementRank - b.placementRank);
  }
  return teamScores
    .map((row, idx) => (idx === existingIdx ? nextRow : row))
    .sort((a, b) => a.placementRank - b.placementRank);
}

export function filterAnnouncementsForPlayer(
  announcements: AnnouncementItem[],
  joinedTournamentIds: string[]
): AnnouncementItem[] {
  const joinedSet = new Set(joinedTournamentIds.map((id) => id.trim()).filter(Boolean));
  return announcements.filter((item) => {
    if (!item.published) return false;
    if (item.audience === 'tournament_participants' && item.tournamentId) {
      return joinedSet.has(item.tournamentId);
    }
    return true;
  });
}

export interface RankedLeaderboardRow {
  rank: number;
  teamId: string;
  teamName: string;
  kills: number;
  placementPts: number;
  penaltyPts: number;
  totalPts: number;
  matchesPlayed: number;
}

export function calculateTeamRankings(
  matches: Pick<MatchItem, 'status' | 'teamScores'>[],
  rules: ScoringRules
): RankedLeaderboardRow[] {
  const aggregate = new Map<
    string,
    {
      teamId: string;
      teamName: string;
      kills: number;
      placementPts: number;
      penaltyPts: number;
      totalPts: number;
      matchesPlayed: number;
    }
  >();

  for (const match of matches) {
    if (match.status === 'cancelled') continue;
    for (const row of match.teamScores) {
      const computed = computeTeamMatchTotal(row.kills, row.placementRank, row.penaltyPts, rules);
      const existing = aggregate.get(row.teamName) || {
        teamId: row.teamId,
        teamName: row.teamName,
        kills: 0,
        placementPts: 0,
        penaltyPts: 0,
        totalPts: 0,
        matchesPlayed: 0,
      };
      existing.kills += Math.max(0, Math.floor(row.kills));
      existing.placementPts += computed.placementPts;
      existing.penaltyPts += Math.max(0, Math.floor(row.penaltyPts));
      existing.totalPts += computed.totalPts;
      existing.matchesPlayed += 1;
      aggregate.set(row.teamName, existing);
    }
  }

  const sorted = Array.from(aggregate.values()).sort((a, b) => {
    if (b.totalPts !== a.totalPts) return b.totalPts - a.totalPts;
    if (b.placementPts !== a.placementPts) return b.placementPts - a.placementPts;
    if (b.kills !== a.kills) return b.kills - a.kills;
    return a.teamName.localeCompare(b.teamName);
  });

  return sorted.map((row, idx) => ({
    rank: idx + 1,
    ...row,
  }));
}

export function generateBracketMatches(input: {
  tournamentId: string;
  tournamentTitle: string;
  format: TournamentFormat;
  groupCount: number;
  teams: { id: string; name: string }[];
  matchDateTimeIst: string;
}): MatchItem[] {
  const groups = Math.max(1, Math.min(8, Math.floor(input.groupCount)));
  const groupLabels = Array.from({ length: groups }, (_, i) => `Group ${String.fromCharCode(65 + i)}`);
  const buckets: { id: string; name: string }[][] = Array.from({ length: groups }, () => []);

  input.teams.forEach((team, idx) => {
    buckets[idx % groups].push(team);
  });

  const now = new Date().toISOString();
  const matches: MatchItem[] = [];

  buckets.forEach((groupTeams, idx) => {
    const groupName = groupLabels[idx];
    const matchId = `m-${input.tournamentId.slice(0, 12)}-r1-g${idx + 1}`;
    const teamScores: MatchTeamScore[] = groupTeams.map((t, tIdx) => ({
      teamId: t.id,
      teamName: t.name,
      kills: 0,
      placementRank: tIdx + 1,
      placementPts: 0,
      penaltyPts: 0,
      totalPts: 0,
    }));

    matches.push({
      id: matchId,
      tournamentId: input.tournamentId,
      tournamentTitle: input.tournamentTitle,
      format: input.format,
      roundNumber: 1,
      roundName: `Round 1 (${input.format})`,
      groupName,
      bracketSlot: `${groupName} · Qualifier #${idx + 1}`,
      matchDateTimeIst: input.matchDateTimeIst,
      status: 'upcoming',
      roomId: `AX-${Math.floor(100000 + (idx + 1) * 11111)}`,
      passcode: `${Math.floor(1000 + (idx + 1) * 731)}`,
      roomReleaseScheduledAt: '15 mins prior to lobby lock (IST)',
      roomReleased: false,
      verifiedParticipantsOnly: true,
      teamScores,
      updatedAt: now,
    });
  });

  return matches;
}

export function validateTournamentInput(input: {
  title: string;
  maxSlots: number;
  maxPlayers: number;
  entryFeeInr: number;
  matchDateTimeIst: string;
  sponsorReward: string;
}): { valid: boolean; error?: string } {
  if (!input.title.trim() || input.title.trim().length < 3) {
    return { valid: false, error: 'Tournament title must be at least 3 characters.' };
  }
  if (!Number.isFinite(input.maxSlots) || input.maxSlots < 2 || input.maxSlots > 512) {
    return { valid: false, error: 'Maximum teams/slots must be between 2 and 512.' };
  }
  if (!Number.isFinite(input.maxPlayers) || input.maxPlayers < input.maxSlots) {
    return { valid: false, error: 'Maximum players must be greater than or equal to maximum slots.' };
  }
  if (!Number.isFinite(input.entryFeeInr) || input.entryFeeInr < 0 || input.entryFeeInr > 50000) {
    return { valid: false, error: 'Fixed event fee must be between ₹0 (free entry) and ₹50,000.' };
  }
  if (!input.matchDateTimeIst.trim()) {
    return { valid: false, error: 'Match date & time in IST is required.' };
  }
  if (!input.sponsorReward.trim()) {
    return { valid: false, error: 'Specify sponsor-funded award details (e.g. Sponsored Trophy + Gear).' };
  }
  return { valid: true };
}

export function filterSortPaginate<T>(
  items: T[],
  opts: {
    predicate: (item: T) => boolean;
    comparator: (a: T, b: T) => number;
    page: number;
    pageSize: number;
  }
): { rows: T[]; total: number; page: number; totalPages: number } {
  const filtered = items.filter(opts.predicate).sort(opts.comparator);
  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / Math.max(1, opts.pageSize)));
  const safePage = Math.min(Math.max(1, opts.page), totalPages);
  const start = (safePage - 1) * opts.pageSize;
  return {
    rows: filtered.slice(start, start + opts.pageSize),
    total,
    page: safePage,
    totalPages,
  };
}

export function routePathToAdminSection(pathname: string): AdminSection | 'login' | null {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/admin/login') return 'login';
  if (clean === '/admin') return 'overview';
  if (!clean.startsWith('/admin/')) return null;
  const segment = clean.slice('/admin/'.length);
  const map: Record<string, AdminSection> = {
    overview: 'overview',
    tournaments: 'tournaments',
    'players-teams': 'players_teams',
    matches: 'matches',
    players: 'players',
    teams: 'teams',
    leaderboards: 'leaderboards',
    payments: 'transactions',
    transactions: 'transactions',
    reports: 'reports',
    announcements: 'announcements',
    website: 'website',
    settings: 'settings',
    'audit-logs': 'audit_logs',
  };
  return map[segment] || 'overview';
}

export function adminSectionToRoutePath(section: AdminSection | 'login'): string {
  if (section === 'login') return '/admin/login';
  if (section === 'overview') return '/admin';
  if (section === 'players_teams') return '/admin/players-teams';
  if (section === 'transactions') return '/admin/payments';
  if (section === 'audit_logs') return '/admin/audit-logs';
  return `/admin/${section}`;
}

export interface StaffRosterMember {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  twoFactorEnabled: boolean;
  active: boolean;
}

const VALID_ADMIN_ROLES = new Set<AdminRole>(['super_admin', 'tournament_manager', 'moderator']);

export function isValidAdminRole(role: unknown): role is AdminRole {
  return typeof role === 'string' && VALID_ADMIN_ROLES.has(role as AdminRole);
}

export function addStaffRosterMember(
  roster: StaffRosterMember[],
  input: { name: string; email: string; role: unknown },
  newId: string
): { ok: true; roster: StaffRosterMember[]; added: StaffRosterMember } | { ok: false; statusCode: 400 | 409; error: string } {
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  if (name.length < 2 || name.length > 80) {
    return { ok: false, statusCode: 400, error: 'Staff member name must be between 2 and 80 characters.' };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 180) {
    return { ok: false, statusCode: 400, error: 'Enter a valid email address for the staff role.' };
  }
  if (!isValidAdminRole(input.role)) {
    return { ok: false, statusCode: 400, error: 'Invalid staff role selected.' };
  }
  if (roster.some((m) => m.email.trim().toLowerCase() === email)) {
    return { ok: false, statusCode: 409, error: `${email} already holds an active staff role.` };
  }

  const added: StaffRosterMember = {
    id: newId,
    name,
    email,
    role: input.role,
    twoFactorEnabled: true,
    active: true,
  };
  return { ok: true, roster: [...roster, added], added };
}

export function updateStaffRosterRole(
  roster: StaffRosterMember[],
  targetId: string,
  nextRole: unknown,
  ownerEmail: string
): { ok: true; roster: StaffRosterMember[]; updated: StaffRosterMember } | { ok: false; statusCode: 400 | 403 | 404; error: string } {
  if (!isValidAdminRole(nextRole)) {
    return { ok: false, statusCode: 400, error: 'Invalid admin role.' };
  }
  const idx = roster.findIndex((m) => m.id === targetId);
  if (idx === -1) {
    return { ok: false, statusCode: 404, error: 'Staff member not found.' };
  }
  const target = roster[idx];
  const normalizedOwner = ownerEmail.trim().toLowerCase();
  if (target.email.trim().toLowerCase() === normalizedOwner && nextRole !== 'super_admin') {
    return {
      ok: false,
      statusCode: 403,
      error: 'The Primary Platform Owner role cannot be downgraded.',
    };
  }

  const updated: StaffRosterMember = { ...target, role: nextRole };
  const nextRoster = roster.map((m, i) => (i === idx ? updated : m));
  const activeSuperAdmins = nextRoster.filter((m) => m.active && m.role === 'super_admin').length;
  if (activeSuperAdmins === 0) {
    return {
      ok: false,
      statusCode: 400,
      error: 'At least one active Super Admin must remain in the roster.',
    };
  }
  return { ok: true, roster: nextRoster, updated };
}

export function removeStaffRosterMember(
  roster: StaffRosterMember[],
  targetId: string,
  actorEmail: string,
  ownerEmail: string
): { ok: true; roster: StaffRosterMember[]; removed: StaffRosterMember } | { ok: false; statusCode: 400 | 403 | 404; error: string } {
  const target = roster.find((m) => m.id === targetId);
  if (!target) {
    return { ok: false, statusCode: 404, error: 'Staff member not found.' };
  }

  const targetEmail = target.email.trim().toLowerCase();
  const normalizedActor = actorEmail.trim().toLowerCase();
  const normalizedOwner = ownerEmail.trim().toLowerCase();

  if (targetEmail === normalizedOwner) {
    return {
      ok: false,
      statusCode: 403,
      error: 'The Primary Platform Owner cannot be removed from the RBAC roster.',
    };
  }
  if (normalizedActor && targetEmail === normalizedActor) {
    return {
      ok: false,
      statusCode: 400,
      error: 'You cannot remove your own currently signed-in admin role.',
    };
  }

  const nextRoster = roster.filter((m) => m.id !== targetId);
  const activeSuperAdmins = nextRoster.filter((m) => m.active && m.role === 'super_admin').length;
  if (activeSuperAdmins === 0) {
    return {
      ok: false,
      statusCode: 400,
      error: 'At least one active Super Admin must remain in the roster.',
    };
  }

  return { ok: true, roster: nextRoster, removed: target };
}

export function validateStaffRosterReplacement(
  currentRoster: StaffRosterMember[],
  candidateRoster: unknown,
  actorEmail: string,
  ownerEmail: string
): { ok: true; roster: StaffRosterMember[]; removedMembers: StaffRosterMember[] } | { ok: false; statusCode: 400 | 403; error: string } {
  if (!Array.isArray(candidateRoster)) {
    return { ok: false, statusCode: 400, error: 'Invalid staff roster payload.' };
  }
  const normalizedOwner = ownerEmail.trim().toLowerCase();
  const normalizedActor = actorEmail.trim().toLowerCase();

  const seenEmails = new Set<string>();
  const sanitized: StaffRosterMember[] = [];
  for (const raw of candidateRoster) {
    if (!raw || typeof raw !== 'object') {
      return { ok: false, statusCode: 400, error: 'Invalid staff roster entry.' };
    }
    const item = raw as Partial<StaffRosterMember>;
    const email = String(item.email || '').trim().toLowerCase();
    const name = String(item.name || '').trim();
    if (!name || !email || !isValidAdminRole(item.role)) {
      return { ok: false, statusCode: 400, error: 'Each staff entry requires a valid name, email, and role.' };
    }
    if (seenEmails.has(email)) {
      return { ok: false, statusCode: 400, error: `Duplicate staff email "${email}" is not allowed.` };
    }
    seenEmails.add(email);
    sanitized.push({
      id: String(item.id || `staff-${email}`),
      name,
      email,
      role: item.role,
      twoFactorEnabled: item.twoFactorEnabled !== false,
      active: item.active !== false,
    });
  }

  const ownerEntry = sanitized.find((m) => m.email === normalizedOwner);
  if (!ownerEntry || ownerEntry.role !== 'super_admin' || !ownerEntry.active) {
    return {
      ok: false,
      statusCode: 403,
      error: 'The Primary Platform Owner must remain an active Super Admin.',
    };
  }
  if (normalizedActor && !sanitized.some((m) => m.email === normalizedActor && m.active)) {
    return {
      ok: false,
      statusCode: 400,
      error: 'You cannot remove your own currently signed-in admin role.',
    };
  }
  if (!sanitized.some((m) => m.active && m.role === 'super_admin')) {
    return {
      ok: false,
      statusCode: 400,
      error: 'At least one active Super Admin must remain in the roster.',
    };
  }

  const remainingIds = new Set(sanitized.filter((m) => m.active).map((m) => m.email));
  const removedMembers = currentRoster.filter((m) => !remainingIds.has(m.email.trim().toLowerCase()));
  return { ok: true, roster: sanitized, removedMembers };
}
