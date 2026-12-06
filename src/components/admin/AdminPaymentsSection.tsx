import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FlaskConical,
  History,
  QrCode,
  Search,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { syncManualMerchantConfigToFirestore } from '../../firebase';
import {
  DuplicateRefCheckResult,
  getManualStatusLabel,
  ManualMerchantConfig,
  ManualPaymentStatus,
  ManualPaymentSubmission,
  ManualVerificationAuditEntry,
} from '../../utils/manualPaymentLogic';
import {
  formatInr,
  GatewayConfig,
  getPaymentMethodLabel,
  PaymentMethod,
  PaymentStatus,
  PaymentTransaction,
} from '../../utils/paymentLogic';
import { StatusBadge } from '../PlayerPaymentDashboard';

interface AdminPaymentsSectionProps {
  transactions: PaymentTransaction[];
  gatewayConfig: GatewayConfig | null;
  token: string;
  onRefresh: () => Promise<void>;
  onGatewayUpdated: (cfg: GatewayConfig) => void;
  onFeedback: (msg: string) => void;
}

interface EnrichedManualSubmission extends ManualPaymentSubmission {
  duplicateCheck?: DuplicateRefCheckResult;
}

type PaymentsTab = 'manual' | 'transactions' | 'merchant' | 'audit';

export function AdminPaymentsSection({
  transactions,
  gatewayConfig,
  token,
  onRefresh,
  onGatewayUpdated,
  onFeedback,
}: AdminPaymentsSectionProps) {
  const [activeTab, setActiveTab] = useState<PaymentsTab>('manual');

  // Transactions & Refunds tab state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | PaymentStatus>('all');
  const [methodFilter, setMethodFilter] = useState<'all' | PaymentMethod>('all');
  const [confirmRefund, setConfirmRefund] = useState<{
    tx: PaymentTransaction;
    decision: 'approve' | 'reject';
  } | null>(null);

  // Manual Payment Verification state
  const [manualSubmissions, setManualSubmissions] = useState<EnrichedManualSubmission[]>([]);
  const [verificationLogs, setVerificationLogs] = useState<ManualVerificationAuditEntry[]>([]);
  const [merchantConfig, setMerchantConfig] = useState<ManualMerchantConfig | null>(null);
  const [manualFilter, setManualFilter] = useState<'all' | ManualPaymentStatus>('all');
  const [manualSearch, setManualSearch] = useState('');
  const [refLookupInput, setRefLookupInput] = useState('');
  const [refLookupResult, setRefLookupResult] = useState<DuplicateRefCheckResult | null>(null);
  const [inspectProof, setInspectProof] = useState<EnrichedManualSubmission | null>(null);
  const [rejectModalSub, setRejectModalSub] = useState<EnrichedManualSubmission | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [rejectError, setRejectError] = useState('');
  const [manualError, setManualError] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Editable Merchant Config form state
  const [cfgEnabled, setCfgEnabled] = useState(false);
  const [cfgMerchantName, setCfgMerchantName] = useState('');
  const [cfgHolderName, setCfgHolderName] = useState('');
  const [cfgUpiVpa, setCfgUpiVpa] = useState('');
  const [cfgPanMasked, setCfgPanMasked] = useState('');
  const [cfgInstructions, setCfgInstructions] = useState('');
  const [cfgAdult, setCfgAdult] = useState(false);
  const [cfgKyc, setCfgKyc] = useState(false);
  const [cfgError, setCfgError] = useState('');

  const fetchManualData = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/payments/manual', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        merchantConfig?: ManualMerchantConfig;
        submissions?: EnrichedManualSubmission[];
        verificationLogs?: ManualVerificationAuditEntry[];
      };
      if (data.merchantConfig) {
        setMerchantConfig(data.merchantConfig);
        setCfgEnabled(data.merchantConfig.enabled);
        setCfgMerchantName(data.merchantConfig.merchantName);
        setCfgHolderName(data.merchantConfig.accountHolderLegalName);
        setCfgUpiVpa(data.merchantConfig.upiVpa);
        setCfgPanMasked(data.merchantConfig.panMasked);
        setCfgInstructions(data.merchantConfig.instructions);
        setCfgAdult(data.merchantConfig.adultAgeConfirmed);
        setCfgKyc(data.merchantConfig.merchantKycVerified);
      }
      if (Array.isArray(data.submissions)) {
        setManualSubmissions(data.submissions);
      }
      if (Array.isArray(data.verificationLogs)) {
        setVerificationLogs(data.verificationLogs);
      }
    } catch {
      // ignore transient refresh failure
    }
  }, [token]);

  useEffect(() => {
    void fetchManualData();
  }, [fetchManualData]);

  const stats = useMemo(() => {
    const completed = transactions.filter((t) => t.status === 'success');
    const pending = transactions.filter((t) => t.status === 'pending');
    const failed = transactions.filter((t) => t.status === 'failed' || t.status === 'cancelled');
    const refunded = transactions.filter((t) => t.status === 'refunded');
    const manualPending = manualSubmissions.filter((s) => s.status === 'pending').length;
    return {
      revenue: completed.reduce((sum, t) => sum + t.breakdown.totalPayableInr, 0),
      completedCount: completed.length,
      pendingCount: pending.length,
      failedCount: failed.length,
      refundedCount: refunded.length,
      manualPending,
    };
  }, [transactions, manualSubmissions]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (statusFilter !== 'all' && tx.status !== statusFilter) return false;
      if (methodFilter !== 'all' && tx.method !== methodFilter) return false;
      if (!q) return true;
      return (
        tx.referenceId.toLowerCase().includes(q) ||
        tx.orderId.toLowerCase().includes(q) ||
        tx.squadName.toLowerCase().includes(q) ||
        tx.tournamentTitle.toLowerCase().includes(q)
      );
    });
  }, [transactions, searchQuery, statusFilter, methodFilter]);

  const filteredManual = useMemo(() => {
    const q = manualSearch.trim().toLowerCase();
    return manualSubmissions.filter((sub) => {
      if (manualFilter !== 'all' && sub.status !== manualFilter) return false;
      if (!q) return true;
      return (
        sub.normalizedRef.toLowerCase().includes(q) ||
        sub.transactionRef.toLowerCase().includes(q) ||
        sub.squadName.toLowerCase().includes(q) ||
        sub.captainIgn.toLowerCase().includes(q) ||
        sub.tournamentTitle.toLowerCase().includes(q)
      );
    });
  }, [manualSubmissions, manualFilter, manualSearch]);

  const executeRefund = async () => {
    if (!confirmRefund) return;
    const res = await fetch(`/api/admin/refunds/${confirmRefund.tx.id}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ decision: confirmRefund.decision }),
    });
    if (res.ok) {
      onFeedback(
        confirmRefund.decision === 'approve'
          ? `Refund approved for ${confirmRefund.tx.referenceId}.`
          : `Refund declined for ${confirmRefund.tx.referenceId}.`
      );
      setConfirmRefund(null);
      await onRefresh();
    }
  };

  const toggleMethod = async (method: PaymentMethod) => {
    if (!gatewayConfig) return;
    const res = await fetch('/api/admin/gateway-config', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        enabledMethods: {
          ...gatewayConfig.enabledMethods,
          [method]: !gatewayConfig.enabledMethods[method],
        },
      }),
    });
    if (res.ok) {
      const data = await res.json();
      onGatewayUpdated(data.gatewayConfig);
      onFeedback(`${getPaymentMethodLabel(method)} toggled.`);
    }
  };

  const handleExportCsv = async () => {
    const res = await fetch('/api/admin/export', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return;
    const csv = await res.text();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'arenax-transactions-report.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onFeedback('Exported CSV financial report.');
  };

  const handleCheckRefLookup = async (e: FormEvent) => {
    e.preventDefault();
    if (!refLookupInput.trim()) {
      setRefLookupResult(null);
      return;
    }
    const res = await fetch(
      `/api/admin/payments/manual/check-ref?ref=${encodeURIComponent(refLookupInput.trim())}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (res.ok) {
      const data = (await res.json()) as DuplicateRefCheckResult;
      setRefLookupResult(data);
    }
  };

  const handleSimulateManualSubmission = async (simulateDuplicate: boolean) => {
    setBusyAction(simulateDuplicate ? 'sim_dup' : 'sim_new');
    setManualError('');
    try {
      const res = await fetch('/api/admin/payments/manual/simulate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ simulateDuplicate }),
      });
      const data = await res.json();
      if (!res.ok) {
        setManualError(data.error || 'Unable to create simulated submission.');
        return;
      }
      onFeedback(
        simulateDuplicate
          ? `Simulated duplicate UTR (${data.submission.normalizedRef}) queued with duplicate flag.`
          : `Simulated manual QR payment (${data.submission.normalizedRef}) added to verification queue.`
      );
      await fetchManualData();
      await onRefresh();
    } finally {
      setBusyAction(null);
    }
  };

  const handleVerifySubmission = async (
    submissionId: string,
    decision: 'approve' | 'reject',
    reason?: string
  ) => {
    setBusyAction(submissionId);
    setManualError('');
    try {
      const res = await fetch(`/api/admin/payments/manual/${submissionId}/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ decision, rejectionReason: reason }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (decision === 'reject') {
          setRejectError(data.error || 'Rejection failed.');
        } else {
          setManualError(data.error || 'Approval blocked.');
        }
        return;
      }

      onFeedback(
        decision === 'approve'
          ? `Verified UTR ${data.submission.normalizedRef} · Registration confirmed.`
          : `Rejected UTR ${data.submission.normalizedRef} · Player notified.`
      );
      setRejectModalSub(null);
      setRejectionReason('');
      setRejectError('');
      await fetchManualData();
      await onRefresh();
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveMerchantConfig = async (e: FormEvent) => {
    e.preventDefault();
    setCfgError('');
    setBusyAction('merchant_cfg');
    try {
      const res = await fetch('/api/admin/payments/manual/merchant-config', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          enabled: cfgEnabled,
          merchantName: cfgMerchantName.trim(),
          accountHolderLegalName: cfgHolderName.trim(),
          upiVpa: cfgUpiVpa.trim(),
          panMasked: cfgPanMasked.trim(),
          instructions: cfgInstructions.trim(),
          adultAgeConfirmed: cfgAdult,
          merchantKycVerified: cfgKyc,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCfgError(data.error || 'Unable to update merchant configuration.');
        return;
      }
      if (data.merchantConfig) {
        setMerchantConfig(data.merchantConfig);
        void syncManualMerchantConfigToFirestore(data.merchantConfig).catch(() => undefined);
      }
      onFeedback(
        data.merchantConfig?.enabled
          ? 'Manual Merchant QR Payments ENABLED for verified players.'
          : 'Manual Merchant QR configuration saved (Disabled).'
      );
      await fetchManualData();
      await onRefresh();
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="p-3.5 rounded bg-surface-container border border-volt/60">
          <span className="block font-label text-[11px] text-outline">VERIFIED REVENUE</span>
          <span className="font-mono text-headline-md text-volt tabular-nums">
            {formatInr(stats.revenue)}
          </span>
        </div>
        <div className="p-3.5 rounded bg-surface-container border border-success/60">
          <span className="block font-label text-[11px] text-outline">VERIFIED PASSES</span>
          <span className="font-mono text-headline-md text-success tabular-nums">
            {stats.completedCount}
          </span>
        </div>
        <div className="p-3.5 rounded bg-surface-container border border-tertiary/60">
          <span className="block font-label text-[11px] text-outline">MANUAL QUEUE</span>
          <span className="font-mono text-headline-md text-tertiary tabular-nums">
            {stats.manualPending}
          </span>
        </div>
        <div className="p-3.5 rounded bg-surface-container border border-warning/60">
          <span className="block font-label text-[11px] text-outline">TOTAL PENDING</span>
          <span className="font-mono text-headline-md text-warning tabular-nums">
            {stats.pendingCount}
          </span>
        </div>
        <div className="p-3.5 rounded bg-surface-container border border-error/60">
          <span className="block font-label text-[11px] text-outline">FAILED / REJECTED</span>
          <span className="font-mono text-headline-md text-error tabular-nums">
            {stats.failedCount}
          </span>
        </div>
        <div className="p-3.5 rounded bg-surface-container border border-outline-variant/60">
          <span className="block font-label text-[11px] text-outline">REFUNDED</span>
          <span className="font-mono text-headline-md text-on-surface tabular-nums">
            {stats.refundedCount}
          </span>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-outline-variant/40 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('manual')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded font-label text-label-md border cursor-pointer ${
            activeTab === 'manual'
              ? 'bg-primary-container text-on-primary-container border-volt shadow-[2px_2px_0_0] shadow-tertiary'
              : 'bg-surface-container text-on-surface-variant border-outline-variant'
          }`}
        >
          <QrCode className="w-4 h-4 text-tertiary" aria-hidden="true" />
          Manual Verification Queue
          {stats.manualPending > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-warning text-on-warning font-mono text-[10px]">
              {stats.manualPending}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('transactions')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded font-label text-label-md border cursor-pointer ${
            activeTab === 'transactions'
              ? 'bg-primary-container text-on-primary-container border-volt shadow-[2px_2px_0_0] shadow-tertiary'
              : 'bg-surface-container text-on-surface-variant border-outline-variant'
          }`}
        >
          Transactions &amp; Refunds ({transactions.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('merchant')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded font-label text-label-md border cursor-pointer ${
            activeTab === 'merchant'
              ? 'bg-primary-container text-on-primary-container border-volt shadow-[2px_2px_0_0] shadow-tertiary'
              : 'bg-surface-container text-on-surface-variant border-outline-variant'
          }`}
        >
          <ShieldCheck className="w-4 h-4 text-success" aria-hidden="true" />
          Merchant QR &amp; Gateway
          <span
            className={`font-mono text-[10px] px-1.5 py-0.5 rounded ${
              merchantConfig?.enabled
                ? 'bg-success/20 text-success'
                : 'bg-surface-container-high text-outline'
            }`}
          >
            {merchantConfig?.enabled ? 'QR ON' : 'QR OFF'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('audit')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded font-label text-label-md border cursor-pointer ${
            activeTab === 'audit'
              ? 'bg-primary-container text-on-primary-container border-volt shadow-[2px_2px_0_0] shadow-tertiary'
              : 'bg-surface-container text-on-surface-variant border-outline-variant'
          }`}
        >
          <History className="w-4 h-4 text-tertiary" aria-hidden="true" />
          Verification Audit Logs ({verificationLogs.length})
        </button>
      </div>

      {/* TAB 1: MANUAL PAYMENT VERIFICATION QUEUE */}
      {activeTab === 'manual' && (
        <div className="flex flex-col gap-4">
          {/* Merchant Status Notice + Simulation Controls */}
          <div className="p-4 rounded-md bg-surface-container border border-tertiary/50 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <div className="flex items-center gap-2">
                <span className="font-label text-label-md text-tertiary">
                  MANUAL PAYMENT MODULE STATUS:
                </span>
                <span
                  className={`font-mono text-xs px-2 py-0.5 rounded ${
                    merchantConfig?.enabled
                      ? 'bg-success/20 text-success'
                      : 'bg-warning/20 text-warning'
                  }`}
                >
                  {merchantConfig?.enabled
                    ? `ENABLED · ${merchantConfig.upiVpa}`
                    : 'DISABLED BY DEFAULT'}
                </span>
              </div>
              <p className="text-xs text-on-surface-variant">
                {merchantConfig?.enabled
                  ? 'Players can scan your verified Merchant QR and submit UTR + proof screenshots.'
                  : 'Configure an adult (18+) KYC-verified merchant account under Merchant QR & Gateway to accept player submissions.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!merchantConfig?.enabled && (
                <button
                  type="button"
                  onClick={() => setActiveTab('merchant')}
                  className="px-3 py-1.5 rounded bg-volt text-on-volt border border-on-volt font-label text-xs cursor-pointer"
                >
                  Configure Merchant QR
                </button>
              )}
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleSimulateManualSubmission(false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-container-high border border-tertiary text-tertiary font-label text-xs cursor-pointer disabled:opacity-50"
              >
                <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
                Simulate Test Payment
              </button>
              <button
                type="button"
                disabled={busyAction !== null || manualSubmissions.length === 0}
                onClick={() => void handleSimulateManualSubmission(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-container-high border border-error/60 text-error font-label text-xs cursor-pointer disabled:opacity-40"
              >
                <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                Simulate Duplicate UTR
              </button>
            </div>
          </div>

          {/* Live UTR Reference Verifier & Queue Filters */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <form
              onSubmit={handleCheckRefLookup}
              className="lg:col-span-6 p-3 rounded bg-surface-container border border-outline-variant/60 flex flex-col gap-2"
            >
              <label htmlFor="admin-utr-check" className="font-label text-xs text-tertiary">
                TRANSACTION REFERENCE / DUPLICATE DETECTOR
              </label>
              <div className="flex gap-2">
                <input
                  id="admin-utr-check"
                  type="text"
                  value={refLookupInput}
                  onChange={(e) => setRefLookupInput(e.target.value)}
                  placeholder="Enter UTR / Ref ID to verify uniqueness..."
                  className="flex-1 px-3 py-1.5 rounded bg-surface-container-lowest border border-outline-variant text-sm font-mono text-on-surface"
                />
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded bg-primary-container text-on-primary-container border border-tertiary font-label text-xs cursor-pointer"
                >
                  Verify Ref
                </button>
              </div>
              {refLookupResult && (
                <div
                  className={`text-xs p-2 rounded border ${
                    refLookupResult.isDuplicate
                      ? 'bg-error/10 border-error/50 text-error'
                      : 'bg-success/10 border-success/50 text-success'
                  }`}
                >
                  {refLookupResult.isDuplicate
                    ? `Duplicate detected (${refLookupResult.severity.toUpperCase()}): ${refLookupResult.matches.length} matching record(s) for ${refLookupResult.normalizedRef}.`
                    : `Reference ${refLookupResult.normalizedRef} is unique across all manual & gateway records.`}
                </div>
              )}
            </form>

            <div className="lg:col-span-6 p-3 rounded bg-surface-container border border-outline-variant/60 flex flex-col gap-2">
              <span className="font-label text-xs text-tertiary">FILTER VERIFICATION QUEUE</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-outline absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={manualSearch}
                    onChange={(e) => setManualSearch(e.target.value)}
                    placeholder="Search UTR, squad, IGN..."
                    className="w-full pl-9 pr-3 py-1.5 rounded bg-surface-container-lowest border border-outline-variant text-sm text-on-surface"
                  />
                </div>
                <select
                  aria-label="Filter manual payment status"
                  value={manualFilter}
                  onChange={(e) =>
                    setManualFilter(e.target.value as 'all' | ManualPaymentStatus)
                  }
                  className="px-3 py-1.5 rounded bg-surface-container-lowest border border-outline-variant text-sm text-on-surface"
                >
                  <option value="all">All Requests</option>
                  <option value="pending">Pending Requests</option>
                  <option value="verified">Verified</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>
            </div>
          </div>

          {manualError && (
            <p
              role="alert"
              className="p-3 rounded bg-error-container/20 border border-error text-sm text-error"
            >
              {manualError}
            </p>
          )}

          {/* Manual Submissions Queue */}
          {filteredManual.length === 0 ? (
            <div className="p-8 rounded-md bg-surface-container border border-outline-variant/50 text-center flex flex-col items-center gap-2">
              <QrCode className="w-7 h-7 text-tertiary" aria-hidden="true" />
              <p className="font-title text-title-md text-on-surface">
                No Manual Payment Requests Yet
              </p>
              <p className="text-sm text-on-surface-variant max-w-md">
                Use &ldquo;Simulate Test Payment&rdquo; above or enable Merchant QR in Merchant Config so players can submit UTR proofs.
              </p>
            </div>
          ) : (
            <div className="rounded-md bg-surface-container border border-outline-variant/60 overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-outline-variant/50 bg-surface-container-low">
                    <th className="py-2.5 px-4 font-label text-xs text-tertiary">UTR / REF ID</th>
                    <th className="py-2.5 px-4 font-label text-xs text-tertiary">SQUAD &amp; EVENT</th>
                    <th className="py-2.5 px-4 font-label text-xs text-tertiary text-right">AMOUNT</th>
                    <th className="py-2.5 px-4 font-label text-xs text-tertiary">PROOF</th>
                    <th className="py-2.5 px-4 font-label text-xs text-tertiary">STATUS</th>
                    <th className="py-2.5 px-4 font-label text-xs text-tertiary text-right">DECISION</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/30">
                  {filteredManual.map((sub) => {
                    const isBlockingDup = sub.duplicateCheck?.severity === 'blocking';
                    const isWarningDup = sub.duplicateCheck?.severity === 'warning';
                    return (
                      <tr key={sub.id}>
                        <td className="py-3 px-4 align-top">
                          <div className="font-mono text-xs text-tertiary font-semibold">
                            {sub.normalizedRef}
                          </div>
                          <div className="font-mono text-[11px] text-outline">
                            {new Date(sub.createdAt).toLocaleString('en-IN')}
                          </div>
                          {isBlockingDup && (
                            <span className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-error/20 border border-error/60 text-error font-mono text-[10px]">
                              <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                              DUPLICATE UTR BLOCKED ({sub.duplicateCheck?.matches.length})
                            </span>
                          )}
                          {isWarningDup && !isBlockingDup && (
                            <span className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-warning/20 text-warning font-mono text-[10px]">
                              Previously Rejected UTR
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 align-top">
                          <div className="text-sm font-semibold text-on-surface">{sub.squadName}</div>
                          <div className="font-mono text-[11px] text-outline">
                            {sub.captainIgn} · {sub.playerUid}
                          </div>
                          <div className="text-xs text-on-surface-variant">{sub.tournamentTitle}</div>
                        </td>
                        <td className="py-3 px-4 align-top text-right font-mono text-sm text-volt tabular-nums">
                          {formatInr(sub.submittedAmountInr)}
                        </td>
                        <td className="py-3 px-4 align-top">
                          <button
                            type="button"
                            onClick={() => setInspectProof(sub)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-surface-container-high border border-outline-variant text-xs text-tertiary hover:border-tertiary cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                            View Proof
                          </button>
                        </td>
                        <td className="py-3 px-4 align-top">
                          <span
                            className={`inline-flex items-center gap-1 font-label text-xs ${
                              sub.status === 'verified'
                                ? 'text-success'
                                : sub.status === 'rejected'
                                ? 'text-error'
                                : 'text-warning'
                            }`}
                          >
                            {sub.status === 'verified' && <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />}
                            {sub.status === 'pending' && <Clock className="w-3.5 h-3.5" aria-hidden="true" />}
                            {sub.status === 'rejected' && <XCircle className="w-3.5 h-3.5" aria-hidden="true" />}
                            {getManualStatusLabel(sub.status)}
                          </span>
                          {sub.rejectionReason && (
                            <div className="text-[11px] text-error mt-0.5 max-w-xs">
                              {sub.rejectionReason}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 align-top text-right">
                          {sub.status === 'pending' ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busyAction === sub.id || isBlockingDup}
                                onClick={() => void handleVerifySubmission(sub.id, 'approve')}
                                title={
                                  isBlockingDup
                                    ? 'Approval blocked: duplicate UTR detected'
                                    : 'Verify UTR & confirm squad registration'
                                }
                                className="px-2.5 py-1 rounded bg-success text-on-success font-label text-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={busyAction === sub.id}
                                onClick={() => {
                                  setRejectModalSub(sub);
                                  setRejectionReason(
                                    isBlockingDup
                                      ? `Duplicate transaction reference ${sub.normalizedRef} already used.`
                                      : ''
                                  );
                                  setRejectError('');
                                }}
                                className="px-2.5 py-1 rounded bg-surface-container-high border border-error/60 text-error font-label text-xs cursor-pointer"
                              >
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span className="font-mono text-[11px] text-outline">
                              {sub.reviewedByName || 'Reviewed'}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ALL TRANSACTIONS & REFUNDS */}
      {activeTab === 'transactions' && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 flex-1">
              <div className="relative">
                <Search
                  className="w-4 h-4 text-outline absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Search payment transactions"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search Ref ID, squad, event..."
                  className="w-full pl-9 pr-3 py-2 rounded bg-surface-container border border-outline-variant text-sm text-on-surface"
                />
              </div>
              <select
                aria-label="Filter status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | PaymentStatus)}
                className="px-3 py-2 rounded bg-surface-container border border-outline-variant text-sm text-on-surface"
              >
                <option value="all">All Statuses</option>
                <option value="success">Verified &amp; Confirmed</option>
                <option value="pending">Pending Verification</option>
                <option value="failed">Failed / Rejected</option>
                <option value="cancelled">Cancelled</option>
                <option value="refund_requested">Refund Requested</option>
                <option value="refunded">Refunded</option>
              </select>
              <select
                aria-label="Filter payment method"
                value={methodFilter}
                onChange={(e) => setMethodFilter(e.target.value as 'all' | PaymentMethod)}
                className="px-3 py-2 rounded bg-surface-container border border-outline-variant text-sm text-on-surface"
              >
                <option value="all">All Methods</option>
                <option value="manual_qr">Manual UPI QR</option>
                <option value="upi">UPI</option>
                <option value="qr">UPI QR Code</option>
                <option value="wallet">ArenaX Wallet</option>
                <option value="debit_card">Debit Card</option>
                <option value="credit_card">Credit Card</option>
                <option value="net_banking">Net Banking</option>
              </select>
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-primary-container text-on-primary-container border border-tertiary font-label text-label-md whitespace-nowrap cursor-pointer"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              Export CSV Report
            </button>
          </div>

          <div className="rounded-md bg-surface-container border border-outline-variant/50 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-outline-variant/50 bg-surface-container-low">
                  <th className="py-2.5 px-4 font-label text-xs text-tertiary">REF ID</th>
                  <th className="py-2.5 px-4 font-label text-xs text-tertiary">SQUAD / PLAYER</th>
                  <th className="py-2.5 px-4 font-label text-xs text-tertiary">TOURNAMENT</th>
                  <th className="py-2.5 px-4 font-label text-xs text-tertiary">METHOD</th>
                  <th className="py-2.5 px-4 font-label text-xs text-tertiary text-right">INR</th>
                  <th className="py-2.5 px-4 font-label text-xs text-tertiary">STATUS</th>
                  <th className="py-2.5 px-4 font-label text-xs text-tertiary text-right">REFUND</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/30">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-sm text-outline">
                      No matching payment transactions recorded.
                    </td>
                  </tr>
                ) : (
                  filtered.map((tx) => (
                    <tr key={tx.id}>
                      <td className="py-2.5 px-4 font-mono text-xs text-tertiary">{tx.referenceId}</td>
                      <td className="py-2.5 px-4">
                        <div className="text-sm font-semibold text-on-surface">{tx.squadName}</div>
                        <div className="font-mono text-[11px] text-outline">
                          {tx.captainIgn} · {tx.playerUid}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-sm text-on-surface-variant">{tx.tournamentTitle}</td>
                      <td className="py-2.5 px-4 text-xs text-on-surface-variant">
                        {getPaymentMethodLabel(tx.method)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-sm text-volt tabular-nums">
                        {formatInr(tx.breakdown.totalPayableInr)}
                      </td>
                      <td className="py-2.5 px-4">
                        <StatusBadge status={tx.status} />
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        {tx.status === 'refund_requested' ? (
                          <div className="inline-flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => setConfirmRefund({ tx, decision: 'approve' })}
                              className="px-2.5 py-1 rounded bg-success text-on-success font-label text-xs cursor-pointer"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRefund({ tx, decision: 'reject' })}
                              className="px-2.5 py-1 rounded bg-surface-container-high border border-error/60 text-error font-label text-xs cursor-pointer"
                            >
                              Decline
                            </button>
                          </div>
                        ) : (
                          <span className="font-mono text-xs text-outline">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: MERCHANT QR & GATEWAY CONFIG */}
      {activeTab === 'merchant' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Manual Merchant QR Setup (Disabled by Default) */}
          <form
            onSubmit={handleSaveMerchantConfig}
            className="p-4 rounded-md bg-surface-container border-2 border-tertiary/60 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <QrCode className="w-4 h-4 text-tertiary" aria-hidden="true" />
                <span className="font-label text-label-md text-tertiary">
                  MANUAL MERCHANT QR CONFIGURATION
                </span>
              </div>
              <span
                className={`font-mono text-[11px] px-2 py-0.5 rounded ${
                  cfgEnabled ? 'bg-success/20 text-success' : 'bg-surface-container-high text-outline'
                }`}
              >
                {cfgEnabled ? 'ENABLED' : 'DISABLED BY DEFAULT'}
              </span>
            </div>

            <p className="text-xs text-on-surface-variant">
              Manual UPI QR verification remains disabled until an eligible adult (18+) administrator configures a KYC-verified merchant account. Fixed tournament hosting fees only — no wagering or player-funded cash pools.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="flex flex-col gap-1">
                <label htmlFor="cfg-merchant-name" className="font-label text-xs text-on-surface-variant">
                  MERCHANT DISPLAY NAME
                </label>
                <input
                  id="cfg-merchant-name"
                  type="text"
                  value={cfgMerchantName}
                  onChange={(e) => setCfgMerchantName(e.target.value)}
                  placeholder="e.g. ArenaX Esports Events"
                  className="px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-sm text-on-surface"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="cfg-holder-name" className="font-label text-xs text-on-surface-variant">
                  LEGAL HOLDER (18+ / BUSINESS)
                </label>
                <input
                  id="cfg-holder-name"
                  type="text"
                  value={cfgHolderName}
                  onChange={(e) => setCfgHolderName(e.target.value)}
                  placeholder="Verified adult or business name"
                  className="px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-sm text-on-surface"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="cfg-upi-vpa" className="font-label text-xs text-on-surface-variant">
                  VERIFIED MERCHANT UPI ID
                </label>
                <input
                  id="cfg-upi-vpa"
                  type="text"
                  value={cfgUpiVpa}
                  onChange={(e) => setCfgUpiVpa(e.target.value)}
                  placeholder="e.g. arenax.events@okicici"
                  className="px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-sm font-mono text-on-surface"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="cfg-pan" className="font-label text-xs text-on-surface-variant">
                  MASKED PAN / KYC REF (INTERNAL)
                </label>
                <input
                  id="cfg-pan"
                  type="text"
                  value={cfgPanMasked}
                  onChange={(e) => setCfgPanMasked(e.target.value)}
                  placeholder="e.g. AABCA****5"
                  className="px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-sm font-mono text-on-surface"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="cfg-instructions" className="font-label text-xs text-on-surface-variant">
                PLAYER PAYMENT INSTRUCTIONS
              </label>
              <textarea
                id="cfg-instructions"
                rows={3}
                value={cfgInstructions}
                onChange={(e) => setCfgInstructions(e.target.value)}
                className="px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-xs text-on-surface"
              />
            </div>

            <div className="flex flex-col gap-2 p-3 rounded bg-surface-container-low border border-outline-variant/50 text-xs">
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfgAdult}
                  onChange={(e) => setCfgAdult(e.target.checked)}
                  className="mt-0.5 rounded border-outline-variant bg-surface-container-lowest text-volt"
                />
                <span>I confirm I am an eligible adult (18+) authorized administrator.</span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfgKyc}
                  onChange={(e) => setCfgKyc(e.target.checked)}
                  className="mt-0.5 rounded border-outline-variant bg-surface-container-lowest text-volt"
                />
                <span>Merchant bank / UPI account KYC verification is complete.</span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer font-semibold text-volt">
                <input
                  type="checkbox"
                  checked={cfgEnabled}
                  onChange={(e) => setCfgEnabled(e.target.checked)}
                  className="mt-0.5 rounded border-outline-variant bg-surface-container-lowest text-volt"
                />
                <span>Enable Manual Merchant QR Payments on Checkout</span>
              </label>
            </div>

            {cfgError && (
              <p role="alert" className="text-xs text-error bg-error/10 border border-error/40 p-2 rounded">
                {cfgError}
              </p>
            )}

            <button
              type="submit"
              disabled={busyAction === 'merchant_cfg'}
              className="self-end px-4 py-2 rounded bg-volt text-on-volt border-2 border-on-volt font-label text-label-md cursor-pointer disabled:opacity-50"
            >
              {busyAction === 'merchant_cfg' ? 'Saving...' : 'Save Merchant QR Settings'}
            </button>
          </form>

          {/* Super Admin Razorpay Hosted Gateway Config */}
          {gatewayConfig && (
            <div className="flex flex-col gap-4">
              <div className="p-4 rounded-md bg-surface-container border border-primary-container/60 flex flex-col gap-2.5">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-success" aria-hidden="true" />
                  <span className="font-label text-label-md text-tertiary">
                    ADULT / VERIFIED BUSINESS GATEWAY COMPLIANCE
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-outline">Business Entity</span>
                  <span className="text-on-surface">{gatewayConfig.businessEntityName}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-outline">Razorpay Mode</span>
                  <span className="font-mono text-volt uppercase">{gatewayConfig.mode}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-outline">Card/UPI PIN Storage</span>
                  <span className="inline-flex items-center gap-1 text-success">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Zero Storage (Hosted Only)
                  </span>
                </div>
                <p className="text-xs text-outline pt-1 border-t border-outline-variant/40">
                  Permitted fixed registration/event hosting fees only. No betting, wagering, or player-funded cash pools.
                </p>
              </div>

              <div className="p-4 rounded-md bg-surface-container border border-tertiary/50 flex flex-col gap-2">
                <span className="font-label text-label-md text-volt">
                  ACTIVE HOSTED CHECKOUT METHODS
                </span>
                {(['upi', 'qr', 'debit_card', 'credit_card', 'net_banking'] as PaymentMethod[]).map(
                  (m) => (
                    <label
                      key={m}
                      className="flex items-center justify-between p-2 rounded bg-surface-container-low border border-outline-variant/40 cursor-pointer"
                    >
                      <span className="text-sm text-on-surface">{getPaymentMethodLabel(m)}</span>
                      <input
                        type="checkbox"
                        checked={gatewayConfig.enabledMethods[m]}
                        onChange={() => toggleMethod(m)}
                        className="rounded border-outline-variant bg-surface-container-lowest text-volt"
                      />
                    </label>
                  )
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: VERIFICATION AUDIT LOGS */}
      {activeTab === 'audit' && (
        <div className="rounded-md bg-surface-container border border-outline-variant/60 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-outline-variant/50 bg-surface-container-low">
                <th className="py-2.5 px-4 font-label text-xs text-tertiary">TIMESTAMP</th>
                <th className="py-2.5 px-4 font-label text-xs text-tertiary">ACTION</th>
                <th className="py-2.5 px-4 font-label text-xs text-tertiary">REF / UTR</th>
                <th className="py-2.5 px-4 font-label text-xs text-tertiary">ACTOR</th>
                <th className="py-2.5 px-4 font-label text-xs text-tertiary">DETAILS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/30">
              {verificationLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-sm text-outline">
                    No manual payment verification audit events recorded yet.
                  </td>
                </tr>
              ) : (
                verificationLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 px-4 font-mono text-xs text-outline whitespace-nowrap">
                      {new Date(log.timestamp).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-volt">{log.action}</td>
                    <td className="py-2.5 px-4 font-mono text-xs text-tertiary">
                      {log.transactionRef}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-on-surface">
                      {log.actorName}{' '}
                      <span className="font-mono text-[10px] text-outline">({log.actorRole})</span>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-on-surface-variant">{log.details}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Refund Confirmation Modal */}
      {confirmRefund && (
        <div
          role="alertdialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80"
        >
          <div className="max-w-md w-full rounded-lg bg-surface-container border-2 border-tertiary p-5 flex flex-col gap-4">
            <h3 className="font-headline text-title-lg text-on-surface">
              {confirmRefund.decision === 'approve' ? 'Approve INR Refund?' : 'Decline Refund?'}
            </h3>
            <p className="text-sm text-on-surface-variant">
              Ref <span className="font-mono text-tertiary">{confirmRefund.tx.referenceId}</span> ·{' '}
              {confirmRefund.tx.squadName} ({formatInr(confirmRefund.tx.breakdown.totalPayableInr)}).
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmRefund(null)}
                className="px-4 py-2 rounded bg-surface-container-high text-on-surface font-label text-label-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={executeRefund}
                className="px-4 py-2 rounded bg-volt text-on-volt font-label text-label-md cursor-pointer"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Proof Inspection Lightbox */}
      {inspectProof && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Inspect manual payment proof"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80"
        >
          <div className="max-w-lg w-full rounded-lg bg-surface-container border-2 border-tertiary p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs text-tertiary">
                UTR: {inspectProof.normalizedRef} · {inspectProof.squadName}
              </span>
              <button
                type="button"
                onClick={() => setInspectProof(null)}
                className="p-1.5 rounded bg-surface-container-high text-on-surface cursor-pointer"
                aria-label="Close proof modal"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <img
              src={inspectProof.proofImageUrl}
              alt={`Proof screenshot for ${inspectProof.normalizedRef}`}
              className="w-full max-h-80 object-contain rounded bg-surface-container-lowest border border-outline-variant"
            />
            <div className="flex items-center justify-between text-xs text-on-surface-variant">
              <span>{inspectProof.tournamentTitle}</span>
              <span className="font-mono text-volt">
                Submitted: {formatInr(inspectProof.submittedAmountInr)}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectModalSub && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Reject manual payment submission"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleVerifySubmission(rejectModalSub.id, 'reject', rejectionReason);
            }}
            className="max-w-md w-full rounded-lg bg-surface-container border-2 border-error p-5 flex flex-col gap-3"
          >
            <h3 className="font-headline text-title-lg text-on-surface">
              Reject Payment Proof?
            </h3>
            <p className="text-xs text-on-surface-variant">
              UTR <span className="font-mono text-tertiary">{rejectModalSub.normalizedRef}</span> ·{' '}
              {rejectModalSub.squadName} ({formatInr(rejectModalSub.submittedAmountInr)})
            </p>
            <div className="flex flex-col gap-1">
              <label htmlFor="admin-reject-reason" className="font-label text-xs text-error">
                REJECTION REASON (SHOWN TO PLAYER)
              </label>
              <textarea
                id="admin-reject-reason"
                rows={3}
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="e.g. UTR mismatch, blurry proof screenshot, or duplicate reference."
                className="px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-sm text-on-surface"
              />
            </div>
            {rejectError && <p className="text-xs text-error">{rejectError}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectModalSub(null)}
                className="px-4 py-2 rounded bg-surface-container-high text-on-surface font-label text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyAction === rejectModalSub.id}
                className="px-4 py-2 rounded bg-error text-on-error font-label text-xs cursor-pointer disabled:opacity-50"
              >
                Confirm Rejection
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

