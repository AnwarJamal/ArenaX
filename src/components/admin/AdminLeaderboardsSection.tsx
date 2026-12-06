import { CheckCircle2, History, Save, Trophy, Upload } from 'lucide-react';
import { FormEvent, useMemo, useState } from 'react';
import { uploadMediaToFirebaseStorage } from '../../firebase';
import { calculateTeamRankings, hasPermission } from '../../utils/adminLogic';
import {
  AdminRole,
  AdminTournament,
  LeaderboardPublication,
  MatchItem,
  ScoreAuditEntry,
  ScoringRules,
} from '../../utils/adminTypes';

interface AdminLeaderboardsSectionProps {
  tournaments: AdminTournament[];
  matches: MatchItem[];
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
  const [killPts, setKillPts] = useState(scoringRules.killPoints);
  const [rank1Pts, setRank1Pts] = useState(scoringRules.placementPointsByRank[1] ?? 10);
  const [rank2Pts, setRank2Pts] = useState(scoringRules.placementPointsByRank[2] ?? 6);
  const [latePenalty, setLatePenalty] = useState(scoringRules.lateCheckinPenalty);
  const [screenshotUrl, setScreenshotUrl] = useState('');

  const canManage = hasPermission(userRole, 'manage_leaderboards');

  const tournamentMatches = useMemo(
    () => matches.filter((m) => m.tournamentId === selectedTournamentId),
    [matches, selectedTournamentId]
  );

  const rankings = useMemo(
    () => calculateTeamRankings(tournamentMatches, scoringRules),
    [tournamentMatches, scoringRules]
  );

  const currentPublication = publications.find(
    (p) => p.tournamentId === selectedTournamentId
  );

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
      onFeedback('Custom scoring system updated & standings recalculated.');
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
      onFeedback('Result proof screenshot uploaded to Firebase Storage.');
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
      await onRefresh();
      onFeedback('Verified tournament leaderboard published to public site.');
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Tournament Selector & Publish Bar */}
      <div className="p-4 rounded-md bg-surface-container border border-outline-variant/50 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Trophy className="w-5 h-5 text-volt" aria-hidden="true" />
          <select
            aria-label="Select tournament leaderboard"
            value={selectedTournamentId}
            onChange={(e) => setSelectedTournamentId(e.target.value)}
            className="px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-sm text-on-surface"
          >
            {tournaments.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
          <span
            className={`px-2.5 py-0.5 rounded font-label text-xs ${
              currentPublication?.published
                ? 'bg-success/20 text-success border border-success/50'
                : 'bg-warning/20 text-warning border border-warning/50'
            }`}
          >
            {currentPublication?.published ? 'Published Live' : 'Pending Publication'}
          </span>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-surface-container-high border border-tertiary text-tertiary font-label text-label-md cursor-pointer">
              <Upload className="w-4 h-4" aria-hidden="true" />
              <span>Upload Result Screenshot</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(e) => handleScreenshotUpload(e.target.files?.[0])}
              />
            </label>
            <button
              type="button"
              onClick={handlePublishResults}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-volt text-on-volt border-2 border-on-volt font-label text-label-md cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              Publish / Sync Results
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Auto-Calculated Leaderboard Table */}
        <section className="lg:col-span-8 rounded-md bg-surface-container border border-outline-variant/50 overflow-hidden">
          <div className="p-4 border-b border-outline-variant/40 flex items-center justify-between">
            <h2 className="font-headline text-title-md text-on-surface">
              Auto-Calculated Squad Rankings
            </h2>
            <span className="font-mono text-xs text-tertiary">
              Derived from {tournamentMatches.length} match sheets
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-container-low border-b border-outline-variant/40">
                  <th className="py-2.5 px-4 font-label text-xs text-tertiary">RANK</th>
                  <th className="py-2.5 px-4 font-label text-xs text-tertiary">TEAM</th>
                  <th className="py-2.5 px-4 font-label text-xs text-tertiary text-right">KILLS</th>
                  <th className="py-2.5 px-4 font-label text-xs text-tertiary text-right">PLACE PTS</th>
                  <th className="py-2.5 px-4 font-label text-xs text-tertiary text-right">PENALTY</th>
                  <th className="py-2.5 px-4 font-label text-xs text-tertiary text-right">TOTAL</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/30">
                {rankings.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-sm text-outline">
                      No scored matches recorded yet for this tournament. Enter match kills &amp; placement in Matches.
                    </td>
                  </tr>
                ) : (
                  rankings.map((row) => (
                    <tr key={row.teamName}>
                      <td className="py-2.5 px-4 font-mono text-sm text-volt tabular-nums">
                        #{row.rank}
                      </td>
                      <td className="py-2.5 px-4 font-title text-sm text-on-surface">
                        {row.teamName}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-sm tabular-nums">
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

        {/* Custom Scoring Rules Config */}
        <form
          onSubmit={handleSaveScoringRules}
          className="lg:col-span-4 p-4 rounded-md bg-surface-container border border-primary-container/60 flex flex-col gap-3"
        >
          <span className="font-label text-label-md text-tertiary">CUSTOM SCORING SYSTEM</span>
          <div className="grid grid-cols-2 gap-3">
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
                className="px-2.5 py-1.5 rounded bg-surface-container-lowest border border-outline-variant font-mono text-sm"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="sc-pen" className="text-xs text-on-surface-variant">
                Late Penalty
              </label>
              <input
                id="sc-pen"
                type="number"
                min={0}
                value={latePenalty}
                onChange={(e) => setLatePenalty(Number(e.target.value))}
                className="px-2.5 py-1.5 rounded bg-surface-container-lowest border border-outline-variant font-mono text-sm"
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
                className="px-2.5 py-1.5 rounded bg-surface-container-lowest border border-outline-variant font-mono text-sm"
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
                className="px-2.5 py-1.5 rounded bg-surface-container-lowest border border-outline-variant font-mono text-sm"
              />
            </div>
          </div>
          {canManage && (
            <button
              type="submit"
              className="mt-1 inline-flex items-center justify-center gap-1.5 py-2 rounded bg-primary-container text-on-primary-container border border-volt font-label text-label-md cursor-pointer"
            >
              <Save className="w-4 h-4 text-volt" aria-hidden="true" />
              Save &amp; Recalculate Rankings
            </button>
          )}

          {(screenshotUrl || currentPublication?.resultScreenshotUrl) && (
            <div className="pt-2 border-t border-outline-variant/40">
              <span className="block font-label text-[11px] text-outline mb-1.5">
                VERIFIED RESULT SCREENSHOT
              </span>
              <img
                src={screenshotUrl || currentPublication?.resultScreenshotUrl}
                alt="Tournament result verification"
                className="w-full h-28 object-cover rounded border border-outline-variant/50"
              />
            </div>
          )}
        </form>
      </div>

      {/* Score Change Audit History */}
      <section className="p-4 rounded-md bg-surface-container border border-outline-variant/50 flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-magenta" aria-hidden="true" />
          <h3 className="font-headline text-title-md text-on-surface">
            Score Correction Audit History
          </h3>
        </div>
        <div className="divide-y divide-outline-variant/30">
          {scoreAuditHistory.map((item) => (
            <div key={item.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm">
              <div>
                <span className="font-title text-on-surface">{item.teamName}</span>{' '}
                <span className="text-outline">({item.tournamentTitle})</span>
                <p className="text-xs text-on-surface-variant">{item.reason}</p>
              </div>
              <div className="text-right font-mono text-xs">
                <span className="text-tertiary">
                  {item.previousTotal} pts → {item.newTotal} pts
                </span>
                <span className="block text-outline">
                  By {item.actorName} · {new Date(item.timestamp).toLocaleString('en-IN')}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
