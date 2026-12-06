import type { AdminRole } from './adminTypes';

export type ProfileBadge = 'user' | 'staff' | 'owner';

export const OWNER_EMAIL = 'anwarjamal311280@gmail.com';

export interface ProfileBadgeMeta {
  badge: ProfileBadge | null;
  label: string;
  shortLabel: string;
  title: string;
  description: string;
  verified: boolean;
}

export function normalizeEmail(email?: string | null): string {
  return String(email || '').trim().toLowerCase();
}

export function isOwnerEmail(email?: string | null): boolean {
  return normalizeEmail(email) === OWNER_EMAIL;
}

export function isValidProfileBadge(value: unknown): value is ProfileBadge {
  return value === 'user' || value === 'staff' || value === 'owner';
}

/**
 * Only the verified ArenaX Owner (super_admin with Owner email) may verify users
 * and assign or change profile badges.
 */
export function canAssignBadge(
  actorRole?: AdminRole | 'player' | null,
  actorEmail?: string | null
): boolean {
  if (actorRole !== 'super_admin') {
    return false;
  }
  if (actorEmail !== undefined && actorEmail !== null && actorEmail.trim() !== '') {
    return isOwnerEmail(actorEmail);
  }
  return true;
}

/**
 * Owner or Super Admin can remove (revoke) a role/badge from a player.
 * Non-owner admins cannot strip the Platform Owner's role.
 */
export function canRemoveBadge(
  actorRole?: AdminRole | 'player' | null,
  actorEmail?: string | null,
  targetBadge?: ProfileBadge | null,
  targetEmail?: string | null
): boolean {
  if (actorRole !== 'super_admin') {
    return false;
  }
  if (canAssignBadge(actorRole, actorEmail)) {
    return true;
  }
  if (targetBadge === 'owner' || isOwnerEmail(targetEmail)) {
    return false;
  }
  return true;
}

export function getBadgeMeta(badge?: ProfileBadge | null): ProfileBadgeMeta {
  switch (badge) {
    case 'owner':
      return {
        badge: 'owner',
        label: 'OWNER',
        shortLabel: 'OWNER',
        title: 'Verified Owner',
        description: 'Official ArenaX Platform Owner',
        verified: true,
      };
    case 'staff':
      return {
        badge: 'staff',
        label: 'STAFF',
        shortLabel: 'STAFF',
        title: 'Verified Staff',
        description: 'Owner-verified ArenaX Marshal & Staff',
        verified: true,
      };
    case 'user':
      return {
        badge: 'user',
        label: 'USER',
        shortLabel: 'USER',
        title: 'Verified User',
        description: 'Owner-verified ArenaX Competitor',
        verified: true,
      };
    default:
      return {
        badge: null,
        label: 'UNVERIFIED',
        shortLabel: 'UNVERIFIED',
        title: 'Pending Owner Verification',
        description: 'Only the Owner can verify and grant a User, Staff, or Owner badge.',
        verified: false,
      };
  }
}

export interface BadgeAssignmentInput {
  actorRole?: AdminRole | 'player' | null;
  actorEmail?: string | null;
  requestedBadge: unknown;
  targetBadge?: ProfileBadge | null;
  targetEmail?: string | null;
  nowIso?: string;
}

export type BadgeAssignmentResult =
  | {
      ok: true;
      badge: ProfileBadge | null;
      badgeVerified: boolean;
      verificationStatus: 'verified' | 'pending';
      badgeVerifiedAt?: string;
      badgeGrantedBy?: string;
    }
  | {
      ok: false;
      statusCode: 400 | 403;
      error: string;
    };

export function evaluateBadgeAssignment(input: BadgeAssignmentInput): BadgeAssignmentResult {
  if (input.requestedBadge === null || input.requestedBadge === '') {
    if (!canRemoveBadge(input.actorRole, input.actorEmail, input.targetBadge, input.targetEmail)) {
      return {
        ok: false,
        statusCode: 403,
        error:
          input.actorRole === 'super_admin'
            ? 'Forbidden: Only the Platform Owner can remove an Owner role.'
            : 'Forbidden: Only the Owner or an Admin can remove roles from a user.',
      };
    }
    return {
      ok: true,
      badge: null,
      badgeVerified: false,
      verificationStatus: 'pending',
      badgeVerifiedAt: undefined,
      badgeGrantedBy: undefined,
    };
  }

  if (!canAssignBadge(input.actorRole, input.actorEmail)) {
    return {
      ok: false,
      statusCode: 403,
      error: 'Forbidden: Only the ArenaX Owner can verify users and grant profile badges.',
    };
  }

  if (!isValidProfileBadge(input.requestedBadge)) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Invalid profile badge. Allowed badges are: user, staff, owner.',
    };
  }

  return {
    ok: true,
    badge: input.requestedBadge,
    badgeVerified: true,
    verificationStatus: 'verified',
    badgeVerifiedAt: input.nowIso || new Date().toISOString(),
    badgeGrantedBy: normalizeEmail(input.actorEmail) || OWNER_EMAIL,
  };
}
