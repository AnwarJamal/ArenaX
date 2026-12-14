import {
  CheckCircle2,
  Copy,
  Edit3,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { GameId } from '../../data/arenaxData';
import { resetTournamentsInFirestore, uploadMediaToFirebaseStorage } from '../../firebase';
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
  autoOpenCreate?: boolean;
  onConsumeAutoOpen?: () => void;
  onRefresh: () => Promise<void>;
  onFeedback: (msg: string) => void;
}

interface TournamentFormState {
  id?: string;
  title: string;
  description: string;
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

const FREE_FIRE_MAPS = [
  'Bermuda',
  'Purgatory',
  'Kalahari',
  'NexTerra',
  'Alpine',
  'Bermuda + Purgatory (BO4)',
];

const DEFAULT_FORM: TournamentFormState = {
  title: '',
  description: '',
  gameId: 'free-fire-max',
  format: 'Squad',
  mapOrFormat: 'Bermuda + Purgatory (BO4)',
  matchMode: 'Battle Royale · Squad',
  maxSlots: 48,
  maxPlayers: 192,
  registrationOpensAt: '2026-12-10T10:00',
  registrationClosesAt: '2026-12-20T19:30',
  matchDateTimeIst: 'Dec 20 · 20:00 IST',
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

function computeDefaultPlayers(format: TournamentFormat, maxSlots: number): number {
  const multiplier = format === 'Solo' ? 1 : format === 'Duo' ? 2 : format === '5v5' ? 5 : 4;
  return Math.max(maxSlots, maxSlots * multiplier);
}

export function AdminTournamentsSection({
  tournaments,
  userRole,
  token,
  autoOpenCreate = false,
  onConsumeAutoOpen,
  onRefresh,
  onFeedback,
}: AdminTournamentsSectionProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AdminTournamentStatus>('all');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<TournamentFormState>(DEFAULT_FORM);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<AdminTournament | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [resettingAll, setResettingAll] = useState(false);

  const canManage = hasPermission(userRole, 'manage_tournaments');
  const canDelete = hasPermission(userRole, 'delete_tournament');

  useEffect(() => {
    if (autoOpenCreate && canManage) {
      setForm(DEFAULT_FORM);
      setFormError('');
      setFormOpen(true);
      onConsumeAutoOpen?.();
    }
  }, [autoOpenCreate, canManage, onConsumeAutoOpen]);

  const paged = useMemo(() => {
    const q = search.trim().toLowerCase();
    return filterSortPaginate(tournaments, {
      predicate: (t) => {
        if (statusFilter !== 'all' && t.status !== statusFilter) return false;
        if (!q) return true;
        return (
          t.title.toLowerCase().includes(q) ||
          t.mapOrFormat.toLowerCase().includes(q) ||
          t.format.toLowerCase().includes(q)
        );
      },
      comparator: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
      page,
      pageSize: 8,
    });
  }, [tournaments, search, statusFilter, page]);

  const openCreateForm = () => {
    setForm(DEFAULT_FORM);
    setFormError('');
    setFormOpen(true);
  };

  const openEditForm = (t: AdminTournament) => {
    setForm({
      id: t.id,
      title: t.title,
      description: t.description || '',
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
    setFormError('');
    setFormOpen(true);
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

  const handleSaveTournament = async (e: FormEvent, publishMode: boolean) => {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      const payload = {
        ...form,
        maxPlayers: Math.max(form.maxSlots, form.maxPlayers),
        matchMode: form.matchMode || `Free Fire MAX · ${form.format}`,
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
      setFormOpen(false);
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

  const executeDelete = async () => {
    if (!deleteTarget) return;
    const res = await fetch(`/api/admin/tournaments/${deleteTarget.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      const deletedTitle = deleteTarget.title;
      setDeleteTarget(null);
      await onRefresh();
      onFeedback(`Deleted "${deletedTitle}".`);
    } else {
      const data = await res.json().catch(() => ({}));
      onFeedback(data.error || 'Unable to delete tournament.');
      setDeleteTarget(null);
    }
  };

  const executeResetAll = async () => {
    setResettingAll(true);
    try {
      const res = await fetch('/api/admin/tournaments/reset', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        counts?: { tournamentsCleared?: number; matchesCleared?: number };
      };
      if (!res.ok) {
        onFeedback(data.error || 'Unable to reset tournaments.');
        setResetConfirmOpen(false);
        return;
      }
      await resetTournamentsInFirestore().catch(() => undefined);
      setResetConfirmOpen(false);
      await onRefresh();
      const count = data.counts?.tournamentsCleared ?? tournaments.length;
      onFeedback(`All tournaments reset (${count} cleared across ArenaX).`);
    } catch {
      onFeedback('Network error resetting tournaments.');
    } finally {
      setResettingAll(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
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
              placeholder="Search tournament, mode, map..."
              className="w-full pl-9 pr-3 py-2 rounded-md bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-tertiary"
            />
          </div>
          <select
            aria-label="Filter tournament status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'all' | AdminTournamentStatus);
              setPage(1);
            }}
            className="px-3 py-2 rounded-md bg-surface-container-lowest border border-outline-variant text-sm text-on-surface"
          >
            <option value="all">All Statuses</option>
            <option value="live">Live</option>
            <option value="upcoming">Upcoming</option>
            <option value="draft">Draft</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canDelete && (
            <button
              type="button"
              disabled={tournaments.length === 0 || resettingAll}
              onClick={() => setResetConfirmOpen(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-error/10 border border-error/40 text-error font-semibold text-sm hover:bg-error/20 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              Reset All Tournaments
            </button>
          )}
          {canManage && (
            <button
              type="button"
              onClick={openCreateForm}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-volt text-on-volt font-semibold text-sm hover:brightness-105 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Create Tournament
            </button>
          )}
        </div>
      </div>

      {/* Tournaments Table */}
      <div className="rounded-lg bg-surface-container-lowest border border-outline-variant/60 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-outline-variant/60 bg-surface-container-low">
                <th className="py-3 px-4 font-mono text-xs text-tertiary">TOURNAMENT</th>
                <th className="py-3 px-4 font-mono text-xs text-tertiary">MODE &amp; MAP</th>
                <th className="py-3 px-4 font-mono text-xs text-tertiary text-right">FEE</th>
                <th className="py-3 px-4 font-mono text-xs text-tertiary text-right">SLOTS</th>
                <th className="py-3 px-4 font-mono text-xs text-tertiary">STATUS</th>
                <th className="py-3 px-4 font-mono text-xs text-tertiary text-right">ACTIONS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/40">
              {paged.rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-sm text-outline">
                    No tournaments found. Click Create Tournament to add one.
                  </td>
                </tr>
              ) : (
                paged.rows.map((t) => {
                  const closed = isRegistrationClosed(t);
                  return (
                    <tr key={t.id} className="hover:bg-surface-container-low/70">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <img
                            src={t.bannerUrl}
                            alt=""
                            loading="lazy"
                            className="w-12 h-9 rounded object-cover border border-outline-variant shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-sm text-on-surface truncate">{t.title}</p>
                            <p className="font-mono text-[11px] text-outline">{t.matchDateTimeIst}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <p className="text-sm text-on-surface">
                          {t.format} · {t.mapOrFormat}
                        </p>
                        <p className="font-mono text-[11px] text-outline">
                          Reg deadline: {t.registrationClosesAt || 'Open'}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-volt tabular-nums">
                        {t.entryFeeInr === 0 ? 'FREE' : formatInr(t.entryFeeInr)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                        <span className="text-on-surface">
                          {t.registeredSlots}/{t.maxSlots}
                        </span>
                        {closed && (
                          <span className="block text-[10px] text-warning">CLOSED</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded font-mono text-[11px] uppercase ${
                            t.status === 'live'
                              ? 'bg-volt/20 text-volt border border-volt/40'
                              : t.status === 'upcoming'
                              ? 'bg-tertiary/20 text-tertiary border border-tertiary/40'
                              : t.status === 'completed'
                              ? 'bg-success/20 text-success border border-success/40'
                              : t.status === 'cancelled'
                              ? 'bg-error/20 text-error border border-error/40'
                              : 'bg-surface-container-low text-outline border border-outline-variant'
                          }`}
                        >
                          {t.published ? t.status : 'draft'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {canManage && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditForm(t)}
                                aria-label={`Edit ${t.title}`}
                                title="Edit"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-surface-container border border-outline-variant hover:border-tertiary text-xs text-on-surface cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                                <span className="hidden sm:inline">Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDuplicate(t)}
                                aria-label={`Duplicate ${t.title}`}
                                title="Duplicate"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-surface-container border border-outline-variant hover:border-volt text-xs text-volt cursor-pointer"
                              >
                                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                                <span className="hidden xl:inline">Duplicate</span>
                              </button>
                            </>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(t)}
                              aria-label={`Delete ${t.title}`}
                              title="Delete"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-surface-container border border-outline-variant hover:border-error text-xs text-error cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span className="hidden xl:inline">Delete</span>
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
        <div className="px-4 py-3 border-t border-outline-variant/60 flex items-center justify-between text-xs text-outline">
          <span>
            Showing {paged.rows.length} of {paged.total} tournaments · Page {paged.page} of{' '}
            {paged.totalPages}
          </span>
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={paged.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-2.5 py-1 rounded bg-surface-container border border-outline-variant text-on-surface disabled:opacity-40 cursor-pointer"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={paged.page >= paged.totalPages}
              onClick={() => setPage((p) => Math.min(paged.totalPages, p + 1))}
              className="px-2.5 py-1 rounded bg-surface-container border border-outline-variant text-on-surface disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Single-Page Easy Tournament Form Modal with Banner Image Preview */}
      {formOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="tournament-form-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#1C1512]/60 backdrop-blur-sm"
        >
          <div className="w-full max-w-5xl rounded-lg bg-surface-container-lowest border border-outline-variant p-5 sm:p-6 max-h-[92vh] overflow-y-auto flex flex-col gap-5">
            <div className="flex items-center justify-between border-b border-outline-variant/60 pb-3">
              <div>
                <span className="font-mono text-[11px] uppercase tracking-wider text-tertiary">
                  EASY TOURNAMENT BUILDER
                </span>
                <h2 id="tournament-form-title" className="font-headline text-xl text-on-surface">
                  {form.id ? `Edit Tournament: ${form.title}` : 'Create New Tournament'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Close tournament form"
                className="p-2 rounded-md bg-surface-container text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleSaveTournament(e, true)}
              className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
            >
              {/* Main Form Fields */}
              <div className="lg:col-span-7 flex flex-col gap-4">
                <div className="flex flex-col gap-1">
                  <label htmlFor="t-name" className="text-xs font-semibold text-on-surface-variant">
                    Tournament Name
                  </label>
                  <input
                    id="t-name"
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="e.g. Bermuda Clash Squad Cup"
                    className="w-full px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-tertiary"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="t-desc" className="text-xs font-semibold text-on-surface-variant">
                    Description
                  </label>
                  <textarea
                    id="t-desc"
                    rows={2}
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    placeholder="Short overview shown on the tournament details page..."
                    className="w-full px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-tertiary"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="t-mode" className="text-xs font-semibold text-on-surface-variant">
                      Game Mode
                    </label>
                    <select
                      id="t-mode"
                      value={form.format}
                      onChange={(e) => {
                        const fmt = e.target.value as TournamentFormat;
                        setForm((prev) => ({
                          ...prev,
                          format: fmt,
                          matchMode: `Battle Royale · ${fmt}`,
                          maxPlayers: computeDefaultPlayers(fmt, prev.maxSlots),
                        }));
                      }}
                      className="w-full px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant text-sm text-on-surface"
                    >
                      <option value="Solo">Solo</option>
                      <option value="Duo">Duo</option>
                      <option value="Squad">Squad</option>
                      {form.format === '5v5' && <option value="5v5">5v5</option>}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1 sm:col-span-2">
                    <label htmlFor="t-map" className="text-xs font-semibold text-on-surface-variant">
                      Map Selection
                    </label>
                    <select
                      id="t-map-preset"
                      aria-label="Map preset"
                      value={FREE_FIRE_MAPS.includes(form.mapOrFormat) ? form.mapOrFormat : '__custom__'}
                      onChange={(e) => {
                        if (e.target.value !== '__custom__') {
                          setForm({ ...form, mapOrFormat: e.target.value });
                        }
                      }}
                      className="w-full px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant text-sm text-on-surface"
                    >
                      {FREE_FIRE_MAPS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                      <option value="__custom__">Custom Map / Format</option>
                    </select>
                    <input
                      id="t-map"
                      type="text"
                      value={form.mapOrFormat}
                      onChange={(e) => setForm({ ...form, mapOrFormat: e.target.value })}
                      placeholder="Map or series format"
                      className="mt-1 w-full px-3 py-1.5 rounded-md bg-surface-container-low border border-outline-variant/60 text-xs text-on-surface-variant"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="t-datetime" className="text-xs font-semibold text-on-surface-variant">
                      Date &amp; Time (IST)
                    </label>
                    <input
                      id="t-datetime"
                      type="text"
                      required
                      value={form.matchDateTimeIst}
                      onChange={(e) => setForm({ ...form, matchDateTimeIst: e.target.value })}
                      placeholder="Dec 20 · 20:00 IST"
                      className="w-full px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant text-sm font-mono text-on-surface"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="t-deadline" className="text-xs font-semibold text-on-surface-variant">
                      Registration Deadline
                    </label>
                    <input
                      id="t-deadline"
                      type="datetime-local"
                      value={form.registrationClosesAt}
                      onChange={(e) => setForm({ ...form, registrationClosesAt: e.target.value })}
                      className="w-full px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant text-sm font-mono text-on-surface"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="t-slots" className="text-xs font-semibold text-on-surface-variant">
                      Max Teams / Slots
                    </label>
                    <input
                      id="t-slots"
                      type="number"
                      min={2}
                      max={512}
                      value={form.maxSlots}
                      onChange={(e) => {
                        const slots = Number(e.target.value);
                        setForm((prev) => ({
                          ...prev,
                          maxSlots: slots,
                          maxPlayers: computeDefaultPlayers(prev.format, slots),
                        }));
                      }}
                      className="w-full px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant text-sm font-mono text-on-surface"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="t-players" className="text-xs font-semibold text-on-surface-variant">
                      Max Players
                    </label>
                    <input
                      id="t-players"
                      type="number"
                      min={2}
                      max={2048}
                      value={form.maxPlayers}
                      onChange={(e) => setForm({ ...form, maxPlayers: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant text-sm font-mono text-on-surface"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="t-fee" className="text-xs font-semibold text-on-surface-variant">
                      Entry Fee (Sandbox Free)
                    </label>
                    <input
                      id="t-fee"
                      type="number"
                      min={0}
                      max={0}
                      readOnly
                      value={0}
                      title="Paid tournaments are disabled in Sandbox Mode"
                      className="w-full px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant/60 text-sm font-mono text-success opacity-90 cursor-not-allowed"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="t-status" className="text-xs font-semibold text-on-surface-variant">
                      Status
                    </label>
                    <select
                      id="t-status"
                      value={form.status}
                      onChange={(e) =>
                        setForm({ ...form, status: e.target.value as AdminTournamentStatus })
                      }
                      className="w-full px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant text-sm text-on-surface"
                    >
                      <option value="upcoming">Upcoming</option>
                      <option value="live">Live</option>
                      <option value="completed">Completed</option>
                      <option value="draft">Draft</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="t-reward" className="text-xs font-semibold text-on-surface-variant">
                    Sponsor Reward / Prize Display
                  </label>
                  <input
                    id="t-reward"
                    type="text"
                    value={form.sponsorReward}
                    onChange={(e) => setForm({ ...form, sponsorReward: e.target.value })}
                    className="w-full px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant text-sm text-on-surface"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="t-rules" className="text-xs font-semibold text-on-surface-variant">
                    Tournament Rules
                  </label>
                  <textarea
                    id="t-rules"
                    rows={3}
                    value={form.rulesText}
                    onChange={(e) => setForm({ ...form, rulesText: e.target.value })}
                    className="w-full px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant text-sm text-on-surface"
                  />
                </div>

                <div className="flex flex-wrap gap-4 text-xs text-on-surface-variant">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.featured}
                      onChange={(e) => setForm({ ...form, featured: e.target.checked })}
                      className="rounded border-outline bg-surface-container-low text-volt"
                    />
                    Feature on Public Homepage
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.autoCloseOnFull}
                      onChange={(e) => setForm({ ...form, autoCloseOnFull: e.target.checked })}
                      className="rounded border-outline bg-surface-container-low text-volt"
                    />
                    Auto-close when slots fill
                  </label>
                </div>
              </div>

              {/* Right Column: Banner Upload + Live Card Preview */}
              <div className="lg:col-span-5 flex flex-col gap-3">
                <span className="font-mono text-xs text-tertiary">
                  BANNER &amp; LIVE CARD PREVIEW
                </span>

                <div className="rounded-lg bg-surface-container-low border border-outline-variant overflow-hidden">
                  <div className="relative">
                    <img
                      src={form.bannerUrl}
                      alt={form.title || 'Tournament banner preview'}
                      className="w-full h-40 object-cover"
                    />
                    <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded bg-volt text-on-volt font-mono text-[11px] font-bold">
                      {form.entryFeeInr === 0 ? 'FREE ENTRY' : formatInr(form.entryFeeInr)}
                    </span>
                  </div>
                  <div className="p-4 flex flex-col gap-1.5">
                    <span className="font-mono text-[11px] text-tertiary">
                      FREE FIRE MAX · {form.format.toUpperCase()} · {form.mapOrFormat}
                    </span>
                    <h3 className="font-headline text-lg text-on-surface">
                      {form.title || 'Untitled Tournament'}
                    </h3>
                    {form.description && (
                      <p className="text-xs text-outline line-clamp-2">{form.description}</p>
                    )}
                    <div className="pt-2 mt-1 border-t border-outline-variant/60 flex items-center justify-between text-xs text-on-surface-variant">
                      <span>{form.matchDateTimeIst}</span>
                      <span className="font-mono text-volt">0 / {form.maxSlots} Slots</span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-2 p-3 rounded-md bg-surface-container-low border border-outline-variant/60">
                  <label htmlFor="t-banner-url" className="text-xs font-semibold text-on-surface-variant">
                    Banner Image URL or Upload
                  </label>
                  <input
                    id="t-banner-url"
                    type="text"
                    value={form.bannerUrl}
                    onChange={(e) => setForm({ ...form, bannerUrl: e.target.value })}
                    placeholder="https://... or upload image below"
                    className="w-full px-3 py-1.5 rounded bg-surface-container-lowest border border-outline-variant text-xs font-mono text-on-surface"
                  />
                  <label className="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-md bg-surface-container border border-tertiary/50 text-tertiary text-xs font-semibold cursor-pointer">
                    <Upload className="w-4 h-4" aria-hidden="true" />
                    <span>{uploadingBanner ? 'Uploading...' : 'Upload Banner Image (Max 2MB)'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      onChange={(e) => void handleBannerUpload(e.target.files?.[0])}
                    />
                  </label>
                </div>

                {formError && (
                  <p role="alert" className="p-2.5 rounded bg-error/15 border border-error/40 text-xs text-error">
                    {formError}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={(e) => void handleSaveTournament(e, false)}
                    className="px-4 py-2 rounded-md bg-surface-container border border-outline-variant text-on-surface hover:border-outline text-sm font-semibold cursor-pointer disabled:opacity-50"
                  >
                    Save Draft
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-md bg-volt text-on-volt text-sm font-semibold hover:brightness-105 cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    {saving ? 'Saving...' : 'Publish Tournament'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {deleteTarget && (
        <div
          role="alertdialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1C1512]/60"
        >
          <div className="max-w-md w-full rounded-lg bg-surface-container-lowest border border-error/60 p-5 flex flex-col gap-4">
            <h3 className="font-headline text-lg text-on-surface">Delete Tournament?</h3>
            <p className="text-sm text-on-surface-variant">
              Permanently remove <strong>{deleteTarget.title}</strong> from ArenaX? This action cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-md bg-surface-container text-on-surface text-sm font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void executeDelete()}
                className="px-4 py-2 rounded-md bg-error text-on-error text-sm font-semibold cursor-pointer"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset All Tournaments Confirmation Dialog */}
      {resetConfirmOpen && (
        <div
          role="alertdialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1C1512]/60"
        >
          <div className="max-w-md w-full rounded-lg bg-surface-container-lowest border border-error/60 p-5 flex flex-col gap-4">
            <h3 className="font-headline text-lg text-on-surface">Reset All Tournaments?</h3>
            <p className="text-sm text-on-surface-variant">
              This will permanently clear all <strong>{tournaments.length}</strong> tournaments, their custom room matches, and published tournament leaderboards. Player accounts and Sandbox Wallet balances will be preserved.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={resettingAll}
                onClick={() => setResetConfirmOpen(false)}
                className="px-4 py-2 rounded-md bg-surface-container text-on-surface text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={resettingAll}
                onClick={() => void executeResetAll()}
                className="px-4 py-2 rounded-md bg-error text-on-error text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                {resettingAll ? 'Resetting...' : 'Confirm Reset All'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
