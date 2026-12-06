import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMerchantUpiUri,
  createDefaultManualMerchantConfig,
  detectDuplicateTransactionReference,
  normalizeTransactionRef,
  toPublicManualMerchantInfo,
  validateManualPaymentSubmission,
  validateMerchantConfigActivation,
} from './manualPaymentLogic';

const SAMPLE_PROOF_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

test('manual merchant config starts disabled by default and enforces adult + KYC checks to enable', () => {
  const def = createDefaultManualMerchantConfig();
  assert.equal(def.enabled, false);
  assert.equal(def.adultAgeConfirmed, false);
  assert.equal(def.merchantKycVerified, false);
  assert.equal(toPublicManualMerchantInfo(def).enabled, false);

  const missingAdult = validateMerchantConfigActivation({
    ...def,
    enabled: true,
    merchantName: 'ArenaX Events',
    accountHolderLegalName: 'Anwar Jamal',
    upiVpa: 'arenax@okicici',
    merchantKycVerified: true,
    adultAgeConfirmed: false,
  });
  assert.equal(missingAdult.valid, false);

  const badVpa = validateMerchantConfigActivation({
    ...def,
    enabled: true,
    merchantName: 'ArenaX Events',
    accountHolderLegalName: 'Anwar Jamal',
    upiVpa: 'not-a-upi-id',
    merchantKycVerified: true,
    adultAgeConfirmed: true,
  });
  assert.equal(badVpa.valid, false);

  const valid = validateMerchantConfigActivation({
    ...def,
    enabled: true,
    merchantName: 'ArenaX Verified Events',
    accountHolderLegalName: 'Anwar Jamal',
    upiVpa: 'arenax.events@okicici',
    merchantKycVerified: true,
    adultAgeConfirmed: true,
  });
  assert.equal(valid.valid, true);
});

test('validateManualPaymentSubmission verifies UTR format, exact INR amount, and safe image proof', () => {
  const mismatch = validateManualPaymentSubmission({
    transactionRef: '412899001122',
    submittedAmountInr: 100,
    expectedAmountInr: 314,
    proofImageUrl: SAMPLE_PROOF_DATA_URL,
  });
  assert.equal(mismatch.valid, false);

  const unsafeUrl = validateManualPaymentSubmission({
    transactionRef: '412899001122',
    submittedAmountInr: 314,
    expectedAmountInr: 314,
    proofImageUrl: 'javascript:alert(1)',
  });
  assert.equal(unsafeUrl.valid, false);

  const ok = validateManualPaymentSubmission({
    transactionRef: '4128-9900 1122',
    submittedAmountInr: 314,
    expectedAmountInr: 314,
    proofImageUrl: SAMPLE_PROOF_DATA_URL,
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.normalizedRef, '412899001122');
});

test('detectDuplicateTransactionReference flags blocking pending/verified duplicates and warning rejected duplicates', () => {
  const submissions = [
    {
      id: 'man-1',
      normalizedRef: 'UTR412899001122',
      transactionRef: 'utr4128-9900-1122',
      status: 'verified' as const,
      squadName: 'TEAM ALPHA',
      tournamentTitle: 'Bermuda Cup',
      createdAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: 'man-2',
      normalizedRef: 'UTR999988887777',
      transactionRef: 'UTR999988887777',
      status: 'rejected' as const,
      squadName: 'TEAM BETA',
      tournamentTitle: 'Bermuda Cup',
      createdAt: '2026-12-01T11:00:00.000Z',
    },
  ];

  const dupVerified = detectDuplicateTransactionReference(
    submissions,
    [],
    'utr4128 9900 1122'
  );
  assert.equal(dupVerified.isDuplicate, true);
  assert.equal(dupVerified.severity, 'blocking');
  assert.equal(dupVerified.matches.length, 1);

  const selfExcluded = detectDuplicateTransactionReference(
    submissions,
    [],
    'UTR412899001122',
    'man-1'
  );
  assert.equal(selfExcluded.isDuplicate, false);
  assert.equal(selfExcluded.severity, 'none');

  const dupRejected = detectDuplicateTransactionReference(
    submissions,
    [],
    'utr999988887777'
  );
  assert.equal(dupRejected.isDuplicate, true);
  assert.equal(dupRejected.severity, 'warning');
});

test('normalizeTransactionRef and buildMerchantUpiUri format safely', () => {
  assert.equal(normalizeTransactionRef('  utr-1234 5678  '), 'UTR12345678');
  const uri = buildMerchantUpiUri(
    { upiVpa: 'arenax@okicici', merchantName: 'ArenaX Events' },
    314,
    'AX123'
  );
  assert.ok(uri.startsWith('upi://pay?pa=arenax%40okicici'));
  assert.ok(uri.includes('am=314'));
  assert.ok(uri.includes('cu=INR'));
});
