import { AdminTournament } from './adminTypes';

export type TickerEventType =
  | 'lobby_code'
  | 'winner_declared'
  | 'match_live'
  | 'tournament_update'
  | 'announcement';

export type TickerTargetSection = 'tournaments' | 'leaderboard' | 'my-matches';

export interface TickerBroadcastItem {
  id: string;
  type: TickerEventType;
  tag: string;
  message: string;
  targetSection: TickerTargetSection;
  tournamentId?: string;
  matchId?: string;
  timestamp: string;
  isLiveEvent?: boolean;
}

export function formatMatchNumber(matchId: string, roomId?: string): string {
  const roomDigits = (roomId || '').replace(/[^0-9]/g, '');
  if (roomDigits.length >= 4) {
    return roomDigits.slice(0, 6);
  }
  const idClean = matchId.replace(/^m-/, '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (!idClean) return '1001';
  return idClean.slice(0, 6);
}

export function buildLobbyCodeBroadcast(params: {
  matchId: string;
  roomId?: string;
  tournamentId: string;
  tournamentTitle: string;
  roundName?: string;
  timestamp?: string;
}): TickerBroadcastItem {
  const matchNum = formatMatchNumber(params.matchId, params.roomId);
  const roundSuffix = params.roundName ? ` · ${params.roundName}` : '';
  return {
    id: `tick-lobby-${params.matchId}-${matchNum}`,
    type: 'lobby_code',
    tag: 'LOBBY CODE',
    message: `Match #${matchNum} Lobby Code Generated — ${params.tournamentTitle}${roundSuffix}`,
    targetSection: 'my-matches',
    tournamentId: params.tournamentId,
    matchId: params.matchId,
    timestamp: params.timestamp || new Date().toISOString(),
    isLiveEvent: true,
  };
}

export function buildWinnerDeclaredBroadcast(params: {
  tournamentId: string;
  tournamentTitle: string;
  winnerSquad?: string;
  matchId?: string;
  timestamp?: string;
}): TickerBroadcastItem {
  const winnerSuffix = params.winnerSquad ? ` — ${params.winnerSquad}` : '';
  return {
    id: `tick-winner-${params.tournamentId}-${params.matchId || 'final'}`,
    type: 'winner_declared',
    tag: 'WINNER',
    message: `Winner declared for ${params.tournamentTitle}${winnerSuffix}`,
    targetSection: 'leaderboard',
    tournamentId: params.tournamentId,
    matchId: params.matchId,
    timestamp: params.timestamp || new Date().toISOString(),
    isLiveEvent: true,
  };
}

export function buildMatchStatusBroadcast(params: {
  matchId: string;
  roomId?: string;
  status: 'upcoming' | 'live' | 'completed' | 'postponed' | 'cancelled';
  tournamentId: string;
  tournamentTitle: string;
  roundName?: string;
  timestamp?: string;
}): TickerBroadcastItem {
  const matchNum = formatMatchNumber(params.matchId, params.roomId);
  const roundLabel = params.roundName ? ` (${params.roundName})` : '';
  const verb =
    params.status === 'live'
      ? 'is Live Now'
      : params.status === 'completed'
      ? 'Completed · Scores Logged'
      : params.status === 'postponed'
      ? 'Postponed'
      : params.status === 'cancelled'
      ? 'Cancelled'
      : 'Scheduled';
  return {
    id: `tick-match-${params.matchId}-${params.status}`,
    type: 'match_live',
    tag: params.status === 'live' ? 'MATCH LIVE' : 'MATCH UPDATE',
    message: `Match #${matchNum} ${verb} — ${params.tournamentTitle}${roundLabel}`,
    targetSection: 'tournaments',
    tournamentId: params.tournamentId,
    matchId: params.matchId,
    timestamp: params.timestamp || new Date().toISOString(),
    isLiveEvent: true,
  };
}

export function buildTournamentStatusBroadcast(params: {
  tournamentId: string;
  tournamentTitle: string;
  statusLabel: string;
  detail?: string;
  timestamp?: string;
}): TickerBroadcastItem {
  const detailSuffix = params.detail ? ` · ${params.detail}` : '';
  return {
    id: `tick-tour-${params.tournamentId}-${params.statusLabel.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
    type: 'tournament_update',
    tag: params.statusLabel.toUpperCase(),
    message: `${params.tournamentTitle}${detailSuffix}`,
    targetSection: 'tournaments',
    tournamentId: params.tournamentId,
    timestamp: params.timestamp || new Date().toISOString(),
    isLiveEvent: true,
  };
}

export function deriveBaselineTickerItems(
  tournaments: Pick<
    AdminTournament,
    | 'id'
    | 'title'
    | 'status'
    | 'published'
    | 'entryFeeInr'
    | 'matchDateTimeIst'
    | 'registeredSlots'
    | 'maxSlots'
    | 'slotUnit'
    | 'updatedAt'
  >[],
  leaderboard: { rank: number; squad: string; points: number }[] = []
): TickerBroadcastItem[] {
  const published = tournaments.filter((t) => t.published && t.status !== 'draft' && t.status !== 'cancelled');
  const items: TickerBroadcastItem[] = [];

  for (const t of published.slice(0, 6)) {
    const slots = `${t.registeredSlots}/${t.maxSlots} ${t.slotUnit || 'Teams'}`;
    if (t.status === 'live') {
      items.push({
        id: `base-live-${t.id}`,
        type: 'match_live',
        tag: 'LIVE CHECK-IN',
        message: `${t.title} Lobby Open (${slots})`,
        targetSection: 'tournaments',
        tournamentId: t.id,
        timestamp: t.updatedAt,
        isLiveEvent: false,
      });
    } else if (t.status === 'completed') {
      const top = leaderboard.find((r) => r.rank === 1);
      items.push({
        id: `base-done-${t.id}`,
        type: 'winner_declared',
        tag: 'COMPLETED',
        message: top
          ? `Winner declared for ${t.title} — ${top.squad}`
          : `${t.title} Completed`,
        targetSection: 'leaderboard',
        tournamentId: t.id,
        timestamp: t.updatedAt,
        isLiveEvent: false,
      });
    } else {
      const feeLabel = t.entryFeeInr === 0 ? 'Free Entry (₹0)' : `₹${t.entryFeeInr} Event Pass`;
      items.push({
        id: `base-up-${t.id}`,
        type: 'tournament_update',
        tag: 'OPEN BRACKET',
        message: `${t.title} · ${t.matchDateTimeIst} · ${feeLabel}`,
        targetSection: 'tournaments',
        tournamentId: t.id,
        timestamp: t.updatedAt,
        isLiveEvent: false,
      });
    }
  }

  return items;
}

export function mergeTickerItems(
  liveEvents: TickerBroadcastItem[],
  baselineItems: TickerBroadcastItem[],
  maxItems = 12
): TickerBroadcastItem[] {
  const seenIds = new Set<string>();
  const seenMessages = new Set<string>();
  const merged: TickerBroadcastItem[] = [];

  for (const item of [...liveEvents, ...baselineItems]) {
    const normMsg = item.message.trim().toLowerCase();
    if (!normMsg || seenIds.has(item.id) || seenMessages.has(normMsg)) {
      continue;
    }
    seenIds.add(item.id);
    seenMessages.add(normMsg);
    merged.push(item);
    if (merged.length >= maxItems) break;
  }

  return merged;
}
