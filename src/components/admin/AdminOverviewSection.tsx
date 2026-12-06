import {
  Activity,
  Bell,
  CheckCircle2,
  CreditCard,
  Radio,
  ShieldAlert,
  Trophy,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { hasPermission } from '../../utils/adminLogic';
import { AdminDashboardSnapshot, AdminSection } from '../../utils/adminTypes';
import { formatInr } from '../../utils/paymentLogic';

interface AdminOverviewSectionProps {
  snapshot: AdminDashboardSnapshot;
  onNavigateSection: (section: AdminSection) => void;
}

export function AdminOverviewSection({
  snapshot,
  onNavigateSection,
}: AdminOverviewSectionProps) {
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number>(
    snapshot.analytics.dailySeries.length - 1
  );
  const { kpis, analytics, auditLogs, announcements, user } = snapshot;
  const canViewFinance = hasPermission(user.role, 'manage_payments');

  const maxRegs = Math.max(1, ...analytics.dailySeries.map((d) => d.registrations));
  const maxGameRegs = Math.max(1, ...analytics.gameBreakdown.map((g) => g.registrations));
  const activePoint = analytics.dailySeries[hoveredDayIdx] || analytics.dailySeries[0];

  return (
    <div className="flex flex-col gap-6">
      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-md bg-surface-container border border-tertiary/50 flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-outline">REGISTERED PLAYERS</span>
            <Users className="w-4 h-4 text-tertiary" aria-hidden="true" />
          </div>
          <span className="font-headline text-headline-md text-on-surface tabular-nums">
            {kpis.totalPlayers.toLocaleString('en-IN')}
          </span>
          <span className="font-mono text-mono-sm text-success">
            +{kpis.totalRegistrations} active bracket slots
          </span>
        </div>

        <div className="p-4 rounded-md bg-surface-container border border-primary-container/60 flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-outline">TOURNAMENTS</span>
            <Trophy className="w-4 h-4 text-volt" aria-hidden="true" />
          </div>
          <span className="font-headline text-headline-md text-volt tabular-nums">
            {kpis.totalTournaments}
          </span>
          <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
            {kpis.activeTournaments} Live · {kpis.upcomingTournaments} Upcoming
          </span>
        </div>

        <div className="p-4 rounded-md bg-surface-container border border-success/50 flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-outline">COMPLETED MATCHES</span>
            <CheckCircle2 className="w-4 h-4 text-success" aria-hidden="true" />
          </div>
          <span className="font-headline text-headline-md text-success tabular-nums">
            {kpis.completedMatches}
          </span>
          <span className="font-mono text-mono-sm text-on-surface-variant">
            Verified results &amp; audit logs
          </span>
        </div>

        <div className="p-4 rounded-md bg-surface-container border border-magenta/50 flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-outline">
              {canViewFinance ? 'VERIFIED REVENUE (INR)' : 'OPEN REPORTS'}
            </span>
            {canViewFinance ? (
              <CreditCard className="w-4 h-4 text-magenta" aria-hidden="true" />
            ) : (
              <ShieldAlert className="w-4 h-4 text-warning" aria-hidden="true" />
            )}
          </div>
          <span className="font-headline text-headline-md text-magenta tabular-nums">
            {canViewFinance ? formatInr(kpis.totalRevenueInr) : kpis.openReports}
          </span>
          <span className="font-mono text-mono-sm text-warning tabular-nums">
            {canViewFinance
              ? `${kpis.pendingPayments} pending · ${kpis.openReports} open reports`
              : 'Moderation queue'}
          </span>
        </div>
      </div>

      {/* Interactive Analytics Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Interactive Bar/Trend Chart */}
        <section className="lg:col-span-7 p-4 sm:p-5 rounded-md bg-surface-container border border-outline-variant/50 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-label text-label-md text-tertiary">
                REGISTRATION &amp; REVENUE ANALYTICS
              </span>
              <h2 className="font-headline text-title-lg text-on-surface">
                6-Day Bracket Velocity
              </h2>
            </div>
            {activePoint && (
              <div className="px-3 py-1.5 rounded bg-surface-container-lowest border border-tertiary/50 flex items-center gap-3">
                <span className="font-mono text-mono-sm text-outline">{activePoint.label}</span>
                <span className="font-mono text-mono-sm text-volt tabular-nums">
                  {activePoint.registrations} slots
                </span>
                {canViewFinance && (
                  <span className="font-mono text-mono-sm text-tertiary tabular-nums">
                    {formatInr(activePoint.revenueInr)}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-6 gap-2 sm:gap-3 items-end h-48 pt-4 border-b border-outline-variant/40 pb-2">
            {analytics.dailySeries.map((day, idx) => {
              const heightPct =
                day.registrations === 0
                  ? 4
                  : Math.max(14, Math.round((day.registrations / maxRegs) * 100));
              const isSelected = hoveredDayIdx === idx;
              return (
                <button
                  key={day.label}
                  type="button"
                  onMouseEnter={() => setHoveredDayIdx(idx)}
                  onFocus={() => setHoveredDayIdx(idx)}
                  onClick={() => setHoveredDayIdx(idx)}
                  aria-label={`${day.label}: ${day.registrations} registrations`}
                  className="h-full flex flex-col items-center justify-end gap-1.5 group cursor-pointer"
                >
                  <span className="font-mono text-[11px] text-on-surface-variant tabular-nums">
                    {day.registrations}
                  </span>
                  <div
                    className={`w-full max-w-[44px] rounded-t transition-all duration-200 border ${
                      isSelected
                        ? 'bg-volt border-on-volt shadow-[0_0_12px_rgba(212,255,63,0.35)]'
                        : 'bg-primary-container/80 border-tertiary/60 group-hover:bg-tertiary/80'
                    }`}
                    style={{ height: `${heightPct}%` }}
                  />
                  <span className="font-mono text-[11px] text-outline">{day.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Arena Breakdown Chart */}
        <section className="lg:col-span-5 p-4 sm:p-5 rounded-md bg-surface-container border border-outline-variant/50 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div>
              <span className="font-label text-label-md text-magenta">ARENA BREAKDOWN</span>
              <h2 className="font-headline text-title-lg text-on-surface">
                Registrations by Game
              </h2>
            </div>
            <Radio className="w-4 h-4 text-magenta" aria-hidden="true" />
          </div>

          <div className="flex flex-col gap-3">
            {analytics.gameBreakdown.map((item) => {
              const pct =
                item.registrations === 0
                  ? 0
                  : Math.max(8, Math.round((item.registrations / maxGameRegs) * 100));
              return (
                <div key={item.game} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-label text-label-md text-on-surface">{item.game}</span>
                    <span className="font-mono text-mono-sm text-tertiary tabular-nums">
                      {item.registrations} slots · {item.tournaments} events
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-surface-container-lowest overflow-hidden border border-outline-variant/40">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-primary-container via-magenta to-tertiary"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Recent Audit Activity + Announcements */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="p-4 sm:p-5 rounded-md bg-surface-container border border-outline-variant/50 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-tertiary" aria-hidden="true" />
              <h2 className="font-headline text-title-md text-on-surface">Recent Staff Actions</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateSection('audit_logs')}
              className="font-label text-label-md text-tertiary hover:underline cursor-pointer"
            >
              View All
            </button>
          </div>
          <div className="flex flex-col divide-y divide-outline-variant/30">
            {auditLogs.length === 0 ? (
              <p className="py-6 text-center font-body text-body-md text-outline">
                No staff actions recorded yet.
              </p>
            ) : (
              auditLogs.slice(0, 5).map((log) => (
                <div key={log.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-label text-label-md text-on-surface truncate">
                      {log.action} · <span className="text-tertiary">{log.target}</span>
                    </p>
                    <p className="font-body text-body-md text-on-surface-variant truncate">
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

        <section className="p-4 sm:p-5 rounded-md bg-surface-container border border-outline-variant/50 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-volt" aria-hidden="true" />
              <h2 className="font-headline text-title-md text-on-surface">
                Active Broadcast Notifications
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateSection('announcements')}
              className="font-label text-label-md text-volt hover:underline cursor-pointer"
            >
              Send Alert
            </button>
          </div>
          <div className="flex flex-col divide-y divide-outline-variant/30">
            {announcements.length === 0 ? (
              <p className="py-6 text-center font-body text-body-md text-outline">
                No active broadcast notifications yet.
              </p>
            ) : (
              announcements.slice(0, 4).map((item) => (
                <div key={item.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-label text-label-md text-on-surface">{item.title}</p>
                    <p className="font-body text-body-md text-on-surface-variant">{item.message}</p>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-surface-container-lowest border border-outline-variant font-mono text-[10px] text-tertiary uppercase shrink-0">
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
