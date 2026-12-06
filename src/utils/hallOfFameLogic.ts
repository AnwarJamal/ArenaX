import { StandingsRow } from '../data/arenaxData';
import { calculateTeamRankings } from './adminLogic';
import {
  AdminTournament,
  LeaderboardPublication,
  MatchItem,
  RegisteredPlayer,
  ScoringRules,
  TeamRecord,
} from './adminTypes';
import { ProfileBadge } from './badgeLogic';

export interface HallOfFameEntry {
  id: string;
  tournamentId: string;
  tournamentTitle: string;
  gameLabel: string;
  format: string;
  mapOrFormat: string;
  completedAt: string;
  scheduleLabel: string;
  sponsorReward: string;
  bannerUrl: string;
  resultScreenshotUrl?: string;
  championSquad: string;
  championCaptain?: string;
  championBadge?: ProfileBadge | null;
  totalPts: number;
  kills: number;
  placementPts: number;
  runnerUpSquad?: string;
  runnerUpPts?: number;
  participantsCount: number;
  standings: StandingsRow[];
}

export type HallOfFameFormatFilter = 'all' | 'Squad' | 'Duo' | 'Solo' | '5v5';

export function buildHallOfFameEntries(params: {
  tournaments: AdminTournament[];
  matches: MatchItem[];
  teams: TeamRecord[];
  players: RegisteredPlayer[];
  publications: LeaderboardPublication[];
  scoringRules: ScoringRules;
}): HallOfFameEntry[] {
  const { tournaments, matches, teams, players, publications, scoringRules } = params;

  const completedTournaments = tournaments.filter(
    (t) => t.published && t.status === 'completed'
  );

  const entries: HallOfFameEntry[] = [];

  for (const t of completedTournaments) {
    const tMatches = matches.filter(
      (m) => m.tournamentId === t.id && m.status !== 'cancelled' && m.teamScores.length > 0
    );
    const rankings = calculateTeamRankings(tMatches, scoringRules);
    const publication = publications.find((p) => p.tournamentId === t.id && p.published);
    const explicitMatchWinner = matches.find(
      (m) => m.tournamentId === t.id && m.status === 'completed' && m.winnerName
    );
    const fallbackWinnerName = t.winnerSquad || explicitMatchWinner?.winnerName;

    if (rankings.length === 0 && !fallbackWinnerName) {
      continue;
    }

    const champion =
      (t.winnerSquad
        ? rankings.find((r) => r.teamName.toLowerCase() === t.winnerSquad!.toLowerCase())
        : undefined) ||
      rankings[0] || {
        rank: 1,
        teamId: explicitMatchWinner?.winnerId || `win-${t.id}`,
        teamName: fallbackWinnerName!,
        kills: 0,
        placementPts: 0,
        penaltyPts: 0,
        totalPts: 0,
        matchesPlayed: Math.max(1, tMatches.length),
      };
    const runnerUp =
      rankings.find((r) => r.teamName.toLowerCase() !== champion.teamName.toLowerCase()) ||
      (explicitMatchWinner?.runnerUpName
        ? {
            rank: 2,
            teamId: explicitMatchWinner.runnerUpId || 'runner-up',
            teamName: explicitMatchWinner.runnerUpName,
            kills: 0,
            placementPts: 0,
            penaltyPts: 0,
            totalPts: 0,
            matchesPlayed: 1,
          }
        : undefined);
    const matchedTeam = teams.find(
      (tm) => tm.name.toLowerCase() === champion.teamName.toLowerCase()
    );
    const captainIgn = matchedTeam?.captainIgn || champion.teamName;
    const matchedPlayer = players.find(
      (p) =>
        p.ign.toLowerCase() === captainIgn.toLowerCase() ||
        p.teamName.toLowerCase() === champion.teamName.toLowerCase()
    );

    const standings: StandingsRow[] =
      rankings.length > 0
        ? rankings.map((r) => ({
            rank: r.rank,
            squad: r.teamName,
            kills: r.kills,
            placementPts: r.placementPts,
            totalPts: r.totalPts,
            status:
              r.teamName.toLowerCase() === champion.teamName.toLowerCase()
                ? 'Champion'
                : 'Verified',
          }))
        : [
            {
              rank: 1,
              squad: champion.teamName,
              kills: champion.kills,
              placementPts: champion.placementPts,
              totalPts: champion.totalPts,
              status: 'Champion',
            },
          ];

    entries.push({
      id: `hof-${t.id}`,
      tournamentId: t.id,
      tournamentTitle: t.title,
      gameLabel: t.gameLabel,
      format: t.format,
      mapOrFormat: t.mapOrFormat,
      completedAt: publication?.updatedAt || t.updatedAt || t.createdAt,
      scheduleLabel: t.scheduleLabel || t.matchDateTimeIst,
      sponsorReward: t.sponsorReward,
      bannerUrl: t.bannerUrl,
      resultScreenshotUrl: publication?.resultScreenshotUrl,
      championSquad: champion.teamName,
      championCaptain: matchedTeam?.captainIgn,
      championBadge:
        matchedPlayer?.badgeVerified && matchedPlayer.badge ? matchedPlayer.badge : null,
      totalPts: champion.totalPts,
      kills: champion.kills,
      placementPts: champion.placementPts,
      runnerUpSquad: runnerUp?.teamName,
      runnerUpPts: runnerUp?.totalPts,
      participantsCount: Math.max(rankings.length, t.registeredSlots, 1),
      standings,
    });
  }

  return entries.sort(
    (a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime()
  );
}

export function mergeHallOfFameSources(
  primaryEntries: HallOfFameEntry[],
  secondaryEntries: HallOfFameEntry[]
): HallOfFameEntry[] {
  const byTournamentId = new Map<string, HallOfFameEntry>();
  for (const item of secondaryEntries) {
    byTournamentId.set(item.tournamentId, item);
  }
  for (const item of primaryEntries) {
    const existing = byTournamentId.get(item.tournamentId);
    if (!existing || item.standings.length >= existing.standings.length) {
      byTournamentId.set(item.tournamentId, item);
    }
  }
  return Array.from(byTournamentId.values()).sort(
    (a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime()
  );
}

export function filterHallOfFameEntries(
  entries: HallOfFameEntry[],
  formatFilter: HallOfFameFormatFilter
): HallOfFameEntry[] {
  if (formatFilter === 'all') return entries;
  return entries.filter(
    (entry) => entry.format.toLowerCase() === formatFilter.toLowerCase()
  );
}

export function getMaxCarouselStartIndex(totalItems: number, visibleCount: number): number {
  const safeVisible = Math.max(1, Math.floor(visibleCount));
  return Math.max(0, totalItems - safeVisible);
}

export function clampCarouselIndex(
  index: number,
  totalItems: number,
  visibleCount: number
): number {
  const maxStart = getMaxCarouselStartIndex(totalItems, visibleCount);
  if (maxStart === 0) return 0;
  return Math.min(Math.max(0, Math.floor(index)), maxStart);
}

export function stepCarouselIndex(
  currentIndex: number,
  delta: number,
  totalItems: number,
  visibleCount: number
): number {
  const maxStart = getMaxCarouselStartIndex(totalItems, visibleCount);
  if (maxStart === 0) return 0;
  const next = currentIndex + delta;
  if (next < 0) return maxStart;
  if (next > maxStart) return 0;
  return next;
}
