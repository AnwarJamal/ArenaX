import {
  CheckCircle2,
  Download,
  Lock,
  LogOut,
  Search,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  formatInr,
  GatewayConfig,
  getPaymentMethodLabel,
  PaymentMethod,
  PaymentStatus,
  PaymentTransaction,
} from '../utils/paymentLogic';
import { StatusBadge } from './PlayerPaymentDashboard';

interface AdminPaymentDashboardProps {
  open: boolean;
  onClose: () => void;
  onTransactionsUpdated: () => void;
  onGatewayConfigUpdated: (config: GatewayConfig) => void;
}

interface AdminStats {
  totalRevenueInr: number;
  completedCount: number;
  pendingCount: number;
  failedCount: number;
  refundQueueCount: number;
  refundedCount: number;
}

export function AdminPaymentDashboard({
  open,
  onClose,
  onTransactionsUpdated,
  onGatewayConfigUpdated,
}: AdminPaymentDashboardProps) {
  // Token kept strictly in React memory (never localStorage/sessionStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [requiresSetup, setRequiresSetup] = useState<boolean>(false);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [adultConfirmed, setAdultConfirmed] = useState(false);
  const [authError, setAuthError] = useState('');
  const [loading, setLoading] = useState(false);

  const [stats, setStats] = useState<AdminStats | null>(null);
  const [transactions, setTransactions] = useState<PaymentTransaction[]>([]);
  const [gatewayConfig, setGatewayConfig] = useState<GatewayConfig | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | PaymentStatus>('all');
  const [methodFilter, setMethodFilter] = useState<'all' | PaymentMethod>('all');
  const [activeTab, setActiveTab] = useState<'transactions' | 'gateway'>('transactions');
  const [actionMsg, setActionMsg] = useState('');

  const checkAdminStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/status');
      const data = await res.json();
      setRequiresSetup(Boolean(data.requiresSetup));
    } catch {
      setAuthError('Unable to reach server admin status endpoint.');
    }
  }, []);

  const loadOverview = useCallback(
    async (token: string) => {
      setLoading(true);
      try {
        const res = await fetch('/api/admin/overview', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          setAdminToken(null);
          setAuthError('Session expired. Please sign in again.');
          return;
        }
        const data = await res.json();
        setStats(data.stats);
        setTransactions(data.transactions);
        setGatewayConfig(data.gatewayConfig);
        if (data.gatewayConfig) {
          onGatewayConfigUpdated(data.gatewayConfig);
        }
      } catch {
        setAuthError('Failed to load admin payment overview.');
      } finally {
        setLoading(false);
      }
    },
    [onGatewayConfigUpdated]
  );

  useEffect(() => {
    if (open) {
      checkAdminStatus();
      if (adminToken) {
        loadOverview(adminToken);
      }
    }
  }, [open, adminToken, checkAdminStatus, loadOverview]);

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (statusFilter !== 'all' && tx.status !== statusFilter) return false;
      if (methodFilter !== 'all' && tx.method !== methodFilter) return false;
      if (!q) return true;
      return (
        tx.referenceId.toLowerCase().includes(q) ||
        tx.orderId.toLowerCase().includes(q) ||
        tx.squadName.toLowerCase().includes(q) ||
        tx.captainIgn.toLowerCase().includes(q) ||
        tx.tournamentTitle.toLowerCase().includes(q)
      );
    });
  }, [transactions, searchQuery, statusFilter, methodFilter]);

  if (!open) return null;

  const handleAdminAuth = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (!passcodeInput.trim()) {
      setAuthError('Please enter an administrator passcode.');
      return;
    }

    const endpoint = requiresSetup ? '/api/admin/bootstrap' : '/api/admin/login';
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          passcode: passcodeInput.trim(),
          adultConfirmed,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Authentication failed.');
        return;
      }
      setAdminToken(data.token);
      setPasscodeInput('');
      setRequiresSetup(false);
    } catch {
      setAuthError('Network error during administrator authentication.');
    }
  };

  const handleRefundDecision = async (txId: string, decision: 'approve' | 'reject') => {
    if (!adminToken) return;
    try {
      const res = await fetch(`/api/admin/refunds/${txId}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ decision }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionMsg(data.error || 'Refund update failed.');
        return;
      }
      setActionMsg(
        decision === 'approve' ? 'Refund approved and marked Refunded.' : 'Refund request declined.'
      );
      await loadOverview(adminToken);
      onTransactionsUpdated();
    } catch {
      setActionMsg('Unable to update refund state.');
    }
  };

  const handleToggleMethod = async (method: PaymentMethod) => {
    if (!adminToken || !gatewayConfig) return;
    const nextMethods = {
      ...gatewayConfig.enabledMethods,
      [method]: !gatewayConfig.enabledMethods[method],
    };
    try {
      const res = await fetch('/api/admin/gateway-config', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ enabledMethods: nextMethods }),
      });
      const data = await res.json();
      if (res.ok && data.gatewayConfig) {
        setGatewayConfig(data.gatewayConfig);
        onGatewayConfigUpdated(data.gatewayConfig);
        setActionMsg(`${getPaymentMethodLabel(method)} updated.`);
      } else {
        setActionMsg(data.error || 'Failed to update gateway setting.');
      }
    } catch {
      setActionMsg('Network error updating gateway config.');
    }
  };

  const handleExportCsv = async () => {
    if (!adminToken) return;
    try {
      const res = await fetch('/api/admin/export', {
        headers: { Authorization: `Bearer ${adminToken}` },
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
      setActionMsg('Transaction report exported (CSV).');
    } catch {
      setActionMsg('CSV export failed.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-dashboard-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-[#1C1512]/60 backdrop-blur-sm"
    >
      <div className="w-full max-w-6xl rounded-lg bg-surface-container border-2 border-tertiary shadow-[6px_6px_0_0] shadow-primary-container p-gutter-md sm:p-gutter-lg flex flex-col gap-gutter-md max-h-[94vh] overflow-y-auto">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant/40 pb-3">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded bg-primary-container border-2 border-volt flex items-center justify-center shadow-[2px_2px_0_0] shadow-volt">
              <ShieldCheck className="w-5 h-5 text-on-primary-container" aria-hidden="true" />
            </span>
            <div>
              <span className="font-label text-label-md text-tertiary">
                AUTHORIZED ORGANIZER PORTAL
              </span>
              <h2 id="admin-dashboard-title" className="font-headline text-headline-md text-on-surface">
                Admin Payment Dashboard
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {adminToken && (
              <button
                type="button"
                onClick={() => {
                  setAdminToken(null);
                  setStats(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-surface-container-high border border-outline-variant text-on-surface-variant hover:text-error font-label text-label-md cursor-pointer"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                Lock Portal
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close admin dashboard"
              className="p-2 rounded bg-surface-container-high text-on-surface-variant hover:text-on-surface cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Auth Gate */}
        {!adminToken ? (
          <form
            onSubmit={handleAdminAuth}
            className="max-w-md mx-auto w-full my-6 p-gutter-lg rounded-md bg-surface-container-low border-2 border-primary-container shadow-[4px_4px_0_0] shadow-tertiary flex flex-col gap-gutter-md"
          >
            <div className="flex items-center gap-2">
              <Lock className="w-5 h-5 text-volt" aria-hidden="true" />
              <h3 className="font-headline text-title-lg text-on-surface">
                {requiresSetup
                  ? 'First-Run Admin Account Setup'
                  : 'Administrator Sign In'}
              </h3>
            </div>

            <p className="font-body text-body-md text-on-surface-variant">
              {requiresSetup
                ? 'Set an organizer passcode to protect revenue, refunds, and Razorpay gateway settings. Requires an eligible adult (18+) or verified business account.'
                : 'Enter your ArenaX administrator passcode to access financial reports, refunds, and gateway controls.'}
            </p>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="admin-passcode" className="font-label text-label-md text-on-surface-variant">
                {requiresSetup ? 'CREATE ADMIN PASSCODE (MIN 6 CHARS)' : 'ADMIN PASSCODE'}
              </label>
              <input
                id="admin-passcode"
                type="password"
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                placeholder="Enter passcode"
                className="w-full px-3 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface focus:outline-none focus:border-tertiary"
              />
            </div>

            {requiresSetup && (
              <label className="flex items-start gap-2.5 text-body-md text-on-surface-variant cursor-pointer">
                <input
                  type="checkbox"
                  checked={adultConfirmed}
                  onChange={(e) => setAdultConfirmed(e.target.checked)}
                  className="mt-1 rounded border-outline-variant bg-surface-container-lowest text-primary-container"
                />
                <span>
                  I confirm I am an eligible adult (18+) or authorized verified business account representative managing ArenaX payments.
                </span>
              </label>
            )}

            {authError && (
              <p role="alert" className="font-body text-body-md text-error">
                {authError}
              </p>
            )}

            <button
              type="submit"
              className="w-full py-2.5 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[3px_3px_0_0] shadow-magenta font-label text-label-lg cursor-pointer"
            >
              {requiresSetup ? 'Claim Admin Access & Continue' : 'Unlock Admin Dashboard'}
            </button>
          </form>
        ) : (
          <>
            {/* KPI Strip */}
            {stats && (
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                <div className="p-3.5 rounded bg-surface-container-low border border-volt/60">
                  <span className="block font-label text-label-md text-outline">TOTAL REVENUE</span>
                  <span className="font-mono text-headline-md text-volt tabular-nums">
                    {formatInr(stats.totalRevenueInr)}
                  </span>
                </div>
                <div className="p-3.5 rounded bg-surface-container-low border border-success/60">
                  <span className="block font-label text-label-md text-outline">COMPLETED</span>
                  <span className="font-mono text-headline-md text-success tabular-nums">
                    {stats.completedCount}
                  </span>
                </div>
                <div className="p-3.5 rounded bg-surface-container-low border border-warning/60">
                  <span className="block font-label text-label-md text-outline">PENDING</span>
                  <span className="font-mono text-headline-md text-warning tabular-nums">
                    {stats.pendingCount}
                  </span>
                </div>
                <div className="p-3.5 rounded bg-surface-container-low border border-error/60">
                  <span className="block font-label text-label-md text-outline">FAILED / CANCEL</span>
                  <span className="font-mono text-headline-md text-error tabular-nums">
                    {stats.failedCount}
                  </span>
                </div>
                <div className="p-3.5 rounded bg-surface-container-low border border-tertiary/60 col-span-2 md:col-span-1">
                  <span className="block font-label text-label-md text-outline">REFUND QUEUE</span>
                  <span className="font-mono text-headline-md text-tertiary tabular-nums">
                    {stats.refundQueueCount}
                  </span>
                </div>
              </div>
            )}

            {/* Admin Sub-tabs & Action Message */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex p-1 rounded bg-surface-container-low border border-outline-variant/50 gap-1">
                <button
                  type="button"
                  onClick={() => setActiveTab('transactions')}
                  className={`px-3.5 py-1.5 rounded font-label text-label-md cursor-pointer ${
                    activeTab === 'transactions'
                      ? 'bg-volt text-on-volt'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  Transactions &amp; Refunds
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('gateway')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded font-label text-label-md cursor-pointer ${
                    activeTab === 'gateway'
                      ? 'bg-volt text-on-volt'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  <Settings className="w-3.5 h-3.5" aria-hidden="true" />
                  Gateway Config
                </button>
              </div>

              <div className="flex items-center gap-2">
                {actionMsg && (
                  <span className="font-mono text-mono-sm text-success">{actionMsg}</span>
                )}
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-primary-container text-on-primary-container border border-tertiary font-label text-label-md cursor-pointer"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  Export CSV Report
                </button>
              </div>
            </div>

            {activeTab === 'transactions' && (
              <>
                {/* Search & Filters */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="relative sm:col-span-1">
                    <Search
                      className="w-4 h-4 text-outline absolute left-3 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      aria-label="Search transactions"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search Ref ID, squad, tournament..."
                      className="w-full pl-9 pr-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-on-surface text-sm focus:outline-none focus:border-tertiary"
                    />
                  </div>
                  <select
                    aria-label="Filter by payment status"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as 'all' | PaymentStatus)}
                    className="px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-on-surface text-sm"
                  >
                    <option value="all">All Statuses</option>
                    <option value="success">Verified &amp; Confirmed</option>
                    <option value="pending">Pending Verification</option>
                    <option value="failed">Failed</option>
                    <option value="cancelled">Cancelled</option>
                    <option value="refund_requested">Refund Requested</option>
                    <option value="refunded">Refunded</option>
                  </select>
                  <select
                    aria-label="Filter by payment method"
                    value={methodFilter}
                    onChange={(e) => setMethodFilter(e.target.value as 'all' | PaymentMethod)}
                    className="px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-on-surface text-sm"
                  >
                    <option value="all">All Payment Methods</option>
                    <option value="upi">UPI</option>
                    <option value="qr">UPI QR Code</option>
                    <option value="debit_card">Debit Card</option>
                    <option value="credit_card">Credit Card</option>
                    <option value="net_banking">Net Banking</option>
                  </select>
                </div>

                {/* Transactions Table */}
                <div className="rounded bg-surface-container-low border border-outline-variant/50 overflow-x-auto">
                  {loading ? (
                    <div className="p-6 text-center font-mono text-mono-sm text-outline">
                      Loading verified ledger...
                    </div>
                  ) : filteredTransactions.length === 0 ? (
                    <div className="p-6 text-center font-body text-body-md text-on-surface-variant">
                      No transactions match your search criteria.
                    </div>
                  ) : (
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-outline-variant/40 bg-surface-container-lowest">
                          <th className="py-2.5 px-3 font-label text-label-md text-tertiary">REF ID</th>
                          <th className="py-2.5 px-3 font-label text-label-md text-tertiary">SQUAD / PLAYER</th>
                          <th className="py-2.5 px-3 font-label text-label-md text-tertiary">TOURNAMENT</th>
                          <th className="py-2.5 px-3 font-label text-label-md text-tertiary">METHOD</th>
                          <th className="py-2.5 px-3 font-label text-label-md text-tertiary text-right">AMOUNT</th>
                          <th className="py-2.5 px-3 font-label text-label-md text-tertiary">STATUS</th>
                          <th className="py-2.5 px-3 font-label text-label-md text-tertiary text-right">REFUND ACTION</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-outline-variant/30">
                        {filteredTransactions.map((tx) => (
                          <tr key={tx.id} className="hover:bg-surface-container/60">
                            <td className="py-2.5 px-3 font-mono text-mono-sm text-tertiary">
                              {tx.referenceId}
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="text-sm font-semibold text-on-surface">
                                {tx.squadName}
                              </div>
                              <div className="font-mono text-[11px] text-outline">
                                {tx.captainIgn} · {tx.playerUid}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-sm text-on-surface-variant">
                              {tx.tournamentTitle}
                            </td>
                            <td className="py-2.5 px-3 text-xs font-label text-on-surface-variant">
                              {getPaymentMethodLabel(tx.method)}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-mono-sm text-volt text-right tabular-nums">
                              {formatInr(tx.breakdown.totalPayableInr)}
                            </td>
                            <td className="py-2.5 px-3">
                              <StatusBadge status={tx.status} />
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              {tx.status === 'refund_requested' ? (
                                <div className="inline-flex gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleRefundDecision(tx.id, 'approve')}
                                    className="px-2.5 py-1 rounded bg-success text-on-success font-label text-label-md cursor-pointer"
                                  >
                                    Approve Refund
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRefundDecision(tx.id, 'reject')}
                                    className="px-2.5 py-1 rounded bg-surface-container border border-error/60 text-error font-label text-label-md cursor-pointer"
                                  >
                                    Decline
                                  </button>
                                </div>
                              ) : (
                                <span className="font-mono text-[11px] text-outline">—</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </>
            )}

            {activeTab === 'gateway' && gatewayConfig && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                <div className="p-4 rounded bg-surface-container-low border border-primary-container/60 flex flex-col gap-3">
                  <span className="font-label text-label-md text-tertiary">
                    RAZORPAY HOSTED CHECKOUT CONFIGURATION
                  </span>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-on-surface-variant">Gateway Provider</span>
                    <span className="font-title text-on-surface">{gatewayConfig.provider}</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-on-surface-variant">Environment Mode</span>
                    <span className="font-mono text-volt uppercase">{gatewayConfig.mode}</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-on-surface-variant">Credential Storage</span>
                    <span className="inline-flex items-center gap-1 text-success font-label text-label-md">
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      Hosted Only (Zero Card/PIN Storage)
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-on-surface-variant">Verified Business Entity</span>
                    <span className="text-on-surface">{gatewayConfig.businessEntityName}</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-on-surface-variant">GSTIN / Adult Attestation</span>
                    <span className="font-mono text-tertiary">
                      {gatewayConfig.gstinMasked} · Verified 18+
                    </span>
                  </div>
                </div>

                <div className="p-4 rounded bg-surface-container-low border border-tertiary/60 flex flex-col gap-3">
                  <span className="font-label text-label-md text-volt">
                    ACTIVE CHECKOUT PAYMENT METHODS
                  </span>
                  <div className="flex flex-col gap-2">
                    {(
                      ['upi', 'qr', 'debit_card', 'credit_card', 'net_banking'] as PaymentMethod[]
                    ).map((m) => (
                      <label
                        key={m}
                        className="flex items-center justify-between p-2 rounded bg-surface-container border border-outline-variant/40 cursor-pointer"
                      >
                        <span className="font-label text-label-md text-on-surface">
                          {getPaymentMethodLabel(m)}
                        </span>
                        <input
                          type="checkbox"
                          checked={gatewayConfig.enabledMethods[m]}
                          onChange={() => handleToggleMethod(m)}
                          className="rounded border-outline-variant bg-surface-container-lowest text-volt focus:ring-volt"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
