import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  CheckCircle2,
  Clock,
  Coins,
  Eye,
  Gift,
  ImagePlus,
  Lock,
  ShieldCheck,
  Sparkles,
  Upload,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { ChangeEvent, FormEvent, useMemo, useState } from 'react';
import {
  DUMMY_SCREENSHOT_PRESETS,
  PlayerTransactionNotification,
  SANDBOX_VIRTUAL_CURRENCY_NOTICE,
  SandboxPaymentSettings,
  SandboxRequestStatus,
  SandboxTransactionRequest,
  SandboxWalletAccount,
  validateSandboxDepositInput,
  validateSandboxWithdrawalInput,
} from '../utils/sandboxWalletLogic';

interface WalletSectionProps {
  wallet: SandboxWalletAccount | null;
  requests: SandboxTransactionRequest[];
  settings: SandboxPaymentSettings;
  notifications: PlayerTransactionNotification[];
  isSignedIn: boolean;
  googleEmail?: string | null;
  onOpenAuth: () => void;
  onSubmitDeposit: (input: {
    amount: number;
    reference: string;
    screenshotUrl: string;
    screenshotLabel: string;
    note?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onSubmitWithdrawal: (input: {
    amount: number;
    note?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onCancelRequest: (requestId: string) => Promise<{ ok: boolean; error?: string }>;
  onMarkNotificationsRead: () => Promise<void>;
}

type WalletTab = 'history' | 'deposit' | 'withdrawal';

function formatStatusLabel(status: SandboxRequestStatus): string {
  if (status === 'approved') return 'Approved';
  if (status === 'rejected') return 'Rejected';
  if (status === 'cancelled') return 'Cancelled';
  return 'Pending';
}

function formatVerificationLabel(
  status: SandboxTransactionRequest['adminVerificationStatus']
): string {
  switch (status) {
    case 'verified':
      return 'Admin Verified';
    case 'declined':
      return 'Declined by Admin';
    case 'cancelled_by_admin':
      return 'Cancelled by Admin';
    case 'cancelled_by_user':
      return 'Cancelled by Player';
    default:
      return 'Pending Admin Review';
  }
}

function SandboxStatusBadge({ status }: { status: SandboxRequestStatus }) {
  switch (status) {
    case 'approved':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-success/15 text-success font-label text-label-md whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {formatStatusLabel(status)}
        </span>
      );
    case 'pending':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-warning/15 text-warning font-label text-label-md whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {formatStatusLabel(status)}
        </span>
      );
    case 'rejected':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-error/15 text-error font-label text-label-md whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {formatStatusLabel(status)}
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-surface-container-high text-outline font-label text-label-md whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {formatStatusLabel(status)}
        </span>
      );
  }
}

function generateSampleDepositRef(): string {
  const token = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `DEMO-REF-${token}`;
}

export function WalletSection({
  wallet,
  requests,
  settings,
  notifications,
  isSignedIn,
  googleEmail,
  onOpenAuth,
  onSubmitDeposit,
  onSubmitWithdrawal,
  onCancelRequest,
  onMarkNotificationsRead,
}: WalletSectionProps) {
  const [activeTab, setActiveTab] = useState<WalletTab>('history');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'deposit' | 'withdrawal'>('all');

  // Deposit Demo form state
  const [depositAmount, setDepositAmount] = useState<string>('500');
  const [depositReference, setDepositReference] = useState<string>(() => generateSampleDepositRef());
  const [selectedPresetId, setSelectedPresetId] = useState<string>(DUMMY_SCREENSHOT_PRESETS[0].id);
  const [customScreenshotUrl, setCustomScreenshotUrl] = useState<string>('');
  const [customScreenshotLabel, setCustomScreenshotLabel] = useState<string>('');
  const [depositNote, setDepositNote] = useState<string>('');
  const [depositError, setDepositError] = useState<string>('');
  const [depositSuccess, setDepositSuccess] = useState<string>('');
  const [depositBusy, setDepositBusy] = useState<boolean>(false);

  // Withdrawal Demo form state
  const [withdrawAmount, setWithdrawAmount] = useState<string>('250');
  const [withdrawNote, setWithdrawNote] = useState<string>('');
  const [withdrawError, setWithdrawError] = useState<string>('');
  const [withdrawSuccess, setWithdrawSuccess] = useState<string>('');
  const [withdrawBusy, setWithdrawBusy] = useState<boolean>(false);

  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [previewSlip, setPreviewSlip] = useState<SandboxTransactionRequest | null>(null);

  const demoBalance = wallet?.demoBalance ?? 0;
  const demoRewardsBalance = wallet?.demoRewardsBalance ?? 0;
  const pendingRequests = useMemo(
    () => requests.filter((req) => req.status === 'pending'),
    [requests]
  );
  const completedRequestsCount = useMemo(
    () => requests.filter((req) => req.status === 'approved').length,
    [requests]
  );
  const pendingWithdrawal = useMemo(
    () => requests.find((req) => req.kind === 'withdrawal' && req.status === 'pending') || null,
    [requests]
  );
  const withdrawalRequests = useMemo(
    () => requests.filter((req) => req.kind === 'withdrawal'),
    [requests]
  );
  const filteredHistory = useMemo(() => {
    if (historyFilter === 'all') return requests;
    return requests.filter((req) => req.kind === historyFilter);
  }, [requests, historyFilter]);

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((item) => !item.read).length,
    [notifications]
  );

  const activePreset =
    DUMMY_SCREENSHOT_PRESETS.find((preset) => preset.id === selectedPresetId) ||
    DUMMY_SCREENSHOT_PRESETS[0];
  const effectiveScreenshotUrl = customScreenshotUrl || activePreset.dataUrl;
  const effectiveScreenshotLabel = customScreenshotUrl
    ? customScreenshotLabel || 'Uploaded Dummy Screenshot'
    : activePreset.label;

  const handleDummyScreenshotUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDepositError('');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setDepositError('Upload a PNG, JPEG, or WebP dummy payment screenshot.');
      return;
    }
    if (file.size > 700 * 1024) {
      setDepositError('Dummy screenshot must be under 700 KB (or select a preset slip below).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setCustomScreenshotUrl(String(reader.result || ''));
      setCustomScreenshotLabel(file.name.slice(0, 64));
    };
    reader.onerror = () => {
      setDepositError('Unable to read the selected screenshot file.');
    };
    reader.readAsDataURL(file);
  };

  const handleDepositSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setDepositError('');
    setDepositSuccess('');

    const parsedAmount = Number(depositAmount);
    const localValidation = validateSandboxDepositInput({
      amount: parsedAmount,
      reference: depositReference,
      screenshotUrl: effectiveScreenshotUrl,
      settings,
      existingRequests: requests,
    });
    if (!localValidation.ok) {
      setDepositError(localValidation.error);
      return;
    }

    setDepositBusy(true);
    try {
      const result = await onSubmitDeposit({
        amount: localValidation.amount,
        reference: localValidation.reference,
        screenshotUrl: effectiveScreenshotUrl,
        screenshotLabel: effectiveScreenshotLabel,
        note: depositNote.trim(),
      });
      if (!result.ok) {
        setDepositError(result.error || 'Unable to submit simulated deposit request.');
        return;
      }
      setDepositSuccess(
        `Simulated deposit submitted (${localValidation.reference}) for ${localValidation.amount} demo credits. Status: Pending Admin Review.`
      );
      setDepositReference(generateSampleDepositRef());
      setDepositNote('');
      setCustomScreenshotUrl('');
      setCustomScreenshotLabel('');
    } finally {
      setDepositBusy(false);
    }
  };

  const handleWithdrawalSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setWithdrawError('');
    setWithdrawSuccess('');

    const fallbackWallet: SandboxWalletAccount = wallet || {
      uid: 'guest',
      email: googleEmail || '',
      displayName: 'ArenaX Player',
      demoBalance: 0,
      demoRewardsBalance: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const parsedAmount = Number(withdrawAmount);
    const localValidation = validateSandboxWithdrawalInput({
      amount: parsedAmount,
      wallet: fallbackWallet,
      settings,
      existingRequests: requests,
      note: withdrawNote,
    });
    if (!localValidation.ok) {
      setWithdrawError(localValidation.error);
      return;
    }

    setWithdrawBusy(true);
    try {
      const result = await onSubmitWithdrawal({
        amount: localValidation.amount,
        note: withdrawNote.trim(),
      });
      if (!result.ok) {
        setWithdrawError(result.error || 'Unable to submit simulated withdrawal request.');
        return;
      }
      setWithdrawSuccess(
        `Simulated withdrawal request for ${localValidation.amount} demo credits submitted. Status: Pending Admin Review.`
      );
      setWithdrawNote('');
    } finally {
      setWithdrawBusy(false);
    }
  };

  return (
    <section
      id="wallet"
      aria-labelledby="sandbox-wallet-heading"
      className="max-w-[1280px] w-full mx-auto px-gutter-md md:px-gutter-lg flex flex-col gap-gutter-lg scroll-mt-20"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="-rotate-1 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-volt text-on-volt font-label text-label-md border border-on-volt shadow-[2px_2px_0_0] shadow-magenta">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              SANDBOX WALLET
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-surface-container border border-tertiary/60 font-mono text-[11px] text-tertiary">
              VIRTUAL TEST CREDITS · NO MONETARY VALUE
            </span>
          </div>
          <h2
            id="sandbox-wallet-heading"
            className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface"
          >
            Player Demo Wallet &amp; Credit Requests
          </h2>
          <p className="font-body text-body-md text-on-surface-variant">
            {settings.disclaimer || SANDBOX_VIRTUAL_CURRENCY_NOTICE}
          </p>
        </div>

        {!isSignedIn ? (
          <button
            type="button"
            onClick={onOpenAuth}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[3px_3px_0_0] shadow-magenta hover:-translate-x-0.5 hover:-translate-y-0.5 transition-transform font-label text-label-lg cursor-pointer whitespace-nowrap"
          >
            <Lock className="w-4 h-4" aria-hidden="true" />
            Sign In to Access Demo Wallet
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('deposit')}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[3px_3px_0_0] shadow-magenta hover:-translate-x-0.5 hover:-translate-y-0.5 transition-transform font-label text-label-md cursor-pointer whitespace-nowrap"
            >
              <ArrowDownLeft className="w-4 h-4" aria-hidden="true" />
              Manual Payment Demo
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('withdrawal')}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded bg-surface-container border-2 border-tertiary text-tertiary hover:bg-tertiary hover:text-on-tertiary transition-colors font-label text-label-md cursor-pointer whitespace-nowrap"
            >
              <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              Withdrawal Demo
            </button>
          </div>
        )}
      </div>

      {/* Explicit Sandbox Disclaimer Banner */}
      <div
        role="note"
        className="p-3.5 rounded-md bg-surface-container-lowest border border-tertiary/60 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <ShieldCheck className="w-5 h-5 text-tertiary shrink-0" aria-hidden="true" />
          <p className="font-body text-xs sm:text-sm text-on-surface-variant">
            <strong className="text-volt">Sandbox Mode Active:</strong> Real-money payments, paid
            tournament entry, cash withdrawals, and live gateways are permanently disabled. Never
            enter real UPI IDs or bank account numbers.
          </p>
        </div>
        <span className="font-mono text-[11px] text-success px-2.5 py-1 rounded bg-success/10 border border-success/40 whitespace-nowrap">
          Free Tournaments Only (₹0)
        </span>
      </div>

      {/* 4 Summary Tiles */}
      <div className="rounded-md bg-surface-container border-2 border-volt/80 shadow-[5px_5px_0_0] shadow-primary-container p-gutter-md md:p-gutter-lg grid grid-cols-2 lg:grid-cols-4 gap-4 divide-y-0 lg:divide-x divide-outline-variant/40">
        <div className="flex flex-col gap-1 lg:pr-5">
          <span className="font-label text-label-md text-outline inline-flex items-center gap-1.5">
            <Coins className="w-3.5 h-3.5 text-volt" aria-hidden="true" />
            DEMO WALLET BALANCE
          </span>
          <span
            data-testid="sandbox-demo-balance"
            className="font-headline text-headline-md text-volt tabular-nums"
          >
            {demoBalance.toLocaleString('en-IN')} Credits
          </span>
          <span className="font-mono text-[11px] text-on-surface-variant">
            Virtual test credits · No monetary value
          </span>
        </div>

        <div className="flex flex-col gap-1 lg:px-5">
          <span className="font-label text-label-md text-outline inline-flex items-center gap-1.5">
            <Gift className="w-3.5 h-3.5 text-tertiary" aria-hidden="true" />
            DEMO REWARDS BALANCE
          </span>
          <span
            data-testid="sandbox-rewards-balance"
            className="font-headline text-headline-md text-tertiary tabular-nums"
          >
            {demoRewardsBalance.toLocaleString('en-IN')} Credits
          </span>
          <span className="font-mono text-[11px] text-on-surface-variant">
            +{settings.depositRewardBonusPercent}% virtual test bonus on deposits
          </span>
        </div>

        <div className="flex flex-col gap-1 lg:px-5">
          <span className="font-label text-label-md text-outline inline-flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-warning" aria-hidden="true" />
            PENDING REQUESTS
          </span>
          <span
            data-testid="sandbox-pending-count"
            className="font-headline text-headline-md text-warning tabular-nums"
          >
            {pendingRequests.length}
          </span>
          <span className="font-mono text-[11px] text-on-surface-variant">
            Awaiting admin verification
          </span>
        </div>

        <div className="flex flex-col gap-1 lg:pl-5">
          <span className="font-label text-label-md text-outline inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-success" aria-hidden="true" />
            APPROVED REQUESTS
          </span>
          <span className="font-headline text-headline-md text-success tabular-nums">
            {completedRequestsCount}
          </span>
          <span className="font-mono text-[11px] text-on-surface-variant">
            {googleEmail || 'Google sign-in required'}
          </span>
        </div>
      </div>

      {/* Wallet Body */}
      {!isSignedIn ? (
        <div className="p-gutter-xl rounded-md bg-surface-container border-2 border-outline-variant/50 flex flex-col items-center text-center gap-3">
          <Wallet className="w-9 h-9 text-volt" aria-hidden="true" />
          <div className="flex flex-col gap-1 max-w-lg">
            <p className="font-title text-title-md text-on-surface">
              Google-Bound Sandbox Demo Wallet
            </p>
            <p className="font-body text-body-md text-on-surface-variant">
              Sign in with your Google account to test manual deposit proof submissions, simulated
              withdrawals, and server-verified demo credit balances.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAuth}
            className="mt-1 px-5 py-2.5 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[3px_3px_0_0] shadow-magenta font-label text-label-lg cursor-pointer"
          >
            Sign In with Google
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-gutter-md">
          {/* Sub-navigation tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Sandbox wallet views"
              className="inline-flex max-w-full overflow-x-auto items-center gap-1 p-1 rounded bg-surface-container-low border border-outline-variant/60"
            >
              {(
                [
                  { id: 'history', label: `History & Alerts (${requests.length})` },
                  { id: 'deposit', label: 'Manual Payment Demo' },
                  { id: 'withdrawal', label: 'Withdrawal Demo' },
                ] as { id: WalletTab; label: string }[]
              ).map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-3.5 py-1.5 rounded font-label text-label-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-volt text-on-volt'
                        : 'text-on-surface-variant hover:text-tertiary'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <span className="inline-flex items-center gap-1.5 font-mono text-xs text-outline">
              <ShieldCheck className="w-4 h-4 text-success shrink-0" aria-hidden="true" />
              Server-verified atomic ledger · Duplicate protection active
            </span>
          </div>

          {/* TAB 1: Overview, Notifications & Transaction History */}
          {activeTab === 'history' && (
            <div className="flex flex-col gap-gutter-md">
              {/* Transaction Notifications Feed */}
              {notifications.length > 0 && (
                <div className="rounded-md bg-surface-container border border-tertiary/50 p-4 flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Bell className="w-4 h-4 text-tertiary" aria-hidden="true" />
                      <h3 className="font-headline text-title-md text-on-surface">
                        Transaction Notifications
                      </h3>
                      {unreadNotificationsCount > 0 && (
                        <span className="px-2 py-0.5 rounded bg-magenta/20 text-magenta font-mono text-[11px]">
                          {unreadNotificationsCount} New
                        </span>
                      )}
                    </div>
                    {unreadNotificationsCount > 0 && (
                      <button
                        type="button"
                        onClick={() => void onMarkNotificationsRead()}
                        className="font-label text-label-md text-tertiary hover:underline cursor-pointer"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {notifications.slice(0, 4).map((note) => (
                      <div
                        key={note.id}
                        className={`p-3 rounded border text-xs flex flex-col gap-1 ${
                          note.read
                            ? 'bg-surface-container-low border-outline-variant/40'
                            : 'bg-surface-container-high border-volt/60'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-label text-on-surface">{note.title}</span>
                          <SandboxStatusBadge status={note.status} />
                        </div>
                        <p className="text-on-surface-variant">{note.message}</p>
                        <span className="font-mono text-[11px] text-outline">
                          {new Date(note.createdAt).toLocaleString('en-IN', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* History Kind Filter */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5">
                  {(
                    [
                      { id: 'all', label: `All (${requests.length})` },
                      {
                        id: 'deposit',
                        label: `Deposits (${requests.filter((r) => r.kind === 'deposit').length})`,
                      },
                      {
                        id: 'withdrawal',
                        label: `Withdrawals (${
                          requests.filter((r) => r.kind === 'withdrawal').length
                        })`,
                      },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setHistoryFilter(item.id)}
                      className={`px-3 py-1 rounded border font-label text-xs cursor-pointer ${
                        historyFilter === item.id
                          ? 'bg-primary-container text-on-primary-container border-volt'
                          : 'bg-surface-container border-outline-variant text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Transaction History Table */}
              {filteredHistory.length === 0 ? (
                <div className="p-gutter-xl rounded-md bg-surface-container border-2 border-outline-variant/50 flex flex-col items-center text-center gap-2.5">
                  <Wallet className="w-8 h-8 text-tertiary" aria-hidden="true" />
                  <p className="font-title text-title-md text-on-surface">
                    No Sandbox Transactions Yet
                  </p>
                  <p className="font-body text-body-md text-on-surface-variant max-w-md">
                    Submit a simulated test deposit or withdrawal request to track your unique
                    Transaction ID, verification status, and demo wallet balance updates.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('deposit')}
                    className="mt-1 px-4 py-2 rounded bg-volt text-on-volt font-label text-label-md cursor-pointer"
                  >
                    Try Manual Payment Demo
                  </button>
                </div>
              ) : (
                <div className="rounded-md bg-surface-container border-2 border-primary-container/70 shadow-[5px_5px_0_0] shadow-tertiary overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b-2 border-outline-variant/50 bg-surface-container-low">
                          <th className="py-3 px-4 font-label text-label-md text-tertiary">
                            TRANSACTION ID
                          </th>
                          <th className="py-3 px-4 font-label text-label-md text-tertiary">
                            TYPE &amp; REFERENCE
                          </th>
                          <th className="py-3 px-4 font-label text-label-md text-tertiary text-right">
                            DEMO CREDITS
                          </th>
                          <th className="py-3 px-4 font-label text-label-md text-tertiary">
                            STATUS &amp; REVIEW
                          </th>
                          <th className="py-3 px-4 font-label text-label-md text-tertiary text-right">
                            ACTIONS
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-outline-variant/30">
                        {filteredHistory.map((req) => {
                          const isDeposit = req.kind === 'deposit';
                          return (
                            <tr
                              key={req.id}
                              className="hover:bg-surface-container-high/60 transition-colors"
                            >
                              <td className="py-3 px-4 align-top">
                                <div className="flex flex-col">
                                  <span className="font-mono text-mono-sm text-tertiary">
                                    {req.txId}
                                  </span>
                                  <span className="font-mono text-[11px] text-outline">
                                    {new Date(req.createdAt).toLocaleString('en-IN', {
                                      dateStyle: 'medium',
                                      timeStyle: 'short',
                                    })}
                                  </span>
                                </div>
                              </td>

                              <td className="py-3 px-4 align-top">
                                <div className="flex items-start gap-2">
                                  {isDeposit ? (
                                    <ArrowDownLeft
                                      className="w-4 h-4 text-success shrink-0 mt-0.5"
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    <ArrowUpRight
                                      className="w-4 h-4 text-magenta shrink-0 mt-0.5"
                                      aria-hidden="true"
                                    />
                                  )}
                                  <div className="flex flex-col gap-0.5">
                                    <span className="font-label text-label-md text-on-surface">
                                      {isDeposit ? 'Manual Payment Demo' : 'Withdrawal Demo'}
                                    </span>
                                    <span className="font-mono text-xs text-on-surface-variant">
                                      Ref: {req.reference}
                                    </span>
                                    {req.adminRemark && (
                                      <span className="text-xs text-on-surface-variant">
                                        Remark: {req.adminRemark}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </td>

                              <td
                                className={`py-3 px-4 align-top font-mono text-mono-md font-semibold text-right tabular-nums whitespace-nowrap ${
                                  req.status !== 'approved'
                                    ? 'text-on-surface-variant'
                                    : isDeposit
                                    ? 'text-success'
                                    : 'text-magenta'
                                }`}
                              >
                                {isDeposit ? '+' : '-'}
                                {req.amount.toLocaleString('en-IN')}
                              </td>

                              <td className="py-3 px-4 align-top">
                                <div className="flex flex-col gap-1">
                                  <SandboxStatusBadge status={req.status} />
                                  <span className="font-mono text-[11px] text-outline">
                                    {formatVerificationLabel(req.adminVerificationStatus)}
                                  </span>
                                </div>
                              </td>

                              <td className="py-3 px-4 align-top text-right">
                                <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                  {req.screenshotUrl && (
                                    <button
                                      type="button"
                                      onClick={() => setPreviewSlip(req)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-surface-container-high border border-outline-variant hover:border-tertiary text-xs text-tertiary cursor-pointer"
                                    >
                                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                      Slip
                                    </button>
                                  )}
                                  {req.status === 'pending' && (
                                    <button
                                      type="button"
                                      disabled={cancellingId === req.id}
                                      onClick={async () => {
                                        setCancellingId(req.id);
                                        await onCancelRequest(req.id);
                                        setCancellingId(null);
                                      }}
                                      className="px-2.5 py-1 rounded bg-surface-container-high border border-error/50 text-xs text-error hover:bg-error/10 cursor-pointer disabled:opacity-50"
                                    >
                                      {cancellingId === req.id ? 'Cancelling...' : 'Cancel'}
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: Manual Payment Demo (Simulated Deposit) */}
          {activeTab === 'deposit' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
              <form
                onSubmit={handleDepositSubmit}
                data-testid="sandbox-deposit-form"
                className="lg:col-span-7 p-gutter-md md:p-gutter-lg rounded-md bg-surface-container border-2 border-volt shadow-[5px_5px_0_0] shadow-primary-container flex flex-col gap-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/40 pb-3">
                  <div>
                    <h3 className="font-headline text-title-lg text-on-surface">
                      Manual Payment Demo (Simulated Deposit)
                    </h3>
                    <p className="text-xs text-on-surface-variant">
                      Submit a dummy deposit slip to test admin verification. No real money is moved.
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded bg-volt/15 border border-volt/50 font-mono text-[11px] text-volt">
                    +{settings.depositRewardBonusPercent}% Test Bonus
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="sbx-dep-amount"
                      className="font-label text-label-md text-on-surface-variant"
                    >
                      TEST PAYMENT AMOUNT (CREDITS)
                    </label>
                    <input
                      id="sbx-dep-amount"
                      type="number"
                      min={settings.minDepositCredits}
                      max={settings.maxDepositCredits}
                      step={1}
                      value={depositAmount}
                      onChange={(e) => setDepositAmount(e.target.value)}
                      className="w-full px-3 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface font-mono focus:outline-none focus:border-volt"
                    />
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {[100, 500, 1000, 2500].map((presetAmt) => (
                        <button
                          key={presetAmt}
                          type="button"
                          onClick={() => setDepositAmount(String(presetAmt))}
                          className="px-2 py-0.5 rounded bg-surface-container-low border border-outline-variant hover:border-volt font-mono text-[11px] text-on-surface-variant cursor-pointer"
                        >
                          +{presetAmt}
                        </button>
                      ))}
                      <span className="font-mono text-[11px] text-outline ml-auto">
                        {settings.minDepositCredits}–{settings.maxDepositCredits}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="sbx-dep-ref"
                        className="font-label text-label-md text-on-surface-variant"
                      >
                        SAMPLE TRANSACTION REF
                      </label>
                      <button
                        type="button"
                        onClick={() => setDepositReference(generateSampleDepositRef())}
                        className="font-mono text-[11px] text-tertiary hover:text-volt cursor-pointer"
                      >
                        Generate Sample Ref
                      </button>
                    </div>
                    <input
                      id="sbx-dep-ref"
                      type="text"
                      value={depositReference}
                      onChange={(e) => setDepositReference(e.target.value)}
                      placeholder="e.g. DEMO-REF-849201"
                      className="w-full px-3 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface font-mono focus:outline-none focus:border-volt"
                    />
                    <span className="font-mono text-[11px] text-outline">
                      Duplicate active references are automatically blocked.
                    </span>
                  </div>
                </div>

                {/* Dummy Payment Screenshot Selection or Upload */}
                <div className="p-3.5 rounded bg-surface-container-low border border-outline-variant/60 flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-label text-label-md text-tertiary">
                      DUMMY PAYMENT SCREENSHOT
                    </span>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-container-high border border-tertiary text-tertiary font-label text-xs cursor-pointer">
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      Upload Dummy Image
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleDummyScreenshotUpload}
                        className="sr-only"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {DUMMY_SCREENSHOT_PRESETS.map((preset) => {
                      const active = !customScreenshotUrl && selectedPresetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            setCustomScreenshotUrl('');
                            setCustomScreenshotLabel('');
                            setSelectedPresetId(preset.id);
                          }}
                          className={`p-2 rounded border text-left flex items-center gap-2.5 cursor-pointer ${
                            active
                              ? 'bg-primary-container/30 border-volt text-on-surface'
                              : 'bg-surface-container border-outline-variant/50 text-on-surface-variant hover:border-tertiary'
                          }`}
                        >
                          <img
                            src={preset.dataUrl}
                            alt={preset.label}
                            className="w-14 h-9 rounded object-cover border border-outline-variant shrink-0"
                          />
                          <span className="font-mono text-[11px] leading-snug">{preset.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {effectiveScreenshotUrl && (
                    <div className="flex items-center gap-3 p-2.5 rounded bg-surface-container-lowest border border-outline-variant/40">
                      <img
                        src={effectiveScreenshotUrl}
                        alt={effectiveScreenshotLabel}
                        className="w-20 h-12 rounded object-cover border border-success/60 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="font-mono text-xs text-success truncate">
                          {effectiveScreenshotLabel}
                        </p>
                        <p className="text-[11px] text-outline">
                          Attached for admin verification queue
                        </p>
                      </div>
                      {customScreenshotUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setCustomScreenshotUrl('');
                            setCustomScreenshotLabel('');
                          }}
                          className="text-xs text-error hover:underline cursor-pointer"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="sbx-dep-note"
                    className="font-label text-label-md text-on-surface-variant"
                  >
                    TEST NOTE (OPTIONAL)
                  </label>
                  <input
                    id="sbx-dep-note"
                    type="text"
                    maxLength={180}
                    value={depositNote}
                    onChange={(e) => setDepositNote(e.target.value)}
                    placeholder="e.g. Testing admin deposit approval workflow"
                    className="w-full px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-on-surface text-sm focus:outline-none focus:border-volt"
                  />
                </div>

                {depositError && (
                  <p
                    role="alert"
                    className="text-sm text-error bg-error-container/20 border border-error/50 px-3 py-2 rounded"
                  >
                    {depositError}
                  </p>
                )}

                {depositSuccess && (
                  <p
                    role="status"
                    className="text-sm text-success bg-success/10 border border-success/50 px-3 py-2 rounded"
                  >
                    {depositSuccess}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs text-outline">
                    <ImagePlus className="w-4 h-4 text-tertiary" aria-hidden="true" />
                    No real payment account or QR collected
                  </span>
                  <button
                    type="submit"
                    disabled={depositBusy || !settings.depositsEnabled}
                    className="px-5 py-2.5 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[3px_3px_0_0] shadow-magenta font-label text-label-lg cursor-pointer disabled:opacity-50"
                  >
                    {depositBusy ? 'Submitting...' : 'Submit Simulated Deposit'}
                  </button>
                </div>
              </form>

              {/* Right Column: Deposit Status Tracker */}
              <div className="lg:col-span-5 p-gutter-md rounded-md bg-surface-container border border-outline-variant/60 flex flex-col gap-3">
                <h4 className="font-headline text-title-md text-on-surface">
                  Recent Deposit Submissions
                </h4>
                {requests.filter((r) => r.kind === 'deposit').length === 0 ? (
                  <p className="text-sm text-on-surface-variant">
                    Your simulated deposit requests and admin verification statuses appear here.
                  </p>
                ) : (
                  <div className="flex flex-col gap-2.5">
                    {requests
                      .filter((r) => r.kind === 'deposit')
                      .slice(0, 5)
                      .map((req) => (
                        <div
                          key={req.id}
                          className="p-3 rounded bg-surface-container-low border border-outline-variant/50 flex flex-col gap-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs text-tertiary">{req.txId}</span>
                            <SandboxStatusBadge status={req.status} />
                          </div>
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-mono text-volt font-semibold">
                              +{req.amount.toLocaleString('en-IN')} Credits
                            </span>
                            <span className="font-mono text-outline">{req.reference}</span>
                          </div>
                          <span className="font-mono text-[11px] text-on-surface-variant">
                            {formatVerificationLabel(req.adminVerificationStatus)}
                            {req.adminRemark ? ` · ${req.adminRemark}` : ''}
                          </span>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: Withdrawal Demo */}
          {activeTab === 'withdrawal' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
              <form
                onSubmit={handleWithdrawalSubmit}
                data-testid="sandbox-withdrawal-form"
                className="lg:col-span-7 p-gutter-md md:p-gutter-lg rounded-md bg-surface-container border-2 border-tertiary shadow-[5px_5px_0_0] shadow-primary-container flex flex-col gap-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/40 pb-3">
                  <div>
                    <h3 className="font-headline text-title-lg text-on-surface">
                      Withdrawal Demo (Virtual Credits Only)
                    </h3>
                    <p className="text-xs text-on-surface-variant">
                      Request a simulated debit of your test credits. Real bank/UPI info is never
                      collected.
                    </p>
                  </div>
                  <div className="px-3 py-1.5 rounded bg-surface-container-lowest border border-volt/50 text-right">
                    <span className="block font-label text-[10px] text-outline">
                      AVAILABLE DEMO BALANCE
                    </span>
                    <span className="font-mono text-sm text-volt font-semibold tabular-nums">
                      {demoBalance.toLocaleString('en-IN')} Credits
                    </span>
                  </div>
                </div>

                {pendingWithdrawal && settings.preventDuplicatePendingWithdrawals && (
                  <div
                    role="alert"
                    className="p-3 rounded bg-warning/10 border border-warning/50 flex items-start gap-2.5 text-xs text-warning"
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <p className="font-semibold">
                        Pending Withdrawal Active ({pendingWithdrawal.txId})
                      </p>
                      <p>
                        {pendingWithdrawal.amount.toLocaleString('en-IN')} credits requested on{' '}
                        {new Date(pendingWithdrawal.createdAt).toLocaleString('en-IN')}. Wait for
                        admin review or cancel it before submitting another withdrawal.
                      </p>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="sbx-wdr-amount"
                      className="font-label text-label-md text-on-surface-variant"
                    >
                      REQUESTED TEST AMOUNT (CREDITS)
                    </label>
                    <input
                      id="sbx-wdr-amount"
                      type="number"
                      min={settings.minWithdrawalCredits}
                      max={settings.maxWithdrawalCredits}
                      step={1}
                      value={withdrawAmount}
                      onChange={(e) => setWithdrawAmount(e.target.value)}
                      className="w-full px-3 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface font-mono focus:outline-none focus:border-tertiary"
                    />
                    <span className="font-mono text-[11px] text-outline">
                      Min {settings.minWithdrawalCredits} · Max {settings.maxWithdrawalCredits} ·
                      Cannot exceed {demoBalance.toLocaleString('en-IN')}
                    </span>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="sbx-wdr-note"
                      className="font-label text-label-md text-on-surface-variant"
                    >
                      TEST LABEL / NOTE (NO BANK/UPI DATA)
                    </label>
                    <input
                      id="sbx-wdr-note"
                      type="text"
                      maxLength={180}
                      value={withdrawNote}
                      onChange={(e) => setWithdrawNote(e.target.value)}
                      placeholder="e.g. QA withdrawal flow check"
                      className="w-full px-3 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface text-sm focus:outline-none focus:border-tertiary"
                    />
                    <span className="font-mono text-[11px] text-outline">
                      Bank account numbers &amp; UPI IDs are rejected automatically.
                    </span>
                  </div>
                </div>

                {withdrawError && (
                  <p
                    role="alert"
                    className="text-sm text-error bg-error-container/20 border border-error/50 px-3 py-2 rounded"
                  >
                    {withdrawError}
                  </p>
                )}

                {withdrawSuccess && (
                  <p
                    role="status"
                    className="text-sm text-success bg-success/10 border border-success/50 px-3 py-2 rounded"
                  >
                    {withdrawSuccess}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="font-mono text-xs text-outline">
                    Cash payouts disabled · Virtual balance check enforced server-side
                  </span>
                  <button
                    type="submit"
                    disabled={withdrawBusy || !settings.withdrawalsEnabled}
                    className="px-5 py-2.5 rounded bg-tertiary text-on-tertiary border-2 border-on-tertiary font-label text-label-lg cursor-pointer disabled:opacity-50"
                  >
                    {withdrawBusy ? 'Submitting...' : 'Request Test Withdrawal'}
                  </button>
                </div>
              </form>

              {/* Right Column: Withdrawal Requests List */}
              <div className="lg:col-span-5 p-gutter-md rounded-md bg-surface-container border border-outline-variant/60 flex flex-col gap-3">
                <h4 className="font-headline text-title-md text-on-surface">
                  Your Withdrawal Requests
                </h4>
                {withdrawalRequests.length === 0 ? (
                  <p className="text-sm text-on-surface-variant">
                    No simulated withdrawal requests submitted yet.
                  </p>
                ) : (
                  <div className="flex flex-col gap-2.5">
                    {withdrawalRequests.map((req) => (
                      <div
                        key={req.id}
                        className="p-3 rounded bg-surface-container-low border border-outline-variant/50 flex flex-col gap-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs text-tertiary">{req.txId}</span>
                          <SandboxStatusBadge status={req.status} />
                        </div>
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-mono text-magenta font-semibold">
                            -{req.amount.toLocaleString('en-IN')} Credits
                          </span>
                          <span className="font-mono text-outline">
                            {new Date(req.createdAt).toLocaleString('en-IN', {
                              dateStyle: 'medium',
                              timeStyle: 'short',
                            })}
                          </span>
                        </div>
                        {req.adminRemark && (
                          <p className="text-xs text-on-surface-variant">
                            <strong className="text-on-surface">Admin Remarks:</strong>{' '}
                            {req.adminRemark}
                          </p>
                        )}
                        {req.status === 'pending' && (
                          <div className="pt-1 flex justify-end">
                            <button
                              type="button"
                              disabled={cancellingId === req.id}
                              onClick={async () => {
                                setCancellingId(req.id);
                                await onCancelRequest(req.id);
                                setCancellingId(null);
                              }}
                              className="px-2.5 py-1 rounded bg-surface-container-high border border-error/50 text-xs text-error cursor-pointer"
                            >
                              Cancel Request
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Dummy Proof Slip Preview Dialog */}
      {previewSlip && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Simulated payment screenshot preview"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1C1512]/60 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-lg bg-surface-container border-2 border-tertiary p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs text-tertiary">
                {previewSlip.txId} · {previewSlip.reference}
              </span>
              <button
                type="button"
                onClick={() => setPreviewSlip(null)}
                aria-label="Close dummy slip preview"
                className="p-1.5 rounded bg-surface-container-high text-on-surface cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <img
              src={previewSlip.screenshotUrl}
              alt={previewSlip.screenshotLabel || previewSlip.txId}
              className="w-full max-h-72 object-contain rounded bg-surface-container-lowest border border-outline-variant"
            />
            <div className="flex items-center justify-between text-xs text-on-surface-variant">
              <span>{previewSlip.screenshotLabel || 'Dummy Test Screenshot'}</span>
              <span className="font-mono text-volt">
                {previewSlip.amount.toLocaleString('en-IN')} Demo Credits
              </span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
