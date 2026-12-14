# ArenaX Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default Deny Catch-All**: All Firestore paths are denied unless explicitly matched and authorized.
2. **Role Separation (RBAC)**: Only verified Super Admins (`super_admin`) can grant/revoke admin roles, mutate payment gateway settings, approve refunds, or delete tournaments. Tournament Managers (`tournament_manager`) manage tournaments, matches, brackets, website content, and leaderboards. Moderators (`moderator`) handle player/team verification, reports/appeals, and match monitoring.
3. **Email Verification Enforcement**: Every authenticated write or staff privilege check requires `request.auth.token.email_verified == true`.
4. **No Self-Assigned Admin Roles**: Normal players cannot create or update `/admins/{uid}` to escalate privileges.
5. **PII & Credential Isolation**: Players can read only their own `/players/{uid}` and `/transactions/{txId}` documents; list queries enforce `resource.data.ownerUid == request.auth.uid` for non-staff callers.
6. **Immutable Audit Trail**: `/auditLogs/{logId}` supports append-only creation by staff with server timestamps (`createdAt == request.time`) and strictly forbids updates or deletes.
7. **Terminal State Protection**: Completed or cancelled tournaments and refunded transactions cannot be modified by non-Super-Admin callers.
8. **Owner-Only Profile Badge Verification**: Only the verified ArenaX Owner (`anwarjamal311280@gmail.com`) may grant, update, or revoke `badge` (`user`, `staff`, `owner`), `badgeVerified`, `badgeVerifiedAt`, and `badgeGrantedBy` on `/players/{playerUid}`. Players and non-owner staff (`moderator`, `tournament_manager`) are strictly blocked from modifying badge fields.

## 2. The "Dirty Dozen" Adversarial Payloads
1. Unauthenticated write to `/tournaments/t1` -> `PERMISSION_DENIED`.
2. Verified player attempting to create `/admins/{myUid}` with `role: "super_admin"` -> `PERMISSION_DENIED`.
3. Unverified-email user (`email_verified: false`) matching bootstrap admin email attempting read/write -> `PERMISSION_DENIED`.
4. Moderator attempting to update `/transactions/tx1` status to `"refunded"` -> `PERMISSION_DENIED`.
5. Player attempting to list all `/transactions` without `ownerUid == request.auth.uid` -> `PERMISSION_DENIED`.
6. Tournament Manager attempting a Shadow Update adding `{ isVerifiedBypass: true }` to `/tournaments/t1` -> `PERMISSION_DENIED` (`hasOnly` rejects ghost key).
7. Staff attempting Resource Poisoning with a 2KB document ID `/tournaments/<2000-chars>` -> `PERMISSION_DENIED` (`isValidId` rejects >128 chars).
8. Staff attempting Client-Clock Forgery on `/auditLogs/log1` with `createdAt` != `request.time` -> `PERMISSION_DENIED`.
9. Staff attempting to delete or mutate `/auditLogs/log1` -> `PERMISSION_DENIED`.
10. Player attempting to update another player's `/players/{otherUid}` `verificationStatus` to `"verified"` -> `PERMISSION_DENIED`.
11. Player attempting to read draft tournament `/tournaments/draft1` where `published == false` -> `PERMISSION_DENIED`.
12. Player creating `/reports/r1` with `reporterUid` set to another user's UID -> `PERMISSION_DENIED`.
13. Player attempting to create or update `/wallets/{myUid}` with `balanceInr: 50000` -> `PERMISSION_DENIED` (zero-balance initialization only; credits require verified Super Admin / backend settlement).
14. Player attempting to insert a fabricated credit in `/wallets/{myUid}/ledger/entry1` -> `PERMISSION_DENIED`.
15. Non-Super-Admin or unverified admin attempting to enable `/manualMerchantConfig/public` without `adultAgeConfirmed == true && merchantKycVerified == true` -> `PERMISSION_DENIED`.
16. Player attempting to create `/manualPayments/sub1` with `status: "verified"` or another user's `ownerUid`, or attempting to self-approve an existing submission -> `PERMISSION_DENIED`.
17. Player attempting to create or update `/players/{myUid}` with `{ badge: "owner", badgeVerified: true }` -> `PERMISSION_DENIED`.
18. Non-owner Moderator or Tournament Manager attempting to grant `badge: "staff"` on `/players/{targetUid}` -> `PERMISSION_DENIED`.
19. Player attempting to create `/sandboxWallets/{myUid}` with non-zero `demoBalance` or `demoRewardsBalance` or inflate their own balance -> `PERMISSION_DENIED`.
20. Player attempting to create `/sandboxRequests/{reqId}` with `status: "approved"` or `isSimulated: false`, or modifying an already-approved/rejected request -> `PERMISSION_DENIED`.
21. Super Admin or user attempting to write `/sandboxConfig/public` with `realMoneyDisabled: false` or `paidTournamentsDisabled: false` -> `PERMISSION_DENIED`.
