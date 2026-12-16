import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signInAnonymously,
  signOut,
  onAuthStateChanged,
} from 'firebase/auth';

const firebaseConfig = {
  apiKey: process.env.REACT_APP_FIREBASE_API_KEY,
  authDomain: process.env.REACT_APP_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.REACT_APP_FIREBASE_PROJECT_ID,
  storageBucket: process.env.REACT_APP_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.REACT_APP_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.REACT_APP_FIREBASE_APP_ID,
};

const API_BASE_URL = (process.env.REACT_APP_API_URL || '').replace(/\/$/, '');
const SESSION_TOKEN_KEY = 'chess-auth-token';

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId
);

let app = null;
let auth = null;
let googleProvider = null;
let serverGoogleOAuthEnabled = null;
let authStatusPromise = null;
const authListeners = new Set();

if (isFirebaseConfigured) {
  try {
    app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
    auth = getAuth(app);
    googleProvider = new GoogleAuthProvider();
  } catch (error) {
    console.error('Failed to initialize Firebase client:', error);
  }
}

export { auth, googleProvider };

function decodeJwtPayload(token) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padLength = (4 - (base64.length % 4)) % 4;
    const json = window.atob(base64 + '='.repeat(padLength));
    const payload = JSON.parse(json);
    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp === 'number' && payload.exp <= now) {
      return null;
    }
    return payload;
  } catch (_err) {
    return null;
  }
}

function getStoredSessionToken() {
  try {
    const token = window.localStorage.getItem(SESSION_TOKEN_KEY);
    if (!token) return null;
    if (!decodeJwtPayload(token)) {
      window.localStorage.removeItem(SESSION_TOKEN_KEY);
      return null;
    }
    return token;
  } catch (_err) {
    return null;
  }
}

function setStoredSessionToken(token) {
  try {
    window.localStorage.setItem(SESSION_TOKEN_KEY, token);
  } catch (_err) {
    // Ignore storage errors
  }
}

function clearStoredSessionToken() {
  try {
    window.localStorage.removeItem(SESSION_TOKEN_KEY);
  } catch (_err) {
    // Ignore storage errors
  }
}

function userFromSessionPayload(payload) {
  if (!payload || !payload.uid) return null;
  return {
    uid: payload.uid,
    email: payload.email || null,
    displayName: payload.name || (payload.email ? payload.email.split('@')[0] : 'Player'),
    photoURL: payload.picture || null,
    isBackendSession: true,
  };
}

function consumeAuthHash() {
  if (typeof window === 'undefined' || !window.location.hash) {
    return { token: null, error: null };
  }
  const params = new URLSearchParams(window.location.hash.slice(1));
  const token = params.get('auth_token');
  const error = params.get('auth_error');
  if (token || error) {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  }
  return { token, error };
}

function notifyAuthListeners(user) {
  authListeners.forEach((listener) => listener(user));
}

export function formatAuthError(error) {
  const code = error?.code || '';
  if (
    code === 'auth/network-request-failed' ||
    code === 'auth/internal-error' ||
    code === 'auth/popup-blocked'
  ) {
    return 'Google sign-in was blocked by a browser privacy shield or adblocker. Please disable it for this site or play as Guest.';
  }
  return error?.message || 'Google sign-in failed. Please try again or play as guest.';
}

export async function checkServerGoogleOAuth() {
  if (serverGoogleOAuthEnabled !== null) {
    return serverGoogleOAuthEnabled;
  }
  if (!authStatusPromise) {
    if (typeof fetch !== 'function') {
      serverGoogleOAuthEnabled = false;
      return false;
    }
    authStatusPromise = fetch(`${API_BASE_URL}/api/auth/status`)
      .then((res) => (res.ok ? res.json() : { googleOAuth: false }))
      .then((data) => {
        serverGoogleOAuthEnabled = Boolean(data?.googleOAuth);
        return serverGoogleOAuthEnabled;
      })
      .catch(() => {
        serverGoogleOAuthEnabled = false;
        return false;
      });
  }
  return authStatusPromise;
}

async function fetchBackendSessionUser(token) {
  const payload = decodeJwtPayload(token);
  if (!payload) {
    clearStoredSessionToken();
    return null;
  }
  if (typeof fetch !== 'function') {
    return userFromSessionPayload(payload);
  }
  try {
    const response = await fetch(`${API_BASE_URL}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (response.status === 401) {
      clearStoredSessionToken();
      return null;
    }
    if (response.ok) {
      const data = await response.json();
      if (data?.user) {
        return { ...data.user, isBackendSession: true };
      }
    }
  } catch (_err) {
    // Keep decoded valid session if backend is temporarily unreachable
  }
  return userFromSessionPayload(payload);
}

export async function loginWithGoogle() {
  const useServerOAuth =
    serverGoogleOAuthEnabled !== null ? serverGoogleOAuthEnabled : await checkServerGoogleOAuth();
  if (useServerOAuth) {
    const returnTo = encodeURIComponent(window.location.origin);
    window.location.assign(`${API_BASE_URL}/api/auth/google?returnTo=${returnTo}`);
    return null;
  }

  if (!auth) {
    throw new Error('Google sign-in is not configured. Configure server OAuth or Firebase variables.');
  }

  try {
    return await signInWithPopup(auth, googleProvider);
  } catch (error) {
    if (error.code === 'auth/popup-blocked') {
      return await signInWithRedirect(auth, googleProvider);
    }
    throw new Error(formatAuthError(error));
  }
}

export async function loginAsGuest() {
  if (!auth) {
    throw new Error('Firebase is not configured. Add your REACT_APP_FIREBASE_* variables in .env');
  }
  return signInAnonymously(auth);
}

export async function logoutUser() {
  clearStoredSessionToken();
  notifyAuthListeners(null);
  if (!auth) return;
  return signOut(auth);
}

export async function getAuthToken() {
  const sessionToken = getStoredSessionToken();
  if (sessionToken) {
    return sessionToken;
  }
  if (!auth || !auth.currentUser) return null;
  try {
    return await auth.currentUser.getIdToken();
  } catch (err) {
    console.warn('Failed to retrieve ID token:', err);
    return null;
  }
}

export function subscribeToAuth(callback, onError) {
  authListeners.add(callback);

  const { token: hashToken, error: hashError } = consumeAuthHash();
  if (hashError && typeof onError === 'function') {
    onError(hashError);
  }

  if (hashToken) {
    const payload = decodeJwtPayload(hashToken);
    if (payload) {
      setStoredSessionToken(hashToken);
      callback(userFromSessionPayload(payload));
      fetchBackendSessionUser(hashToken).then((verifiedUser) => {
        callback(verifiedUser);
      });
    } else {
      clearStoredSessionToken();
      callback(null);
      if (typeof onError === 'function') {
        onError('Received an invalid or expired sign-in token. Please try again.');
      }
    }
    return () => {
      authListeners.delete(callback);
    };
  }

  const storedToken = getStoredSessionToken();
  if (storedToken) {
    callback(userFromSessionPayload(decodeJwtPayload(storedToken)));
    fetchBackendSessionUser(storedToken).then((verifiedUser) => {
      callback(verifiedUser);
    });
    return () => {
      authListeners.delete(callback);
    };
  }

  if (!auth) {
    callback(null);
    return () => {
      authListeners.delete(callback);
    };
  }

  getRedirectResult(auth).catch((err) => {
    if (typeof onError === 'function') {
      onError(formatAuthError(err));
    }
  });

  const unsubscribeFirebase = onAuthStateChanged(auth, (firebaseUser) => {
    if (getStoredSessionToken()) return;
    callback(firebaseUser);
  });

  return () => {
    authListeners.delete(callback);
    unsubscribeFirebase();
  };
}
