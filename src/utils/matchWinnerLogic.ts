import { computeTeamMatchTotal } from './adminLogic';
import {
  AdminTournament,
  MatchItem,
  MatchTeamScore,
  RegisteredPlayer,
  ScoringRules,
  TeamRecord,
  TournamentFormat,
} from './adminTypes';

export interface FormatWinnerConfig {
  format: TournamentFormat;
  contenderNoun: string;
  selectLabel: string;
  runnerUpLabel: string;
  customPlaceholder: string;
  supportsHeadToHeadScore: boolean;
  scorelineLabel: string;
  scorelinePlaceholder: string;
  defaultWinNote: string;
  helperText: string;
}

export interface FormatContenderOption {
  id: string;
  name: string;
  subtitle: string;
  source: 'match' | 'team' | 'player';
  currentKills: number;
  currentPenalty: number;
  currentRank: number;
}

export function resolveMatchFormat(
  match: Pick<MatchItem, 'format' | 'winnerFormat'>,
  tournament?: Pick<AdminTournament, 'format'> | null
): TournamentFormat {
  return tournament?.format || match.format || match.winnerFormat || 'Squad';
}

export function getFormatWinnerConfig(
  format: TournamentFormat,
  matchMode?: string,
  mapOrFormat?: string
): FormatWinnerConfig {
  const modeCombined = `${matchMode || ''} ${mapOrFormat || ''}`.toLowerCase();
  const isClashHeadToHead =
    format === '5v5' ||
    modeCombined.includes('clash squad') ||
    modeCombined.includes('4v4') ||
    modeCombined.includes('cs ') ||
    modeCombined.includes('bo3') && !modeCombined.includes('full map');

  switch (format) {
    case 'Solo':
      return {
        format: 'Solo',
        contenderNoun: 'Solo Player',
        selectLabel: 'Winning Player (Solo)',
        runnerUpLabel: '2nd Place Player (Optional)',
        customPlaceholder: 'Enter Solo IGN (e.g. Kaze_AX)',
        supportsHeadToHeadScore: false,
        scorelineLabel: 'Win Highlight / Note',
        scorelinePlaceholder: 'e.g. Booyah · Last Zone Clutch',
        defaultWinNote: 'Solo Booyah Winner',
        helperText:
          'Solo format selects an individual registered player (IGN / Game UID) as the match winner and assigns #1 placement.',
      };
    case 'Duo':
      return {
        format: 'Duo',
        contenderNoun: 'Duo Pair',
        selectLabel: 'Winning Duo Pair (2v2 / Lobby)',
        runnerUpLabel: 'Runner-Up Duo (Optional)',
        customPlaceholder: 'Enter Duo Name (e.g. Solaris Duo)',
        supportsHeadToHeadScore: isClashHeadToHead,
        scorelineLabel: isClashHeadToHead ? 'Round / Map Scoreline' : 'Win Highlight / Note',
        scorelinePlaceholder: isClashHeadToHead ? 'e.g. 4 - 2 (BO7)' : 'e.g. Booyah · Duo Wipe',
        defaultWinNote: 'Duo Booyah Winner',
        helperText:
          'Duo format selects a verified 2-player duo pairing (Duo Name & Captain) as the match winner.',
      };
    case '5v5':
      return {
        format: '5v5',
        contenderNoun: '5v5 Team',
        selectLabel: 'Winning 5v5 Team',
        runnerUpLabel: 'Opposing / Runner-Up Team',
        customPlaceholder: 'Enter 5v5 Team Name (e.g. Vanguard 5)',
        supportsHeadToHeadScore: true,
        scorelineLabel: 'Series / Round Scoreline',
        scorelinePlaceholder: 'e.g. 2 - 1 (BO3) or 4 - 2',
        defaultWinNote: '5v5 Match Winner',
        helperText:
          '5v5 format crowns a head-to-head team winner with series/round scoreline and runner-up tracking.',
      };
    case 'Squad':
    default:
      return {
        format: 'Squad',
        contenderNoun: 'Squad',
        selectLabel: isClashHeadToHead
          ? 'Winning Clash Squad (4v4)'
          : 'Winning Squad (Booyah #1)',
        runnerUpLabel: isClashHeadToHead
          ? 'Opposing Squad (Optional)'
          : '2nd Place Squad (Optional)',
        customPlaceholder: 'Enter Squad Name (e.g. CYBER DRIFT)',
        supportsHeadToHeadScore: isClashHeadToHead,
        scorelineLabel: isClashHeadToHead ? 'Clash Squad Scoreline' : 'Win Highlight / Note',
        scorelinePlaceholder: isClashHeadToHead ? 'e.g. 4 - 2 (CS BO3)' : 'e.g. Booyah · Bermuda',
        defaultWinNote: isClashHeadToHead ? 'Clash Squad Winner' : 'Squad Booyah Winner',
        helperText: isClashHeadToHead
          ? 'Clash Squad format crowns the winning 4-player squad and records the round scoreline.'
          : 'Squad format crowns the winning 4-player squad (#1 placement) and recalculates kills & placement points.',
      };
  }
}

export function buildFormatContenderOptions(params: {
  format: TournamentFormat;
  match: Pick<MatchItem, 'tournamentId' | 'teamScores'>;
  teams: TeamRecord[];
  players: RegisteredPlayer[];
}): FormatContenderOption[] {
  const { format, match, teams, players } = params;
  const options: FormatContenderOption[] = [];
  const seenNames = new Set<string>();

  const scoreByName = new Map<string, MatchTeamScore>();
  for (const ts of match.teamScores) {
    scoreByName.set(ts.teamName.trim().toLowerCase(), ts);
  }

  const pushUnique = (opt: FormatContenderOption) => {
    const key = opt.name.trim().toLowerCase();
    if (!key || seenNames.has(key)) return;
    seenNames.add(key);
    options.push(opt);
  };

  if (format === 'Solo') {
    const tourPlayers = players.filter(
      (p) =>
        p.tournamentId === match.tournamentId &&
        p.verificationStatus !== 'banned' &&
        p.verificationStatus !== 'suspended' &&
        p.verificationStatus !== 'rejected'
    );
    for (const p of tourPlayers) {
      const existingScore =
        scoreByName.get(p.ign.trim().toLowerCase()) ||
        scoreByName.get(p.teamName.trim().toLowerCase());
      pushUnique({
        id: p.id,
        name: p.ign,
        subtitle: `UID ${p.gameUid}${p.teamName && p.teamName !== p.ign ? ` · ${p.teamName}` : ''}`,
        source: 'player',
        currentKills: existingScore?.kills ?? 0,
        currentPenalty: existingScore?.penaltyPts ?? 0,
        currentRank: existingScore?.placementRank ?? 99,
      });
    }
  } else {
    const tourTeams = teams.filter(
      (t) =>
        t.tournamentId === match.tournamentId &&
        t.status !== 'rejected' &&
        t.status !== 'suspended'
    );
    for (const t of tourTeams) {
      const existingScore = scoreByName.get(t.name.trim().toLowerCase());
      const rosterCount = t.members.length;
      pushUnique({
        id: t.id,
        name: t.name,
        subtitle: `Capt: ${t.captainIgn} (${t.captainUid})${rosterCount > 1 ? ` · ${rosterCount} members` : ''}`,
        source: 'team',
        currentKills: existingScore?.kills ?? 0,
        currentPenalty: existingScore?.penaltyPts ?? 0,
        currentRank: existingScore?.placementRank ?? 99,
      });
    }

    const tourPlayers = players.filter(
      (p) =>
        p.tournamentId === match.tournamentId &&
        p.verificationStatus !== 'banned' &&
        p.verificationStatus !== 'suspended' &&
        p.verificationStatus !== 'rejected'
    );
    for (const p of tourPlayers) {
      const teamLabel = (p.teamName || p.ign).trim();
      const existingScore = scoreByName.get(teamLabel.toLowerCase());
      pushUnique({
        id: p.teamId || p.id,
        name: teamLabel,
        subtitle: `Capt: ${p.ign} (UID ${p.gameUid})`,
        source: 'player',
        currentKills: existingScore?.kills ?? 0,
        currentPenalty: existingScore?.penaltyPts ?? 0,
        currentRank: existingScore?.placementRank ?? 99,
      });
    }
  }

  for (const ts of match.teamScores) {
    pushUnique({
      id: ts.teamId,
      name: ts.teamName,
      subtitle: `Lobby Row · #${ts.placementRank} · ${ts.totalPts} pts`,
      source: 'match',
      currentKills: ts.kills,
      currentPenalty: ts.penaltyPts,
      currentRank: ts.placementRank,
    });
  }

  return options;
}

export interface DeclareMatchWinnerInput {
  match: MatchItem;
  format: TournamentFormat;
  winnerId?: string;
  winnerName: string;
  runnerUpId?: string;
  runnerUpName?: string;
  winnerKills?: number;
  scoreline?: string;
  actorName: string;
  scoringRules: ScoringRules;
  matchMode?: string;
  mapOrFormat?: string;
  nowIso?: string;
}

export type DeclareMatchWinnerResult =
  | {
      ok: true;
      updatedMatch: MatchItem;
      scoreChanges: {
        teamName: string;
        previousTotal: number;
        newTotal: number;
      }[];
    }
  | {
      ok: false;
      error: string;
    };

export function applyMatchWinnerSelection(
  input: DeclareMatchWinnerInput
): DeclareMatchWinnerResult {
  const cleanWinner = input.winnerName.trim();
  if (cleanWinner.length < 2 || cleanWinner.length > 80) {
    return {
      ok: false,
      error: `Winner name for ${input.format} format must be between 2 and 80 characters.`,
    };
  }

  const cleanRunnerUp = (input.runnerUpName || '').trim();
  if (cleanRunnerUp && cleanRunnerUp.toLowerCase() === cleanWinner.toLowerCase()) {
    return {
      ok: false,
      error: 'Winner and runner-up cannot be the same contender.',
    };
  }

  if (cleanRunnerUp.length > 80) {
    return {
      ok: false,
      error: 'Runner-up name must be 80 characters or fewer.',
    };
  }

  if (
    input.winnerKills !== undefined &&
    (!Number.isFinite(input.winnerKills) || input.winnerKills < 0 || input.winnerKills > 250)
  ) {
    return {
      ok: false,
      error: 'Winner eliminations/kills must be between 0 and 250.',
    };
  }

  const cleanScoreline = (input.scoreline || '').trim();
  if (cleanScoreline.length > 60) {
    return {
      ok: false,
      error: 'Scoreline or win note must be 60 characters or fewer.',
    };
  }

  const now = input.nowIso || new Date().toISOString();
  const cfg = getFormatWinnerConfig(input.format, input.matchMode, input.mapOrFormat);
  const prevByName = new Map<string, MatchTeamScore>();
  for (const row of input.match.teamScores) {
    prevByName.set(row.teamName.trim().toLowerCase(), row);
  }

  const workingRows: MatchTeamScore[] = input.match.teamScores.map((r) => ({ ...r }));

  let winnerRow = workingRows.find(
    (r) => r.teamName.trim().toLowerCase() === cleanWinner.toLowerCase()
  );
  if (!winnerRow) {
    winnerRow = {
      teamId: input.winnerId?.trim() || `win-${cleanWinner.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) || '1'}`,
      teamName: cleanWinner,
      kills: 0,
      placementRank: 1,
      placementPts: 0,
      penaltyPts: 0,
      totalPts: 0,
    };
    workingRows.push(winnerRow);
  } else if (input.winnerId?.trim()) {
    winnerRow.teamId = input.winnerId.trim();
  }

  if (input.winnerKills !== undefined) {
    winnerRow.kills = Math.max(0, Math.floor(input.winnerKills));
  }

  let runnerUpRow: MatchTeamScore | undefined;
  if (cleanRunnerUp) {
    runnerUpRow = workingRows.find(
      (r) => r.teamName.trim().toLowerCase() === cleanRunnerUp.toLowerCase()
    );
    if (!runnerUpRow) {
      runnerUpRow = {
        teamId:
          input.runnerUpId?.trim() ||
          `run-${cleanRunnerUp.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) || '2'}`,
        teamName: cleanRunnerUp,
        kills: 0,
        placementRank: 2,
        placementPts: 0,
        penaltyPts: 0,
        totalPts: 0,
      };
      workingRows.push(runnerUpRow);
    } else if (input.runnerUpId?.trim()) {
      runnerUpRow.teamId = input.runnerUpId.trim();
    }
  }

  const remainingRows = workingRows
    .filter(
      (r) =>
        r.teamName.trim().toLowerCase() !== cleanWinner.toLowerCase() &&
        (!cleanRunnerUp || r.teamName.trim().toLowerCase() !== cleanRunnerUp.toLowerCase())
    )
    .sort((a, b) => {
      if (a.placementRank !== b.placementRank) return a.placementRank - b.placementRank;
      if (b.totalPts !== a.totalPts) return b.totalPts - a.totalPts;
      return a.teamName.localeCompare(b.teamName);
    });

  winnerRow.placementRank = 1;
  if (runnerUpRow) {
    runnerUpRow.placementRank = 2;
  }
  let nextRank = runnerUpRow ? 3 : 2;
  for (const row of remainingRows) {
    row.placementRank = nextRank;
    nextRank += 1;
  }

  const ordered = [winnerRow, ...(runnerUpRow ? [runnerUpRow] : []), ...remainingRows].map((row) => {
    const calc = computeTeamMatchTotal(
      row.kills,
      row.placementRank,
      row.penaltyPts,
      input.scoringRules
    );
    return {
      ...row,
      placementPts: calc.placementPts,
      totalPts: calc.totalPts,
    };
  });

  const scoreChanges: { teamName: string; previousTotal: number; newTotal: number }[] = [];
  for (const row of ordered) {
    const prev = prevByName.get(row.teamName.trim().toLowerCase());
    const prevTotal = prev?.totalPts ?? 0;
    if (!prev || prevTotal !== row.totalPts) {
      scoreChanges.push({
        teamName: row.teamName,
        previousTotal: prevTotal,
        newTotal: row.totalPts,
      });
    }
  }

  const updatedMatch: MatchItem = {
    ...input.match,
    format: input.format,
    status: 'completed',
    teamScores: ordered,
    winnerId: winnerRow.teamId,
    winnerName: winnerRow.teamName,
    winnerFormat: input.format,
    runnerUpId: runnerUpRow?.teamId,
    runnerUpName: runnerUpRow?.teamName,
    winnerScoreline: cleanScoreline || cfg.defaultWinNote,
    winnerDeclaredAt: now,
    winnerDeclaredBy: input.actorName,
    updatedAt: now,
  };

  return { ok: true, updatedMatch, scoreChanges };
}

export function clearMatchWinnerSelection(match: MatchItem, nowIso?: string): MatchItem {
  const next: MatchItem = {
    ...match,
    status: match.status === 'completed' ? 'live' : match.status,
    updatedAt: nowIso || new Date().toISOString(),
  };
  delete next.winnerId;
  delete next.winnerName;
  delete next.winnerFormat;
  delete next.runnerUpId;
  delete next.runnerUpName;
  delete next.winnerScoreline;
  delete next.winnerDeclaredAt;
  delete next.winnerDeclaredBy;
  return next;
}
