import { CheckCircle2, Download, Printer, ShieldCheck, X } from 'lucide-react';
import {
  buildReceiptText,
  formatInr,
  getPaymentMethodLabel,
  getStatusLabel,
  PaymentTransaction,
} from '../utils/paymentLogic';

interface ReceiptModalProps {
  transaction: PaymentTransaction | null;
  onClose: () => void;
}

export function downloadTransactionReceipt(tx: PaymentTransaction) {
  const content = buildReceiptText(tx);
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `ArenaX-Receipt-${tx.referenceId}.txt`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function ReceiptModal({ transaction, onClose }: ReceiptModalProps) {
  if (!transaction) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1C1512]/60 backdrop-blur-sm"
    >
      <div className="w-full max-w-lg rounded-lg bg-surface-container border-2 border-tertiary shadow-[6px_6px_0_0] shadow-primary-container p-gutter-lg flex flex-col gap-gutter-md max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4 border-b border-outline-variant/40 pb-3">
          <div className="flex flex-col gap-1">
            <span className="font-label text-label-md text-volt">OFFICIAL PAYMENT RECEIPT</span>
            <h3 id="receipt-modal-title" className="font-headline text-headline-md text-on-surface">
              {transaction.tournamentTitle}
            </h3>
            <span className="font-mono text-mono-sm text-tertiary tabular-nums">
              Ref: {transaction.referenceId}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt modal"
            className="p-2 rounded bg-surface-container-high text-on-surface-variant hover:text-on-surface cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-3 rounded bg-surface-container-low border border-outline-variant/50 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-success shrink-0" aria-hidden="true" />
            <span className="font-label text-label-md text-on-surface">
              {getStatusLabel(transaction.status)}
            </span>
          </div>
          <span className="font-mono text-mono-sm text-outline tabular-nums">
            {new Date(transaction.createdAt).toLocaleString('en-IN')}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 p-3 rounded bg-surface-container-low border border-outline-variant/40 text-sm">
          <div>
            <span className="block font-label text-label-md text-outline">SQUAD</span>
            <span className="font-title text-title-md text-on-surface">{transaction.squadName}</span>
          </div>
          <div>
            <span className="block font-label text-label-md text-outline">CAPTAIN / UID</span>
            <span className="font-mono text-mono-sm text-on-surface">
              {transaction.captainIgn} · {transaction.playerUid}
            </span>
          </div>
          <div>
            <span className="block font-label text-label-md text-outline">ORDER ID</span>
            <span className="font-mono text-mono-sm text-tertiary">{transaction.orderId}</span>
          </div>
          <div>
            <span className="block font-label text-label-md text-outline">METHOD</span>
            <span className="font-label text-label-md text-on-surface">
              {getPaymentMethodLabel(transaction.method)}
            </span>
          </div>
        </div>

        <div className="p-4 rounded bg-surface-container-lowest border border-primary-container/50 flex flex-col gap-2">
          <div className="flex items-center justify-between text-body-md text-on-surface-variant">
            <span>Fixed Event Service Fee</span>
            <span className="font-mono tabular-nums">
              {formatInr(transaction.breakdown.baseFeeInr)}
            </span>
          </div>
          <div className="flex items-center justify-between text-body-md text-on-surface-variant">
            <span>Platform Hosting Fee</span>
            <span className="font-mono tabular-nums">
              {formatInr(transaction.breakdown.platformServiceFeeInr)}
            </span>
          </div>
          <div className="flex items-center justify-between text-body-md text-on-surface-variant">
            <span>GST (18% on Platform Fee)</span>
            <span className="font-mono tabular-nums">
              {formatInr(transaction.breakdown.gstInr)}
            </span>
          </div>
          <div className="border-t border-outline-variant/40 pt-2 mt-1 flex items-center justify-between">
            <span className="font-headline text-title-md text-on-surface">Total Paid (INR)</span>
            <span className="font-mono text-headline-md text-volt tabular-nums">
              {formatInr(transaction.breakdown.totalPayableInr)}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-outline bg-surface-container-low p-2.5 rounded border border-outline-variant/30">
          <ShieldCheck className="w-4 h-4 text-tertiary shrink-0" aria-hidden="true" />
          <span>
            Verified by ArenaX Backend · No card PAN, CVV, or UPI PIN stored. Fixed event service fee only.
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-surface-container-high border border-outline-variant hover:border-tertiary text-on-surface font-label text-label-md cursor-pointer"
          >
            <Printer className="w-4 h-4" aria-hidden="true" />
            Print
          </button>
          <button
            type="button"
            onClick={() => downloadTransactionReceipt(transaction)}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[3px_3px_0_0] shadow-magenta font-label text-label-lg cursor-pointer"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            Download Receipt
          </button>
        </div>
      </div>
    </div>
  );
}
