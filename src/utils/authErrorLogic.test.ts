import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyGoogleAuthError,
  isSupportedProductionOrigin,
  shouldRecommendRedirectAuth,
} from './googleAuthHelpers';

test('classifyGoogleAuthError provides actionable recovery and suggests redirect for popup blockers', () => {
  const blocked = classifyGoogleAuthError({ code: 'auth/popup-blocked', message: 'Popup blocked' });
  assert.equal(blocked.code, 'auth/popup-blocked');
  assert.equal(blocked.suggestRedirect, true);
  assert.match(blocked.message, /Redirect/i);

  const closed = classifyGoogleAuthError({ code: 'auth/popup-closed-by-user' });
  assert.equal(closed.suggestRedirect, true);

  const domain = classifyGoogleAuthError({ code: 'auth/unauthorized-domain' }, 'arenax.devs.surf');
  assert.equal(domain.isDomainError, true);
  assert.equal(domain.suggestRedirect, false);
  assert.match(domain.message, /arenax\.devs\.surf/);
});

test('shouldRecommendRedirectAuth detects mobile and in-app browsers while allowing desktop popup', () => {
  assert.equal(
    shouldRecommendRedirectAuth({
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
      isStandalone: false,
    }),
    true
  );
  assert.equal(
    shouldRecommendRedirectAuth({
      userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0.0.0',
      isStandalone: false,
    }),
    false
  );
  assert.equal(shouldRecommendRedirectAuth({ userAgent: 'Desktop', isStandalone: true }), true);
});

test('isSupportedProductionOrigin allows production domains arenax.devs.surf and arenax-ek5h.onrender.com', () => {
  assert.equal(isSupportedProductionOrigin('https://arenax.devs.surf'), true);
  assert.equal(isSupportedProductionOrigin('https://arenax-ek5h.onrender.com'), true);
  assert.equal(isSupportedProductionOrigin('http://localhost:3000'), true);
  assert.equal(isSupportedProductionOrigin('https://evil.example.com'), false);
});
