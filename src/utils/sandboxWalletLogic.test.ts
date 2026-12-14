import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applySandboxRequestDecision,
  buildSandboxTransactionsCsv,
  buildTransactionNotification,
  computeSandboxAdminStats,
  createDefaultSandboxSettings,
  createEmptySandboxWallet,
  DUMMY_SCREENSHOT_PRESETS,
  filterSandboxRequests,
  generateUniqueSandboxTxId,
  validateSandboxDepositInput,
  validateSandboxWithdrawalInput,
  type SandboxTransactionRequest,
} from './sandboxWalletLogic';

test('generateUniqueSandboxTxId returns unique prefixed IDs', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 40; i++) {
    const dep = generateUniqueSandboxTxId('deposit', seen);
    assert.match(dep, /^SBX-DEP-/);
    assert.equal(seen.has(dep), false);
    seen.add(dep);

    const wdr = generateUniqueSandboxTxId('withdrawal', seen);
    assert.match(wdr, /^SBX-WDR-/);
    assert.equal(seen.has(wdr), false);
    seen.add(wdr);
  }
});

test('validateSandboxDepositInput rejects invalid amounts, missing proofs, and duplicate references', () => {
  const settings = createDefaultSandboxSettings();
  const existing: SandboxTransactionRequest[] = [
    {
      id: 'req-1',
      txId: 'SBX-DEP-261214-AAA111',
      kind: 'deposit',
      userUid: 'u1',
      userEmail: 'p1@example.com',
      userName: 'Player One',
      amount: 500,
      reference: 'DEMO-REF-1001',
      screenshotUrl: DUMMY_SCREENSHOT_PRESETS[0].dataUrl,
      screenshotLabel: DUMMY_SCREENSHOT_PRESETS[0].label,
      note: '',
      status: 'pending',
      adminVerificationStatus: 'awaiting_review',
      adminRemark: '',
      reviewedBy: null,
      reviewedAt: null,
      createdAt: '2026-12-14T08:00:00.000Z',
      updatedAt: '2026-12-14T08:00:00.000Z',
      balanceBefore: 0,
      balanceAfter: null,
      isSimulated: true,
    },
  ];

  const badAmount = validateSandboxDepositInput({
    amount: 10,
    reference: 'NEW-REF-2026',
    screenshotUrl: DUMMY_SCREENSHOT_PRESETS[0].dataUrl,
    settings,
    existingRequests: existing,
  });
  assert.equal(badAmount.ok, false);

  const missingProof = validateSandboxDepositInput({
    amount: 300,
    reference: 'NEW-REF-2026',
    screenshotUrl: '',
    settings,
    existingRequests: existing,
  });
  assert.equal(missingProof.ok, false);

  const duplicate = validateSandboxDepositInput({
    amount: 300,
    reference: 'demo-ref-1001',
    screenshotUrl: DUMMY_SCREENSHOT_PRESETS[0].dataUrl,
    settings,
    existingRequests: existing,
  });
  assert.equal(duplicate.ok, false);
  if (!duplicate.ok) {
    assert.match(duplicate.error, /Duplicate/);
  }

  const valid = validateSandboxDepositInput({
    amount: 300,
    reference: 'DEMO-REF-2026',
    screenshotUrl: DUMMY_SCREENSHOT_PRESETS[0].dataUrl,
    settings,
    existingRequests: existing,
  });
  assert.equal(valid.ok, true);
});

test('validateSandboxWithdrawalInput prevents duplicate pending withdrawals, over-balance requests, and financial details', () => {
  const settings = createDefaultSandboxSettings();
  const wallet = { ...createEmptySandboxWallet('u1', 'p1@example.com', 'Player One'), demoBalance: 400 };

  const overBalance = validateSandboxWithdrawalInput({
    amount: 500,
    wallet,
    settings,
    existingRequests: [],
  });
  assert.equal(overBalance.ok, false);
  if (!overBalance.ok) {
    assert.match(overBalance.error, /Insufficient demo balance/);
  }

  const realBankAttempt = validateSandboxWithdrawalInput({
    amount: 100,
    wallet,
    settings,
    existingRequests: [],
    note: 'send to player@okicici please',
  });
  assert.equal(realBankAttempt.ok, false);

  const pendingReq: SandboxTransactionRequest = {
    id: 'w-1',
    txId: 'SBX-WDR-261214-BBB111',
    kind: 'withdrawal',
    userUid: 'u1',
    userEmail: 'p1@example.com',
    userName: 'Player One',
    amount: 100,
    reference: 'WDR-DEMO-AAA',
    screenshotUrl: '',
    screenshotLabel: '',
    note: 'QA test withdrawal',
    status: 'pending',
    adminVerificationStatus: 'awaiting_review',
    adminRemark: '',
    reviewedBy: null,
    reviewedAt: null,
    createdAt: '2026-12-14T08:00:00.000Z',
    updatedAt: '2026-12-14T08:00:00.000Z',
    balanceBefore: 400,
    balanceAfter: null,
    isSimulated: true,
  };

  const duplicatePending = validateSandboxWithdrawalInput({
    amount: 100,
    wallet,
    settings,
    existingRequests: [pendingReq],
  });
  assert.equal(duplicatePending.ok, false);
  if (!duplicatePending.ok) {
    assert.match(duplicatePending.error, /Duplicate withdrawal blocked/);
  }

  const valid = validateSandboxWithdrawalInput({
    amount: 250,
    wallet,
    settings,
    existingRequests: [],
    note: 'Testing sandbox payout flow',
  });
  assert.equal(valid.ok, true);
});

test('applySandboxRequestDecision atomically updates demo balances, blocks double decisions, and enforces rejection remarks', () => {
  const settings = createDefaultSandboxSettings();
  const wallet = createEmptySandboxWallet('u1', 'p1@example.com', 'Player One');
  const depositReq: SandboxTransactionRequest = {
    id: 'dep-1',
    txId: 'SBX-DEP-261214-CCC111',
    kind: 'deposit',
    userUid: 'u1',
    userEmail: 'p1@example.com',
    userName: 'Player One',
    amount: 1000,
    reference: 'DEMO-1000',
    screenshotUrl: DUMMY_SCREENSHOT_PRESETS[0].dataUrl,
    screenshotLabel: DUMMY_SCREENSHOT_PRESETS[0].label,
    note: '',
    status: 'pending',
    adminVerificationStatus: 'awaiting_review',
    adminRemark: '',
    reviewedBy: null,
    reviewedAt: null,
    createdAt: '2026-12-14T08:00:00.000Z',
    updatedAt: '2026-12-14T08:00:00.000Z',
    balanceBefore: 0,
    balanceAfter: null,
    isSimulated: true,
  };

  // Non-admin cannot approve
  const unauthorized = applySandboxRequestDecision({
    request: depositReq,
    wallet,
    action: 'approve',
    actorEmail: 'p1@example.com',
    actorIsAdmin: false,
    settings,
  });
  assert.equal(unauthorized.ok, false);

  // Admin approve credits balance + 5% reward bonus
  const approved = applySandboxRequestDecision({
    request: depositReq,
    wallet,
    action: 'approve',
    actorEmail: 'admin@example.com',
    actorIsAdmin: true,
    settings,
  });
  assert.equal(approved.ok, true);
  if (!approved.ok) return;
  assert.equal(approved.updatedWallet.demoBalance, 1000);
  assert.equal(approved.updatedWallet.demoRewardsBalance, 50);
  assert.equal(approved.updatedRequest.status, 'approved');

  // Cannot approve twice
  const doubleApprove = applySandboxRequestDecision({
    request: approved.updatedRequest,
    wallet: approved.updatedWallet,
    action: 'approve',
    actorEmail: 'admin@example.com',
    actorIsAdmin: true,
    settings,
  });
  assert.equal(doubleApprove.ok, false);

  // Withdrawal approve deducts demo balance; reject requires remark
  const withdrawReq: SandboxTransactionRequest = {
    ...depositReq,
    id: 'wdr-1',
    txId: 'SBX-WDR-261214-DDD222',
    kind: 'withdrawal',
    amount: 300,
    reference: 'WDR-DEMO-222',
    screenshotUrl: '',
    screenshotLabel: '',
  };

  const missingRemark = applySandboxRequestDecision({
    request: withdrawReq,
    wallet: approved.updatedWallet,
    action: 'reject',
    actorEmail: 'admin@example.com',
    actorIsAdmin: true,
    remark: 'no',
    settings,
  });
  assert.equal(missingRemark.ok, false);

  const withdrawApproved = applySandboxRequestDecision({
    request: withdrawReq,
    wallet: approved.updatedWallet,
    action: 'approve',
    actorEmail: 'admin@example.com',
    actorIsAdmin: true,
    settings,
  });
  assert.equal(withdrawApproved.ok, true);
  if (withdrawApproved.ok) {
    assert.equal(withdrawApproved.updatedWallet.demoBalance, 700);
    assert.equal(withdrawApproved.updatedRequest.balanceBefore, 1000);
    assert.equal(withdrawApproved.updatedRequest.balanceAfter, 700);
  }
});

test('filterSandboxRequests, stats, notifications, and formula-safe CSV export work cleanly', () => {
  const reqs: SandboxTransactionRequest[] = [
    {
      id: '1',
      txId: 'SBX-DEP-261214-001',
      kind: 'deposit',
      userUid: 'u1',
      userEmail: 'alpha@example.com',
      userName: '=AlphaSquad',
      amount: 500,
      reference: 'REF-ALPHA',
      screenshotUrl: 'data:test',
      screenshotLabel: 'Slip',
      note: '',
      status: 'approved',
      adminVerificationStatus: 'verified',
      adminRemark: 'Approved test credits',
      reviewedBy: 'admin@example.com',
      reviewedAt: '2026-12-14T09:00:00.000Z',
      createdAt: '2026-12-14T08:00:00.000Z',
      updatedAt: '2026-12-14T09:00:00.000Z',
      balanceBefore: 0,
      balanceAfter: 500,
      isSimulated: true,
    },
    {
      id: '2',
      txId: 'SBX-WDR-261214-002',
      kind: 'withdrawal',
      userUid: 'u1',
      userEmail: 'alpha@example.com',
      userName: 'Alpha',
      amount: 200,
      reference: 'WDR-ALPHA',
      screenshotUrl: '',
      screenshotLabel: '',
      note: '',
      status: 'pending',
      adminVerificationStatus: 'awaiting_review',
      adminRemark: '',
      reviewedBy: null,
      reviewedAt: null,
      createdAt: '2026-12-15T10:00:00.000Z',
      updatedAt: '2026-12-15T10:00:00.000Z',
      balanceBefore: 500,
      balanceAfter: null,
      isSimulated: true,
    },
  ];

  const stats = computeSandboxAdminStats(reqs);
  assert.equal(stats.totalRequests, 2);
  assert.equal(stats.pendingWithdrawals, 1);
  assert.equal(stats.approvedDepositsVolume, 500);

  const filtered = filterSandboxRequests(reqs, {
    status: 'pending',
    dateFrom: '2026-12-15',
    search: 'WDR',
  });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].txId, 'SBX-WDR-261214-002');

  const csv = buildSandboxTransactionsCsv(reqs);
  assert.match(csv, /"'=AlphaSquad"/);
  assert.match(csv, /SBX-DEP-261214-001/);

  const notif = buildTransactionNotification({ request: reqs[0] });
  assert.equal(notif.title, 'Test Deposit Approved');
  assert.match(notif.message, /500 virtual test credits/);
});
