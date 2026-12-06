import { PaymentTransaction } from './paymentLogic';

export type ManualPaymentStatus = 'pending' | 'verified' | 'rejected';

export interface ManualMerchantConfig {
  enabled: boolean;
  merchantName: string;
  upiVpa: string;
  accountHolderLegalName: string;
  adultAgeConfirmed: boolean;
  merchantKycVerified: boolean;
  panMasked: string;
  instructions: string;
  updatedByEmail?: string;
  updatedAt: string;
}

export interface PublicManualMerchantInfo {
  enabled: boolean;
  merchantName: string;
  upiVpa: string;
  accountHolderLegalName: string;
  adultAgeConfirmed: boolean;
  merchantKycVerified: boolean;
  instructions: string;
}

export interface ManualPaymentSubmission {
  id: string;
  transactionId: string;
  referenceId: string;
  transactionRef: string;
  normalizedRef: string;
  tournamentId: string;
  tournamentTitle: string;
  gameLabel: string;
  squadName: string;
  captainIgn: string;
  playerUid: string;
  ownerUid?: string;
  expectedAmountInr: number;
  submittedAmountInr: number;
  proofImageUrl: string;
  status: ManualPaymentStatus;
  rejectionReason?: string;
  reviewedByName?: string;
  reviewedByRole?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ManualVerificationAuditEntry {
  id: string;
  submissionId: string;
  transactionRef: string;
  action:
    | 'SUBMITTED'
    | 'MERCHANT_CONFIG_UPDATED'
    | 'DUPLICATE_FLAGGED'
    | 'APPROVED'
    | 'REJECTED';
  actorName: string;
  actorRole: string;
  details: string;
  timestamp: string;
}

export interface DuplicateRefMatch {
  source: 'manual_submission' | 'gateway_tx';
  id: string;
  status: string;
  squadName: string;
  tournamentTitle: string;
  createdAt: string;
}

export interface DuplicateRefCheckResult {
  normalizedRef: string;
  isDuplicate: boolean;
  severity: 'none' | 'warning' | 'blocking';
  matches: DuplicateRefMatch[];
}

export function createDefaultManualMerchantConfig(): ManualMerchantConfig {
  return {
    enabled: false,
    merchantName: '',
    upiVpa: '',
    accountHolderLegalName: '',
    adultAgeConfirmed: false,
    merchantKycVerified: false,
    panMasked: '',
    instructions:
      'Scan the verified ArenaX merchant QR using any UPI app, pay the exact INR event fee shown, then enter your 12-digit UTR / transaction reference and upload a screenshot.',
    updatedAt: new Date().toISOString(),
  };
}

export function toPublicManualMerchantInfo(cfg: ManualMerchantConfig): PublicManualMerchantInfo {
  const ready = cfg.enabled && cfg.adultAgeConfirmed && cfg.merchantKycVerified && isValidUpiVpa(cfg.upiVpa);
  return {
    enabled: ready,
    merchantName: ready ? cfg.merchantName : '',
    upiVpa: ready ? cfg.upiVpa : '',
    accountHolderLegalName: ready ? cfg.accountHolderLegalName : '',
    adultAgeConfirmed: cfg.adultAgeConfirmed,
    merchantKycVerified: cfg.merchantKycVerified,
    instructions: cfg.instructions,
  };
}

export function normalizeTransactionRef(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function isValidUpiVpa(vpa: string): boolean {
  const clean = String(vpa || '').trim();
  return /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z]{2,32}$/.test(clean);
}

export function isValidProofImageUrl(url: string): boolean {
  const value = String(url || '').trim();
  if (!value || value.length > 3_000_000) return false;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(value)) {
    return true;
  }
  if (/^https:\/\/[^\s<>"']{6,500}$/.test(value)) {
    return true;
  }
  return false;
}

export function validateMerchantConfigActivation(
  cfg: Pick<
    ManualMerchantConfig,
    'enabled' | 'merchantName' | 'upiVpa' | 'accountHolderLegalName' | 'adultAgeConfirmed' | 'merchantKycVerified'
  >
): { valid: boolean; error?: string } {
  if (!cfg.enabled) {
    return { valid: true };
  }
  if (!cfg.adultAgeConfirmed) {
    return {
      valid: false,
      error: 'An eligible adult (18+) administrator must attest eligibility before enabling manual payments.',
    };
  }
  if (!cfg.merchantKycVerified) {
    return {
      valid: false,
      error: 'Merchant KYC / bank account verification is required before enabling manual QR payments.',
    };
  }
  if (cfg.accountHolderLegalName.trim().length < 3) {
    return {
      valid: false,
      error: 'Legal account holder or business name must be at least 3 characters.',
    };
  }
  if (cfg.merchantName.trim().length < 3) {
    return {
      valid: false,
      error: 'Merchant display name must be at least 3 characters.',
    };
  }
  if (!isValidUpiVpa(cfg.upiVpa)) {
    return {
      valid: false,
      error: 'Enter a valid verified merchant UPI ID (e.g. arenax.events@okicici).',
    };
  }
  return { valid: true };
}

export function validateManualPaymentSubmission(input: {
  transactionRef: string;
  submittedAmountInr: number;
  expectedAmountInr: number;
  proofImageUrl: string;
}): { valid: boolean; normalizedRef: string; error?: string } {
  const normalizedRef = normalizeTransactionRef(input.transactionRef);
  if (normalizedRef.length < 8 || normalizedRef.length > 40) {
    return {
      valid: false,
      normalizedRef,
      error: 'Transaction Reference / UTR ID must be 8 to 40 alphanumeric characters.',
    };
  }
  const expected = Math.round(input.expectedAmountInr);
  const submitted = Math.round(input.submittedAmountInr);
  if (!Number.isFinite(expected) || expected <= 0) {
    return {
      valid: false,
      normalizedRef,
      error: 'Manual verification applies only to paid fixed-fee tournaments.',
    };
  }
  if (!Number.isFinite(submitted) || submitted !== expected) {
    return {
      valid: false,
      normalizedRef,
      error: `Payment amount must exactly match ₹${expected.toLocaleString('en-IN')}.`,
    };
  }
  if (!isValidProofImageUrl(input.proofImageUrl)) {
    return {
      valid: false,
      normalizedRef,
      error: 'Upload a valid PNG, JPEG, or WebP payment proof screenshot.',
    };
  }
  return { valid: true, normalizedRef };
}

export function detectDuplicateTransactionReference(
  submissions: Pick<
    ManualPaymentSubmission,
    'id' | 'normalizedRef' | 'transactionRef' | 'status' | 'squadName' | 'tournamentTitle' | 'createdAt'
  >[],
  gatewayTransactions: Pick<
    PaymentTransaction,
    'id' | 'referenceId' | 'status' | 'squadName' | 'tournamentTitle' | 'createdAt' | 'gateway'
  >[],
  candidateRef: string,
  excludeSubmissionId?: string
): DuplicateRefCheckResult {
  const normalizedRef = normalizeTransactionRef(candidateRef);
  if (!normalizedRef) {
    return { normalizedRef: '', isDuplicate: false, severity: 'none', matches: [] };
  }

  const matches: DuplicateRefMatch[] = [];

  for (const sub of submissions) {
    if (excludeSubmissionId && sub.id === excludeSubmissionId) continue;
    const subNorm = normalizeTransactionRef(sub.normalizedRef || sub.transactionRef);
    if (subNorm === normalizedRef) {
      matches.push({
        source: 'manual_submission',
        id: sub.id,
        status: sub.status,
        squadName: sub.squadName,
        tournamentTitle: sub.tournamentTitle,
        createdAt: sub.createdAt,
      });
    }
  }

  for (const tx of gatewayTransactions) {
    if (tx.gateway === 'manual_upi') continue; // manual_upi is linked to submissions above
    const txNorm = normalizeTransactionRef(tx.referenceId);
    if (txNorm === normalizedRef) {
      matches.push({
        source: 'gateway_tx',
        id: tx.id,
        status: tx.status,
        squadName: tx.squadName,
        tournamentTitle: tx.tournamentTitle,
        createdAt: tx.createdAt,
      });
    }
  }

  if (matches.length === 0) {
    return { normalizedRef, isDuplicate: false, severity: 'none', matches: [] };
  }

  const hasBlocking = matches.some(
    (m) => m.status === 'verified' || m.status === 'success' || m.status === 'pending'
  );

  return {
    normalizedRef,
    isDuplicate: true,
    severity: hasBlocking ? 'blocking' : 'warning',
    matches,
  };
}

export function buildMerchantUpiUri(
  cfg: Pick<PublicManualMerchantInfo, 'upiVpa' | 'merchantName'>,
  amountInr: number,
  note: string
): string {
  const cleanAmount = Math.max(0, Math.round(amountInr));
  return `upi://pay?pa=${encodeURIComponent(cfg.upiVpa)}&pn=${encodeURIComponent(
    cfg.merchantName || 'ArenaX Events'
  )}&am=${cleanAmount}&cu=INR&tn=${encodeURIComponent(note)}`;
}

export function getManualStatusLabel(status: ManualPaymentStatus): string {
  switch (status) {
    case 'pending':
      return 'Pending Verification';
    case 'verified':
      return 'Verified';
    case 'rejected':
      return 'Rejected';
  }
}
