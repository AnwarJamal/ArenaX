import {
  Activity,
  Bell,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  Flag,
  Globe,
  Plus,
  Save,
  Send,
  Settings,
  Trash2,
} from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { removeAdminRoleFromFirestoreByEmail } from '../../firebase';
import { getRoleLabel, hasPermission } from '../../utils/adminLogic';
import { isOwnerEmail } from '../../utils/badgeLogic';
import {
  AdminRole,
  AdminSettingsState,
  AdminTournament,
  AnnouncementAudience,
  AnnouncementCategory,
  AnnouncementItem,
  AuditLogEntry,
  PlayerReport,
  ReportStatus,
  WebsiteSettings,
} from '../../utils/adminTypes';
import { GatewayConfig, PaymentTransaction } from '../../utils/paymentLogic';
import { AdminPaymentsSection } from './AdminPaymentsSection';

export type AdvancedSettingsPanel = 'payments' | 'reports' | 'website' | 'audit_logs';

interface AdminOperationsSectionProps {
  section: 'reports' | 'announcements' | 'website' | 'settings' | 'audit_logs';
  initialAdvancedPanel?: AdvancedSettingsPanel | null;
  reports: PlayerReport[];
  announcements: AnnouncementItem[];
  website: WebsiteSettings;
  tournaments: AdminTournament[];
  settings: AdminSettingsState;
  auditLogs: AuditLogEntry[];
  transactions?: PaymentTransaction[];
  gatewayConfig?: GatewayConfig | null;
  userRole?: AdminRole;
  currentUserEmail?: string;
  token: string;
  onRefresh: () => Promise<void>;
  onGatewayUpdated?: (cfg: GatewayConfig) => void;
  onFeedback: (msg: string) => void;
}

export function AdminOperationsSection({
  section,
  initialAdvancedPanel = null,
  reports,
  announcements,
  website,
  tournaments,
  settings,
  auditLogs,
  transactions = [],
  gatewayConfig = null,
  userRole = 'super_admin',
  currentUserEmail = '',
  token,
  onRefresh,
  onGatewayUpdated,
  onFeedback,
}: AdminOperationsSectionProps) {
  // Announcements state
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMessage, setNotifMessage] = useState('');
  const [notifCategory, setNotifCategory] = useState<AnnouncementCategory>('announcement');
  const [notifAudience, setNotifAudience] = useState<AnnouncementAudience>('all');
  const [notifTournamentId, setNotifTournamentId] = useState<string>(tournaments[0]?.id || '');

  // Website CMS state
  const [cms, setCms] = useState<WebsiteSettings>(website);
  useEffect(() => {
    setCms(website);
  }, [website]);
  const [newFaqQ, setNewFaqQ] = useState('');
  const [newFaqA, setNewFaqA] = useState('');

  // Audit search
  const [auditQuery, setAuditQuery] = useState('');

  // Staff RBAC management state
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffEmail, setNewStaffEmail] = useState('');
  const [newStaffRole, setNewStaffRole] = useState<AdminRole>('moderator');
  const [staffBusyId, setStaffBusyId] = useState<string | null>(null);

  // Report resolution notes
  const [resolutionDrafts, setResolutionDrafts] = useState<Record<string, string>>({});

  // Collapsed Advanced Settings Accordion state
  const [openAdvanced, setOpenAdvanced] = useState<AdvancedSettingsPanel | null>(
    initialAdvancedPanel
  );

  useEffect(() => {
    if (initialAdvancedPanel) {
      setOpenAdvanced(initialAdvancedPanel);
    }
  }, [initialAdvancedPanel]);

  const canManagePayments = hasPermission(userRole, 'manage_payments');
  const canManageReports = hasPermission(userRole, 'manage_reports');
  const canManageWebsite = hasPermission(userRole, 'manage_website');
  const canViewAuditLogs = hasPermission(userRole, 'view_audit_logs');
  const canManageSettings = hasPermission(userRole, 'manage_settings');

  // Notifications View
  if (section === 'announcements') {
    const handleSend = async (e: FormEvent) => {
      e.preventDefault();
      if (!notifTitle.trim() || !notifMessage.trim()) return;
      const targetTournament =
        notifAudience === 'tournament_participants'
          ? tournaments.find((t) => t.id === notifTournamentId)
          : undefined;
      const res = await fetch('/api/admin/announcements', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: notifTitle.trim(),
          message: notifMessage.trim(),
          category: notifCategory,
          audience: notifAudience,
          tournamentId: targetTournament?.id,
          tournamentTitle: targetTournament?.title,
          published: true,
        }),
      });
      if (res.ok) {
        setNotifTitle('');
        setNotifMessage('');
        await onRefresh();
        onFeedback(
          targetTournament
            ? `Sent notification to ${targetTournament.title} participants.`
            : 'Notification broadcast to all players.'
        );
      }
    };

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSend}
          className="lg:col-span-5 p-5 rounded-lg bg-[#141720] border border-white/10 flex flex-col gap-3.5"
        >
          <div className="flex items-center gap-2">
            <Bell className="w-5 h-5 text-volt" aria-hidden="true" />
            <h2 className="font-headline text-lg text-white">Send Player Notification</h2>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="ann-cat" className="text-xs font-semibold text-slate-300">
              Notification Type
            </label>
            <select
              id="ann-cat"
              value={notifCategory}
              onChange={(e) => setNotifCategory(e.target.value as AnnouncementCategory)}
              className="px-3 py-2 rounded-md bg-[#0E1016] border border-white/15 text-sm text-white"
            >
              <option value="announcement">Match Schedules &amp; Updates</option>
              <option value="registration">Tournament Registration</option>
              <option value="room_credentials">Room Availability Alert</option>
              <option value="results">Results Published</option>
              <option value="reminder">Important Reminder</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="ann-audience" className="text-xs font-semibold text-slate-300">
              Target Audience
            </label>
            <select
              id="ann-audience"
              value={notifAudience}
              onChange={(e) => setNotifAudience(e.target.value as AnnouncementAudience)}
              className="px-3 py-2 rounded-md bg-[#0E1016] border border-white/15 text-sm text-white"
            >
              <option value="all">All Players</option>
              <option value="tournament_participants">Selected Tournament Participants</option>
            </select>
          </div>

          {notifAudience === 'tournament_participants' && (
            <div className="flex flex-col gap-1">
              <label htmlFor="ann-tourney" className="text-xs font-semibold text-slate-300">
                Select Tournament
              </label>
              <select
                id="ann-tourney"
                value={notifTournamentId}
                onChange={(e) => setNotifTournamentId(e.target.value)}
                className="px-3 py-2 rounded-md bg-[#0E1016] border border-white/15 text-sm text-white"
              >
                {tournaments.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex flex-col gap-1">
            <label htmlFor="ann-title" className="text-xs font-semibold text-slate-300">
              Headline
            </label>
            <input
              id="ann-title"
              type="text"
              value={notifTitle}
              onChange={(e) => setNotifTitle(e.target.value)}
              placeholder="e.g. Room IDs live for Group A at 19:45 IST"
              className="px-3 py-2 rounded-md bg-[#0E1016] border border-white/15 text-sm text-white"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="ann-msg" className="text-xs font-semibold text-slate-300">
              Message
            </label>
            <textarea
              id="ann-msg"
              rows={3}
              value={notifMessage}
              onChange={(e) => setNotifMessage(e.target.value)}
              placeholder="Enter notification details..."
              className="px-3 py-2 rounded-md bg-[#0E1016] border border-white/15 text-sm text-white"
            />
          </div>

          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-md bg-volt text-on-volt font-semibold text-sm cursor-pointer"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            Send Notification
          </button>
        </form>

        <div className="lg:col-span-7 flex flex-col gap-3">
          <h3 className="font-headline text-base text-white">
            Sent Announcements ({announcements.length})
          </h3>
          {announcements.length === 0 ? (
            <div className="p-8 rounded-lg bg-[#141720] border border-white/10 text-center text-sm text-slate-400">
              No announcements broadcast yet.
            </div>
          ) : (
            announcements.map((a) => (
              <article
                key={a.id}
                className="p-4 rounded-lg bg-[#141720] border border-white/10 flex flex-col gap-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-sm text-white">{a.title}</span>
                  <div className="flex items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded bg-[#1C212E] border border-white/10 font-mono text-[10px] text-volt">
                      {a.audience === 'tournament_participants' && a.tournamentTitle
                        ? a.tournamentTitle
                        : 'All Players'}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#0E1016] border border-tertiary/40 font-mono text-[10px] text-tertiary uppercase">
                      {a.category}
                    </span>
                  </div>
                </div>
                <p className="text-sm text-slate-300">{a.message}</p>
                <span className="font-mono text-[11px] text-slate-500">
                  {a.authorName} · {new Date(a.sentAt).toLocaleString('en-IN')}
                </span>
              </article>
            ))
          )}
        </div>
      </div>
    );
  }

  // Helper renderers for Advanced Operations Panels (also reachable via direct routes)
  const renderReportsPanel = () => {
    const updateReport = async (id: string, status: ReportStatus) => {
      const res = await fetch(`/api/admin/reports/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          status,
          resolutionNote: resolutionDrafts[id] || `Marked ${status} by staff.`,
        }),
      });
      if (res.ok) {
        await onRefresh();
        onFeedback(`Report ${id} marked ${status}.`);
      }
    };

    return (
      <div className="flex flex-col gap-3">
        {reports.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-400">
            No player reports or ban appeals have been filed yet.
          </p>
        ) : (
          reports.map((rep) => (
            <article
              key={rep.id}
              className="p-4 rounded-md bg-[#0E1016] border border-white/10 flex flex-col gap-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-error/20 text-error font-mono text-[11px] uppercase">
                    {rep.type.replace('_', ' ')}
                  </span>
                  <span className="font-semibold text-sm text-white">Target: {rep.targetName}</span>
                  <span className="font-mono text-xs text-slate-400">
                    · By {rep.reporterIgn} · {rep.tournamentTitle}
                  </span>
                </div>
                <span className="font-mono text-xs text-tertiary uppercase">{rep.status}</span>
              </div>
              <p className="text-sm text-slate-300">{rep.summary}</p>
              {rep.resolutionNote && (
                <p className="text-xs text-success">Resolution: {rep.resolutionNote}</p>
              )}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  type="text"
                  value={resolutionDrafts[rep.id] ?? ''}
                  onChange={(e) =>
                    setResolutionDrafts((prev) => ({ ...prev, [rep.id]: e.target.value }))
                  }
                  placeholder="Add marshal review note..."
                  className="flex-1 min-w-[200px] px-3 py-1.5 rounded bg-[#141720] border border-white/15 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => void updateReport(rep.id, 'resolved')}
                  className="px-3 py-1.5 rounded bg-success text-on-success text-xs font-semibold cursor-pointer"
                >
                  Resolve
                </button>
                <button
                  type="button"
                  onClick={() => void updateReport(rep.id, 'dismissed')}
                  className="px-3 py-1.5 rounded bg-[#1C212E] border border-white/15 text-slate-300 text-xs font-semibold cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </article>
          ))
        )}
      </div>
    );
  };

  const renderWebsiteCmsPanel = () => {
    const saveCms = async (e: FormEvent) => {
      e.preventDefault();
      const res = await fetch('/api/admin/website', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(cms),
      });
      if (res.ok) {
        await onRefresh();
        onFeedback('Public website branding and FAQs synchronized.');
      }
    };

    const addFaq = () => {
      if (!newFaqQ.trim() || !newFaqA.trim()) return;
      setCms((prev) => ({
        ...prev,
        faqs: [
          ...prev.faqs,
          { id: `faq-${Date.now()}`, question: newFaqQ.trim(), answer: newFaqA.trim() },
        ],
      }));
      setNewFaqQ('');
      setNewFaqA('');
    };

    return (
      <form onSubmit={saveCms} className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-400">
            Update homepage branding, hero messaging, featured brackets, and rulebook FAQs.
          </p>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-volt text-on-volt text-xs font-semibold cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            Save Website CMS
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-4 rounded-md bg-[#0E1016] border border-white/10 flex flex-col gap-3">
            <span className="font-mono text-xs text-tertiary">BRANDING &amp; HERO</span>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="cms-brand" className="text-xs text-slate-400">
                  Brand Name
                </label>
                <input
                  id="cms-brand"
                  type="text"
                  value={cms.brandName}
                  onChange={(e) => setCms({ ...cms, brandName: e.target.value })}
                  className="w-full px-3 py-1.5 rounded bg-[#141720] border border-white/15 text-sm text-white"
                />
              </div>
              <div>
                <label htmlFor="cms-email" className="text-xs text-slate-400">
                  Contact Email
                </label>
                <input
                  id="cms-email"
                  type="email"
                  value={cms.contactEmail}
                  onChange={(e) => setCms({ ...cms, contactEmail: e.target.value })}
                  className="w-full px-3 py-1.5 rounded bg-[#141720] border border-white/15 text-sm text-white"
                />
              </div>
            </div>
            <div>
              <label htmlFor="cms-headline" className="text-xs text-slate-400">
                Hero Headline
              </label>
              <input
                id="cms-headline"
                type="text"
                value={cms.heroHeadline}
                onChange={(e) => setCms({ ...cms, heroHeadline: e.target.value })}
                className="w-full px-3 py-1.5 rounded bg-[#141720] border border-white/15 text-sm text-white"
              />
            </div>
            <div>
              <label htmlFor="cms-subcopy" className="text-xs text-slate-400">
                Hero Description
              </label>
              <textarea
                id="cms-subcopy"
                rows={2}
                value={cms.heroSubcopy}
                onChange={(e) => setCms({ ...cms, heroSubcopy: e.target.value })}
                className="w-full px-3 py-1.5 rounded bg-[#141720] border border-white/15 text-sm text-white"
              />
            </div>
          </div>

          <div className="p-4 rounded-md bg-[#0E1016] border border-white/10 flex flex-col gap-3">
            <span className="font-mono text-xs text-volt">FAQS &amp; RULEBOOK</span>
            <div className="flex flex-col gap-2 max-h-44 overflow-y-auto">
              {cms.faqs.map((faq) => (
                <div
                  key={faq.id}
                  className="p-2.5 rounded bg-[#141720] border border-white/10 flex items-start justify-between gap-2"
                >
                  <div>
                    <p className="text-xs font-semibold text-white">{faq.question}</p>
                    <p className="text-xs text-slate-400">{faq.answer}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setCms({ ...cms, faqs: cms.faqs.filter((f) => f.id !== faq.id) })
                    }
                    aria-label={`Delete FAQ ${faq.question}`}
                    className="text-error p-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex flex-col gap-2">
              <input
                type="text"
                value={newFaqQ}
                onChange={(e) => setNewFaqQ(e.target.value)}
                placeholder="New FAQ question..."
                className="px-3 py-1.5 rounded bg-[#141720] border border-white/15 text-xs text-white"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newFaqA}
                  onChange={(e) => setNewFaqA(e.target.value)}
                  placeholder="Answer..."
                  className="flex-1 px-3 py-1.5 rounded bg-[#141720] border border-white/15 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={addFaq}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-[#1C212E] border border-white/15 text-xs text-white cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Add
                </button>
              </div>
            </div>
          </div>
        </div>
      </form>
    );
  };

  const renderAuditLogsPanel = () => {
    const filteredLogs = auditLogs.filter((l) => {
      const q = auditQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        l.action.toLowerCase().includes(q) ||
        l.actorName.toLowerCase().includes(q) ||
        l.target.toLowerCase().includes(q) ||
        l.details.toLowerCase().includes(q)
      );
    });

    return (
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-slate-400">
            Showing {filteredLogs.length} immutable staff activity records
          </span>
          <input
            type="search"
            aria-label="Search audit logs"
            value={auditQuery}
            onChange={(e) => setAuditQuery(e.target.value)}
            placeholder="Filter by action, staff, target..."
            className="px-3 py-1.5 rounded bg-[#0E1016] border border-white/15 text-xs text-white"
          />
        </div>
        <div className="rounded border border-white/10 overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/10 bg-[#0E1016]">
                <th className="py-2 px-3 font-mono text-tertiary">TIMESTAMP</th>
                <th className="py-2 px-3 font-mono text-tertiary">STAFF</th>
                <th className="py-2 px-3 font-mono text-tertiary">ACTION</th>
                <th className="py-2 px-3 font-mono text-tertiary">TARGET &amp; DETAILS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-slate-400">
                    No audit events recorded yet.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2 px-3 font-mono text-slate-400 whitespace-nowrap">
                      {new Date(log.timestamp).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2 px-3">
                      <span className="text-white font-medium">{log.actorName}</span>{' '}
                      <span className="font-mono text-[10px] text-tertiary">
                        ({getRoleLabel(log.actorRole)})
                      </span>
                    </td>
                    <td className="py-2 px-3 font-mono text-volt">{log.action}</td>
                    <td className="py-2 px-3 text-slate-300">
                      <strong className="text-white">{log.target}</strong> — {log.details}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  if (section === 'reports') return renderReportsPanel();
  if (section === 'website') return renderWebsiteCmsPanel();
  if (section === 'audit_logs') return renderAuditLogsPanel();

  // Settings View (Core Security + Staff RBAC + Collapsed Advanced Settings & Operations)
  const saveSettings = async (patch: Partial<AdminSettingsState>) => {
    const res = await fetch('/api/admin/settings', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) {
      onFeedback(data.error || 'Unable to save settings.');
      return;
    }
    await onRefresh();
    onFeedback('Security and RBAC staff settings saved.');
  };

  const assignNewStaffRole = async (e: FormEvent) => {
    e.preventDefault();
    setStaffBusyId('create');
    try {
      const res = await fetch('/api/admin/staff', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: newStaffName.trim(),
          email: newStaffEmail.trim(),
          role: newStaffRole,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onFeedback(data.error || 'Unable to assign staff role.');
        return;
      }
      setNewStaffName('');
      setNewStaffEmail('');
      setNewStaffRole('moderator');
      await onRefresh();
      onFeedback(`Assigned ${getRoleLabel(data.staff.role)} role to ${data.staff.name}.`);
    } finally {
      setStaffBusyId(null);
    }
  };

  const updateStaffRole = async (staffId: string, staffName: string, role: AdminRole) => {
    setStaffBusyId(staffId);
    try {
      const res = await fetch(`/api/admin/staff/${staffId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ role }),
      });
      const data = await res.json();
      if (!res.ok) {
        onFeedback(data.error || 'Unable to update staff role.');
        return;
      }
      await onRefresh();
      onFeedback(`Updated ${staffName} to ${getRoleLabel(role)}.`);
    } finally {
      setStaffBusyId(null);
    }
  };

  const removeStaffRole = async (staffId: string, staffName: string, staffEmail: string) => {
    setStaffBusyId(staffId);
    try {
      const res = await fetch(`/api/admin/staff/${staffId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        onFeedback(data.error || 'Unable to remove staff role.');
        return;
      }
      void removeAdminRoleFromFirestoreByEmail(staffEmail).catch(() => undefined);
      await onRefresh();
      onFeedback(`Removed administrator role from ${staffName} (${staffEmail}).`);
    } finally {
      setStaffBusyId(null);
    }
  };

  const normalizedSelf = currentUserEmail.trim().toLowerCase();

  const advancedAccordions: {
    id: AdvancedSettingsPanel;
    title: string;
    subtitle: string;
    icon: typeof CreditCard;
    visible: boolean;
  }[] = [
    {
      id: 'payments',
      title: 'Payments & Manual UPI QR Verification',
      subtitle: 'Approve/reject UTR payment proofs, manage merchant QR config & refunds',
      icon: CreditCard,
      visible: canManagePayments,
    },
    {
      id: 'reports',
      title: `Player Reports & Ban Appeals (${reports.length})`,
      subtitle: 'Review cheating, harassment, and score dispute tickets',
      icon: Flag,
      visible: canManageReports,
    },
    {
      id: 'website',
      title: 'Public Website CMS & Branding',
      subtitle: 'Edit homepage headline, hero copy, FAQs, and partner ads',
      icon: Globe,
      visible: canManageWebsite,
    },
    {
      id: 'audit_logs',
      title: `Administrator Audit Logs (${auditLogs.length})`,
      subtitle: 'Immutable log of all admin & moderator actions',
      icon: Activity,
      visible: canViewAuditLogs,
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* Core Security & RBAC Roster (Visible to Super Admins) */}
      {canManageSettings && (
        <>
          <div className="p-5 rounded-lg bg-[#141720] border border-white/10 flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <Settings className="w-5 h-5 text-volt" aria-hidden="true" />
              <h2 className="font-headline text-lg text-white">Security &amp; Admin Access</h2>
            </div>

            <label className="flex items-center justify-between p-3.5 rounded-md bg-[#0E1016] border border-white/10 cursor-pointer">
              <div>
                <span className="font-semibold text-sm text-white">
                  Require Two-Factor Authentication (2FA)
                </span>
                <p className="text-xs text-slate-400">
                  Enforce 6-digit OTP verification on every administrator sign-in.
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.requireTwoFactor}
                onChange={(e) => void saveSettings({ requireTwoFactor: e.target.checked })}
              />
            </label>
          </div>

          <div className="p-5 rounded-lg bg-[#141720] border border-white/10 flex flex-col gap-4">
            <div>
              <span className="font-mono text-xs text-tertiary">
                STAFF RBAC ROSTER ({settings.staffRoster.length})
              </span>
              <p className="text-xs text-slate-400 mt-0.5">
                Assign, change, or remove admin &amp; moderator roles.
              </p>
            </div>

            <form
              onSubmit={assignNewStaffRole}
              className="grid grid-cols-1 md:grid-cols-4 gap-2.5 p-3 rounded-md bg-[#0E1016] border border-white/10"
            >
              <input
                type="text"
                required
                aria-label="New staff name"
                value={newStaffName}
                onChange={(e) => setNewStaffName(e.target.value)}
                placeholder="Staff Name"
                className="px-3 py-2 rounded bg-[#141720] border border-white/15 text-xs text-white"
              />
              <input
                type="email"
                required
                aria-label="New staff email"
                value={newStaffEmail}
                onChange={(e) => setNewStaffEmail(e.target.value)}
                placeholder="Email"
                className="px-3 py-2 rounded bg-[#141720] border border-white/15 text-xs font-mono text-white"
              />
              <select
                aria-label="New staff role"
                value={newStaffRole}
                onChange={(e) => setNewStaffRole(e.target.value as AdminRole)}
                className="px-3 py-2 rounded bg-[#141720] border border-white/15 text-xs text-white"
              >
                <option value="tournament_manager">Tournament Manager</option>
                <option value="moderator">Moderator</option>
                <option value="super_admin">Super Admin</option>
              </select>
              <button
                type="submit"
                disabled={staffBusyId === 'create'}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded bg-volt text-on-volt font-semibold text-xs cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Assign Role
              </button>
            </form>

            <div className="divide-y divide-white/10">
              {settings.staffRoster.map((staff) => {
                const isPrimaryOwner = isOwnerEmail(staff.email);
                const isSelf =
                  Boolean(normalizedSelf) && staff.email.trim().toLowerCase() === normalizedSelf;
                const cannotRemove = isPrimaryOwner || isSelf;
                return (
                  <div
                    key={staff.id}
                    data-testid={`staff-row-${staff.id}`}
                    className="py-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="font-semibold text-sm text-white">{staff.name}</p>
                        {isPrimaryOwner && (
                          <span className="px-1.5 py-0.5 rounded bg-volt text-on-volt font-mono text-[10px]">
                            OWNER
                          </span>
                        )}
                        {isSelf && (
                          <span className="px-1.5 py-0.5 rounded bg-tertiary/20 border border-tertiary/40 text-tertiary font-mono text-[10px]">
                            YOU
                          </span>
                        )}
                      </div>
                      <p className="font-mono text-xs text-slate-400">{staff.email}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label={`Role for ${staff.name}`}
                        value={staff.role}
                        disabled={isPrimaryOwner || staffBusyId === staff.id}
                        onChange={(e) =>
                          void updateStaffRole(staff.id, staff.name, e.target.value as AdminRole)
                        }
                        className="px-2.5 py-1.5 rounded bg-[#0E1016] border border-white/15 text-xs text-white disabled:opacity-60"
                      >
                        <option value="super_admin">Super Admin</option>
                        <option value="tournament_manager">Tournament Manager</option>
                        <option value="moderator">Moderator</option>
                      </select>
                      <span className="inline-flex items-center gap-1 text-xs text-success">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        {getRoleLabel(staff.role)}
                      </span>
                      {cannotRemove ? (
                        <span className="font-mono text-[11px] text-slate-500 px-2 py-1">
                          {isPrimaryOwner ? 'Protected Owner' : 'Active Session'}
                        </span>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Remove role from ${staff.name}`}
                          disabled={staffBusyId === staff.id}
                          onClick={() => void removeStaffRole(staff.id, staff.name, staff.email)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#0E1016] border border-error/40 text-error hover:bg-error/10 text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Remove Role
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* Collapsed Advanced Settings & Operations */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <span className="font-mono text-xs uppercase tracking-wider text-slate-400">
            Advanced Settings &amp; Operations (Collapsed by Default)
          </span>
        </div>

        {advancedAccordions
          .filter((panel) => panel.visible)
          .map((panel) => {
            const Icon = panel.icon;
            const isOpen = openAdvanced === panel.id;
            return (
              <div
                key={panel.id}
                className="rounded-lg bg-[#141720] border border-white/10 overflow-hidden"
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenAdvanced(isOpen ? null : panel.id)}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.02] cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon className="w-4 h-4 text-tertiary shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">{panel.title}</p>
                      <p className="text-xs text-slate-400 truncate">{panel.subtitle}</p>
                    </div>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {isOpen && (
                  <div className="p-4 border-t border-white/10">
                    {panel.id === 'payments' && (
                      <AdminPaymentsSection
                        transactions={transactions}
                        gatewayConfig={gatewayConfig}
                        token={token}
                        onRefresh={onRefresh}
                        onGatewayUpdated={onGatewayUpdated || (() => undefined)}
                        onFeedback={onFeedback}
                      />
                    )}
                    {panel.id === 'reports' && renderReportsPanel()}
                    {panel.id === 'website' && renderWebsiteCmsPanel()}
                    {panel.id === 'audit_logs' && renderAuditLogsPanel()}
                  </div>
                )}
              </div>
            );
          })}
      </div>
    </div>
  );
}
