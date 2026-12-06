import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildReceiptText,
  buildTransactionsCsv,
  calculateFeeBreakdown,
  formatInr,
  hasDuplicateRegistration,
  PaymentTransaction,
  validateCheckoutInput,
} from './paymentLogic';

test('calculateFeeBreakdown handles free entry and paid INR fee accurately', () => {
  const free = calculateFeeBreakdown(0);
  assert.equal(free.isFreeEntry, true);
  assert.equal(free.totalPayableInr, 0);

  const paid = calculateFeeBreakdown(299);
  assert.equal(paid.isFreeEntry, false);
  assert.equal(paid.baseFeeInr, 299);
  assert.equal(paid.platformServiceFeeInr, 15);
  assert.equal(paid.gstInr, 3);
  assert.equal(paid.totalPayableInr, 317);
  assert.equal(formatInr(paid.totalPayableInr), '₹317');
});

test('hasDuplicateRegistration blocks active duplicate squad or UID for same tournament', () => {
  const txs = [
    {
      tournamentId: 'cyber-surge-spike-cup',
      playerUid: 'AX-1001',
      squadName: 'CYBER DRIFT',
      status: 'success' as const,
    },
    {
      tournamentId: 'blackout-strike-duo-open',
      playerUid: 'AX-1001',
      squadName: 'CYBER DRIFT',
      status: 'failed' as const,
    },
  ];

  assert.equal(
    hasDuplicateRegistration(txs, 'cyber-surge-spike-cup', 'ax-1001', 'NEW SQUAD'),
    true
  );
  assert.equal(
    hasDuplicateRegistration(txs, 'cyber-surge-spike-cup', 'AX-9999', 'cyber drift'),
    true
  );
  assert.equal(
    hasDuplicateRegistration(txs, 'blackout-strike-duo-open', 'AX-1001', 'CYBER DRIFT'),
    false
  );
});

test('validateCheckoutInput enforces guardian consent for minors and fair play policy', () => {
  const minorWithoutGuardian = validateCheckoutInput({
    squadName: 'NOVA',
    captainIgn: 'Kaze',
    playerUid: '514892',
    ageConfirmed: true,
    ageCategory: 'minor_with_consent',
    guardianName: '',
    policyAccepted: true,
  });
  assert.equal(minorWithoutGuardian.valid, false);

  const validAdult = validateCheckoutInput({
    squadName: 'NOVA',
    captainIgn: 'Kaze',
    playerUid: '514892',
    ageConfirmed: true,
    ageCategory: 'adult_18_plus',
    policyAccepted: true,
  });
  assert.equal(validAdult.valid, true);
});

test('buildReceiptText and buildTransactionsCsv format INR receipt and neutralize CSV formulas', () => {
  const tx: PaymentTransaction = {
    id: 'tx-1',
    orderId: 'ord_AX9001',
    referenceId: 'pay_AX9001',
    tournamentId: 'cyber-surge-spike-cup',
    tournamentTitle: 'Cyber Surge Spike Cup',
    gameLabel: 'VALORANT · 5V5',
    squadName: '=CMD()',
    captainIgn: 'Kaze',
    playerUid: '51489',
    ageCategory: 'adult_18_plus',
    method: 'upi',
    status: 'success',
    breakdown: calculateFeeBreakdown(299),
    gateway: 'razorpay_sandbox',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:05.000Z',
  };

  const receipt = buildReceiptText(tx);
  assert.match(receipt, /pay_AX9001/);
  assert.match(receipt, /₹317/);

  const csv = buildTransactionsCsv([tx]);
  assert.match(csv, /"'=CMD\(\)"/);
});
