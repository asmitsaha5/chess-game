const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

process.env.SESSION_SECRET = 'test-session-secret-for-unit-tests';
process.env.GOOGLE_CLIENT_ID = 'test-google-client-id';
process.env.GOOGLE_CLIENT_SECRET = 'test-google-client-secret';
process.env.CORS_ORIGIN = 'https://chess-game-as.vercel.app';

const {
  isGoogleOAuthConfigured,
  createOAuthState,
  verifyOAuthState,
  createSessionToken,
  verifySessionToken,
  buildGoogleAuthUrl,
} = require('../src/auth');
const { app } = require('../src/server');

test('isGoogleOAuthConfigured reflects client credentials', () => {
  assert.equal(isGoogleOAuthConfigured(), true);
});

test('createSessionToken and verifySessionToken round-trip and reject tampering', () => {
  const token = createSessionToken({
    uid: 'user-123',
    email: 'player@example.com',
    name: 'Chess Player',
    picture: 'https://example.com/avatar.png',
  });

  const verified = verifySessionToken(token);
  assert.deepEqual(verified, {
    uid: 'user-123',
    email: 'player@example.com',
    name: 'Chess Player',
    picture: 'https://example.com/avatar.png',
  });

  const [h, b, s] = token.split('.');
  const tampered = `${h}.${b}.${s.slice(0, -1)}${s.endsWith('a') ? 'b' : 'a'}`;
  assert.equal(verifySessionToken(tampered), null);
});

test('createOAuthState and verifyOAuthState validate purpose and returnTo', () => {
  const state = createOAuthState('https://chess-game-as.vercel.app');
  const parsed = verifyOAuthState(state);
  assert.equal(parsed.returnTo, 'https://chess-game-as.vercel.app');
  assert.equal(typeof parsed.nonce, 'string');

  const sessionToken = createSessionToken({ uid: 'u1' });
  assert.equal(verifyOAuthState(sessionToken), null);
});

test('buildGoogleAuthUrl constructs expected Google OAuth URL', () => {
  const url = new URL(
    buildGoogleAuthUrl({
      redirectUri: 'https://api.example.com/api/auth/google/callback',
      state: 'state-xyz',
    })
  );
  assert.equal(url.origin, 'https://accounts.google.com');
  assert.equal(url.pathname, '/o/oauth2/v2/auth');
  assert.equal(url.searchParams.get('client_id'), 'test-google-client-id');
  assert.equal(url.searchParams.get('redirect_uri'), 'https://api.example.com/api/auth/google/callback');
  assert.equal(url.searchParams.get('state'), 'state-xyz');
  assert.equal(url.searchParams.get('response_type'), 'code');
});

test('HTTP auth endpoints report status, protect /api/me, and prevent open redirects', async () => {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const statusRes = await fetch(`${baseUrl}/api/auth/status`);
    assert.equal(statusRes.status, 200);
    assert.deepEqual(await statusRes.json(), { googleOAuth: true });

    const unauthRes = await fetch(`${baseUrl}/api/auth/me`);
    assert.equal(unauthRes.status, 401);

    const token = createSessionToken({
      uid: 'uid-99',
      email: 'grandmaster@example.com',
      name: 'Grandmaster',
      picture: null,
    });
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(meRes.status, 200);
    assert.deepEqual(await meRes.json(), {
      user: {
        uid: 'uid-99',
        email: 'grandmaster@example.com',
        displayName: 'Grandmaster',
        photoURL: null,
      },
    });

    // Open redirect attempt should fall back to allowed CORS origin
    const oauthStart = await fetch(
      `${baseUrl}/api/auth/google?returnTo=${encodeURIComponent('https://evil.example.com')}`,
      { redirect: 'manual' }
    );
    assert.equal(oauthStart.status, 302);
    const location = new URL(oauthStart.headers.get('location'));
    const state = verifyOAuthState(location.searchParams.get('state'));
    assert.equal(state.returnTo, 'https://chess-game-as.vercel.app');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
