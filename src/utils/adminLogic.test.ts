import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addStaffRosterMember,
  adminSectionToRoutePath,
  calculateTeamRankings,
  canAccessSection,
  canViewRoomCredentials,
  filterAnnouncementsForPlayer,
  generateBracketMatches,
  hasPermission,
  isRegistrationClosed,
  removeStaffRosterMember,
  routePathToAdminSection,
  StaffRosterMember,
  updateStaffRosterRole,
  upsertMatchTeamScore,
  validateStaffRosterReplacement,
  validateTournamentInput,
} from './adminLogic';
import { ScoringRules } from './adminTypes';

const DEFAULT_RULES: ScoringRules = {
  killPoints: 1,
  placementPointsByRank: { 1: 10, 2: 6, 3: 5, 4: 4 },
  lateCheckinPenalty: 2,
};

test('RBAC isolates payment/gateway/delete actions to Super Admin while allowing Moderator moderation', () => {
  assert.equal(canAccessSection('super_admin', 'transactions'), true);
  assert.equal(canAccessSection('super_admin', 'settings'), true);
  assert.equal(canAccessSection('tournament_manager', 'tournaments'), true);
  assert.equal(canAccessSection('tournament_manager', 'transactions'), false);
  assert.equal(canAccessSection('moderator', 'reports'), true);
  assert.equal(canAccessSection('moderator', 'tournaments'), false);

  assert.equal(hasPermission('super_admin', 'delete_tournament'), true);
  assert.equal(hasPermission('tournament_manager', 'delete_tournament'), false);
  assert.equal(hasPermission('super_admin', 'manage_badges'), true);
  assert.equal(hasPermission('tournament_manager', 'manage_badges'), false);
  assert.equal(hasPermission('moderator', 'manage_badges'), false);
  assert.equal(hasPermission('moderator', 'manage_gateway'), false);
  assert.equal(hasPermission('moderator', 'ban_player'), true);
});

test('calculateTeamRankings aggregates kills, placement points, and penalties deterministically', () => {
  const ranked = calculateTeamRankings(
    [
      {
        status: 'completed',
        teamScores: [
          {
            teamId: 't1',
            teamName: 'TEAM VANGUARD',
            kills: 12,
            placementRank: 1,
            placementPts: 10,
            penaltyPts: 0,
            totalPts: 22,
          },
          {
            teamId: 't2',
            teamName: 'ORBITAL SQUAD',
            kills: 15,
            placementRank: 2,
            placementPts: 6,
            penaltyPts: 2,
            totalPts: 19,
          },
        ],
      },
      {
        status: 'cancelled',
        teamScores: [
          {
            teamId: 't2',
            teamName: 'ORBITAL SQUAD',
            kills: 40,
            placementRank: 1,
            placementPts: 10,
            penaltyPts: 0,
            totalPts: 50,
          },
        ],
      },
    ],
    DEFAULT_RULES
  );

  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].teamName, 'TEAM VANGUARD');
  assert.equal(ranked[0].totalPts, 22);
  assert.equal(ranked[1].teamName, 'ORBITAL SQUAD');
  assert.equal(ranked[1].totalPts, 19);
});

test('generateBracketMatches distributes teams evenly across groups', () => {
  const matches = generateBracketMatches({
    tournamentId: 'cyber-surge-spike-cup',
    tournamentTitle: 'Cyber Surge Spike Cup',
    format: '5v5',
    groupCount: 2,
    teams: [
      { id: '1', name: 'A1' },
      { id: '2', name: 'B1' },
      { id: '3', name: 'A2' },
      { id: '4', name: 'B2' },
    ],
    matchDateTimeIst: 'Dec 06 · 20:00 IST',
  });

  assert.equal(matches.length, 2);
  assert.equal(matches[0].groupName, 'Group A');
  assert.equal(matches[0].teamScores.length, 2);
  assert.equal(matches[1].groupName, 'Group B');
  assert.equal(matches[1].verifiedParticipantsOnly, true);
});

test('isRegistrationClosed auto-closes full tournaments and canViewRoomCredentials gates unverified, postponed, and pre-release players', () => {
  assert.equal(
    isRegistrationClosed({
      status: 'upcoming',
      published: true,
      registeredSlots: 32,
      maxSlots: 32,
      autoCloseOnFull: true,
    }),
    true
  );
  assert.equal(
    isRegistrationClosed({
      status: 'upcoming',
      published: true,
      registeredSlots: 30,
      maxSlots: 32,
      autoCloseOnFull: true,
    }),
    false
  );

  assert.equal(
    canViewRoomCredentials({
      match: { roomReleased: true, verifiedParticipantsOnly: true, status: 'live' },
      isParticipantVerified: false,
      isStaffViewer: false,
    }),
    false
  );
  assert.equal(
    canViewRoomCredentials({
      match: { roomReleased: true, verifiedParticipantsOnly: true, status: 'live' },
      isParticipantVerified: true,
      isStaffViewer: false,
    }),
    true
  );
  assert.equal(
    canViewRoomCredentials({
      match: { roomReleased: true, verifiedParticipantsOnly: true, status: 'postponed' },
      isParticipantVerified: true,
      isStaffViewer: false,
    }),
    false
  );
  assert.equal(
    canViewRoomCredentials({
      match: {
        roomReleased: true,
        verifiedParticipantsOnly: true,
        status: 'upcoming',
        roomReleaseAtIso: '2026-12-15T15:00:00.000Z',
      },
      isParticipantVerified: true,
      isStaffViewer: false,
      nowMs: Date.parse('2026-12-15T14:55:00.000Z'),
    }),
    false
  );
  assert.equal(
    canViewRoomCredentials({
      match: {
        roomReleased: true,
        verifiedParticipantsOnly: true,
        status: 'upcoming',
        roomReleaseAtIso: '2026-12-15T15:00:00.000Z',
      },
      isParticipantVerified: true,
      isStaffViewer: false,
      nowMs: Date.parse('2026-12-15T15:00:00.000Z'),
    }),
    true
  );
});

test('upsertMatchTeamScore calculates placement and penalty totals and updates existing teams', () => {
  const initial = upsertMatchTeamScore([], { teamName: 'Alpha Squad', kills: 9, placementRank: 1, penaltyPts: 0 }, DEFAULT_RULES);
  assert.equal(initial.length, 1);
  assert.equal(initial[0].placementPts, 10);
  assert.equal(initial[0].totalPts, 19);

  const updated = upsertMatchTeamScore(
    initial,
    { teamName: 'Alpha Squad', kills: 11, placementRank: 2, penaltyPts: 2 },
    DEFAULT_RULES
  );
  assert.equal(updated.length, 1);
  assert.equal(updated[0].placementPts, 6);
  assert.equal(updated[0].totalPts, 15);
});

test('filterAnnouncementsForPlayer delivers global broadcasts to all and tournament broadcasts only to participants', () => {
  const list = filterAnnouncementsForPlayer(
    [
      {
        id: 'a1',
        title: 'Global Maintenance',
        message: 'Server ready',
        category: 'announcement',
        audience: 'all',
        published: true,
        sentAt: '2026-12-13T10:00:00.000Z',
        authorName: 'Owner',
      },
      {
        id: 'a2',
        title: 'Apex Lobby Alert',
        message: 'Check in now',
        category: 'room_credentials',
        audience: 'tournament_participants',
        tournamentId: 'apex-clash-series-s4',
        published: true,
        sentAt: '2026-12-13T10:05:00.000Z',
        authorName: 'Owner',
      },
    ],
    ['other-tournament']
  );

  assert.equal(list.length, 1);
  assert.equal(list[0].id, 'a1');

  const participantList = filterAnnouncementsForPlayer(
    [
      {
        id: 'a2',
        title: 'Apex Lobby Alert',
        message: 'Check in now',
        category: 'room_credentials',
        audience: 'tournament_participants',
        tournamentId: 'apex-clash-series-s4',
        published: true,
        sentAt: '2026-12-13T10:05:00.000Z',
        authorName: 'Owner',
      },
    ],
    ['apex-clash-series-s4']
  );
  assert.equal(participantList.length, 1);
});

test('validateTournamentInput and admin route parser handle valid and invalid inputs', () => {
  assert.equal(
    validateTournamentInput({
      title: 'Ab',
      maxSlots: 32,
      maxPlayers: 128,
      entryFeeInr: 199,
      matchDateTimeIst: 'Dec 10 · 20:00 IST',
      sponsorReward: 'Sponsored Trophy',
    }).valid,
    false
  );
  assert.equal(
    validateTournamentInput({
      title: 'Neon Rush Cup',
      maxSlots: 32,
      maxPlayers: 128,
      entryFeeInr: 199,
      matchDateTimeIst: 'Dec 10 · 20:00 IST',
      sponsorReward: 'Sponsored Trophy + Peripherals',
    }).valid,
    true
  );

  assert.equal(routePathToAdminSection('/admin/login'), 'login');
  assert.equal(routePathToAdminSection('/admin'), 'overview');
  assert.equal(routePathToAdminSection('/admin/players-teams'), 'players_teams');
  assert.equal(adminSectionToRoutePath('players_teams'), '/admin/players-teams');
  assert.equal(routePathToAdminSection('/admin/payments'), 'transactions');
  assert.equal(routePathToAdminSection('/admin/transactions'), 'transactions');
  assert.equal(adminSectionToRoutePath('transactions'), '/admin/payments');
  assert.equal(routePathToAdminSection('/admin/audit-logs'), 'audit_logs');
  assert.equal(adminSectionToRoutePath('audit_logs'), '/admin/audit-logs');
});

test('staff RBAC roster helpers add, update, and remove roles while protecting Owner and self-session', () => {
  const ownerEmail = 'anwarjamal311280@gmail.com';
  const baseRoster: StaffRosterMember[] = [
    {
      id: 'staff-1',
      name: 'Owner',
      email: ownerEmail,
      role: 'super_admin',
      twoFactorEnabled: true,
      active: true,
    },
    {
      id: 'staff-2',
      name: 'Arjun',
      email: 'arjun.ops@arenax.esports',
      role: 'tournament_manager',
      twoFactorEnabled: true,
      active: true,
    },
  ];

  const added = addStaffRosterMember(
    baseRoster,
    { name: 'Second Admin', email: 'admin2@arenax.esports', role: 'super_admin' },
    'staff-3'
  );
  assert.equal(added.ok, true);
  if (!added.ok) return;
  assert.equal(added.roster.length, 3);

  const downgradeOwner = updateStaffRosterRole(added.roster, 'staff-1', 'moderator', ownerEmail);
  assert.equal(downgradeOwner.ok, false);

  const removeOwner = removeStaffRosterMember(added.roster, 'staff-1', 'admin2@arenax.esports', ownerEmail);
  assert.equal(removeOwner.ok, false);
  if (!removeOwner.ok) assert.equal(removeOwner.statusCode, 403);

  const removeSelf = removeStaffRosterMember(added.roster, 'staff-3', 'admin2@arenax.esports', ownerEmail);
  assert.equal(removeSelf.ok, false);
  if (!removeSelf.ok) assert.equal(removeSelf.statusCode, 400);

  const removedStaff = removeStaffRosterMember(added.roster, 'staff-2', 'admin2@arenax.esports', ownerEmail);
  assert.equal(removedStaff.ok, true);
  if (removedStaff.ok) {
    assert.equal(removedStaff.roster.length, 2);
    assert.equal(removedStaff.removed.email, 'arjun.ops@arenax.esports');
  }

  const bulkCheck = validateStaffRosterReplacement(
    added.roster,
    [added.roster[0], added.roster[2]],
    ownerEmail,
    ownerEmail
  );
  assert.equal(bulkCheck.ok, true);
  if (bulkCheck.ok) {
    assert.equal(bulkCheck.removedMembers.length, 1);
    assert.equal(bulkCheck.removedMembers[0].email, 'arjun.ops@arenax.esports');
  }
});
