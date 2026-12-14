import {
  Activity,
  Award,
  Bell,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Plus,
  Swords,
  Trophy,
  Users,
  Wallet,
} from 'lucide-react';
import { hasPermission } from '../../utils/adminLogic';
import { AdminDashboardSnapshot, AdminSection } from '../../utils/adminTypes';

interface AdminOverviewSectionProps {
  snapshot: AdminDashboardSnapshot;
  onNavigateSection: (section: AdminSection) => void;
  onQuickAction: (action: 'create_tournament' | 'announce_match' | 'publish_results') => void;
}

export function AdminOverviewSection({
  snapshot,
  onNavigateSection,
  onQuickAction,
}: AdminOverviewSectionProps) {
  const { kpis, auditLogs, announcements, user } = snapshot;
  const canCreateTournament = hasPermission(user.role, 'manage_tournaments');
  const canAnnounce = hasPermission(user.role, 'manage_announcements');
  const canPublishResults = hasPermission(user.role, 'manage_leaderboards');
  const canManagePayments = hasPermission(user.role, 'manage_payments');

  const kpiCards = [
    {
      label: 'Total Registered Players',
      value: kpis.totalPlayers.toLocaleString('en-IN'),
      hint: `${kpis.totalRegistrations} active registrations`,
      icon: Users,
      accent: 'text-tertiary',
      border: 'border-tertiary/30',
      onClick: () => onNavigateSection('players_teams'),
    },
    {
      label: 'Active Tournaments',
      value: String(kpis.activeTournaments),
      hint: `${kpis.upcomingTournaments} upcoming · ${kpis.totalTournaments} total`,
      icon: Trophy,
      accent: 'text-volt',
      border: 'border-volt/35',
      onClick: () => onNavigateSection('tournaments'),
    },
    {
      label: 'Upcoming Matches',
      value: String(kpis.upcomingMatches),
      hint: `${kpis.completedMatches} completed matches`,
      icon: CalendarClock,
      accent: 'text-tertiary',
      border: 'border-outline-variant/60',
      onClick: () => onNavigateSection('matches'),
    },
    {
      label: 'Completed Tournaments',
      value: String(kpis.completedTournaments),
      hint: 'Published winners & Hall of Fame',
      icon: CheckCircle2,
      accent: 'text-success',
      border: 'border-outline-variant/60',
      onClick: () => onNavigateSection('leaderboards'),
    },
    {
      label: 'Pending Approvals',
      value: String(kpis.pendingApprovals),
      hint: `${kpis.pendingPayments} payment/withdrawal reqs · ${kpis.openReports} reports`,
      icon: ClipboardCheck,
      accent: kpis.pendingApprovals > 0 ? 'text-warning' : 'text-on-surface-variant',
      border: kpis.pendingApprovals > 0 ? 'border-warning/40' : 'border-outline-variant/60',
      onClick: () =>
        onNavigateSection(
          kpis.pendingPayments > 0 && canManagePayments ? 'transactions' : 'players_teams'
        ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* Quick-Action Strip */}
      <section className="p-4 sm:p-5 rounded-lg bg-surface-container-lowest border border-outline-variant/60 flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="font-mono text-[11px] uppercase tracking-wider text-tertiary">
            QUICK ACTIONS
          </span>
          <h2 className="font-headline text-lg text-on-surface">
            Manage Free Fire MAX Operations
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canCreateTournament && (
            <button
              type="button"
              onClick={() => onQuickAction('create_tournament')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-volt text-on-volt font-semibold text-sm hover:brightness-105 cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Create Tournament
            </button>
          )}
          {canAnnounce && (
            <button
              type="button"
              onClick={() => onQuickAction('announce_match')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-surface-container border border-tertiary/50 text-tertiary hover:bg-tertiary/10 font-semibold text-sm cursor-pointer"
            >
              <Swords className="w-4 h-4" aria-hidden="true" />
              Announce Match
            </button>
          )}
          {canPublishResults && (
            <button
              type="button"
              onClick={() => onQuickAction('publish_results')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-surface-container border border-outline text-on-surface hover:border-volt font-semibold text-sm cursor-pointer"
            >
              <Award className="w-4 h-4 text-volt" aria-hidden="true" />
              Publish Results
            </button>
          )}
          {canManagePayments && (
            <button
              type="button"
              onClick={() => onNavigateSection('transactions')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-surface-container border border-volt/40 text-volt hover:bg-volt/10 font-semibold text-sm cursor-pointer"
            >
              <Wallet className="w-4 h-4" aria-hidden="true" />
              Payments &amp; Requests
              {kpis.pendingPayments > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-warning text-on-warning font-mono text-[10px]">
                  {kpis.pendingPayments}
                </span>
              )}
            </button>
          )}
        </div>
      </section>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={card.onClick}
              className={`text-left p-4 rounded-lg bg-surface-container-lowest border ${card.border} hover:border-volt/60 transition-colors flex flex-col gap-2 cursor-pointer`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-outline">{card.label}</span>
                <Icon className={`w-4 h-4 shrink-0 ${card.accent}`} aria-hidden="true" />
              </div>
              <span className={`font-headline text-2xl font-bold tabular-nums ${card.accent}`}>
                {card.value}
              </span>
              <span className="font-mono text-[11px] text-outline truncate">{card.hint}</span>
            </button>
          );
        })}
      </div>

      {/* Recent Activities + Broadcast Notifications */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="p-4 sm:p-5 rounded-lg bg-surface-container-lowest border border-outline-variant/60 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-tertiary" aria-hidden="true" />
              <h2 className="font-headline text-base text-on-surface">Recent Activities</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateSection('audit_logs')}
              className="text-xs font-medium text-tertiary hover:underline cursor-pointer"
            >
              View Audit Logs
            </button>
          </div>
          <div className="flex flex-col divide-y divide-outline-variant/40">
            {auditLogs.length === 0 ? (
              <p className="py-8 text-center text-sm text-outline">
                No recent administrative activities yet.
              </p>
            ) : (
              auditLogs.slice(0, 6).map((log) => (
                <div key={log.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-on-surface truncate">
                      {log.action.replace(/_/g, ' ')} ·{' '}
                      <span className="text-tertiary">{log.target}</span>
                    </p>
                    <p className="text-xs text-outline truncate">
                      {log.actorName} — {log.details}
                    </p>
                  </div>
                  <span className="font-mono text-[11px] text-outline shrink-0 tabular-nums">
                    {new Date(log.timestamp).toLocaleTimeString('en-IN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="p-4 sm:p-5 rounded-lg bg-surface-container-lowest border border-outline-variant/60 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-volt" aria-hidden="true" />
              <h2 className="font-headline text-base text-on-surface">Recent Notifications</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateSection('announcements')}
              className="text-xs font-medium text-volt hover:underline cursor-pointer"
            >
              Send Notification
            </button>
          </div>
          <div className="flex flex-col divide-y divide-outline-variant/40">
            {announcements.length === 0 ? (
              <p className="py-8 text-center text-sm text-outline">
                No player announcements sent yet.
              </p>
            ) : (
              announcements.slice(0, 5).map((item) => (
                <div key={item.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-on-surface truncate">{item.title}</p>
                    <p className="text-xs text-outline line-clamp-1">{item.message}</p>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-surface-container border border-outline-variant/60 font-mono text-[10px] text-tertiary uppercase shrink-0">
                    {item.category}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
