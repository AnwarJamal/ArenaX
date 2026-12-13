import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  SEED_ADMIN_SETTINGS,
  SEED_ANNOUNCEMENTS,
  SEED_AUDIT_LOGS,
  SEED_LEADERBOARD_PUBLICATIONS,
  SEED_MATCHES,
  SEED_PLAYERS,
  SEED_REPORTS,
  SEED_SCORE_AUDITS,
  SEED_SCORING_RULES,
  SEED_TEAMS,
  SEED_TOURNAMENTS,
  SEED_TRANSACTIONS,
  SEED_WEBSITE_SETTINGS,
} from '../data/adminSeed';
import { createDefaultManualMerchantConfig } from '../utils/manualPaymentLogic';
import { ArenaXFileStore, migratePersistedState } from './persistentStore';

function buildDefaults() {
  return {
    claimedAdminCredential: null,
    tournaments: structuredClone(SEED_TOURNAMENTS),
    matches: structuredClone(SEED_MATCHES),
    scoringRules: structuredClone(SEED_SCORING_RULES),
    scoreAuditHistory: structuredClone(SEED_SCORE_AUDITS),
    leaderboardPublications: structuredClone(SEED_LEADERBOARD_PUBLICATIONS),
    players: structuredClone(SEED_PLAYERS),
    teams: structuredClone(SEED_TEAMS),
    transactions: structuredClone(SEED_TRANSACTIONS),
    reports: structuredClone(SEED_REPORTS),
    announcements: structuredClone(SEED_ANNOUNCEMENTS),
    websiteSettings: structuredClone(SEED_WEBSITE_SETTINGS),
    adminSettings: structuredClone(SEED_ADMIN_SETTINGS),
    auditLogs: structuredClone(SEED_AUDIT_LOGS),
    gatewayConfig: {
      provider: 'Razorpay' as const,
      mode: 'sandbox' as const,
      hostedCheckoutOnly: true,
      enabledMethods: {
        upi: true,
        qr: true,
        debit_card: true,
        credit_card: true,
        net_banking: true,
      },
      businessEntityName: 'ArenaX Esports Events Pvt. Ltd.',
      adultEligibilityAttested: true,
      gstinMasked: '27AABCA9021K1Z5',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
    manualMerchantConfig: createDefaultManualMerchantConfig(),
    manualPayments: [],
    manualVerificationLogs: [],
    userWallets: {},
    walletLedgers: {},
    deviceBindings: {},
    accountDevices: {},
    playerProfilesByUid: {},
    tickerBroadcasts: [],
  };
}

test('ArenaXFileStore persists and restores tournaments, wallets, device bindings, and admin credentials across restarts', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'arenax-store-'));
  try {
    const defaults = buildDefaults();
    const store1 = new ArenaXFileStore(tempDir);
    const loaded1 = store1.load(defaults);
    loaded1.claimedAdminCredential = { salt: 'abc', hash: 'def' };
    loaded1.tournaments.unshift({
      ...defaults.tournaments[0],
      id: 'persisted-cup-s5',
      title: 'Persisted Cup S5',
      description: 'Survives restart',
    });
    loaded1.deviceBindings['dev-1'] = {
      deviceId: 'dev-1',
      ownerUid: 'uid-1',
      email: 'player@example.com',
      emailMasked: 'pl***@example.com',
      boundAt: '2026-12-13T00:00:00.000Z',
    };

    store1.bindSnapshotProvider(() => loaded1);
    store1.flushNow();

    const store2 = new ArenaXFileStore(tempDir);
    const loaded2 = store2.load(buildDefaults());
    assert.equal(loaded2.claimedAdminCredential?.hash, 'def');
    assert.equal(loaded2.tournaments[0].id, 'persisted-cup-s5');
    assert.equal(loaded2.tournaments[0].description, 'Survives restart');
    assert.equal(loaded2.deviceBindings['dev-1']?.ownerUid, 'uid-1');
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('migratePersistedState safely backfills missing tournament descriptions and announcement audience', () => {
  const defaults = buildDefaults();
  const legacyTournament = { ...defaults.tournaments[0] };
  delete legacyTournament.description;

  const migrated = migratePersistedState(
    {
      tournaments: [legacyTournament],
      announcements: [
        {
          id: 'ann-1',
          title: 'Lobby Alert',
          message: 'Room ready',
          category: 'room_credentials',
          tournamentId: 'apex-clash-series-s4',
          published: true,
          sentAt: '2026-12-13T00:00:00.000Z',
          authorName: 'Owner',
        },
      ],
    },
    defaults
  );

  assert.ok(migrated.tournaments[0].description && migrated.tournaments[0].description.length > 0);
  assert.equal(migrated.announcements[0].audience, 'tournament_participants');
});
