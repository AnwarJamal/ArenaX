import {
  AdminTournament,
  LeaderboardPublication,
  MatchItem,
  ScoreAuditEntry,
  WebsiteSettings,
} from './adminTypes';
import { TickerBroadcastItem } from './tickerLogic';

export interface TournamentResetInput {
  tournaments: AdminTournament[];
  matches: MatchItem[];
  scoreAuditHistory: ScoreAuditEntry[];
  leaderboardPublications: LeaderboardPublication[];
  tickerBroadcasts: TickerBroadcastItem[];
  websiteSettings: WebsiteSettings;
}

export interface TournamentResetCounts {
  tournamentsCleared: number;
  matchesCleared: number;
  scoreAuditsCleared: number;
  leaderboardCleared: number;
  broadcastsCleared: number;
}

export interface TournamentResetResult {
  tournaments: AdminTournament[];
  matches: MatchItem[];
  scoreAuditHistory: ScoreAuditEntry[];
  leaderboardPublications: LeaderboardPublication[];
  tickerBroadcasts: TickerBroadcastItem[];
  websiteSettings: WebsiteSettings;
  counts: TournamentResetCounts;
}

export function resetTournamentCollections(
  input: TournamentResetInput
): TournamentResetResult {
  const remainingBroadcasts = input.tickerBroadcasts.filter(
    (item) => item.type === 'announcement' && !item.tournamentId && !item.matchId
  );

  return {
    tournaments: [],
    matches: [],
    scoreAuditHistory: [],
    leaderboardPublications: [],
    tickerBroadcasts: remainingBroadcasts,
    websiteSettings: {
      ...input.websiteSettings,
      featuredTournamentIds: [],
    },
    counts: {
      tournamentsCleared: input.tournaments.length,
      matchesCleared: input.matches.length,
      scoreAuditsCleared: input.scoreAuditHistory.length,
      leaderboardCleared: input.leaderboardPublications.length,
      broadcastsCleared: input.tickerBroadcasts.length - remainingBroadcasts.length,
    },
  };
}

export function removeTournamentReferences(
  tournamentId: string,
  input: Pick<
    TournamentResetInput,
    'matches' | 'leaderboardPublications' | 'tickerBroadcasts' | 'websiteSettings'
  >
): Pick<
  TournamentResetInput,
  'matches' | 'leaderboardPublications' | 'tickerBroadcasts' | 'websiteSettings'
> {
  return {
    matches: input.matches.filter((m) => m.tournamentId !== tournamentId),
    leaderboardPublications: input.leaderboardPublications.filter(
      (pub) => pub.tournamentId !== tournamentId
    ),
    tickerBroadcasts: input.tickerBroadcasts.filter(
      (item) => item.tournamentId !== tournamentId
    ),
    websiteSettings: {
      ...input.websiteSettings,
      featuredTournamentIds: input.websiteSettings.featuredTournamentIds.filter(
        (id) => id !== tournamentId
      ),
    },
  };
}
