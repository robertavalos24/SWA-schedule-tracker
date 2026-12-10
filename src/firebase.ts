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

/**
 * Purges any persistent Firebase Auth / Firestore artifacts from localStorage and IndexedDB
 * so login tokens and schedule records NEVER persist on disk across tab closes, logoffs, or sign-outs.
 */
export function purgePersistentFirebaseCaches(options?: { clearSessionAuthKeys?: boolean }): void {
  if (typeof window === 'undefined') return;

  // 1. Remove any legacy firebase:* keys from persistent localStorage
  try {
    const localKeysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && (k.startsWith('firebase:') || k.startsWith('firebaseLocalStorage'))) {
        localKeysToRemove.push(k);
      }
    }
    localKeysToRemove.forEach((k) => window.localStorage.removeItem(k));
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
    const knownPersistentDbs = [
      'firebaseLocalStorageDb',
      'firebase-heartbeat-database',
    ];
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
                (dbInfo.name.includes('firestore') || dbInfo.name === 'firebaseLocalStorageDb')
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

// Sweep any leftover disk auth/firestore caches from older builds BEFORE initializing Firebase Auth
purgePersistentFirebaseCaches();

// Initialize Firebase App
const app = initializeApp(firebaseConfig);

// Initialize Firebase Authentication strictly with Tab-Scoped Persistence:
// 1. browserSessionPersistence (lives ONLY in tab sessionStorage — automatically destroyed when tab/browser closes or OS logs off)
// 2. inMemoryPersistence (fallback if sessionStorage is restricted in partitioned contexts)
let auth: Auth;
try {
  auth = initializeAuth(app, {
    persistence: [browserSessionPersistence, inMemoryPersistence],
    popupRedirectResolver: browserPopupRedirectResolver,
  });
} catch (err) {
  console.warn('Firebase initializeAuth note (already initialized, enforcing session persistence):', err);
  auth = getAuth(app);
  setPersistence(auth, browserSessionPersistence).catch(() => {});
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

  const unsubAuth = onAuthStateChanged(auth, async (user: User | null) => {
    if (user) {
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
    }
  };
};

/**
 * Standard Google sign-in for Firebase & Firestore cloud synchronization.
 * Enforces browserSessionPersistence so closing the tab/browser always logs out cleanly.
 */
export const googleSignIn = async (): Promise<{ user: User; accessToken: string | null } | null> => {
  try {
    isSigningIn = true;
    await setPersistence(auth, browserSessionPersistence).catch(() => {});
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      storeToken(credential?.accessToken || null);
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
    await setPersistence(auth, browserSessionPersistence).catch(() => {});
    try {
      const result = await signInWithPopup(auth, sheetsGoogleProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      storeToken(credential?.accessToken || null);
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
