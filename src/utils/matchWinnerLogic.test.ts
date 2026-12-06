import assert from 'node:assert/strict';
import test from 'node:test';
import { SEED_SCORING_RULES } from '../data/adminSeed';
import { MatchItem, RegisteredPlayer, TeamRecord } from './adminTypes';
import {
  applyMatchWinnerSelection,
  buildFormatContenderOptions,
  clearMatchWinnerSelection,
  getFormatWinnerConfig,
} from './matchWinnerLogic';

function makeMatch(overrides: Partial<MatchItem> = {}): MatchItem {
  return {
    id: 'm-test-1',
    tournamentId: 'tour-1',
    tournamentTitle: 'Free Fire MAX Cup',
    roundNumber: 1,
    roundName: 'Grand Finals',
    groupName: 'Group A',
    bracketSlot: 'Group A · Match 1',
    matchDateTimeIst: 'Dec 06 · 20:00 IST',
    status: 'live',
    roomId: 'AX-112233',
    passcode: '4455',
    roomReleaseScheduledAt: '15 mins prior',
    roomReleased: true,
    verifiedParticipantsOnly: true,
    teamScores: [],
    updatedAt: '2026-12-06T00:00:00.000Z',
    ...overrides,
  };
}

test('getFormatWinnerConfig tailors labels and head-to-head scoring flags per tournament format', () => {
  const solo = getFormatWinnerConfig('Solo');
  assert.equal(solo.contenderNoun, 'Solo Player');
  assert.equal(solo.supportsHeadToHeadScore, false);

  const duo = getFormatWinnerConfig('Duo');
  assert.equal(duo.contenderNoun, 'Duo Pair');

  const squadCs = getFormatWinnerConfig('Squad', 'Clash Squad · 4v4 Custom Room');
  assert.equal(squadCs.supportsHeadToHeadScore, true);

  const fiveVFive = getFormatWinnerConfig('5v5');
  assert.equal(fiveVFive.contenderNoun, '5v5 Team');
  assert.equal(fiveVFive.supportsHeadToHeadScore, true);
});

test('buildFormatContenderOptions pulls Solo players vs Squad/Duo/5v5 teams cleanly without duplicates', () => {
  const players: RegisteredPlayer[] = [
    {
      id: 'pl-1',
      ign: 'Kaze_AX',
      gameUid: '514892031',
      email: 'kaze@example.com',
      gameId: 'free-fire-max',
      teamId: 'tm-1',
      teamName: 'CYBER DRIFT',
      tournamentId: 'tour-1',
      tournamentTitle: 'Cup',
      verificationStatus: 'verified',
      registrationApproved: true,
      ageCategory: 'adult_18_plus',
      joinedAt: '2026-12-06T00:00:00.000Z',
    },
    {
      id: 'pl-banned',
      ign: 'Cheater99',
      gameUid: '999999',
      email: 'cheat@example.com',
      gameId: 'free-fire-max',
      teamId: 'tm-bad',
      teamName: 'BAN SQUAD',
      tournamentId: 'tour-1',
      tournamentTitle: 'Cup',
      verificationStatus: 'banned',
      registrationApproved: false,
      ageCategory: 'adult_18_plus',
      joinedAt: '2026-12-06T00:00:00.000Z',
    },
  ];
  const teams: TeamRecord[] = [
    {
      id: 'tm-1',
      name: 'CYBER DRIFT',
      gameId: 'free-fire-max',
      captainIgn: 'Kaze_AX',
      captainUid: '514892031',
      tournamentId: 'tour-1',
      tournamentTitle: 'Cup',
      groupName: 'Group A',
      members: [{ ign: 'Kaze_AX', gameUid: '514892031', role: 'Captain' }],
      status: 'approved',
      createdAt: '2026-12-06T00:00:00.000Z',
    },
  ];

  const soloOpts = buildFormatContenderOptions({
    format: 'Solo',
    match: makeMatch(),
    teams,
    players,
  });
  assert.equal(soloOpts.length, 1);
  assert.equal(soloOpts[0].name, 'Kaze_AX');
  assert.match(soloOpts[0].subtitle, /514892031/);

  const squadOpts = buildFormatContenderOptions({
    format: 'Squad',
    match: makeMatch({
      teamScores: [
        {
          teamId: 'tm-1',
          teamName: 'CYBER DRIFT',
          kills: 5,
          placementRank: 2,
          placementPts: 9,
          penaltyPts: 0,
          totalPts: 14,
        },
        {
          teamId: 'seed-2',
          teamName: 'ORBITAL SQUAD',
          kills: 4,
          placementRank: 1,
          placementPts: 12,
          penaltyPts: 0,
          totalPts: 16,
        },
      ],
    }),
    teams,
    players,
  });
  assert.equal(squadOpts.length, 2);
  assert.equal(squadOpts[0].name, 'CYBER DRIFT');
  assert.equal(squadOpts[1].name, 'ORBITAL SQUAD');
});

test('applyMatchWinnerSelection promotes chosen winner to #1, sets runner-up #2, and recalculates points', () => {
  const match = makeMatch({
    teamScores: [
      {
        teamId: 'tm-a',
        teamName: 'ALPHA FIVE',
        kills: 8,
        placementRank: 1,
        placementPts: 12,
        penaltyPts: 0,
        totalPts: 20,
      },
      {
        teamId: 'tm-b',
        teamName: 'OMEGA FIVE',
        kills: 6,
        placementRank: 2,
        placementPts: 9,
        penaltyPts: 0,
        totalPts: 15,
      },
    ],
  });

  const invalid = applyMatchWinnerSelection({
    match,
    format: '5v5',
    winnerName: 'OMEGA FIVE',
    runnerUpName: 'OMEGA FIVE',
    actorName: 'Anwar Jamal',
    scoringRules: SEED_SCORING_RULES,
  });
  assert.equal(invalid.ok, false);

  const res = applyMatchWinnerSelection({
    match,
    format: '5v5',
    winnerId: 'tm-b',
    winnerName: 'OMEGA FIVE',
    runnerUpId: 'tm-a',
    runnerUpName: 'ALPHA FIVE',
    winnerKills: 11,
    scoreline: '2 - 1 (BO3)',
    actorName: 'Anwar Jamal',
    scoringRules: SEED_SCORING_RULES,
    nowIso: '2026-12-06T12:00:00.000Z',
  });

  assert.equal(res.ok, true);
  if (!res.ok) return;

  assert.equal(res.updatedMatch.status, 'completed');
  assert.equal(res.updatedMatch.winnerName, 'OMEGA FIVE');
  assert.equal(res.updatedMatch.winnerFormat, '5v5');
  assert.equal(res.updatedMatch.runnerUpName, 'ALPHA FIVE');
  assert.equal(res.updatedMatch.winnerScoreline, '2 - 1 (BO3)');
  assert.equal(res.updatedMatch.teamScores[0].teamName, 'OMEGA FIVE');
  assert.equal(res.updatedMatch.teamScores[0].placementRank, 1);
  assert.equal(res.updatedMatch.teamScores[0].kills, 11);
  assert.equal(res.updatedMatch.teamScores[0].totalPts, 23); // 11 kills + 12 placementRank #1
  assert.equal(res.updatedMatch.teamScores[1].teamName, 'ALPHA FIVE');
  assert.equal(res.updatedMatch.teamScores[1].placementRank, 2);

  const cleared = clearMatchWinnerSelection(res.updatedMatch);
  assert.equal(cleared.winnerName, undefined);
  assert.equal(cleared.status, 'live');
});
