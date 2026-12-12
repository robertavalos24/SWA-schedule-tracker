import { initializeApp } from 'firebase/app';
import {
  initializeFirestore,
  memoryLocalCache,
  getFirestore,
  Firestore,
  doc,
  getDocFromServer,
} from 'firebase/firestore';
import {
  initializeAuth,
  getAuth,
  setPersistence,
  browserSessionPersistence,
  browserLocalPersistence,
  indexedDBLocalPersistence,
  inMemoryPersistence,
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  User,
  Auth,
} from 'firebase/auth';
import firebaseConfig from '../firebase-applet-config.json';

/* ------------------------------------------------------------------ */
/* Remembered sign-in with an inactivity timeout                        */
/* ------------------------------------------------------------------ */

/** How long the browser stays signed in without the app being used. */
export const AUTH_MAX_IDLE_DAYS = 30;
const AUTH_MAX_IDLE_MS = AUTH_MAX_IDLE_DAYS * 24 * 60 * 60 * 1000;
const AUTH_LAST_ACTIVE_KEY = 'luv_auth_last_active';

const readLastActive = (): number | null => {
  try {
    const v = window.localStorage.getItem(AUTH_LAST_ACTIVE_KEY);
    const n = v ? parseInt(v, 10) : NaN;
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
};

/** Records that the signed-in user is using the app (sliding inactivity window). */
export const markAuthActivity = (): void => {
  try { window.localStorage.setItem(AUTH_LAST_ACTIVE_KEY, String(Date.now())); } catch {}
};

const clearAuthActivity = (): void => {
  try { window.localStorage.removeItem(AUTH_LAST_ACTIVE_KEY); } catch {}
};

/** True when a remembered sign-in exists but has gone unused for longer than the limit. */
export const isAuthSessionExpired = (): boolean => {
  const last = readLastActive();
  return last !== null && Date.now() - last > AUTH_MAX_IDLE_MS;
};

/**
 * Purges Firebase artifacts from browser storage.
 * - Firestore disk caches are always removed (schedule records never persist on disk).
 * - The remembered sign-in (firebase:* keys and firebaseLocalStorageDb) is removed only when
 *   clearAuth is set: on sign-out, or when the sign-in has timed out.
 */
export function purgePersistentFirebaseCaches(options?: { clearSessionAuthKeys?: boolean; clearAuth?: boolean }): void {
  if (typeof window === 'undefined') return;
  const clearAuth = !!(options?.clearAuth || options?.clearSessionAuthKeys);

  // 1. Remove remembered sign-in keys from localStorage (sign-out / timeout only)
  if (clearAuth) try {
    const localKeysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && (k.startsWith('firebase:') || k.startsWith('firebaseLocalStorage'))) {
        localKeysToRemove.push(k);
      }
    }
    localKeysToRemove.forEach((k) => window.localStorage.removeItem(k));
    clearAuthActivity();
  } catch {}

  // 2. Optionally remove sessionStorage auth keys on explicit sign-out
  if (options?.clearSessionAuthKeys) {
    try {
      const sessionKeysToRemove: string[] = [];
      for (let i = 0; i < window.sessionStorage.length; i++) {
        const k = window.sessionStorage.key(i);
        if (k && (k.startsWith('firebase:') || k === 'luv_gtoken')) {
          sessionKeysToRemove.push(k);
        }
      }
      sessionKeysToRemove.forEach((k) => window.sessionStorage.removeItem(k));
    } catch {}
  }

  // 3. Delete legacy persistent IndexedDB stores (firebaseLocalStorageDb & firestore caches)
  if (window.indexedDB) {
    const knownPersistentDbs = clearAuth
      ? ['firebaseLocalStorageDb', 'firebase-heartbeat-database']
      : ['firebase-heartbeat-database'];
    for (const name of knownPersistentDbs) {
      try {
        window.indexedDB.deleteDatabase(name);
      } catch {}
    }

    try {
      if (typeof window.indexedDB.databases === 'function') {
        window.indexedDB
          .databases()
          .then((dbs) => {
            dbs.forEach((dbInfo) => {
              if (
                dbInfo.name &&
                (dbInfo.name.includes('firestore') || (clearAuth && dbInfo.name === 'firebaseLocalStorageDb'))
              ) {
                try {
                  window.indexedDB.deleteDatabase(dbInfo.name);
                } catch {}
              }
            });
          })
          .catch(() => {});
      }
    } catch {}
  }
}

// Before Firebase Auth starts: drop Firestore disk caches, and drop the remembered
// sign-in only if it has gone unused for longer than AUTH_MAX_IDLE_DAYS.
purgePersistentFirebaseCaches({ clearAuth: isAuthSessionExpired() });

// Initialize Firebase App
const app = initializeApp(firebaseConfig);

// Remember the sign-in on this browser (survives refreshes and restarts) until the user
// signs out or it goes unused for AUTH_MAX_IDLE_DAYS. Falls back to tab-only or memory
// storage where the browser blocks persistent storage.
let auth: Auth;
try {
  auth = initializeAuth(app, {
    persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence, inMemoryPersistence],
    popupRedirectResolver: browserPopupRedirectResolver,
  });
} catch (err) {
  console.warn('Firebase initializeAuth note (already initialized, using remembered sign-in):', err);
  auth = getAuth(app);
  setPersistence(auth, indexedDBLocalPersistence).catch(() => {});
}

// Initialize Cloud Firestore with memoryLocalCache and auto-detected long polling
// so the SDK never writes schedule data to IndexedDB on disk or triggers WebChannel 400 errors
const dbId = (firebaseConfig as any).firestoreDatabaseId || '(default)';
let db: Firestore;
try {
  db = initializeFirestore(
    app,
    {
      localCache: memoryLocalCache(),
      experimentalAutoDetectLongPolling: true,
    },
    dbId
  );
} catch (err1) {
  console.warn('Firestore memoryLocalCache init warning, falling back to getFirestore:', err1);
  db = getFirestore(app, dbId);
}

if (typeof window !== 'undefined') {
  (async function testConnection() {
    try {
      await getDocFromServer(doc(db, 'test', 'connection'));
    } catch (error) {
      if (error instanceof Error && error.message.includes('the client is offline')) {
        console.error('Please check your Firebase configuration.');
      }
    }
  })();
}

// Clean Google provider for Firebase Auth and Firestore Cloud Sync
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Dedicated provider with Drive and Sheets scopes for optional Google Sheets backup
const sheetsGoogleProvider = new GoogleAuthProvider();
sheetsGoogleProvider.addScope('https://www.googleapis.com/auth/drive.file');
sheetsGoogleProvider.addScope('https://www.googleapis.com/auth/spreadsheets');
sheetsGoogleProvider.setCustomParameters({ prompt: 'select_account' });

let isSigningIn = false;
let cachedAccessToken: string | null = null;
try {
  cachedAccessToken = sessionStorage.getItem('luv_gtoken');
} catch (_) {}

const storeToken = (token: string | null) => {
  cachedAccessToken = token;
  try {
    if (token) {
      sessionStorage.setItem('luv_gtoken', token);
    } else {
      sessionStorage.removeItem('luv_gtoken');
    }
  } catch (_) {}
};

/**
 * Detects if the current client environment is mobile Safari or an iframe context
 * where popups are aggressively blocked or restricted.
 */
const isMobileOrRestricted = (): boolean => {
  if (typeof window === 'undefined') return false;
  const isIframe = window.self !== window.top;
  const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '');
  return isIframe || isMobile;
};

const REVOKED_AUTH_CODES = new Set([
  'auth/user-token-expired',
  'auth/user-disabled',
  'auth/user-not-found',
  'auth/invalid-user-token',
]);

/**
 * Initializes authentication listener, processes redirect sign-in results,
 * and re-verifies token validity when the tab regains focus.
 */
export const initAuth = (
  onAuthSuccess?: (user: User, token: string | null) => void,
  onAuthFailure?: () => void
) => {
  getRedirectResult(auth)
    .then((result) => {
      if (result) {
        const credential = GoogleAuthProvider.credentialFromResult(result);
        const token = credential?.accessToken || null;
        if (token) storeToken(token);
        if (onAuthSuccess) {
          onAuthSuccess(result.user, cachedAccessToken);
        }
      }
    })
    .catch((err) => {
      if (err?.code !== 'auth/null-user') {
        console.warn('Firebase Auth getRedirectResult notice:', err);
      }
    });

  const handleVisibilityTokenCheck = async () => {
    if (typeof document === 'undefined' || document.visibilityState !== 'visible') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const current = auth.currentUser;
    if (!current || isSigningIn) return;
    try {
      await current.getIdToken(true);
    } catch (err: any) {
      const code = String(err?.code || '');
      if (REVOKED_AUTH_CODES.has(code)) {
        storeToken(null);
        await firebaseSignOut(auth).catch(() => {});
        purgePersistentFirebaseCaches({ clearSessionAuthKeys: true });
        if (onAuthFailure) onAuthFailure();
      }
    }
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityTokenCheck);
  }

  // Inactivity timeout: refresh the "last active" time while the app is used, and sign
  // out if the app is reopened after AUTH_MAX_IDLE_DAYS without use.
  let lastMark = 0;
  const checkIdleOrMark = () => {
    if (!auth.currentUser) return;
    if (isAuthSessionExpired()) {
      console.info(`Signed out after ${AUTH_MAX_IDLE_DAYS} days of inactivity.`);
      signOut(auth).catch(() => {});
      return;
    }
    const now = Date.now();
    if (now - lastMark > 60 * 1000) { // write at most once a minute
      lastMark = now;
      markAuthActivity();
    }
  };
  const onVisible = () => { if (document.visibilityState === 'visible') checkIdleOrMark(); };
  if (typeof window !== 'undefined') {
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', checkIdleOrMark);
    window.addEventListener('pointerdown', checkIdleOrMark, { passive: true });
    window.addEventListener('keydown', checkIdleOrMark);
  }

  const unsubAuth = onAuthStateChanged(auth, async (user: User | null) => {
    if (user) {
      if (isAuthSessionExpired()) {
        // Remembered sign-in went unused too long: end it instead of restoring it.
        signOut(auth).catch(() => {});
        return;
      }
      markAuthActivity();
      if (cachedAccessToken) {
        if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
      } else if (!isSigningIn) {
        if (onAuthSuccess) onAuthSuccess(user, null);
      }
    } else {
      storeToken(null);
      if (onAuthFailure) onAuthFailure();
    }
  });

  return () => {
    unsubAuth();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityTokenCheck);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', checkIdleOrMark);
      window.removeEventListener('pointerdown', checkIdleOrMark);
      window.removeEventListener('keydown', checkIdleOrMark);
    }
  };
};

/**
 * Standard Google sign-in for Firebase & Firestore cloud synchronization.
 * Remembers the sign-in on this browser until sign-out or AUTH_MAX_IDLE_DAYS of inactivity.
 */
export const googleSignIn = async (): Promise<{ user: User; accessToken: string | null } | null> => {
  try {
    isSigningIn = true;
    await setPersistence(auth, indexedDBLocalPersistence).catch(() =>
      setPersistence(auth, browserLocalPersistence).catch(() => {})
    );
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      storeToken(credential?.accessToken || null);
      markAuthActivity();
      return { user: result.user, accessToken: cachedAccessToken };
    } catch (popupErr: any) {
      const isBlocked =
        popupErr?.code === 'auth/popup-blocked' ||
        popupErr?.code === 'auth/cancelled-popup-request' ||
        popupErr?.code === 'auth/popup-closed-by-user' ||
        isMobileOrRestricted();

      if (isBlocked) {
        console.info('Popup sign-in blocked or restricted on mobile, redirecting via signInWithRedirect...');
        await signInWithRedirect(auth, googleProvider);
        return null;
      }
      throw popupErr;
    }
  } finally {
    isSigningIn = false;
  }
};

/**
 * Enhanced Google sign-in requested specifically for Google Sheets backup export.
 */
export const googleSignInForSheets = async (): Promise<{ user: User; accessToken: string | null } | null> => {
  try {
    isSigningIn = true;
    await setPersistence(auth, indexedDBLocalPersistence).catch(() =>
      setPersistence(auth, browserLocalPersistence).catch(() => {})
    );
    try {
      const result = await signInWithPopup(auth, sheetsGoogleProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      storeToken(credential?.accessToken || null);
      markAuthActivity();
      return { user: result.user, accessToken: cachedAccessToken };
    } catch (popupErr: any) {
      const isBlocked =
        popupErr?.code === 'auth/popup-blocked' ||
        popupErr?.code === 'auth/cancelled-popup-request' ||
        popupErr?.code === 'auth/popup-closed-by-user' ||
        isMobileOrRestricted();

      if (isBlocked) {
        console.info('Sheets popup sign-in blocked on mobile, redirecting via signInWithRedirect...');
        await signInWithRedirect(auth, sheetsGoogleProvider);
        return null;
      }
      throw popupErr;
    }
  } finally {
    isSigningIn = false;
  }
};

export const signOut = async (authInstance?: Auth) => {
  storeToken(null);
  try {
    await firebaseSignOut(authInstance || auth);
  } finally {
    purgePersistentFirebaseCaches({ clearSessionAuthKeys: true });
  }
};

export const googleSignInWithToken = googleSignIn;

export { app, db, auth, googleProvider, sheetsGoogleProvider, signInWithPopup, signInWithRedirect, getRedirectResult };
