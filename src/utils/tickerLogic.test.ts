import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLobbyCodeBroadcast,
  buildMatchStatusBroadcast,
  buildWinnerDeclaredBroadcast,
  deriveBaselineTickerItems,
  mergeTickerItems,
} from './tickerLogic';

test('buildLobbyCodeBroadcast formats match number from room ID or match ID and routes to my-matches', () => {
  const withRoom = buildLobbyCodeBroadcast({
    matchId: 'm-ab12cd',
    roomId: 'AX-1234',
    tournamentId: 't-1',
    tournamentTitle: 'ArenaX Pro Invitational S4',
    roundName: 'Finals',
    timestamp: '2026-12-03T10:00:00.000Z',
  });
  assert.equal(withRoom.type, 'lobby_code');
  assert.equal(withRoom.targetSection, 'my-matches');
  assert.equal(
    withRoom.message,
    'Match #1234 Lobby Code Generated — ArenaX Pro Invitational S4 · Finals'
  );

  const withoutDigits = buildLobbyCodeBroadcast({
    matchId: 'm-98xy',
    tournamentId: 't-1',
    tournamentTitle: 'Bermuda Clash Squad Cup',
  });
  assert.match(withoutDigits.message, /^Match #98XY Lobby Code Generated/);
});

test('buildWinnerDeclaredBroadcast formats winner announcement cleanly and routes to leaderboard', () => {
  const withSquad = buildWinnerDeclaredBroadcast({
    tournamentId: 't-1',
    tournamentTitle: 'Bermuda Clash Squad Cup',
    winnerSquad: 'TEAM VANGUARD',
  });
  assert.equal(withSquad.type, 'winner_declared');
  assert.equal(withSquad.targetSection, 'leaderboard');
  assert.equal(
    withSquad.message,
    'Winner declared for Bermuda Clash Squad Cup — TEAM VANGUARD'
  );

  const generic = buildWinnerDeclaredBroadcast({
    tournamentId: 't-2',
    tournamentTitle: 'Kalahari Rush Duo Open',
  });
  assert.equal(generic.message, 'Winner declared for Kalahari Rush Duo Open');
});

test('deriveBaselineTickerItems creates truthful entries from published tournaments without fake stats', () => {
  const items = deriveBaselineTickerItems([
    {
      id: 't-live',
      title: 'Bermuda Clash Squad Cup',
      status: 'live',
      published: true,
      entryFeeInr: 299,
      matchDateTimeIst: 'Dec 03 · 18:30 IST',
      registeredSlots: 0,
      maxSlots: 32,
      slotUnit: 'Squads',
      updatedAt: '2026-12-03T00:00:00.000Z',
    },
    {
      id: 't-draft',
      title: 'Draft Secret Cup',
      status: 'draft',
      published: false,
      entryFeeInr: 0,
      matchDateTimeIst: 'Dec 04 · 20:00 IST',
      registeredSlots: 0,
      maxSlots: 16,
      slotUnit: 'Teams',
      updatedAt: '2026-12-03T00:00:00.000Z',
    },
    {
      id: 't-free',
      title: 'Apex Clash Series S4',
      status: 'upcoming',
      published: true,
      entryFeeInr: 0,
      matchDateTimeIst: 'Dec 03 · 20:00 IST',
      registeredSlots: 0,
      maxSlots: 48,
      slotUnit: 'Slots',
      updatedAt: '2026-12-03T00:00:00.000Z',
    },
  ]);

  assert.equal(items.length, 2);
  assert.equal(items[0].tag, 'LIVE CHECK-IN');
  assert.match(items[0].message, /Bermuda Clash Squad Cup Lobby Open \(0\/32 Squads\)/);
  assert.equal(items[1].tag, 'OPEN BRACKET');
  assert.match(items[1].message, /Free Entry \(₹0\)/);
});

test('mergeTickerItems prioritizes live events, deduplicates messages, and enforces cap', () => {
  const live1 = buildMatchStatusBroadcast({
    matchId: 'm-1234',
    roomId: 'AX-1234',
    status: 'live',
    tournamentId: 't-1',
    tournamentTitle: 'Apex Clash Series S4',
  });
  const liveDup = { ...live1, id: 'different-id-same-msg' };
  const base = deriveBaselineTickerItems([
    {
      id: 't-1',
      title: 'Apex Clash Series S4',
      status: 'upcoming',
      published: true,
      entryFeeInr: 0,
      matchDateTimeIst: 'Dec 03 · 20:00 IST',
      registeredSlots: 0,
      maxSlots: 48,
      slotUnit: 'Slots',
      updatedAt: '2026-12-03T00:00:00.000Z',
    },
  ]);

  const merged = mergeTickerItems([live1, liveDup], base, 5);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, live1.id);
  assert.equal(merged[1].id, base[0].id);
});
