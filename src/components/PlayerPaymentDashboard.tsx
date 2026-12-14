import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  QrCode,
  Receipt,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { FormEvent, useState } from 'react';
import {
  getManualStatusLabel,
  ManualPaymentSubmission,
} from '../utils/manualPaymentLogic';
import {
  formatInr,
  getPaymentMethodLabel,
  getStatusLabel,
  PaymentStatus,
  PaymentTransaction,
} from '../utils/paymentLogic';
import { downloadTransactionReceipt } from './ReceiptModal';

interface PlayerPaymentDashboardProps {
  transactions: PaymentTransaction[];
  manualSubmissions?: ManualPaymentSubmission[];
  onOpenReceipt: (tx: PaymentTransaction) => void;
  onRetryPending: (txId: string) => Promise<void>;
  onRequestRefund: (txId: string, reason: string) => Promise<void>;
}

export function StatusBadge({ status }: { status: PaymentStatus }) {
  switch (status) {
    case 'success':
      return (
        <span className="inline-flex items-center gap-1 font-label text-label-md text-success whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {getStatusLabel(status)}
        </span>
      );
    case 'pending':
    case 'refund_requested':
      return (
        <span className="inline-flex items-center gap-1 font-label text-label-md text-warning whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {getStatusLabel(status)}
        </span>
      );
    case 'refunded':
      return (
        <span className="inline-flex items-center gap-1 font-label text-label-md text-tertiary whitespace-nowrap">
          <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {getStatusLabel(status)}
        </span>
      );
    case 'failed':
    case 'refund_rejected':
      return (
        <span className="inline-flex items-center gap-1 font-label text-label-md text-error whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {getStatusLabel(status)}
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 font-label text-label-md text-outline whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {getStatusLabel(status)}
        </span>
      );
  }
}

export function PlayerPaymentDashboard({
  transactions,
  manualSubmissions = [],
  onOpenReceipt,
  onRetryPending,
  onRequestRefund,
}: PlayerPaymentDashboardProps) {
  const [refundTxId, setRefundTxId] = useState<string | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const [refundError, setRefundError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [previewProof, setPreviewProof] = useState<ManualPaymentSubmission | null>(null);

  const totalPaidInr = transactions
    .filter((t) => t.status === 'success')
    .reduce((sum, t) => sum + t.breakdown.totalPayableInr, 0);

  const confirmedCount = transactions.filter((t) => t.status === 'success').length;
  const refundTrackingCount = transactions.filter(
    (t) => t.status === 'refund_requested' || t.status === 'refunded'
  ).length;

  const handleRefundSubmit = async (e: FormEvent, txId: string) => {
    e.preventDefault();
    if (!refundReason.trim()) {
      setRefundError('Please enter a reason for requesting a refund.');
      return;
    }
    setRefundError('');
    setBusyId(txId);
    try {
      await onRequestRefund(txId, refundReason.trim());
      setRefundTxId(null);
      setRefundReason('');
    } catch (err) {
      setRefundError(err instanceof Error ? err.message : 'Unable to submit refund request.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section
      id="payments"
      className="max-w-[1280px] w-full mx-auto px-gutter-md md:px-gutter-lg flex flex-col gap-gutter-lg scroll-mt-20"
    >
      <div className="flex flex-wrap items-end justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <div className="flex items-center gap-2">
            <span className="-rotate-1 inline-flex px-2.5 py-0.5 rounded bg-primary-container text-on-primary-container font-label text-label-md border border-tertiary shadow-[2px_2px_0_0] shadow-tertiary">
              TOURNAMENT PASSES
            </span>
          </div>
          <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
            Tournament Pass Receipts &amp; Sandbox Status
          </h2>
          <p className="font-body text-body-md text-on-surface-variant">
            Free-entry (₹0) tournament registrations and pass confirmations. Real-money entry fees are disabled in Sandbox Mode.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 px-4 py-2.5 rounded bg-surface-container border-2 border-primary-container/60 shadow-[3px_3px_0_0] shadow-tertiary">
          <div>
            <span className="block font-label text-label-md text-outline">TOTAL VERIFIED</span>
            <span className="font-mono text-title-md text-volt tabular-nums">
              {formatInr(totalPaidInr)}
            </span>
          </div>
          <div className="h-8 w-px bg-outline-variant/40" aria-hidden="true" />
          <div>
            <span className="block font-label text-label-md text-outline">CONFIRMED PASSES</span>
            <span className="font-mono text-title-md text-success tabular-nums">{confirmedCount}</span>
          </div>
          <div className="h-8 w-px bg-outline-variant/40" aria-hidden="true" />
          <div>
            <span className="block font-label text-label-md text-outline">REFUNDS</span>
            <span className="font-mono text-title-md text-tertiary tabular-nums">
              {refundTrackingCount}
            </span>
          </div>
        </div>
      </div>

      {/* Manual Merchant QR Proof Verification Tracker */}
      {manualSubmissions.length > 0 && (
        <div className="rounded-md bg-surface-container border-2 border-tertiary/70 shadow-[4px_4px_0_0] shadow-primary-container p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <QrCode className="w-5 h-5 text-tertiary" aria-hidden="true" />
              <h3 className="font-headline text-title-md text-on-surface">
                Manual Merchant QR Verification Status
              </h3>
            </div>
            <span className="font-mono text-xs text-outline">
              {manualSubmissions.length} proof submission{manualSubmissions.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {manualSubmissions.map((sub) => {
              const linkedTx = transactions.find((t) => t.id === sub.transactionId);
              return (
                <div
                  key={sub.id}
                  className={`p-3.5 rounded bg-surface-container-low border-2 flex flex-col gap-2 ${
                    sub.status === 'verified'
                      ? 'border-success/70'
                      : sub.status === 'rejected'
                      ? 'border-error/70'
                      : 'border-warning/70'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-title text-title-md text-on-surface truncate">
                        {sub.tournamentTitle}
                      </p>
                      <p className="font-mono text-xs text-tertiary">
                        UTR: {sub.normalizedRef} · {sub.squadName}
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-label text-[11px] shrink-0 ${
                        sub.status === 'verified'
                          ? 'bg-success/20 text-success'
                          : sub.status === 'rejected'
                          ? 'bg-error/20 text-error'
                          : 'bg-warning/20 text-warning'
                      }`}
                    >
                      {sub.status === 'verified' && <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />}
                      {sub.status === 'pending' && <Clock className="w-3.5 h-3.5" aria-hidden="true" />}
                      {sub.status === 'rejected' && <XCircle className="w-3.5 h-3.5" aria-hidden="true" />}
                      {getManualStatusLabel(sub.status)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-volt font-semibold">
                      Paid: {formatInr(sub.submittedAmountInr)}
                    </span>
                    <span className="font-mono text-outline">
                      {new Date(sub.createdAt).toLocaleString('en-IN')}
                    </span>
                  </div>

                  {sub.status === 'verified' && (
                    <div className="p-2 rounded bg-success/10 border border-success/40 text-xs text-success flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                        Registration Confirmed · Room Credentials Unlocked
                      </span>
                      {linkedTx && (
                        <button
                          type="button"
                          onClick={() => onOpenReceipt(linkedTx)}
                          className="underline font-mono text-volt cursor-pointer"
                        >
                          View Receipt
                        </button>
                      )}
                    </div>
                  )}

                  {sub.status === 'rejected' && (
                    <div className="p-2 rounded bg-error/10 border border-error/40 text-xs text-error">
                      <strong>Rejection Reason:</strong> {sub.rejectionReason || 'Verification declined by admin.'}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setPreviewProof(sub)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-surface-container-high border border-outline-variant text-xs text-tertiary hover:border-tertiary cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      Inspect Proof
                    </button>
                    {sub.reviewedByName && (
                      <span className="text-[11px] font-mono text-outline">
                        Reviewed by {sub.reviewedByName}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {transactions.length === 0 ? (
        <div className="p-gutter-xl rounded-md bg-surface-container border-2 border-outline-variant/50 flex flex-col items-center text-center gap-2">
          <Receipt className="w-8 h-8 text-tertiary" aria-hidden="true" />
          <p className="font-title text-title-md text-on-surface">No Payment Transactions Yet</p>
          <p className="font-body text-body-md text-on-surface-variant">
            Register for any tournament above to view payment reference IDs and receipts here.
          </p>
        </div>
      ) : (
        <div className="rounded-md bg-surface-container border-2 border-primary-container/70 shadow-[5px_5px_0_0] shadow-tertiary overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b-2 border-outline-variant/50 bg-surface-container-low">
                  <th className="py-3 px-4 font-label text-label-md text-tertiary">REFERENCE ID</th>
                  <th className="py-3 px-4 font-label text-label-md text-tertiary">TOURNAMENT &amp; SQUAD</th>
                  <th className="py-3 px-4 font-label text-label-md text-tertiary">METHOD</th>
                  <th className="py-3 px-4 font-label text-label-md text-tertiary text-right">AMOUNT (INR)</th>
                  <th className="py-3 px-4 font-label text-label-md text-tertiary">STATUS</th>
                  <th className="py-3 px-4 font-label text-label-md text-tertiary text-right">ACTIONS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/30">
                {transactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-surface-container-high/60 transition-colors">
                    <td className="py-3 px-4 align-top">
                      <div className="flex flex-col">
                        <span className="font-mono text-mono-sm text-tertiary">{tx.referenceId}</span>
                        <span className="font-mono text-[11px] text-outline">{tx.orderId}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 align-top">
                      <div className="flex flex-col">
                        <span className="font-title text-title-md text-on-surface">
                          {tx.tournamentTitle}
                        </span>
                        <span className="font-mono text-mono-sm text-on-surface-variant">
                          {tx.squadName} · {tx.captainIgn}
                        </span>
                        {tx.refundReason && (
                          <span className="text-xs text-warning mt-0.5">
                            Refund Note: {tx.refundReason}
                          </span>
                        )}
                        {tx.failureReason && (
                          <span className="text-xs text-error mt-0.5">
                            {tx.failureReason}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 align-top font-label text-label-md text-on-surface-variant whitespace-nowrap">
                      {getPaymentMethodLabel(tx.method)}
                    </td>
                    <td className="py-3 px-4 align-top font-mono text-mono-md text-volt font-semibold text-right tabular-nums whitespace-nowrap">
                      {tx.breakdown.isFreeEntry ? 'FREE (₹0)' : formatInr(tx.breakdown.totalPayableInr)}
                    </td>
                    <td className="py-3 px-4 align-top">
                      <div className="flex flex-col gap-1">
                        <StatusBadge status={tx.status} />
                        {tx.status === 'success' && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-on-surface-variant">
                            <ShieldCheck className="w-3 h-3 text-success" aria-hidden="true" />
                            Slot Confirmed
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 align-top text-right">
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenReceipt(tx)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-surface-container-high border border-outline-variant hover:border-tertiary text-on-surface font-label text-label-md cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5 text-tertiary" aria-hidden="true" />
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadTransactionReceipt(tx)}
                          aria-label={`Download receipt ${tx.referenceId}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-surface-container-high border border-outline-variant hover:border-volt text-volt font-label text-label-md cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          Receipt
                        </button>
                        {tx.status === 'pending' && tx.method !== 'manual_qr' && (
                          <button
                            type="button"
                            disabled={busyId === tx.id}
                            onClick={async () => {
                              setBusyId(tx.id);
                              await onRetryPending(tx.id);
                              setBusyId(null);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-volt text-on-volt font-label text-label-md cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                            Verify
                          </button>
                        )}
                        {tx.status === 'success' && !tx.breakdown.isFreeEntry && (
                          <button
                            type="button"
                            onClick={() => {
                              setRefundTxId(refundTxId === tx.id ? null : tx.id);
                              setRefundReason('');
                              setRefundError('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-surface-container-high border border-secondary/60 text-secondary hover:bg-secondary/10 font-label text-label-md cursor-pointer"
                          >
                            Request Refund
                          </button>
                        )}
                      </div>

                      {refundTxId === tx.id && (
                        <form
                          onSubmit={(e) => handleRefundSubmit(e, tx.id)}
                          className="mt-2 p-2.5 rounded bg-surface-container-lowest border border-secondary/60 text-left flex flex-col gap-2"
                        >
                          <label
                            htmlFor={`refund-reason-${tx.id}`}
                            className="font-label text-label-md text-secondary"
                          >
                            Refund Reason (≥ 2h before lobby lock)
                          </label>
                          <input
                            id={`refund-reason-${tx.id}`}
                            type="text"
                            value={refundReason}
                            onChange={(e) => setRefundReason(e.target.value)}
                            placeholder="e.g. Squad unable to attend"
                            className="w-full px-2.5 py-1.5 rounded bg-surface-container border border-outline-variant text-on-surface text-sm"
                          />
                          {refundError && <p className="text-xs text-error">{refundError}</p>}
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setRefundTxId(null)}
                              className="px-2.5 py-1 text-xs text-on-surface-variant cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={busyId === tx.id}
                              className="px-3 py-1 rounded bg-secondary-container text-on-secondary-container font-label text-label-md cursor-pointer"
                            >
                              Submit Request
                            </button>
                          </div>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Proof Inspection Modal */}
      {previewProof && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Uploaded payment proof"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1C1512]/60 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-lg bg-surface-container border-2 border-tertiary p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs text-tertiary">
                UTR: {previewProof.normalizedRef}
              </span>
              <button
                type="button"
                onClick={() => setPreviewProof(null)}
                className="p-1.5 rounded bg-surface-container-high text-on-surface cursor-pointer"
                aria-label="Close proof preview"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <img
              src={previewProof.proofImageUrl}
              alt={`Payment proof for ${previewProof.normalizedRef}`}
              className="w-full max-h-80 object-contain rounded bg-surface-container-lowest border border-outline-variant"
            />
            <div className="text-xs text-on-surface-variant flex justify-between">
              <span>{previewProof.tournamentTitle}</span>
              <span className="font-mono text-volt">{formatInr(previewProof.submittedAmountInr)}</span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

