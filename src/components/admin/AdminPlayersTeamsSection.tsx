import {
  Ban,
  CheckCircle2,
  Lock,
  Search,
  ShieldAlert,
  Smartphone,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { syncPlayerBadgeToFirestore } from '../../firebase';
import { hasPermission } from '../../utils/adminLogic';
import {
  AdminRole,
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
  mode: 'players' | 'teams';
  players: RegisteredPlayer[];
  teams: TeamRecord[];
  userRole: AdminRole;
  userEmail: string;
  token: string;
  onRefresh: () => Promise<void>;
  onFeedback: (msg: string) => void;
}

export function AdminPlayersTeamsSection({
  mode,
  players,
  teams,
  userRole,
  userEmail,
  token,
  onRefresh,
  onFeedback,
}: AdminPlayersTeamsSectionProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [badgeFilter, setBadgeFilter] = useState<'all' | 'user' | 'staff' | 'owner' | 'unverified'>('all');
  const [badgeBusyId, setBadgeBusyId] = useState<string | null>(null);
  const [banTarget, setBanTarget] = useState<{
    player: RegisteredPlayer;
    action: 'suspended' | 'banned';
  } | null>(null);
  const [banReason, setBanReason] = useState('');

  const canBan = hasPermission(userRole, 'ban_player');
  const canVerifyBadge = canAssignBadge(userRole, userEmail);

  const filteredPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return players.filter((p) => {
      if (statusFilter !== 'all' && p.verificationStatus !== statusFilter) return false;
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
    });
  }, [players, search, statusFilter, badgeFilter]);

  const filteredTeams = useMemo(() => {
    const q = search.trim().toLowerCase();
    return teams.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.captainIgn.toLowerCase().includes(q) ||
        t.captainUid.toLowerCase().includes(q)
      );
    });
  }, [teams, search, statusFilter]);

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
      headers: {
        Authorization: `Bearer ${token}`,
      },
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

  return (
    <div className="flex flex-col gap-5">
      {/* Search & Status Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search
              className="w-4 h-4 text-outline absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label={`Search ${mode}`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                mode === 'players'
                  ? 'Search IGN, UID, squad, tournament...'
                  : 'Search team name, captain IGN, UID...'
              }
              className="w-full pl-9 pr-3 py-2 rounded bg-surface-container border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-tertiary"
            />
          </div>

          <select
            aria-label={`Filter ${mode} status`}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded bg-surface-container border border-outline-variant text-sm text-on-surface"
          >
            <option value="all">All Statuses</option>
            {mode === 'players' ? (
              <>
                <option value="verified">Verified</option>
                <option value="pending">Pending Verification</option>
                <option value="rejected">Rejected</option>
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

          {mode === 'players' && (
            <select
              aria-label="Filter players by badge"
              value={badgeFilter}
              onChange={(e) =>
                setBadgeFilter(
                  e.target.value as 'all' | 'user' | 'staff' | 'owner' | 'unverified'
                )
              }
              className="px-3 py-2 rounded bg-surface-container border border-outline-variant text-sm text-on-surface"
            >
              <option value="all">All Badges</option>
              <option value="owner">Owner Badge</option>
              <option value="staff">Staff Badge</option>
              <option value="user">User Badge</option>
              <option value="unverified">Unverified</option>
            </select>
          )}
        </div>

        <span className="font-mono text-mono-sm text-tertiary">
          {mode === 'players' ? (
            <span className="inline-flex items-center gap-1.5">
              <UserCheck className="w-4 h-4" aria-hidden="true" />
              {filteredPlayers.length} Players
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <Users className="w-4 h-4" aria-hidden="true" />
              {filteredTeams.length} Teams
            </span>
          )}
        </span>
      </div>

      {/* Owner-Only Badge Governance Notice */}
      {mode === 'players' && (
        <div className="p-3 rounded-md bg-surface-container-low border border-tertiary/40 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-body text-on-surface-variant">
            <strong className="text-volt font-label">PROFILE BADGE SYSTEM:</strong>{' '}
            Verified badges (<span className="text-volt font-mono">OWNER</span>,{' '}
            <span className="text-tertiary font-mono">STAFF</span>,{' '}
            <span className="text-primary font-mono">USER</span>) appear on the top-left corner of each verified player&apos;s profile.
          </span>
          <span
            className={`inline-flex items-center gap-1.5 font-mono text-[11px] ${
              canVerifyBadge ? 'text-volt' : 'text-outline'
            }`}
          >
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            {canVerifyBadge
              ? 'Owner Active: Verify, grant & remove roles'
              : userRole === 'super_admin'
              ? 'Admin Active: Can remove non-owner roles · Grant is Owner Only'
              : 'Read-only: Only the Owner can grant badges'}
          </span>
        </div>
      )}

      {/* Players Table */}
      {mode === 'players' && (
        <div className="rounded-md bg-surface-container border border-outline-variant/50 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-outline-variant/50 bg-surface-container-low">
                <th className="py-3 px-4 font-label text-label-md text-tertiary">PLAYER PROFILE</th>
                <th className="py-3 px-4 font-label text-label-md text-tertiary">SQUAD / EVENT</th>
                <th className="py-3 px-4 font-label text-label-md text-tertiary">
                  OWNER BADGE VERIFICATION
                </th>
                <th className="py-3 px-4 font-label text-label-md text-tertiary">STATUS</th>
                <th className="py-3 px-4 font-label text-label-md text-tertiary text-right">
                  MODERATION
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/30">
              {filteredPlayers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 px-4 text-center font-body text-outline">
                    No verified players have signed in or registered yet.
                  </td>
                </tr>
              ) : (
                filteredPlayers.map((p) => (
                <tr key={p.id} className="hover:bg-surface-container-high/50">
                  <td className="py-4 px-4">
                    <div className="relative pt-3 pl-2.5 pr-3 pb-2 rounded bg-surface-container-low border border-outline-variant/60 inline-flex items-center gap-3 min-w-[210px]">
                      <ProfileBadge
                        badge={p.badge ?? null}
                        corner
                        showUnverified
                        size="xs"
                        cornerClassName="-top-2.5 -left-1.5"
                      />
                      <div className="w-8 h-8 rounded-full bg-primary-container border border-volt/70 flex items-center justify-center font-headline text-xs text-volt shrink-0">
                        {(p.ign[0] || 'P').toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="font-title text-title-md text-on-surface truncate">
                          {p.ign}
                        </div>
                        <div className="font-mono text-[11px] text-tertiary truncate">
                          {p.gameUid ? `UID: ${p.gameUid} · ` : ''}
                          {p.email}
                        </div>
                      </div>
                    </div>
                    {p.boundDeviceId && (
                      <div className="mt-1.5">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-surface-container-lowest border border-tertiary/40 font-mono text-[10px] text-volt">
                          <Smartphone className="w-3 h-3" aria-hidden="true" />
                          Device: {p.boundDeviceId}
                        </span>
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    <div className="text-sm text-on-surface">{p.teamName}</div>
                    <div className="text-xs text-outline">{p.tournamentTitle}</div>
                  </td>
                  <td className="py-3 px-4">
                    {canVerifyBadge ? (
                      <div className="flex flex-col gap-1.5">
                        <div className="inline-flex flex-wrap items-center gap-1">
                          {(['user', 'staff', 'owner'] as ProfileBadgeType[]).map((badgeOption) => {
                            const active = p.badge === badgeOption;
                            return (
                              <button
                                key={badgeOption}
                                type="button"
                                aria-label={`Grant ${badgeOption} badge to ${p.ign}`}
                                disabled={badgeBusyId === p.id}
                                onClick={() => void assignProfileBadge(p, badgeOption)}
                                className={`px-2 py-1 rounded font-label text-[11px] uppercase border cursor-pointer transition-colors disabled:opacity-50 ${
                                  active
                                    ? badgeOption === 'owner'
                                      ? 'bg-volt text-on-volt border-on-volt'
                                      : badgeOption === 'staff'
                                      ? 'bg-tertiary text-on-tertiary border-on-tertiary'
                                      : 'bg-primary-container text-volt border-volt'
                                    : 'bg-surface-container-lowest text-on-surface-variant border-outline-variant hover:border-volt hover:text-on-surface'
                                }`}
                              >
                                {badgeOption}
                              </button>
                            );
                          })}
                          {p.badge && (
                            <button
                              type="button"
                              aria-label={`Remove role from ${p.ign}`}
                              disabled={badgeBusyId === p.id}
                              onClick={() => void assignProfileBadge(p, null)}
                              className="px-2 py-1 rounded font-label text-[11px] bg-surface-container-lowest border border-error/50 text-error hover:bg-error/10 cursor-pointer disabled:opacity-50"
                            >
                              Remove Role
                            </button>
                          )}
                        </div>
                        <span className="font-mono text-[10px] text-outline">
                          {p.badgeVerified
                            ? `Verified (${p.badge?.toUpperCase()}) by Owner`
                            : 'Select badge to verify user'}
                        </span>
                      </div>
                    ) : (
                      <div className="flex flex-col items-start gap-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <ProfileBadge badge={p.badge ?? null} showUnverified size="xs" />
                          {p.badge &&
                            canRemoveBadge(userRole, userEmail, p.badge ?? null, p.email) && (
                              <button
                                type="button"
                                aria-label={`Remove role from ${p.ign}`}
                                disabled={badgeBusyId === p.id}
                                onClick={() => void assignProfileBadge(p, null)}
                                className="px-2 py-1 rounded font-label text-[11px] bg-surface-container-lowest border border-error/50 text-error hover:bg-error/10 cursor-pointer disabled:opacity-50"
                              >
                                Remove Role
                              </button>
                            )}
                        </div>
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] text-outline">
                          <Lock className="w-3 h-3" aria-hidden="true" />
                          Grant: Owner Only
                        </span>
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`inline-flex items-center gap-1 font-label text-xs uppercase ${
                        p.verificationStatus === 'verified'
                          ? 'text-success'
                          : p.verificationStatus === 'pending'
                          ? 'text-warning'
                          : 'text-error'
                      }`}
                    >
                      {p.verificationStatus}
                    </span>
                    <div className="font-mono text-[11px] text-outline mt-0.5">
                      {p.registrationApproved ? 'Reg Approved' : 'Account Registered'}
                    </div>
                    {p.banReason && (
                      <p className="text-[11px] text-error mt-0.5">{p.banReason}</p>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex flex-wrap justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          updatePlayer(p.id, {
                            verificationStatus: 'verified',
                            registrationApproved: true,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-success/20 border border-success/50 text-success font-label text-[11px] cursor-pointer"
                      >
                        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                        Verify &amp; Approve
                      </button>
                      {p.boundDeviceId && (
                        <button
                          type="button"
                          onClick={() => resetDeviceLock(p.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-surface-container-high border border-tertiary/60 text-tertiary font-label text-[11px] cursor-pointer"
                        >
                          <Smartphone className="w-3 h-3" aria-hidden="true" />
                          Reset Device
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          updatePlayer(p.id, {
                            verificationStatus: 'rejected',
                            registrationApproved: false,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-surface-container-high border border-outline-variant text-on-surface-variant font-label text-[11px] cursor-pointer"
                      >
                        <XCircle className="w-3 h-3" aria-hidden="true" />
                        Reject
                      </button>
                      {canBan && (
                        <button
                          type="button"
                          onClick={() => {
                            setBanTarget({ player: p, action: 'suspended' });
                            setBanReason('');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-error/20 border border-error/50 text-error font-label text-[11px] cursor-pointer"
                        >
                          <Ban className="w-3 h-3" aria-hidden="true" />
                          Suspend/Ban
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
      )}

      {/* Teams Grid */}
      {mode === 'teams' && (
        filteredTeams.length === 0 ? (
          <div className="p-8 rounded-md bg-surface-container border border-outline-variant/50 text-center font-body text-outline">
            No squads have registered for Free Fire MAX brackets yet.
          </div>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredTeams.map((t) => (
            <article
              key={t.id}
              className="p-4 rounded-md bg-surface-container border border-outline-variant/60 flex flex-col gap-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="font-label text-[11px] text-tertiary">
                    {t.tournamentTitle} · {t.groupName}
                  </span>
                  <h3 className="font-headline text-title-lg text-on-surface">{t.name}</h3>
                  <p className="font-mono text-xs text-outline">
                    Capt: {t.captainIgn} ({t.captainUid})
                  </p>
                </div>
                <select
                  aria-label={`Status for team ${t.name}`}
                  value={t.status}
                  onChange={(e) =>
                    updateTeam(t.id, { status: e.target.value as TeamRecord['status'] })
                  }
                  className="px-2.5 py-1 rounded bg-surface-container-lowest border border-outline-variant text-xs font-label text-on-surface"
                >
                  <option value="approved">Approved</option>
                  <option value="pending">Pending</option>
                  <option value="rejected">Rejected</option>
                  <option value="suspended">Suspended</option>
                </select>
              </div>

              <div className="p-2.5 rounded bg-surface-container-low border border-outline-variant/40 flex flex-col gap-1.5">
                <span className="font-label text-[11px] text-outline">
                  ROSTER MEMBERS ({t.members.length})
                </span>
                {t.members.map((m) => (
                  <div
                    key={m.gameUid}
                    className="flex items-center justify-between text-xs text-on-surface-variant"
                  >
                    <span className="font-medium text-on-surface">{m.ign}</span>
                    <span className="font-mono text-outline">
                      {m.gameUid} · {m.role}
                    </span>
                  </div>
                ))}
              </div>
            </article>
          ))}
        </div>
        )
      )}

      {/* Suspend / Ban Confirmation Dialog */}
      {banTarget && (
        <div
          role="alertdialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80"
        >
          <div className="max-w-md w-full rounded-lg bg-surface-container border-2 border-error p-5 flex flex-col gap-4 shadow-[5px_5px_0_0] shadow-magenta">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-error" aria-hidden="true" />
              <h3 className="font-headline text-title-lg text-on-surface">
                Moderation Action: {banTarget.player.ign}
              </h3>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setBanTarget({ ...banTarget, action: 'suspended' })}
                className={`flex-1 py-1.5 rounded font-label text-xs border cursor-pointer ${
                  banTarget.action === 'suspended'
                    ? 'bg-warning text-on-warning border-on-warning'
                    : 'bg-surface-container-low text-on-surface-variant border-outline-variant'
                }`}
              >
                Temporary Suspend
              </button>
              <button
                type="button"
                onClick={() => setBanTarget({ ...banTarget, action: 'banned' })}
                className={`flex-1 py-1.5 rounded font-label text-xs border cursor-pointer ${
                  banTarget.action === 'banned'
                    ? 'bg-error text-on-error border-on-error'
                    : 'bg-surface-container-low text-on-surface-variant border-outline-variant'
                }`}
              >
                Permanent Ban
              </button>
            </div>
            <input
              type="text"
              value={banReason}
              onChange={(e) => setBanReason(e.target.value)}
              placeholder="Rule violation reason (e.g. Emulator detected in Room #4)"
              className="w-full px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-sm text-on-surface"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBanTarget(null)}
                className="px-4 py-2 rounded bg-surface-container-high text-on-surface font-label text-label-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await updatePlayer(banTarget.player.id, {
                    verificationStatus: banTarget.action,
                    registrationApproved: false,
                    banReason: banReason.trim() || 'Fair play violation',
                  });
                  setBanTarget(null);
                }}
                className="px-4 py-2 rounded bg-error text-on-error font-label text-label-md cursor-pointer"
              >
                Confirm {banTarget.action === 'banned' ? 'Ban' : 'Suspension'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
