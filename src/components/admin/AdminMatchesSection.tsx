import {
  Award,
  CheckCircle2,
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
  const [newRoomId, setNewRoomId] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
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
    const res = await fetch('/api/admin/matches', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        tournamentId: targetId,
        roundName: newRoundName,
        groupName: newGroupName,
        roomId: newRoomId || undefined,
        passcode: newPasscode || undefined,
        verifiedParticipantsOnly: true,
      }),
    });
    if (res.ok) {
      setNewRoomId('');
      setNewPasscode('');
      await onRefresh();
      onFeedback(`Added ${newRoundName} (${newGroupName}).`);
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
      onFeedback('Match updated and synchronized.');
    }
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
      {/* Bracket Generator & Match Creation Bar */}
      {canManage && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form
            onSubmit={handleCreateMatch}
            className="lg:col-span-8 p-4 rounded-md bg-surface-container border border-outline-variant/50 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
          >
            <div className="sm:col-span-2 flex flex-col gap-1">
              <label htmlFor="m-tourney" className="font-label text-label-md text-outline">
                TOURNAMENT
              </label>
              <select
                id="m-tourney"
                value={newTournamentId}
                onChange={(e) => setNewTournamentId(e.target.value)}
                className="px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-sm text-on-surface"
              >
                {tournaments.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} ({t.format})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="m-round" className="font-label text-label-md text-outline">
                ROUND
              </label>
              <input
                id="m-round"
                type="text"
                value={newRoundName}
                onChange={(e) => setNewRoundName(e.target.value)}
                className="px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-sm text-on-surface"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="m-group" className="font-label text-label-md text-outline">
                GROUP
              </label>
              <input
                id="m-group"
                type="text"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                className="px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-sm text-on-surface"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded bg-volt text-on-volt border-2 border-on-volt font-label text-label-md cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Add Match
            </button>
          </form>

          <div className="lg:col-span-4 p-4 rounded-md bg-surface-container border border-tertiary/50 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="flex flex-col gap-1 flex-1 min-w-0">
              <label htmlFor="bracket-groups" className="font-label text-label-md text-tertiary">
                BRACKET GROUPS
              </label>
              <select
                id="bracket-groups"
                value={bracketGroupCount}
                onChange={(e) => setBracketGroupCount(Number(e.target.value))}
                className="w-full px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-sm text-on-surface"
              >
                <option value={2}>2 Groups (A / B)</option>
                <option value={4}>4 Groups (A – D)</option>
                <option value={8}>8 Groups (A – H)</option>
              </select>
            </div>
            <button
              type="button"
              onClick={handleGenerateBracket}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded bg-primary-container text-on-primary-container border border-volt font-label text-label-md whitespace-nowrap cursor-pointer"
            >
              <GitBranch className="w-4 h-4 text-volt" aria-hidden="true" />
              Generate Bracket
            </button>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Swords className="w-4 h-4 text-tertiary" aria-hidden="true" />
          <span className="font-label text-label-md text-on-surface">
            Active &amp; Scheduled Matches ({visibleMatches.length})
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter matches by format"
            value={formatFilter}
            onChange={(e) => setFormatFilter(e.target.value as 'all' | TournamentFormat)}
            className="px-3 py-2 rounded bg-surface-container border border-outline-variant text-sm text-on-surface"
          >
            <option value="all">All Formats</option>
            <option value="Solo">Solo</option>
            <option value="Duo">Duo</option>
            <option value="Squad">Squad</option>
            <option value="5v5">5v5</option>
          </select>
          <select
            aria-label="Filter matches by tournament"
            value={selectedTournamentId}
            onChange={(e) => setSelectedTournamentId(e.target.value)}
            className="px-3 py-2 rounded bg-surface-container border border-outline-variant text-sm text-on-surface"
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

      {/* Matches Grid */}
      {visibleMatches.length === 0 ? (
        <div className="p-8 rounded-md bg-surface-container border border-outline-variant/50 text-center flex flex-col items-center gap-2">
          <Trophy className="w-7 h-7 text-tertiary" aria-hidden="true" />
          <p className="font-title text-title-md text-on-surface">No Matches Found</p>
          <p className="text-sm text-on-surface-variant max-w-md">
            Create a match or click Generate Bracket above to populate lobbies and choose winners according to the tournament format.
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

            return (
              <article
                key={m.id}
                data-testid={`admin-match-card-${m.id}`}
                className="p-4 sm:p-5 rounded-md bg-surface-container border border-outline-variant/60 flex flex-col gap-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-primary-container border border-volt/70 font-label text-[11px] text-volt uppercase">
                        {matchFormat} FORMAT
                      </span>
                      <span className="font-label text-label-md text-tertiary">
                        {m.tournamentTitle}
                      </span>
                      <span className="font-mono text-[11px] text-outline">
                        · {m.groupName} · {m.matchDateTimeIst}
                      </span>
                    </div>
                    <h3 className="font-headline text-title-lg text-on-surface mt-1">
                      {m.roundName}
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {canManage && (
                      <button
                        type="button"
                        onClick={() =>
                          choosingWinner ? setWinnerPanelMatchId(null) : openWinnerChooser(m)
                        }
                        aria-label={`${m.winnerName ? 'Change' : 'Choose'} winner for ${m.roundName}`}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded font-label text-label-md border cursor-pointer ${
                          choosingWinner
                            ? 'bg-magenta text-on-magenta border-on-magenta'
                            : 'bg-volt text-on-volt border-on-volt shadow-[2px_2px_0_0] shadow-magenta'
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
                        handlePatchMatch(m.id, { status: e.target.value as MatchStatus })
                      }
                      className="px-2.5 py-1.5 rounded bg-surface-container-lowest border border-outline-variant text-xs font-label text-on-surface"
                    >
                      <option value="upcoming">Upcoming</option>
                      <option value="live">Live</option>
                      <option value="completed">Completed</option>
                      <option value="cancelled">Cancelled</option>
                    </select>

                    <button
                      type="button"
                      disabled={!canManage}
                      onClick={() => handlePatchMatch(m.id, { roomReleased: !m.roomReleased })}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded font-label text-label-md border cursor-pointer ${
                        m.roomReleased
                          ? 'bg-success/20 text-success border-success/60'
                          : 'bg-surface-container-high text-warning border-warning/60'
                      }`}
                    >
                      {m.roomReleased ? (
                        <>
                          <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                          Credentials Released
                        </>
                      ) : (
                        <>
                          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                          Schedule Locked
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Declared Winner Banner */}
                {m.winnerName && (
                  <div
                    data-testid={`match-winner-banner-${m.id}`}
                    className="p-3.5 rounded-md bg-surface-container-lowest border-2 border-volt shadow-[3px_3px_0_0] shadow-magenta flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-10 h-10 rounded bg-volt text-on-volt flex items-center justify-center shrink-0">
                        <Crown className="w-5 h-5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-label text-[11px] text-volt uppercase">
                            OFFICIAL {(m.winnerFormat || matchFormat).toUpperCase()} MATCH WINNER
                          </span>
                          {m.winnerScoreline && (
                            <span className="px-2 py-0.5 rounded bg-surface-container-high border border-tertiary/50 font-mono text-[11px] text-tertiary">
                              {m.winnerScoreline}
                            </span>
                          )}
                        </div>
                        <p className="font-headline text-title-md text-on-surface truncate">
                          {m.winnerName}
                        </p>
                        <p className="font-mono text-[11px] text-on-surface-variant">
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
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-container-high border border-outline-variant hover:border-error text-xs font-label text-error cursor-pointer"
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
                    className="p-4 rounded-md bg-surface-container-low border-2 border-tertiary/80 flex flex-col gap-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/40 pb-2.5">
                      <div className="flex items-center gap-2">
                        <Award className="w-4 h-4 text-volt" aria-hidden="true" />
                        <span className="font-label text-label-md text-volt uppercase">
                          CHOOSE {matchFormat.toUpperCase()} MATCH WINNER
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-tertiary">
                        {parentTournament?.matchMode || `${matchFormat} Format`} ·{' '}
                        {contenderOptions.length}{' '}
                        {contenderOptions.length === 1 ? 'contender' : 'contenders'} detected
                      </span>
                    </div>

                    <p className="text-xs text-on-surface-variant">{fmtConfig.helperText}</p>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1">
                        <label
                          htmlFor={`win-select-${m.id}`}
                          className="font-label text-label-md text-on-surface"
                        >
                          {fmtConfig.selectLabel.toUpperCase()}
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
                          className="px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-sm text-on-surface"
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
                            aria-label={`Custom ${fmtConfig.contenderNoun} winner name`}
                            value={winnerDraft.customWinnerName}
                            onChange={(e) =>
                              setWinnerDraft((prev) => ({
                                ...prev,
                                customWinnerName: e.target.value,
                                error: '',
                              }))
                            }
                            placeholder={fmtConfig.customPlaceholder}
                            className="mt-1.5 px-3 py-2 rounded bg-surface-container-lowest border border-tertiary text-sm text-on-surface"
                          />
                        )}
                      </div>

                      <div className="flex flex-col gap-1">
                        <label
                          htmlFor={`runner-select-${m.id}`}
                          className="font-label text-label-md text-outline"
                        >
                          {fmtConfig.runnerUpLabel.toUpperCase()}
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
                          className="px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-sm text-on-surface"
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
                          <option value={CUSTOM_CONTENDER_VALUE}>
                            + Enter custom Runner-Up name...
                          </option>
                        </select>

                        {winnerDraft.runnerUpSelect === CUSTOM_CONTENDER_VALUE && (
                          <input
                            type="text"
                            aria-label={`Custom ${fmtConfig.contenderNoun} runner-up name`}
                            value={winnerDraft.customRunnerUpName}
                            onChange={(e) =>
                              setWinnerDraft((prev) => ({
                                ...prev,
                                customRunnerUpName: e.target.value,
                                error: '',
                              }))
                            }
                            placeholder="Enter runner-up name"
                            className="mt-1.5 px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-sm text-on-surface"
                          />
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1">
                        <label
                          htmlFor={`win-scoreline-${m.id}`}
                          className="font-label text-label-md text-outline"
                        >
                          {fmtConfig.scorelineLabel.toUpperCase()}
                        </label>
                        <input
                          id={`win-scoreline-${m.id}`}
                          type="text"
                          value={winnerDraft.scoreline}
                          onChange={(e) =>
                            setWinnerDraft((prev) => ({ ...prev, scoreline: e.target.value }))
                          }
                          placeholder={fmtConfig.scorelinePlaceholder}
                          className="px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-sm text-on-surface"
                        />
                      </div>

                      <div className="flex flex-col gap-1">
                        <label
                          htmlFor={`win-kills-${m.id}`}
                          className="font-label text-label-md text-outline"
                        >
                          WINNER ELIMINATIONS / KILLS (OPTIONAL)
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
                          placeholder="Leave blank to keep existing kills"
                          className="px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant font-mono text-sm text-on-surface"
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
                        className="rounded border-outline-variant bg-surface-container-lowest text-volt"
                      />
                      <span>
                        Also mark <strong>{m.tournamentTitle}</strong> as Completed &amp; publish winner to Hall of Fame
                      </span>
                    </label>

                    {winnerDraft.error && (
                      <p role="alert" className="text-xs text-error font-semibold">
                        {winnerDraft.error}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setWinnerPanelMatchId(null)}
                        className="px-3.5 py-2 rounded bg-surface-container-high text-on-surface-variant font-label text-label-md cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={winnerDraft.submitting}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-volt text-on-volt border-2 border-on-volt shadow-[2px_2px_0_0] shadow-magenta font-label text-label-md cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                        {winnerDraft.submitting
                          ? 'Saving...'
                          : `Declare ${matchFormat} Winner`}
                      </button>
                    </div>
                  </form>
                )}

                {/* Room Credentials & Restriction Bar */}
                <div className="p-3 rounded bg-surface-container-low border border-outline-variant/40 grid grid-cols-1 md:grid-cols-4 gap-3 items-center">
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-volt shrink-0" aria-hidden="true" />
                    <div>
                      <span className="block font-label text-[10px] text-outline">ROOM ID</span>
                      <input
                        type="text"
                        aria-label={`Room ID for ${m.id}`}
                        defaultValue={m.roomId}
                        onBlur={(e) => {
                          if (e.target.value.trim() && e.target.value.trim() !== m.roomId) {
                            void handlePatchMatch(m.id, { roomId: e.target.value.trim() });
                          }
                        }}
                        className="w-32 px-2 py-1 rounded bg-surface-container-lowest border border-outline-variant font-mono text-xs text-on-surface"
                      />
                    </div>
                  </div>
                  <div>
                    <span className="block font-label text-[10px] text-outline">PASSCODE</span>
                    <input
                      type="text"
                      aria-label={`Passcode for ${m.id}`}
                      defaultValue={m.passcode}
                      onBlur={(e) => {
                        if (e.target.value.trim() && e.target.value.trim() !== m.passcode) {
                          void handlePatchMatch(m.id, { passcode: e.target.value.trim() });
                        }
                      }}
                      className="w-28 px-2 py-1 rounded bg-surface-container-lowest border border-outline-variant font-mono text-xs text-on-surface"
                    />
                  </div>
                  <div>
                    <span className="block font-label text-[10px] text-outline">
                      RELEASE WINDOW
                    </span>
                    <span className="font-mono text-xs text-on-surface-variant">
                      {m.roomReleaseScheduledAt}
                    </span>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-on-surface-variant cursor-pointer">
                    <input
                      type="checkbox"
                      checked={m.verifiedParticipantsOnly}
                      onChange={(e) =>
                        handlePatchMatch(m.id, { verifiedParticipantsOnly: e.target.checked })
                      }
                      className="rounded border-outline-variant bg-surface-container-lowest text-volt"
                    />
                    <span>Verified Participants Only</span>
                  </label>
                </div>

                {/* Team Scores & Kills/Placement/Penalties */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="font-label text-label-md text-outline">
                      LOBBY STANDINGS &amp; SCORE ENTRY
                    </span>
                    {canManage && !editing && (
                      <button
                        type="button"
                        onClick={() => openScoreEditor(m)}
                        className="px-3 py-1 rounded bg-surface-container-high border border-tertiary text-tertiary font-label text-label-md cursor-pointer"
                      >
                        Edit Kills &amp; Placement
                      </button>
                    )}
                  </div>

                  {m.teamScores.length === 0 ? (
                    <p className="text-xs text-outline">
                      No lobby rows recorded yet. Click Choose {matchFormat} Winner above or Generate Bracket to populate contenders.
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded border border-outline-variant/40">
                      <table className="w-full text-left border-collapse text-sm">
                        <thead>
                          <tr className="bg-surface-container-lowest border-b border-outline-variant/40">
                            <th className="py-2 px-3 font-label text-[11px] text-tertiary">
                              {matchFormat === 'Solo' ? 'PLAYER' : 'TEAM / SQUAD'}
                            </th>
                            <th className="py-2 px-3 font-label text-[11px] text-tertiary text-right">
                              KILLS ({scoringRules.killPoints}pt)
                            </th>
                            <th className="py-2 px-3 font-label text-[11px] text-tertiary text-right">
                              RANK #
                            </th>
                            <th className="py-2 px-3 font-label text-[11px] text-tertiary text-right">
                              PENALTY
                            </th>
                            <th className="py-2 px-3 font-label text-[11px] text-tertiary text-right">
                              TOTAL PTS
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-outline-variant/30">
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
                              <tr
                                key={row.teamId + row.teamName}
                                className={isWinnerRow ? 'bg-volt/10' : ''}
                              >
                                <td className="py-2 px-3 font-title text-on-surface">
                                  <span className="inline-flex items-center gap-1.5">
                                    {isWinnerRow && (
                                      <Crown
                                        className="w-3.5 h-3.5 text-volt shrink-0"
                                        aria-hidden="true"
                                      />
                                    )}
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
                                      className="w-16 px-2 py-1 rounded bg-surface-container-lowest border border-outline-variant text-right"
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
                                        next[rIdx] = {
                                          ...row,
                                          placementRank: Number(e.target.value),
                                        };
                                        setDraftScores(next);
                                      }}
                                      className="w-16 px-2 py-1 rounded bg-surface-container-lowest border border-outline-variant text-right"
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
                                        next[rIdx] = {
                                          ...row,
                                          penaltyPts: Number(e.target.value),
                                        };
                                        setDraftScores(next);
                                      }}
                                      className="w-16 px-2 py-1 rounded bg-surface-container-lowest border border-outline-variant text-right"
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
                        placeholder="Score update audit note (e.g. Official Match 1 verified)"
                        className="flex-1 min-w-[220px] px-3 py-1.5 rounded bg-surface-container-lowest border border-outline-variant text-xs text-on-surface"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingMatchId(null)}
                          className="px-3 py-1.5 rounded bg-surface-container-high text-on-surface-variant font-label text-label-md cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => saveScores(m.id)}
                          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded bg-volt text-on-volt font-label text-label-md cursor-pointer"
                        >
                          <Save className="w-3.5 h-3.5" aria-hidden="true" />
                          Save &amp; Recalculate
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
