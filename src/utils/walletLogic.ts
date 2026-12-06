import { PaymentMethod } from './paymentLogic';

export type WalletTransactionType =
  | 'topup'
  | 'tournament_debit'
  | 'refund_credit'
  | 'admin_adjustment';

export type WalletTransactionStatus = 'completed' | 'pending' | 'failed' | 'cancelled';

export interface WalletLedgerEntry {
  id: string;
  uid: string;
  type: WalletTransactionType;
  amountInr: number;
  balanceBeforeInr: number;
  balanceAfterInr: number;
  referenceId: string;
  orderId?: string;
  tournamentId?: string;
  tournamentTitle?: string;
  method: PaymentMethod | 'wallet' | 'refund';
  status: WalletTransactionStatus;
  description: string;
  failureReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserWalletSummary {
  uid: string;
  email: string;
  balanceInr: number;
  totalDepositedInr: number;
  totalSpentInr: number;
  totalRefundedInr: number;
  status: 'active' | 'frozen';
  updatedAt: string;
}

export const MIN_WALLET_TOPUP_INR = 50;
export const MAX_WALLET_TOPUP_INR = 25000;
export const QUICK_TOPUP_AMOUNTS_INR = [100, 250, 500, 1000, 2000] as const;

export function createEmptyWallet(uid: string, email = ''): UserWalletSummary {
  return {
    uid,
    email,
    balanceInr: 0,
    totalDepositedInr: 0,
    totalSpentInr: 0,
    totalRefundedInr: 0,
    status: 'active',
    updatedAt: new Date().toISOString(),
  };
}

export function validateTopUpAmount(rawAmount: number): {
  valid: boolean;
  amount: number;
  error?: string;
} {
  if (!Number.isFinite(rawAmount) || Number.isNaN(rawAmount)) {
    return { valid: false, amount: 0, error: 'Enter a valid INR top-up amount.' };
  }
  const amount = Math.round(rawAmount);
  if (amount !== rawAmount) {
    return { valid: false, amount: 0, error: 'Top-up amount must be a whole INR amount.' };
  }
  if (amount < MIN_WALLET_TOPUP_INR) {
    return {
      valid: false,
      amount,
      error: `Minimum wallet top-up is ₹${MIN_WALLET_TOPUP_INR}.`,
    };
  }
  if (amount > MAX_WALLET_TOPUP_INR) {
    return {
      valid: false,
      amount,
      error: `Maximum single wallet top-up is ₹${MAX_WALLET_TOPUP_INR.toLocaleString('en-IN')}.`,
    };
  }
  return { valid: true, amount };
}

export function canDebitWallet(
  balanceInr: number,
  amountInr: number,
  status: 'active' | 'frozen' = 'active'
): { allowed: boolean; shortfallInr: number; error?: string } {
  if (status === 'frozen') {
    return {
      allowed: false,
      shortfallInr: 0,
      error: 'Your ArenaX Wallet is currently frozen by moderation. Contact support.',
    };
  }
  const sanitizedAmount = Math.round(amountInr);
  if (!Number.isFinite(sanitizedAmount) || sanitizedAmount <= 0) {
    return {
      allowed: false,
      shortfallInr: 0,
      error: 'Debit amount must be greater than ₹0.',
    };
  }
  const safeBalance = Math.max(0, Math.round(balanceInr));
  if (safeBalance < sanitizedAmount) {
    const shortfallInr = sanitizedAmount - safeBalance;
    return {
      allowed: false,
      shortfallInr,
      error: `Insufficient wallet balance. Add ₹${shortfallInr.toLocaleString('en-IN')} more to pay with Wallet.`,
    };
  }
  return { allowed: true, shortfallInr: 0 };
}

export function applyWalletCredit(
  wallet: UserWalletSummary,
  amountInr: number,
  kind: 'topup' | 'refund_credit'
): UserWalletSummary {
  const sanitized = Math.round(amountInr);
  if (!Number.isFinite(sanitized) || sanitized <= 0) {
    throw new Error('Wallet credit amount must be positive.');
  }
  return {
    ...wallet,
    balanceInr: wallet.balanceInr + sanitized,
    totalDepositedInr:
      kind === 'topup' ? wallet.totalDepositedInr + sanitized : wallet.totalDepositedInr,
    totalRefundedInr:
      kind === 'refund_credit' ? wallet.totalRefundedInr + sanitized : wallet.totalRefundedInr,
    updatedAt: new Date().toISOString(),
  };
}

export function applyWalletDebit(
  wallet: UserWalletSummary,
  amountInr: number
): UserWalletSummary {
  const check = canDebitWallet(wallet.balanceInr, amountInr, wallet.status);
  if (!check.allowed) {
    throw new Error(check.error || 'Wallet debit rejected.');
  }
  const sanitized = Math.round(amountInr);
  return {
    ...wallet,
    balanceInr: wallet.balanceInr - sanitized,
    totalSpentInr: wallet.totalSpentInr + sanitized,
    updatedAt: new Date().toISOString(),
  };
}

export function formatSignedWalletAmount(
  type: WalletTransactionType,
  amountInr: number
): string {
  const formatted = `₹${Math.abs(Math.round(amountInr)).toLocaleString('en-IN')}`;
  if (type === 'tournament_debit') {
    return `-${formatted}`;
  }
  return `+${formatted}`;
}

export function getWalletTypeLabel(type: WalletTransactionType): string {
  switch (type) {
    case 'topup':
      return 'Wallet Top-Up';
    case 'tournament_debit':
      return 'Event Entry Fee';
    case 'refund_credit':
      return 'Refund Credit';
    case 'admin_adjustment':
      return 'Balance Adjustment';
  }
}

export function getWalletStatusLabel(status: WalletTransactionStatus): string {
  switch (status) {
    case 'completed':
      return 'Completed';
    case 'pending':
      return 'Pending';
    case 'failed':
      return 'Failed';
    case 'cancelled':
      return 'Cancelled';
  }
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildWalletLedgerCsv(entries: WalletLedgerEntry[]): string {
  const headers = [
    'Reference ID',
    'Type',
    'Description',
    'Amount (INR)',
    'Balance Before (INR)',
    'Balance After (INR)',
    'Status',
    'Date',
  ];

  const rows = entries.map((entry) =>
    [
      entry.referenceId,
      getWalletTypeLabel(entry.type),
      entry.description,
      formatSignedWalletAmount(entry.type, entry.amountInr),
      entry.balanceBeforeInr,
      entry.balanceAfterInr,
      getWalletStatusLabel(entry.status),
      entry.createdAt,
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  return [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
}
