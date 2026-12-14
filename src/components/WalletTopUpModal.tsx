import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  Lock,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { motion } from 'motion/react';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { formatInr, getPaymentMethodLabel, PaymentMethod } from '../utils/paymentLogic';
import {
  MAX_WALLET_TOPUP_INR,
  MIN_WALLET_TOPUP_INR,
  QUICK_TOPUP_AMOUNTS_INR,
  UserWalletSummary,
  validateTopUpAmount,
  WalletLedgerEntry,
} from '../utils/walletLogic';

interface WalletTopUpModalProps {
  isOpen: boolean;
  initialAmount?: number;
  wallet: UserWalletSummary | null;
  googleUser: { uid: string; email: string } | null;
  deviceId: string;
  enabledMethods: Record<PaymentMethod, boolean>;
  onClose: () => void;
  onSuccess: (wallet: UserWalletSummary, ledger: WalletLedgerEntry[], message?: string) => void;
}

type TopUpStep = 'amount' | 'hosted_gateway' | 'processing' | 'result';

interface TopUpOrderSession {
  orderId: string;
  orderSignature: string;
  amountInr: number;
  upiIntentUri: string;
}

function WalletQrSvg({ seed }: { seed: string }) {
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
        const isTopLeft = r < 4 && c < 4;
        const isTopRight = r < 4 && c >= size - 4;
        const isBottomLeft = r >= size - 4 && c < 4;
        if (isTopLeft || isTopRight || isBottomLeft) {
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
      aria-label="Razorpay Hosted Wallet UPI QR"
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

export function WalletTopUpModal({
  isOpen,
  initialAmount,
  wallet,
  googleUser,
  deviceId,
  enabledMethods,
  onClose,
  onSuccess,
}: WalletTopUpModalProps) {
  const [step, setStep] = useState<TopUpStep>('amount');
  const [amountInput, setAmountInput] = useState<string>('100');
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod>('upi');
  const [upiApp, setUpiApp] = useState('Google Pay');
  const [selectedBank, setSelectedBank] = useState('HDFC Bank');
  const [orderSession, setOrderSession] = useState<TopUpOrderSession | null>(null);
  const [resultEntry, setResultEntry] = useState<WalletLedgerEntry | null>(null);
  const [updatedBalanceInr, setUpdatedBalanceInr] = useState<number>(wallet?.balanceInr ?? 0);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setStep('amount');
      const preset =
        initialAmount && initialAmount >= MIN_WALLET_TOPUP_INR
          ? Math.min(MAX_WALLET_TOPUP_INR, Math.round(initialAmount))
          : 100;
      setAmountInput(String(preset));
      setOrderSession(null);
      setResultEntry(null);
      setUpdatedBalanceInr(wallet?.balanceInr ?? 0);
      setErrorMsg('');
      setSubmitting(false);

      const firstEnabled = (
        ['upi', 'qr', 'debit_card', 'credit_card', 'net_banking'] as PaymentMethod[]
      ).find((m) => enabledMethods[m]);
      if (firstEnabled) setSelectedMethod(firstEnabled);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialAmount]);

  if (!isOpen) return null;

  const parsedAmount = Number(amountInput);
  const previewAmount = Number.isFinite(parsedAmount) ? Math.max(0, Math.round(parsedAmount)) : 0;

  const handleCreateTopUpOrder = async (e: FormEvent) => {
    e.preventDefault();
    if (!googleUser) {
      setErrorMsg('Please sign in with Google before adding funds.');
      return;
    }
    const validation = validateTopUpAmount(parsedAmount);
    if (!validation.valid) {
      setErrorMsg(validation.error || 'Enter a valid top-up amount.');
      return;
    }

    setErrorMsg('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/wallet/create-topup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid: googleUser.uid,
          deviceId,
          amountInr: validation.amount,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Unable to start wallet top-up session.');
        setSubmitting(false);
        return;
      }
      setOrderSession({
        orderId: data.orderId,
        orderSignature: data.orderSignature,
        amountInr: data.amountInr,
        upiIntentUri: data.upiIntentUri,
      });
      setStep('hosted_gateway');
    } catch {
      setErrorMsg('Network error reaching ArenaX verification server. Please retry.');
    } finally {
      setSubmitting(false);
    }
  };

  const executeTopUpOutcome = async (
    outcome: 'success' | 'failed' | 'cancelled' | 'pending'
  ) => {
    if (!orderSession || !googleUser) return;
    setErrorMsg('');
    setStep('processing');
    await new Promise((r) => setTimeout(r, 550));

    try {
      const res = await fetch('/api/wallet/verify-topup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: orderSession.orderId,
          orderSignature: orderSession.orderSignature,
          uid: googleUser.uid,
          deviceId,
          method: selectedMethod,
          outcome,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Wallet top-up verification failed.');
        setStep('hosted_gateway');
        return;
      }

      setResultEntry(data.entry);
      if (data.wallet) {
        setUpdatedBalanceInr(data.wallet.balanceInr);
        onSuccess(
          data.wallet,
          data.ledger || [],
          outcome === 'success'
            ? `Added ${formatInr(orderSession.amountInr)} to your ArenaX Wallet.`
            : undefined
        );
      }
      setStep('result');
    } catch {
      setErrorMsg('Verification request failed. Check connection and retry.');
      setStep('hosted_gateway');
    }
  };

  const handleRetryPending = async () => {
    if (!resultEntry || !googleUser) return;
    setStep('processing');
    try {
      const res = await fetch('/api/wallet/retry-topup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid: googleUser.uid,
          deviceId,
          entryId: resultEntry.id,
        }),
      });
      const data = await res.json();
      if (res.ok && data.entry && data.wallet) {
        setResultEntry(data.entry);
        setUpdatedBalanceInr(data.wallet.balanceInr);
        onSuccess(
          data.wallet,
          data.ledger || [],
          `Deposit verified: ${formatInr(data.entry.amountInr)} credited.`
        );
      }
      setStep('result');
    } catch {
      setStep('result');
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
      aria-labelledby="wallet-topup-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#1C1512]/60 backdrop-blur-sm"
    >
      <div className="w-full max-w-2xl rounded-lg bg-surface-container border-2 border-volt shadow-[6px_6px_0_0] shadow-magenta p-gutter-md sm:p-gutter-lg flex flex-col gap-gutter-md max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-outline-variant/40 pb-3">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 font-label text-label-md text-volt">
                <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
                ARENAX INR WALLET
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-mono-sm text-success">
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                Razorpay Hosted Checkout
              </span>
            </div>
            <h3 id="wallet-topup-title" className="font-headline text-headline-md text-on-surface">
              Add Money to Wallet
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close wallet top-up modal"
            className="p-2 rounded bg-surface-container-high text-on-surface-variant hover:text-on-surface cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* STEP 1: Choose Amount */}
        {step === 'amount' && (
          <form onSubmit={handleCreateTopUpOrder} className="flex flex-col gap-gutter-md">
            <div className="px-3.5 py-2.5 rounded bg-surface-container-lowest border border-outline-variant/50 flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-mono-sm text-on-surface-variant">
                Account: <strong className="text-tertiary">{googleUser?.email || 'Not signed in'}</strong>
              </span>
              <span className="font-mono text-mono-sm text-volt tabular-nums">
                Current Balance: {formatInr(wallet?.balanceInr ?? 0)}
              </span>
            </div>

            <div className="flex flex-col gap-2">
              <span className="font-label text-label-md text-tertiary">QUICK AMOUNTS (INR)</span>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {QUICK_TOPUP_AMOUNTS_INR.map((amt) => {
                  const active = Number(amountInput) === amt;
                  return (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setAmountInput(String(amt))}
                      className={`py-2 px-3 rounded border-2 font-mono text-mono-md tabular-nums cursor-pointer transition-colors ${
                        active
                          ? 'bg-volt text-on-volt border-on-volt shadow-[2px_2px_0_0] shadow-magenta'
                          : 'bg-surface-container-low border-outline-variant text-on-surface hover:border-tertiary'
                      }`}
                    >
                      {formatInr(amt)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="wallet-topup-amount" className="font-label text-label-md text-on-surface-variant">
                ENTER AMOUNT (₹{MIN_WALLET_TOPUP_INR} – ₹{MAX_WALLET_TOPUP_INR.toLocaleString('en-IN')})
              </label>
              <input
                id="wallet-topup-amount"
                type="number"
                min={MIN_WALLET_TOPUP_INR}
                max={MAX_WALLET_TOPUP_INR}
                step={1}
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded bg-surface-container-lowest border-2 border-outline-variant text-on-surface font-mono text-title-md tabular-nums focus:outline-none focus:border-volt"
              />
            </div>

            {/* Fee Breakdown */}
            <div className="p-3.5 rounded bg-surface-container-lowest border border-primary-container/70 flex flex-col gap-1.5">
              <span className="font-label text-label-md text-volt">DEPOSIT BREAKDOWN</span>
              <div className="flex justify-between text-body-md text-on-surface-variant">
                <span>Wallet Credit Added</span>
                <span className="font-mono text-on-surface tabular-nums">
                  {formatInr(previewAmount)}
                </span>
              </div>
              <div className="flex justify-between text-body-md text-on-surface-variant">
                <span>Platform Deposit Markup</span>
                <span className="font-mono text-success tabular-nums">₹0 (Free)</span>
              </div>
              <div className="border-t border-outline-variant/40 pt-1.5 mt-0.5 flex justify-between items-center">
                <span className="font-title text-title-md text-on-surface">Total Payable</span>
                <span className="font-mono text-title-lg text-volt tabular-nums">
                  {formatInr(previewAmount)}
                </span>
              </div>
            </div>

            <p className="font-body text-xs text-on-surface-variant">
              Funds added to your ArenaX Wallet are exclusively for legitimate event registration passes and tournament services. No wagering or cash betting pools are permitted.
            </p>

            {errorMsg && (
              <p
                role="alert"
                className="font-body text-body-md text-error bg-error-container/20 border border-error/50 px-3 py-2 rounded"
              >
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
                    ? 'Starting Session...'
                    : `Proceed to Pay (${formatInr(previewAmount)})`}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* STEP 2: Razorpay Hosted Gateway */}
        {step === 'hosted_gateway' && orderSession && (
          <div className="flex flex-col gap-gutter-md">
            <div className="p-3 rounded bg-surface-container-lowest border border-tertiary/60 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-col">
                <span className="font-label text-label-md text-tertiary">
                  HOSTED WALLET TOP-UP · {orderSession.orderId}
                </span>
                <span className="font-body text-body-md text-on-surface-variant">
                  1:1 Credit to {googleUser?.email}
                </span>
              </div>
              <span className="font-mono text-headline-md text-volt tabular-nums">
                {formatInr(orderSession.amountInr)}
              </span>
            </div>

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
                    Authorize {formatInr(orderSession.amountInr)} inside {upiApp}. ArenaX never sees or stores your UPI PIN.
                  </p>
                </div>
              )}

              {selectedMethod === 'qr' && (
                <div className="flex flex-col sm:flex-row items-center gap-4">
                  <WalletQrSvg seed={orderSession.upiIntentUri} />
                  <div className="flex flex-col gap-1.5">
                    <span className="font-title text-title-md text-on-surface">
                      Scan Razorpay Dynamic UPI QR
                    </span>
                    <p className="font-body text-body-md text-on-surface-variant">
                      Scan with any UPI app to credit {formatInr(orderSession.amountInr)} to your ArenaX Wallet.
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
                    Card number, expiry, CVV, and 3DS OTP are processed exclusively inside Razorpay&apos;s PCI-DSS Level 1 hosted frame.
                  </p>
                </div>
              )}

              {selectedMethod === 'net_banking' && (
                <div className="flex flex-col gap-2">
                  <label htmlFor="wal-nb-bank" className="font-title text-title-md text-on-surface">
                    Select Issuing Bank
                  </label>
                  <select
                    id="wal-nb-bank"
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
                    Authenticate directly on {selectedBank}&apos;s portal. ArenaX never collects banking credentials.
                  </p>
                </div>
              )}
            </div>

            {errorMsg && (
              <p role="alert" className="font-body text-body-md text-error">
                {errorMsg}
              </p>
            )}

            <div className="flex flex-col gap-3 pt-1">
              <button
                type="button"
                onClick={() => executeTopUpOutcome('success')}
                className="w-full py-3 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[4px_4px_0_0] shadow-magenta font-label text-label-lg cursor-pointer"
              >
                Complete Deposit · {formatInr(orderSession.amountInr)}
              </button>

              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded bg-surface-container-lowest border border-outline-variant/40">
                <span className="font-mono text-mono-sm text-outline">Sandbox Gateway States:</span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => executeTopUpOutcome('pending')}
                    className="px-2.5 py-1 rounded bg-surface-container border border-warning/60 text-warning font-label text-label-md cursor-pointer"
                  >
                    Simulate Pending
                  </button>
                  <button
                    type="button"
                    onClick={() => executeTopUpOutcome('failed')}
                    className="px-2.5 py-1 rounded bg-surface-container border border-error/60 text-error font-label text-label-md cursor-pointer"
                  >
                    Simulate Failed
                  </button>
                  <button
                    type="button"
                    onClick={() => executeTopUpOutcome('cancelled')}
                    className="px-2.5 py-1 rounded bg-surface-container border border-outline-variant text-on-surface-variant font-label text-label-md cursor-pointer"
                  >
                    Cancel Payment
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* STEP 3: Processing */}
        {step === 'processing' && (
          <div className="py-10 flex flex-col items-center justify-center gap-4 text-center">
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
              className="w-12 h-12 rounded-full border-4 border-primary-container border-t-volt"
            />
            <div className="flex flex-col gap-1">
              <h4 className="font-headline text-title-lg text-on-surface">
                Verifying Wallet Deposit...
              </h4>
              <p className="font-body text-body-md text-on-surface-variant">
                Validating HMAC order signature and crediting your ArenaX INR balance.
              </p>
            </div>
          </div>
        )}

        {/* STEP 4: Result */}
        {step === 'result' && resultEntry && (
          <div className="flex flex-col gap-gutter-md">
            {resultEntry.status === 'completed' && (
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
                      DEPOSIT VERIFIED · CREDITED
                    </span>
                    <h4 className="font-headline text-title-lg text-on-surface">
                      {formatInr(resultEntry.amountInr)} Added to ArenaX Wallet
                    </h4>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-3 rounded bg-surface-container-lowest border border-outline-variant/40">
                  <div>
                    <span className="block font-label text-label-md text-outline">REF ID</span>
                    <span className="font-mono text-mono-sm text-tertiary">
                      {resultEntry.referenceId}
                    </span>
                  </div>
                  <div>
                    <span className="block font-label text-label-md text-outline">AMOUNT ADDED</span>
                    <span className="font-mono text-mono-md text-success tabular-nums">
                      +{formatInr(resultEntry.amountInr)}
                    </span>
                  </div>
                  <div>
                    <span className="block font-label text-label-md text-outline">NEW BALANCE</span>
                    <span className="font-mono text-mono-md text-volt tabular-nums">
                      {formatInr(updatedBalanceInr)}
                    </span>
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-5 py-2 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[3px_3px_0_0] shadow-magenta font-label text-label-lg cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </motion.div>
            )}

            {resultEntry.status === 'pending' && (
              <div className="p-4 rounded-md bg-surface-container-low border-2 border-warning flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  <Clock className="w-7 h-7 text-warning shrink-0" aria-hidden="true" />
                  <div>
                    <span className="font-label text-label-md text-warning">DEPOSIT PENDING</span>
                    <h4 className="font-headline text-title-lg text-on-surface">
                      Awaiting Bank / UPI Settlement
                    </h4>
                  </div>
                </div>
                <p className="font-body text-body-md text-on-surface-variant">
                  Reference <span className="font-mono text-tertiary">{resultEntry.referenceId}</span> is awaiting gateway confirmation. Your balance will update once confirmed.
                </p>
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={handleRetryPending}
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

            {(resultEntry.status === 'failed' || resultEntry.status === 'cancelled') && (
              <div className="p-4 rounded-md bg-surface-container-low border-2 border-error flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  {resultEntry.status === 'failed' ? (
                    <AlertTriangle className="w-7 h-7 text-error shrink-0" aria-hidden="true" />
                  ) : (
                    <XCircle className="w-7 h-7 text-outline shrink-0" aria-hidden="true" />
                  )}
                  <div>
                    <span className="font-label text-label-md text-error">
                      {resultEntry.status === 'failed' ? 'DEPOSIT FAILED' : 'DEPOSIT CANCELLED'}
                    </span>
                    <h4 className="font-headline text-title-lg text-on-surface">
                      Balance Unchanged ({formatInr(updatedBalanceInr)})
                    </h4>
                  </div>
                </div>
                <p className="font-body text-body-md text-on-surface-variant">
                  {resultEntry.failureReason ||
                    'Wallet top-up cancelled before payment capture.'}
                </p>
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setStep('amount')}
                    className="px-4 py-2 rounded bg-primary-container text-on-primary-container border border-volt font-label text-label-md cursor-pointer"
                  >
                    Try Again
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
