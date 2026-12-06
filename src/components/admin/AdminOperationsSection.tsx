import {
  Activity,
  Bell,
  CheckCircle2,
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
import { getRoleLabel } from '../../utils/adminLogic';
import { isOwnerEmail } from '../../utils/badgeLogic';
import {
  AdminRole,
  AdminSettingsState,
  AdminTournament,
  AnnouncementCategory,
  AnnouncementItem,
  AuditLogEntry,
  PlayerReport,
  ReportStatus,
  WebsiteSettings,
} from '../../utils/adminTypes';

interface AdminOperationsSectionProps {
  section: 'reports' | 'announcements' | 'website' | 'settings' | 'audit_logs';
  reports: PlayerReport[];
  announcements: AnnouncementItem[];
  website: WebsiteSettings;
  tournaments: AdminTournament[];
  settings: AdminSettingsState;
  auditLogs: AuditLogEntry[];
  currentUserEmail?: string;
  token: string;
  onRefresh: () => Promise<void>;
  onFeedback: (msg: string) => void;
}

export function AdminOperationsSection({
  section,
  reports,
  announcements,
  website,
  tournaments,
  settings,
  auditLogs,
  currentUserEmail = '',
  token,
  onRefresh,
  onFeedback,
}: AdminOperationsSectionProps) {
  // Announcements state
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMessage, setNotifMessage] = useState('');
  const [notifCategory, setNotifCategory] = useState<AnnouncementCategory>('announcement');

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

  if (section === 'reports') {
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
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <Flag className="w-5 h-5 text-magenta" aria-hidden="true" />
          <h2 className="font-headline text-title-lg text-on-surface">
            Player Reports &amp; Ban Appeals ({reports.length})
          </h2>
        </div>

        {reports.length === 0 ? (
          <div className="p-6 rounded-md bg-surface-container border border-outline-variant/50 text-center font-body text-body-md text-outline">
            No player reports or ban appeals have been filed yet.
          </div>
        ) : (
          reports.map((rep) => (
          <article
            key={rep.id}
            className="p-4 rounded-md bg-surface-container border border-outline-variant/60 flex flex-col gap-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-magenta text-on-magenta font-label text-xs uppercase">
                  {rep.type.replace('_', ' ')}
                </span>
                <span className="font-title text-on-surface">
                  Target: {rep.targetName}
                </span>
                <span className="font-mono text-xs text-outline">
                  · By {rep.reporterIgn} · {rep.tournamentTitle}
                </span>
              </div>
              <span className="font-mono text-xs text-tertiary uppercase">{rep.status}</span>
            </div>

            <p className="text-sm text-on-surface-variant">{rep.summary}</p>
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
                className="flex-1 min-w-[200px] px-3 py-1.5 rounded bg-surface-container-lowest border border-outline-variant text-sm text-on-surface"
              />
              <button
                type="button"
                onClick={() => updateReport(rep.id, 'resolved')}
                className="px-3 py-1.5 rounded bg-success text-on-success font-label text-xs cursor-pointer"
              >
                Resolve
              </button>
              <button
                type="button"
                onClick={() => updateReport(rep.id, 'dismissed')}
                className="px-3 py-1.5 rounded bg-surface-container-high border border-outline-variant text-on-surface-variant font-label text-xs cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </article>
          ))
        )}
      </div>
    );
  }

  if (section === 'announcements') {
    const handleSend = async (e: FormEvent) => {
      e.preventDefault();
      if (!notifTitle.trim() || !notifMessage.trim()) return;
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
          published: true,
        }),
      });
      if (res.ok) {
        setNotifTitle('');
        setNotifMessage('');
        await onRefresh();
        onFeedback('Notification published and synced to public alerts.');
      }
    };

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSend}
          className="lg:col-span-5 p-5 rounded-md bg-surface-container border border-primary-container/60 flex flex-col gap-3"
        >
          <div className="flex items-center gap-2">
            <Bell className="w-5 h-5 text-volt" aria-hidden="true" />
            <h2 className="font-headline text-title-lg text-on-surface">
              Dispatch Notification / Announcement
            </h2>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="ann-cat" className="font-label text-xs text-outline">
              NOTIFICATION TYPE
            </label>
            <select
              id="ann-cat"
              value={notifCategory}
              onChange={(e) => setNotifCategory(e.target.value as AnnouncementCategory)}
              className="px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-sm text-on-surface"
            >
              <option value="announcement">Tournament Announcement</option>
              <option value="registration">Registration Confirmation</option>
              <option value="room_credentials">Room Credentials Alert</option>
              <option value="reminder">Match Reminder</option>
              <option value="results">Result Notification</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="ann-title" className="font-label text-xs text-outline">
              HEADLINE
            </label>
            <input
              id="ann-title"
              type="text"
              value={notifTitle}
              onChange={(e) => setNotifTitle(e.target.value)}
              placeholder="e.g. Room Keys Released for Group A"
              className="px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-sm text-on-surface"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="ann-msg" className="font-label text-xs text-outline">
              MESSAGE BODY
            </label>
            <textarea
              id="ann-msg"
              rows={3}
              value={notifMessage}
              onChange={(e) => setNotifMessage(e.target.value)}
              placeholder="Enter notification details for registered squads..."
              className="px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-sm text-on-surface"
            />
          </div>

          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded bg-volt text-on-volt border-2 border-on-volt font-label text-label-md cursor-pointer"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            Broadcast to Players
          </button>
        </form>

        <div className="lg:col-span-7 flex flex-col gap-3">
          <h3 className="font-headline text-title-md text-on-surface">
            Sent Announcements ({announcements.length})
          </h3>
          {announcements.length === 0 ? (
            <div className="p-6 rounded-md bg-surface-container border border-outline-variant/50 text-center font-body text-body-md text-outline">
              No announcements broadcast yet.
            </div>
          ) : (
            announcements.map((a) => (
              <article
                key={a.id}
                className="p-4 rounded-md bg-surface-container border border-outline-variant/50 flex flex-col gap-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-title text-on-surface">{a.title}</span>
                  <span className="px-2 py-0.5 rounded bg-surface-container-lowest border border-tertiary/40 font-mono text-[10px] text-tertiary uppercase">
                    {a.category}
                  </span>
                </div>
                <p className="text-sm text-on-surface-variant">{a.message}</p>
                <span className="font-mono text-[11px] text-outline">
                  {a.authorName} · {new Date(a.sentAt).toLocaleString('en-IN')}
                </span>
              </article>
            ))
          )}
        </div>
      </div>
    );
  }

  if (section === 'website') {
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
        onFeedback('Public website branding, banners, games & FAQs synchronized.');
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
      <form onSubmit={saveCms} className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Globe className="w-5 h-5 text-tertiary" aria-hidden="true" />
            <h2 className="font-headline text-title-lg text-on-surface">
              Public Website Content &amp; Branding CMS
            </h2>
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded bg-volt text-on-volt border-2 border-on-volt font-label text-label-md cursor-pointer"
          >
            <Save className="w-4 h-4" aria-hidden="true" />
            Save &amp; Sync Public Site
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Branding & Hero Banner */}
          <div className="p-4 rounded-md bg-surface-container border border-outline-variant/60 flex flex-col gap-3">
            <span className="font-label text-label-md text-tertiary">
              BRANDING, CONTACT &amp; HERO BANNER
            </span>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="cms-brand" className="text-xs text-outline">
                  Brand Name
                </label>
                <input
                  id="cms-brand"
                  type="text"
                  value={cms.brandName}
                  onChange={(e) => setCms({ ...cms, brandName: e.target.value })}
                  className="w-full px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-sm"
                />
              </div>
              <div>
                <label htmlFor="cms-email" className="text-xs text-outline">
                  Contact Email
                </label>
                <input
                  id="cms-email"
                  type="email"
                  value={cms.contactEmail}
                  onChange={(e) => setCms({ ...cms, contactEmail: e.target.value })}
                  className="w-full px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-sm"
                />
              </div>
            </div>
            <div>
              <label htmlFor="cms-headline" className="text-xs text-outline">
                Hero Headline
              </label>
              <input
                id="cms-headline"
                type="text"
                value={cms.heroHeadline}
                onChange={(e) => setCms({ ...cms, heroHeadline: e.target.value })}
                className="w-full px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-sm"
              />
            </div>
            <div>
              <label htmlFor="cms-subcopy" className="text-xs text-outline">
                Hero Description
              </label>
              <textarea
                id="cms-subcopy"
                rows={2}
                value={cms.heroSubcopy}
                onChange={(e) => setCms({ ...cms, heroSubcopy: e.target.value })}
                className="w-full px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-sm"
              />
            </div>
          </div>

          {/* Supported Games & Featured Tournaments */}
          <div className="p-4 rounded-md bg-surface-container border border-outline-variant/60 flex flex-col gap-3">
            <span className="font-label text-label-md text-volt">
              SUPPORTED GAMES &amp; FEATURED BRACKETS
            </span>
            <div className="grid grid-cols-2 gap-2">
              {cms.supportedGames.map((g, idx) => (
                <label
                  key={g.id}
                  className="flex items-center justify-between p-2 rounded bg-surface-container-low border border-outline-variant/40 text-sm cursor-pointer"
                >
                  <span>{g.name}</span>
                  <input
                    type="checkbox"
                    checked={g.enabled}
                    onChange={(e) => {
                      const next = [...cms.supportedGames];
                      next[idx] = { ...g, enabled: e.target.checked };
                      setCms({ ...cms, supportedGames: next });
                    }}
                  />
                </label>
              ))}
            </div>

            <span className="font-label text-xs text-outline mt-1">FEATURED ON HOMEPAGE</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto">
              {tournaments.map((t) => {
                const checked = cms.featuredTournamentIds.includes(t.id);
                return (
                  <label
                    key={t.id}
                    className="flex items-center gap-2 p-2 rounded bg-surface-container-low border border-outline-variant/40 text-xs cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? [...cms.featuredTournamentIds, t.id]
                          : cms.featuredTournamentIds.filter((id) => id !== t.id);
                        setCms({ ...cms, featuredTournamentIds: next });
                      }}
                    />
                    <span className="truncate">{t.title}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        {/* FAQs & Sponsor Ads */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="p-4 rounded-md bg-surface-container border border-outline-variant/60 flex flex-col gap-3">
            <span className="font-label text-label-md text-tertiary">FAQS &amp; RULEBOOK CONTENT</span>
            {cms.faqs.map((faq) => (
              <div
                key={faq.id}
                className="p-2.5 rounded bg-surface-container-low border border-outline-variant/40 flex items-start justify-between gap-2"
              >
                <div>
                  <p className="font-title text-sm text-on-surface">{faq.question}</p>
                  <p className="text-xs text-on-surface-variant">{faq.answer}</p>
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
            <div className="flex flex-col gap-2 pt-1">
              <input
                type="text"
                value={newFaqQ}
                onChange={(e) => setNewFaqQ(e.target.value)}
                placeholder="New FAQ question..."
                className="px-3 py-1.5 rounded bg-surface-container-lowest border border-outline-variant text-sm"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newFaqA}
                  onChange={(e) => setNewFaqA(e.target.value)}
                  placeholder="Answer..."
                  className="flex-1 px-3 py-1.5 rounded bg-surface-container-lowest border border-outline-variant text-sm"
                />
                <button
                  type="button"
                  onClick={addFaq}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-primary-container text-on-primary-container text-xs font-label cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Add FAQ
                </button>
              </div>
            </div>
          </div>

          <div className="p-4 rounded-md bg-surface-container border border-outline-variant/60 flex flex-col gap-3">
            <span className="font-label text-label-md text-magenta">
              SPONSORED ADVERTISEMENT SLOTS
            </span>
            {cms.ads.length === 0 ? (
              <p className="py-4 text-center font-body text-sm text-outline">
                No sponsor advertisement slots configured yet.
              </p>
            ) : (
              cms.ads.map((ad, idx) => (
                <div
                  key={ad.id}
                  className="p-3 rounded bg-surface-container-low border border-outline-variant/40 flex items-center justify-between gap-2"
                >
                  <div>
                    <p className="font-title text-sm text-on-surface">{ad.title}</p>
                    <p className="font-mono text-xs text-outline">
                      {ad.sponsorName} · {ad.ctaLabel}
                    </p>
                  </div>
                  <label className="flex items-center gap-1.5 text-xs text-tertiary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ad.active}
                      onChange={(e) => {
                        const next = [...cms.ads];
                        next[idx] = { ...ad, active: e.target.checked };
                        setCms({ ...cms, ads: next });
                      }}
                    />
                    Active
                  </label>
                </div>
              ))
            )}
          </div>
        </div>
      </form>
    );
  }

  if (section === 'settings') {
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
          headers: {
            Authorization: `Bearer ${token}`,
          },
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

    return (
      <div className="flex flex-col gap-6">
        <div className="p-4 rounded-md bg-surface-container border border-primary-container/60 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <Settings className="w-5 h-5 text-volt" aria-hidden="true" />
            <h2 className="font-headline text-title-lg text-on-surface">
              Security &amp; 2FA Enforcement
            </h2>
          </div>

          <label className="flex items-center justify-between p-3 rounded bg-surface-container-low border border-outline-variant/40 cursor-pointer">
            <div>
              <span className="font-title text-sm text-on-surface">
                Require Two-Factor Authentication (2FA) for Admin Sign-In
              </span>
              <p className="text-xs text-outline">
                All Super Admins, Tournament Managers, and Moderators must verify a 6-digit OTP challenge.
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.requireTwoFactor}
              onChange={(e) => saveSettings({ requireTwoFactor: e.target.checked })}
            />
          </label>
        </div>

        <div className="p-4 rounded-md bg-surface-container border border-outline-variant/60 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-label text-label-md text-tertiary">
                STAFF RBAC ROSTER ({settings.staffRoster.length})
              </span>
              <p className="text-xs text-outline mt-0.5">
                Assign, update, or remove admin/staff roles. Removed staff immediately lose admin session access.
              </p>
            </div>
          </div>

          {/* Add Staff Role Form */}
          <form
            onSubmit={assignNewStaffRole}
            className="grid grid-cols-1 md:grid-cols-4 gap-2.5 p-3 rounded bg-surface-container-low border border-outline-variant/40"
          >
            <input
              type="text"
              required
              aria-label="New staff name"
              value={newStaffName}
              onChange={(e) => setNewStaffName(e.target.value)}
              placeholder="Staff Name (e.g. Vikram Rao)"
              className="px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-xs text-on-surface"
            />
            <input
              type="email"
              required
              aria-label="New staff email"
              value={newStaffEmail}
              onChange={(e) => setNewStaffEmail(e.target.value)}
              placeholder="Email (e.g. vikram@gmail.com)"
              className="px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-xs font-mono text-on-surface"
            />
            <select
              aria-label="New staff role"
              value={newStaffRole}
              onChange={(e) => setNewStaffRole(e.target.value as AdminRole)}
              className="px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-xs font-label text-on-surface"
            >
              <option value="tournament_manager">Tournament Manager</option>
              <option value="moderator">Moderator</option>
              <option value="super_admin">Super Admin</option>
            </select>
            <button
              type="submit"
              disabled={staffBusyId === 'create'}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded bg-volt text-on-volt border border-on-volt font-label text-xs cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Assign Role
            </button>
          </form>

          <div className="divide-y divide-outline-variant/30">
            {settings.staffRoster.map((staff) => {
              const isPrimaryOwner = isOwnerEmail(staff.email);
              const isSelf = Boolean(normalizedSelf) && staff.email.trim().toLowerCase() === normalizedSelf;
              const cannotRemove = isPrimaryOwner || isSelf;
              return (
                <div
                  key={staff.id}
                  data-testid={`staff-row-${staff.id}`}
                  className="py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-title text-sm text-on-surface">{staff.name}</p>
                      {isPrimaryOwner && (
                        <span className="px-1.5 py-0.5 rounded bg-volt text-on-volt font-label text-[10px]">
                          OWNER
                        </span>
                      )}
                      {isSelf && (
                        <span className="px-1.5 py-0.5 rounded bg-tertiary/20 border border-tertiary/50 text-tertiary font-mono text-[10px]">
                          YOU
                        </span>
                      )}
                    </div>
                    <p className="font-mono text-xs text-outline">{staff.email}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`Role for ${staff.name}`}
                      value={staff.role}
                      disabled={isPrimaryOwner || staffBusyId === staff.id}
                      onChange={(e) =>
                        void updateStaffRole(staff.id, staff.name, e.target.value as AdminRole)
                      }
                      className="px-2.5 py-1.5 rounded bg-surface-container-lowest border border-outline-variant text-xs font-label disabled:opacity-60"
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
                      <span className="font-mono text-[11px] text-outline px-2 py-1">
                        {isPrimaryOwner ? 'Protected Owner' : 'Active Session'}
                      </span>
                    ) : (
                      <button
                        type="button"
                        aria-label={`Remove role from ${staff.name}`}
                        disabled={staffBusyId === staff.id}
                        onClick={() => void removeStaffRole(staff.id, staff.name, staff.email)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-surface-container-lowest border border-error/60 text-error hover:bg-error/10 font-label text-xs cursor-pointer disabled:opacity-50"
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
      </div>
    );
  }

  // Audit Logs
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
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Activity className="w-5 h-5 text-tertiary" aria-hidden="true" />
          <h2 className="font-headline text-title-lg text-on-surface">
            Immutable Administrator Audit Logs ({filteredLogs.length})
          </h2>
        </div>
        <input
          type="search"
          aria-label="Search audit logs"
          value={auditQuery}
          onChange={(e) => setAuditQuery(e.target.value)}
          placeholder="Filter by action, staff, target..."
          className="px-3 py-2 rounded bg-surface-container border border-outline-variant text-sm text-on-surface"
        />
      </div>

      <div className="rounded-md bg-surface-container border border-outline-variant/50 overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-outline-variant/40 bg-surface-container-low">
              <th className="py-2.5 px-4 font-label text-xs text-tertiary">TIMESTAMP</th>
              <th className="py-2.5 px-4 font-label text-xs text-tertiary">STAFF ACTOR</th>
              <th className="py-2.5 px-4 font-label text-xs text-tertiary">ACTION</th>
              <th className="py-2.5 px-4 font-label text-xs text-tertiary">TARGET &amp; DETAILS</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant/30 text-sm">
            {filteredLogs.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-6 px-4 text-center font-body text-outline">
                  No audit events recorded yet.
                </td>
              </tr>
            ) : (
              filteredLogs.map((log) => (
                <tr key={log.id}>
                  <td className="py-2.5 px-4 font-mono text-xs text-outline whitespace-nowrap tabular-nums">
                    {new Date(log.timestamp).toLocaleString('en-IN')}
                  </td>
                  <td className="py-2.5 px-4">
                    <div className="text-on-surface font-medium">{log.actorName}</div>
                    <div className="font-mono text-[11px] text-tertiary">
                      {getRoleLabel(log.actorRole)}
                    </div>
                  </td>
                  <td className="py-2.5 px-4 font-mono text-xs text-volt">{log.action}</td>
                  <td className="py-2.5 px-4 text-on-surface-variant">
                    <span className="font-semibold text-on-surface">{log.target}</span> — {log.details}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
