import type { PlayerProfile, RegisteredMatch, Tournament } from '../data/arenaxData';
import type { ManualPaymentSubmission } from './manualPaymentLogic';
import type { PaymentTransaction } from './paymentLogic';
import type { UserWalletSummary } from './walletLogic';

export const TACTICAL_ROLES = [
  'Rusher',
  'IGL',
  'Sniper',
  'Support',
  'All-Rounder',
] as const;

export type TacticalRole = (typeof TACTICAL_ROLES)[number];

export const SERVER_REGIONS = [
  'South Asia (IST)',
  'SEA (SGT)',
  'MENA (GST)',
  'Europe (CET)',
] as const;

export type ServerRegion = (typeof SERVER_REGIONS)[number];

export interface ProfileValidationInput {
  ign: string;
  squadName: string;
  uid: string;
  region: string;
  tacticalRole?: string;
  bio?: string;
}

export interface SanitizedProfileFields {
  ign: string;
  squadName: string;
  uid: string;
  region: string;
  tacticalRole: TacticalRole;
  bio: string;
}

export type ProfileValidationResult =
  | { valid: true; sanitized: SanitizedProfileFields }
  | { valid: false; error: string };

export function normalizeTacticalRole(value?: string | null): TacticalRole {
  const trimmed = String(value || '').trim();
  const match = TACTICAL_ROLES.find(
    (role) => role.toLowerCase() === trimmed.toLowerCase()
  );
  return match || 'Rusher';
}

export function normalizeServerRegion(value?: string | null): string {
  const trimmed = String(value || '').trim();
  if (!trimmed) return SERVER_REGIONS[0];
  return trimmed.slice(0, 60);
}

export function validatePlayerProfileInput(
  input: ProfileValidationInput
): ProfileValidationResult {
  const ign = String(input.ign || '').trim();
  const squadName = String(input.squadName || '').trim();
  const uid = String(input.uid || '').trim();
  const region = normalizeServerRegion(input.region);
  const tacticalRole = normalizeTacticalRole(input.tacticalRole);
  const bio = String(input.bio || '').trim();

  if (ign.length < 2 || ign.length > 32) {
    return {
      valid: false,
      error: 'Player IGN must be between 2 and 32 characters.',
    };
  }
  if (squadName.length < 2 || squadName.length > 40) {
    return {
      valid: false,
      error: 'Primary Squad Name must be between 2 and 40 characters.',
    };
  }
  if (!/^[a-zA-Z0-9_-]{5,20}$/.test(uid)) {
    return {
      valid: false,
      error: 'Free Fire MAX UID must be 5–20 alphanumeric characters.',
    };
  }
  if (bio.length > 160) {
    return {
      valid: false,
      error: 'Player bio must be 160 characters or fewer.',
    };
  }

  return {
    valid: true,
    sanitized: {
      ign,
      squadName,
      uid,
      region,
      tacticalRole,
      bio,
    },
  };
}

export interface PlayerCareerStats {
  matchesJoined: number;
  verifiedPassesCount: number;
  pendingPassesCount: number;
  completedWinsCount: number;
  walletBalanceInr: number;
}

export function computePlayerCareerStats(params: {
  profile: PlayerProfile | null;
  registeredMatches: RegisteredMatch[];
  transactions: PaymentTransaction[];
  manualSubmissions: ManualPaymentSubmission[];
  wallet: UserWalletSummary | null;
  tournaments: Tournament[];
}): PlayerCareerStats {
  const {
    profile,
    registeredMatches,
    transactions,
    manualSubmissions,
    wallet,
    tournaments,
  } = params;

  const successTxTournamentIds = new Set(
    transactions
      .filter((tx) => tx.status === 'success')
      .map((tx) => tx.tournamentId)
  );
  const verifiedManualIds = manualSubmissions
    .filter((sub) => sub.status === 'verified')
    .map((sub) => sub.tournamentId);

  for (const tId of verifiedManualIds) {
    successTxTournamentIds.add(tId);
  }

  const pendingPassesCount =
    transactions.filter((tx) => tx.status === 'pending' || tx.status === 'processing')
      .length +
    manualSubmissions.filter((sub) => sub.status === 'pending').length;

  const squadLower = (profile?.squadName || '').trim().toLowerCase();
  const ignLower = (profile?.ign || '').trim().toLowerCase();

  let completedWinsCount = 0;
  if (squadLower || ignLower) {
    for (const tournament of tournaments) {
      if (tournament.status !== 'completed') continue;
      const topSquad = tournament.standings?.[0]?.squad?.trim().toLowerCase() || '';
      const winnerLabel = (tournament.winnerText || '').trim().toLowerCase();
      const matchedTop =
        (squadLower && topSquad === squadLower) ||
        (ignLower && topSquad === ignLower) ||
        (squadLower && winnerLabel.includes(squadLower)) ||
        (ignLower && winnerLabel.includes(ignLower));
      if (matchedTop) {
        completedWinsCount += 1;
      }
    }
  }

  return {
    matchesJoined: registeredMatches.length,
    verifiedPassesCount: successTxTournamentIds.size,
    pendingPassesCount,
    completedWinsCount,
    walletBalanceInr: wallet?.balanceInr ?? 0,
  };
}

export interface ProfileCompletionStatus {
  isSignedIn: boolean;
  isProfileComplete: boolean;
  completionPercent: number;
  missingFields: string[];
}

export function getProfileCompletionStatus(
  profile: PlayerProfile | null,
  isGoogleSignedIn: boolean
): ProfileCompletionStatus {
  if (!isGoogleSignedIn) {
    return {
      isSignedIn: false,
      isProfileComplete: false,
      completionPercent: 0,
      missingFields: ['Google Account', 'Player IGN', 'Squad Name', 'Free Fire UID'],
    };
  }

  const missing: string[] = [];
  if (!profile?.ign?.trim()) missing.push('Player IGN');
  if (!profile?.squadName?.trim()) missing.push('Squad Name');
  if (!profile?.uid?.trim()) missing.push('Free Fire UID');

  const completedSteps = 4 - missing.length;
  return {
    isSignedIn: true,
    isProfileComplete: missing.length === 0,
    completionPercent: Math.round((completedSteps / 4) * 100),
    missingFields: missing,
  };
}
