import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  ImagePlus,
  Lock,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Upload,
  Wallet,
  X,
  XCircle,
  Copy,
  Check,
} from 'lucide-react';
import { motion } from 'motion/react';
import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from 'react';
import { PlayerProfile, Tournament } from '../data/arenaxData';
import {
  calculateFeeBreakdown,
  formatInr,
  getPaymentMethodLabel,
  PaymentMethod,
  PaymentTransaction,
  validateCheckoutInput,
} from '../utils/paymentLogic';
import {
  buildMerchantUpiUri,
  ManualPaymentSubmission,
  PublicManualMerchantInfo,
  validateManualPaymentSubmission,
} from '../utils/manualPaymentLogic';
import { syncManualPaymentSubmissionToFirestore } from '../firebase';
import { canDebitWallet, UserWalletSummary, WalletLedgerEntry } from '../utils/walletLogic';
import { downloadTransactionReceipt } from './ReceiptModal';

interface PaymentCheckoutModalProps {
  tournament: Tournament | null;
  profile: PlayerProfile | null;
  googleUser?: { uid: string; email: string; displayName?: string } | null;
  deviceId?: string;
  wallet?: UserWalletSummary | null;
  alreadyJoined: boolean;
  enabledMethods: Record<PaymentMethod, boolean>;
  manualMerchant?: PublicManualMerchantInfo;
  onClose: () => void;
  onRequireGoogleAuth?: () => void;
  onOpenTopUp?: (suggestedAmount?: number) => void;
  onWalletCheckoutUpdated?: (wallet: UserWalletSummary, ledger: WalletLedgerEntry[]) => void;
  onManualSubmissionCreated?: (submission: ManualPaymentSubmission, tx: PaymentTransaction) => void;
  onRegistrationComplete: (payload: {
    tournament: Tournament;
    squadName: string;
    captainIgn: string;
    uid: string;
    roomId: string;
    passcode: string;
    roomUnlocked?: boolean;
    roomLockReason?: string;
    transaction: PaymentTransaction;
  }) => void;
  onTransactionRecorded: (tx: PaymentTransaction) => void;
  onViewPaymentsDashboard: () => void;
}

type CheckoutStep = 'details' | 'hosted_gateway' | 'manual_qr' | 'processing' | 'result';

interface OrderSession {
  orderId: string;
  orderSignature: string;
  amountInr: number;
  upiIntentUri: string;
}

function HostedQrSvg({ seed }: { seed: string }) {
  // Deterministic crisp inline SVG QR pattern (no external image hosts)
  const cells = useMemo(() => {
    const size = 15;
    const grid: boolean[] = [];
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i++) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const isTopLeftFinder = r < 4 && c < 4;
        const isTopRightFinder = r < 4 && c >= size - 4;
        const isBottomLeftFinder = r >= size - 4 && c < 4;
        if (isTopLeftFinder || isTopRightFinder || isBottomLeftFinder) {
          const lr = r < 4 ? r : r - (size - 4);
          const lc = c < 4 ? c : c - (size - 4);
          const border = lr === 0 || lr === 3 || lc === 0 || lc === 3;
          const center = (lr === 1 || lr === 2) && (lc === 1 || lc === 2);
          grid.push(border || center);
        } else {
          hash = Math.imul(hash ^ (r * 31 + c * 17), 16777619);
          grid.push((hash & 1) === 1);
        }
      }
    }
    return grid;
  }, [seed]);

  return (
    <svg
      viewBox="0 0 15 15"
      className="w-36 h-36 bg-white p-2 rounded border-2 border-tertiary"
      role="img"
      aria-label="Razorpay Hosted UPI QR Code"
    >
      {cells.map((filled, idx) =>
        filled ? (
          <rect
            key={idx}
            x={idx % 15}
            y={Math.floor(idx / 15)}
            width={1}
            height={1}
            fill="#111116"
          />
        ) : null
      )}
    </svg>
  );
}

export function PaymentCheckoutModal({
  tournament,
  profile,
  googleUser,
  deviceId,
  wallet,
  alreadyJoined,
  enabledMethods,
  manualMerchant,
  onClose,
  onRequireGoogleAuth,
  onOpenTopUp,
  onWalletCheckoutUpdated,
  onManualSubmissionCreated,
  onRegistrationComplete,
  onTransactionRecorded,
  onViewPaymentsDashboard,
}: PaymentCheckoutModalProps) {
  const [step, setStep] = useState<CheckoutStep>('details');
  const [squadName, setSquadName] = useState(profile?.squadName || '');
  const [captainIgn, setCaptainIgn] = useState(profile?.ign || '');
  const [uid, setUid] = useState(profile?.uid || '');
  const [ageCategory, setAgeCategory] = useState<'adult_18_plus' | 'minor_with_consent'>(
    'adult_18_plus'
  );
  const [guardianName, setGuardianName] = useState('');
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [policyAccepted, setPolicyAccepted] = useState(false);

  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod>('upi');
  const [upiApp, setUpiApp] = useState('Google Pay');
  const [selectedBank, setSelectedBank] = useState('HDFC Bank');

  const [orderSession, setOrderSession] = useState<OrderSession | null>(null);
  const [resultTx, setResultTx] = useState<PaymentTransaction | null>(null);
  const [manualSubmission, setManualSubmission] = useState<ManualPaymentSubmission | null>(null);
  const [manualAmount, setManualAmount] = useState('');
  const [manualTxRef, setManualTxRef] = useState('');
  const [manualProofUrl, setManualProofUrl] = useState('');
  const [manualUploading, setManualUploading] = useState(false);
  const [manualCopiedVpa, setManualCopiedVpa] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const tournamentId = tournament?.id;

  useEffect(() => {
    if (tournamentId) {
      setStep('details');
      setSquadName(profile?.squadName || '');
      setCaptainIgn(profile?.ign || '');
      setUid(profile?.uid || '');
      setAgeCategory('adult_18_plus');
      setGuardianName('');
      setAgeConfirmed(false);
      setPolicyAccepted(false);
      setOrderSession(null);
      setResultTx(null);
      setManualSubmission(null);
      setManualAmount('');
      setManualTxRef('');
      setManualProofUrl('');
      setManualUploading(false);
      setManualCopiedVpa(false);
      setErrorMsg('');
      setSubmitting(false);

      const firstEnabled = (
        ['upi', 'qr', 'debit_card', 'credit_card', 'net_banking'] as PaymentMethod[]
      ).find((m) => enabledMethods[m]);
      if (firstEnabled) setSelectedMethod(firstEnabled);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tournamentId]);

  if (!tournament) return null;

  const breakdown = calculateFeeBreakdown(tournament.entryFeeInr);

  const handleDetailsSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!googleUser) {
      setErrorMsg('Please sign in with your Google account (1 account per device) before registering.');
      return;
    }
    const check = validateCheckoutInput({
      squadName,
      captainIgn,
      playerUid: uid,
      ageConfirmed,
      ageCategory,
      guardianName,
      policyAccepted,
    });
    if (!check.valid) {
      setErrorMsg(check.error || 'Please complete all required fields.');
      return;
    }

    setErrorMsg('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/payments/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tournamentId: tournament.id,
          squadName: squadName.trim(),
          captainIgn: captainIgn.trim(),
          playerUid: uid.trim(),
          googleUid: googleUser.uid,
          googleEmail: googleUser.email,
          deviceId,
          ageConfirmed,
          ageCategory,
          guardianName: guardianName.trim(),
          policyAccepted,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Unable to initiate order.');
        setSubmitting(false);
        return;
      }

      if (data.freeEntryConfirmed) {
        setResultTx(data.transaction);
        setStep('result');
        onRegistrationComplete({
          tournament,
          squadName: squadName.trim(),
          captainIgn: captainIgn.trim(),
          uid: uid.trim(),
          roomId: data.roomId || '',
          passcode: data.passcode || '',
          roomUnlocked: Boolean(data.roomUnlocked),
          roomLockReason: data.roomLockReason,
          transaction: data.transaction,
        });
      } else {
        setOrderSession({
          orderId: data.orderId,
          orderSignature: data.orderSignature,
          amountInr: data.amountInr,
          upiIntentUri: data.upiIntentUri,
        });
        setStep('hosted_gateway');
      }
    } catch {
      setErrorMsg('Network error reaching ArenaX verification server. Please retry.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleWalletInstantPay = async () => {
    if (!googleUser) {
      setErrorMsg('Please sign in with your Google account (1 account per device) before paying.');
      return;
    }
    const check = validateCheckoutInput({
      squadName,
      captainIgn,
      playerUid: uid,
      ageConfirmed,
      ageCategory,
      guardianName,
      policyAccepted,
    });
    if (!check.valid) {
      setErrorMsg(check.error || 'Please complete all required fields.');
      return;
    }

    setErrorMsg('');
    setStep('processing');
    await new Promise((r) => setTimeout(r, 450));

    try {
      const res = await fetch('/api/payments/wallet-pay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tournamentId: tournament.id,
          squadName: squadName.trim(),
          captainIgn: captainIgn.trim(),
          playerUid: uid.trim(),
          googleUid: googleUser.uid,
          googleEmail: googleUser.email,
          deviceId,
          ageConfirmed,
          ageCategory,
          guardianName: guardianName.trim(),
          policyAccepted,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Unable to complete ArenaX Wallet payment.');
        setStep('details');
        return;
      }

      if (data.wallet && Array.isArray(data.ledger)) {
        onWalletCheckoutUpdated?.(data.wallet, data.ledger);
      }
      setResultTx(data.transaction);
      setStep('result');
      onTransactionRecorded(data.transaction);

      if (data.registrationConfirmed) {
        onRegistrationComplete({
          tournament,
          squadName: squadName.trim(),
          captainIgn: captainIgn.trim(),
          uid: uid.trim(),
          roomId: data.roomId || '',
          passcode: data.passcode || '',
          roomUnlocked: Boolean(data.roomUnlocked),
          roomLockReason: data.roomLockReason,
          transaction: data.transaction,
        });
      }
    } catch {
      setErrorMsg('Network error processing ArenaX Wallet checkout. Please retry.');
      setStep('details');
    }
  };

  const executeGatewayOutcome = async (
    outcome: 'success' | 'failed' | 'cancelled' | 'pending'
  ) => {
    if (!orderSession) return;
    setErrorMsg('');
    setStep('processing');

    await new Promise((r) => setTimeout(r, 650));

    try {
      const res = await fetch('/api/payments/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: orderSession.orderId,
          orderSignature: orderSession.orderSignature,
          method: selectedMethod,
          outcome,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Backend payment verification failed.');
        setStep('hosted_gateway');
        return;
      }

      setResultTx(data.transaction);
      setStep('result');
      onTransactionRecorded(data.transaction);

      if (data.registrationConfirmed) {
        onRegistrationComplete({
          tournament,
          squadName: squadName.trim(),
          captainIgn: captainIgn.trim(),
          uid: uid.trim(),
          roomId: data.roomId || '',
          passcode: data.passcode || '',
          roomUnlocked: Boolean(data.roomUnlocked),
          roomLockReason: data.roomLockReason,
          transaction: data.transaction,
        });
      }
    } catch {
      setErrorMsg('Verification request failed. Check your connection and retry.');
      setStep('hosted_gateway');
    }
  };

  const handleRetryPendingCheck = async () => {
    if (!resultTx) return;
    setStep('processing');
    try {
      const res = await fetch('/api/payments/retry-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ txId: resultTx.id }),
      });
      const data = await res.json();
      if (res.ok && data.transaction) {
        setResultTx(data.transaction);
        setStep('result');
        onTransactionRecorded(data.transaction);
        if (data.registrationConfirmed) {
          onRegistrationComplete({
            tournament,
            squadName: squadName.trim(),
            captainIgn: captainIgn.trim(),
            uid: uid.trim(),
            roomId: data.roomId || '',
            passcode: data.passcode || '',
            roomUnlocked: Boolean(data.roomUnlocked),
            roomLockReason: data.roomLockReason,
            transaction: data.transaction,
          });
        }
      } else {
        setStep('result');
      }
    } catch {
      setStep('result');
    }
  };

  const handleEnterManualQr = () => {
    if (!googleUser) {
      setErrorMsg('Please sign in with your Google account (1 account per device) before registering.');
      return;
    }
    const check = validateCheckoutInput({
      squadName,
      captainIgn,
      playerUid: uid,
      ageConfirmed,
      ageCategory,
      guardianName,
      policyAccepted,
    });
    if (!check.valid) {
      setErrorMsg(check.error || 'Please complete all required registration fields first.');
      return;
    }
    setErrorMsg('');
    setManualAmount(String(breakdown.totalPayableInr));
    setManualTxRef('');
    setManualProofUrl('');
    setStep('manual_qr');
  };

  const handleManualProofFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setErrorMsg('Please upload a PNG, JPEG, or WebP payment screenshot.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setErrorMsg('Screenshot file must be smaller than 2MB.');
      return;
    }
    setErrorMsg('');
    setManualUploading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Unable to read image file.'));
        reader.readAsDataURL(file);
      });
      const res = await fetch('/api/payments/manual/upload-proof', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to process payment proof image.');
      } else {
        setManualProofUrl(data.url);
      }
    } catch {
      setErrorMsg('Failed to read selected payment screenshot.');
    } finally {
      setManualUploading(false);
    }
  };

  const handleManualSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!googleUser) {
      setErrorMsg('Google account verification is required.');
      return;
    }
    const numericAmount = Number(manualAmount);
    const check = validateManualPaymentSubmission({
      transactionRef: manualTxRef,
      submittedAmountInr: numericAmount,
      expectedAmountInr: breakdown.totalPayableInr,
      proofImageUrl: manualProofUrl,
    });
    if (!check.valid) {
      setErrorMsg(check.error || 'Please complete all manual payment proof details.');
      return;
    }

    setErrorMsg('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/payments/manual/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tournamentId: tournament.id,
          squadName: squadName.trim(),
          captainIgn: captainIgn.trim(),
          playerUid: uid.trim(),
          googleUid: googleUser.uid,
          googleEmail: googleUser.email,
          deviceId,
          ageConfirmed,
          ageCategory,
          guardianName: guardianName.trim(),
          policyAccepted,
          transactionRef: manualTxRef.trim(),
          submittedAmountInr: numericAmount,
          proofImageUrl: manualProofUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Unable to submit manual payment proof.');
        return;
      }

      if (data.submission) {
        setManualSubmission(data.submission);
        void syncManualPaymentSubmissionToFirestore({
          id: data.submission.id,
          tournamentId: data.submission.tournamentId,
          transactionRef: data.submission.transactionRef,
          normalizedRef: data.submission.normalizedRef,
          submittedAmountInr: data.submission.submittedAmountInr,
          proofImageUrl: data.submission.proofImageUrl,
        }).catch(() => undefined);
      }
      if (data.transaction) {
        setResultTx(data.transaction);
        onTransactionRecorded(data.transaction);
        if (data.submission) {
          onManualSubmissionCreated?.(data.submission, data.transaction);
        }
      }
      setStep('result');
    } catch {
      setErrorMsg('Network error submitting payment proof. Please retry.');
    } finally {
      setSubmitting(false);
    }
  };

  const methodOptions: {
    id: PaymentMethod;
    label: string;
    sublabel: string;
    icon: typeof Smartphone;
  }[] = [
    { id: 'upi', label: 'UPI', sublabel: 'GPay / PhonePe / BHIM', icon: Smartphone },
    { id: 'qr', label: 'QR Code', sublabel: 'Scan & Pay Instant', icon: QrCode },
    { id: 'debit_card', label: 'Debit Card', sublabel: 'Visa / Mastercard / RuPay', icon: CreditCard },
    { id: 'credit_card', label: 'Credit Card', sublabel: 'Hosted 3DS2 Auth', icon: CreditCard },
    { id: 'net_banking', label: 'Net Banking', sublabel: '50+ Indian Banks', icon: Building2 },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#1C1512]/60 backdrop-blur-sm"
    >
      <div className="w-full max-w-2xl rounded-lg bg-surface-container border-2 border-primary-container shadow-[6px_6px_0_0] shadow-tertiary p-gutter-md sm:p-gutter-lg flex flex-col gap-gutter-md max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-outline-variant/40 pb-3">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-label text-label-md text-tertiary">{tournament.gameLabel}</span>
              <span className="inline-flex items-center gap-1 font-mono text-mono-sm text-success">
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                {breakdown.isFreeEntry ? 'Free Entry · Sandbox Mode' : 'ArenaX Verified Pass'}
              </span>
            </div>
            <h3 id="checkout-modal-title" className="font-headline text-headline-md text-on-surface">
              {tournament.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close checkout modal"
            className="p-2 rounded bg-surface-container-high text-on-surface-variant hover:text-on-surface cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Already Joined Guard */}
        {alreadyJoined && step === 'details' ? (
          <div className="p-4 rounded bg-surface-container-high border-2 border-success/60 flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-6 h-6 text-success shrink-0" aria-hidden="true" />
              <div className="flex flex-col">
                <span className="font-title text-title-md text-on-surface">
                  Registration Already Confirmed
                </span>
                <span className="font-body text-body-md text-on-surface-variant">
                  Duplicate payments and registrations are blocked. Your squad slot and Room ID credentials are active in My Matches.
                </span>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded bg-surface-container border border-outline-variant font-label text-label-md text-on-surface cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onViewPaymentsDashboard();
                }}
                className="px-4 py-2 rounded bg-volt text-on-volt border-2 border-on-volt font-label text-label-md cursor-pointer"
              >
                View Receipt &amp; Dashboard
              </button>
            </div>
          </div>
        ) : null}

        {/* STEP 1: Registration Details & Transparent INR Breakdown */}
        {!alreadyJoined && step === 'details' && (
          <form onSubmit={handleDetailsSubmit} className="flex flex-col gap-gutter-md">
            {!googleUser ? (
              <div className="p-3.5 rounded bg-surface-container-low border-2 border-volt flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-col gap-0.5">
                  <span className="font-label text-label-md text-volt">
                    GOOGLE ACCOUNT REQUIRED (1 DEVICE · 1 ACCOUNT)
                  </span>
                  <span className="font-body text-xs text-on-surface-variant">
                    Sign in with Google first to lock your entry to this device and prevent duplicate accounts.
                  </span>
                </div>
                {onRequireGoogleAuth && (
                  <button
                    type="button"
                    onClick={onRequireGoogleAuth}
                    className="px-4 py-2 rounded bg-white text-[#111116] border-2 border-volt shadow-[2px_2px_0_0] shadow-magenta font-label text-label-md cursor-pointer whitespace-nowrap"
                  >
                    Sign In with Google
                  </button>
                )}
              </div>
            ) : (
              <div className="px-3 py-2 rounded bg-surface-container-lowest border border-success/50 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-mono text-success">
                  Verified Google Account: {googleUser.email}
                </span>
                <span className="font-mono text-outline">1 Device Lock Active</span>
              </div>
            )}
            {/* Registration Summary & INR Fee Breakdown */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
              <div className="p-3.5 rounded bg-surface-container-low border border-outline-variant/50 flex flex-col gap-2">
                <span className="font-label text-label-md text-tertiary">REGISTRATION SUMMARY</span>
                <div className="text-body-md text-on-surface-variant flex flex-col gap-1">
                  <div className="flex justify-between">
                    <span>Schedule</span>
                    <span className="font-mono text-on-surface">{tournament.scheduleLabel}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Format</span>
                    <span className="text-on-surface">{tournament.mapOrFormat}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Remaining Slots</span>
                    <span className="font-mono text-volt tabular-nums">
                      {Math.max(0, tournament.maxSlots - tournament.registeredSlots)} / {tournament.maxSlots}
                    </span>
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded bg-surface-container-lowest border-2 border-primary-container/70 flex flex-col gap-1.5">
                <span className="font-label text-label-md text-volt">
                  {breakdown.isFreeEntry ? 'SANDBOX PASS BREAKDOWN (FREE)' : 'FEE BREAKDOWN (INR ₹)'}
                </span>
                <div className="flex justify-between text-body-md text-on-surface-variant">
                  <span>Event Service Fee</span>
                  <span className="font-mono tabular-nums">{formatInr(breakdown.baseFeeInr)}</span>
                </div>
                <div className="flex justify-between text-body-md text-on-surface-variant">
                  <span>Platform &amp; Anti-Cheat Fee</span>
                  <span className="font-mono tabular-nums">
                    {formatInr(breakdown.platformServiceFeeInr)}
                  </span>
                </div>
                <div className="flex justify-between text-body-md text-on-surface-variant">
                  <span>GST (18% on Platform Fee)</span>
                  <span className="font-mono tabular-nums">{formatInr(breakdown.gstInr)}</span>
                </div>
                <div className="border-t border-outline-variant/40 pt-1.5 mt-0.5 flex justify-between items-center">
                  <span className="font-title text-title-md text-on-surface">Total Payable</span>
                  <span className="font-mono text-title-lg text-volt tabular-nums">
                    {breakdown.isFreeEntry ? 'FREE (₹0)' : formatInr(breakdown.totalPayableInr)}
                  </span>
                </div>
              </div>
            </div>

            {/* Player & Squad Fields */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <label htmlFor="chk-squad" className="font-label text-label-md text-on-surface-variant">
                  SQUAD NAME
                </label>
                <input
                  id="chk-squad"
                  type="text"
                  value={squadName}
                  onChange={(e) => setSquadName(e.target.value)}
                  placeholder="e.g. CYBER DRIFT"
                  className="w-full px-3 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface focus:outline-none focus:border-tertiary"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="chk-ign" className="font-label text-label-md text-on-surface-variant">
                  CAPTAIN IGN
                </label>
                <input
                  id="chk-ign"
                  type="text"
                  value={captainIgn}
                  onChange={(e) => setCaptainIgn(e.target.value)}
                  placeholder="e.g. Kaze_AX"
                  className="w-full px-3 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface focus:outline-none focus:border-tertiary"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="chk-uid" className="font-label text-label-md text-on-surface-variant">
                  IN-GAME UID
                </label>
                <input
                  id="chk-uid"
                  type="text"
                  value={uid}
                  onChange={(e) => setUid(e.target.value)}
                  placeholder="e.g. AX-514892"
                  className="w-full px-3 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface font-mono focus:outline-none focus:border-tertiary"
                />
              </div>
            </div>

            {/* Age Eligibility & Fair Play Compliance */}
            <div className="p-3.5 rounded bg-surface-container-low border border-outline-variant/50 flex flex-col gap-2.5">
              <span className="font-label text-label-md text-tertiary">
                SAFETY, AGE ELIGIBILITY &amp; FAIR PLAY
              </span>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setAgeCategory('adult_18_plus')}
                  className={`px-3 py-1.5 rounded font-label text-label-md border cursor-pointer ${
                    ageCategory === 'adult_18_plus'
                      ? 'bg-primary-container text-on-primary-container border-tertiary'
                      : 'bg-surface-container text-on-surface-variant border-outline-variant'
                  }`}
                >
                  Player 18+ Years
                </button>
                <button
                  type="button"
                  onClick={() => setAgeCategory('minor_with_consent')}
                  className={`px-3 py-1.5 rounded font-label text-label-md border cursor-pointer ${
                    ageCategory === 'minor_with_consent'
                      ? 'bg-primary-container text-on-primary-container border-tertiary'
                      : 'bg-surface-container text-on-surface-variant border-outline-variant'
                  }`}
                >
                  Age 13–17 (Parental Consent)
                </button>
              </div>

              {ageCategory === 'minor_with_consent' && (
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="chk-guardian"
                    className="font-label text-label-md text-on-surface-variant"
                  >
                    PARENT / LEGAL GUARDIAN FULL NAME
                  </label>
                  <input
                    id="chk-guardian"
                    type="text"
                    value={guardianName}
                    onChange={(e) => setGuardianName(e.target.value)}
                    placeholder="Required for players under 18"
                    className="w-full px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-on-surface focus:outline-none focus:border-tertiary"
                  />
                </div>
              )}

              <label className="flex items-start gap-2.5 text-body-md text-on-surface-variant cursor-pointer">
                <input
                  type="checkbox"
                  checked={ageConfirmed}
                  onChange={(e) => setAgeConfirmed(e.target.checked)}
                  className="mt-1 rounded border-outline-variant bg-surface-container-lowest text-primary-container focus:ring-tertiary"
                />
                <span>
                  I confirm I meet the age requirement (18+, or 13–17 with verified parent/guardian consent).
                </span>
              </label>

              <label className="flex items-start gap-2.5 text-body-md text-on-surface-variant cursor-pointer">
                <input
                  type="checkbox"
                  checked={policyAccepted}
                  onChange={(e) => setPolicyAccepted(e.target.checked)}
                  className="mt-1 rounded border-outline-variant bg-surface-container-lowest text-primary-container focus:ring-tertiary"
                />
                <span>
                  I agree to the Fair Play &amp; Refund Policy (fixed event hosting fee only; no wagering or player-funded pools; 100% refund if requested ≥ 2h prior to lobby lock).
                </span>
              </label>
            </div>

            {!breakdown.isFreeEntry && googleUser && (() => {
              const walletBalance = wallet?.balanceInr ?? 0;
              const walletStatus = wallet?.status ?? 'active';
              const walletCheck = canDebitWallet(
                walletBalance,
                breakdown.totalPayableInr,
                walletStatus
              );
              return (
                <div className="p-3.5 rounded bg-surface-container-lowest border-2 border-tertiary/60 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <Wallet className="w-5 h-5 text-volt shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="flex flex-col">
                      <span className="font-label text-label-md text-volt">
                        ARENAX WALLET · BALANCE {formatInr(walletBalance)}
                      </span>
                      <span className="font-body text-xs text-on-surface-variant">
                        {walletCheck.allowed
                          ? `Instant 1-tap registration (${formatInr(breakdown.totalPayableInr)} debited from wallet).`
                          : walletStatus === 'frozen'
                          ? 'Wallet is currently frozen by moderation.'
                          : `Need ${formatInr(walletCheck.shortfallInr)} more to pay directly with Wallet.`}
                      </span>
                    </div>
                  </div>
                  {walletCheck.allowed ? (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleWalletInstantPay}
                      className="px-4 py-2 rounded bg-tertiary text-on-tertiary border-2 border-on-tertiary font-label text-label-md cursor-pointer whitespace-nowrap disabled:opacity-60"
                    >
                      Pay {formatInr(breakdown.totalPayableInr)} from Wallet
                    </button>
                  ) : (
                    walletStatus !== 'frozen' &&
                    onOpenTopUp && (
                      <button
                        type="button"
                        onClick={() => onOpenTopUp(Math.max(50, walletCheck.shortfallInr))}
                        className="px-4 py-2 rounded bg-surface-container border-2 border-volt text-volt hover:bg-volt hover:text-on-volt transition-colors font-label text-label-md cursor-pointer whitespace-nowrap"
                      >
                        Top Up {formatInr(Math.max(50, walletCheck.shortfallInr))}
                      </button>
                    )
                  )}
                </div>
              );
            })()}

            {/* Manual UPI QR Verification Option (Disabled by default until enabled by Adult Admin) */}
            {!breakdown.isFreeEntry && (
              <div className="p-3.5 rounded bg-surface-container-low border border-outline-variant/60 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <QrCode
                    className={`w-5 h-5 shrink-0 mt-0.5 ${
                      manualMerchant?.enabled ? 'text-tertiary' : 'text-outline'
                    }`}
                    aria-hidden="true"
                  />
                  <div className="flex flex-col">
                    <span className="font-label text-label-md text-on-surface">
                      MANUAL MERCHANT QR &amp; UTR PROOF{' '}
                      <span
                        className={`ml-1.5 font-mono text-[11px] ${
                          manualMerchant?.enabled ? 'text-success' : 'text-outline'
                        }`}
                      >
                        {manualMerchant?.enabled ? 'ENABLED' : 'DISABLED BY DEFAULT'}
                      </span>
                    </span>
                    <span className="font-body text-xs text-on-surface-variant">
                      {manualMerchant?.enabled
                        ? `Pay via ${manualMerchant.merchantName} (${manualMerchant.upiVpa}) and upload UTR + screenshot for admin verification.`
                        : 'Manual QR payments stay disabled until an eligible verified adult administrator configures a verified merchant account.'}
                    </span>
                  </div>
                </div>
                {manualMerchant?.enabled && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleEnterManualQr}
                    className="px-4 py-2 rounded bg-surface-container-high border-2 border-tertiary text-tertiary hover:bg-tertiary hover:text-on-tertiary transition-colors font-label text-label-md cursor-pointer whitespace-nowrap"
                  >
                    Pay via Merchant QR
                  </button>
                )}
              </div>
            )}

            {errorMsg && (
              <p role="alert" className="font-body text-body-md text-error bg-error-container/20 border border-error/50 px-3 py-2 rounded">
                {errorMsg}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="inline-flex items-center gap-1.5 font-mono text-mono-sm text-outline">
                <ShieldCheck className="w-4 h-4 text-tertiary" aria-hidden="true" />
                Zero card/PIN storage
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded text-on-surface-variant hover:bg-surface-container-high font-label text-label-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-6 py-2.5 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[3px_3px_0_0] shadow-magenta font-label text-label-lg cursor-pointer disabled:opacity-60"
                >
                  {submitting
                    ? 'Validating...'
                    : breakdown.isFreeEntry
                    ? 'Confirm Free Registration'
                    : `Razorpay Checkout (${formatInr(breakdown.totalPayableInr)})`}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* STEP 2B: Manual Merchant QR & Payment Proof Upload */}
        {step === 'manual_qr' && manualMerchant?.enabled && (
          <form onSubmit={handleManualSubmit} className="flex flex-col gap-gutter-md">
            <div className="p-4 rounded bg-surface-container-lowest border-2 border-tertiary/70 flex flex-col sm:flex-row items-center gap-4">
              <HostedQrSvg
                seed={buildMerchantUpiUri(
                  manualMerchant,
                  breakdown.totalPayableInr,
                  `AX-${tournament.id.slice(0, 8)}`
                )}
              />
              <div className="flex-1 flex flex-col gap-1.5 w-full">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-label text-label-md text-tertiary">
                    VERIFIED MERCHANT QR
                  </span>
                  <span className="font-mono text-title-md text-volt tabular-nums">
                    {formatInr(breakdown.totalPayableInr)}
                  </span>
                </div>
                <p className="font-title text-title-md text-on-surface">
                  {manualMerchant.merchantName}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-1 rounded bg-surface-container border border-outline-variant font-mono text-xs text-tertiary">
                    {manualMerchant.upiVpa}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(manualMerchant.upiVpa).catch(() => undefined);
                      setManualCopiedVpa(true);
                      window.setTimeout(() => setManualCopiedVpa(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-surface-container-high border border-outline-variant text-xs font-label text-on-surface cursor-pointer"
                  >
                    {manualCopiedVpa ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-success" aria-hidden="true" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        Copy UPI ID
                      </>
                    )}
                  </button>
                </div>
                <p className="font-body text-xs text-on-surface-variant">
                  Account Holder (18+ KYC Verified):{' '}
                  <strong className="text-on-surface">{manualMerchant.accountHolderLegalName}</strong>
                </p>
                <p className="font-body text-xs text-outline">{manualMerchant.instructions}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <label htmlFor="man-amount" className="font-label text-label-md text-on-surface-variant">
                  PAID AMOUNT (INR ₹)
                </label>
                <input
                  id="man-amount"
                  type="number"
                  min={1}
                  step={1}
                  value={manualAmount}
                  onChange={(e) => setManualAmount(e.target.value)}
                  className="w-full px-3 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface font-mono focus:outline-none focus:border-tertiary"
                />
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="man-utr" className="font-label text-label-md text-on-surface-variant">
                    UTR / TRANSACTION REF ID
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setManualTxRef(`UTR${Math.floor(100000000000 + Math.random() * 899999999999)}`)
                    }
                    className="text-[11px] font-mono text-tertiary hover:text-volt cursor-pointer"
                  >
                    Simulate UTR
                  </button>
                </div>
                <input
                  id="man-utr"
                  type="text"
                  value={manualTxRef}
                  onChange={(e) => setManualTxRef(e.target.value)}
                  placeholder="12-digit UTR or UPI Ref ID"
                  className="w-full px-3 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface font-mono focus:outline-none focus:border-tertiary"
                />
              </div>
            </div>

            <div className="p-3.5 rounded bg-surface-container-low border border-outline-variant/60 flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-label text-label-md text-tertiary">
                  PAYMENT PROOF SCREENSHOT (PNG / JPEG / WEBP)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setManualProofUrl(
                      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC'
                    )
                  }
                  className="text-[11px] font-mono text-volt hover:underline cursor-pointer"
                >
                  Attach Simulated Proof
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded bg-surface-container-high border border-tertiary text-tertiary font-label text-label-md cursor-pointer">
                  <Upload className="w-4 h-4" aria-hidden="true" />
                  <span>{manualUploading ? 'Uploading...' : 'Upload Screenshot'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleManualProofFileChange}
                    className="sr-only"
                  />
                </label>
                {manualProofUrl ? (
                  <div className="flex items-center gap-2">
                    <img
                      src={manualProofUrl}
                      alt="Uploaded payment proof preview"
                      className="w-12 h-12 rounded object-cover border border-success"
                    />
                    <span className="text-xs font-mono text-success">Proof Attached</span>
                  </div>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs text-outline">
                    <ImagePlus className="w-4 h-4" aria-hidden="true" />
                    No screenshot uploaded yet
                  </span>
                )}
              </div>
            </div>

            {errorMsg && (
              <p
                role="alert"
                className="font-body text-body-md text-error bg-error-container/20 border border-error/50 px-3 py-2 rounded"
              >
                {errorMsg}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setErrorMsg('');
                  setStep('details');
                }}
                className="px-4 py-2 rounded bg-surface-container border border-outline-variant text-on-surface font-label text-label-md cursor-pointer"
              >
                ← Back
              </button>
              <button
                type="submit"
                disabled={submitting || manualUploading}
                className="px-6 py-2.5 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[3px_3px_0_0] shadow-magenta font-label text-label-lg cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'Submitting Proof...' : 'Submit Payment Proof'}
              </button>
            </div>
          </form>
        )}

        {/* STEP 2: Razorpay Hosted Checkout Simulation */}
        {step === 'hosted_gateway' && orderSession && (
          <div className="flex flex-col gap-gutter-md">
            <div className="p-3 rounded bg-surface-container-lowest border border-tertiary/60 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-col">
                <span className="font-label text-label-md text-tertiary">
                  HOSTED GATEWAY SESSION · {orderSession.orderId}
                </span>
                <span className="font-body text-body-md text-on-surface-variant">
                  {squadName} · {captainIgn} ({uid})
                </span>
              </div>
              <span className="font-mono text-headline-md text-volt tabular-nums">
                {formatInr(orderSession.amountInr)}
              </span>
            </div>

            {/* Payment Method Selector */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {methodOptions.map((m) => {
                const Icon = m.icon;
                const enabled = enabledMethods[m.id];
                const active = selectedMethod === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={!enabled}
                    onClick={() => setSelectedMethod(m.id)}
                    className={`p-2.5 rounded border-2 text-left flex flex-col gap-1 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      active
                        ? 'bg-primary-container/25 border-volt text-on-surface shadow-[2px_2px_0_0] shadow-tertiary'
                        : 'bg-surface-container-low border-outline-variant/50 text-on-surface-variant hover:border-tertiary'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 ${active ? 'text-volt' : 'text-tertiary'}`}
                      aria-hidden="true"
                    />
                    <span className="font-label text-label-md text-on-surface">{m.label}</span>
                    <span className="text-[11px] text-outline leading-tight">{m.sublabel}</span>
                  </button>
                );
              })}
            </div>

            {/* Active Hosted Method Panel (Never collects card PAN/CVV/UPI PIN/Banking passwords) */}
            <div className="p-4 rounded bg-surface-container-low border border-primary-container/60 flex flex-col gap-3">
              {selectedMethod === 'upi' && (
                <div className="flex flex-col gap-2">
                  <span className="font-title text-title-md text-on-surface">
                    UPI Hosted Intent ({upiApp})
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {['Google Pay', 'PhonePe', 'Paytm', 'BHIM UPI'].map((app) => (
                      <button
                        key={app}
                        type="button"
                        onClick={() => setUpiApp(app)}
                        className={`px-3 py-1.5 rounded font-label text-label-md border cursor-pointer ${
                          upiApp === app
                            ? 'bg-tertiary text-on-tertiary border-on-tertiary'
                            : 'bg-surface-container border-outline-variant text-on-surface-variant'
                        }`}
                      >
                        {app}
                      </button>
                    ))}
                  </div>
                  <p className="font-body text-body-md text-on-surface-variant">
                    You will authorize {formatInr(orderSession.amountInr)} inside {upiApp}. ArenaX never sees or stores your UPI PIN.
                  </p>
                </div>
              )}

              {selectedMethod === 'qr' && (
                <div className="flex flex-col sm:flex-row items-center gap-4">
                  <HostedQrSvg seed={orderSession.upiIntentUri} />
                  <div className="flex flex-col gap-1.5">
                    <span className="font-title text-title-md text-on-surface">
                      Scan Razorpay Dynamic UPI QR
                    </span>
                    <p className="font-body text-body-md text-on-surface-variant">
                      Scan using any UPI app to pay {formatInr(orderSession.amountInr)} to verified merchant <span className="font-mono text-tertiary">arenax.events@okaxis</span>.
                    </p>
                    <span className="font-mono text-mono-sm text-outline">
                      Order Ref: {orderSession.orderId}
                    </span>
                  </div>
                </div>
              )}

              {(selectedMethod === 'debit_card' || selectedMethod === 'credit_card') && (
                <div className="flex flex-col gap-2">
                  <span className="font-title text-title-md text-on-surface">
                    {getPaymentMethodLabel(selectedMethod)} via Razorpay Vault
                  </span>
                  <p className="font-body text-body-md text-on-surface-variant">
                    Card number, expiry, CVV, and 3DS OTP are entered exclusively inside Razorpay&apos;s PCI-DSS Level 1 hosted frame. ArenaX receives only a verified payment token and reference ID.
                  </p>
                </div>
              )}

              {selectedMethod === 'net_banking' && (
                <div className="flex flex-col gap-2">
                  <label htmlFor="nb-bank" className="font-title text-title-md text-on-surface">
                    Select Issuing Bank (Hosted Redirect)
                  </label>
                  <select
                    id="nb-bank"
                    value={selectedBank}
                    onChange={(e) => setSelectedBank(e.target.value)}
                    className="w-full sm:w-72 px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-on-surface focus:outline-none focus:border-tertiary"
                  >
                    <option value="HDFC Bank">HDFC Bank</option>
                    <option value="ICICI Bank">ICICI Bank</option>
                    <option value="State Bank of India">State Bank of India (SBI)</option>
                    <option value="Axis Bank">Axis Bank</option>
                    <option value="Kotak Mahindra Bank">Kotak Mahindra Bank</option>
                  </select>
                  <p className="font-body text-body-md text-on-surface-variant">
                    You will authenticate directly on {selectedBank}&apos;s portal. ArenaX never collects banking passwords.
                  </p>
                </div>
              )}
            </div>

            {errorMsg && (
              <p role="alert" className="font-body text-body-md text-error">
                {errorMsg}
              </p>
            )}

            {/* Primary Payment Action + Prototype Outcome Simulator */}
            <div className="flex flex-col gap-3 pt-1">
              <button
                type="button"
                onClick={() => executeGatewayOutcome('success')}
                className="w-full py-3 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[4px_4px_0_0] shadow-magenta font-label text-label-lg cursor-pointer"
              >
                Complete Hosted Payment · {formatInr(orderSession.amountInr)}
              </button>

              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded bg-surface-container-lowest border border-outline-variant/40">
                <span className="font-mono text-mono-sm text-outline">
                  Sandbox Gateway States:
                </span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => executeGatewayOutcome('pending')}
                    className="px-2.5 py-1 rounded bg-surface-container border border-warning/60 text-warning font-label text-label-md cursor-pointer"
                  >
                    Simulate Pending
                  </button>
                  <button
                    type="button"
                    onClick={() => executeGatewayOutcome('failed')}
                    className="px-2.5 py-1 rounded bg-surface-container border border-error/60 text-error font-label text-label-md cursor-pointer"
                  >
                    Simulate Failed
                  </button>
                  <button
                    type="button"
                    onClick={() => executeGatewayOutcome('cancelled')}
                    className="px-2.5 py-1 rounded bg-surface-container border border-outline-variant text-on-surface-variant font-label text-label-md cursor-pointer"
                  >
                    Cancel Payment
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* STEP 3: Processing State */}
        {step === 'processing' && (
          <div className="py-10 flex flex-col items-center justify-center gap-4 text-center">
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
              className="w-12 h-12 rounded-full border-4 border-primary-container border-t-volt"
            />
            <div className="flex flex-col gap-1">
              <h4 className="font-headline text-title-lg text-on-surface">
                Verifying Payment on Backend...
              </h4>
              <p className="font-body text-body-md text-on-surface-variant">
                Checking Razorpay cryptographic signature &amp; locking your squad slot.
              </p>
            </div>
          </div>
        )}

        {/* STEP 4: Result States (Success / Pending / Failed / Cancelled) */}
        {step === 'result' && resultTx && (
          <div className="flex flex-col gap-gutter-md">
            {resultTx.status === 'success' && (
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.2 }}
                className="p-4 rounded-md bg-surface-container-low border-2 border-success shadow-[4px_4px_0_0] shadow-tertiary flex flex-col gap-3"
              >
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-full bg-success/20 border-2 border-success flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-6 h-6 text-success" aria-hidden="true" />
                  </div>
                  <div className="flex flex-col">
                    <span className="font-label text-label-md text-success">
                      PAYMENT VERIFIED · SLOT CONFIRMED
                    </span>
                    <h4 className="font-headline text-title-lg text-on-surface">
                      Registration Confirmed for {resultTx.squadName}
                    </h4>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-3 rounded bg-surface-container-lowest border border-outline-variant/40">
                  <div>
                    <span className="block font-label text-label-md text-outline">REF ID</span>
                    <span className="font-mono text-mono-sm text-tertiary">{resultTx.referenceId}</span>
                  </div>
                  <div>
                    <span className="block font-label text-label-md text-outline">METHOD</span>
                    <span className="font-label text-label-md text-on-surface">
                      {getPaymentMethodLabel(resultTx.method)}
                    </span>
                  </div>
                  <div>
                    <span className="block font-label text-label-md text-outline">AMOUNT</span>
                    <span className="font-mono text-mono-md text-volt tabular-nums">
                      {formatInr(resultTx.breakdown.totalPayableInr)}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => downloadTransactionReceipt(resultTx)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-surface-container-high border border-tertiary text-tertiary font-label text-label-md cursor-pointer"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    Download Receipt
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onViewPaymentsDashboard();
                    }}
                    className="px-5 py-2 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[3px_3px_0_0] shadow-magenta font-label text-label-lg cursor-pointer"
                  >
                    Done &amp; View Dashboard
                  </button>
                </div>
              </motion.div>
            )}

            {resultTx.status === 'pending' && resultTx.method === 'manual_qr' && (
              <div className="p-4 rounded-md bg-surface-container-low border-2 border-warning flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  <Clock className="w-7 h-7 text-warning shrink-0" aria-hidden="true" />
                  <div>
                    <span className="font-label text-label-md text-warning">
                      PENDING MANUAL VERIFICATION
                    </span>
                    <h4 className="font-headline text-title-lg text-on-surface">
                      Payment Proof Submitted for Admin Review
                    </h4>
                  </div>
                </div>
                <p className="font-body text-body-md text-on-surface-variant">
                  UTR Reference <span className="font-mono text-tertiary">{resultTx.referenceId}</span>{' '}
                  ({formatInr(resultTx.breakdown.totalPayableInr)}) is queued for verification. Your squad registration &amp; Room ID confirm automatically once an authorized administrator approves the proof.
                </p>
                {manualSubmission?.proofImageUrl && (
                  <div className="flex items-center gap-3 p-2.5 rounded bg-surface-container-lowest border border-outline-variant/50">
                    <img
                      src={manualSubmission.proofImageUrl}
                      alt="Submitted payment screenshot"
                      className="w-12 h-12 rounded object-cover border border-tertiary"
                    />
                    <div className="text-xs font-mono text-on-surface-variant">
                      <div>Submission ID: {manualSubmission.id}</div>
                      <div>Duplicate UTR checks passed</div>
                    </div>
                  </div>
                )}
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onViewPaymentsDashboard();
                    }}
                    className="px-5 py-2 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[3px_3px_0_0] shadow-magenta font-label text-label-md cursor-pointer"
                  >
                    Track Status in Payments
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded bg-surface-container border border-outline-variant text-on-surface font-label text-label-md cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}

            {resultTx.status === 'pending' && resultTx.method !== 'manual_qr' && (
              <div className="p-4 rounded-md bg-surface-container-low border-2 border-warning flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  <Clock className="w-7 h-7 text-warning shrink-0" aria-hidden="true" />
                  <div>
                    <span className="font-label text-label-md text-warning">PAYMENT PENDING</span>
                    <h4 className="font-headline text-title-lg text-on-surface">
                      Awaiting Bank / UPI Confirmation
                    </h4>
                  </div>
                </div>
                <p className="font-body text-body-md text-on-surface-variant">
                  Reference <span className="font-mono text-tertiary">{resultTx.referenceId}</span> is awaiting gateway settlement. Duplicate entries are blocked while pending.
                </p>
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={handleRetryPendingCheck}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-volt text-on-volt border-2 border-on-volt font-label text-label-md cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" aria-hidden="true" />
                    Verify Status Now
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded bg-surface-container border border-outline-variant text-on-surface font-label text-label-md cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}

            {(resultTx.status === 'failed' || resultTx.status === 'cancelled') && (
              <div className="p-4 rounded-md bg-surface-container-low border-2 border-error flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  {resultTx.status === 'failed' ? (
                    <AlertTriangle className="w-7 h-7 text-error shrink-0" aria-hidden="true" />
                  ) : (
                    <XCircle className="w-7 h-7 text-outline shrink-0" aria-hidden="true" />
                  )}
                  <div>
                    <span className="font-label text-label-md text-error">
                      {resultTx.status === 'failed' ? 'PAYMENT FAILED' : 'PAYMENT CANCELLED'}
                    </span>
                    <h4 className="font-headline text-title-lg text-on-surface">
                      Registration Not Confirmed
                    </h4>
                  </div>
                </div>
                <p className="font-body text-body-md text-on-surface-variant">
                  {resultTx.failureReason ||
                    'Checkout was cancelled before confirmation. No funds were captured.'}
                </p>
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setStep('details')}
                    className="px-4 py-2 rounded bg-primary-container text-on-primary-container border border-volt font-label text-label-md cursor-pointer"
                  >
                    Retry Checkout
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded bg-surface-container border border-outline-variant text-on-surface font-label text-label-md cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
