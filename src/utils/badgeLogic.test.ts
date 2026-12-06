import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAssignBadge,
  canRemoveBadge,
  evaluateBadgeAssignment,
  getBadgeMeta,
  isOwnerEmail,
  isValidProfileBadge,
  OWNER_EMAIL,
} from './badgeLogic';

test('only Owner (super_admin with owner email) can verify users and grant badges', () => {
  assert.equal(isOwnerEmail(OWNER_EMAIL), true);
  assert.equal(isOwnerEmail('  ANWARJAMAL311280@GMAIL.COM '), true);
  assert.equal(isOwnerEmail('riya.marshal@arenax.esports'), false);

  assert.equal(canAssignBadge('super_admin', OWNER_EMAIL), true);
  assert.equal(canAssignBadge('super_admin', 'other-admin@arenax.esports'), false);
  assert.equal(canAssignBadge('tournament_manager', 'arjun.ops@arenax.esports'), false);
  assert.equal(canAssignBadge('moderator', 'riya.marshal@arenax.esports'), false);
  assert.equal(canAssignBadge('player', 'player@gmail.com'), false);
  assert.equal(canAssignBadge(null, OWNER_EMAIL), false);
});

test('isValidProfileBadge accepts strictly user, staff, and owner', () => {
  assert.equal(isValidProfileBadge('user'), true);
  assert.equal(isValidProfileBadge('staff'), true);
  assert.equal(isValidProfileBadge('owner'), true);
  assert.equal(isValidProfileBadge('vip'), false);
  assert.equal(isValidProfileBadge('admin'), false);
  assert.equal(isValidProfileBadge(null), false);
});

test('evaluateBadgeAssignment grants verified badges only for Owner and rejects non-owners and invalid badges', () => {
  const deniedModerator = evaluateBadgeAssignment({
    actorRole: 'moderator',
    actorEmail: 'riya.marshal@arenax.esports',
    requestedBadge: 'staff',
  });
  assert.equal(deniedModerator.ok, false);
  if (!deniedModerator.ok) {
    assert.equal(deniedModerator.statusCode, 403);
  }

  const deniedPlayer = evaluateBadgeAssignment({
    actorRole: 'player',
    actorEmail: 'player@gmail.com',
    requestedBadge: 'owner',
  });
  assert.equal(deniedPlayer.ok, false);
  if (!deniedPlayer.ok) {
    assert.equal(deniedPlayer.statusCode, 403);
  }

  const invalidBadge = evaluateBadgeAssignment({
    actorRole: 'super_admin',
    actorEmail: OWNER_EMAIL,
    requestedBadge: 'champion',
  });
  assert.equal(invalidBadge.ok, false);
  if (!invalidBadge.ok) {
    assert.equal(invalidBadge.statusCode, 400);
  }

  const grantedStaff = evaluateBadgeAssignment({
    actorRole: 'super_admin',
    actorEmail: OWNER_EMAIL,
    requestedBadge: 'staff',
    nowIso: '2026-12-03T10:00:00.000Z',
  });
  assert.equal(grantedStaff.ok, true);
  if (grantedStaff.ok) {
    assert.equal(grantedStaff.badge, 'staff');
    assert.equal(grantedStaff.badgeVerified, true);
    assert.equal(grantedStaff.verificationStatus, 'verified');
    assert.equal(grantedStaff.badgeGrantedBy, OWNER_EMAIL);
    assert.equal(grantedStaff.badgeVerifiedAt, '2026-12-03T10:00:00.000Z');
  }

  const revoked = evaluateBadgeAssignment({
    actorRole: 'super_admin',
    actorEmail: OWNER_EMAIL,
    requestedBadge: null,
  });
  assert.equal(revoked.ok, true);
  if (revoked.ok) {
    assert.equal(revoked.badge, null);
    assert.equal(revoked.badgeVerified, false);
    assert.equal(revoked.verificationStatus, 'pending');
  }
});

test('getBadgeMeta returns clear labels and verification state for all 3 badges and unverified state', () => {
  assert.equal(getBadgeMeta('owner').label, 'OWNER');
  assert.equal(getBadgeMeta('owner').verified, true);
  assert.equal(getBadgeMeta('staff').label, 'STAFF');
  assert.equal(getBadgeMeta('user').label, 'USER');
  assert.equal(getBadgeMeta(null).label, 'UNVERIFIED');
  assert.equal(getBadgeMeta(null).verified, false);
});

test('Owner and Admin (super_admin) can remove non-owner roles while granting remains Owner-only', () => {
  assert.equal(canRemoveBadge('super_admin', 'admin2@arenax.esports', 'staff', 'user@gmail.com'), true);
  assert.equal(canRemoveBadge('super_admin', 'admin2@arenax.esports', 'user', 'user@gmail.com'), true);
  assert.equal(canRemoveBadge('super_admin', 'admin2@arenax.esports', 'owner', 'vip@gmail.com'), false);
  assert.equal(canRemoveBadge('super_admin', 'admin2@arenax.esports', 'staff', OWNER_EMAIL), false);
  assert.equal(canRemoveBadge('moderator', 'riya.marshal@arenax.esports', 'user', 'user@gmail.com'), false);

  const adminRemovesStaff = evaluateBadgeAssignment({
    actorRole: 'super_admin',
    actorEmail: 'admin2@arenax.esports',
    requestedBadge: null,
    targetBadge: 'staff',
    targetEmail: 'arjun@gmail.com',
  });
  assert.equal(adminRemovesStaff.ok, true);
  if (adminRemovesStaff.ok) {
    assert.equal(adminRemovesStaff.badge, null);
    assert.equal(adminRemovesStaff.badgeVerified, false);
  }

  const adminCannotRemoveOwner = evaluateBadgeAssignment({
    actorRole: 'super_admin',
    actorEmail: 'admin2@arenax.esports',
    requestedBadge: null,
    targetBadge: 'owner',
    targetEmail: OWNER_EMAIL,
  });
  assert.equal(adminCannotRemoveOwner.ok, false);
  if (!adminCannotRemoveOwner.ok) {
    assert.equal(adminCannotRemoveOwner.statusCode, 403);
  }

  const adminCannotGrantStaff = evaluateBadgeAssignment({
    actorRole: 'super_admin',
    actorEmail: 'admin2@arenax.esports',
    requestedBadge: 'staff',
    targetBadge: null,
    targetEmail: 'arjun@gmail.com',
  });
  assert.equal(adminCannotGrantStaff.ok, false);
  if (!adminCannotGrantStaff.ok) {
    assert.equal(adminCannotGrantStaff.statusCode, 403);
  }
});
