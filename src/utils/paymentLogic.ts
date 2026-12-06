export type PaymentMethod = 'upi' | 'qr' | 'debit_card' | 'credit_card' | 'net_banking';

export type PaymentStatus =
  | 'processing'
  | 'success'
  | 'failed'
  | 'cancelled'
  | 'pending'
  | 'refund_requested'
  | 'refunded'
  | 'refund_rejected';

export interface FeeBreakdown {
  baseFeeInr: number;
  platformServiceFeeInr: number;
  gstInr: number;
  totalPayableInr: number;
  isFreeEntry: boolean;
}

export interface PaymentTransaction {
  id: string;
  orderId: string;
  referenceId: string;
  tournamentId: string;
  tournamentTitle: string;
  gameLabel: string;
  squadName: string;
  captainIgn: string;
  playerUid: string;
  ageCategory: 'adult_18_plus' | 'minor_with_consent';
  guardianName?: string;
  method: PaymentMethod | 'free_entry' | 'wallet' | 'manual_qr';
  status: PaymentStatus;
  breakdown: FeeBreakdown;
  gateway: 'razorpay_sandbox' | 'razorpay_live' | 'free_pass' | 'arenax_wallet' | 'manual_upi';
  ownerUid?: string;
  manualSubmissionId?: string;
  manualStatus?: 'pending' | 'verified' | 'rejected';
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;
  failureReason?: string;
  refundReason?: string;
  refundUpdatedAt?: string;
}

export interface GatewayConfig {
  provider: 'Razorpay';
  mode: 'sandbox' | 'live';
  hostedCheckoutOnly: boolean;
  enabledMethods: Record<PaymentMethod, boolean>;
  businessEntityName: string;
  adultEligibilityAttested: boolean;
  gstinMasked: string;
  updatedAt: string;
}

export function formatInr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

export function calculateFeeBreakdown(entryFeeInr: number): FeeBreakdown {
  const sanitized = Math.max(0, Math.round(entryFeeInr));
  if (sanitized === 0) {
    return {
      baseFeeInr: 0,
      platformServiceFeeInr: 0,
      gstInr: 0,
      totalPayableInr: 0,
      isFreeEntry: true,
    };
  }
  const platformServiceFeeInr = Math.max(10, Math.round(sanitized * 0.05));
  const gstInr = Math.round(platformServiceFeeInr * 0.18);
  const totalPayableInr = sanitized + platformServiceFeeInr + gstInr;

  return {
    baseFeeInr: sanitized,
    platformServiceFeeInr,
    gstInr,
    totalPayableInr,
    isFreeEntry: false,
  };
}

export function hasDuplicateRegistration(
  transactions: Pick<PaymentTransaction, 'tournamentId' | 'playerUid' | 'squadName' | 'status'>[],
  tournamentId: string,
  playerUid: string,
  squadName: string
): boolean {
  const normalizedUid = playerUid.trim().toLowerCase();
  const normalizedSquad = squadName.trim().toLowerCase();

  return transactions.some((tx) => {
    if (tx.tournamentId !== tournamentId) return false;
    const isActive = tx.status === 'success' || tx.status === 'pending' || tx.status === 'refund_requested';
    if (!isActive) return false;
    return (
      tx.playerUid.trim().toLowerCase() === normalizedUid ||
      tx.squadName.trim().toLowerCase() === normalizedSquad
    );
  });
}

export function validateCheckoutInput(input: {
  squadName: string;
  captainIgn: string;
  playerUid: string;
  ageConfirmed: boolean;
  ageCategory: 'adult_18_plus' | 'minor_with_consent';
  guardianName?: string;
  policyAccepted: boolean;
}): { valid: boolean; error?: string } {
  if (!input.squadName.trim() || !input.captainIgn.trim() || !input.playerUid.trim()) {
    return { valid: false, error: 'Squad Name, Captain IGN, and In-Game UID are required.' };
  }
  if (!input.ageConfirmed) {
    return { valid: false, error: 'Please confirm age eligibility before proceeding.' };
  }
  if (input.ageCategory === 'minor_with_consent' && !input.guardianName?.trim()) {
    return {
      valid: false,
      error: 'Parent/Guardian full name is required for players aged 13–17.',
    };
  }
  if (!input.policyAccepted) {
    return {
      valid: false,
      error: 'Please accept the ArenaX Fair Play & Refund Policy.',
    };
  }
  return { valid: true };
}

export function getPaymentMethodLabel(
  method: PaymentMethod | 'free_entry' | 'wallet' | 'manual_qr'
): string {
  switch (method) {
    case 'upi':
      return 'UPI ID / Intent';
    case 'qr':
      return 'UPI QR Code';
    case 'debit_card':
      return 'Debit Card (Hosted)';
    case 'credit_card':
      return 'Credit Card (Hosted)';
    case 'net_banking':
      return 'Net Banking';
    case 'wallet':
      return 'ArenaX Wallet';
    case 'manual_qr':
      return 'Merchant QR (Manual UTR)';
    case 'free_entry':
      return 'Free Entry Pass';
  }
}

export function getStatusLabel(status: PaymentStatus): string {
  switch (status) {
    case 'processing':
      return 'Processing';
    case 'success':
      return 'Verified & Confirmed';
    case 'failed':
      return 'Failed';
    case 'cancelled':
      return 'Cancelled';
    case 'pending':
      return 'Pending Verification';
    case 'refund_requested':
      return 'Refund Requested';
    case 'refunded':
      return 'Refunded';
    case 'refund_rejected':
      return 'Refund Declined';
  }
}

export function buildReceiptText(tx: PaymentTransaction): string {
  const lines = [
    '====================================================',
    '           ARENAX ESPORTS — PAYMENT RECEIPT         ',
    '====================================================',
    `Receipt / Ref ID : ${tx.referenceId}`,
    `Order ID         : ${tx.orderId}`,
    `Date & Time      : ${new Date(tx.createdAt).toLocaleString('en-IN')}`,
    `Status           : ${getStatusLabel(tx.status).toUpperCase()}`,
    '----------------------------------------------------',
    `Tournament       : ${tx.tournamentTitle}`,
    `Arena / Mode     : ${tx.gameLabel}`,
    `Squad Name       : ${tx.squadName}`,
    `Captain IGN      : ${tx.captainIgn}`,
    `In-Game UID      : ${tx.playerUid}`,
    `Age Compliance   : ${
      tx.ageCategory === 'adult_18_plus'
        ? 'Verified Adult (18+)'
        : `Minor (13-17) · Guardian: ${tx.guardianName || 'Confirmed'}`
    }`,
    '----------------------------------------------------',
    `Gateway          : ${
      tx.gateway === 'free_pass'
        ? 'ArenaX Free Entry'
        : tx.gateway === 'arenax_wallet'
        ? 'ArenaX Wallet Ledger'
        : tx.gateway === 'manual_upi'
        ? 'Merchant QR (Admin Verified)'
        : 'Razorpay Hosted Checkout'
    }`,
    `Payment Method   : ${getPaymentMethodLabel(tx.method)}`,
    `Event Service Fee: ${formatInr(tx.breakdown.baseFeeInr)}`,
    `Platform Fee     : ${formatInr(tx.breakdown.platformServiceFeeInr)}`,
    `GST (18% on Fee) : ${formatInr(tx.breakdown.gstInr)}`,
    `TOTAL PAID       : ${formatInr(tx.breakdown.totalPayableInr)}`,
    '----------------------------------------------------',
    'Fair Play Notice : Fixed registration/event service fee only.',
    'No betting, wagering, or player-funded cash pools.',
    'Zero raw card/UPI PIN data stored by ArenaX.',
    '====================================================',
  ];
  return lines.join('\n');
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildTransactionsCsv(transactions: PaymentTransaction[]): string {
  const headers = [
    'Reference ID',
    'Order ID',
    'Tournament',
    'Squad',
    'Captain IGN',
    'UID',
    'Method',
    'Status',
    'Base Fee (INR)',
    'Platform Fee (INR)',
    'GST (INR)',
    'Total (INR)',
    'Created At',
  ];

  const rows = transactions.map((tx) =>
    [
      tx.referenceId,
      tx.orderId,
      tx.tournamentTitle,
      tx.squadName,
      tx.captainIgn,
      tx.playerUid,
      getPaymentMethodLabel(tx.method),
      getStatusLabel(tx.status),
      tx.breakdown.baseFeeInr,
      tx.breakdown.platformServiceFeeInr,
      tx.breakdown.gstInr,
      tx.breakdown.totalPayableInr,
      tx.createdAt,
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  return [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
}
