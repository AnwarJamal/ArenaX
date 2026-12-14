import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FlaskConical,
  History,
  Lock,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  decideSandboxRequestInFirestore,
  syncSandboxSettingsToFirestore,
} from '../../firebase';
import {
  computeSandboxAdminStats,
  createDefaultSandboxSettings,
  filterSandboxRequests,
  SANDBOX_VIRTUAL_CURRENCY_NOTICE,
  SandboxAdminStats,
  SandboxAuditLogEntry,
  SandboxPaymentSettings,
  SandboxRequestKind,
  SandboxRequestStatus,
  SandboxTransactionRequest,
  SandboxWalletAccount,
} from '../../utils/sandboxWalletLogic';

interface AdminPaymentsSectionProps {
  token: string;
  onRefresh: () => Promise<void>;
  onFeedback: (msg: string) => void;
}

type AdminPaymentsTab = 'deposits' | 'withdrawals' | 'history' | 'settings';

interface PendingDecisionModal {
  request: SandboxTransactionRequest;
  action: 'approve' | 'reject' | 'cancel';
  playerBalance: number;
}

function SandboxStatusPill({ status }: { status: SandboxRequestStatus }) {
  switch (status) {
    case 'approved':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-success/15 border border-success/40 font-mono text-[11px] uppercase text-success whitespace-nowrap">
          <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
          Approved
        </span>
      );
    case 'rejected':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-error/15 border border-error/40 font-mono text-[11px] uppercase text-error whitespace-nowrap">
          <XCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
          Rejected
        </span>
      );
    case 'cancelled':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-surface-container-low border border-outline-variant font-mono text-[11px] uppercase text-outline whitespace-nowrap">
          <XCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
          Cancelled
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-warning/15 border border-warning/40 font-mono text-[11px] uppercase text-warning whitespace-nowrap">
          <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
          Pending
        </span>
      );
  }
}

export function AdminPaymentsSection({
  token,
  onRefresh,
  onFeedback,
}: AdminPaymentsSectionProps) {
  const [activeTab, setActiveTab] = useState<AdminPaymentsTab>('deposits');
  const [allRequests, setAllRequests] = useState<SandboxTransactionRequest[]>([]);
  const [wallets, setWallets] = useState<SandboxWalletAccount[]>([]);
  const [auditLogs, setAuditLogs] = useState<SandboxAuditLogEntry[]>([]);
  const [stats, setStats] = useState<SandboxAdminStats>(() => computeSandboxAdminStats([]));
  const [settings, setSettings] = useState<SandboxPaymentSettings>(() =>
    createDefaultSandboxSettings()
  );

  // Filters
  const [depositSearch, setDepositSearch] = useState('');
  const [depositStatusFilter, setDepositStatusFilter] = useState<'all' | SandboxRequestStatus>('all');
  const [withdrawalSearch, setWithdrawalSearch] = useState('');
  const [withdrawalStatusFilter, setWithdrawalStatusFilter] = useState<'all' | SandboxRequestStatus>('all');

  const [historySearch, setHistorySearch] = useState('');
  const [historyKindFilter, setHistoryKindFilter] = useState<'all' | SandboxRequestKind>('all');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<'all' | SandboxRequestStatus>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Settings form state
  const [depositsEnabled, setDepositsEnabled] = useState(true);
  const [withdrawalsEnabled, setWithdrawalsEnabled] = useState(true);
  const [preventDuplicateWithdrawals, setPreventDuplicateWithdrawals] = useState(true);
  const [minDepositCredits, setMinDepositCredits] = useState(50);
  const [maxDepositCredits, setMaxDepositCredits] = useState(10000);
  const [minWithdrawalCredits, setMinWithdrawalCredits] = useState(50);
  const [maxWithdrawalCredits, setMaxWithdrawalCredits] = useState(10000);
  const [depositRewardBonusPercent, setDepositRewardBonusPercent] = useState(5);

  // Modals & busy states
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [inspectScreenshot, setInspectScreenshot] = useState<SandboxTransactionRequest | null>(null);
  const [decisionModal, setDecisionModal] = useState<PendingDecisionModal | null>(null);
  const [decisionRemark, setDecisionRemark] = useState('');
  const [decisionError, setDecisionError] = useState('');

  const fetchSandboxPayments = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/sandbox/payments', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setErrorMsg(errData.error || 'Unable to load sandbox payment & withdrawal requests.');
        return;
      }
      const data = (await res.json()) as {
        allRequests?: SandboxTransactionRequest[];
        stats?: SandboxAdminStats;
        settings?: SandboxPaymentSettings;
        auditLogs?: SandboxAuditLogEntry[];
        wallets?: SandboxWalletAccount[];
      };
      if (Array.isArray(data.allRequests)) {
        setAllRequests(data.allRequests);
        setStats(data.stats || computeSandboxAdminStats(data.allRequests));
      }
      if (Array.isArray(data.wallets)) setWallets(data.wallets);
      if (Array.isArray(data.auditLogs)) setAuditLogs(data.auditLogs);
      if (data.settings) {
        setSettings(data.settings);
        setDepositsEnabled(data.settings.depositsEnabled);
        setWithdrawalsEnabled(data.settings.withdrawalsEnabled);
        setPreventDuplicateWithdrawals(data.settings.preventDuplicatePendingWithdrawals);
        setMinDepositCredits(data.settings.minDepositCredits);
        setMaxDepositCredits(data.settings.maxDepositCredits);
        setMinWithdrawalCredits(data.settings.minWithdrawalCredits);
        setMaxWithdrawalCredits(data.settings.maxWithdrawalCredits);
        setDepositRewardBonusPercent(data.settings.depositRewardBonusPercent);
      }
      setErrorMsg('');
    } catch {
      setErrorMsg('Network error loading Sandbox Payments console.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void fetchSandboxPayments();
  }, [fetchSandboxPayments]);

  const walletByUid = useMemo(() => {
    const map = new Map<string, SandboxWalletAccount>();
    wallets.forEach((w) => map.set(w.uid, w));
    return map;
  }, [wallets]);

  const depositRequests = useMemo(
    () =>
      filterSandboxRequests(allRequests, {
        kind: 'deposit',
        status: depositStatusFilter,
        search: depositSearch,
      }),
    [allRequests, depositStatusFilter, depositSearch]
  );

  const withdrawalRequests = useMemo(
    () =>
      filterSandboxRequests(allRequests, {
        kind: 'withdrawal',
        status: withdrawalStatusFilter,
        search: withdrawalSearch,
      }),
    [allRequests, withdrawalStatusFilter, withdrawalSearch]
  );

  const historyRequests = useMemo(
    () =>
      filterSandboxRequests(allRequests, {
        kind: historyKindFilter,
        status: historyStatusFilter,
        search: historySearch,
        dateFrom,
        dateTo,
      }),
    [allRequests, historyKindFilter, historyStatusFilter, historySearch, dateFrom, dateTo]
  );

  const handleSimulate = async (kind: SandboxRequestKind) => {
    setBusyAction(`sim_${kind}`);
    setErrorMsg('');
    try {
      const res = await fetch('/api/admin/sandbox/requests/simulate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ kind }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || `Unable to simulate ${kind} request.`);
        return;
      }
      onFeedback(
        kind === 'deposit'
          ? `Simulated deposit ${data.request.txId} (+${data.request.amount} demo credits) queued.`
          : `Simulated withdrawal ${data.request.txId} (${data.request.amount} demo credits) queued.`
      );
      setActiveTab(kind === 'deposit' ? 'deposits' : 'withdrawals');
      await fetchSandboxPayments();
      await onRefresh();
    } catch {
      setErrorMsg('Network error generating simulated request.');
    } finally {
      setBusyAction(null);
    }
  };

  const openDecisionDialog = (
    request: SandboxTransactionRequest,
    action: 'approve' | 'reject' | 'cancel'
  ) => {
    const playerWallet = walletByUid.get(request.userUid);
    setDecisionModal({
      request,
      action,
      playerBalance: playerWallet?.demoBalance ?? request.balanceBefore ?? 0,
    });
    setDecisionRemark('');
    setDecisionError('');
  };

  const executeDecision = async (e: FormEvent) => {
    e.preventDefault();
    if (!decisionModal) return;
    if (decisionModal.action === 'reject' && decisionRemark.trim().length < 4) {
      setDecisionError('Enter a clear rejection reason (at least 4 characters).');
      return;
    }

    setBusyAction(decisionModal.request.id);
    setDecisionError('');
    try {
      const res = await fetch(`/api/admin/sandbox/requests/${decisionModal.request.id}/decision`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: decisionModal.action,
          remark: decisionRemark.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDecisionError(data.error || 'Unable to process request decision.');
        return;
      }

      if (data.request && data.wallet) {
        void decideSandboxRequestInFirestore({
          updatedRequest: data.request,
          nextDemoBalance: data.wallet.demoBalance,
          nextDemoRewardsBalance: data.wallet.demoRewardsBalance,
        }).catch(() => undefined);
      }

      const verb =
        decisionModal.action === 'approve'
          ? 'Approved'
          : decisionModal.action === 'reject'
          ? 'Rejected'
          : 'Cancelled';
      onFeedback(`${verb} ${decisionModal.request.txId} (${decisionModal.request.userName}).`);
      setDecisionModal(null);
      setDecisionRemark('');
      await fetchSandboxPayments();
      await onRefresh();
    } catch {
      setDecisionError('Network error saving decision.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setBusyAction('save_settings');
    setErrorMsg('');
    try {
      const res = await fetch('/api/admin/sandbox/settings', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          depositsEnabled,
          withdrawalsEnabled,
          preventDuplicatePendingWithdrawals: preventDuplicateWithdrawals,
          minDepositCredits: Number(minDepositCredits),
          maxDepositCredits: Number(maxDepositCredits),
          minWithdrawalCredits: Number(minWithdrawalCredits),
          maxWithdrawalCredits: Number(maxWithdrawalCredits),
          depositRewardBonusPercent: Number(depositRewardBonusPercent),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Unable to save sandbox settings.');
        return;
      }
      if (data.settings) {
        setSettings(data.settings);
        void syncSandboxSettingsToFirestore(data.settings).catch(() => undefined);
      }
      onFeedback('Sandbox payment & withdrawal settings saved.');
      await fetchSandboxPayments();
    } catch {
      setErrorMsg('Network error updating sandbox settings.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportCsv = async () => {
    const params = new URLSearchParams();
    params.set('kind', historyKindFilter);
    params.set('status', historyStatusFilter);
    if (historySearch.trim()) params.set('search', historySearch.trim());
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);

    const res = await fetch(`/api/admin/sandbox/export?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      setErrorMsg('Unable to export CSV report.');
      return;
    }
    const csv = await res.text();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `arenax-sandbox-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onFeedback(`Exported ${historyRequests.length} simulated transaction rows to CSV.`);
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Sandbox Safety Header */}
      <div className="p-4 rounded-lg bg-surface-container-lowest border border-tertiary/40 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="w-9 h-9 rounded-md bg-tertiary/15 border border-tertiary/40 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5 text-tertiary" aria-hidden="true" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold uppercase text-tertiary">
                SANDBOX MODE ACTIVE
              </span>
              <span className="px-2 py-0.5 rounded bg-success/15 border border-success/40 font-mono text-[10px] text-success">
                REAL MONEY DISABLED
              </span>
            </div>
            <p className="text-xs text-on-surface-variant mt-0.5">{SANDBOX_VIRTUAL_CURRENCY_NOTICE}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleSimulate('deposit')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-surface-container border border-volt/50 text-volt hover:bg-volt/10 text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
            Simulate Deposit
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleSimulate('withdrawal')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-surface-container border border-tertiary/50 text-tertiary hover:bg-tertiary/10 text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
            Simulate Withdrawal
          </button>
        </div>
      </div>

      {/* Simulated Transaction Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="p-3.5 rounded-lg bg-surface-container-lowest border border-warning/40">
          <span className="block text-[11px] font-mono text-outline">PENDING DEPOSITS</span>
          <span className="font-headline text-2xl text-warning tabular-nums">
            {stats.pendingDeposits}
          </span>
        </div>
        <div className="p-3.5 rounded-lg bg-surface-container-lowest border border-tertiary/40">
          <span className="block text-[11px] font-mono text-outline">PENDING WITHDRAWALS</span>
          <span className="font-headline text-2xl text-tertiary tabular-nums">
            {stats.pendingWithdrawals}
          </span>
        </div>
        <div className="p-3.5 rounded-lg bg-surface-container-lowest border border-volt/40">
          <span className="block text-[11px] font-mono text-outline">APPROVED DEPOSITS</span>
          <span className="font-headline text-2xl text-volt tabular-nums">
            {stats.approvedDepositsVolume.toLocaleString('en-IN')}
          </span>
          <span className="block text-[10px] font-mono text-outline">Demo Credits</span>
        </div>
        <div className="p-3.5 rounded-lg bg-surface-container-lowest border border-success/40">
          <span className="block text-[11px] font-mono text-outline">APPROVED WITHDRAWALS</span>
          <span className="font-headline text-2xl text-success tabular-nums">
            {stats.approvedWithdrawalsVolume.toLocaleString('en-IN')}
          </span>
          <span className="block text-[10px] font-mono text-outline">Demo Credits</span>
        </div>
        <div className="p-3.5 rounded-lg bg-surface-container-lowest border border-outline-variant/60 col-span-2 lg:col-span-1">
          <span className="block text-[11px] font-mono text-outline">REJECTED / CANCELLED</span>
          <span className="font-headline text-2xl text-on-surface tabular-nums">
            {stats.rejectedCount + stats.cancelledCount}
          </span>
        </div>
      </div>

      {/* 4-Tab Bar */}
      <div
        role="tablist"
        aria-label="Admin payments and requests sections"
        className="flex flex-wrap items-center gap-2 border-b border-outline-variant/60 pb-3"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'deposits'}
          onClick={() => setActiveTab('deposits')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold border cursor-pointer ${
            activeTab === 'deposits'
              ? 'bg-volt/15 text-volt border-volt/60'
              : 'bg-surface-container-lowest text-on-surface-variant border-outline-variant/60 hover:border-outline'
          }`}
        >
          <ArrowDownLeft className="w-4 h-4" aria-hidden="true" />
          Payment Requests
          {stats.pendingDeposits > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-warning text-on-warning font-mono text-[10px]">
              {stats.pendingDeposits}
            </span>
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'withdrawals'}
          onClick={() => setActiveTab('withdrawals')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold border cursor-pointer ${
            activeTab === 'withdrawals'
              ? 'bg-tertiary/15 text-tertiary border-tertiary/60'
              : 'bg-surface-container-lowest text-on-surface-variant border-outline-variant/60 hover:border-outline'
          }`}
        >
          <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
          Withdrawal Requests
          {stats.pendingWithdrawals > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-warning text-on-warning font-mono text-[10px]">
              {stats.pendingWithdrawals}
            </span>
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'history'}
          onClick={() => setActiveTab('history')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold border cursor-pointer ${
            activeTab === 'history'
              ? 'bg-volt/15 text-volt border-volt/60'
              : 'bg-surface-container-lowest text-on-surface-variant border-outline-variant/60 hover:border-outline'
          }`}
        >
          <History className="w-4 h-4" aria-hidden="true" />
          Transaction History ({allRequests.length})
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'settings'}
          onClick={() => setActiveTab('settings')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold border cursor-pointer ${
            activeTab === 'settings'
              ? 'bg-volt/15 text-volt border-volt/60'
              : 'bg-surface-container-lowest text-on-surface-variant border-outline-variant/60 hover:border-outline'
          }`}
        >
          <Settings className="w-4 h-4" aria-hidden="true" />
          Settings
        </button>
      </div>

      {errorMsg && (
        <p role="alert" className="p-3 rounded-md bg-error/15 border border-error/50 text-xs text-error">
          {errorMsg}
        </p>
      )}

      {loading ? (
        <div className="p-10 rounded-lg bg-surface-container-lowest border border-outline-variant/60 text-center text-sm text-outline">
          Loading Sandbox Payment &amp; Withdrawal queue...
        </div>
      ) : (
        <>
          {/* TAB 1: PAYMENT REQUESTS (DEPOSITS) */}
          {activeTab === 'deposits' && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[220px] max-w-sm">
                  <Search
                    className="w-4 h-4 text-outline absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    aria-label="Search deposit requests"
                    value={depositSearch}
                    onChange={(e) => setDepositSearch(e.target.value)}
                    placeholder="Search TX ID, sample ref, player..."
                    className="w-full pl-9 pr-3 py-2 rounded-md bg-surface-container-lowest border border-outline-variant text-xs text-on-surface"
                  />
                </div>
                <select
                  aria-label="Filter deposit request status"
                  value={depositStatusFilter}
                  onChange={(e) =>
                    setDepositStatusFilter(e.target.value as 'all' | SandboxRequestStatus)
                  }
                  className="px-3 py-2 rounded-md bg-surface-container-lowest border border-outline-variant text-xs text-on-surface"
                >
                  <option value="all">All Statuses</option>
                  <option value="pending">Pending</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>

              {depositRequests.length === 0 ? (
                <div className="p-8 rounded-lg bg-surface-container-lowest border border-outline-variant/60 text-center flex flex-col items-center gap-2">
                  <Wallet className="w-7 h-7 text-volt" aria-hidden="true" />
                  <p className="font-headline text-base text-on-surface">No Deposit Requests Found</p>
                  <p className="text-xs text-outline max-w-md">
                    Players can submit test deposit requests from the Wallet section, or you can click &ldquo;Simulate Deposit&rdquo; above to queue one immediately.
                  </p>
                </div>
              ) : (
                <div className="rounded-lg bg-surface-container-lowest border border-outline-variant/60 overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-outline-variant/60 bg-surface-container-low">
                        <th className="py-2.5 px-4 font-mono text-tertiary">TX ID &amp; TIME</th>
                        <th className="py-2.5 px-4 font-mono text-tertiary">PLAYER</th>
                        <th className="py-2.5 px-4 font-mono text-tertiary">SAMPLE REF</th>
                        <th className="py-2.5 px-4 font-mono text-tertiary text-right">TEST CREDITS</th>
                        <th className="py-2.5 px-4 font-mono text-tertiary">DUMMY PROOF</th>
                        <th className="py-2.5 px-4 font-mono text-tertiary">STATUS</th>
                        <th className="py-2.5 px-4 font-mono text-tertiary text-right">ACTIONS</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/40">
                      {depositRequests.map((req) => (
                        <tr key={req.id} className="hover:bg-surface-container-low/70">
                          <td className="py-3 px-4 align-top">
                            <div className="font-mono text-volt font-semibold">{req.txId}</div>
                            <div className="font-mono text-[11px] text-outline">
                              {new Date(req.createdAt).toLocaleString('en-IN')}
                            </div>
                          </td>
                          <td className="py-3 px-4 align-top">
                            <div className="font-semibold text-on-surface">{req.userName}</div>
                            <div className="font-mono text-[11px] text-outline">{req.userEmail}</div>
                          </td>
                          <td className="py-3 px-4 align-top font-mono text-tertiary">
                            {req.reference}
                          </td>
                          <td className="py-3 px-4 align-top text-right font-mono text-volt font-semibold tabular-nums">
                            +{req.amount.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 px-4 align-top">
                            {req.screenshotUrl ? (
                              <button
                                type="button"
                                onClick={() => setInspectScreenshot(req)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-surface-container border border-outline-variant hover:border-tertiary text-tertiary cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                View Slip
                              </button>
                            ) : (
                              <span className="text-outline">None</span>
                            )}
                          </td>
                          <td className="py-3 px-4 align-top">
                            <SandboxStatusPill status={req.status} />
                            {req.adminRemark && (
                              <p className="text-[11px] text-outline mt-1 max-w-xs">
                                {req.adminRemark}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-4 align-top text-right">
                            {req.status === 'pending' ? (
                              <div className="inline-flex flex-wrap justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openDecisionDialog(req, 'approve')}
                                  className="px-2.5 py-1 rounded bg-success text-on-success font-semibold cursor-pointer"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openDecisionDialog(req, 'reject')}
                                  className="px-2.5 py-1 rounded bg-surface-container border border-error/50 text-error font-semibold cursor-pointer"
                                >
                                  Reject
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openDecisionDialog(req, 'cancel')}
                                  className="px-2.5 py-1 rounded bg-surface-container border border-outline-variant text-on-surface-variant font-semibold cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <span className="font-mono text-[11px] text-outline">
                                {req.reviewedBy || 'Reviewed'}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: WITHDRAWAL REQUESTS */}
          {activeTab === 'withdrawals' && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[220px] max-w-sm">
                  <Search
                    className="w-4 h-4 text-outline absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    aria-label="Search withdrawal requests"
                    value={withdrawalSearch}
                    onChange={(e) => setWithdrawalSearch(e.target.value)}
                    placeholder="Search Request ID, player, note..."
                    className="w-full pl-9 pr-3 py-2 rounded-md bg-surface-container-lowest border border-outline-variant text-xs text-on-surface"
                  />
                </div>
                <select
                  aria-label="Filter withdrawal status"
                  value={withdrawalStatusFilter}
                  onChange={(e) =>
                    setWithdrawalStatusFilter(e.target.value as 'all' | SandboxRequestStatus)
                  }
                  className="px-3 py-2 rounded-md bg-surface-container-lowest border border-outline-variant text-xs text-on-surface"
                >
                  <option value="all">All Statuses</option>
                  <option value="pending">Pending</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>

              {withdrawalRequests.length === 0 ? (
                <div className="p-8 rounded-lg bg-surface-container-lowest border border-outline-variant/60 text-center flex flex-col items-center gap-2">
                  <ArrowUpRight className="w-7 h-7 text-tertiary" aria-hidden="true" />
                  <p className="font-headline text-base text-on-surface">No Withdrawal Requests Found</p>
                  <p className="text-xs text-outline max-w-md">
                    Simulated test credit withdrawal requests appear here for admin review. Click &ldquo;Simulate Withdrawal&rdquo; above to test this workflow.
                  </p>
                </div>
              ) : (
                <div className="rounded-lg bg-surface-container-lowest border border-outline-variant/60 overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-outline-variant/60 bg-surface-container-low">
                        <th className="py-2.5 px-4 font-mono text-tertiary">REQUEST ID &amp; DATE</th>
                        <th className="py-2.5 px-4 font-mono text-tertiary">PLAYER &amp; DEMO BAL</th>
                        <th className="py-2.5 px-4 font-mono text-tertiary">NOTE</th>
                        <th className="py-2.5 px-4 font-mono text-tertiary text-right">REQUESTED</th>
                        <th className="py-2.5 px-4 font-mono text-tertiary">STATUS &amp; REMARKS</th>
                        <th className="py-2.5 px-4 font-mono text-tertiary text-right">ACTIONS</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/40">
                      {withdrawalRequests.map((req) => {
                        const playerWallet = walletByUid.get(req.userUid);
                        const currentDemoBal = playerWallet?.demoBalance ?? req.balanceBefore ?? 0;
                        const exceedsBalance =
                          req.status === 'pending' && req.amount > currentDemoBal;

                        return (
                          <tr key={req.id} className="hover:bg-surface-container-low/70">
                            <td className="py-3 px-4 align-top">
                              <div className="font-mono text-tertiary font-semibold">{req.txId}</div>
                              <div className="font-mono text-[11px] text-outline">
                                {new Date(req.createdAt).toLocaleString('en-IN')}
                              </div>
                            </td>
                            <td className="py-3 px-4 align-top">
                              <div className="font-semibold text-on-surface">{req.userName}</div>
                              <div className="font-mono text-[11px] text-outline">
                                {req.userEmail}
                              </div>
                              <div className="font-mono text-[11px] text-volt mt-0.5 tabular-nums">
                                Available: {currentDemoBal.toLocaleString('en-IN')} Credits
                              </div>
                            </td>
                            <td className="py-3 px-4 align-top text-on-surface-variant max-w-xs">
                              {req.note || 'Sandbox test withdrawal'}
                              {exceedsBalance && (
                                <span className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-error/15 border border-error/40 text-[10px] font-mono text-error">
                                  <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                                  Exceeds Available Balance
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 align-top text-right font-mono text-tertiary font-semibold tabular-nums">
                              -{req.amount.toLocaleString('en-IN')}
                            </td>
                            <td className="py-3 px-4 align-top">
                              <SandboxStatusPill status={req.status} />
                              {req.adminRemark && (
                                <p className="text-[11px] text-outline mt-1 max-w-xs">
                                  {req.adminRemark}
                                </p>
                              )}
                            </td>
                            <td className="py-3 px-4 align-top text-right">
                              {req.status === 'pending' ? (
                                <div className="inline-flex flex-wrap justify-end gap-1.5">
                                  <button
                                    type="button"
                                    disabled={exceedsBalance}
                                    onClick={() => openDecisionDialog(req, 'approve')}
                                    title={
                                      exceedsBalance
                                        ? 'Blocked: exceeds available demo balance'
                                        : 'Approve simulated withdrawal'
                                    }
                                    className="px-2.5 py-1 rounded bg-success text-on-success font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                  >
                                    Approve
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openDecisionDialog(req, 'reject')}
                                    className="px-2.5 py-1 rounded bg-surface-container border border-error/50 text-error font-semibold cursor-pointer"
                                  >
                                    Reject
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openDecisionDialog(req, 'cancel')}
                                    className="px-2.5 py-1 rounded bg-surface-container border border-outline-variant text-on-surface-variant font-semibold cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <span className="font-mono text-[11px] text-outline">
                                  {req.reviewedBy || 'Reviewed'}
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

          {/* TAB 3: TRANSACTION HISTORY + CSV EXPORT + AUDIT LOGS */}
          {activeTab === 'history' && (
            <div className="flex flex-col gap-5">
              <div className="p-4 rounded-lg bg-surface-container-lowest border border-outline-variant/60 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end">
                <div className="lg:col-span-2 flex flex-col gap-1">
                  <label htmlFor="sbx-hist-search" className="text-[11px] font-mono text-outline">
                    SEARCH TRANSACTIONS
                  </label>
                  <input
                    id="sbx-hist-search"
                    type="search"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="TX ID, player, ref, remark..."
                    className="px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant text-xs text-on-surface"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="sbx-hist-type" className="text-[11px] font-mono text-outline">
                    TYPE
                  </label>
                  <select
                    id="sbx-hist-type"
                    value={historyKindFilter}
                    onChange={(e) =>
                      setHistoryKindFilter(e.target.value as 'all' | SandboxRequestKind)
                    }
                    className="px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant text-xs text-on-surface"
                  >
                    <option value="all">All Types</option>
                    <option value="deposit">Deposits</option>
                    <option value="withdrawal">Withdrawals</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="sbx-hist-status" className="text-[11px] font-mono text-outline">
                    STATUS
                  </label>
                  <select
                    id="sbx-hist-status"
                    value={historyStatusFilter}
                    onChange={(e) =>
                      setHistoryStatusFilter(e.target.value as 'all' | SandboxRequestStatus)
                    }
                    className="px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant text-xs text-on-surface"
                  >
                    <option value="all">All Statuses</option>
                    <option value="pending">Pending</option>
                    <option value="approved">Approved</option>
                    <option value="rejected">Rejected</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="sbx-date-from" className="text-[11px] font-mono text-outline">
                    FROM DATE
                  </label>
                  <input
                    id="sbx-date-from"
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant text-xs text-on-surface"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="sbx-date-to" className="text-[11px] font-mono text-outline">
                    TO DATE
                  </label>
                  <input
                    id="sbx-date-to"
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant text-xs text-on-surface"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-outline">
                  Showing {historyRequests.length} of {allRequests.length} simulated sandbox records
                </span>
                <div className="flex items-center gap-2">
                  {(historySearch ||
                    historyKindFilter !== 'all' ||
                    historyStatusFilter !== 'all' ||
                    dateFrom ||
                    dateTo) && (
                    <button
                      type="button"
                      onClick={() => {
                        setHistorySearch('');
                        setHistoryKindFilter('all');
                        setHistoryStatusFilter('all');
                        setDateFrom('');
                        setDateTo('');
                      }}
                      className="px-3 py-1.5 rounded-md bg-surface-container border border-outline-variant text-xs text-on-surface cursor-pointer"
                    >
                      Reset Filters
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleExportCsv()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-volt text-on-volt font-semibold text-xs cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    Export CSV
                  </button>
                </div>
              </div>

              <div className="rounded-lg bg-surface-container-lowest border border-outline-variant/60 overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-outline-variant/60 bg-surface-container-low">
                      <th className="py-2.5 px-4 font-mono text-tertiary">TX ID</th>
                      <th className="py-2.5 px-4 font-mono text-tertiary">TYPE</th>
                      <th className="py-2.5 px-4 font-mono text-tertiary">PLAYER</th>
                      <th className="py-2.5 px-4 font-mono text-tertiary">REFERENCE</th>
                      <th className="py-2.5 px-4 font-mono text-tertiary text-right">DEMO CREDITS</th>
                      <th className="py-2.5 px-4 font-mono text-tertiary">STATUS</th>
                      <th className="py-2.5 px-4 font-mono text-tertiary">ADMIN REMARKS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant/40">
                    {historyRequests.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-outline">
                          No simulated transactions match your current filters.
                        </td>
                      </tr>
                    ) : (
                      historyRequests.map((req) => (
                        <tr key={req.id} className="hover:bg-surface-container-low/70">
                          <td className="py-2.5 px-4 align-top">
                            <div className="font-mono text-tertiary">{req.txId}</div>
                            <div className="font-mono text-[10px] text-outline">
                              {new Date(req.createdAt).toLocaleString('en-IN')}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 align-top uppercase font-mono">
                            <span
                              className={
                                req.kind === 'deposit' ? 'text-volt' : 'text-tertiary'
                              }
                            >
                              {req.kind}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 align-top">
                            <div className="text-on-surface font-medium">{req.userName}</div>
                            <div className="font-mono text-[10px] text-outline">{req.userEmail}</div>
                          </td>
                          <td className="py-2.5 px-4 align-top font-mono text-on-surface-variant">
                            {req.reference}
                          </td>
                          <td className="py-2.5 px-4 align-top text-right font-mono tabular-nums text-on-surface">
                            {req.kind === 'deposit' ? '+' : '-'}
                            {req.amount.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-4 align-top">
                            <SandboxStatusPill status={req.status} />
                          </td>
                          <td className="py-2.5 px-4 align-top text-on-surface-variant max-w-xs">
                            {req.adminRemark || '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Immutable Sandbox Audit Trail */}
              <div className="rounded-lg bg-surface-container-lowest border border-outline-variant/60 p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-volt" aria-hidden="true" />
                    <h3 className="font-headline text-sm text-on-surface">
                      Payment &amp; Withdrawal Audit Logs ({auditLogs.length})
                    </h3>
                  </div>
                  <span className="font-mono text-[10px] text-outline">IMMUTABLE TRAIL</span>
                </div>
                <div className="max-h-56 overflow-y-auto divide-y divide-outline-variant/40 text-xs">
                  {auditLogs.length === 0 ? (
                    <p className="py-4 text-center text-outline">
                      No sandbox payment audit entries recorded yet.
                    </p>
                  ) : (
                    auditLogs.slice(0, 25).map((entry) => (
                      <div key={entry.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-mono text-volt">{entry.action}</span>{' '}
                          <span className="font-mono text-tertiary">({entry.targetId})</span>{' '}
                          <span className="text-on-surface-variant">— {entry.detail}</span>
                        </div>
                        <span className="font-mono text-[10px] text-outline shrink-0">
                          {entry.actorEmail} · {new Date(entry.createdAt).toLocaleString('en-IN')}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: SANDBOX SETTINGS */}
          {activeTab === 'settings' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Locked Sandbox Safety Guards */}
              <div className="lg:col-span-5 p-5 rounded-lg bg-surface-container-lowest border border-outline-variant/60 flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 text-volt" aria-hidden="true" />
                  <h3 className="font-headline text-base text-on-surface">Sandbox Safety Locks</h3>
                </div>
                <p className="text-xs text-outline">
                  Real-money capabilities are permanently disabled in Sandbox Mode to keep testing safe and compliant.
                </p>

                <div className="flex flex-col gap-2 text-xs">
                  {[
                    { label: 'Real-Money Payments', status: 'DISABLED' },
                    { label: 'Paid Tournament Entry Fees', status: 'DISABLED (FREE ENTRY ₹0)' },
                    { label: 'Cash / Bank / UPI Withdrawals', status: 'DISABLED' },
                    { label: 'Live Payment Gateways', status: 'DISABLED' },
                  ].map((guard) => (
                    <div
                      key={guard.label}
                      className="p-3 rounded-md bg-surface-container-low border border-outline-variant/60 flex items-center justify-between gap-2"
                    >
                      <span className="text-on-surface font-medium">{guard.label}</span>
                      <span className="px-2 py-0.5 rounded bg-error/15 border border-error/40 font-mono text-[10px] text-error">
                        {guard.status}
                      </span>
                    </div>
                  ))}
                </div>

                <p className="text-[11px] font-mono text-outline">
                  Last updated by {settings.updatedBy} ·{' '}
                  {new Date(settings.updatedAt).toLocaleString('en-IN')}
                </p>
              </div>

              {/* Editable Test Credit Controls */}
              <form
                onSubmit={handleSaveSettings}
                className="lg:col-span-7 p-5 rounded-lg bg-surface-container-lowest border border-outline-variant/60 flex flex-col gap-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-headline text-base text-on-surface">
                    Demo Credit &amp; Request Rules
                  </h3>
                  <span className="font-mono text-[11px] text-tertiary">VIRTUAL CREDITS ONLY</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="flex items-center justify-between p-3 rounded-md bg-surface-container-low border border-outline-variant/60 cursor-pointer">
                    <span className="text-on-surface font-medium">Allow Simulated Deposits</span>
                    <input
                      type="checkbox"
                      checked={depositsEnabled}
                      onChange={(e) => setDepositsEnabled(e.target.checked)}
                    />
                  </label>
                  <label className="flex items-center justify-between p-3 rounded-md bg-surface-container-low border border-outline-variant/60 cursor-pointer">
                    <span className="text-on-surface font-medium">Allow Simulated Withdrawals</span>
                    <input
                      type="checkbox"
                      checked={withdrawalsEnabled}
                      onChange={(e) => setWithdrawalsEnabled(e.target.checked)}
                    />
                  </label>
                </div>

                <label className="flex items-center justify-between p-3 rounded-md bg-surface-container-low border border-outline-variant/60 cursor-pointer text-xs">
                  <div>
                    <span className="text-on-surface font-medium">
                      Block Duplicate Pending Withdrawals
                    </span>
                    <p className="text-[11px] text-outline">
                      Prevent players from submitting another withdrawal while one is pending review.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={preventDuplicateWithdrawals}
                    onChange={(e) => setPreventDuplicateWithdrawals(e.target.checked)}
                  />
                </label>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="sbx-min-dep" className="text-on-surface-variant font-medium">
                      Min Deposit Credits
                    </label>
                    <input
                      id="sbx-min-dep"
                      type="number"
                      min={10}
                      max={10000}
                      value={minDepositCredits}
                      onChange={(e) => setMinDepositCredits(Number(e.target.value))}
                      className="px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant font-mono text-on-surface"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="sbx-max-dep" className="text-on-surface-variant font-medium">
                      Max Deposit Credits
                    </label>
                    <input
                      id="sbx-max-dep"
                      type="number"
                      min={50}
                      max={100000}
                      value={maxDepositCredits}
                      onChange={(e) => setMaxDepositCredits(Number(e.target.value))}
                      className="px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant font-mono text-on-surface"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="sbx-bonus" className="text-on-surface-variant font-medium">
                      Demo Rewards Bonus (%)
                    </label>
                    <input
                      id="sbx-bonus"
                      type="number"
                      min={0}
                      max={50}
                      value={depositRewardBonusPercent}
                      onChange={(e) => setDepositRewardBonusPercent(Number(e.target.value))}
                      className="px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant font-mono text-on-surface"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="sbx-min-wdr" className="text-on-surface-variant font-medium">
                      Min Withdrawal Credits
                    </label>
                    <input
                      id="sbx-min-wdr"
                      type="number"
                      min={10}
                      max={10000}
                      value={minWithdrawalCredits}
                      onChange={(e) => setMinWithdrawalCredits(Number(e.target.value))}
                      className="px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant font-mono text-on-surface"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="sbx-max-wdr" className="text-on-surface-variant font-medium">
                      Max Withdrawal Credits
                    </label>
                    <input
                      id="sbx-max-wdr"
                      type="number"
                      min={50}
                      max={100000}
                      value={maxWithdrawalCredits}
                      onChange={(e) => setMaxWithdrawalCredits(Number(e.target.value))}
                      className="px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant font-mono text-on-surface"
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={busyAction === 'save_settings'}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-md bg-volt text-on-volt font-semibold text-xs cursor-pointer disabled:opacity-50"
                  >
                    <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                    {busyAction === 'save_settings' ? 'Saving...' : 'Save Sandbox Rules'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </>
      )}

      {/* Dummy Proof Preview Modal */}
      {inspectScreenshot && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Inspect dummy deposit screenshot"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1C1512]/60 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-lg bg-surface-container-lowest border border-tertiary/60 p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="font-mono text-xs text-volt">{inspectScreenshot.txId}</span>
                <p className="text-xs text-outline">{inspectScreenshot.screenshotLabel}</p>
              </div>
              <button
                type="button"
                aria-label="Close screenshot preview"
                onClick={() => setInspectScreenshot(null)}
                className="p-1.5 rounded bg-surface-container text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <img
              src={inspectScreenshot.screenshotUrl}
              alt={`Simulated payment proof for ${inspectScreenshot.txId}`}
              className="w-full max-h-72 object-contain rounded bg-background border border-outline-variant/60"
            />
            <div className="flex items-center justify-between text-xs text-on-surface-variant">
              <span>Ref: {inspectScreenshot.reference}</span>
              <span className="font-mono text-volt">
                +{inspectScreenshot.amount.toLocaleString('en-IN')} Credits
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Approve / Reject / Cancel Confirmation Dialog */}
      {decisionModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="decision-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1C1512]/60 backdrop-blur-sm"
        >
          <form
            onSubmit={executeDecision}
            className="w-full max-w-md rounded-lg bg-surface-container-lowest border border-outline p-5 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between border-b border-outline-variant/60 pb-3">
              <div>
                <span className="font-mono text-[11px] uppercase text-tertiary">
                  CONFIRM {decisionModal.action.toUpperCase()}
                </span>
                <h3 id="decision-dialog-title" className="font-headline text-lg text-on-surface">
                  {decisionModal.action === 'approve'
                    ? `Approve ${decisionModal.request.kind === 'deposit' ? 'Deposit' : 'Withdrawal'}?`
                    : decisionModal.action === 'reject'
                    ? `Reject ${decisionModal.request.txId}?`
                    : `Cancel ${decisionModal.request.txId}?`}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close confirmation dialog"
                onClick={() => setDecisionModal(null)}
                className="p-1.5 rounded bg-surface-container text-on-surface-variant cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-3 rounded-md bg-surface-container-low border border-outline-variant/60 text-xs flex flex-col gap-1.5">
              <div className="flex justify-between">
                <span className="text-outline">Player</span>
                <span className="text-on-surface font-semibold">{decisionModal.request.userName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-outline">Request ID</span>
                <span className="font-mono text-tertiary">{decisionModal.request.txId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-outline">Test Credits</span>
                <span className="font-mono text-volt font-semibold">
                  {decisionModal.request.amount.toLocaleString('en-IN')} Credits
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-outline">Current Demo Balance</span>
                <span className="font-mono text-on-surface">
                  {decisionModal.playerBalance.toLocaleString('en-IN')} Credits
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="decision-remark" className="text-xs font-semibold text-on-surface-variant">
                Admin Remarks {decisionModal.action === 'reject' ? '(Required)' : '(Optional)'}
              </label>
              <textarea
                id="decision-remark"
                rows={2}
                value={decisionRemark}
                onChange={(e) => setDecisionRemark(e.target.value)}
                placeholder={
                  decisionModal.action === 'reject'
                    ? 'Explain why this test request is rejected...'
                    : 'Optional verification note...'
                }
                className="w-full px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant text-xs text-on-surface"
              />
            </div>

            {decisionError && (
              <p role="alert" className="p-2.5 rounded bg-error/15 border border-error/40 text-xs text-error">
                {decisionError}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDecisionModal(null)}
                className="px-4 py-2 rounded-md bg-surface-container text-on-surface text-xs font-semibold cursor-pointer"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={busyAction === decisionModal.request.id}
                className={`px-4 py-2 rounded-md text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                  decisionModal.action === 'approve'
                    ? 'bg-success text-on-success'
                    : decisionModal.action === 'reject'
                    ? 'bg-error text-on-error'
                    : 'bg-surface-container text-on-surface border border-outline'
                }`}
              >
                {busyAction === decisionModal.request.id
                  ? 'Processing...'
                  : `Confirm ${decisionModal.action.charAt(0).toUpperCase() + decisionModal.action.slice(1)}`}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
