export type SandboxRequestKind = 'deposit' | 'withdrawal';

export type SandboxRequestStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface SandboxWalletAccount {
  uid: string;
  email: string;
  displayName: string;
  demoBalance: number;
  demoRewardsBalance: number;
  updatedAt: string;
  createdAt: string;
}

export interface SandboxTransactionRequest {
  id: string;
  txId: string;
  kind: SandboxRequestKind;
  userUid: string;
  userEmail: string;
  userName: string;
  amount: number;
  reference: string;
  screenshotUrl: string;
  screenshotLabel: string;
  note: string;
  status: SandboxRequestStatus;
  adminVerificationStatus: 'awaiting_review' | 'verified' | 'declined' | 'cancelled_by_user' | 'cancelled_by_admin';
  adminRemark: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
  balanceBefore: number;
  balanceAfter: number | null;
  isSimulated: boolean;
}

export interface SandboxAuditLogEntry {
  id: string;
  actorUid: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetType: 'deposit_request' | 'withdrawal_request' | 'sandbox_settings' | 'sandbox_wallet';
  targetId: string;
  detail: string;
  createdAt: string;
}

export interface PlayerTransactionNotification {
  id: string;
  userUid: string;
  txId: string;
  kind: SandboxRequestKind;
  status: SandboxRequestStatus;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

export interface SandboxPaymentSettings {
  sandboxMode: true;
  realMoneyDisabled: true;
  paidTournamentsDisabled: true;
  cashWithdrawalsDisabled: true;
  paymentGatewayDisabled: true;
  depositsEnabled: boolean;
  withdrawalsEnabled: boolean;
  minDepositCredits: number;
  maxDepositCredits: number;
  minWithdrawalCredits: number;
  maxWithdrawalCredits: number;
  depositRewardBonusPercent: number;
  preventDuplicatePendingWithdrawals: boolean;
  disclaimer: string;
  updatedAt: string;
  updatedBy: string;
}

export interface SandboxAdminStats {
  totalRequests: number;
  pendingDeposits: number;
  pendingWithdrawals: number;
  totalPending: number;
  approvedDepositsVolume: number;
  approvedWithdrawalsVolume: number;
  rejectedCount: number;
  cancelledCount: number;
}

export const SANDBOX_VIRTUAL_CURRENCY_NOTICE =
  'Virtual test credits only — simulated balances have zero real-world monetary value.';

export const DUMMY_SCREENSHOT_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  dataUrl: string;
}> = [
  {
    id: 'preset-upi-demo',
    label: 'Demo Test Slip #A1 (Simulated UPI Mock)',
    dataUrl:
      'data:image/svg+xml;utf8,' +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="240" viewBox="0 0 420 240"><rect width="420" height="240" rx="16" fill="#0f1420"/><rect x="16" y="16" width="388" height="208" rx="12" fill="#171d2c" stroke="#22d3ee" stroke-opacity="0.45"/><text x="32" y="52" fill="#22d3ee" font-family="monospace" font-size="14" font-weight="700">ARENAX SANDBOX TEST RECEIPT</text><text x="32" y="84" fill="#d9f99d" font-family="sans-serif" font-size="22" font-weight="700">VIRTUAL TEST CREDITS</text><text x="32" y="116" fill="#94a3b8" font-family="monospace" font-size="13">REF: DEMO-TXN-SLIP-A1</text><text x="32" y="142" fill="#94a3b8" font-family="monospace" font-size="13">STATUS: SIMULATED DEMO PROOF</text><rect x="32" y="164" width="356" height="38" rx="8" fill="#0b0d12"/><text x="46" y="188" fill="#a3e635" font-family="monospace" font-size="12">NO REAL MONEY • SANDBOX TESTING ONLY</text></svg>`
      ),
  },
  {
    id: 'preset-wallet-demo',
    label: 'Demo Test Slip #B2 (Simulated Voucher Mock)',
    dataUrl:
      'data:image/svg+xml;utf8,' +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="240" viewBox="0 0 420 240"><rect width="420" height="240" rx="16" fill="#0f1420"/><rect x="16" y="16" width="388" height="208" rx="12" fill="#161b29" stroke="#d9f99d" stroke-opacity="0.45"/><text x="32" y="52" fill="#d9f99d" font-family="monospace" font-size="14" font-weight="700">SANDBOX CREDIT VOUCHER</text><text x="32" y="84" fill="#f8fafc" font-family="sans-serif" font-size="22" font-weight="700">DUMMY RECEIPT #B2</text><text x="32" y="116" fill="#94a3b8" font-family="monospace" font-size="13">CHANNEL: TEST CREDIT SANDBOX</text><text x="32" y="142" fill="#94a3b8" font-family="monospace" font-size="13">REAL CURRENCY VALUE: 0.00</text><rect x="32" y="164" width="356" height="38" rx="8" fill="#0b0d12"/><text x="46" y="188" fill="#22d3ee" font-family="monospace" font-size="12">ARENAX QA SIMULATION ARTIFACT</text></svg>`
      ),
  },
];

export function createDefaultSandboxSettings(nowIso = new Date().toISOString()): SandboxPaymentSettings {
  return {
    sandboxMode: true,
    realMoneyDisabled: true,
    paidTournamentsDisabled: true,
    cashWithdrawalsDisabled: true,
    paymentGatewayDisabled: true,
    depositsEnabled: true,
    withdrawalsEnabled: true,
    minDepositCredits: 50,
    maxDepositCredits: 10000,
    minWithdrawalCredits: 50,
    maxWithdrawalCredits: 10000,
    depositRewardBonusPercent: 5,
    preventDuplicatePendingWithdrawals: true,
    disclaimer: SANDBOX_VIRTUAL_CURRENCY_NOTICE,
    updatedAt: nowIso,
    updatedBy: 'system',
  };
}

export function createEmptySandboxWallet(
  uid: string,
  email = '',
  displayName = 'ArenaX Player',
  nowIso = new Date().toISOString()
): SandboxWalletAccount {
  return {
    uid: uid.trim(),
    email: email.trim().toLowerCase(),
    displayName: displayName.trim() || 'ArenaX Player',
    demoBalance: 0,
    demoRewardsBalance: 0,
    updatedAt: nowIso,
    createdAt: nowIso,
  };
}

export function normalizeSandboxRef(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
}

export function generateUniqueSandboxTxId(
  kind: SandboxRequestKind,
  existingTxIds: ReadonlySet<string> | ReadonlyArray<string>,
  now = new Date()
): string {
  const existing = existingTxIds instanceof Set ? existingTxIds : new Set(existingTxIds);
  const prefix = kind === 'deposit' ? 'SBX-DEP' : 'SBX-WDR';
  const y = now.getUTCFullYear().toString().slice(-2);
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  for (let attempt = 0; attempt < 16; attempt++) {
    const token = Math.random().toString(36).slice(2, 8).toUpperCase();
    const candidate = `${prefix}-${y}${m}${d}-${token}`;
    if (!existing.has(candidate)) {
      return candidate;
    }
  }
  return `${prefix}-${Date.now().toString(36).toUpperCase()}`;
}

export function detectDuplicateSandboxDepositRef(
  reference: string,
  requests: ReadonlyArray<SandboxTransactionRequest>
): SandboxTransactionRequest | null {
  const normalized = normalizeSandboxRef(reference);
  if (!normalized) return null;
  return (
    requests.find(
      (req) =>
        req.kind === 'deposit' &&
        req.status !== 'cancelled' &&
        req.status !== 'rejected' &&
        normalizeSandboxRef(req.reference) === normalized
    ) || null
  );
}

export function validateSandboxDepositInput(params: {
  amount: number;
  reference: string;
  screenshotUrl: string;
  settings: SandboxPaymentSettings;
  existingRequests: ReadonlyArray<SandboxTransactionRequest>;
}): { ok: true; amount: number; reference: string } | { ok: false; error: string } {
  if (!params.settings.depositsEnabled) {
    return { ok: false, error: 'Simulated deposit requests are currently paused by the administrator.' };
  }
  const amount = Math.round(Number(params.amount));
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: 'Enter a valid test credit amount greater than 0.' };
  }
  if (amount < params.settings.minDepositCredits) {
    return {
      ok: false,
      error: `Minimum test deposit is ${params.settings.minDepositCredits} demo credits.`,
    };
  }
  if (amount > params.settings.maxDepositCredits) {
    return {
      ok: false,
      error: `Maximum test deposit per request is ${params.settings.maxDepositCredits} demo credits.`,
    };
  }
  const ref = normalizeSandboxRef(params.reference);
  if (ref.length < 6 || ref.length > 48) {
    return {
      ok: false,
      error: 'Enter a sample transaction reference between 6 and 48 characters (letters, numbers, - or _).',
    };
  }
  if (!params.screenshotUrl || params.screenshotUrl.trim().length < 16) {
    return {
      ok: false,
      error: 'Attach a dummy payment screenshot or select a test slip preset before submitting.',
    };
  }
  const duplicate = detectDuplicateSandboxDepositRef(ref, params.existingRequests);
  if (duplicate) {
    return {
      ok: false,
      error: `Duplicate test reference detected (${duplicate.txId} is already ${duplicate.status}).`,
    };
  }
  return { ok: true, amount, reference: ref };
}

export function validateSandboxWithdrawalInput(params: {
  amount: number;
  wallet: SandboxWalletAccount;
  settings: SandboxPaymentSettings;
  existingRequests: ReadonlyArray<SandboxTransactionRequest>;
  note?: string;
}): { ok: true; amount: number; reference: string } | { ok: false; error: string } {
  if (!params.settings.withdrawalsEnabled) {
    return { ok: false, error: 'Simulated withdrawal requests are currently paused by the administrator.' };
  }
  const amount = Math.round(Number(params.amount));
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: 'Enter a valid test withdrawal amount greater than 0.' };
  }
  if (amount < params.settings.minWithdrawalCredits) {
    return {
      ok: false,
      error: `Minimum test withdrawal is ${params.settings.minWithdrawalCredits} demo credits.`,
    };
  }
  if (amount > params.settings.maxWithdrawalCredits) {
    return {
      ok: false,
      error: `Maximum test withdrawal per request is ${params.settings.maxWithdrawalCredits} demo credits.`,
    };
  }
  if (params.settings.preventDuplicatePendingWithdrawals) {
    const pendingWithdrawal = params.existingRequests.find(
      (req) =>
        req.userUid === params.wallet.uid &&
        req.kind === 'withdrawal' &&
        req.status === 'pending'
    );
    if (pendingWithdrawal) {
      return {
        ok: false,
        error: `Duplicate withdrawal blocked: request ${pendingWithdrawal.txId} is already pending review.`,
      };
    }
  }
  if (amount > params.wallet.demoBalance) {
    return {
      ok: false,
      error: `Insufficient demo balance: requested ${amount} credits, available ${params.wallet.demoBalance} credits.`,
    };
  }
  const rawNote = (params.note || '').trim();
  const forbiddenFinancialPattern = /\b(\d{9,18}|[a-z0-9._-]+@[a-z]{2,15})\b/i;
  if (rawNote && forbiddenFinancialPattern.test(rawNote)) {
    return {
      ok: false,
      error: 'Do not enter real UPI IDs, bank account numbers, or financial credentials in Sandbox Mode.',
    };
  }
  const suffix = Math.random().toString(36).slice(2, 7).toUpperCase();
  return { ok: true, amount, reference: `WDR-DEMO-${suffix}` };
}

export function applySandboxRequestDecision(params: {
  request: SandboxTransactionRequest;
  wallet: SandboxWalletAccount;
  action: 'approve' | 'reject' | 'cancel';
  actorEmail: string;
  actorIsAdmin: boolean;
  remark?: string;
  settings: SandboxPaymentSettings;
  nowIso?: string;
}):
  | {
      ok: true;
      updatedRequest: SandboxTransactionRequest;
      updatedWallet: SandboxWalletAccount;
    }
  | { ok: false; error: string } {
  const nowIso = params.nowIso || new Date().toISOString();
  const req = params.request;
  const wallet = params.wallet;

  if (req.status !== 'pending') {
    return {
      ok: false,
      error: `Request ${req.txId} is already ${req.status} and cannot be modified again.`,
    };
  }

  if (params.action !== 'cancel' && !params.actorIsAdmin) {
    return { ok: false, error: 'Only authorized administrators can approve or reject requests.' };
  }

  const trimmedRemark = (params.remark || '').trim();

  if (params.action === 'reject') {
    if (trimmedRemark.length < 4) {
      return { ok: false, error: 'Provide a clear rejection reason (at least 4 characters).' };
    }
    return {
      ok: true,
      updatedRequest: {
        ...req,
        status: 'rejected',
        adminVerificationStatus: 'declined',
        adminRemark: trimmedRemark,
        reviewedBy: params.actorEmail,
        reviewedAt: nowIso,
        updatedAt: nowIso,
        balanceBefore: wallet.demoBalance,
        balanceAfter: wallet.demoBalance,
      },
      updatedWallet: { ...wallet },
    };
  }

  if (params.action === 'cancel') {
    const defaultRemark = params.actorIsAdmin
      ? 'Cancelled by administrator in Sandbox Mode.'
      : 'Cancelled by player before review.';
    return {
      ok: true,
      updatedRequest: {
        ...req,
        status: 'cancelled',
        adminVerificationStatus: params.actorIsAdmin ? 'cancelled_by_admin' : 'cancelled_by_user',
        adminRemark: trimmedRemark || defaultRemark,
        reviewedBy: params.actorEmail,
        reviewedAt: nowIso,
        updatedAt: nowIso,
        balanceBefore: wallet.demoBalance,
        balanceAfter: wallet.demoBalance,
      },
      updatedWallet: { ...wallet },
    };
  }

  // Approve action (atomic balance check + update)
  if (req.kind === 'deposit') {
    const bonusCredits = Math.round((req.amount * Math.max(0, params.settings.depositRewardBonusPercent)) / 100);
    const nextBalance = wallet.demoBalance + req.amount;
    const nextRewards = wallet.demoRewardsBalance + bonusCredits;
    return {
      ok: true,
      updatedRequest: {
        ...req,
        status: 'approved',
        adminVerificationStatus: 'verified',
        adminRemark:
          trimmedRemark ||
          `Approved (+${req.amount} demo credits${bonusCredits > 0 ? `, +${bonusCredits} demo rewards` : ''}).`,
        reviewedBy: params.actorEmail,
        reviewedAt: nowIso,
        updatedAt: nowIso,
        balanceBefore: wallet.demoBalance,
        balanceAfter: nextBalance,
      },
      updatedWallet: {
        ...wallet,
        demoBalance: nextBalance,
        demoRewardsBalance: nextRewards,
        updatedAt: nowIso,
      },
    };
  }

  // Withdrawal approval
  if (req.amount > wallet.demoBalance) {
    return {
      ok: false,
      error: `Cannot approve withdrawal ${req.txId}: player has ${wallet.demoBalance} demo credits, needs ${req.amount}.`,
    };
  }
  const nextBalance = wallet.demoBalance - req.amount;
  return {
    ok: true,
    updatedRequest: {
      ...req,
      status: 'approved',
      adminVerificationStatus: 'verified',
      adminRemark: trimmedRemark || `Simulated withdrawal approved (-${req.amount} demo credits).`,
      reviewedBy: params.actorEmail,
      reviewedAt: nowIso,
      updatedAt: nowIso,
      balanceBefore: wallet.demoBalance,
      balanceAfter: nextBalance,
    },
    updatedWallet: {
      ...wallet,
      demoBalance: nextBalance,
      updatedAt: nowIso,
    },
  };
}

export function buildTransactionNotification(params: {
  request: SandboxTransactionRequest;
  nowIso?: string;
}): PlayerTransactionNotification {
  const req = params.request;
  const nowIso = params.nowIso || new Date().toISOString();
  const kindLabel = req.kind === 'deposit' ? 'Test Deposit' : 'Test Withdrawal';
  let title = `${kindLabel} Updated`;
  let message = `${req.txId} (${req.amount} demo credits) updated.`;

  if (req.status === 'pending') {
    title = `${kindLabel} Submitted`;
    message = `Request ${req.txId} for ${req.amount} virtual test credits is pending admin verification.`;
  } else if (req.status === 'approved') {
    title = `${kindLabel} Approved`;
    message =
      req.kind === 'deposit'
        ? `Request ${req.txId} approved. ${req.amount} virtual test credits added to your demo wallet.`
        : `Request ${req.txId} approved. ${req.amount} virtual test credits deducted from your demo wallet.`;
  } else if (req.status === 'rejected') {
    title = `${kindLabel} Rejected`;
    message = `Request ${req.txId} was rejected${req.adminRemark ? `: ${req.adminRemark}` : '.'}`;
  } else if (req.status === 'cancelled') {
    title = `${kindLabel} Cancelled`;
    message = `Request ${req.txId} was cancelled${req.adminRemark ? `: ${req.adminRemark}` : '.'}`;
  }

  return {
    id: `notif-${req.txId}-${req.status}-${Date.now().toString(36)}`,
    userUid: req.userUid,
    txId: req.txId,
    kind: req.kind,
    status: req.status,
    title,
    message,
    read: false,
    createdAt: nowIso,
  };
}

export function computeSandboxAdminStats(
  requests: ReadonlyArray<SandboxTransactionRequest>
): SandboxAdminStats {
  let pendingDeposits = 0;
  let pendingWithdrawals = 0;
  let approvedDepositsVolume = 0;
  let approvedWithdrawalsVolume = 0;
  let rejectedCount = 0;
  let cancelledCount = 0;

  for (const req of requests) {
    if (req.status === 'pending') {
      if (req.kind === 'deposit') pendingDeposits++;
      else pendingWithdrawals++;
    } else if (req.status === 'approved') {
      if (req.kind === 'deposit') approvedDepositsVolume += req.amount;
      else approvedWithdrawalsVolume += req.amount;
    } else if (req.status === 'rejected') {
      rejectedCount++;
    } else if (req.status === 'cancelled') {
      cancelledCount++;
    }
  }

  return {
    totalRequests: requests.length,
    pendingDeposits,
    pendingWithdrawals,
    totalPending: pendingDeposits + pendingWithdrawals,
    approvedDepositsVolume,
    approvedWithdrawalsVolume,
    rejectedCount,
    cancelledCount,
  };
}

export interface SandboxRequestFilters {
  kind?: SandboxRequestKind | 'all';
  status?: SandboxRequestStatus | 'all';
  search?: string;
  dateFrom?: string;
  dateTo?: string;
}

export function filterSandboxRequests(
  requests: ReadonlyArray<SandboxTransactionRequest>,
  filters: SandboxRequestFilters
): SandboxTransactionRequest[] {
  const query = (filters.search || '').trim().toLowerCase();
  const fromMs = filters.dateFrom ? Date.parse(`${filters.dateFrom}T00:00:00.000Z`) : null;
  const toMs = filters.dateTo ? Date.parse(`${filters.dateTo}T23:59:59.999Z`) : null;

  return requests.filter((req) => {
    if (filters.kind && filters.kind !== 'all' && req.kind !== filters.kind) return false;
    if (filters.status && filters.status !== 'all' && req.status !== filters.status) return false;

    const createdMs = Date.parse(req.createdAt);
    if (fromMs !== null && !Number.isNaN(fromMs) && createdMs < fromMs) return false;
    if (toMs !== null && !Number.isNaN(toMs) && createdMs > toMs) return false;

    if (query) {
      const hay = `${req.txId} ${req.reference} ${req.userName} ${req.userEmail} ${req.adminRemark} ${req.kind}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });
}

function escapeCsvCell(raw: string | number | boolean | null | undefined): string {
  const str = String(raw ?? '');
  // Guard against spreadsheet formula injection (=, +, -, @, tab, CR)
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function buildSandboxTransactionsCsv(
  requests: ReadonlyArray<SandboxTransactionRequest>
): string {
  const header = [
    'Transaction ID',
    'Kind',
    'Status',
    'Verification Status',
    'Demo Credits',
    'Reference',
    'Player Name',
    'Player Email',
    'Admin Remarks',
    'Reviewed By',
    'Created At',
    'Updated At',
    'Simulated',
  ].join(',');

  const rows = requests.map((req) =>
    [
      escapeCsvCell(req.txId),
      escapeCsvCell(req.kind),
      escapeCsvCell(req.status),
      escapeCsvCell(req.adminVerificationStatus),
      escapeCsvCell(req.amount),
      escapeCsvCell(req.reference),
      escapeCsvCell(req.userName),
      escapeCsvCell(req.userEmail),
      escapeCsvCell(req.adminRemark),
      escapeCsvCell(req.reviewedBy || ''),
      escapeCsvCell(req.createdAt),
      escapeCsvCell(req.updatedAt),
      escapeCsvCell(req.isSimulated ? 'SANDBOX_DEMO' : 'SANDBOX'),
    ].join(',')
  );

  return [header, ...rows].join('\n');
}
