import { AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { signOutFirebase } from '../../firebase';
import {
  adminSectionToRoutePath,
  canAccessSection,
  routePathToAdminSection,
} from '../../utils/adminLogic';
import {
  AdminDashboardSnapshot,
  AdminSection,
  AdminSessionUser,
} from '../../utils/adminTypes';
import { GatewayConfig } from '../../utils/paymentLogic';
import { AdminLayout } from './AdminLayout';
import { AdminLeaderboardsSection } from './AdminLeaderboardsSection';
import { AdminLoginPage } from './AdminLoginPage';
import { AdminMatchesSection } from './AdminMatchesSection';
import { AdminOperationsSection } from './AdminOperationsSection';
import { AdminOverviewSection } from './AdminOverviewSection';
import { AdminPaymentsSection } from './AdminPaymentsSection';
import { AdminPlayersTeamsSection } from './AdminPlayersTeamsSection';
import { AdminTournamentsSection } from './AdminTournamentsSection';

export interface AdminMemorySession {
  token: string;
  user: AdminSessionUser;
}

interface AdminConsoleProps {
  pathname: string;
  session: AdminMemorySession | null;
  onSessionChange: (next: AdminMemorySession | null) => void;
  onNavigate: (path: string) => void;
  onPublicDataChanged: () => Promise<void> | void;
}

export function AdminConsole({
  pathname,
  session,
  onSessionChange,
  onNavigate,
  onPublicDataChanged,
}: AdminConsoleProps) {
  const adminToken = session?.token ?? null;
  const adminUser = session?.user ?? null;
  const [snapshot, setSnapshot] = useState<AdminDashboardSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showFeedback = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 3600);
  }, []);

  const fetchDashboard = useCallback(
    async (token: string) => {
      setLoading(true);
      setErrorMsg('');
      try {
        const res = await fetch('/api/admin/dashboard', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          onSessionChange(null);
          setSnapshot(null);
          onNavigate('/admin/login');
          return;
        }
        const data = await res.json();
        if (!res.ok) {
          setErrorMsg(data.error || 'Failed to load admin console.');
          return;
        }
        setSnapshot(data as AdminDashboardSnapshot);
      } catch {
        setErrorMsg('Network error loading ArenaX Admin dashboard.');
      } finally {
        setLoading(false);
      }
    },
    [onNavigate, onSessionChange]
  );

  useEffect(() => {
    if (!adminToken || !adminUser) {
      if (pathname !== '/admin/login') {
        onNavigate('/admin/login');
      }
      return;
    }

    const mapped = routePathToAdminSection(pathname);
    if (mapped === 'login' || mapped === null) {
      onNavigate('/admin');
      return;
    }

    if (!canAccessSection(adminUser.role, mapped)) {
      onNavigate('/admin');
      return;
    }

    if (!snapshot) {
      void fetchDashboard(adminToken);
    }
  }, [adminToken, adminUser, pathname, snapshot, onNavigate, fetchDashboard]);

  const handleAuthenticated = (token: string, user: AdminSessionUser) => {
    onSessionChange({ token, user });
    onNavigate('/admin');
    void fetchDashboard(token);
  };

  const handleMutationRefresh = useCallback(async () => {
    if (adminToken) {
      await fetchDashboard(adminToken);
    }
    await onPublicDataChanged();
  }, [adminToken, fetchDashboard, onPublicDataChanged]);

  const handleGatewayUpdated = (cfg: GatewayConfig) => {
    setSnapshot((prev) => (prev ? { ...prev, gatewayConfig: cfg } : prev));
  };

  const handleLogout = async () => {
    if (adminToken) {
      try {
        await fetch('/api/admin/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminToken}` },
        });
      } catch {
        // Ignore network errors on logout cleanup
      }
    }
    try {
      await signOutFirebase();
    } catch {
      // Ignore Firebase signOut error if not signed into Google
    }
    onSessionChange(null);
    setSnapshot(null);
    onNavigate('/admin/login');
  };

  if (!adminToken || !adminUser) {
    return (
      <AdminLoginPage
        onAuthenticated={handleAuthenticated}
        onNavigatePublic={() => onNavigate('/')}
      />
    );
  }

  const parsedSection = routePathToAdminSection(pathname);
  const candidateSection: AdminSection =
    parsedSection && parsedSection !== 'login' ? parsedSection : 'overview';
  const activeSection: AdminSection = canAccessSection(adminUser.role, candidateSection)
    ? candidateSection
    : 'overview';

  const handleSelectSection = (section: AdminSection) => {
    if (!canAccessSection(adminUser.role, section)) {
      showFeedback('Access restricted for your staff role.');
      return;
    }
    onNavigate(adminSectionToRoutePath(section));
  };

  return (
    <>
      <AdminLayout
        user={adminUser}
        activeSection={activeSection}
        openReportsCount={snapshot?.kpis.openReports ?? 0}
        pendingPaymentsCount={snapshot?.kpis.pendingPayments ?? 0}
        onSelectSection={handleSelectSection}
        onNavigatePublic={() => {
          void onPublicDataChanged();
          onNavigate('/');
        }}
        onLogout={handleLogout}
      >
        {errorMsg ? (
          <div className="p-6 rounded-md bg-surface-container border border-error flex flex-col items-start gap-3">
            <div className="flex items-center gap-2 text-error">
              <AlertTriangle className="w-5 h-5" aria-hidden="true" />
              <span className="font-title text-title-md">Unable to load console</span>
            </div>
            <p className="font-body text-body-md text-on-surface-variant">{errorMsg}</p>
            <button
              type="button"
              onClick={() => void fetchDashboard(adminToken)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded bg-volt text-on-volt font-label text-label-md cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              Retry Sync
            </button>
          </div>
        ) : !snapshot || loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3">
            <RefreshCw className="w-7 h-7 text-volt animate-spin" aria-hidden="true" />
            <p className="font-mono text-mono-sm text-tertiary">
              Syncing ArenaX Admin Command Console...
            </p>
          </div>
        ) : (
          <>
            {activeSection === 'overview' && (
              <AdminOverviewSection
                snapshot={snapshot}
                onNavigateSection={handleSelectSection}
              />
            )}

            {activeSection === 'tournaments' && (
              <AdminTournamentsSection
                tournaments={snapshot.tournaments}
                userRole={adminUser.role}
                token={adminToken}
                onRefresh={handleMutationRefresh}
                onFeedback={showFeedback}
              />
            )}

            {activeSection === 'matches' && (
              <AdminMatchesSection
                matches={snapshot.matches}
                tournaments={snapshot.tournaments}
                teams={snapshot.teams}
                players={snapshot.players}
                scoringRules={snapshot.scoringRules}
                userRole={adminUser.role}
                token={adminToken}
                onRefresh={handleMutationRefresh}
                onFeedback={showFeedback}
              />
            )}

            {(activeSection === 'players' || activeSection === 'teams') && (
              <AdminPlayersTeamsSection
                mode={activeSection}
                players={snapshot.players}
                teams={snapshot.teams}
                userRole={adminUser.role}
                userEmail={adminUser.email}
                token={adminToken}
                onRefresh={handleMutationRefresh}
                onFeedback={showFeedback}
              />
            )}

            {activeSection === 'leaderboards' && (
              <AdminLeaderboardsSection
                tournaments={snapshot.tournaments}
                matches={snapshot.matches}
                scoringRules={snapshot.scoringRules}
                scoreAuditHistory={snapshot.scoreAuditHistory}
                publications={snapshot.leaderboardPublications}
                userRole={adminUser.role}
                token={adminToken}
                onRefresh={handleMutationRefresh}
                onFeedback={showFeedback}
              />
            )}

            {activeSection === 'transactions' && (
              <AdminPaymentsSection
                transactions={snapshot.transactions}
                gatewayConfig={snapshot.gatewayConfig}
                token={adminToken}
                onRefresh={handleMutationRefresh}
                onGatewayUpdated={handleGatewayUpdated}
                onFeedback={showFeedback}
              />
            )}

            {(activeSection === 'reports' ||
              activeSection === 'announcements' ||
              activeSection === 'website' ||
              activeSection === 'settings' ||
              activeSection === 'audit_logs') && (
              <AdminOperationsSection
                section={activeSection}
                reports={snapshot.reports}
                announcements={snapshot.announcements}
                website={snapshot.website}
                tournaments={snapshot.tournaments}
                settings={snapshot.settings}
                auditLogs={snapshot.auditLogs}
                currentUserEmail={adminUser.email}
                token={adminToken}
                onRefresh={handleMutationRefresh}
                onFeedback={showFeedback}
              />
            )}
          </>
        )}
      </AdminLayout>

      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 px-4 py-3 rounded-md bg-surface-container border-2 border-volt shadow-[4px_4px_0_0] shadow-magenta flex items-center gap-2.5 max-w-sm"
        >
          <CheckCircle2 className="w-5 h-5 text-volt shrink-0" aria-hidden="true" />
          <span className="font-body text-body-md text-on-surface">{toastMsg}</span>
        </div>
      )}
    </>
  );
}
