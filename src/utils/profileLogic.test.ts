import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computePlayerCareerStats,
  getProfileCompletionStatus,
  normalizeTacticalRole,
  validatePlayerProfileInput,
} from './profileLogic';

test('validatePlayerProfileInput validates IGN, Squad Name, Free Fire UID, and Bio cleanly', () => {
  const valid = validatePlayerProfileInput({
    ign: '  Kaze_AX  ',
    squadName: ' CYBER DRIFT ',
    uid: '514892031',
    region: 'South Asia (IST)',
    tacticalRole: 'IGL',
    bio: 'Bermuda IGL & Shotcaller',
  });
  assert.equal(valid.valid, true);
  if (valid.valid) {
    assert.equal(valid.sanitized.ign, 'Kaze_AX');
    assert.equal(valid.sanitized.squadName, 'CYBER DRIFT');
    assert.equal(valid.sanitized.uid, '514892031');
    assert.equal(valid.sanitized.tacticalRole, 'IGL');
    assert.equal(valid.sanitized.bio, 'Bermuda IGL & Shotcaller');
  }

  const badIgn = validatePlayerProfileInput({
    ign: 'A',
    squadName: 'CYBER DRIFT',
    uid: '514892031',
    region: 'South Asia (IST)',
  });
  assert.equal(badIgn.valid, false);

  const badUid = validatePlayerProfileInput({
    ign: 'Kaze_AX',
    squadName: 'CYBER DRIFT',
    uid: '12',
    region: 'South Asia (IST)',
  });
  assert.equal(badUid.valid, false);

  const badBio = validatePlayerProfileInput({
    ign: 'Kaze_AX',
    squadName: 'CYBER DRIFT',
    uid: '514892031',
    region: 'South Asia (IST)',
    bio: 'x'.repeat(161),
  });
  assert.equal(badBio.valid, false);
});

test('normalizeTacticalRole falls back safely to Rusher on unknown values', () => {
  assert.equal(normalizeTacticalRole('sniper'), 'Sniper');
  assert.equal(normalizeTacticalRole('unknown-role'), 'Rusher');
});

test('computePlayerCareerStats computes real zero-fake totals from matches, passes, tournaments, and wallet', () => {
  const stats = computePlayerCareerStats({
    profile: {
      ign: 'Kaze_AX',
      squadName: 'CYBER DRIFT',
      uid: '514892031',
      region: 'South Asia (IST)',
    },
    registeredMatches: [
      {
        tournamentId: 't-1',
        title: 'Bermuda Cup',
        gameLabel: 'FREE FIRE MAX · SQUAD',
        scheduleLabel: 'Today',
        squadName: 'CYBER DRIFT',
        captainIgn: 'Kaze_AX',
        roomId: 'AX-112233',
        passcode: '4455',
        roomUnlocked: true,
        checkedIn: true,
        joinedAt: 'Just now',
      },
    ],
    transactions: [
      {
        id: 'tx-1',
        orderId: 'ord-1',
        referenceId: 'ref-1',
        tournamentId: 't-1',
        tournamentTitle: 'Bermuda Cup',
        gameLabel: 'FREE FIRE MAX',
        squadName: 'CYBER DRIFT',
        captainIgn: 'Kaze_AX',
        playerUid: '514892031',
        ageCategory: 'adult_18_plus',
        method: 'upi',
        status: 'success',
        breakdown: {
          baseFeeInr: 100,
          platformServiceFeeInr: 0,
          gstInr: 0,
          totalPayableInr: 100,
          isFreeEntry: false,
        },
        gateway: 'razorpay_sandbox',
        createdAt: '2026-12-06T00:00:00Z',
        updatedAt: '2026-12-06T00:00:00Z',
      },
    ],
    manualSubmissions: [
      {
        id: 'mp-1',
        transactionId: 'tx-2',
        referenceId: 'ref-2',
        ownerUid: 'u-1',
        tournamentId: 't-2',
        tournamentTitle: 'Purgatory Clash',
        gameLabel: 'FREE FIRE MAX',
        squadName: 'CYBER DRIFT',
        captainIgn: 'Kaze_AX',
        playerUid: '514892031',
        submittedAmountInr: 50,
        expectedAmountInr: 50,
        transactionRef: '412345678901',
        normalizedRef: '412345678901',
        proofImageUrl: 'data:image/png;base64,AAA',
        status: 'pending',
        createdAt: '2026-12-06T00:00:00Z',
        updatedAt: '2026-12-06T00:00:00Z',
      },
    ],
    wallet: {
      uid: 'u-1',
      email: 'kaze@arenax.test',
      balanceInr: 450,
      totalDepositedInr: 550,
      totalSpentInr: 100,
      totalRefundedInr: 0,
      status: 'active',
      updatedAt: '2026-12-06T00:00:00Z',
    },
    tournaments: [
      {
        id: 't-1',
        title: 'Bermuda Cup',
        gameId: 'free-fire-max',
        gameLabel: 'FREE FIRE MAX',
        modeLabel: 'SQUAD',
        status: 'completed',
        image: '/img.jpg',
        scheduleLabel: 'Done',
        prizePool: 'Trophy',
        entryFee: 'Free',
        entryFeeInr: 0,
        registeredSlots: 12,
        maxSlots: 12,
        slotUnit: 'Teams',
        mapOrFormat: 'Bermuda',
        countdownSeconds: 0,
        winnerText: 'Winner: CYBER DRIFT',
        standings: [
          {
            rank: 1,
            squad: 'CYBER DRIFT',
            kills: 14,
            placementPts: 12,
            totalPts: 26,
          },
        ],
      },
    ],
  });

  assert.equal(stats.matchesJoined, 1);
  assert.equal(stats.verifiedPassesCount, 1);
  assert.equal(stats.pendingPassesCount, 1);
  assert.equal(stats.completedWinsCount, 1);
  assert.equal(stats.walletBalanceInr, 450);
});

test('getProfileCompletionStatus accurately tracks signed-out, partial, and complete profiles', () => {
  const signedOut = getProfileCompletionStatus(null, false);
  assert.equal(signedOut.isSignedIn, false);
  assert.equal(signedOut.completionPercent, 0);

  const partial = getProfileCompletionStatus(
    { ign: 'Kaze_AX', squadName: '', uid: '', region: 'South Asia (IST)' },
    true
  );
  assert.equal(partial.isProfileComplete, false);
  assert.equal(partial.completionPercent, 50);
  assert.deepEqual(partial.missingFields, ['Squad Name', 'Free Fire UID']);

  const complete = getProfileCompletionStatus(
    {
      ign: 'Kaze_AX',
      squadName: 'CYBER DRIFT',
      uid: '514892031',
      region: 'South Asia (IST)',
    },
    true
  );
  assert.equal(complete.isProfileComplete, true);
  assert.equal(complete.completionPercent, 100);
});
