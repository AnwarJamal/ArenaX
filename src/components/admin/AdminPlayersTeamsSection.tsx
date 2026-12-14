import {
  Ban,
  CheckCircle2,
  Eye,
  Lock,
  Search,
  ShieldAlert,
  Smartphone,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { syncPlayerBadgeToFirestore } from '../../firebase';
import { filterSortPaginate, hasPermission } from '../../utils/adminLogic';
import {
  AdminRole,
  AdminTournament,
  PlayerVerificationStatus,
  RegisteredPlayer,
  TeamRecord,
} from '../../utils/adminTypes';
import {
  canAssignBadge,
  canRemoveBadge,
  ProfileBadge as ProfileBadgeType,
} from '../../utils/badgeLogic';
import { ProfileBadge } from '../ProfileBadge';

interface AdminPlayersTeamsSectionProps {
  initialTab?: 'players' | 'teams';
  players: RegisteredPlayer[];
  teams: TeamRecord[];
  tournaments?: AdminTournament[];
  userRole: AdminRole;
  userEmail: string;
  token: string;
  onRefresh: () => Promise<void>;
  onFeedback: (msg: string) => void;
}

export function AdminPlayersTeamsSection({
  initialTab = 'players',
  players,
  teams,
  tournaments = [],
  userRole,
  userEmail,
  token,
  onRefresh,
  onFeedback,
}: AdminPlayersTeamsSectionProps) {
  const [activeTab, setActiveTab] = useState<'players' | 'teams'>(initialTab);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [tournamentFilter, setTournamentFilter] = useState('all');
  const [badgeFilter, setBadgeFilter] = useState<'all' | 'user' | 'staff' | 'owner' | 'unverified'>('all');
  const [page, setPage] = useState(1);

  const [badgeBusyId, setBadgeBusyId] = useState<string | null>(null);
  const [inspectTeam, setInspectTeam] = useState<TeamRecord | null>(null);
  const [destructiveAction, setDestructiveAction] = useState<{
    player: RegisteredPlayer;
    type: 'rejected' | 'disqualified' | 'suspended' | 'banned';
    reason: string;
  } | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
    setStatusFilter('all');
    setPage(1);
  }, [initialTab]);

  const canBan = hasPermission(userRole, 'ban_player');
  const canVerifyBadge = canAssignBadge(userRole, userEmail);

  const pagedPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return filterSortPaginate(players, {
      predicate: (p) => {
        if (statusFilter !== 'all' && p.verificationStatus !== statusFilter) return false;
        if (tournamentFilter !== 'all' && p.tournamentId !== tournamentFilter) return false;
        if (badgeFilter === 'unverified' && p.badge) return false;
        if (badgeFilter !== 'all' && badgeFilter !== 'unverified' && p.badge !== badgeFilter) {
          return false;
        }
        if (!q) return true;
        return (
          p.ign.toLowerCase().includes(q) ||
          p.gameUid.toLowerCase().includes(q) ||
          p.email.toLowerCase().includes(q) ||
          p.teamName.toLowerCase().includes(q) ||
          p.tournamentTitle.toLowerCase().includes(q)
        );
      },
      comparator: (a, b) => b.joinedAt.localeCompare(a.joinedAt),
      page,
      pageSize: 8,
    });
  }, [players, search, statusFilter, tournamentFilter, badgeFilter, page]);

  const pagedTeams = useMemo(() => {
    const q = search.trim().toLowerCase();
    return filterSortPaginate(teams, {
      predicate: (t) => {
        if (statusFilter !== 'all' && t.status !== statusFilter) return false;
        if (tournamentFilter !== 'all' && t.tournamentId !== tournamentFilter) return false;
        if (!q) return true;
        return (
          t.name.toLowerCase().includes(q) ||
          t.captainIgn.toLowerCase().includes(q) ||
          t.captainUid.toLowerCase().includes(q) ||
          t.tournamentTitle.toLowerCase().includes(q)
        );
      },
      comparator: (a, b) => b.createdAt.localeCompare(a.createdAt),
      page,
      pageSize: 8,
    });
  }, [teams, search, statusFilter, tournamentFilter, page]);

  const updatePlayer = async (
    playerId: string,
    patch: Partial<{
      verificationStatus: PlayerVerificationStatus;
      registrationApproved: boolean;
      banReason: string;
    }>
  ) => {
    const res = await fetch(`/api/admin/players/${playerId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) {
      onFeedback(data.error || 'Unable to update player.');
      return;
    }
    await onRefresh();
    onFeedback(`Updated player ${data.player.ign}.`);
  };

  const assignProfileBadge = async (
    player: RegisteredPlayer,
    badge: ProfileBadgeType | null
  ) => {
    setBadgeBusyId(player.id);
    try {
      const removedRole = player.badge;
      const endpoint =
        badge === null
          ? `/api/admin/players/${player.id}/badge`
          : `/api/admin/players/${player.id}/verify-badge`;
      const res = await fetch(endpoint, {
        method: badge === null ? 'DELETE' : 'POST',
        headers:
          badge === null
            ? { Authorization: `Bearer ${token}` }
            : {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
        body: badge === null ? undefined : JSON.stringify({ badge }),
      });
      const data = await res.json();
      if (!res.ok) {
        onFeedback(data.error || 'Unable to update verification role.');
        return;
      }
      if (player.googleUid) {
        void syncPlayerBadgeToFirestore(player.googleUid, badge).catch(() => undefined);
      }
      await onRefresh();
      onFeedback(
        badge
          ? `Owner verified ${data.player.ign} with ${badge.toUpperCase()} badge.`
          : `Removed ${removedRole ? `${removedRole.toUpperCase()} ` : ''}role from ${data.player.ign}.`
      );
    } finally {
      setBadgeBusyId(null);
    }
  };

  const resetDeviceLock = async (playerId: string) => {
    const res = await fetch(`/api/admin/players/${playerId}/reset-device`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (!res.ok) {
      onFeedback(data.error || 'Unable to reset device lock.');
      return;
    }
    await onRefresh();
    onFeedback(`Cleared single-device lock for ${data.player.ign}.`);
  };

  const updateTeam = async (
    teamId: string,
    patch: Partial<{ status: TeamRecord['status']; groupName: string }>
  ) => {
    const res = await fetch(`/api/admin/teams/${teamId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) {
      onFeedback(data.error || 'Unable to update team.');
      return;
    }
    await onRefresh();
    onFeedback(`Updated team ${data.team.name}.`);
  };

  const currentPaged = activeTab === 'players' ? pagedPlayers : pagedTeams;

  return (
    <div className="flex flex-col gap-5">
      {/* Players | Teams Switcher + Search/Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-md bg-surface-container-lowest border border-outline-variant/60">
          <button
            type="button"
            onClick={() => {
              setActiveTab('players');
              setStatusFilter('all');
              setPage(1);
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded text-xs font-semibold cursor-pointer ${
              activeTab === 'players'
                ? 'bg-volt text-on-volt'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
            Players ({players.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('teams');
              setStatusFilter('all');
              setPage(1);
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded text-xs font-semibold cursor-pointer ${
              activeTab === 'teams'
                ? 'bg-tertiary text-on-tertiary'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <Users className="w-3.5 h-3.5" aria-hidden="true" />
            Teams ({teams.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 flex-1 justify-end">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search
              className="w-4 h-4 text-outline absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label={`Search ${activeTab}`}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={
                activeTab === 'players'
                  ? 'Search player, FF UID, team...'
                  : 'Search team, captain IGN, UID...'
              }
              className="w-full pl-9 pr-3 py-2 rounded-md bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-tertiary"
            />
          </div>

          {tournaments.length > 0 && (
            <select
              aria-label="Filter by tournament"
              value={tournamentFilter}
              onChange={(e) => {
                setTournamentFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 rounded-md bg-surface-container-lowest border border-outline-variant text-sm text-on-surface max-w-[200px]"
            >
              <option value="all">All Tournaments</option>
              {tournaments.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          )}

          <select
            aria-label={`Filter ${activeTab} status`}
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-md bg-surface-container-lowest border border-outline-variant text-sm text-on-surface"
          >
            <option value="all">All Statuses</option>
            {activeTab === 'players' ? (
              <>
                <option value="verified">Approved / Verified</option>
                <option value="pending">Pending</option>
                <option value="rejected">Rejected</option>
                <option value="disqualified">Disqualified</option>
                <option value="suspended">Suspended</option>
                <option value="banned">Banned</option>
              </>
            ) : (
              <>
                <option value="approved">Approved</option>
                <option value="pending">Pending</option>
                <option value="rejected">Rejected</option>
                <option value="suspended">Suspended</option>
              </>
            )}
          </select>

          {activeTab === 'players' && (
            <select
              aria-label="Filter players by badge"
              value={badgeFilter}
              onChange={(e) => {
                setBadgeFilter(
                  e.target.value as 'all' | 'user' | 'staff' | 'owner' | 'unverified'
                );
                setPage(1);
              }}
              className="px-3 py-2 rounded-md bg-surface-container-lowest border border-outline-variant text-sm text-on-surface"
            >
              <option value="all">All Badges</option>
              <option value="owner">Owner Badge</option>
              <option value="staff">Staff Badge</option>
              <option value="user">User Badge</option>
              <option value="unverified">Unverified</option>
            </select>
          )}
        </div>
      </div>

      {/* Owner Badge Governance Bar */}
      {activeTab === 'players' && (
        <div className="px-4 py-2.5 rounded-md bg-surface-container-lowest border border-outline-variant/60 flex flex-wrap items-center justify-between gap-2 text-xs text-on-surface-variant">
          <span>
            <strong className="text-volt">BADGE SYSTEM:</strong> Owner-verified badges appear on the top-left corner of player profiles.
          </span>
          <span className={`inline-flex items-center gap-1.5 font-mono text-[11px] ${canVerifyBadge ? 'text-volt' : 'text-outline'}`}>
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            {canVerifyBadge
              ? 'Owner Active: Verify, grant & remove roles'
              : 'Read-only badge grant (Owner only)'}
          </span>
        </div>
      )}

      {/* Players Table */}
      {activeTab === 'players' && (
        <div className="rounded-lg bg-surface-container-lowest border border-outline-variant/60 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-outline-variant/60 bg-surface-container-low">
                  <th className="py-3 px-4 font-mono text-xs text-tertiary">PLAYER NAME</th>
                  <th className="py-3 px-4 font-mono text-xs text-tertiary">FREE FIRE UID</th>
                  <th className="py-3 px-4 font-mono text-xs text-tertiary">TEAM &amp; EVENT</th>
                  <th className="py-3 px-4 font-mono text-xs text-tertiary">REG DATE</th>
                  <th className="py-3 px-4 font-mono text-xs text-tertiary">BADGE</th>
                  <th className="py-3 px-4 font-mono text-xs text-tertiary">STATUS</th>
                  <th className="py-3 px-4 font-mono text-xs text-tertiary text-right">ACTIONS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/40">
                {pagedPlayers.rows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 px-4 text-center text-sm text-outline">
                      No matching players found.
                    </td>
                  </tr>
                ) : (
                  pagedPlayers.rows.map((p) => (
                    <tr key={p.id} className="hover:bg-surface-container-low/70">
                      <td className="py-3 px-4">
                        <div className="relative pt-2.5 pl-2 pr-2.5 pb-1.5 rounded bg-surface-container-low border border-outline-variant/60 inline-flex items-center gap-2.5 min-w-[180px]">
                          <ProfileBadge
                            badge={p.badge ?? null}
                            corner
                            showUnverified
                            size="xs"
                            cornerClassName="-top-2 -left-1.5"
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-sm text-on-surface truncate">{p.ign}</div>
                            <div className="font-mono text-[11px] text-outline truncate">
                              {p.email}
                            </div>
                          </div>
                        </div>
                        {p.boundDeviceId && (
                          <div className="mt-1">
                            <span className="inline-flex items-center gap-1 font-mono text-[10px] text-tertiary">
                              <Smartphone className="w-3 h-3" aria-hidden="true" />
                              {p.boundDeviceId.slice(0, 12)}...
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-on-surface">
                        {p.gameUid || '—'}
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-sm text-on-surface">{p.teamName}</div>
                        <div className="text-xs text-outline">{p.tournamentTitle}</div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-outline whitespace-nowrap">
                        {new Date(p.joinedAt).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </td>
                      <td className="py-3 px-4">
                        {canVerifyBadge ? (
                          <div className="inline-flex flex-wrap items-center gap-1">
                            {(['user', 'staff', 'owner'] as ProfileBadgeType[]).map((opt) => (
                              <button
                                key={opt}
                                type="button"
                                aria-label={`Grant ${opt} badge to ${p.ign}`}
                                disabled={badgeBusyId === p.id}
                                onClick={() => void assignProfileBadge(p, opt)}
                                className={`px-2 py-0.5 rounded font-mono text-[10px] uppercase border cursor-pointer disabled:opacity-50 ${
                                  p.badge === opt
                                    ? opt === 'owner'
                                      ? 'bg-volt text-on-volt border-volt'
                                      : opt === 'staff'
                                      ? 'bg-tertiary text-on-tertiary border-tertiary'
                                      : 'bg-primary-container text-volt border-volt'
                                    : 'bg-surface-container-low text-outline border-outline-variant hover:text-on-surface'
                                }`}
                              >
                                {opt}
                              </button>
                            ))}
                            {p.badge && (
                              <button
                                type="button"
                                aria-label={`Remove role from ${p.ign}`}
                                disabled={badgeBusyId === p.id}
                                onClick={() => void assignProfileBadge(p, null)}
                                className="px-2 py-0.5 rounded font-mono text-[10px] border border-error/40 text-error hover:bg-error/10 cursor-pointer"
                              >
                                Remove Role
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <ProfileBadge badge={p.badge ?? null} showUnverified size="xs" />
                            {p.badge &&
                              canRemoveBadge(userRole, userEmail, p.badge ?? null, p.email) && (
                                <button
                                  type="button"
                                  aria-label={`Remove role from ${p.ign}`}
                                  disabled={badgeBusyId === p.id}
                                  onClick={() => void assignProfileBadge(p, null)}
                                  className="px-2 py-0.5 rounded font-mono text-[10px] border border-error/40 text-error cursor-pointer"
                                >
                                  Remove Role
                                </button>
                              )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded font-mono text-[11px] uppercase ${
                            p.verificationStatus === 'verified'
                              ? 'bg-success/15 text-success border border-success/40'
                              : p.verificationStatus === 'pending'
                              ? 'bg-warning/15 text-warning border border-warning/40'
                              : 'bg-error/15 text-error border border-error/40'
                          }`}
                        >
                          {p.verificationStatus}
                        </span>
                        {p.banReason && (
                          <p className="text-[11px] text-error mt-1 max-w-[160px] truncate">
                            {p.banReason}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              void updatePlayer(p.id, {
                                verificationStatus: 'verified',
                                registrationApproved: true,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-success/15 border border-success/40 text-success text-xs font-semibold cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDestructiveAction({
                                player: p,
                                type: 'rejected',
                                reason: '',
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-surface-container border border-outline-variant text-on-surface-variant hover:border-warning text-xs font-semibold cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                            Reject
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDestructiveAction({
                                player: p,
                                type: 'disqualified',
                                reason: '',
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-error/15 border border-error/40 text-error text-xs font-semibold cursor-pointer"
                          >
                            <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                            Disqualify
                          </button>
                          {p.boundDeviceId && (
                            <button
                              type="button"
                              onClick={() => void resetDeviceLock(p.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-surface-container border border-tertiary/40 text-tertiary text-xs cursor-pointer"
                              title="Reset single-device lock"
                            >
                              <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                          {canBan && (
                            <button
                              type="button"
                              onClick={() =>
                                setDestructiveAction({
                                  player: p,
                                  type: 'suspended',
                                  reason: '',
                                })
                              }
                              className="px-2 py-1 rounded bg-surface-container border border-error/40 text-error text-xs cursor-pointer"
                            >
                              Ban
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Teams Table */}
      {activeTab === 'teams' && (
        <div className="rounded-lg bg-surface-container-lowest border border-outline-variant/60 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-outline-variant/60 bg-surface-container-low">
                  <th className="py-3 px-4 font-mono text-xs text-tertiary">TEAM NAME</th>
                  <th className="py-3 px-4 font-mono text-xs text-tertiary">CAPTAIN &amp; UID</th>
                  <th className="py-3 px-4 font-mono text-xs text-tertiary">TOURNAMENT</th>
                  <th className="py-3 px-4 font-mono text-xs text-tertiary">MEMBERS</th>
                  <th className="py-3 px-4 font-mono text-xs text-tertiary">STATUS</th>
                  <th className="py-3 px-4 font-mono text-xs text-tertiary text-right">ROSTER</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/40">
                {pagedTeams.rows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 px-4 text-center text-sm text-outline">
                      No matching teams registered yet.
                    </td>
                  </tr>
                ) : (
                  pagedTeams.rows.map((t) => (
                    <tr key={t.id} className="hover:bg-surface-container-low/70">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-sm text-on-surface">{t.name}</p>
                        <p className="font-mono text-[11px] text-outline">{t.groupName}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="text-sm text-on-surface">{t.captainIgn}</p>
                        <p className="font-mono text-[11px] text-tertiary">{t.captainUid}</p>
                      </td>
                      <td className="py-3 px-4 text-sm text-on-surface-variant">{t.tournamentTitle}</td>
                      <td className="py-3 px-4 font-mono text-xs text-on-surface">
                        {t.members.length} player{t.members.length === 1 ? '' : 's'}
                      </td>
                      <td className="py-3 px-4">
                        <select
                          aria-label={`Status for team ${t.name}`}
                          value={t.status}
                          onChange={(e) =>
                            void updateTeam(t.id, { status: e.target.value as TeamRecord['status'] })
                          }
                          className="px-2.5 py-1 rounded bg-surface-container-low border border-outline-variant text-xs text-on-surface"
                        >
                          <option value="approved">Approved</option>
                          <option value="pending">Pending</option>
                          <option value="rejected">Rejected</option>
                          <option value="suspended">Suspended</option>
                        </select>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setInspectTeam(t)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-container border border-tertiary/40 text-tertiary text-xs font-semibold cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          View Members
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Pagination Bar */}
      <div className="px-4 py-3 rounded-lg bg-surface-container-lowest border border-outline-variant/60 flex items-center justify-between text-xs text-outline">
        <span>
          Showing {currentPaged.rows.length} of {currentPaged.total}{' '}
          {activeTab === 'players' ? 'players' : 'teams'} · Page {currentPaged.page} of{' '}
          {currentPaged.totalPages}
        </span>
        <div className="flex gap-1.5">
          <button
            type="button"
            disabled={currentPaged.page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="px-2.5 py-1 rounded bg-surface-container border border-outline-variant text-on-surface disabled:opacity-40 cursor-pointer"
          >
            Prev
          </button>
          <button
            type="button"
            disabled={currentPaged.page >= currentPaged.totalPages}
            onClick={() => setPage((p) => Math.min(currentPaged.totalPages, p + 1))}
            className="px-2.5 py-1 rounded bg-surface-container border border-outline-variant text-on-surface disabled:opacity-40 cursor-pointer"
          >
            Next
          </button>
        </div>
      </div>

      {/* Team Members Roster Inspection Modal */}
      {inspectTeam && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="team-members-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1C1512]/60"
        >
          <div className="max-w-lg w-full rounded-lg bg-surface-container-lowest border border-tertiary/50 p-5 flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3 border-b border-outline-variant/60 pb-3">
              <div>
                <span className="font-mono text-xs text-tertiary">
                  {inspectTeam.tournamentTitle} · {inspectTeam.groupName}
                </span>
                <h3 id="team-members-title" className="font-headline text-lg text-on-surface">
                  {inspectTeam.name} Roster
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectTeam(null)}
                aria-label="Close team roster"
                className="p-1.5 rounded bg-surface-container text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-col gap-2">
              {inspectTeam.members.map((m) => (
                <div
                  key={`${m.gameUid}-${m.ign}`}
                  className="p-3 rounded-md bg-surface-container-low border border-outline-variant/60 flex items-center justify-between gap-2"
                >
                  <div>
                    <p className="text-sm font-semibold text-on-surface">{m.ign}</p>
                    <p className="font-mono text-xs text-tertiary">UID: {m.gameUid}</p>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-surface-container border border-outline-variant/60 font-mono text-[11px] text-volt">
                    {m.role}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setInspectTeam(null)}
                className="px-4 py-2 rounded-md bg-volt text-on-volt text-sm font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Destructive Action Confirmation Dialog (Reject / Disqualify / Suspend / Ban) */}
      {destructiveAction && (
        <div
          role="alertdialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1C1512]/60"
        >
          <div className="max-w-md w-full rounded-lg bg-surface-container-lowest border border-error/60 p-5 flex flex-col gap-4">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-error" aria-hidden="true" />
              <h3 className="font-headline text-lg text-on-surface">
                Confirm {destructiveAction.type.toUpperCase()}: {destructiveAction.player.ign}
              </h3>
            </div>
            <p className="text-sm text-on-surface-variant">
              {destructiveAction.type === 'disqualified'
                ? `This will disqualify ${destructiveAction.player.ign} (${destructiveAction.player.teamName}) and revoke match room access.`
                : destructiveAction.type === 'rejected'
                ? `This will reject ${destructiveAction.player.ign}'s registration in ${destructiveAction.player.tournamentTitle}.`
                : `Apply moderation action to ${destructiveAction.player.ign}.`}
            </p>

            {(destructiveAction.type === 'suspended' || destructiveAction.type === 'banned') && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setDestructiveAction({ ...destructiveAction, type: 'suspended' })
                  }
                  className={`flex-1 py-1.5 rounded text-xs font-semibold border cursor-pointer ${
                    destructiveAction.type === 'suspended'
                      ? 'bg-warning text-on-warning border-warning'
                      : 'bg-surface-container-low text-on-surface-variant border-outline-variant'
                  }`}
                >
                  Suspend
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDestructiveAction({ ...destructiveAction, type: 'banned' })
                  }
                  className={`flex-1 py-1.5 rounded text-xs font-semibold border cursor-pointer ${
                    destructiveAction.type === 'banned'
                      ? 'bg-error text-on-error border-error'
                      : 'bg-surface-container-low text-on-surface-variant border-outline-variant'
                  }`}
                >
                  Permanent Ban
                </button>
              </div>
            )}

            <input
              type="text"
              value={destructiveAction.reason}
              onChange={(e) =>
                setDestructiveAction({ ...destructiveAction, reason: e.target.value })
              }
              placeholder="Optional reason / marshal note..."
              className="w-full px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant text-sm text-on-surface"
            />

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDestructiveAction(null)}
                className="px-4 py-2 rounded-md bg-surface-container text-on-surface text-sm font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await updatePlayer(destructiveAction.player.id, {
                    verificationStatus: destructiveAction.type,
                    registrationApproved: false,
                    banReason:
                      destructiveAction.reason.trim() ||
                      `Marked ${destructiveAction.type} by admin`,
                  });
                  setDestructiveAction(null);
                }}
                className="px-4 py-2 rounded-md bg-error text-on-error text-sm font-semibold cursor-pointer"
              >
                Confirm {destructiveAction.type}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
