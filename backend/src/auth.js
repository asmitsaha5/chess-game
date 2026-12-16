const crypto = require('node:crypto');
const { initializeApp, getApps, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');

let authInitialized = false;
let authInstance = null;
let fallbackSessionSecret = null;

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const OAUTH_STATE_TTL_SECONDS = 60 * 10; // 10 minutes

function isGoogleOAuthConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

function getSessionSecret() {
  if (process.env.SESSION_SECRET) {
    return process.env.SESSION_SECRET;
  }
  if (!fallbackSessionSecret) {
    if (process.env.NODE_ENV === 'production' && isGoogleOAuthConfigured()) {
      console.warn('SESSION_SECRET is not set; using an ephemeral secret that will reset on restart.');
    }
    fallbackSessionSecret = crypto.randomBytes(32).toString('hex');
  }
  return fallbackSessionSecret;
}

function encodeBase64Url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function decodeBase64Url(input) {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLength = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLength), 'base64').toString('utf8');
}

function signJwt(payload, ttlSeconds) {
  const now = Math.floor(Date.now() / 1000);
  const header = encodeBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = encodeBase64Url(
    JSON.stringify({
      ...payload,
      iat: now,
      exp: now + ttlSeconds,
    })
  );
  const signingInput = `${header}.${body}`;
  const signature = crypto
    .createHmac('sha256', getSessionSecret())
    .update(signingInput)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${signingInput}.${signature}`;
}

function verifyJwt(token) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [header, body, signature] = parts;
  if (!header || !body || !signature) return null;

  const signingInput = `${header}.${body}`;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(signingInput)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

  const actualBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expectedSig);
  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsedHeader = JSON.parse(decodeBase64Url(header));
    if (parsedHeader.alg !== 'HS256') return null;
    const payload = JSON.parse(decodeBase64Url(body));
    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || payload.exp <= now) {
      return null;
    }
    return payload;
  } catch (_err) {
    return null;
  }
}

function createOAuthState(returnTo) {
  return signJwt(
    {
      purpose: 'oauth_state',
      nonce: crypto.randomBytes(16).toString('hex'),
      returnTo,
    },
    OAUTH_STATE_TTL_SECONDS
  );
}

function verifyOAuthState(stateToken) {
  const payload = verifyJwt(stateToken);
  if (!payload || payload.purpose !== 'oauth_state' || typeof payload.returnTo !== 'string') {
    return null;
  }
  return payload;
}

function createSessionToken(user) {
  return signJwt(
    {
      purpose: 'session',
      uid: user.uid,
      email: user.email || null,
      name: user.name || null,
      picture: user.picture || null,
    },
    SESSION_TTL_SECONDS
  );
}

function verifySessionToken(token) {
  const payload = verifyJwt(token);
  if (!payload || payload.purpose !== 'session' || typeof payload.uid !== 'string' || !payload.uid) {
    return null;
  }
  return {
    uid: payload.uid,
    email: payload.email || null,
    name: payload.name || null,
    picture: payload.picture || null,
  };
}

function buildGoogleAuthUrl({ redirectUri, state }) {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

async function resolveUidForGoogleUser(profile) {
  if (authInitialized && authInstance && profile.email) {
    try {
      const existing = await authInstance.getUserByEmail(profile.email);
      return existing.uid;
    } catch (error) {
      if (error.code === 'auth/user-not-found') {
        try {
          const created = await authInstance.createUser({
            email: profile.email,
            emailVerified: Boolean(profile.email_verified),
            displayName: profile.name || undefined,
            photoURL: profile.picture || undefined,
          });
          return created.uid;
        } catch (createErr) {
          console.warn('Could not create Firebase user for OAuth login:', createErr.message);
        }
      } else {
        console.warn('Could not look up Firebase user by email:', error.message);
      }
    }
  }
  return `google_${profile.sub}`;
}

async function exchangeGoogleCode({ code, redirectUri }) {
  const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });

  if (!tokenResponse.ok) {
    const errText = await tokenResponse.text().catch(() => '');
    throw new Error(`Failed to exchange Google authorization code (${tokenResponse.status}): ${errText}`);
  }

  const tokenData = await tokenResponse.json();
  if (!tokenData.access_token) {
    throw new Error('Google token response did not include an access token.');
  }

  const userInfoResponse = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });

  if (!userInfoResponse.ok) {
    throw new Error(`Failed to fetch Google user profile (${userInfoResponse.status}).`);
  }

  const profile = await userInfoResponse.json();
  if (!profile.sub) {
    throw new Error('Google profile response is missing user identifier.');
  }

  const uid = await resolveUidForGoogleUser(profile);
  return {
    uid,
    email: profile.email || null,
    name: profile.name || (profile.email ? profile.email.split('@')[0] : 'Player'),
    picture: profile.picture || null,
  };
}

function initAuth() {
  if (getApps().length > 0) {
    authInitialized = true;
    authInstance = getAuth();
    return authInstance;
  }

  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT;
  try {
    if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
      const app = initializeApp({
        credential: cert(serviceAccount),
        projectId: serviceAccount.project_id || projectId,
      });
      authInitialized = true;
      authInstance = getAuth(app);
      console.log('Firebase Admin initialized with service account.');
    } else if (projectId) {
      const app = initializeApp({ projectId });
      authInitialized = true;
      authInstance = getAuth(app);
      console.log(`Firebase Admin initialized for project: ${projectId}`);
    } else {
      const app = initializeApp();
      authInitialized = true;
      authInstance = getAuth(app);
      console.log('Firebase Admin initialized with default credentials.');
    }
  } catch (err) {
    console.warn('Firebase Admin initialization deferred (running in local/fallback mode):', err.message);
  }
  return authInstance;
}

async function verifyToken(req) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  const sessionUser = verifySessionToken(token);
  if (sessionUser) {
    return sessionUser;
  }

  if (!authInitialized || !authInstance) {
    if (process.env.NODE_ENV !== 'production' && token.startsWith('dev_')) {
      return {
        uid: token,
        name: req.headers['x-dev-name'] || 'Dev User',
        email: 'dev@example.com',
        picture: null,
      };
    }
    return null;
  }

  try {
    const decoded = await authInstance.verifyIdToken(token);
    return decoded;
  } catch (error) {
    console.warn('Failed to verify ID token:', error.message);
    return null;
  }
}

async function optionalAuth(req, _res, next) {
  try {
    req.user = await verifyToken(req);
  } catch (_e) {
    req.user = null;
  }
  next();
}

async function requireAuth(req, res, next) {
  const user = await verifyToken(req);
  if (!user) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  req.user = user;
  next();
}

module.exports = {
  initAuth,
  optionalAuth,
  requireAuth,
  isAuthInitialized: () => authInitialized,
  isGoogleOAuthConfigured,
  createOAuthState,
  verifyOAuthState,
  createSessionToken,
  verifySessionToken,
  buildGoogleAuthUrl,
  exchangeGoogleCode,
};
