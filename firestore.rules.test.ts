import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'DRAFT_firestore.rules');
const finalRulesPath = path.resolve(process.cwd(), 'firestore.rules');
const activeRules = fs.existsSync(finalRulesPath)
  ? fs.readFileSync(finalRulesPath, 'utf8')
  : fs.readFileSync(rulesPath, 'utf8');

test('firestore rules include global default-deny safety net and email verification check', () => {
  assert.match(activeRules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
  assert.match(activeRules, /request\.auth\.token\.email_verified == true/);
  assert.match(activeRules, /anwarjamal311280@gmail\.com/);
});

test('firestore rules enforce validation helpers, path id guards, and immutable audit logs', () => {
  assert.match(activeRules, /function isValidId\(id\)/);
  assert.match(activeRules, /function isValidTournament\(data\)/);
  assert.match(activeRules, /function isValidTransaction\(data\)/);
  assert.match(activeRules, /match \/auditLogs\/\{logId\}[\s\S]*allow update, delete: if false;/);
  assert.match(activeRules, /match \/transactions\/\{txId\}[\s\S]*allow delete: if false;/);
});

test('firestore rules enforce collection coverage matching firebase-blueprint.json', () => {
  const blueprint = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8'));
  const collectionNames = Object.keys(blueprint.firestore).map((p) => p.split('/')[1]);
  for (const col of collectionNames) {
    assert.ok(activeRules.includes(`match /${col}/`), `Missing match block for /${col}`);
  }
});

test('firestore rules enforce immutable 1-device-1-account lock on deviceBindings', () => {
  assert.match(activeRules, /function isValidDeviceBinding\(data\)/);
  assert.match(activeRules, /match \/deviceBindings\/\{deviceId\}[\s\S]*incoming\(\)\.ownerUid == existing\(\)\.ownerUid/);
  assert.match(activeRules, /match \/deviceBindings\/\{deviceId\}[\s\S]*existing\(\)\.ownerUid == request\.auth\.uid/);
  assert.match(activeRules, /match \/deviceBindings\/\{deviceId\}[\s\S]*allow delete: if isValidId\(deviceId\) && isSuperAdmin\(\);/);
});

test('firestore rules protect /wallets balances and enforce immutable ledger entries', () => {
  assert.match(activeRules, /function isValidWallet\(data\)/);
  assert.match(activeRules, /function isValidWalletLedgerEntry\(data\)/);
  assert.match(activeRules, /match \/wallets\/\{walletUid\}[\s\S]*incoming\(\)\.balanceInr == 0/);
  assert.match(activeRules, /match \/wallets\/\{walletUid\}[\s\S]*allow delete: if false;/);
  assert.match(activeRules, /match \/ledger\/\{entryId\}[\s\S]*allow update, delete: if false;/);
});

test('firestore rules gate /manualMerchantConfig to adult KYC Super Admin and restrict /manualPayments mutations', () => {
  assert.match(activeRules, /function isValidManualMerchantConfig\(data\)/);
  assert.match(activeRules, /function isValidManualPaymentSubmission\(data\)/);
  assert.match(
    activeRules,
    /match \/manualMerchantConfig\/\{configId\}[\s\S]*isSuperAdmin\(\)[\s\S]*allow delete: if false;/
  );
  assert.match(activeRules, /data\.adultAgeConfirmed == true && data\.merchantKycVerified == true/);
  assert.match(
    activeRules,
    /match \/manualPayments\/\{submissionId\}[\s\S]*incoming\(\)\.status == 'pending'[\s\S]*allow delete: if false;/
  );
});

test('firestore rules restrict profile badge verification strictly to Platform Owner and forbid player self-badging', () => {
  assert.match(activeRules, /function isPlatformOwner\(\)/);
  assert.match(activeRules, /data\.badge in \['user', 'staff', 'owner'\]/);
  assert.match(
    activeRules,
    /match \/players\/\{playerUid\}[\s\S]*!\('badge' in incoming\(\)\)[\s\S]*isPlatformOwner\(\)/
  );
});

test('firestore rules allow Super Admin role removal while protecting Platform Owner in /admins and /players', () => {
  assert.match(
    activeRules,
    /match \/admins\/\{adminUid\}[\s\S]*allow delete:[\s\S]*isSuperAdmin\(\)[\s\S]*adminUid != request\.auth\.uid[\s\S]*existing\(\)\.email != 'anwarjamal311280@gmail\.com'/
  );
  assert.match(
    activeRules,
    /match \/players\/\{playerUid\}[\s\S]*isSuperAdmin\(\)[\s\S]*existing\(\)\.badge != 'owner'[\s\S]*!\('badge' in incoming\(\)\)/
  );
});

test('firestore rules validate format-aware match winner fields on matches and tournaments', () => {
  assert.match(activeRules, /function isValidMatch\(data\)[\s\S]*winnerFormat in \['Solo', 'Duo', 'Squad', '5v5'\]/);
  assert.match(activeRules, /function isValidMatch\(data\)[\s\S]*winnerName is string/);
  assert.match(activeRules, /function isValidTournament\(data\)[\s\S]*winnerSquad is string/);
});

test('firestore rules validate player profile fields while keeping owner badge writes locked', () => {
  assert.match(activeRules, /function isValidPlayer\(data\)[\s\S]*tacticalRole in \['Rusher', 'IGL', 'Sniper', 'Support', 'All-Rounder'\]/);
  assert.match(activeRules, /function isValidPlayer\(data\)[\s\S]*data\.bio\.size\(\) <= 160/);
  assert.match(
    activeRules,
    /isOwner\(playerUid\) && existing\(\)\.verificationStatus != 'banned'[\s\S]*hasOnly\(\['ign', 'squadName', 'gameUid', 'tacticalRole', 'bio', 'email', 'boundDeviceId', 'region', 'updatedAt'\]\)/
  );
});

test('firestore rules enforce zero-balance initialization on sandboxWallets, pending-only player creates on sandboxRequests, and locked real-money flags on sandboxConfig', () => {
  assert.match(activeRules, /function isValidSandboxWallet\(data\)/);
  assert.match(activeRules, /function isValidSandboxRequest\(data\)/);
  assert.match(activeRules, /function isValidSandboxSettings\(data\)/);
  assert.match(
    activeRules,
    /match \/sandboxWallets\/\{walletUid\}[\s\S]*incoming\(\)\.demoBalance == 0[\s\S]*allow delete: if false;/
  );
  assert.match(
    activeRules,
    /match \/sandboxRequests\/\{requestId\}[\s\S]*incoming\(\)\.status == 'pending'[\s\S]*existing\(\)\.status == 'pending'[\s\S]*allow delete: if false;/
  );
  assert.match(
    activeRules,
    /function isValidSandboxSettings\(data\)[\s\S]*data\.realMoneyDisabled == true[\s\S]*data\.paidTournamentsDisabled == true/
  );
  assert.match(
    activeRules,
    /match \/sandboxConfig\/\{configId\}[\s\S]*isValidSandboxSettings\(incoming\(\)\)[\s\S]*allow delete: if false;/
  );
});

