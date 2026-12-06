import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DeviceBindingRecord,
  evaluateDeviceAccountLock,
  isValidDeviceId,
  maskEmailForNotice,
} from './deviceAuthLogic';

const sampleBinding: DeviceBindingRecord = {
  deviceId: 'axdev_1234567890ab',
  ownerUid: 'google_uid_alpha',
  email: 'alpha.player@gmail.com',
  emailMasked: maskEmailForNotice('alpha.player@gmail.com'),
  displayName: 'Alpha Player',
  boundAt: '2026-12-01T00:00:00.000Z',
};

test('isValidDeviceId validates length and safe characters', () => {
  assert.equal(isValidDeviceId('axdev_1234567890ab'), true);
  assert.equal(isValidDeviceId('short'), false);
  assert.equal(isValidDeviceId('invalid space id'), false);
});

test('maskEmailForNotice masks local part while preserving domain', () => {
  assert.equal(maskEmailForNotice('anwarjamal311280@gmail.com'), 'a*****0@gmail.com');
  assert.equal(maskEmailForNotice('ab@domain.in'), 'a***@domain.in');
});

test('allows initial binding when device and account are both unbound', () => {
  const result = evaluateDeviceAccountLock({
    deviceId: 'axdev_1234567890ab',
    incomingAccount: {
      uid: 'google_uid_alpha',
      email: 'alpha.player@gmail.com',
      emailVerified: true,
    },
    existingDeviceBinding: null,
    existingAccountDeviceId: null,
  });

  assert.equal(result.allowed, true);
  assert.equal(result.newlyBound, true);
  assert.equal(result.boundEmailMasked, 'a*****r@gmail.com');
});

test('allows re-login when same Google account uses the same bound device', () => {
  const result = evaluateDeviceAccountLock({
    deviceId: 'axdev_1234567890ab',
    incomingAccount: {
      uid: 'google_uid_alpha',
      email: 'alpha.player@gmail.com',
      emailVerified: true,
    },
    existingDeviceBinding: sampleBinding,
    existingAccountDeviceId: 'axdev_1234567890ab',
  });

  assert.equal(result.allowed, true);
  assert.equal(result.newlyBound, false);
});

test('blocks a second Google account on an already-bound device', () => {
  const result = evaluateDeviceAccountLock({
    deviceId: 'axdev_1234567890ab',
    incomingAccount: {
      uid: 'google_uid_beta',
      email: 'beta.smurf@gmail.com',
      emailVerified: true,
    },
    existingDeviceBinding: sampleBinding,
    existingAccountDeviceId: null,
  });

  assert.equal(result.allowed, false);
  assert.equal(result.reason, 'DEVICE_BOUND_TO_OTHER_ACCOUNT');
  assert.match(result.message || '', /1 account per device/i);
});

test('blocks an already-bound Google account from logging in on a second device', () => {
  const result = evaluateDeviceAccountLock({
    deviceId: 'axdev_seconddevice99',
    incomingAccount: {
      uid: 'google_uid_alpha',
      email: 'alpha.player@gmail.com',
      emailVerified: true,
    },
    existingDeviceBinding: null,
    existingAccountDeviceId: 'axdev_1234567890ab',
  });

  assert.equal(result.allowed, false);
  assert.equal(result.reason, 'ACCOUNT_BOUND_TO_OTHER_DEVICE');
  assert.match(result.message || '', /one device per account/i);
});

test('blocks unverified Google emails', () => {
  const result = evaluateDeviceAccountLock({
    deviceId: 'axdev_1234567890ab',
    incomingAccount: {
      uid: 'google_uid_gamma',
      email: 'gamma@gmail.com',
      emailVerified: false,
    },
    existingDeviceBinding: null,
    existingAccountDeviceId: null,
  });

  assert.equal(result.allowed, false);
  assert.equal(result.reason, 'EMAIL_NOT_VERIFIED');
});
