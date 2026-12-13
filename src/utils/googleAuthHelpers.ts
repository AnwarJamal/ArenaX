export interface GoogleAuthErrorInfo {
  code: string;
  message: string;
  suggestRedirect: boolean;
  isDomainError: boolean;
}

const KNOWN_REDIRECT_HINT_CODES = new Set([
  'auth/popup-blocked',
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/operation-not-supported-in-this-environment',
]);

export function extractFirebaseAuthCode(error: unknown): string {
  if (!error || typeof error !== 'object') return 'auth/unknown';
  const rec = error as { code?: unknown; message?: unknown };
  if (typeof rec.code === 'string' && rec.code.trim()) {
    return rec.code.trim();
  }
  const msg = typeof rec.message === 'string' ? rec.message : '';
  const match = msg.match(/\((auth\/[a-z0-9-]+)\)/i);
  return match ? match[1].toLowerCase() : 'auth/unknown';
}

export function classifyGoogleAuthError(error: unknown, hostname = ''): GoogleAuthErrorInfo {
  const code = extractFirebaseAuthCode(error);
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : 'Google sign-in failed.';

  if (code === 'auth/popup-blocked') {
    return {
      code,
      message:
        'Your browser blocked the Google sign-in popup. Use "Continue with Redirect" below or allow popups for this site.',
      suggestRedirect: true,
      isDomainError: false,
    };
  }

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return {
      code,
      message:
        'Google sign-in popup was closed before completing. Try again or switch to "Continue with Redirect" for mobile and in-app browsers.',
      suggestRedirect: true,
      isDomainError: false,
    };
  }

  if (code === 'auth/operation-not-supported-in-this-environment') {
    return {
      code,
      message:
        'Popup sign-in is not supported in this browser environment. Please use "Continue with Redirect" below.',
      suggestRedirect: true,
      isDomainError: false,
    };
  }

  if (code === 'auth/unauthorized-domain') {
    const cleanHost = hostname.trim() || 'this domain';
    return {
      code,
      message: `Domain "${cleanHost}" is not yet authorized in Firebase Authentication Authorized Domains. Contact the ArenaX administrator to add ${cleanHost}.`,
      suggestRedirect: false,
      isDomainError: true,
    };
  }

  if (code === 'auth/network-request-failed') {
    return {
      code,
      message: 'Network error contacting Google Authentication. Check your internet connection and retry.',
      suggestRedirect: false,
      isDomainError: false,
    };
  }

  return {
    code,
    message: rawMessage || 'Google sign-in failed. Please retry or use redirect sign-in.',
    suggestRedirect: KNOWN_REDIRECT_HINT_CODES.has(code),
    isDomainError: false,
  };
}

export function shouldRecommendRedirectAuth(input: {
  userAgent?: string;
  isStandalone?: boolean;
}): boolean {
  if (input.isStandalone) return true;
  const ua = (input.userAgent || '').toLowerCase();
  return /android|iphone|ipad|ipod|wv|fban|fbav|instagram|line\//i.test(ua);
}

export const SUPPORTED_PRODUCTION_HOSTS = [
  'arenax.devs.surf',
  'arenax-ek5h.onrender.com',
  'localhost',
  '127.0.0.1',
] as const;

export function isSupportedProductionOrigin(originOrHost: string): boolean {
  const clean = originOrHost.trim().toLowerCase();
  if (!clean) return false;
  try {
    const host = clean.includes('://') ? new URL(clean).hostname.toLowerCase() : clean.split(':')[0];
    return (
      SUPPORTED_PRODUCTION_HOSTS.includes(host as (typeof SUPPORTED_PRODUCTION_HOSTS)[number]) ||
      host.endsWith('.run.app') ||
      host.endsWith('.onrender.com')
    );
  } catch {
    return false;
  }
}
