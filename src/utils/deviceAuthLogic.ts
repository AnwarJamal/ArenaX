export interface DeviceBindingRecord {
  deviceId: string;
  ownerUid: string;
  email: string;
  emailMasked: string;
  displayName?: string;
  boundAt: string;
}

export interface IncomingGoogleAccount {
  uid: string;
  email: string;
  displayName?: string;
  emailVerified?: boolean;
}

export type DeviceLockFailureReason =
  | 'INVALID_DEVICE_ID'
  | 'INVALID_GOOGLE_ACCOUNT'
  | 'EMAIL_NOT_VERIFIED'
  | 'DEVICE_BOUND_TO_OTHER_ACCOUNT'
  | 'ACCOUNT_BOUND_TO_OTHER_DEVICE';

export interface DeviceLockEvaluationResult {
  allowed: boolean;
  reason?: DeviceLockFailureReason;
  message?: string;
  boundEmailMasked?: string;
  newlyBound?: boolean;
}

export function isValidDeviceId(deviceId: string): boolean {
  const clean = String(deviceId || '').trim();
  return clean.length >= 8 && clean.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(clean);
}

export function normalizeDeviceId(deviceId: string): string {
  return String(deviceId || '').trim();
}

export function maskEmailForNotice(email: string): string {
  const clean = String(email || '').trim().toLowerCase();
  const atIndex = clean.indexOf('@');
  if (atIndex <= 0) return 'verified Google account';
  const local = clean.slice(0, atIndex);
  const domain = clean.slice(atIndex + 1);
  if (local.length <= 2) {
    return `${local[0]}***@${domain}`;
  }
  return `${local[0]}${'*'.repeat(Math.min(5, local.length - 2))}${local[local.length - 1]}@${domain}`;
}

export function evaluateDeviceAccountLock(input: {
  deviceId: string;
  incomingAccount: IncomingGoogleAccount;
  existingDeviceBinding: DeviceBindingRecord | null;
  existingAccountDeviceId: string | null;
}): DeviceLockEvaluationResult {
  const deviceId = normalizeDeviceId(input.deviceId);
  if (!isValidDeviceId(deviceId)) {
    return {
      allowed: false,
      reason: 'INVALID_DEVICE_ID',
      message: 'A valid ArenaX device identifier is required to sign in.',
    };
  }

  const uid = String(input.incomingAccount.uid || '').trim();
  const email = String(input.incomingAccount.email || '').trim().toLowerCase();
  if (!uid || !email || !email.includes('@')) {
    return {
      allowed: false,
      reason: 'INVALID_GOOGLE_ACCOUNT',
      message: 'A valid Google account with an email address is required.',
    };
  }

  if (input.incomingAccount.emailVerified === false) {
    return {
      allowed: false,
      reason: 'EMAIL_NOT_VERIFIED',
      message: 'Your Google account email must be verified to join ArenaX.',
    };
  }

  // Rule 1: One device may only ever be linked to ONE Google account
  if (input.existingDeviceBinding && input.existingDeviceBinding.ownerUid !== uid) {
    return {
      allowed: false,
      reason: 'DEVICE_BOUND_TO_OTHER_ACCOUNT',
      boundEmailMasked: input.existingDeviceBinding.emailMasked,
      message: `This device is already permanently linked to ${input.existingDeviceBinding.emailMasked}. ArenaX enforces strictly 1 account per device.`,
    };
  }

  // Rule 2: One Google account may only stay bound to ONE active device
  if (input.existingAccountDeviceId && input.existingAccountDeviceId !== deviceId) {
    return {
      allowed: false,
      reason: 'ACCOUNT_BOUND_TO_OTHER_DEVICE',
      message: `Google account ${maskEmailForNotice(email)} is already bound to another device. Only one device per account is permitted.`,
    };
  }

  const newlyBound = !input.existingDeviceBinding;
  return {
    allowed: true,
    newlyBound,
    boundEmailMasked: maskEmailForNotice(email),
  };
}
