import test from 'node:test';
import assert from 'node:assert/strict';
import { SEED_WEBSITE_SETTINGS } from '../data/adminSeed';
import { AdminTournament, LeaderboardPublication, MatchItem, ScoreAuditEntry } from './adminTypes';
import { TickerBroadcastItem } from './tickerLogic';
import {
  removeTournamentReferences,
  resetTournamentCollections,
} from './tournamentResetLogic';

const SAMPLE_TOURNAMENT: AdminTournament = {
  id: 'ff-max-cup-1',
  title: 'Free Fire MAX Cup',
  description: 'Test bracket',
  gameId: 'free-fire-max',
  gameLabel: 'FREE FIRE MAX · SQUAD',
  format: 'Squad',
  mapOrFormat: 'Bermuda',
  matchMode: 'Battle Royale · Squad',
  status: 'upcoming',
  published: true,
  featured: true,
  bannerUrl: '/banner.jpg',
  registrationOpensAt: '2026-12-01T10:00',
  registrationClosesAt: '2026-12-10T18:00',
  matchDateTimeIst: 'Dec 10 · 19:00 IST',
  scheduleLabel: 'Dec 10 · 19:00 IST',
  entryFeeInr: 0,
  sponsorReward: 'Trophy',
  rulesText: 'Handheld only',
  eligibilityText: '18+',
  maxPlayers: 48,
  maxSlots: 12,
  registeredSlots: 4,
  slotUnit: 'Squads',
  autoCloseOnFull: true,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

const SAMPLE_MATCH: MatchItem = {
  id: 'm-1',
  tournamentId: 'ff-max-cup-1',
  tournamentTitle: 'Free Fire MAX Cup',
  format: 'Squad',
  roundNumber: 1,
  roundName: 'Round 1',
  groupName: 'Group A',
  bracketSlot: 'Group A · #1',
  matchDateTimeIst: 'Dec 10 · 19:00 IST',
  status: 'live',
  roomId: 'AX-123456',
  passcode: '4321',
  roomReleaseScheduledAt: '15 mins prior',
  roomReleased: true,
  verifiedParticipantsOnly: true,
  teamScores: [],
  updatedAt: '2026-12-01T00:00:00.000Z',
};

const SAMPLE_PUB: LeaderboardPublication = {
  tournamentId: 'ff-max-cup-1',
  tournamentTitle: 'Free Fire MAX Cup',
  published: true,
  resultScreenshotUrl: '',
  updatedAt: '2026-12-01T00:00:00.000Z',
  updatedBy: 'Owner',
};

const SAMPLE_AUDIT: ScoreAuditEntry = {
  id: 'sa-1',
  tournamentId: 'ff-max-cup-1',
  tournamentTitle: 'Free Fire MAX Cup',
  matchId: 'm-1',
  teamName: 'Alpha Squad',
  previousTotal: 0,
  newTotal: 15,
  reason: 'Verified scorecard',
  actorName: 'Owner',
  actorRole: 'super_admin',
  timestamp: '2026-12-01T00:00:00.000Z',
};

test('resetTournamentCollections clears tournaments, matches, score audits, leaderboards, featured IDs, and tournament ticker items while keeping general announcements', () => {
  const broadcasts: TickerBroadcastItem[] = [
    {
      id: 'tick-1',
      type: 'match_live',
      tag: 'MATCH LIVE',
      message: 'Match live',
      targetSection: 'tournaments',
      tournamentId: 'ff-max-cup-1',
      matchId: 'm-1',
      timestamp: '2026-12-01T00:00:00.000Z',
    },
    {
      id: 'tick-global',
      type: 'announcement',
      tag: 'NOTICE',
      message: 'Server maintenance complete',
      targetSection: 'tournaments',
      timestamp: '2026-12-01T00:00:00.000Z',
    },
  ];

  const result = resetTournamentCollections({
    tournaments: [SAMPLE_TOURNAMENT],
    matches: [SAMPLE_MATCH],
    scoreAuditHistory: [SAMPLE_AUDIT],
    leaderboardPublications: [SAMPLE_PUB],
    tickerBroadcasts: broadcasts,
    websiteSettings: {
      ...structuredClone(SEED_WEBSITE_SETTINGS),
      featuredTournamentIds: ['ff-max-cup-1'],
    },
  });

  assert.equal(result.tournaments.length, 0);
  assert.equal(result.matches.length, 0);
  assert.equal(result.scoreAuditHistory.length, 0);
  assert.equal(result.leaderboardPublications.length, 0);
  assert.deepEqual(result.websiteSettings.featuredTournamentIds, []);
  assert.equal(result.tickerBroadcasts.length, 1);
  assert.equal(result.tickerBroadcasts[0].id, 'tick-global');
  assert.deepEqual(result.counts, {
    tournamentsCleared: 1,
    matchesCleared: 1,
    scoreAuditsCleared: 1,
    leaderboardCleared: 1,
    broadcastsCleared: 1,
  });
});

test('removeTournamentReferences removes orphaned matches, leaderboard entries, broadcasts, and featured IDs for a deleted tournament', () => {
  const otherMatch: MatchItem = {
    ...SAMPLE_MATCH,
    id: 'm-2',
    tournamentId: 'other-cup',
  };
  const result = removeTournamentReferences('ff-max-cup-1', {
    matches: [SAMPLE_MATCH, otherMatch],
    leaderboardPublications: [SAMPLE_PUB],
    tickerBroadcasts: [
      {
        id: 'tick-1',
        type: 'tournament_update',
        tag: 'UPDATE',
        message: 'Updated',
        targetSection: 'tournaments',
        tournamentId: 'ff-max-cup-1',
        timestamp: '2026-12-01T00:00:00.000Z',
      },
    ],
    websiteSettings: {
      ...structuredClone(SEED_WEBSITE_SETTINGS),
      featuredTournamentIds: ['ff-max-cup-1', 'other-cup'],
    },
  });

  assert.deepEqual(result.matches.map((m) => m.id), ['m-2']);
  assert.equal(result.leaderboardPublications.length, 0);
  assert.equal(result.tickerBroadcasts.length, 0);
  assert.deepEqual(result.websiteSettings.featuredTournamentIds, ['other-cup']);
});
