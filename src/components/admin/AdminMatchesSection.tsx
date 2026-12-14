import {
  Award,
  CheckCircle2,
  Clock,
  Crown,
  GitBranch,
  KeyRound,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Swords,
  Trophy,
  Unlock,
} from 'lucide-react';
import { FormEvent, useMemo, useState } from 'react';
import { syncMatchWinnerToFirestore } from '../../firebase';
import { computeTeamMatchTotal, hasPermission } from '../../utils/adminLogic';
import {
  AdminRole,
  AdminTournament,
  MatchItem,
  MatchStatus,
  MatchTeamScore,
  RegisteredPlayer,
  ScoringRules,
  TeamRecord,
  TournamentFormat,
} from '../../utils/adminTypes';
import {
  buildFormatContenderOptions,
  getFormatWinnerConfig,
  resolveMatchFormat,
} from '../../utils/matchWinnerLogic';

interface AdminMatchesSectionProps {
  matches: MatchItem[];
  tournaments: AdminTournament[];
  teams: TeamRecord[];
  players: RegisteredPlayer[];
  scoringRules: ScoringRules;
  userRole: AdminRole;
  token: string;
  onRefresh: () => Promise<void>;
  onFeedback: (msg: string) => void;
}

const CUSTOM_CONTENDER_VALUE = '__custom__';

interface WinnerDraftState {
  winnerSelect: string;
  customWinnerName: string;
  runnerUpSelect: string;
  customRunnerUpName: string;
  winnerKills: string;
  scoreline: string;
  completeTournament: boolean;
  error: string;
  submitting: boolean;
}

function isoToLocalInput(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function AdminMatchesSection({
  matches,
  tournaments,
  teams,
  players,
  scoringRules,
  userRole,
  token,
  onRefresh,
  onFeedback,
}: AdminMatchesSectionProps) {
  const [selectedTournamentId, setSelectedTournamentId] = useState<string>('all');
  const [formatFilter, setFormatFilter] = useState<'all' | TournamentFormat>('all');
  const [editingMatchId, setEditingMatchId] = useState<string | null>(null);
  const [draftScores, setDraftScores] = useState<MatchTeamScore[]>([]);
  const [auditReason, setAuditReason] = useState('');

  // Inline Room Credential Drafts
  const [roomDrafts, setRoomDrafts] = useState<
    Record<string, { roomId: string; passcode: string; releaseIsoLocal: string; scheduleText: string }>
  >({});

  // Winner selection panel state
  const [winnerPanelMatchId, setWinnerPanelMatchId] = useState<string | null>(null);
  const [winnerDraft, setWinnerDraft] = useState<WinnerDraftState>({
    winnerSelect: '',
    customWinnerName: '',
    runnerUpSelect: '',
    customRunnerUpName: '',
    winnerKills: '',
    scoreline: '',
    completeTournament: false,
    error: '',
    submitting: false,
  });

  // Create match form
  const [newTournamentId, setNewTournamentId] = useState<string>(tournaments[0]?.id || '');
  const [newRoundName, setNewRoundName] = useState('Round 1 · Qualifier');
  const [newGroupName, setNewGroupName] = useState('Group A');
  const [newScheduleIst, setNewScheduleIst] = useState('');
  const [newRoomId, setNewRoomId] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [newReleaseAtLocal, setNewReleaseAtLocal] = useState('');
  const [bracketGroupCount, setBracketGroupCount] = useState(2);

  const canManage = hasPermission(userRole, 'manage_matches');

  const tournamentById = useMemo(() => {
    const map = new Map<string, AdminTournament>();
    for (const t of tournaments) {
      map.set(t.id, t);
    }
    return map;
  }, [tournaments]);

  const visibleMatches = useMemo(
    () =>
      matches.filter((m) => {
        if (selectedTournamentId !== 'all' && m.tournamentId !== selectedTournamentId) {
          return false;
        }
        if (formatFilter !== 'all') {
          const fmt = resolveMatchFormat(m, tournamentById.get(m.tournamentId));
          if (fmt !== formatFilter) return false;
        }
        return true;
      }),
    [matches, selectedTournamentId, formatFilter, tournamentById]
  );

  const handleGenerateBracket = async () => {
    const targetId =
      selectedTournamentId !== 'all' ? selectedTournamentId : newTournamentId || tournaments[0]?.id;
    if (!targetId) return;
    const res = await fetch('/api/admin/matches/generate-bracket', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ tournamentId: targetId, groupCount: bracketGroupCount }),
    });
    if (res.ok) {
      await onRefresh();
      onFeedback(`Generated ${bracketGroupCount}-group bracket matches.`);
    }
  };

  const handleCreateMatch = async (e: FormEvent) => {
    e.preventDefault();
    const targetId = newTournamentId || tournaments[0]?.id;
    if (!targetId) return;
    const parentT = tournamentById.get(targetId);
    const releaseIso = newReleaseAtLocal ? new Date(newReleaseAtLocal).toISOString() : undefined;

    const res = await fetch('/api/admin/matches', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        tournamentId: targetId,
        roundName: newRoundName.trim() || 'Round 1 · Qualifier',
        groupName: newGroupName.trim() || 'Group A',
        matchDateTimeIst: newScheduleIst.trim() || parentT?.matchDateTimeIst || 'Scheduled IST',
        roomId: newRoomId.trim() || undefined,
        passcode: newPasscode.trim() || undefined,
        roomReleaseAtIso: releaseIso,
        roomReleaseScheduledAt: releaseIso
          ? `${new Date(releaseIso).toLocaleString('en-IN', {
              timeZone: 'Asia/Kolkata',
              dateStyle: 'medium',
              timeStyle: 'short',
            })} IST`
          : undefined,
        verifiedParticipantsOnly: true,
      }),
    });
    if (res.ok) {
      setNewRoomId('');
      setNewPasscode('');
      setNewReleaseAtLocal('');
      setNewScheduleIst('');
      await onRefresh();
      onFeedback(`Created ${newRoundName} (${newGroupName}).`);
    }
  };

  const handlePatchMatch = async (
    matchId: string,
    patch: Partial<MatchItem> & { scoreAuditReason?: string }
  ) => {
    const res = await fetch(`/api/admin/matches/${matchId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      await onRefresh();
      onFeedback('Match settings and credentials saved.');
    }
  };

  const getRoomDraft = (m: MatchItem) =>
    roomDrafts[m.id] || {
      roomId: m.roomId,
      passcode: m.passcode,
      releaseIsoLocal: isoToLocalInput(m.roomReleaseAtIso),
      scheduleText: m.matchDateTimeIst,
    };

  const saveRoomDetails = async (m: MatchItem, publishNow?: boolean) => {
    const draft = getRoomDraft(m);
    const nextIso = draft.releaseIsoLocal ? new Date(draft.releaseIsoLocal).toISOString() : '';
    await handlePatchMatch(m.id, {
      roomId: draft.roomId.trim() || m.roomId,
      passcode: draft.passcode.trim() || m.passcode,
      matchDateTimeIst: draft.scheduleText.trim() || m.matchDateTimeIst,
      roomReleaseAtIso: nextIso || undefined,
      roomReleaseScheduledAt: nextIso
        ? `${new Date(nextIso).toLocaleString('en-IN', {
            timeZone: 'Asia/Kolkata',
            dateStyle: 'medium',
            timeStyle: 'short',
          })} IST`
        : m.roomReleaseScheduledAt,
      ...(typeof publishNow === 'boolean' ? { roomReleased: publishNow } : {}),
    });
  };

  const openScoreEditor = (m: MatchItem) => {
    setEditingMatchId(m.id);
    setDraftScores(structuredClone(m.teamScores));
    setAuditReason('');
  };

  const saveScores = async (matchId: string) => {
    await handlePatchMatch(matchId, {
      teamScores: draftScores,
      scoreAuditReason: auditReason.trim() || 'Admin match score entry',
    });
    setEditingMatchId(null);
  };

  const openWinnerChooser = (m: MatchItem) => {
    const parentTournament = tournamentById.get(m.tournamentId);
    const fmt = resolveMatchFormat(m, parentTournament);
    const options = buildFormatContenderOptions({
      format: fmt,
      match: m,
      teams,
      players,
    });

    const preselectedWinner = m.winnerName
      ? options.find((o) => o.name.toLowerCase() === m.winnerName!.toLowerCase())
      : options[0];

    const preselectedRunner = m.runnerUpName
      ? options.find((o) => o.name.toLowerCase() === m.runnerUpName!.toLowerCase())
      : undefined;

    const winnerKillsVal = preselectedWinner ? String(preselectedWinner.currentKills) : '';

    setWinnerPanelMatchId(m.id);
    setWinnerDraft({
      winnerSelect: preselectedWinner
        ? preselectedWinner.name
        : m.winnerName
        ? CUSTOM_CONTENDER_VALUE
        : options.length === 0
        ? CUSTOM_CONTENDER_VALUE
        : '',
      customWinnerName: !preselectedWinner && m.winnerName ? m.winnerName : '',
      runnerUpSelect: preselectedRunner
        ? preselectedRunner.name
        : m.runnerUpName
        ? CUSTOM_CONTENDER_VALUE
        : '',
      customRunnerUpName: !preselectedRunner && m.runnerUpName ? m.runnerUpName : '',
      winnerKills: winnerKillsVal,
      scoreline: m.winnerScoreline || '',
      completeTournament: parentTournament?.status === 'completed',
      error: '',
      submitting: false,
    });
  };

  const handleDeclareWinner = async (e: FormEvent, m: MatchItem) => {
    e.preventDefault();
    const parentTournament = tournamentById.get(m.tournamentId);
    const fmt = resolveMatchFormat(m, parentTournament);
    const options = buildFormatContenderOptions({
      format: fmt,
      match: m,
      teams,
      players,
    });

    const resolvedWinnerName =
      winnerDraft.winnerSelect === CUSTOM_CONTENDER_VALUE
        ? winnerDraft.customWinnerName.trim()
        : winnerDraft.winnerSelect.trim();

    if (!resolvedWinnerName) {
      setWinnerDraft((prev) => ({
        ...prev,
        error: `Please select or enter a ${fmt} match winner.`,
      }));
      return;
    }

    const resolvedRunnerUpName =
      winnerDraft.runnerUpSelect === CUSTOM_CONTENDER_VALUE
        ? winnerDraft.customRunnerUpName.trim()
        : winnerDraft.runnerUpSelect.trim();

    if (
      resolvedRunnerUpName &&
      resolvedRunnerUpName.toLowerCase() === resolvedWinnerName.toLowerCase()
    ) {
      setWinnerDraft((prev) => ({
        ...prev,
        error: 'Winner and runner-up cannot be the same contender.',
      }));
      return;
    }

    const matchedWinnerOpt = options.find(
      (o) => o.name.toLowerCase() === resolvedWinnerName.toLowerCase()
    );
    const matchedRunnerOpt = resolvedRunnerUpName
      ? options.find((o) => o.name.toLowerCase() === resolvedRunnerUpName.toLowerCase())
      : undefined;

    setWinnerDraft((prev) => ({ ...prev, error: '', submitting: true }));
    try {
      const res = await fetch(`/api/admin/matches/${m.id}/winner`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          winnerId: matchedWinnerOpt?.id,
          winnerName: resolvedWinnerName,
          runnerUpId: matchedRunnerOpt?.id,
          runnerUpName: resolvedRunnerUpName || undefined,
          winnerKills:
            winnerDraft.winnerKills.trim() !== '' ? Number(winnerDraft.winnerKills) : undefined,
          scoreline: winnerDraft.scoreline.trim() || undefined,
          completeTournament: winnerDraft.completeTournament,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setWinnerDraft((prev) => ({
          ...prev,
          error: data.error || 'Failed to declare match winner.',
          submitting: false,
        }));
        return;
      }

      if (data.tournament && data.match) {
        void syncMatchWinnerToFirestore({
          tournament: data.tournament,
          match: data.match,
        }).catch(() => undefined);
      }

      setWinnerPanelMatchId(null);
      await onRefresh();
      onFeedback(
        `Declared ${resolvedWinnerName} as ${fmt} winner for ${m.roundName}${
          winnerDraft.completeTournament ? ' & published to Hall of Fame.' : '.'
        }`
      );
    } catch {
      setWinnerDraft((prev) => ({
        ...prev,
        error: 'Network error declaring match winner.',
        submitting: false,
      }));
    }
  };

  const handleClearWinner = async (m: MatchItem) => {
    const res = await fetch(`/api/admin/matches/${m.id}/winner`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      if (winnerPanelMatchId === m.id) {
        setWinnerPanelMatchId(null);
      }
      await onRefresh();
      onFeedback(`Cleared declared winner for ${m.roundName}.`);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Create Match Round & Schedule Panel */}
      {canManage && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form
            onSubmit={handleCreateMatch}
            className="lg:col-span-9 p-4 rounded-lg bg-surface-container-lowest border border-outline-variant/60 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
          >
            <div className="sm:col-span-2 flex flex-col gap-1">
              <label htmlFor="m-tourney" className="text-xs font-semibold text-on-surface-variant">
                Tournament
              </label>
              <select
                id="m-tourney"
                value={newTournamentId}
                onChange={(e) => setNewTournamentId(e.target.value)}
                className="px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant text-sm text-on-surface"
              >
                {tournaments.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} ({t.format})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="m-round" className="text-xs font-semibold text-on-surface-variant">
                Match Round
              </label>
              <input
                id="m-round"
                type="text"
                value={newRoundName}
                onChange={(e) => setNewRoundName(e.target.value)}
                className="px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant text-sm text-on-surface"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="m-group" className="text-xs font-semibold text-on-surface-variant">
                Group / Lobby
              </label>
              <input
                id="m-group"
                type="text"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                className="px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant text-sm text-on-surface"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="m-room" className="text-xs font-semibold text-on-surface-variant">
                Room ID
              </label>
              <input
                id="m-room"
                type="text"
                value={newRoomId}
                onChange={(e) => setNewRoomId(e.target.value)}
                placeholder="Auto or custom"
                className="px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant text-sm font-mono text-on-surface"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="m-pass" className="text-xs font-semibold text-on-surface-variant">
                Room Password
              </label>
              <input
                id="m-pass"
                type="text"
                value={newPasscode}
                onChange={(e) => setNewPasscode(e.target.value)}
                placeholder="Auto or custom"
                className="px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant text-sm font-mono text-on-surface"
              />
            </div>
            <div className="sm:col-span-2 flex flex-col gap-1">
              <label htmlFor="m-sched" className="text-xs font-semibold text-on-surface-variant">
                Match Schedule (IST)
              </label>
              <input
                id="m-sched"
                type="text"
                value={newScheduleIst}
                onChange={(e) => setNewScheduleIst(e.target.value)}
                placeholder="e.g. Dec 20 · 20:00 IST"
                className="px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant text-sm font-mono text-on-surface"
              />
            </div>
            <div className="sm:col-span-2 flex flex-col gap-1">
              <label htmlFor="m-release-at" className="text-xs font-semibold text-on-surface-variant">
                Credential Release Time (Optional)
              </label>
              <input
                id="m-release-at"
                type="datetime-local"
                value={newReleaseAtLocal}
                onChange={(e) => setNewReleaseAtLocal(e.target.value)}
                className="px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant text-sm font-mono text-on-surface"
              />
            </div>
            <div className="sm:col-span-2 flex justify-end">
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md bg-volt text-on-volt font-semibold text-sm hover:brightness-105 cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Create Match Round
              </button>
            </div>
          </form>

          <div className="lg:col-span-3 p-4 rounded-lg bg-surface-container-lowest border border-tertiary/35 flex flex-col justify-between gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor="bracket-groups" className="text-xs font-semibold text-tertiary">
                Quick Bracket Generator
              </label>
              <select
                id="bracket-groups"
                value={bracketGroupCount}
                onChange={(e) => setBracketGroupCount(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant text-sm text-on-surface"
              >
                <option value={2}>2 Groups (A / B)</option>
                <option value={4}>4 Groups (A – D)</option>
                <option value={8}>8 Groups (A – H)</option>
              </select>
            </div>
            <button
              type="button"
              onClick={handleGenerateBracket}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md bg-surface-container border border-tertiary/50 text-tertiary hover:bg-tertiary/10 font-semibold text-sm cursor-pointer"
            >
              <GitBranch className="w-4 h-4" aria-hidden="true" />
              Generate Bracket
            </button>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Swords className="w-4 h-4 text-tertiary" aria-hidden="true" />
          <span className="text-sm font-semibold text-on-surface">
            Matches &amp; Room Credentials ({visibleMatches.length})
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter matches by format"
            value={formatFilter}
            onChange={(e) => setFormatFilter(e.target.value as 'all' | TournamentFormat)}
            className="px-3 py-2 rounded-md bg-surface-container-lowest border border-outline-variant text-sm text-on-surface"
          >
            <option value="all">All Modes</option>
            <option value="Solo">Solo</option>
            <option value="Duo">Duo</option>
            <option value="Squad">Squad</option>
            <option value="5v5">5v5</option>
          </select>
          <select
            aria-label="Filter matches by tournament"
            value={selectedTournamentId}
            onChange={(e) => setSelectedTournamentId(e.target.value)}
            className="px-3 py-2 rounded-md bg-surface-container-lowest border border-outline-variant text-sm text-on-surface"
          >
            <option value="all">All Tournaments</option>
            {tournaments.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title} ({t.format})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Matches List */}
      {visibleMatches.length === 0 ? (
        <div className="p-8 rounded-lg bg-surface-container-lowest border border-outline-variant/60 text-center flex flex-col items-center gap-2">
          <Trophy className="w-7 h-7 text-tertiary" aria-hidden="true" />
          <p className="font-headline text-base text-on-surface">No Matches Created Yet</p>
          <p className="text-sm text-outline max-w-md">
            Create a match round above to set Room ID, Password, and release time for registered participants.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {visibleMatches.map((m) => {
            const editing = editingMatchId === m.id;
            const choosingWinner = winnerPanelMatchId === m.id;
            const parentTournament = tournamentById.get(m.tournamentId);
            const matchFormat = resolveMatchFormat(m, parentTournament);
            const fmtConfig = getFormatWinnerConfig(
              matchFormat,
              parentTournament?.matchMode,
              parentTournament?.mapOrFormat
            );
            const contenderOptions = buildFormatContenderOptions({
              format: matchFormat,
              match: m,
              teams,
              players,
            });
            const draft = getRoomDraft(m);

            return (
              <article
                key={m.id}
                data-testid={`admin-match-card-${m.id}`}
                className="p-4 sm:p-5 rounded-lg bg-surface-container-lowest border border-outline-variant/60 flex flex-col gap-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-volt/15 border border-volt/40 font-mono text-[11px] text-volt uppercase">
                        {matchFormat}
                      </span>
                      <span className="text-xs font-semibold text-tertiary">
                        {m.tournamentTitle}
                      </span>
                      <span className="font-mono text-[11px] text-outline">
                        · {m.groupName} · {m.matchDateTimeIst}
                      </span>
                    </div>
                    <h3 className="font-headline text-lg text-on-surface mt-1">{m.roundName}</h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {canManage && (
                      <button
                        type="button"
                        onClick={() =>
                          choosingWinner ? setWinnerPanelMatchId(null) : openWinnerChooser(m)
                        }
                        aria-label={`${m.winnerName ? 'Change' : 'Choose'} winner for ${m.roundName}`}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold text-xs cursor-pointer ${
                          choosingWinner
                            ? 'bg-surface-container text-on-surface border border-outline'
                            : 'bg-volt text-on-volt'
                        }`}
                      >
                        <Crown className="w-3.5 h-3.5" aria-hidden="true" />
                        {choosingWinner
                          ? 'Close Winner Panel'
                          : m.winnerName
                          ? 'Change Winner'
                          : `Choose ${matchFormat} Winner`}
                      </button>
                    )}

                    <select
                      aria-label={`Status for ${m.roundName}`}
                      value={m.status}
                      disabled={!canManage}
                      onChange={(e) =>
                        void handlePatchMatch(m.id, { status: e.target.value as MatchStatus })
                      }
                      className="px-2.5 py-1.5 rounded-md bg-surface-container-low border border-outline-variant text-xs font-semibold text-on-surface"
                    >
                      <option value="upcoming">Upcoming</option>
                      <option value="live">Live</option>
                      <option value="completed">Completed</option>
                      <option value="postponed">Postponed</option>
                      <option value="cancelled">Cancelled</option>
                    </select>

                    <button
                      type="button"
                      disabled={!canManage}
                      onClick={() =>
                        void handlePatchMatch(m.id, { roomReleased: !m.roomReleased })
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border cursor-pointer ${
                        m.roomReleased
                          ? 'bg-success/15 text-success border-success/40'
                          : 'bg-surface-container text-warning border-warning/40'
                      }`}
                    >
                      {m.roomReleased ? (
                        <>
                          <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                          Room Published
                        </>
                      ) : (
                        <>
                          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                          Publish Room Details
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Declared Winner Banner */}
                {m.winnerName && (
                  <div
                    data-testid={`match-winner-banner-${m.id}`}
                    className="p-3.5 rounded-md bg-surface-container-low border border-volt/50 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-9 h-9 rounded-md bg-volt text-on-volt flex items-center justify-center shrink-0">
                        <Crown className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] text-volt uppercase">
                            OFFICIAL {(m.winnerFormat || matchFormat).toUpperCase()} WINNER
                          </span>
                          {m.winnerScoreline && (
                            <span className="px-2 py-0.5 rounded bg-surface-container-low border border-tertiary/40 font-mono text-[11px] text-tertiary">
                              {m.winnerScoreline}
                            </span>
                          )}
                        </div>
                        <p className="font-semibold text-base text-on-surface truncate">
                          {m.winnerName}
                        </p>
                        <p className="font-mono text-[11px] text-outline">
                          {m.runnerUpName ? `Runner-Up: ${m.runnerUpName} · ` : ''}
                          Declared by {m.winnerDeclaredBy || 'Admin'}
                        </p>
                      </div>
                    </div>

                    {canManage && (
                      <button
                        type="button"
                        onClick={() => void handleClearWinner(m)}
                        aria-label={`Clear winner for ${m.roundName}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-container border border-outline-variant hover:border-error text-xs font-semibold text-error cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        Clear Winner
                      </button>
                    )}
                  </div>
                )}

                {/* Format-Aware Winner Selection Panel */}
                {canManage && choosingWinner && (
                  <form
                    onSubmit={(e) => void handleDeclareWinner(e, m)}
                    data-testid={`winner-chooser-form-${m.id}`}
                    className="p-4 rounded-md bg-surface-container-low border border-tertiary/50 flex flex-col gap-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/60 pb-2">
                      <div className="flex items-center gap-2">
                        <Award className="w-4 h-4 text-volt" aria-hidden="true" />
                        <span className="font-mono text-xs font-semibold text-volt uppercase">
                          CHOOSE {matchFormat.toUpperCase()} MATCH WINNER
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-tertiary">
                        {contenderOptions.length} contenders
                      </span>
                    </div>

                    <p className="text-xs text-outline">{fmtConfig.helperText}</p>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1">
                        <label htmlFor={`win-select-${m.id}`} className="text-xs font-semibold text-on-surface-variant">
                          {fmtConfig.selectLabel}
                        </label>
                        <select
                          id={`win-select-${m.id}`}
                          value={winnerDraft.winnerSelect}
                          onChange={(e) => {
                            const val = e.target.value;
                            const opt = contenderOptions.find((o) => o.name === val);
                            setWinnerDraft((prev) => ({
                              ...prev,
                              winnerSelect: val,
                              winnerKills: opt ? String(opt.currentKills) : prev.winnerKills,
                              error: '',
                            }));
                          }}
                          className="px-3 py-2 rounded-md bg-surface-container-lowest border border-outline-variant text-sm text-on-surface"
                        >
                          <option value="">Select {fmtConfig.contenderNoun}...</option>
                          {contenderOptions.map((opt) => (
                            <option key={opt.id + opt.name} value={opt.name}>
                              {opt.name} — {opt.subtitle}
                            </option>
                          ))}
                          <option value={CUSTOM_CONTENDER_VALUE}>
                            + Enter custom {fmtConfig.contenderNoun} name...
                          </option>
                        </select>

                        {winnerDraft.winnerSelect === CUSTOM_CONTENDER_VALUE && (
                          <input
                            type="text"
                            value={winnerDraft.customWinnerName}
                            onChange={(e) =>
                              setWinnerDraft((prev) => ({
                                ...prev,
                                customWinnerName: e.target.value,
                                error: '',
                              }))
                            }
                            placeholder={fmtConfig.customPlaceholder}
                            className="mt-1 px-3 py-2 rounded-md bg-surface-container-lowest border border-tertiary/50 text-sm text-on-surface"
                          />
                        )}
                      </div>

                      <div className="flex flex-col gap-1">
                        <label htmlFor={`runner-select-${m.id}`} className="text-xs font-semibold text-on-surface-variant">
                          {fmtConfig.runnerUpLabel}
                        </label>
                        <select
                          id={`runner-select-${m.id}`}
                          value={winnerDraft.runnerUpSelect}
                          onChange={(e) =>
                            setWinnerDraft((prev) => ({
                              ...prev,
                              runnerUpSelect: e.target.value,
                              error: '',
                            }))
                          }
                          className="px-3 py-2 rounded-md bg-surface-container-lowest border border-outline-variant text-sm text-on-surface"
                        >
                          <option value="">None / Not Specified</option>
                          {contenderOptions
                            .filter(
                              (opt) =>
                                opt.name.toLowerCase() !== winnerDraft.winnerSelect.toLowerCase()
                            )
                            .map((opt) => (
                              <option key={`run-${opt.id}-${opt.name}`} value={opt.name}>
                                {opt.name} — {opt.subtitle}
                              </option>
                            ))}
                          <option value={CUSTOM_CONTENDER_VALUE}>+ Custom Runner-Up...</option>
                        </select>

                        {winnerDraft.runnerUpSelect === CUSTOM_CONTENDER_VALUE && (
                          <input
                            type="text"
                            value={winnerDraft.customRunnerUpName}
                            onChange={(e) =>
                              setWinnerDraft((prev) => ({
                                ...prev,
                                customRunnerUpName: e.target.value,
                                error: '',
                              }))
                            }
                            placeholder="Enter runner-up name"
                            className="mt-1 px-3 py-2 rounded-md bg-surface-container-lowest border border-outline-variant text-sm text-on-surface"
                          />
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1">
                        <label htmlFor={`win-scoreline-${m.id}`} className="text-xs font-semibold text-on-surface-variant">
                          {fmtConfig.scorelineLabel}
                        </label>
                        <input
                          id={`win-scoreline-${m.id}`}
                          type="text"
                          value={winnerDraft.scoreline}
                          onChange={(e) =>
                            setWinnerDraft((prev) => ({ ...prev, scoreline: e.target.value }))
                          }
                          placeholder={fmtConfig.scorelinePlaceholder}
                          className="px-3 py-2 rounded-md bg-surface-container-lowest border border-outline-variant text-sm text-on-surface"
                        />
                      </div>

                      <div className="flex flex-col gap-1">
                        <label htmlFor={`win-kills-${m.id}`} className="text-xs font-semibold text-on-surface-variant">
                          Winner Eliminations / Kills (Optional)
                        </label>
                        <input
                          id={`win-kills-${m.id}`}
                          type="number"
                          min={0}
                          max={250}
                          value={winnerDraft.winnerKills}
                          onChange={(e) =>
                            setWinnerDraft((prev) => ({ ...prev, winnerKills: e.target.value }))
                          }
                          className="px-3 py-2 rounded-md bg-surface-container-lowest border border-outline-variant font-mono text-sm text-on-surface"
                        />
                      </div>
                    </div>

                    <label className="flex items-center gap-2 text-xs text-on-surface-variant cursor-pointer">
                      <input
                        type="checkbox"
                        checked={winnerDraft.completeTournament}
                        onChange={(e) =>
                          setWinnerDraft((prev) => ({
                            ...prev,
                            completeTournament: e.target.checked,
                          }))
                        }
                        className="rounded border-outline bg-surface-container-lowest text-volt"
                      />
                      <span>
                        Mark <strong>{m.tournamentTitle}</strong> Completed &amp; feature in Hall of Fame
                      </span>
                    </label>

                    {winnerDraft.error && (
                      <p role="alert" className="text-xs text-error font-semibold">
                        {winnerDraft.error}
                      </p>
                    )}

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setWinnerPanelMatchId(null)}
                        className="px-3.5 py-1.5 rounded-md bg-surface-container text-on-surface-variant text-xs font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={winnerDraft.submitting}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-volt text-on-volt text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        {winnerDraft.submitting ? 'Saving...' : `Declare ${matchFormat} Winner`}
                      </button>
                    </div>
                  </form>
                )}

                {/* Room Credentials, Release Time & Participant Gate */}
                <div className="p-3.5 rounded-md bg-surface-container-low border border-outline-variant/60 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                  <div className="flex flex-col gap-1">
                    <label htmlFor={`room-id-${m.id}`} className="text-[11px] font-mono text-outline flex items-center gap-1">
                      <KeyRound className="w-3 h-3 text-volt" aria-hidden="true" />
                      ROOM ID
                    </label>
                    <input
                      id={`room-id-${m.id}`}
                      type="text"
                      value={draft.roomId}
                      disabled={!canManage}
                      onChange={(e) =>
                        setRoomDrafts((prev) => ({
                          ...prev,
                          [m.id]: { ...draft, roomId: e.target.value },
                        }))
                      }
                      className="px-2.5 py-1.5 rounded bg-surface-container-lowest border border-outline-variant font-mono text-xs text-on-surface"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor={`room-pass-${m.id}`} className="text-[11px] font-mono text-outline">
                      ROOM PASSWORD
                    </label>
                    <input
                      id={`room-pass-${m.id}`}
                      type="text"
                      value={draft.passcode}
                      disabled={!canManage}
                      onChange={(e) =>
                        setRoomDrafts((prev) => ({
                          ...prev,
                          [m.id]: { ...draft, passcode: e.target.value },
                        }))
                      }
                      className="px-2.5 py-1.5 rounded bg-surface-container-lowest border border-outline-variant font-mono text-xs text-on-surface"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor={`room-rel-${m.id}`} className="text-[11px] font-mono text-outline flex items-center gap-1">
                      <Clock className="w-3 h-3 text-tertiary" aria-hidden="true" />
                      CREDENTIAL RELEASE TIME
                    </label>
                    <input
                      id={`room-rel-${m.id}`}
                      type="datetime-local"
                      value={draft.releaseIsoLocal}
                      disabled={!canManage}
                      onChange={(e) =>
                        setRoomDrafts((prev) => ({
                          ...prev,
                          [m.id]: { ...draft, releaseIsoLocal: e.target.value },
                        }))
                      }
                      className="px-2.5 py-1.5 rounded bg-surface-container-lowest border border-outline-variant font-mono text-xs text-on-surface"
                    />
                  </div>

                  <label className="flex items-center gap-2 text-xs text-on-surface-variant cursor-pointer pb-1.5">
                    <input
                      type="checkbox"
                      checked={m.verifiedParticipantsOnly}
                      disabled={!canManage}
                      onChange={(e) =>
                        void handlePatchMatch(m.id, { verifiedParticipantsOnly: e.target.checked })
                      }
                      className="rounded border-outline bg-surface-container-lowest text-volt"
                    />
                    <span>Eligible Participants Only</span>
                  </label>

                  {canManage && (
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => void saveRoomDetails(m)}
                        className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded bg-surface-container border border-outline-variant hover:border-tertiary text-xs font-semibold text-on-surface cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5 text-tertiary" aria-hidden="true" />
                        Save Room
                      </button>
                      {!m.roomReleased && (
                        <button
                          type="button"
                          onClick={() => void saveRoomDetails(m, true)}
                          className="px-3 py-1.5 rounded bg-volt text-on-volt text-xs font-semibold cursor-pointer"
                        >
                          Publish
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Lobby Standings */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs text-outline">
                      MATCH STANDINGS ({m.teamScores.length} TEAMS)
                    </span>
                    {canManage && !editing && (
                      <button
                        type="button"
                        onClick={() => openScoreEditor(m)}
                        className="px-3 py-1 rounded bg-surface-container border border-tertiary/40 text-tertiary text-xs font-semibold cursor-pointer"
                      >
                        Quick Edit Scores
                      </button>
                    )}
                  </div>

                  {m.teamScores.length === 0 ? (
                    <p className="text-xs text-outline">
                      No team scores recorded yet. Enter match results in Results &amp; Leaderboard or Generate Bracket.
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded-md border border-outline-variant/60">
                      <table className="w-full text-left border-collapse text-sm">
                        <thead>
                          <tr className="bg-surface-container-low border-b border-outline-variant/60">
                            <th className="py-2 px-3 font-mono text-[11px] text-tertiary">
                              {matchFormat === 'Solo' ? 'PLAYER' : 'TEAM'}
                            </th>
                            <th className="py-2 px-3 font-mono text-[11px] text-tertiary text-right">
                              KILLS
                            </th>
                            <th className="py-2 px-3 font-mono text-[11px] text-tertiary text-right">
                              RANK
                            </th>
                            <th className="py-2 px-3 font-mono text-[11px] text-tertiary text-right">
                              PENALTY
                            </th>
                            <th className="py-2 px-3 font-mono text-[11px] text-tertiary text-right">
                              TOTAL PTS
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-outline-variant/40">
                          {(editing ? draftScores : m.teamScores).map((row, rIdx) => {
                            const preview = computeTeamMatchTotal(
                              row.kills,
                              row.placementRank,
                              row.penaltyPts,
                              scoringRules
                            );
                            const isWinnerRow =
                              Boolean(m.winnerName) &&
                              row.teamName.toLowerCase() === m.winnerName!.toLowerCase();
                            return (
                              <tr key={row.teamId + row.teamName} className={isWinnerRow ? 'bg-volt/10' : ''}>
                                <td className="py-2 px-3 font-medium text-on-surface">
                                  <span className="inline-flex items-center gap-1.5">
                                    {isWinnerRow && <Crown className="w-3.5 h-3.5 text-volt" aria-hidden="true" />}
                                    <span>{row.teamName}</span>
                                  </span>
                                </td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums">
                                  {editing ? (
                                    <input
                                      type="number"
                                      min={0}
                                      value={row.kills}
                                      onChange={(e) => {
                                        const next = [...draftScores];
                                        next[rIdx] = { ...row, kills: Number(e.target.value) };
                                        setDraftScores(next);
                                      }}
                                      className="w-16 px-2 py-1 rounded bg-surface-container-low border border-outline-variant text-right text-on-surface"
                                    />
                                  ) : (
                                    row.kills
                                  )}
                                </td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums">
                                  {editing ? (
                                    <input
                                      type="number"
                                      min={1}
                                      max={64}
                                      value={row.placementRank}
                                      onChange={(e) => {
                                        const next = [...draftScores];
                                        next[rIdx] = { ...row, placementRank: Number(e.target.value) };
                                        setDraftScores(next);
                                      }}
                                      className="w-16 px-2 py-1 rounded bg-surface-container-low border border-outline-variant text-right text-on-surface"
                                    />
                                  ) : (
                                    `#${row.placementRank} (${row.placementPts}pt)`
                                  )}
                                </td>
                                <td className="py-2 px-3 text-right font-mono text-error tabular-nums">
                                  {editing ? (
                                    <input
                                      type="number"
                                      min={0}
                                      value={row.penaltyPts}
                                      onChange={(e) => {
                                        const next = [...draftScores];
                                        next[rIdx] = { ...row, penaltyPts: Number(e.target.value) };
                                        setDraftScores(next);
                                      }}
                                      className="w-16 px-2 py-1 rounded bg-surface-container-low border border-outline-variant text-right text-on-surface"
                                    />
                                  ) : row.penaltyPts > 0 ? (
                                    `-${row.penaltyPts}`
                                  ) : (
                                    '0'
                                  )}
                                </td>
                                <td className="py-2 px-3 text-right font-mono font-bold text-volt tabular-nums">
                                  {editing ? preview.totalPts : row.totalPts}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {editing && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                      <input
                        type="text"
                        value={auditReason}
                        onChange={(e) => setAuditReason(e.target.value)}
                        placeholder="Score update note..."
                        className="flex-1 min-w-[200px] px-3 py-1.5 rounded bg-surface-container-low border border-outline-variant text-xs text-on-surface"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingMatchId(null)}
                          className="px-3 py-1.5 rounded bg-surface-container text-on-surface-variant text-xs font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => void saveScores(m.id)}
                          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded bg-volt text-on-volt text-xs font-semibold cursor-pointer"
                        >
                          <Save className="w-3.5 h-3.5" aria-hidden="true" />
                          Save Scores
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
