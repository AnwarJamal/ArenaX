import {
  Ban,
  CheckCircle2,
  Copy,
  Edit3,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { FormEvent, useMemo, useState } from 'react';
import { GameId } from '../../data/arenaxData';
import { uploadMediaToFirebaseStorage } from '../../firebase';
import { filterSortPaginate, hasPermission, isRegistrationClosed } from '../../utils/adminLogic';
import {
  AdminRole,
  AdminTournament,
  AdminTournamentStatus,
  TournamentFormat,
} from '../../utils/adminTypes';
import { formatInr } from '../../utils/paymentLogic';

interface AdminTournamentsSectionProps {
  tournaments: AdminTournament[];
  userRole: AdminRole;
  token: string;
  onRefresh: () => Promise<void>;
  onFeedback: (msg: string) => void;
}

interface TournamentFormState {
  id?: string;
  title: string;
  gameId: GameId;
  format: TournamentFormat;
  mapOrFormat: string;
  matchMode: string;
  maxSlots: number;
  maxPlayers: number;
  registrationOpensAt: string;
  registrationClosesAt: string;
  matchDateTimeIst: string;
  entryFeeInr: number;
  sponsorReward: string;
  rulesText: string;
  eligibilityText: string;
  bannerUrl: string;
  featured: boolean;
  published: boolean;
  status: AdminTournamentStatus;
  autoCloseOnFull: boolean;
}

const DEFAULT_FORM: TournamentFormState = {
  title: '',
  gameId: 'free-fire-max',
  format: 'Squad',
  mapOrFormat: 'Bermuda + Purgatory (BO4)',
  matchMode: 'Battle Royale · Squad',
  maxSlots: 48,
  maxPlayers: 192,
  registrationOpensAt: '2026-12-01T10:00',
  registrationClosesAt: '2026-12-08T19:30',
  matchDateTimeIst: 'Dec 08 · 20:00 IST',
  entryFeeInr: 0,
  sponsorReward: 'Sponsored Trophy + Gear Kit',
  rulesText: 'Handheld devices only. Zero emulators. Screen recording mandatory for 48h.',
  eligibilityText: '18+ or ages 13–17 with verified parent/guardian consent.',
  bannerUrl: '/src/assets/images/game_freefire_max_1796130387529.jpg',
  featured: true,
  published: true,
  status: 'upcoming',
  autoCloseOnFull: true,
};

export function AdminTournamentsSection({
  tournaments,
  userRole,
  token,
  onRefresh,
  onFeedback,
}: AdminTournamentsSectionProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AdminTournamentStatus>('all');
  const [sortBy, setSortBy] = useState<'title' | 'fee' | 'slots'>('title');
  const [page, setPage] = useState(1);

  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);
  const [form, setForm] = useState<TournamentFormState>(DEFAULT_FORM);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);

  const [confirmAction, setConfirmAction] = useState<{
    type: 'cancel' | 'delete';
    tournament: AdminTournament;
  } | null>(null);

  const canManage = hasPermission(userRole, 'manage_tournaments');
  const canDelete = hasPermission(userRole, 'delete_tournament');

  const paged = useMemo(() => {
    const q = search.trim().toLowerCase();
    return filterSortPaginate(tournaments, {
      predicate: (t) => {
        if (statusFilter !== 'all' && t.status !== statusFilter) return false;
        if (!q) return true;
        return (
          t.title.toLowerCase().includes(q) ||
          t.gameLabel.toLowerCase().includes(q) ||
          t.mapOrFormat.toLowerCase().includes(q)
        );
      },
      comparator: (a, b) => {
        if (sortBy === 'fee') return b.entryFeeInr - a.entryFeeInr;
        if (sortBy === 'slots') return b.registeredSlots - a.registeredSlots;
        return a.title.localeCompare(b.title);
      },
      page,
      pageSize: 6,
    });
  }, [tournaments, search, statusFilter, sortBy, page]);

  const openCreateWizard = () => {
    setForm(DEFAULT_FORM);
    setWizardStep(1);
    setFormError('');
    setWizardOpen(true);
  };

  const openEditWizard = (t: AdminTournament) => {
    setForm({
      id: t.id,
      title: t.title,
      gameId: t.gameId,
      format: t.format,
      mapOrFormat: t.mapOrFormat,
      matchMode: t.matchMode,
      maxSlots: t.maxSlots,
      maxPlayers: t.maxPlayers,
      registrationOpensAt: t.registrationOpensAt,
      registrationClosesAt: t.registrationClosesAt,
      matchDateTimeIst: t.matchDateTimeIst,
      entryFeeInr: t.entryFeeInr,
      sponsorReward: t.sponsorReward,
      rulesText: t.rulesText,
      eligibilityText: t.eligibilityText,
      bannerUrl: t.bannerUrl,
      featured: t.featured,
      published: t.published,
      status: t.status,
      autoCloseOnFull: t.autoCloseOnFull,
    });
    setWizardStep(1);
    setFormError('');
    setWizardOpen(true);
  };

  const handleBannerUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadingBanner(true);
    setFormError('');
    try {
      const uploaded = await uploadMediaToFirebaseStorage(file, 'banners');
      if (uploaded.source === 'local_preview') {
        const res = await fetch('/api/admin/upload', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ dataUrl: uploaded.url, filename: file.name }),
        });
        const data = await res.json();
        if (!res.ok) {
          setFormError(data.error || 'Banner upload failed validation.');
          return;
        }
        setForm((prev) => ({ ...prev, bannerUrl: data.url }));
      } else {
        setForm((prev) => ({ ...prev, bannerUrl: uploaded.url }));
      }
      onFeedback('Tournament banner uploaded.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to process banner file.');
    } finally {
      setUploadingBanner(false);
    }
  };

  const handleSaveWizard = async (e: FormEvent, publishMode: boolean) => {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      const payload = {
        ...form,
        published: publishMode,
        status: publishMode
          ? form.status === 'draft'
            ? 'upcoming'
            : form.status
          : 'draft',
      };
      const url = form.id ? `/api/admin/tournaments/${form.id}` : '/api/admin/tournaments';
      const method = form.id ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || 'Failed to save tournament.');
        return;
      }
      setWizardOpen(false);
      await onRefresh();
      onFeedback(
        publishMode
          ? `Published "${data.tournament.title}" to public ArenaX site.`
          : `Saved "${data.tournament.title}" as draft.`
      );
    } catch {
      setFormError('Network error saving tournament.');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async (t: AdminTournament) => {
    const res = await fetch(`/api/admin/tournaments/${t.id}/duplicate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      await onRefresh();
      onFeedback(`Duplicated "${t.title}" as draft.`);
    }
  };

  const executeConfirmAction = async () => {
    if (!confirmAction) return;
    const { type, tournament } = confirmAction;
    const url =
      type === 'cancel'
        ? `/api/admin/tournaments/${tournament.id}/cancel`
        : `/api/admin/tournaments/${tournament.id}`;
    const method = type === 'cancel' ? 'POST' : 'DELETE';
    const res = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setConfirmAction(null);
      await onRefresh();
      onFeedback(
        type === 'cancel'
          ? `Cancelled "${tournament.title}".`
          : `Deleted "${tournament.title}".`
      );
    } else {
      const data = await res.json().catch(() => ({}));
      onFeedback(data.error || 'Action denied.');
      setConfirmAction(null);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-xs">
            <Search
              className="w-4 h-4 text-outline absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search tournaments"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search title, game, map..."
              className="w-full pl-9 pr-3 py-2 rounded bg-surface-container border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-tertiary"
            />
          </div>
          <select
            aria-label="Filter tournament status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'all' | AdminTournamentStatus);
              setPage(1);
            }}
            className="px-3 py-2 rounded bg-surface-container border border-outline-variant text-sm text-on-surface"
          >
            <option value="all">All Statuses</option>
            <option value="live">Live</option>
            <option value="upcoming">Upcoming</option>
            <option value="draft">Draft</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <select
            aria-label="Sort tournaments"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'title' | 'fee' | 'slots')}
            className="px-3 py-2 rounded bg-surface-container border border-outline-variant text-sm text-on-surface"
          >
            <option value="title">Sort: Title</option>
            <option value="fee">Sort: Highest Fee</option>
            <option value="slots">Sort: Most Slots Filled</option>
          </select>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={openCreateWizard}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[3px_3px_0_0] shadow-magenta font-label text-label-md whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Create Tournament
          </button>
        )}
      </div>

      {/* Responsive Table */}
      <div className="rounded-md bg-surface-container border border-outline-variant/50 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-outline-variant/50 bg-surface-container-low">
                <th className="py-3 px-4 font-label text-label-md text-tertiary">TOURNAMENT</th>
                <th className="py-3 px-4 font-label text-label-md text-tertiary">FORMAT / IST</th>
                <th className="py-3 px-4 font-label text-label-md text-tertiary text-right">FEE (INR)</th>
                <th className="py-3 px-4 font-label text-label-md text-tertiary text-right">SLOTS</th>
                <th className="py-3 px-4 font-label text-label-md text-tertiary">STATE</th>
                <th className="py-3 px-4 font-label text-label-md text-tertiary text-right">ACTIONS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/30">
              {paged.rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-on-surface-variant">
                    No tournaments match your filter.
                  </td>
                </tr>
              ) : (
                paged.rows.map((t) => {
                  const closed = isRegistrationClosed(t);
                  return (
                    <tr key={t.id} className="hover:bg-surface-container-high/50">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <img
                            src={t.bannerUrl}
                            alt=""
                            className="w-12 h-9 rounded object-cover border border-outline-variant/50 shrink-0"
                          />
                          <div>
                            <p className="font-title text-title-md text-on-surface">{t.title}</p>
                            <p className="font-mono text-[11px] text-tertiary">{t.gameLabel}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <p className="text-sm text-on-surface">{t.format} · {t.mapOrFormat}</p>
                        <p className="font-mono text-[11px] text-outline">{t.matchDateTimeIst}</p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-mono-sm text-volt tabular-nums">
                        {t.entryFeeInr === 0 ? 'FREE (₹0)' : formatInr(t.entryFeeInr)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-mono-sm tabular-nums">
                        <span className="text-on-surface">
                          {t.registeredSlots}/{t.maxSlots}
                        </span>
                        {closed && (
                          <span className="block text-[10px] text-warning">CLOSED/FULL</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded font-label text-[11px] uppercase ${
                            t.status === 'live'
                              ? 'bg-magenta text-on-magenta'
                              : t.status === 'upcoming'
                              ? 'bg-tertiary text-on-tertiary'
                              : t.status === 'completed'
                              ? 'bg-success/20 text-success border border-success/50'
                              : t.status === 'cancelled'
                              ? 'bg-error/20 text-error border border-error/50'
                              : 'bg-surface-container-lowest text-outline border border-outline-variant'
                          }`}
                        >
                          {t.published ? t.status : 'draft'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditWizard(t)}
                            aria-label={`Edit ${t.title}`}
                            className="p-1.5 rounded bg-surface-container-high border border-outline-variant hover:border-tertiary text-on-surface cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicate(t)}
                            aria-label={`Duplicate ${t.title}`}
                            className="p-1.5 rounded bg-surface-container-high border border-outline-variant hover:border-volt text-volt cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          {t.status !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={() => setConfirmAction({ type: 'cancel', tournament: t })}
                              aria-label={`Cancel ${t.title}`}
                              className="p-1.5 rounded bg-surface-container-high border border-outline-variant hover:border-warning text-warning cursor-pointer"
                            >
                              <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setConfirmAction({ type: 'delete', tournament: t })}
                              aria-label={`Delete ${t.title}`}
                              className="p-1.5 rounded bg-surface-container-high border border-outline-variant hover:border-error text-error cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-outline-variant/40 flex items-center justify-between text-xs text-outline">
          <span>
            Showing {paged.rows.length} of {paged.total} tournaments · Page {paged.page} of {paged.totalPages}
          </span>
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={paged.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-2.5 py-1 rounded bg-surface-container-lowest border border-outline-variant text-on-surface disabled:opacity-40 cursor-pointer"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={paged.page >= paged.totalPages}
              onClick={() => setPage((p) => Math.min(paged.totalPages, p + 1))}
              className="px-2.5 py-1 rounded bg-surface-container-lowest border border-outline-variant text-on-surface disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Tournament Creation / Edit Wizard Modal with Live Preview */}
      {wizardOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="wizard-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-sm"
        >
          <div className="w-full max-w-5xl rounded-lg bg-surface-container border-2 border-primary-container shadow-[6px_6px_0_0] shadow-tertiary p-5 sm:p-6 max-h-[92vh] overflow-y-auto flex flex-col gap-5">
            <div className="flex items-center justify-between border-b border-outline-variant/40 pb-3">
              <div>
                <span className="font-label text-label-md text-tertiary">
                  TOURNAMENT CREATION WIZARD · STEP {wizardStep} OF 3
                </span>
                <h2 id="wizard-title" className="font-headline text-headline-md text-on-surface">
                  {form.id ? `Edit: ${form.title}` : 'New Tournament Bracket'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setWizardOpen(false)}
                aria-label="Close wizard"
                className="p-2 rounded bg-surface-container-high text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {/* Wizard Steps Tab Bar */}
            <div className="flex flex-wrap gap-2">
              {[
                { id: 1 as const, label: '1. Core & Format' },
                { id: 2 as const, label: '2. IST Schedule, Fees & Slots' },
                { id: 3 as const, label: '3. Banner, Rules & Publish' },
              ].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setWizardStep(s.id)}
                  className={`px-3 py-1.5 rounded font-label text-label-md border cursor-pointer ${
                    wizardStep === s.id
                      ? 'bg-volt text-on-volt border-on-volt'
                      : 'bg-surface-container-low text-on-surface-variant border-outline-variant'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Form Fields */}
              <form
                onSubmit={(e) => handleSaveWizard(e, true)}
                className="lg:col-span-7 flex flex-col gap-4"
              >
                {wizardStep === 1 && (
                  <>
                    <div className="flex flex-col gap-1">
                      <label htmlFor="wiz-title" className="font-label text-label-md text-on-surface-variant">
                        TOURNAMENT TITLE
                      </label>
                      <input
                        id="wiz-title"
                        type="text"
                        value={form.title}
                        onChange={(e) => setForm({ ...form, title: e.target.value })}
                        placeholder="e.g. Neon Rush Squad Cup"
                        className="w-full px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-on-surface"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1">
                        <label htmlFor="wiz-game" className="font-label text-label-md text-on-surface-variant">
                          GAME TITLE
                        </label>
                        <select
                          id="wiz-game"
                          value={form.gameId}
                          onChange={(e) => setForm({ ...form, gameId: e.target.value as GameId })}
                          className="w-full px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-on-surface"
                        >
                          <option value="free-fire-max">Free Fire MAX</option>
                        </select>
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="wiz-format" className="font-label text-label-md text-on-surface-variant">
                          FORMAT
                        </label>
                        <select
                          id="wiz-format"
                          value={form.format}
                          onChange={(e) =>
                            setForm({ ...form, format: e.target.value as TournamentFormat })
                          }
                          className="w-full px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-on-surface"
                        >
                          <option value="Solo">Solo</option>
                          <option value="Duo">Duo</option>
                          <option value="Squad">Squad</option>
                          <option value="5v5">5v5</option>
                        </select>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1">
                        <label htmlFor="wiz-map" className="font-label text-label-md text-on-surface-variant">
                          MAP / BRACKET FORMAT
                        </label>
                        <input
                          id="wiz-map"
                          type="text"
                          value={form.mapOrFormat}
                          onChange={(e) => setForm({ ...form, mapOrFormat: e.target.value })}
                          className="w-full px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-on-surface"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="wiz-mode" className="font-label text-label-md text-on-surface-variant">
                          MATCH MODE
                        </label>
                        <input
                          id="wiz-mode"
                          type="text"
                          value={form.matchMode}
                          onChange={(e) => setForm({ ...form, matchMode: e.target.value })}
                          className="w-full px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-on-surface"
                        />
                      </div>
                    </div>
                  </>
                )}

                {wizardStep === 2 && (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1">
                        <label htmlFor="wiz-slots" className="font-label text-label-md text-on-surface-variant">
                          MAX TEAMS / SLOTS
                        </label>
                        <input
                          id="wiz-slots"
                          type="number"
                          min={2}
                          max={512}
                          value={form.maxSlots}
                          onChange={(e) => setForm({ ...form, maxSlots: Number(e.target.value) })}
                          className="w-full px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-on-surface font-mono"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="wiz-players" className="font-label text-label-md text-on-surface-variant">
                          MAX PLAYERS
                        </label>
                        <input
                          id="wiz-players"
                          type="number"
                          min={2}
                          max={2048}
                          value={form.maxPlayers}
                          onChange={(e) => setForm({ ...form, maxPlayers: Number(e.target.value) })}
                          className="w-full px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-on-surface font-mono"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1">
                        <label htmlFor="wiz-reg-open" className="font-label text-label-md text-on-surface-variant">
                          REG OPENS (IST)
                        </label>
                        <input
                          id="wiz-reg-open"
                          type="datetime-local"
                          value={form.registrationOpensAt}
                          onChange={(e) =>
                            setForm({ ...form, registrationOpensAt: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-on-surface font-mono text-sm"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="wiz-reg-close" className="font-label text-label-md text-on-surface-variant">
                          REG CLOSES (IST)
                        </label>
                        <input
                          id="wiz-reg-close"
                          type="datetime-local"
                          value={form.registrationClosesAt}
                          onChange={(e) =>
                            setForm({ ...form, registrationClosesAt: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-on-surface font-mono text-sm"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col gap-1">
                      <label htmlFor="wiz-ist" className="font-label text-label-md text-on-surface-variant">
                        MATCH DATE &amp; TIME (IST DISPLAY)
                      </label>
                      <input
                        id="wiz-ist"
                        type="text"
                        value={form.matchDateTimeIst}
                        onChange={(e) => setForm({ ...form, matchDateTimeIst: e.target.value })}
                        placeholder="Dec 08 · 20:00 IST"
                        className="w-full px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-on-surface font-mono"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1">
                        <label htmlFor="wiz-fee" className="font-label text-label-md text-on-surface-variant">
                          FIXED EVENT FEE (₹0 = FREE)
                        </label>
                        <input
                          id="wiz-fee"
                          type="number"
                          min={0}
                          max={50000}
                          value={form.entryFeeInr}
                          onChange={(e) => setForm({ ...form, entryFeeInr: Number(e.target.value) })}
                          className="w-full px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-on-surface font-mono"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="wiz-sponsor" className="font-label text-label-md text-on-surface-variant">
                          SPONSOR-FUNDED REWARD
                        </label>
                        <input
                          id="wiz-sponsor"
                          type="text"
                          value={form.sponsorReward}
                          onChange={(e) => setForm({ ...form, sponsorReward: e.target.value })}
                          className="w-full px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-on-surface"
                        />
                      </div>
                    </div>

                    <label className="flex items-center gap-2 text-sm text-on-surface-variant cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.autoCloseOnFull}
                        onChange={(e) => setForm({ ...form, autoCloseOnFull: e.target.checked })}
                        className="rounded border-outline-variant bg-surface-container-lowest text-volt"
                      />
                      <span>Automatically close registration when max slots are filled</span>
                    </label>
                  </>
                )}

                {wizardStep === 3 && (
                  <>
                    <div className="flex flex-col gap-1.5">
                      <span className="font-label text-label-md text-on-surface-variant">
                        TOURNAMENT BANNER IMAGE (FIREBASE STORAGE / VALIDATED UPLOAD)
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-surface-container-high border border-tertiary text-tertiary font-label text-label-md cursor-pointer">
                          <Upload className="w-4 h-4" aria-hidden="true" />
                          <span>{uploadingBanner ? 'Uploading...' : 'Upload Banner Image'}</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="sr-only"
                            onChange={(e) => handleBannerUpload(e.target.files?.[0])}
                          />
                        </label>
                        <span className="font-mono text-mono-sm text-outline">
                          PNG/JPEG/WebP up to 2MB
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col gap-1">
                      <label htmlFor="wiz-rules" className="font-label text-label-md text-on-surface-variant">
                        TOURNAMENT RULES
                      </label>
                      <textarea
                        id="wiz-rules"
                        rows={3}
                        value={form.rulesText}
                        onChange={(e) => setForm({ ...form, rulesText: e.target.value })}
                        className="w-full px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-on-surface text-sm"
                      />
                    </div>

                    <div className="flex flex-col gap-1">
                      <label htmlFor="wiz-eligibility" className="font-label text-label-md text-on-surface-variant">
                        AGE &amp; FAIR PLAY ELIGIBILITY
                      </label>
                      <input
                        id="wiz-eligibility"
                        type="text"
                        value={form.eligibilityText}
                        onChange={(e) => setForm({ ...form, eligibilityText: e.target.value })}
                        className="w-full px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-on-surface text-sm"
                      />
                    </div>

                    <label className="flex items-center gap-2 text-sm text-on-surface-variant cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.featured}
                        onChange={(e) => setForm({ ...form, featured: e.target.checked })}
                        className="rounded border-outline-variant bg-surface-container-lowest text-volt"
                      />
                      <span>Feature in Public Homepage Hot Drops Grid</span>
                    </label>
                  </>
                )}

                {formError && (
                  <p role="alert" className="text-sm text-error">
                    {formError}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline-variant/40">
                  <div className="flex gap-2">
                    {wizardStep > 1 && (
                      <button
                        type="button"
                        onClick={() => setWizardStep((s) => (s === 3 ? 2 : 1))}
                        className="px-3.5 py-2 rounded bg-surface-container-high border border-outline-variant text-on-surface font-label text-label-md cursor-pointer"
                      >
                        Previous
                      </button>
                    )}
                    {wizardStep < 3 && (
                      <button
                        type="button"
                        onClick={() => setWizardStep((s) => (s === 1 ? 2 : 3))}
                        className="px-4 py-2 rounded bg-primary-container text-on-primary-container border border-tertiary font-label text-label-md cursor-pointer"
                      >
                        Next Step
                      </button>
                    )}
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={(e) => handleSaveWizard(e, false)}
                      className="px-4 py-2 rounded bg-surface-container-high border border-outline-variant text-on-surface font-label text-label-md cursor-pointer"
                    >
                      Save Draft
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 px-5 py-2 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[2px_2px_0_0] shadow-magenta font-label text-label-md cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      {saving ? 'Saving...' : 'Publish Instantly'}
                    </button>
                  </div>
                </div>
              </form>

              {/* Right Live Public Card Preview */}
              <div className="lg:col-span-5 flex flex-col gap-2">
                <span className="font-label text-label-md text-volt">LIVE PUBLIC CARD PREVIEW</span>
                <div className="rounded-md bg-surface-container-low border-2 border-volt shadow-[4px_4px_0_0] shadow-magenta overflow-hidden">
                  <div className="relative">
                    <img
                      src={form.bannerUrl}
                      alt={form.title || 'Tournament preview'}
                      className="w-full h-36 object-cover"
                    />
                    <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-volt text-on-volt font-label text-[11px] font-bold">
                      {form.entryFeeInr === 0 ? 'FREE ENTRY' : formatInr(form.entryFeeInr)}
                    </span>
                  </div>
                  <div className="p-4 flex flex-col gap-2">
                    <span className="font-label text-[11px] text-tertiary">
                      {form.gameId.toUpperCase()} · {form.format.toUpperCase()}
                    </span>
                    <h3 className="font-headline text-title-lg text-on-surface">
                      {form.title || 'Untitled Tournament'}
                    </h3>
                    <div className="flex items-center justify-between text-xs text-on-surface-variant">
                      <span>{form.matchDateTimeIst}</span>
                      <span className="text-secondary font-semibold">{form.sponsorReward}</span>
                    </div>
                    <div className="pt-2 border-t border-outline-variant/30 flex items-center justify-between text-xs">
                      <span className="text-outline">{form.mapOrFormat}</span>
                      <span className="font-mono text-volt">0 / {form.maxSlots} Slots</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Destructive Action Confirmation Dialog */}
      {confirmAction && (
        <div
          role="alertdialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80"
        >
          <div className="max-w-md w-full rounded-lg bg-surface-container border-2 border-error p-5 flex flex-col gap-4 shadow-[5px_5px_0_0] shadow-magenta">
            <h3 className="font-headline text-title-lg text-on-surface">
              {confirmAction.type === 'delete'
                ? 'Delete Tournament Permanently?'
                : 'Cancel Tournament?'}
            </h3>
            <p className="font-body text-body-md text-on-surface-variant">
              {confirmAction.type === 'delete'
                ? `This will permanently remove "${confirmAction.tournament.title}" from the admin catalog and public schedule.`
                : `This will mark "${confirmAction.tournament.title}" as cancelled and close new registrations.`}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="px-4 py-2 rounded bg-surface-container-high text-on-surface font-label text-label-md cursor-pointer"
              >
                Keep Tournament
              </button>
              <button
                type="button"
                onClick={executeConfirmAction}
                className="px-4 py-2 rounded bg-error text-on-error font-label text-label-md cursor-pointer"
              >
                {confirmAction.type === 'delete' ? 'Confirm Delete' : 'Confirm Cancel'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
