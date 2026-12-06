import assert from 'node:assert/strict';
import test from 'node:test';
import { SEED_SCORING_RULES } from '../data/adminSeed';
import { AdminTournament, MatchItem, TeamRecord } from './adminTypes';
import {
  buildHallOfFameEntries,
  clampCarouselIndex,
  filterHallOfFameEntries,
  mergeHallOfFameSources,
  stepCarouselIndex,
} from './hallOfFameLogic';

function makeTournament(overrides: Partial<AdminTournament> = {}): AdminTournament {
  return {
    id: 'tour-1',
    title: 'Bermuda Winter Cup',
    gameId: 'free-fire-max',
    gameLabel: 'FREE FIRE MAX · SQUAD',
    format: 'Squad',
    mapOrFormat: 'Bermuda + Purgatory',
    matchMode: 'Battle Royale',
    status: 'completed',
    published: true,
    featured: true,
    bannerUrl: '/src/assets/images/game_freefire_max_1796130387529.jpg',
    registrationOpensAt: '2026-11-20T10:00',
    registrationClosesAt: '2026-11-25T18:00',
    matchDateTimeIst: 'Nov 25 · 20:00 IST',
    scheduleLabel: 'Nov 25 · 20:00 IST',
    entryFeeInr: 0,
    sponsorReward: 'Sponsored Trophy',
    rulesText: 'Handheld only.',
    eligibilityText: 'Open',
    maxPlayers: 48,
    maxSlots: 12,
    registeredSlots: 12,
    slotUnit: 'Squads',
    autoCloseOnFull: true,
    createdAt: '2026-11-20T00:00:00.000Z',
    updatedAt: '2026-11-25T22:00:00.000Z',
    ...overrides,
  };
}

function makeMatch(overrides: Partial<MatchItem> = {}): MatchItem {
  return {
    id: 'm-1',
    tournamentId: 'tour-1',
    tournamentTitle: 'Bermuda Winter Cup',
    roundNumber: 1,
    roundName: 'Grand Finals',
    groupName: 'Group A',
    bracketSlot: 'Slot 1',
    matchDateTimeIst: 'Nov 25 · 20:00 IST',
    roomId: '882190',
    passcode: 'AX99',
    roomReleaseScheduledAt: '2026-11-25T19:45',
    roomReleased: true,
    verifiedParticipantsOnly: true,
    status: 'completed',
    teamScores: [
      { teamId: 'tm-1', teamName: 'NovaX Squad', kills: 14, placementRank: 1, placementPts: 12, penaltyPts: 0, totalPts: 26 },
      { teamId: 'tm-2', teamName: 'Vortex Four', kills: 9, placementRank: 2, placementPts: 9, penaltyPts: 0, totalPts: 18 },
    ],
    updatedAt: '2026-11-25T22:00:00.000Z',
    ...overrides,
  };
}

test('buildHallOfFameEntries extracts champions strictly from published completed tournaments', () => {
  const tournaments: AdminTournament[] = [
    makeTournament({ id: 'tour-1', title: 'Completed Cup', updatedAt: '2026-11-25T22:00:00.000Z' }),
    makeTournament({ id: 'tour-2', title: 'Draft Completed', published: false }),
    makeTournament({ id: 'tour-3', title: 'Live Cup', status: 'live' }),
    makeTournament({ id: 'tour-4', title: 'No Scores Yet', status: 'completed' }),
    makeTournament({
      id: 'tour-5',
      title: 'Kalahari Duo Finals',
      format: 'Duo',
      updatedAt: '2026-12-01T21:00:00.000Z',
    }),
  ];

  const matches: MatchItem[] = [
    makeMatch({ tournamentId: 'tour-1' }),
    makeMatch({
      id: 'm-5',
      tournamentId: 'tour-5',
      teamScores: [
        { teamId: 'tm-3', teamName: 'Solaris Duo', kills: 11, placementRank: 1, placementPts: 12, penaltyPts: 0, totalPts: 23 },
      ],
    }),
  ];

  const teams: TeamRecord[] = [
    {
      id: 'tm-1',
      name: 'NovaX Squad',
      gameId: 'free-fire-max',
      captainIgn: 'NovaLeader',
      captainUid: '11223344',
      tournamentId: 'tour-1',
      tournamentTitle: 'Completed Cup',
      members: [{ ign: 'NovaLeader', gameUid: '11223344', role: 'Captain' }],
      status: 'approved',
      groupName: 'Group A',
      createdAt: '2026-11-20T00:00:00.000Z',
    },
  ];

  const entries = buildHallOfFameEntries({
    tournaments,
    matches,
    teams,
    players: [],
    publications: [],
    scoringRules: SEED_SCORING_RULES,
  });

  assert.equal(entries.length, 2);
  assert.equal(entries[0].tournamentId, 'tour-5');
  assert.equal(entries[0].championSquad, 'Solaris Duo');
  assert.equal(entries[1].tournamentId, 'tour-1');
  assert.equal(entries[1].championSquad, 'NovaX Squad');
  assert.equal(entries[1].championCaptain, 'NovaLeader');
  assert.equal(entries[1].runnerUpSquad, 'Vortex Four');
  assert.equal(entries[1].totalPts, 26);
});

test('filterHallOfFameEntries and mergeHallOfFameSources handle filtering and deduplication cleanly', () => {
  const squadEntry = buildHallOfFameEntries({
    tournaments: [makeTournament({ id: 't-sq', format: 'Squad' })],
    matches: [makeMatch({ tournamentId: 't-sq' })],
    teams: [],
    players: [],
    publications: [],
    scoringRules: SEED_SCORING_RULES,
  })[0];

  const duoEntry = buildHallOfFameEntries({
    tournaments: [makeTournament({ id: 't-duo', format: 'Duo', updatedAt: '2026-12-02T10:00:00.000Z' })],
    matches: [makeMatch({ tournamentId: 't-duo' })],
    teams: [],
    players: [],
    publications: [],
    scoringRules: SEED_SCORING_RULES,
  })[0];

  const merged = mergeHallOfFameSources([squadEntry], [squadEntry, duoEntry]);
  assert.equal(merged.length, 2);
  assert.equal(filterHallOfFameEntries(merged, 'all').length, 2);
  assert.equal(filterHallOfFameEntries(merged, 'Duo').length, 1);
  assert.equal(filterHallOfFameEntries(merged, 'Solo').length, 0);
});

test('carousel stepping and clamping wrap safely for single and multi-card viewports', () => {
  assert.equal(clampCarouselIndex(5, 4, 2), 2);
  assert.equal(clampCarouselIndex(-1, 4, 2), 0);
  assert.equal(stepCarouselIndex(0, -1, 4, 2), 2);
  assert.equal(stepCarouselIndex(2, 1, 4, 2), 0);
  assert.equal(stepCarouselIndex(0, 1, 1, 2), 0);
});
