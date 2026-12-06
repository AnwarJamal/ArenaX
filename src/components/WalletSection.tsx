import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Download,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Wallet,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatInr, getPaymentMethodLabel } from '../utils/paymentLogic';
import {
  buildWalletLedgerCsv,
  formatSignedWalletAmount,
  getWalletStatusLabel,
  getWalletTypeLabel,
  UserWalletSummary,
  WalletLedgerEntry,
  WalletTransactionStatus,
  WalletTransactionType,
} from '../utils/walletLogic';

interface WalletSectionProps {
  wallet: UserWalletSummary | null;
  ledger: WalletLedgerEntry[];
  isSignedIn: boolean;
  googleEmail?: string | null;
  onOpenAuth: () => void;
  onOpenTopUp: (suggestedAmount?: number) => void;
  onRetryPendingTopup: (entryId: string) => Promise<void>;
}

type WalletFilter = 'all' | WalletTransactionType;

function WalletStatusBadge({ status }: { status: WalletTransactionStatus }) {
  switch (status) {
    case 'completed':
      return (
        <span className="inline-flex items-center gap-1 font-label text-label-md text-success whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {getWalletStatusLabel(status)}
        </span>
      );
    case 'pending':
      return (
        <span className="inline-flex items-center gap-1 font-label text-label-md text-warning whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {getWalletStatusLabel(status)}
        </span>
      );
    case 'failed':
      return (
        <span className="inline-flex items-center gap-1 font-label text-label-md text-error whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {getWalletStatusLabel(status)}
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 font-label text-label-md text-outline whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {getWalletStatusLabel(status)}
        </span>
      );
  }
}

function formatMethodLabel(method: WalletLedgerEntry['method']): string {
  if (method === 'refund') return 'Organizer Refund';
  if (method === 'wallet') return 'ArenaX Wallet';
  return getPaymentMethodLabel(method);
}

function downloadWalletStatement(entries: WalletLedgerEntry[]) {
  const csv = buildWalletLedgerCsv(entries);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `ArenaX-Wallet-Statement-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function WalletSection({
  wallet,
  ledger,
  isSignedIn,
  googleEmail,
  onOpenAuth,
  onOpenTopUp,
  onRetryPendingTopup,
}: WalletSectionProps) {
  const [filter, setFilter] = useState<WalletFilter>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const filteredLedger = useMemo(() => {
    if (filter === 'all') return ledger;
    return ledger.filter((entry) => entry.type === filter);
  }, [ledger, filter]);

  const balanceInr = wallet?.balanceInr ?? 0;
  const totalDepositedInr = wallet?.totalDepositedInr ?? 0;
  const totalSpentInr = wallet?.totalSpentInr ?? 0;
  const totalRefundedInr = wallet?.totalRefundedInr ?? 0;
  const isFrozen = wallet?.status === 'frozen';

  return (
    <section
      id="wallet"
      className="max-w-[1280px] w-full mx-auto px-gutter-md md:px-gutter-lg flex flex-col gap-gutter-lg scroll-mt-20"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <div className="flex items-center gap-2">
            <span className="-rotate-1 inline-flex px-2.5 py-0.5 rounded bg-volt text-on-volt font-label text-label-md border border-on-volt shadow-[2px_2px_0_0] shadow-magenta">
              ARENAX WALLET
            </span>
          </div>
          <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
            Player Wallet &amp; INR Ledger
          </h2>
          <p className="font-body text-body-md text-on-surface-variant">
            Zero-fee INR deposits, instant Free Fire MAX pass checkouts, and automatic refund credits.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isSignedIn ? (
            <>
              <button
                type="button"
                disabled={ledger.length === 0}
                onClick={() => downloadWalletStatement(ledger)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded bg-surface-container border border-outline-variant hover:border-tertiary text-on-surface font-label text-label-md cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
              >
                <Download className="w-4 h-4 text-tertiary" aria-hidden="true" />
                Export Statement
              </button>
              <button
                type="button"
                disabled={isFrozen}
                onClick={() => onOpenTopUp()}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[3px_3px_0_0] shadow-magenta hover:-translate-x-0.5 hover:-translate-y-0.5 transition-transform font-label text-label-lg cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Add Money (INR)
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[3px_3px_0_0] shadow-magenta hover:-translate-x-0.5 hover:-translate-y-0.5 transition-transform font-label text-label-lg cursor-pointer whitespace-nowrap"
            >
              <Lock className="w-4 h-4" aria-hidden="true" />
              Sign In to Unlock Wallet
            </button>
          )}
        </div>
      </div>

      {/* Balance & Metrics Strip */}
      <div className="rounded-md bg-surface-container border-2 border-volt/80 shadow-[5px_5px_0_0] shadow-primary-container p-gutter-md md:p-gutter-lg grid grid-cols-2 lg:grid-cols-4 gap-4 divide-y-0 lg:divide-x divide-outline-variant/40">
        <div className="flex flex-col gap-1">
          <span className="font-label text-label-md text-outline">AVAILABLE BALANCE</span>
          <span className="font-headline text-headline-md text-volt tabular-nums">
            {formatInr(balanceInr)}
          </span>
          <span className="font-mono text-[11px] text-on-surface-variant">
            {!isSignedIn
              ? 'Google sign-in required'
              : isFrozen
              ? 'Wallet frozen by moderation'
              : googleEmail || 'Verified 1-device wallet'}
          </span>
        </div>

        <div className="flex flex-col gap-1 lg:pl-6">
          <span className="font-label text-label-md text-outline">TOTAL ADDED</span>
          <span className="font-headline text-headline-md text-tertiary tabular-nums">
            {formatInr(totalDepositedInr)}
          </span>
          <span className="font-mono text-[11px] text-on-surface-variant">
            1:1 INR deposit credit
          </span>
        </div>

        <div className="flex flex-col gap-1 lg:pl-6">
          <span className="font-label text-label-md text-outline">SPENT ON PASSES</span>
          <span className="font-headline text-headline-md text-magenta tabular-nums">
            {formatInr(totalSpentInr)}
          </span>
          <span className="font-mono text-[11px] text-on-surface-variant">
            Instant Free Fire MAX entry
          </span>
        </div>

        <div className="flex flex-col gap-1 lg:pl-6">
          <span className="font-label text-label-md text-outline">REFUNDS CREDITED</span>
          <span className="font-headline text-headline-md text-success tabular-nums">
            {formatInr(totalRefundedInr)}
          </span>
          <span className="font-mono text-[11px] text-on-surface-variant">
            Returned directly to wallet
          </span>
        </div>
      </div>

      {/* Wallet Body */}
      {!isSignedIn ? (
        <div className="p-gutter-xl rounded-md bg-surface-container border-2 border-outline-variant/50 flex flex-col items-center text-center gap-3">
          <Wallet className="w-9 h-9 text-volt" aria-hidden="true" />
          <div className="flex flex-col gap-1 max-w-lg">
            <p className="font-title text-title-md text-on-surface">
              Google Verified Single-Device Wallet
            </p>
            <p className="font-body text-body-md text-on-surface-variant">
              Sign in with your Google account to activate your ₹0 ArenaX Wallet, top up via UPI, QR, cards, or net banking, and register for tournaments in one tap.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAuth}
            className="mt-1 px-5 py-2.5 rounded bg-white text-[#111116] border-2 border-volt shadow-[3px_3px_0_0] shadow-magenta font-label text-label-lg cursor-pointer"
          >
            Sign In with Google
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-gutter-md">
          {/* Filter Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Filter wallet transactions"
              className="inline-flex flex-wrap items-center gap-1.5 p-1 rounded bg-surface-container-low border border-outline-variant/60"
            >
              {(
                [
                  { id: 'all', label: `All (${ledger.length})` },
                  {
                    id: 'topup',
                    label: `Top-Ups (${ledger.filter((e) => e.type === 'topup').length})`,
                  },
                  {
                    id: 'tournament_debit',
                    label: `Tournament Fees (${
                      ledger.filter((e) => e.type === 'tournament_debit').length
                    })`,
                  },
                  {
                    id: 'refund_credit',
                    label: `Refunds (${ledger.filter((e) => e.type === 'refund_credit').length})`,
                  },
                ] as { id: WalletFilter; label: string }[]
              ).map((tab) => {
                const active = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(tab.id)}
                    className={`px-3 py-1.5 rounded font-label text-label-md transition-colors cursor-pointer whitespace-nowrap ${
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

            <span className="inline-flex items-center gap-1.5 font-mono text-mono-sm text-outline">
              <ShieldCheck className="w-4 h-4 text-success" aria-hidden="true" />
              Server-verified balance · Zero client tampering
            </span>
          </div>

          {filteredLedger.length === 0 ? (
            <div className="p-gutter-xl rounded-md bg-surface-container border-2 border-outline-variant/50 flex flex-col items-center text-center gap-2.5">
              <Wallet className="w-8 h-8 text-tertiary" aria-hidden="true" />
              <p className="font-title text-title-md text-on-surface">No Wallet Activity Yet</p>
              <p className="font-body text-body-md text-on-surface-variant">
                Your wallet starts at ₹0. Add INR via Razorpay hosted checkout whenever you are ready to join a paid Free Fire MAX bracket.
              </p>
              {!isFrozen && (
                <button
                  type="button"
                  onClick={() => onOpenTopUp(100)}
                  className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 rounded bg-primary-container text-on-primary-container border-2 border-volt font-label text-label-md cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-volt" aria-hidden="true" />
                  Add Money to Wallet
                </button>
              )}
            </div>
          ) : (
            <div className="rounded-md bg-surface-container border-2 border-primary-container/70 shadow-[5px_5px_0_0] shadow-tertiary overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b-2 border-outline-variant/50 bg-surface-container-low">
                      <th className="py-3 px-4 font-label text-label-md text-tertiary">
                        REFERENCE ID
                      </th>
                      <th className="py-3 px-4 font-label text-label-md text-tertiary">
                        TYPE &amp; DETAILS
                      </th>
                      <th className="py-3 px-4 font-label text-label-md text-tertiary">METHOD</th>
                      <th className="py-3 px-4 font-label text-label-md text-tertiary text-right">
                        AMOUNT (INR)
                      </th>
                      <th className="py-3 px-4 font-label text-label-md text-tertiary text-right">
                        BALANCE AFTER
                      </th>
                      <th className="py-3 px-4 font-label text-label-md text-tertiary text-right">
                        STATUS
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant/30">
                    {filteredLedger.map((entry) => {
                      const isDebit = entry.type === 'tournament_debit';
                      const isRefund = entry.type === 'refund_credit';
                      return (
                        <tr
                          key={entry.id}
                          className="hover:bg-surface-container-high/60 transition-colors"
                        >
                          <td className="py-3 px-4 align-top">
                            <div className="flex flex-col">
                              <span className="font-mono text-mono-sm text-tertiary">
                                {entry.referenceId}
                              </span>
                              <span className="font-mono text-[11px] text-outline">
                                {new Date(entry.createdAt).toLocaleString('en-IN', {
                                  dateStyle: 'medium',
                                  timeStyle: 'short',
                                })}
                              </span>
                            </div>
                          </td>

                          <td className="py-3 px-4 align-top">
                            <div className="flex items-start gap-2">
                              {isDebit ? (
                                <ArrowUpRight
                                  className="w-4 h-4 text-magenta shrink-0 mt-0.5"
                                  aria-hidden="true"
                                />
                              ) : isRefund ? (
                                <RotateCcw
                                  className="w-4 h-4 text-tertiary shrink-0 mt-0.5"
                                  aria-hidden="true"
                                />
                              ) : (
                                <ArrowDownLeft
                                  className="w-4 h-4 text-success shrink-0 mt-0.5"
                                  aria-hidden="true"
                                />
                              )}
                              <div className="flex flex-col">
                                <span className="font-label text-label-md text-on-surface">
                                  {getWalletTypeLabel(entry.type)}
                                </span>
                                <span className="font-body text-body-md text-on-surface-variant">
                                  {entry.description}
                                </span>
                                {entry.failureReason && (
                                  <span className="text-xs text-error mt-0.5">
                                    {entry.failureReason}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>

                          <td className="py-3 px-4 align-top font-label text-label-md text-on-surface-variant whitespace-nowrap">
                            {formatMethodLabel(entry.method)}
                          </td>

                          <td
                            className={`py-3 px-4 align-top font-mono text-mono-md font-semibold text-right tabular-nums whitespace-nowrap ${
                              entry.status !== 'completed'
                                ? 'text-outline'
                                : isDebit
                                ? 'text-magenta'
                                : 'text-success'
                            }`}
                          >
                            {formatSignedWalletAmount(entry.type, entry.amountInr)}
                          </td>

                          <td className="py-3 px-4 align-top font-mono text-mono-sm text-on-surface text-right tabular-nums whitespace-nowrap">
                            {formatInr(entry.balanceAfterInr)}
                          </td>

                          <td className="py-3 px-4 align-top text-right">
                            <div className="inline-flex flex-col items-end gap-1.5">
                              <WalletStatusBadge status={entry.status} />
                              {entry.status === 'pending' && entry.type === 'topup' && (
                                <button
                                  type="button"
                                  disabled={busyId === entry.id}
                                  onClick={async () => {
                                    setBusyId(entry.id);
                                    await onRetryPendingTopup(entry.id);
                                    setBusyId(null);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-volt text-on-volt font-label text-label-md cursor-pointer disabled:opacity-60"
                                >
                                  <RefreshCw className="w-3 h-3" aria-hidden="true" />
                                  Verify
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
    </section>
  );
}
