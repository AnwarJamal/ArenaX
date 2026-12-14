import {
  CheckCircle2,
  ChevronDown,
  Eye,
  History,
  Plus,
  Save,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { uploadMediaToFirebaseStorage } from '../../firebase';
import {
  calculateTeamRankings,
  computeTeamMatchTotal,
  hasPermission,
} from '../../utils/adminLogic';
import {
  AdminRole,
  AdminTournament,
  LeaderboardPublication,
  MatchItem,
  ScoreAuditEntry,
  ScoringRules,
  TeamRecord,
} from '../../utils/adminTypes';

interface AdminLeaderboardsSectionProps {
  tournaments: AdminTournament[];
  matches: MatchItem[];
  teams?: TeamRecord[];
  scoringRules: ScoringRules;
  scoreAuditHistory: ScoreAuditEntry[];
  publications: LeaderboardPublication[];
  userRole: AdminRole;
  token: string;
  onRefresh: () => Promise<void>;
  onFeedback: (msg: string) => void;
}

export function AdminLeaderboardsSection({
  tournaments,
  matches,
  teams = [],
  scoringRules,
  scoreAuditHistory,
  publications,
  userRole,
  token,
  onRefresh,
  onFeedback,
}: AdminLeaderboardsSectionProps) {
  const [selectedTournamentId, setSelectedTournamentId] = useState(
    tournaments[0]?.id || 'cyber-surge-spike-cup'
  );
  const tournamentMatches = useMemo(
    () => matches.filter((m) => m.tournamentId === selectedTournamentId),
    [matches, selectedTournamentId]
  );
  const [selectedMatchId, setSelectedMatchId] = useState(tournamentMatches[0]?.id || '');

  useEffect(() => {
    if (!tournamentMatches.some((m) => m.id === selectedMatchId)) {
      setSelectedMatchId(tournamentMatches[0]?.id || '');
    }
  }, [tournamentMatches, selectedMatchId]);

  const tournamentTeams = useMemo(() => {
    const names = new Map<string, { teamId: string; teamName: string }>();
    teams
      .filter((t) => t.tournamentId === selectedTournamentId)
      .forEach((t) => names.set(t.name.toLowerCase(), { teamId: t.id, teamName: t.name }));
    const activeMatch = tournamentMatches.find((m) => m.id === selectedMatchId);
    activeMatch?.teamScores.forEach((s) =>
      names.set(s.teamName.toLowerCase(), { teamId: s.teamId, teamName: s.teamName })
    );
    return Array.from(names.values());
  }, [teams, selectedTournamentId, tournamentMatches, selectedMatchId]);

  const [selectedTeamName, setSelectedTeamName] = useState('');
  const [customTeamName, setCustomTeamName] = useState('');
  const [killsInput, setKillsInput] = useState(0);
  const [placementInput, setPlacementInput] = useState(1);
  const [penaltyInput, setPenaltyInput] = useState(0);
  const [entryReason, setEntryReason] = useState('');
  const [savingEntry, setSavingEntry] = useState(false);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [scoringAccordionOpen, setScoringAccordionOpen] = useState(false);

  const [killPts, setKillPts] = useState(scoringRules.killPoints);
  const [rank1Pts, setRank1Pts] = useState(scoringRules.placementPointsByRank[1] ?? 10);
  const [rank2Pts, setRank2Pts] = useState(scoringRules.placementPointsByRank[2] ?? 6);
  const [latePenalty, setLatePenalty] = useState(scoringRules.lateCheckinPenalty);
  const [screenshotUrl, setScreenshotUrl] = useState('');

  const canManage = hasPermission(userRole, 'manage_leaderboards');

  useEffect(() => {
    if (tournamentTeams.length > 0 && !selectedTeamName) {
      setSelectedTeamName(tournamentTeams[0].teamName);
    }
  }, [tournamentTeams, selectedTeamName]);

  const liveScorePreview = useMemo(
    () => computeTeamMatchTotal(killsInput, placementInput, penaltyInput, scoringRules),
    [killsInput, placementInput, penaltyInput, scoringRules]
  );

  const rankings = useMemo(
    () => calculateTeamRankings(tournamentMatches, scoringRules),
    [tournamentMatches, scoringRules]
  );

  const currentPublication = publications.find(
    (p) => p.tournamentId === selectedTournamentId
  );

  const handleTeamSelect = (name: string) => {
    setSelectedTeamName(name);
    const activeMatch = tournamentMatches.find((m) => m.id === selectedMatchId);
    const existing = activeMatch?.teamScores.find(
      (s) => s.teamName.toLowerCase() === name.toLowerCase()
    );
    if (existing) {
      setKillsInput(existing.kills);
      setPlacementInput(existing.placementRank);
      setPenaltyInput(existing.penaltyPts);
    } else {
      setKillsInput(0);
      setPlacementInput(1);
      setPenaltyInput(0);
    }
  };

  const handleSaveResultEntry = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedMatchId) {
      onFeedback('Create or select a match in Match Management first.');
      return;
    }
    const targetName =
      selectedTeamName === '__custom__' ? customTeamName.trim() : selectedTeamName.trim();
    if (!targetName) {
      onFeedback('Select or enter a team name.');
      return;
    }
    const matchedTeam = tournamentTeams.find(
      (t) => t.teamName.toLowerCase() === targetName.toLowerCase()
    );

    setSavingEntry(true);
    try {
      const res = await fetch('/api/admin/leaderboards/score-entry', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          matchId: selectedMatchId,
          teamId: matchedTeam?.teamId,
          teamName: targetName,
          kills: killsInput,
          placementRank: placementInput,
          penaltyPts: penaltyInput,
          reason: entryReason.trim() || 'Result entry update',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onFeedback(data.error || 'Failed to save team score.');
        return;
      }
      setCustomTeamName('');
      setEntryReason('');
      await onRefresh();
      onFeedback(`Saved score for ${targetName} (${liveScorePreview.totalPts} pts).`);
    } finally {
      setSavingEntry(false);
    }
  };

  const handleSaveScoringRules = async (e: FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/admin/leaderboards/scoring', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        killPoints: killPts,
        lateCheckinPenalty: latePenalty,
        placementPointsByRank: {
          ...scoringRules.placementPointsByRank,
          1: rank1Pts,
          2: rank2Pts,
        },
      }),
    });
    if (res.ok) {
      await onRefresh();
      onFeedback('Scoring rules updated & standings recalculated.');
    }
  };

  const handleScreenshotUpload = async (file: File | undefined) => {
    if (!file) return;
    const uploaded = await uploadMediaToFirebaseStorage(file, 'results');
    if (uploaded.source === 'local_preview') {
      const res = await fetch('/api/admin/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ dataUrl: uploaded.url, filename: file.name }),
      });
      if (res.ok) {
        const data = await res.json();
        setScreenshotUrl(data.url);
        onFeedback('Result proof screenshot uploaded.');
      }
    } else {
      setScreenshotUrl(uploaded.url);
      onFeedback('Result proof screenshot uploaded.');
    }
  };

  const handlePublishResults = async () => {
    const res = await fetch('/api/admin/leaderboards/publish', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        tournamentId: selectedTournamentId,
        published: true,
        resultScreenshotUrl: screenshotUrl || currentPublication?.resultScreenshotUrl,
      }),
    });
    if (res.ok) {
      setPreviewOpen(false);
      await onRefresh();
      onFeedback('Leaderboard results published to the public website.');
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Tournament Selector & Publish Actions */}
      <div className="p-4 rounded-lg bg-surface-container-lowest border border-outline-variant/60 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Trophy className="w-5 h-5 text-volt" aria-hidden="true" />
          <select
            aria-label="Select tournament leaderboard"
            value={selectedTournamentId}
            onChange={(e) => {
              setSelectedTournamentId(e.target.value);
              setSelectedTeamName('');
            }}
            className="px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant text-sm text-on-surface"
          >
            {tournaments.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
          <span
            className={`px-2.5 py-0.5 rounded font-mono text-xs ${
              currentPublication?.published
                ? 'bg-success/15 text-success border border-success/40'
                : 'bg-warning/15 text-warning border border-warning/40'
            }`}
          >
            {currentPublication?.published ? 'Published Live' : 'Draft / Pending Publish'}
          </span>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-surface-container border border-outline-variant text-tertiary text-xs font-semibold cursor-pointer">
              <Upload className="w-4 h-4" aria-hidden="true" />
              <span>Result Proof</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(e) => void handleScreenshotUpload(e.target.files?.[0])}
              />
            </label>
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-surface-container border border-tertiary/50 text-tertiary text-xs font-semibold cursor-pointer"
            >
              <Eye className="w-4 h-4" aria-hidden="true" />
              Preview Results
            </button>
            <button
              type="button"
              onClick={() => void handlePublishResults()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-volt text-on-volt text-xs font-semibold cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              Publish Results
            </button>
          </div>
        )}
      </div>

      {/* Simple Result Entry Card */}
      {canManage && (
        <form
          onSubmit={handleSaveResultEntry}
          className="p-4 sm:p-5 rounded-lg bg-surface-container-lowest border border-outline-variant/60 flex flex-col gap-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-mono text-[11px] uppercase tracking-wider text-tertiary">
                MATCH RESULT ENTRY
              </span>
              <h2 className="font-headline text-base text-on-surface">
                Enter Kills, Placement &amp; Penalties
              </h2>
            </div>
            <div className="px-3 py-1.5 rounded-md bg-surface-container-low border border-volt/40 flex items-center gap-3 font-mono text-xs">
              <span className="text-outline">
                Placement: <strong className="text-tertiary">{liveScorePreview.placementPts} pt</strong>
              </span>
              <span className="text-outline">
                Calculated Total:{' '}
                <strong className="text-volt">{liveScorePreview.totalPts} pts</strong>
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
            <div className="flex flex-col gap-1">
              <label htmlFor="res-match" className="text-xs font-semibold text-on-surface-variant">
                Match
              </label>
              <select
                id="res-match"
                value={selectedMatchId}
                onChange={(e) => setSelectedMatchId(e.target.value)}
                className="px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant text-sm text-on-surface"
              >
                {tournamentMatches.length === 0 ? (
                  <option value="">No matches yet</option>
                ) : (
                  tournamentMatches.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.roundName} ({m.groupName})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="res-team" className="text-xs font-semibold text-on-surface-variant">
                Team / Player
              </label>
              <select
                id="res-team"
                value={selectedTeamName}
                onChange={(e) => handleTeamSelect(e.target.value)}
                className="px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant text-sm text-on-surface"
              >
                <option value="">Select team...</option>
                {tournamentTeams.map((t) => (
                  <option key={t.teamId + t.teamName} value={t.teamName}>
                    {t.teamName}
                  </option>
                ))}
                <option value="__custom__">+ Enter custom team...</option>
              </select>
              {selectedTeamName === '__custom__' && (
                <input
                  type="text"
                  value={customTeamName}
                  onChange={(e) => setCustomTeamName(e.target.value)}
                  placeholder="Team name..."
                  className="mt-1 px-3 py-1.5 rounded bg-surface-container-low border border-tertiary/50 text-xs text-on-surface"
                />
              )}
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="res-kills" className="text-xs font-semibold text-on-surface-variant">
                Kills ({scoringRules.killPoints}pt each)
              </label>
              <input
                id="res-kills"
                type="number"
                min={0}
                max={250}
                value={killsInput}
                onChange={(e) => setKillsInput(Number(e.target.value))}
                className="px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant font-mono text-sm text-on-surface"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="res-place" className="text-xs font-semibold text-on-surface-variant">
                Placement (#Rank)
              </label>
              <input
                id="res-place"
                type="number"
                min={1}
                max={64}
                value={placementInput}
                onChange={(e) => setPlacementInput(Number(e.target.value))}
                className="px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant font-mono text-sm text-on-surface"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="res-penalty" className="text-xs font-semibold text-on-surface-variant">
                Penalty Pts
              </label>
              <input
                id="res-penalty"
                type="number"
                min={0}
                max={100}
                value={penaltyInput}
                onChange={(e) => setPenaltyInput(Number(e.target.value))}
                className="px-3 py-2 rounded-md bg-surface-container-low border border-outline-variant font-mono text-sm text-on-surface"
              />
            </div>

            <button
              type="submit"
              disabled={savingEntry || !selectedMatchId}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md bg-volt text-on-volt text-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              {savingEntry ? 'Saving...' : 'Save Score'}
            </button>
          </div>

          <input
            type="text"
            aria-label="Optional score note"
            value={entryReason}
            onChange={(e) => setEntryReason(e.target.value)}
            placeholder="Optional audit note (e.g. Match 1 verified from lobby screenshot)"
            className="w-full px-3 py-1.5 rounded-md bg-surface-container-low border border-outline-variant/60 text-xs text-on-surface-variant"
          />
        </form>
      )}

      {/* Auto-Calculated Leaderboard Standings */}
      <section className="rounded-lg bg-surface-container-lowest border border-outline-variant/60 overflow-hidden">
        <div className="p-4 border-b border-outline-variant/60 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-headline text-base text-on-surface">
            Calculated Standings ({rankings.length} Teams)
          </h2>
          <span className="font-mono text-xs text-tertiary">
            Aggregated across {tournamentMatches.length} match rounds
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface-container-low border-b border-outline-variant/60">
                <th className="py-2.5 px-4 font-mono text-xs text-tertiary">RANK</th>
                <th className="py-2.5 px-4 font-mono text-xs text-tertiary">TEAM</th>
                <th className="py-2.5 px-4 font-mono text-xs text-tertiary text-right">KILLS</th>
                <th className="py-2.5 px-4 font-mono text-xs text-tertiary text-right">PLACE PTS</th>
                <th className="py-2.5 px-4 font-mono text-xs text-tertiary text-right">PENALTY</th>
                <th className="py-2.5 px-4 font-mono text-xs text-tertiary text-right">TOTAL</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/40">
              {rankings.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-sm text-outline">
                    No match scores recorded yet. Use the Match Result Entry form above to score teams.
                  </td>
                </tr>
              ) : (
                rankings.map((row) => (
                  <tr key={row.teamName} className="hover:bg-surface-container-low/70">
                    <td className="py-2.5 px-4 font-mono text-sm text-volt tabular-nums">
                      #{row.rank}
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-sm text-on-surface">
                      {row.teamName}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-sm text-on-surface tabular-nums">
                      {row.kills}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-sm text-tertiary tabular-nums">
                      {row.placementPts}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-sm text-error tabular-nums">
                      {row.penaltyPts > 0 ? `-${row.penaltyPts}` : '0'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-bold text-volt tabular-nums">
                      {row.totalPts}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Collapsible Scoring Rules Accordion */}
      <div className="rounded-lg bg-surface-container-lowest border border-outline-variant/60 overflow-hidden">
        <button
          type="button"
          aria-expanded={scoringAccordionOpen}
          onClick={() => setScoringAccordionOpen((o) => !o)}
          className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-surface-container-low/70 cursor-pointer"
        >
          <span className="text-sm font-semibold text-on-surface">
            Scoring Rules Configuration (Kills: {scoringRules.killPoints}pt · #1 Place:{' '}
            {scoringRules.placementPointsByRank[1] ?? 10}pt)
          </span>
          <ChevronDown
            className={`w-4 h-4 text-outline transition-transform ${
              scoringAccordionOpen ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>

        {scoringAccordionOpen && (
          <form
            onSubmit={handleSaveScoringRules}
            className="p-4 border-t border-outline-variant/60 grid grid-cols-2 sm:grid-cols-5 gap-3 items-end"
          >
            <div className="flex flex-col gap-1">
              <label htmlFor="sc-kill" className="text-xs text-on-surface-variant">
                Pts per Kill
              </label>
              <input
                id="sc-kill"
                type="number"
                min={0}
                value={killPts}
                onChange={(e) => setKillPts(Number(e.target.value))}
                className="px-3 py-1.5 rounded bg-surface-container-low border border-outline-variant font-mono text-sm text-on-surface"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="sc-r1" className="text-xs text-on-surface-variant">
                #1 Placement Pts
              </label>
              <input
                id="sc-r1"
                type="number"
                min={0}
                value={rank1Pts}
                onChange={(e) => setRank1Pts(Number(e.target.value))}
                className="px-3 py-1.5 rounded bg-surface-container-low border border-outline-variant font-mono text-sm text-on-surface"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="sc-r2" className="text-xs text-on-surface-variant">
                #2 Placement Pts
              </label>
              <input
                id="sc-r2"
                type="number"
                min={0}
                value={rank2Pts}
                onChange={(e) => setRank2Pts(Number(e.target.value))}
                className="px-3 py-1.5 rounded bg-surface-container-low border border-outline-variant font-mono text-sm text-on-surface"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="sc-pen" className="text-xs text-on-surface-variant">
                Late Check-In Penalty
              </label>
              <input
                id="sc-pen"
                type="number"
                min={0}
                value={latePenalty}
                onChange={(e) => setLatePenalty(Number(e.target.value))}
                className="px-3 py-1.5 rounded bg-surface-container-low border border-outline-variant font-mono text-sm text-on-surface"
              />
            </div>
            {canManage && (
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md bg-surface-container border border-volt/50 text-volt text-xs font-semibold cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                Save Rules
              </button>
            )}
          </form>
        )}
      </div>

      {/* Score Change Audit History */}
      {scoreAuditHistory.length > 0 && (
        <section className="p-4 rounded-lg bg-surface-container-lowest border border-outline-variant/60 flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-tertiary" aria-hidden="true" />
            <h3 className="font-headline text-sm text-on-surface">Score Change Audit History</h3>
          </div>
          <div className="divide-y divide-outline-variant/40">
            {scoreAuditHistory.slice(0, 6).map((item) => (
              <div key={item.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-semibold text-on-surface">{item.teamName}</span>{' '}
                  <span className="text-outline">({item.tournamentTitle})</span>
                  <span className="block text-outline">{item.reason}</span>
                </div>
                <div className="text-right font-mono">
                  <span className="text-tertiary">
                    {item.previousTotal} → {item.newTotal} pts
                  </span>
                  <span className="block text-outline">
                    {item.actorName} · {new Date(item.timestamp).toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Results Preview Modal before Public Publish */}
      {previewOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="preview-results-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1C1512]/60"
        >
          <div className="max-w-2xl w-full rounded-lg bg-surface-container-lowest border border-volt/50 p-5 flex flex-col gap-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 border-b border-outline-variant/60 pb-3">
              <div>
                <span className="font-mono text-xs text-tertiary">PUBLIC LEADERBOARD PREVIEW</span>
                <h3 id="preview-results-title" className="font-headline text-lg text-on-surface">
                  Review Before Publishing Results
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                aria-label="Close results preview"
                className="p-1.5 rounded bg-surface-container text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="overflow-x-auto rounded border border-outline-variant/60">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-surface-container-low border-b border-outline-variant/60">
                    <th className="py-2 px-3 font-mono text-xs text-tertiary">RANK</th>
                    <th className="py-2 px-3 font-mono text-xs text-tertiary">TEAM</th>
                    <th className="py-2 px-3 font-mono text-xs text-tertiary text-right">KILLS</th>
                    <th className="py-2 px-3 font-mono text-xs text-tertiary text-right">PLACE</th>
                    <th className="py-2 px-3 font-mono text-xs text-tertiary text-right">PENALTY</th>
                    <th className="py-2 px-3 font-mono text-xs text-tertiary text-right">TOTAL</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/40">
                  {rankings.map((r) => (
                    <tr key={r.teamName}>
                      <td className="py-2 px-3 font-mono text-volt">#{r.rank}</td>
                      <td className="py-2 px-3 text-on-surface font-medium">{r.teamName}</td>
                      <td className="py-2 px-3 text-right font-mono">{r.kills}</td>
                      <td className="py-2 px-3 text-right font-mono text-tertiary">
                        {r.placementPts}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-error">
                        {r.penaltyPts > 0 ? `-${r.penaltyPts}` : '0'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-volt">
                        {r.totalPts}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                className="px-4 py-2 rounded-md bg-surface-container text-on-surface text-sm font-semibold cursor-pointer"
              >
                Back to Edit
              </button>
              <button
                type="button"
                onClick={() => void handlePublishResults()}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-md bg-volt text-on-volt text-sm font-semibold cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                Confirm &amp; Publish to Leaderboard
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
