import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyWalletCredit,
  applyWalletDebit,
  buildWalletLedgerCsv,
  canDebitWallet,
  createEmptyWallet,
  formatSignedWalletAmount,
  validateTopUpAmount,
} from './walletLogic.ts';

test('validateTopUpAmount enforces INR bounds and whole numbers', () => {
  assert.equal(validateTopUpAmount(49).valid, false);
  assert.equal(validateTopUpAmount(25001).valid, false);
  assert.equal(validateTopUpAmount(100.5).valid, false);
  assert.equal(validateTopUpAmount(Number.NaN).valid, false);

  const ok = validateTopUpAmount(500);
  assert.equal(ok.valid, true);
  assert.equal(ok.amount, 500);
});

test('canDebitWallet checks balance shortfall and frozen wallet status', () => {
  const sufficient = canDebitWallet(600, 324, 'active');
  assert.equal(sufficient.allowed, true);
  assert.equal(sufficient.shortfallInr, 0);

  const insufficient = canDebitWallet(200, 324, 'active');
  assert.equal(insufficient.allowed, false);
  assert.equal(insufficient.shortfallInr, 124);

  const frozen = canDebitWallet(2000, 324, 'frozen');
  assert.equal(frozen.allowed, false);
  assert.match(frozen.error || '', /frozen/i);
});

test('applyWalletCredit and applyWalletDebit update balances immutably and guard negatives', () => {
  const initial = createEmptyWallet('uid-123', 'player@arenax.in');
  assert.equal(initial.balanceInr, 0);

  const toppedUp = applyWalletCredit(initial, 1000, 'topup');
  assert.equal(toppedUp.balanceInr, 1000);
  assert.equal(toppedUp.totalDepositedInr, 1000);
  assert.equal(initial.balanceInr, 0);

  const debited = applyWalletDebit(toppedUp, 324);
  assert.equal(debited.balanceInr, 676);
  assert.equal(debited.totalSpentInr, 324);

  const refunded = applyWalletCredit(debited, 324, 'refund_credit');
  assert.equal(refunded.balanceInr, 1000);
  assert.equal(refunded.totalRefundedInr, 324);

  assert.throws(() => applyWalletDebit(debited, 900), /Insufficient wallet balance/);
});

test('formatSignedWalletAmount and buildWalletLedgerCsv format safely', () => {
  assert.equal(formatSignedWalletAmount('topup', 500), '+₹500');
  assert.equal(formatSignedWalletAmount('tournament_debit', 324), '-₹324');

  const csv = buildWalletLedgerCsv([
    {
      id: 'wl-1',
      uid: 'uid-1',
      type: 'topup',
      amountInr: 500,
      balanceBeforeInr: 0,
      balanceAfterInr: 500,
      referenceId: 'wal_RZP_1234',
      method: 'upi',
      status: 'completed',
      description: '=CMD() Injection Check',
      createdAt: '2026-12-02T00:00:00.000Z',
      updatedAt: '2026-12-02T00:00:00.000Z',
    },
  ]);

  assert.match(csv, /"Reference ID"/);
  assert.match(csv, /"'=CMD\(\) Injection Check"/);
  assert.match(csv, /"'\+₹500"/);
});
