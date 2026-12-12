import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Settings,
  CardPrefs,
  FmlaCase,
  LogsState,
  MidCountsState,
  ThemeType,
  TombstoneMap,
  DeletedKeyMap,
  PendingRestoredMap,
} from '../types';
import { autoAssignWorkedHolidays } from '../utils/calculations';
import {
  useFirebaseSync,
  directRestPull,
  cleanLogsObject,
  extractFriendlySyncError,
  LatestSyncSnapshot,
} from './useFirebaseSync';
import {
  normalizeLogs,
  hasEntriesMissingIds,
  filterLogsWithTombstones,
  logsContainDeletedShift,
  recordDeletedShifts,
  collectShiftIdsAndKeys,
  collectNewlyAddedIdsAndKeys,
  removeItemsFromDeleteLists,
  mergeCloudTombstones,
  mergeCloudDeletedKeys,
  confirmAndPruneTombstones,
  pruneDeletedShiftKeys,
  buildCloudDeletedIdsMap,
  buildCloudDeletedKeysMap,
  hasInvalidFirestoreKeys,
  sanitizeForFirestore,
} from '../utils/shiftSync';
import { doc, onSnapshot, getDocFromServer } from 'firebase/firestore';
import { auth, purgePersistentFirebaseCaches } from '../firebase';
import { useToast } from '../contexts/ToastContext';

const themes: ThemeType[] = ['light', 'dark', 'ocean', 'sunset', 'forest'];

// Clean default template: no personal salary, raises, or logs hardcoded
const defaultSettings: Settings = {
  hireDate: '',
  asOfDate: '',
  startPto: '0',
  correctionDate: '',
  correctionStartPto: '0',
  accrualChangeDate: '',
  customAccrualRate: '',
  customAccrualCap: '',
  salary: '',
  pctIncrease: '3.0',
  attOverride: 'auto',
  empLevel: 'P1',
  stiBonusPct: '4',
  stiCompanyPct: '125',
  stiPersonalPct: '100',
  stiBonus: '0',
  promoDate: '',
  promoSalary: '',
  promoLevel: '',
  adjDate: '',
  adjValue: '',
  perfLetters: '[]',
  k401Pct: '0',
  insuranceDed: '0',
  monthlyDeductions: '{}',
  baseYear: new Date().getFullYear().toString(),
  enableTaxes: 'false',
  taxFilingStatus: 'single',
  taxDependents: '0',
  fedTaxExempt: 'false',
  payHistory: [],
  savedPaySimulations: [],
};

const defaultCardPrefs: CardPrefs = {
  timeoff: true,
  att: true,
  mid: true,
  pay: true,
  cardOrder: ['timeoff', 'att', 'mid', 'pay'],
};

const cloneDefaultSettings = (): Settings => ({
  ...defaultSettings,
  payHistory: [],
  savedPaySimulations: [],
});

const cloneDefaultCardPrefs = (): CardPrefs => ({
  ...defaultCardPrefs,
  cardOrder: [...defaultCardPrefs.cardOrder],
});

// Only non-sensitive visual layout preferences are permitted in persistent localStorage.
// Personal schedule logs, salary, pay history, FMLA cases, and auth sessions NEVER live in localStorage.
const ALLOWED_UI_LOCAL_KEYS = new Set<string>([
  'swa_theme',
  'swa_isLocked',
  'swa_mobileOverviewCollapsed',
  'swa_mobile_calendar_view',
  'swa_mobile_cards_expanded',
  'swa_last_build_id',
]);

// Scoped key generator for tab-scoped sessionStorage while authenticated
export const getScopedKey = (baseKey: string, uid?: string | null): string => {
  return uid ? `swa_u_${uid}_${baseKey}` : `swa_guest_${baseKey}`;
};

/**
 * Purges ALL personal schedule, salary, FMLA, and guest keys from persistent localStorage
 * (and optionally from tab sessionStorage on sign-out / signed-out transitions).
 */
export const purgeAllPersonalBrowserStorage = (options?: { includeSession?: boolean }): void => {
  if (typeof window === 'undefined') return;

  try {
    const localKeysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k) continue;
      if (
        (k.startsWith('swa_') && !ALLOWED_UI_LOCAL_KEYS.has(k)) ||
        // The remembered Google sign-in is kept until sign-out or timeout (see firebase.ts);
        // it is only cleared here on the signed-out / sign-out paths.
        (options?.includeSession && (k.startsWith('firebase:') || k.startsWith('firebaseLocalStorage')))
      ) {
        localKeysToRemove.push(k);
      }
    }
    localKeysToRemove.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // Ignore storage access restrictions in sandboxes
  }

  if (options?.includeSession) {
    try {
      const sessionKeysToRemove: string[] = [];
      for (let i = 0; i < window.sessionStorage.length; i++) {
        const k = window.sessionStorage.key(i);
        if (!k) continue;
        if (k.startsWith('swa_u_') || k.startsWith('swa_guest_') || k === 'luv_gtoken') {
          sessionKeysToRemove.push(k);
        }
      }
      sessionKeysToRemove.forEach((k) => window.sessionStorage.removeItem(k));
    } catch {
      // Ignore storage access restrictions in sandboxes
    }
  }
};

// Backward-compatible export alias
export const clearGuestStorage = (): void => {
  purgeAllPersonalBrowserStorage({ includeSession: false });
};

// Immediate boot sweep: wipe any legacy personal schedule/salary keys left in localStorage by older app builds
purgeAllPersonalBrowserStorage({ includeSession: false });

export interface UpdateLogsOptions {
  isRestore?: boolean;
  reAddedKeys?: string[];
}

interface SaveToStorageOptions {
  expectedUid?: string | null;
}

export const useScheduleData = () => {
  const {
    user,
    googleAccessToken,
    isInitializingAuth,
    cloudSyncState,
    cloudSyncError,
    setCloudSyncState,
    reportSyncSuccess,
    reportSyncError,
    login,
    logout: firebaseLogout,
    syncToFirebase,
    syncToGoogleSheets,
    db,
    handleFirestoreError,
    OperationType,
  } = useFirebaseSync();

  const { showToast } = useToast();

  const [logs, setLogs] = useState<LogsState>({});
  const [logsHistory, setLogsHistory] = useState<LogsState[]>([]);
  const [midCounts, setMidCounts] = useState<MidCountsState>({});
  const [fmlaCases, setFmlaCases] = useState<FmlaCase[]>([]);
  const [settings, setSettings] = useState<Settings>(cloneDefaultSettings);
  const [cardPrefs, setCardPrefs] = useState<CardPrefs>(cloneDefaultCardPrefs);
  const [theme, setTheme] = useState<ThemeType>(() => {
    try {
      const storedTheme = localStorage.getItem('swa_theme') as ThemeType;
      if (storedTheme && themes.includes(storedTheme)) return storedTheme;
    } catch {}
    return 'light';
  });
  const [isLocked, setIsLocked] = useState<boolean>(() => {
    try {
      return localStorage.getItem('swa_isLocked') === 'true';
    } catch {}
    return false;
  });
  const [lockedMonths, setLockedMonths] = useState<string[]>([]);

  const [viewMonth, setViewMonth] = useState(new Date().getMonth());
  const [viewYear, setViewYear] = useState(new Date().getFullYear());
  const [isYearView, setIsYearView] = useState(false);
  const [direction, setDirection] = useState(0);

  const [showSavedIndicator, setShowSavedIndicator] = useState(false);
  const savedTimeoutRef = useRef<any>(null);
  const isLocalMutationRef = useRef<number>(0);
  const syncVersionRef = useRef<number>(0);
  const mutationSeqRef = useRef<number>(0);
  const inFlightSyncCountRef = useRef<number>(0);
  const knownCloudDatesRef = useRef<Set<string>>(new Set());
  const pendingRemovedDatesRef = useRef<Set<string>>(new Set());
  const tombstonesRef = useRef<TombstoneMap>({});
  const deletedKeysRef = useRef<DeletedKeyMap>({});
  const deletedKeySeqsRef = useRef<Record<string, number>>({});
  const pendingRestoredMapRef = useRef<PendingRestoredMap>({});
  const needsOneTimeLegacyIdSyncRef = useRef<boolean>(false);

  // Monotonically incremented on every sign-out / account transition to immediately invalidate
  // in-flight Firestore snapshots, pulls, and background pushes.
  const authSessionEpochRef = useRef<number>(0);
  const activeSnapshotUnsubRef = useRef<(() => void) | null>(null);
  // Tracks which signed-in UID owns the current in-memory schedule (null when signed out).
  const activeDataOwnerUidRef = useRef<string | null>(null);

  const latestStateRef = useRef({
    logs,
    midCounts,
    fmlaCases,
    cardPrefs,
    settings,
    lockedMonths,
  });

  useEffect(() => {
    latestStateRef.current = {
      logs,
      midCounts,
      fmlaCases,
      cardPrefs,
      settings,
      lockedMonths,
    };
    Object.keys(logs || {}).forEach((d) => knownCloudDatesRef.current.add(d));
  }, [logs, midCounts, fmlaCases, cardPrefs, settings, lockedMonths]);

  const clearAllScheduleStateInMemory = useCallback(() => {
    authSessionEpochRef.current += 1;
    if (activeSnapshotUnsubRef.current) {
      try {
        activeSnapshotUnsubRef.current();
      } catch {}
      activeSnapshotUnsubRef.current = null;
    }
    activeDataOwnerUidRef.current = null;
    inFlightSyncCountRef.current = 0;
    syncVersionRef.current = 0;
    mutationSeqRef.current = 0;
    isLocalMutationRef.current = 0;
    needsOneTimeLegacyIdSyncRef.current = false;
    knownCloudDatesRef.current.clear();
    pendingRemovedDatesRef.current.clear();
    tombstonesRef.current = {};
    deletedKeysRef.current = {};
    deletedKeySeqsRef.current = {};
    pendingRestoredMapRef.current = {};

    if (savedTimeoutRef.current) {
      clearTimeout(savedTimeoutRef.current);
      savedTimeoutRef.current = null;
    }
    setShowSavedIndicator(false);

    const freshSettings = cloneDefaultSettings();
    const freshCardPrefs = cloneDefaultCardPrefs();
    latestStateRef.current = {
      logs: {},
      midCounts: {},
      fmlaCases: [],
      cardPrefs: freshCardPrefs,
      settings: freshSettings,
      lockedMonths: [],
    };

    setLogs({});
    setLogsHistory([]);
    setMidCounts({});
    setFmlaCases([]);
    setSettings(freshSettings);
    setLockedMonths([]);
    setCardPrefs(freshCardPrefs);
  }, []);

  const triggerSavedIndicator = useCallback(() => {
    setShowSavedIndicator(true);
    if (savedTimeoutRef.current) {
      clearTimeout(savedTimeoutRef.current);
    }
    savedTimeoutRef.current = setTimeout(() => {
      setShowSavedIndicator(false);
    }, 1500);
  }, []);

  // Tab-scoped sessionStorage writer (ONLY writes while authenticated; NEVER writes personal data to localStorage
  // and NEVER persists signed-out guest data across tab closes or reloads).
  const saveToStorage = useCallback(
    (key: string, data: any, options?: SaveToStorageOptions) => {
      if (isInitializingAuth || typeof window === 'undefined') return;

      try {
        const serialized = typeof data === 'object' ? JSON.stringify(data) : String(data);

        if (options && 'expectedUid' in options) {
          const expectedUid = options.expectedUid;
          if (
            !expectedUid ||
            auth.currentUser === null ||
            auth.currentUser.uid !== expectedUid ||
            activeDataOwnerUidRef.current !== expectedUid
          ) {
            return;
          }
          window.sessionStorage.setItem(getScopedKey(key, expectedUid), serialized);
          return;
        }

        const currentAuthUid = auth.currentUser?.uid || null;
        const stateUid = user?.uid || null;

        if (currentAuthUid) {
          if (stateUid && stateUid !== currentAuthUid) return;
          if (activeDataOwnerUidRef.current && activeDataOwnerUidRef.current !== currentAuthUid) return;
          window.sessionStorage.setItem(getScopedKey(key, currentAuthUid), serialized);
        }
      } catch (e) {
        console.warn('Session storage save failed:', e);
      }
    },
    [user, isInitializingAuth]
  );

  const getInteractiveSaveOptions = useCallback((): SaveToStorageOptions => {
    const currentAuthUid = auth.currentUser?.uid || null;
    return { expectedUid: currentAuthUid };
  }, []);

  const hasPendingLocalSync = useCallback(
    (uid?: string | null): boolean => {
      try {
        const activeUid = uid ?? auth.currentUser?.uid ?? user?.uid;
        if (!activeUid || typeof window === 'undefined') return false;
        return window.sessionStorage.getItem(getScopedKey('pendingSync', activeUid)) === 'true';
      } catch {
        return false;
      }
    },
    [user]
  );

  const hasHydratedSessionData = useCallback(
    (uid?: string | null): boolean => {
      try {
        const activeUid = uid ?? auth.currentUser?.uid ?? user?.uid;
        if (!activeUid || typeof window === 'undefined') return false;
        return window.sessionStorage.getItem(getScopedKey('hydratedFromCloud', activeUid)) === 'true';
      } catch {
        return false;
      }
    },
    [user]
  );

  const markSessionHydrated = useCallback(
    (uid?: string | null) => {
      try {
        const activeUid = uid ?? auth.currentUser?.uid ?? user?.uid;
        if (activeUid && auth.currentUser?.uid === activeUid && typeof window !== 'undefined') {
          window.sessionStorage.setItem(getScopedKey('hydratedFromCloud', activeUid), 'true');
        }
      } catch {}
    },
    [user]
  );

  const hasCompletedLegacyIdMigration = useCallback(
    (uid?: string | null): boolean => {
      try {
        const activeUid = uid ?? auth.currentUser?.uid ?? user?.uid;
        if (!activeUid || typeof window === 'undefined') return true;
        return window.sessionStorage.getItem(getScopedKey('legacyIdsMigratedV3', activeUid)) === 'true';
      } catch {
        return false;
      }
    },
    [user]
  );

  const markLegacyIdMigrationComplete = useCallback(
    (uid?: string | null) => {
      try {
        const activeUid = uid ?? auth.currentUser?.uid ?? user?.uid;
        if (activeUid && auth.currentUser?.uid === activeUid && typeof window !== 'undefined') {
          window.sessionStorage.setItem(getScopedKey('legacyIdsMigratedV3', activeUid), 'true');
        }
        needsOneTimeLegacyIdSyncRef.current = false;
      } catch {}
    },
    [user]
  );

  // Warn before closing tab ONLY if a cloud write is still in flight or pending offline sync,
  // and sweep any stray localStorage keys on pagehide.
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      const uid = auth.currentUser?.uid;
      if (!uid) return;
      const hasUnconfirmed = Object.values(tombstonesRef.current).some((t) => !t.cloudConfirmed);
      if (inFlightSyncCountRef.current > 0 || hasPendingLocalSync(uid) || hasUnconfirmed) {
        e.preventDefault();
        e.returnValue = '';
      }
    };

    const handlePageHide = () => {
      purgeAllPersonalBrowserStorage({ includeSession: false });
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [hasPendingLocalSync]);

  const runBackgroundSync = useCallback(
    async (
      fallbackPayload: any,
      removedDates: string[],
      version: number,
      showSavedOnSuccess = true,
      restoredShiftIds: string[] = [],
      notifyShiftToast = false
    ): Promise<boolean> => {
      const activeUser = auth.currentUser || user;
      if (!activeUser || !auth.currentUser || auth.currentUser.uid !== activeUser.uid) {
        return false;
      }
      const targetUid = activeUser.uid;
      const startEpoch = authSessionEpochRef.current;
      const isStillValid = () =>
        authSessionEpochRef.current === startEpoch &&
        auth.currentUser !== null &&
        auth.currentUser.uid === targetUid &&
        activeDataOwnerUidRef.current === targetUid;

      if (!isStillValid()) {
        return false;
      }

      removedDates.forEach((d) => {
        if (d) pendingRemovedDatesRef.current.add(d);
      });

      inFlightSyncCountRef.current += 1;
      let sentMutSeq = mutationSeqRef.current;
      let sentRestoredMapSnapshot: PendingRestoredMap = { ...pendingRestoredMapRef.current };

      const resolveLatestSnapshot = (): LatestSyncSnapshot => {
        sentMutSeq = mutationSeqRef.current;
        sentRestoredMapSnapshot = { ...pendingRestoredMapRef.current };

        const liveState = latestStateRef.current || fallbackPayload;
        const safeLogs = normalizeLogs(
          autoAssignWorkedHolidays(
            filterLogsWithTombstones(
              liveState.logs || {},
              tombstonesRef.current,
              null,
              deletedKeysRef.current,
              null
            )
          ),
          false
        );

        const combinedRemoved = Array.from(
          new Set<string>([
            ...removedDates,
            ...Array.from(pendingRemovedDatesRef.current),
            ...Array.from(knownCloudDatesRef.current).filter((d) => !(d in safeLogs)),
          ])
        );

        const combinedRestored = Array.from(
          new Set<string>([
            ...restoredShiftIds.filter((id) => {
              const delTomb = tombstonesRef.current[id];
              const delKeySeq = deletedKeySeqsRef.current[id];
              if (delTomb && typeof delTomb.seq === 'number' && delTomb.seq >= sentMutSeq) return false;
              if (typeof delKeySeq === 'number' && delKeySeq >= sentMutSeq) return false;
              return !delTomb && !(id in deletedKeysRef.current);
            }),
            ...Object.keys(sentRestoredMapSnapshot),
          ])
        );

        return {
          data: {
            ...liveState,
            logs: safeLogs,
            deletedShiftIds: buildCloudDeletedIdsMap(tombstonesRef.current),
            deletedShiftKeys: buildCloudDeletedKeysMap(deletedKeysRef.current, tombstonesRef.current),
          },
          removedLogDates: combinedRemoved,
          restoredShiftIds: combinedRestored,
        };
      };

      try {
        const initialSnap = resolveLatestSnapshot();
        const res = await syncToFirebase(
          initialSnap.data,
          true,
          initialSnap.removedLogDates,
          initialSnap.restoredShiftIds,
          notifyShiftToast,
          resolveLatestSnapshot
        );

        if (!isStillValid()) {
          return false;
        }

        if (res.ok) {
          // Sequence-aware merge: NEVER erase tombstones or deletedKeys recorded at seq > sentMutSeq!
          const mergedTombstones = mergeCloudTombstones(
            tombstonesRef.current,
            res.cloudDeletedIds,
            sentRestoredMapSnapshot
          );
          const prunedTombstones = confirmAndPruneTombstones(mergedTombstones, res.freshCloudLogs);
          tombstonesRef.current = prunedTombstones;
          saveToStorage('deletedShifts', prunedTombstones, { expectedUid: targetUid });

          const mergedDeletedKeys = mergeCloudDeletedKeys(
            deletedKeysRef.current,
            res.cloudDeletedKeys,
            sentRestoredMapSnapshot,
            deletedKeySeqsRef.current
          );
          const prunedDeletedKeys = pruneDeletedShiftKeys(mergedDeletedKeys, res.freshCloudLogs);
          deletedKeysRef.current = prunedDeletedKeys;
          saveToStorage('deletedShiftKeys', prunedDeletedKeys, { expectedUid: targetUid });

          // Clear synced restored entries ONLY up to sentMutSeq
          for (const [rk, rkSeq] of Object.entries(pendingRestoredMapRef.current)) {
            if (rkSeq <= sentMutSeq) {
              delete pendingRestoredMapRef.current[rk];
            }
          }
          saveToStorage('pendingRestoredIds', pendingRestoredMapRef.current, {
            expectedUid: targetUid,
          });

          const noNewerMutations =
            syncVersionRef.current === version && mutationSeqRef.current <= sentMutSeq;

          if (noNewerMutations) {
            pendingRemovedDatesRef.current.clear();
            knownCloudDatesRef.current = new Set(
              Object.keys(res.freshCloudLogs || latestStateRef.current.logs || {})
            );
            saveToStorage('pendingSync', 'false', { expectedUid: targetUid });
            markSessionHydrated(targetUid);
          }

          if (showSavedOnSuccess && noNewerMutations) {
            triggerSavedIndicator();
          }
          if (notifyShiftToast && noNewerMutations) {
            showToast('Changes Saved', 'success');
          }
          return true;
        }
        setShowSavedIndicator(false);
        if (notifyShiftToast && isStillValid()) {
          showToast('Sync failed: Unable to save changes to cloud.', 'error');
        }
        return false;
      } catch (err) {
        if (!isStillValid()) {
          return false;
        }
        setShowSavedIndicator(false);
        console.warn('Background cloud sync failed (queued in active session):', err);
        if (notifyShiftToast) {
          showToast(`Sync failed: ${extractFriendlySyncError(err)}`, 'error');
        }
        return false;
      } finally {
        if (authSessionEpochRef.current === startEpoch) {
          inFlightSyncCountRef.current = Math.max(0, inFlightSyncCountRef.current - 1);
        }
      }
    },
    [user, syncToFirebase, saveToStorage, markSessionHydrated, triggerSavedIndicator, showToast]
  );

  // Load helper for the active authenticated tab session (sessionStorage ONLY)
  const loadScopedData = useCallback(
    (uid: string | null) => {
      if (isInitializingAuth || typeof window === 'undefined') {
        return;
      }

      // Always keep localStorage 100% free of personal schedule/salary data
      purgeAllPersonalBrowserStorage({ includeSession: !uid });

      if (!uid) {
        activeDataOwnerUidRef.current = null;
        tombstonesRef.current = {};
        deletedKeysRef.current = {};
        deletedKeySeqsRef.current = {};
        pendingRestoredMapRef.current = {};
        pendingRemovedDatesRef.current.clear();
        knownCloudDatesRef.current.clear();
        const freshSettings = cloneDefaultSettings();
        const freshCardPrefs = cloneDefaultCardPrefs();
        latestStateRef.current = {
          logs: {},
          midCounts: {},
          fmlaCases: [],
          cardPrefs: freshCardPrefs,
          settings: freshSettings,
          lockedMonths: [],
        };
        setLogs({});
        setLogsHistory([]);
        setMidCounts({});
        setFmlaCases([]);
        setSettings(freshSettings);
        setLockedMonths([]);
        setCardPrefs(freshCardPrefs);
        return;
      }

      const activeAuthUid = auth.currentUser?.uid || user?.uid || null;
      if (activeAuthUid !== uid) {
        return;
      }
      activeDataOwnerUidRef.current = uid;

      // 0. Load Deleted Shift Tombstones & Pending Restored Map from tab sessionStorage
      let loadedTombstones: TombstoneMap = {};
      try {
        const storedTombstones = window.sessionStorage.getItem(getScopedKey('deletedShifts', uid));
        if (storedTombstones && storedTombstones !== 'undefined' && storedTombstones !== 'null') {
          const parsed = JSON.parse(storedTombstones);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            loadedTombstones = parsed;
          }
        }
      } catch {
        loadedTombstones = {};
      }
      tombstonesRef.current = loadedTombstones;

      let loadedDeletedKeys: DeletedKeyMap = {};
      try {
        const storedDeletedKeys = window.sessionStorage.getItem(getScopedKey('deletedShiftKeys', uid));
        if (storedDeletedKeys && storedDeletedKeys !== 'undefined' && storedDeletedKeys !== 'null') {
          const parsed = JSON.parse(storedDeletedKeys);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            loadedDeletedKeys = pruneDeletedShiftKeys(parsed, null);
          }
        }
      } catch {
        loadedDeletedKeys = {};
      }
      deletedKeysRef.current = loadedDeletedKeys;

      const loadedRestoredMap: PendingRestoredMap = {};
      try {
        const storedRestored = window.sessionStorage.getItem(getScopedKey('pendingRestoredIds', uid));
        if (storedRestored && storedRestored !== 'undefined' && storedRestored !== 'null') {
          const parsed = JSON.parse(storedRestored);
          if (Array.isArray(parsed)) {
            parsed.forEach((item) => {
              if (typeof item === 'string' && item.trim()) loadedRestoredMap[item.trim()] = 1;
            });
          } else if (parsed && typeof parsed === 'object') {
            for (const [k, v] of Object.entries(parsed)) {
              if (k.trim() && typeof v === 'number' && Number.isFinite(v)) {
                loadedRestoredMap[k.trim()] = v;
              }
            }
          }
        }
      } catch {}
      pendingRestoredMapRef.current = loadedRestoredMap;

      // 1. Logs (filtered against BOTH ID tombstones and content-key tombstones)
      let loadedLogs: LogsState = {};
      try {
        const storedLogs = window.sessionStorage.getItem(getScopedKey('logs', uid));
        if (storedLogs && storedLogs !== 'undefined' && storedLogs !== 'null') {
          const parsedLogs = JSON.parse(storedLogs);
          if (!hasCompletedLegacyIdMigration(uid) && hasEntriesMissingIds(parsedLogs)) {
            needsOneTimeLegacyIdSyncRef.current = true;
          }
          const filtered = filterLogsWithTombstones(
            parsedLogs,
            loadedTombstones,
            null,
            loadedDeletedKeys,
            null
          );
          loadedLogs = normalizeLogs(autoAssignWorkedHolidays(filtered), false);
          setLogs(loadedLogs);
          Object.keys(loadedLogs).forEach((d) => knownCloudDatesRef.current.add(d));
          if (auth.currentUser?.uid === uid) {
            window.sessionStorage.setItem(getScopedKey('logs', uid), JSON.stringify(loadedLogs));
          }
        } else {
          setLogs({});
        }
      } catch {
        setLogs({});
      }

      // 2. MidCounts
      let loadedMids: MidCountsState = {};
      try {
        const storedMids = window.sessionStorage.getItem(getScopedKey('mids', uid));
        if (storedMids && storedMids !== 'undefined' && storedMids !== 'null') {
          loadedMids = JSON.parse(storedMids);
          setMidCounts(loadedMids);
        } else {
          setMidCounts({});
        }
      } catch {
        setMidCounts({});
      }

      // 3. CardPrefs
      let loadedPrefs: CardPrefs = cloneDefaultCardPrefs();
      try {
        const storedPrefs = window.sessionStorage.getItem(getScopedKey('cardPrefs', uid));
        if (storedPrefs && storedPrefs !== 'undefined' && storedPrefs !== 'null') {
          loadedPrefs = JSON.parse(storedPrefs);
          setCardPrefs(loadedPrefs);
        } else {
          setCardPrefs(loadedPrefs);
        }
      } catch {
        setCardPrefs(cloneDefaultCardPrefs());
      }

      // 4. FmlaCases
      let loadedFmla: FmlaCase[] = [];
      try {
        const storedFmla = window.sessionStorage.getItem(getScopedKey('fmla', uid));
        if (storedFmla && storedFmla !== 'undefined' && storedFmla !== 'null') {
          loadedFmla = JSON.parse(storedFmla);
          setFmlaCases(loadedFmla);
        } else {
          setFmlaCases([]);
        }
      } catch {
        setFmlaCases([]);
      }

      // 5. LockedMonths
      let loadedLocked: string[] = [];
      try {
        const storedLockedMonths = window.sessionStorage.getItem(getScopedKey('lockedMonths', uid));
        if (storedLockedMonths && storedLockedMonths !== 'undefined' && storedLockedMonths !== 'null') {
          loadedLocked = JSON.parse(storedLockedMonths);
          setLockedMonths(loadedLocked);
        } else {
          setLockedMonths([]);
        }
      } catch {
        setLockedMonths([]);
      }

      // 6. Settings
      const loadedSettings = cloneDefaultSettings();
      try {
        const storedSettings = window.sessionStorage.getItem(getScopedKey('settings', uid));
        if (storedSettings && storedSettings !== 'undefined' && storedSettings !== 'null') {
          Object.assign(loadedSettings, JSON.parse(storedSettings));
        }
      } catch {}
      setSettings(loadedSettings);

      latestStateRef.current = {
        logs: loadedLogs,
        midCounts: loadedMids,
        fmlaCases: loadedFmla,
        cardPrefs: loadedPrefs,
        settings: loadedSettings,
        lockedMonths: loadedLocked,
      };
    },
    [isInitializingAuth, user, hasCompletedLegacyIdMigration]
  );

  // Sync state lifecycle across authentication state changes.
  // Waits until isInitializingAuth is false before reading any sessionStorage data.
  const currentUserUid = user?.uid || null;
  const prevUserUid = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (isInitializingAuth) {
      return;
    }

    if (prevUserUid.current === undefined) {
      prevUserUid.current = currentUserUid;
      loadScopedData(currentUserUid);
      return;
    }

    if (prevUserUid.current !== currentUserUid) {
      prevUserUid.current = currentUserUid;
      clearAllScheduleStateInMemory();
      purgeAllPersonalBrowserStorage({ includeSession: !currentUserUid });
      if (currentUserUid) {
        loadScopedData(currentUserUid);
      }
    }
  }, [isInitializingAuth, currentUserUid, loadScopedData, clearAllScheduleStateInMemory]);

  const pullFromCloud = useCallback(async () => {
    const activeUser = auth.currentUser || user;
    if (!activeUser || !auth.currentUser || auth.currentUser.uid !== activeUser.uid) {
      return false;
    }

    const targetUid = activeUser.uid;
    const startEpoch = authSessionEpochRef.current;
    const isStillValid = () =>
      authSessionEpochRef.current === startEpoch &&
      auth.currentUser !== null &&
      auth.currentUser.uid === targetUid &&
      activeDataOwnerUidRef.current === targetUid;

    if (!isStillValid()) return false;

    setCloudSyncState('syncing');

    const waitStart = Date.now();
    while (inFlightSyncCountRef.current > 0 && Date.now() - waitStart < 3500) {
      if (!isStillValid()) return false;
      await new Promise((r) => setTimeout(r, 100));
    }

    if (!isStillValid()) return false;

    const docRef = doc(db, 'users', targetUid);
    try {
      let data: any = null;

      try {
        const restData = await directRestPull(activeUser);
        if (!isStillValid()) return false;
        if (restData?.__notFound) {
          markSessionHydrated(targetUid);
          reportSyncSuccess();
          return false;
        }
        if (restData && typeof restData === 'object') {
          data = restData;
        }
      } catch (restErr: any) {
        if (!isStillValid()) return false;
        const msg = restErr instanceof Error ? restErr.message : String(restErr);
        if (msg.includes('HTTP 4')) {
          throw restErr;
        }
        const docSnap = await getDocFromServer(docRef);
        if (!isStillValid()) return false;
        if (!docSnap || !docSnap.exists()) {
          markSessionHydrated(targetUid);
          reportSyncSuccess();
          return false;
        }
        data = docSnap.data();
      }

      if (!isStillValid()) return false;

      if (data && typeof data === 'object') {
        const pullGuardSeq = mutationSeqRef.current;
        const cloudHadInvalidKeys =
          Boolean((data as any)?._hadInvalidCloudKeys) ||
          hasInvalidFirestoreKeys(data.logs) ||
          hasInvalidFirestoreKeys(data.midCounts) ||
          hasInvalidFirestoreKeys(data.deletedShiftIds) ||
          hasInvalidFirestoreKeys(data.deletedShiftKeys) ||
          hasInvalidFirestoreKeys(data.settings);

        const cloudMissingLegacyIds =
          !hasCompletedLegacyIdMigration(targetUid) && hasEntriesMissingIds(data.logs);
        if (cloudMissingLegacyIds) {
          markLegacyIdMigrationComplete(targetUid);
        }

        const sanitizedCloudDeletedIds =
          data.deletedShiftIds && typeof data.deletedShiftIds === 'object'
            ? sanitizeForFirestore(data.deletedShiftIds)
            : {};
        const sanitizedCloudDeletedKeys =
          data.deletedShiftKeys && typeof data.deletedShiftKeys === 'object'
            ? sanitizeForFirestore(data.deletedShiftKeys)
            : {};

        const rawCloudLogsSanitized = sanitizeForFirestore(data.logs) || {};
        const rawCloudLogsNormalized = normalizeLogs(rawCloudLogsSanitized, false);

        // If user performed a local edit while pull HTTP GET was in flight, abort overwriting local state
        if (mutationSeqRef.current !== pullGuardSeq) {
          return true;
        }

        const activeRestoredMap = pendingRestoredMapRef.current;
        const mergedTombstones = mergeCloudTombstones(
          tombstonesRef.current,
          sanitizedCloudDeletedIds,
          activeRestoredMap
        );
        const mergedDeletedKeys = mergeCloudDeletedKeys(
          deletedKeysRef.current,
          sanitizedCloudDeletedKeys,
          activeRestoredMap,
          deletedKeySeqsRef.current
        );

        const cloudHadStaleDeletedShifts = logsContainDeletedShift(
          rawCloudLogsNormalized,
          mergedTombstones,
          sanitizedCloudDeletedIds,
          mergedDeletedKeys,
          sanitizedCloudDeletedKeys
        );

        const filteredCloudLogs = filterLogsWithTombstones(
          rawCloudLogsNormalized,
          mergedTombstones,
          sanitizedCloudDeletedIds,
          mergedDeletedKeys,
          sanitizedCloudDeletedKeys
        );
        const finalCloudLogs = normalizeLogs(autoAssignWorkedHolidays(filteredCloudLogs), false);

        if (!isStillValid() || mutationSeqRef.current !== pullGuardSeq) return false;

        tombstonesRef.current = confirmAndPruneTombstones(mergedTombstones, rawCloudLogsNormalized);
        deletedKeysRef.current = pruneDeletedShiftKeys(mergedDeletedKeys, rawCloudLogsNormalized);
        saveToStorage('deletedShifts', tombstonesRef.current, { expectedUid: targetUid });
        saveToStorage('deletedShiftKeys', deletedKeysRef.current, { expectedUid: targetUid });

        knownCloudDatesRef.current = new Set(Object.keys(finalCloudLogs));

        const needsCloudCleanupPush =
          cloudHadStaleDeletedShifts || cloudHadInvalidKeys || cloudMissingLegacyIds;

        setLogs(finalCloudLogs);
        latestStateRef.current.logs = finalCloudLogs;
        saveToStorage('logs', finalCloudLogs, { expectedUid: targetUid });
        saveToStorage('pendingSync', needsCloudCleanupPush ? 'true' : 'false', {
          expectedUid: targetUid,
        });

        const cloudMids =
          data.midCounts && typeof data.midCounts === 'object'
            ? sanitizeForFirestore(data.midCounts) || {}
            : {};
        setMidCounts(cloudMids);
        latestStateRef.current.midCounts = cloudMids;
        saveToStorage('mids', cloudMids, { expectedUid: targetUid });

        if (Array.isArray(data.fmlaCases)) {
          const cleanFmla = sanitizeForFirestore(data.fmlaCases) || [];
          setFmlaCases(cleanFmla);
          latestStateRef.current.fmlaCases = cleanFmla;
          saveToStorage('fmla', cleanFmla, { expectedUid: targetUid });
        }
        if (data.cardPrefs && typeof data.cardPrefs === 'object') {
          const cleanPrefs = sanitizeForFirestore(data.cardPrefs) || cloneDefaultCardPrefs();
          setCardPrefs(cleanPrefs);
          latestStateRef.current.cardPrefs = cleanPrefs;
          saveToStorage('cardPrefs', cleanPrefs, { expectedUid: targetUid });
        }
        if (data.settings && typeof data.settings === 'object' && Object.keys(data.settings).length > 0) {
          const cleanSettings = sanitizeForFirestore(data.settings) || {};
          const merged = { ...defaultSettings, ...cleanSettings };
          setSettings(merged);
          latestStateRef.current.settings = merged;
          saveToStorage('settings', merged, { expectedUid: targetUid });
        }
        if (Array.isArray(data.lockedMonths)) {
          setLockedMonths(data.lockedMonths);
          latestStateRef.current.lockedMonths = data.lockedMonths;
          saveToStorage('lockedMonths', data.lockedMonths, { expectedUid: targetUid });
        }

        markSessionHydrated(targetUid);

        if (!isStillValid()) return false;
        reportSyncSuccess();

        if (needsCloudCleanupPush && isStillValid()) {
          const v = ++syncVersionRef.current;
          const removedDates = Object.keys(rawCloudLogsNormalized).filter((d) => !(d in finalCloudLogs));
          await runBackgroundSync(
            {
              ...latestStateRef.current,
              logs: finalCloudLogs,
            },
            removedDates,
            v,
            false,
            Object.keys(pendingRestoredMapRef.current),
            false
          );
        }

        return true;
      }

      if (!isStillValid()) return false;
      markSessionHydrated(targetUid);
      reportSyncSuccess();
      return false;
    } catch (e: any) {
      if (!isStillValid()) return false;
      setShowSavedIndicator(false);
      reportSyncError(e);
      throw e;
    }
  }, [
    user,
    db,
    saveToStorage,
    setCloudSyncState,
    reportSyncSuccess,
    reportSyncError,
    runBackgroundSync,
    hasCompletedLegacyIdMigration,
    markLegacyIdMigrationComplete,
    markSessionHydrated,
  ]);

  // Real-time Firestore listener + immediate initial cloud hydration on Google sign-in
  useEffect(() => {
    if (isInitializingAuth || !user) return;

    const targetUid = user.uid;
    const effectEpoch = authSessionEpochRef.current;
    let isSubscribed = true;
    let unsubscribe: (() => void) | null = null;

    const isActiveSession = () =>
      isSubscribed &&
      authSessionEpochRef.current === effectEpoch &&
      auth.currentUser !== null &&
      auth.currentUser.uid === targetUid &&
      activeDataOwnerUidRef.current === targetUid;

    const unconfirmedCount = Object.values(tombstonesRef.current).filter((t) => !t.cloudConfirmed).length;
    const shouldPushOneTimeIds =
      needsOneTimeLegacyIdSyncRef.current && !hasCompletedLegacyIdMigration(targetUid);

    if (
      isActiveSession() &&
      inFlightSyncCountRef.current === 0 &&
      (hasPendingLocalSync(targetUid) || unconfirmedCount > 0 || shouldPushOneTimeIds)
    ) {
      if (shouldPushOneTimeIds) {
        markLegacyIdMigrationComplete(targetUid);
      }
      const v = ++syncVersionRef.current;
      const filteredLocal = normalizeLogs(
        autoAssignWorkedHolidays(
          filterLogsWithTombstones(
            latestStateRef.current.logs,
            tombstonesRef.current,
            null,
            deletedKeysRef.current,
            null
          )
        ),
        false
      );
      const removed = Array.from(knownCloudDatesRef.current).filter((d) => !(d in filteredLocal));
      runBackgroundSync(
        {
          ...latestStateRef.current,
          logs: filteredLocal,
        },
        removed,
        v,
        false,
        Object.keys(pendingRestoredMapRef.current),
        false
      );
    } else if (isActiveSession() && !hasHydratedSessionData(targetUid)) {
      // Fresh tab login: immediately pull user's cloud schedule via fast REST GET so all shifts,
      // PTO, holidays, salary, and FMLA cases appear right away upon Google sign-in!
      pullFromCloud().catch((err) => {
        console.warn('Initial sign-in cloud pull warning (onSnapshot will retry):', err);
      });
    }

    const handleDocSnapshot = (docSnap: any) => {
      if (!isActiveSession()) {
        return;
      }

      if (docSnap.metadata?.hasPendingWrites || docSnap.metadata?.fromCache) {
        return;
      }

      if (!docSnap.exists()) {
        markSessionHydrated(targetUid);
        return;
      }

      const data = docSnap.data();
      const alreadyHydrated = hasHydratedSessionData(targetUid);
      const localMutationsActive =
        inFlightSyncCountRef.current > 0 ||
        hasPendingLocalSync(targetUid) ||
        Date.now() - isLocalMutationRef.current < 10000;

      // 1. Merge remote deletedShiftIds & deletedShiftKeys from other devices WITHOUT clobbering
      // any local tombstones or restores while a local mutation is in flight.
      const activeRestored = pendingRestoredMapRef.current;

      if (data.deletedShiftIds && typeof data.deletedShiftIds === 'object') {
        const merged = mergeCloudTombstones(
          tombstonesRef.current,
          data.deletedShiftIds,
          activeRestored
        );
        tombstonesRef.current =
          !localMutationsActive && data.logs && typeof data.logs === 'object'
            ? confirmAndPruneTombstones(merged, data.logs)
            : merged;
        saveToStorage('deletedShifts', tombstonesRef.current, { expectedUid: targetUid });
      }

      if (data.deletedShiftKeys && typeof data.deletedShiftKeys === 'object') {
        const mergedKeys = mergeCloudDeletedKeys(
          deletedKeysRef.current,
          data.deletedShiftKeys,
          activeRestored,
          deletedKeySeqsRef.current
        );
        deletedKeysRef.current =
          !localMutationsActive && data.logs && typeof data.logs === 'object'
            ? pruneDeletedShiftKeys(mergedKeys, data.logs)
            : mergedKeys;
        saveToStorage('deletedShiftKeys', deletedKeysRef.current, { expectedUid: targetUid });
      }

      // Remove any shifts deleted on another device (excluding locally restored shifts!)
      const remoteDeletedIdsOnly: Record<string, any> = {};
      if (data.deletedShiftIds && typeof data.deletedShiftIds === 'object') {
        for (const [k, v] of Object.entries(data.deletedShiftIds)) {
          if (!(k in activeRestored)) remoteDeletedIdsOnly[k] = v;
        }
      }
      const remoteDeletedKeysOnly: Record<string, any> = {};
      if (data.deletedShiftKeys && typeof data.deletedShiftKeys === 'object') {
        for (const [k, v] of Object.entries(data.deletedShiftKeys)) {
          if (!(k in activeRestored)) remoteDeletedKeysOnly[k] = v;
        }
      }

      const hasAnyDeletes =
        Object.keys(tombstonesRef.current).length > 0 ||
        Object.keys(deletedKeysRef.current).length > 0 ||
        Object.keys(remoteDeletedIdsOnly).length > 0 ||
        Object.keys(remoteDeletedKeysOnly).length > 0;

      if (hasAnyDeletes && alreadyHydrated) {
        if (!isActiveSession()) return;
        const currentLocalLogs = latestStateRef.current.logs || {};
        const filteredLocal = filterLogsWithTombstones(
          currentLocalLogs,
          tombstonesRef.current,
          remoteDeletedIdsOnly,
          deletedKeysRef.current,
          remoteDeletedKeysOnly
        );

        let beforeCount = 0;
        let afterCount = 0;
        Object.values(currentLocalLogs).forEach((arr) => {
          if (Array.isArray(arr)) beforeCount += arr.filter((e) => e.type !== 'HOL-W').length;
        });
        Object.values(filteredLocal).forEach((arr) => {
          if (Array.isArray(arr)) afterCount += arr.filter((e) => e.type !== 'HOL-W').length;
        });

        if (afterCount < beforeCount) {
          const nextLocalLogs = normalizeLogs(autoAssignWorkedHolidays(filteredLocal), false);
          latestStateRef.current.logs = nextLocalLogs;
          setLogs(nextLocalLogs);
          saveToStorage('logs', nextLocalLogs, { expectedUid: targetUid });
        }
      }

      // 2. Strict Snapshot Fence: NEVER overwrite local state when mutations are in-flight or pending
      if (!isActiveSession() || localMutationsActive || syncVersionRef.current > 0) {
        return;
      }

      if (data.logs !== undefined) {
        const cloudMissingIds =
          !hasCompletedLegacyIdMigration(targetUid) && hasEntriesMissingIds(data.logs);

        const filtered = normalizeLogs(
          autoAssignWorkedHolidays(
            filterLogsWithTombstones(
              data.logs,
              tombstonesRef.current,
              remoteDeletedIdsOnly,
              deletedKeysRef.current,
              remoteDeletedKeysOnly
            )
          ),
          false
        );
        Object.keys(filtered).forEach((d) => knownCloudDatesRef.current.add(d));

        if (!alreadyHydrated) {
          if (!isActiveSession()) return;
          setLogs(filtered);
          latestStateRef.current.logs = filtered;
          saveToStorage('logs', filtered, { expectedUid: targetUid });

          if (cloudMissingIds) {
            markLegacyIdMigrationComplete(targetUid);
            const v = ++syncVersionRef.current;
            runBackgroundSync(
              {
                ...latestStateRef.current,
                logs: filtered,
              },
              [],
              v,
              false,
              [],
              false
            );
          }
        } else if (cloudMissingIds) {
          markLegacyIdMigrationComplete(targetUid);
          const v = ++syncVersionRef.current;
          runBackgroundSync(
            {
              ...latestStateRef.current,
              logs: latestStateRef.current.logs,
            },
            [],
            v,
            false,
            [],
            false
          );
        }
      }

      if (!isActiveSession()) return;

      if (!alreadyHydrated) {
        if (data.midCounts !== undefined) {
          const cleanMids = sanitizeForFirestore(data.midCounts) || {};
          setMidCounts(cleanMids);
          latestStateRef.current.midCounts = cleanMids;
          saveToStorage('mids', cleanMids, { expectedUid: targetUid });
        }

        if (data.fmlaCases) {
          setFmlaCases(data.fmlaCases);
          latestStateRef.current.fmlaCases = data.fmlaCases;
          saveToStorage('fmla', data.fmlaCases, { expectedUid: targetUid });
        }

        if (data.cardPrefs) {
          setCardPrefs(data.cardPrefs);
          latestStateRef.current.cardPrefs = data.cardPrefs;
          saveToStorage('cardPrefs', data.cardPrefs, { expectedUid: targetUid });
        }

        if (data.settings && Object.keys(data.settings).length > 0) {
          const merged = { ...defaultSettings, ...sanitizeForFirestore(data.settings) };
          setSettings(merged);
          latestStateRef.current.settings = merged;
          saveToStorage('settings', merged, { expectedUid: targetUid });
        }

        if (data.lockedMonths) {
          setLockedMonths(data.lockedMonths);
          latestStateRef.current.lockedMonths = data.lockedMonths;
          saveToStorage('lockedMonths', data.lockedMonths, { expectedUid: targetUid });
        }

        markSessionHydrated(targetUid);
        reportSyncSuccess();
      }
    };

    const startSnapshotListener = async () => {
      try {
        await user.getIdToken(false);
      } catch (tokenErr) {
        console.warn('Initial token verification warning:', tokenErr);
      }

      if (!isActiveSession()) return;

      const docRef = doc(db, 'users', targetUid);
      unsubscribe = onSnapshot(docRef, handleDocSnapshot, async (error) => {
        if (!isActiveSession()) return;
        const msg = error instanceof Error ? error.message : String(error);
        const isPerm =
          msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient');

        if (isPerm) {
          try {
            await user.getIdToken(true);
            if (isActiveSession()) {
              if (unsubscribe) unsubscribe();
              unsubscribe = onSnapshot(docRef, handleDocSnapshot, (retryError) => {
                if (!isActiveSession()) return;
                reportSyncError(retryError);
                handleFirestoreError(retryError, OperationType.GET, `users/${targetUid}`);
              });
              activeSnapshotUnsubRef.current = unsubscribe;
              return;
            }
          } catch {
            // Token refresh failed
          }
        }
        if (!isActiveSession()) return;
        reportSyncError(error);
        handleFirestoreError(error, OperationType.GET, `users/${targetUid}`);
      });
      activeSnapshotUnsubRef.current = unsubscribe;
    };

    startSnapshotListener();

    return () => {
      isSubscribed = false;
      if (unsubscribe) {
        unsubscribe();
        if (activeSnapshotUnsubRef.current === unsubscribe) {
          activeSnapshotUnsubRef.current = null;
        }
      }
    };
  }, [
    isInitializingAuth,
    user,
    db,
    saveToStorage,
    hasPendingLocalSync,
    hasHydratedSessionData,
    markSessionHydrated,
    hasCompletedLegacyIdMigration,
    markLegacyIdMigrationComplete,
    runBackgroundSync,
    pullFromCloud,
    reportSyncSuccess,
    reportSyncError,
    handleFirestoreError,
    OperationType,
  ]);

  // Automatically flush queued pending local deletes/mutations when browser comes back online
  useEffect(() => {
    const handleOnline = () => {
      const activeUser = auth.currentUser || user;
      if (
        isInitializingAuth ||
        !activeUser ||
        !auth.currentUser ||
        auth.currentUser.uid !== activeUser.uid ||
        activeDataOwnerUidRef.current !== activeUser.uid ||
        inFlightSyncCountRef.current > 0
      ) {
        return;
      }

      const hasUnconfirmedTombstones = Object.values(tombstonesRef.current).some(
        (t) => !t.cloudConfirmed
      );
      if (hasPendingLocalSync(activeUser.uid) || hasUnconfirmedTombstones) {
        const v = ++syncVersionRef.current;
        const filteredLocal = normalizeLogs(
          autoAssignWorkedHolidays(
            filterLogsWithTombstones(
              latestStateRef.current.logs,
              tombstonesRef.current,
              null,
              deletedKeysRef.current,
              null
            )
          ),
          false
        );
        const removed = Array.from(knownCloudDatesRef.current).filter((d) => !(d in filteredLocal));
        runBackgroundSync(
          {
            ...latestStateRef.current,
            logs: filteredLocal,
          },
          removed,
          v,
          false,
          Object.keys(pendingRestoredMapRef.current),
          false
        );
      }
    };

    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [isInitializingAuth, user, hasPendingLocalSync, runBackgroundSync]);

  useEffect(() => {
    const headerThemeColors: Record<ThemeType, string> = {
      light: '#243C96',
      dark: '#0F172A',
      ocean: '#082F49',
      sunset: '#450A0A',
      forest: '#022C22',
    };
    const headerColor = headerThemeColors[theme] || '#243C96';
    document.documentElement.setAttribute('data-theme', theme);
    document.body.setAttribute('data-theme', theme);
    const metaThemeColor = document.querySelector('meta[name="theme-color"]');
    if (metaThemeColor) {
      metaThemeColor.setAttribute('content', headerColor);
    }
    try {
      localStorage.setItem('swa_theme', theme);
    } catch {}
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem('swa_isLocked', String(isLocked));
    } catch {}
  }, [isLocked]);

  const updateLogs = useCallback(
    (newLogs: LogsState, options?: UpdateLogsOptions) => {
      const saveOpts = getInteractiveSaveOptions();
      isLocalMutationRef.current = Date.now();
      const version = ++syncVersionRef.current;
      const mutSeq = ++mutationSeqRef.current;

      const normalizedWithFreshIds = normalizeLogs(newLogs, !options?.isRestore);
      let restoredShiftIds: string[] = [];

      if (options?.isRestore) {
        restoredShiftIds = collectShiftIdsAndKeys(normalizedWithFreshIds);
        const cleanedDeletes = removeItemsFromDeleteLists(
          restoredShiftIds,
          tombstonesRef.current,
          deletedKeysRef.current
        );
        tombstonesRef.current = cleanedDeletes.updatedTombstones;
        deletedKeysRef.current = cleanedDeletes.updatedDeletedKeys;
        restoredShiftIds.forEach((item) => {
          delete deletedKeySeqsRef.current[item];
          pendingRestoredMapRef.current[item] = mutSeq;
        });
      } else {
        const newlyAdded = collectNewlyAddedIdsAndKeys(
          latestStateRef.current.logs,
          normalizedWithFreshIds
        );
        const explicitReAdded = Array.isArray(options?.reAddedKeys) ? options!.reAddedKeys! : [];
        const combinedReAdded = Array.from(new Set([...newlyAdded, ...explicitReAdded]));

        let workingTombstones = tombstonesRef.current;
        let workingDeletedKeys = deletedKeysRef.current;

        if (combinedReAdded.length > 0) {
          const cleaned = removeItemsFromDeleteLists(
            combinedReAdded,
            workingTombstones,
            workingDeletedKeys
          );
          workingTombstones = cleaned.updatedTombstones;
          workingDeletedKeys = cleaned.updatedDeletedKeys;
          combinedReAdded.forEach((item) => {
            delete deletedKeySeqsRef.current[item];
            pendingRestoredMapRef.current[item] = mutSeq;
          });
          restoredShiftIds = combinedReAdded;
        }

        const {
          updatedTombstones,
          updatedDeletedKeys,
          newlyDeletedIds,
          newlyDeletedKeys,
        } = recordDeletedShifts(
          latestStateRef.current.logs,
          normalizedWithFreshIds,
          workingTombstones,
          workingDeletedKeys,
          mutSeq
        );
        tombstonesRef.current = updatedTombstones;
        deletedKeysRef.current = updatedDeletedKeys;

        newlyDeletedIds.forEach((id) => {
          delete pendingRestoredMapRef.current[id];
        });
        newlyDeletedKeys.forEach((k) => {
          deletedKeySeqsRef.current[k] = mutSeq;
          delete pendingRestoredMapRef.current[k];
        });
      }

      saveToStorage('deletedShifts', tombstonesRef.current, saveOpts);
      saveToStorage('deletedShiftKeys', deletedKeysRef.current, saveOpts);
      saveToStorage('pendingRestoredIds', pendingRestoredMapRef.current, saveOpts);

      const filteredLogs = filterLogsWithTombstones(
        normalizedWithFreshIds,
        tombstonesRef.current,
        null,
        deletedKeysRef.current,
        null
      );
      const processedLogs = normalizeLogs(autoAssignWorkedHolidays(filteredLogs), false);

      const prevDates = new Set([
        ...Object.keys(latestStateRef.current.logs || {}),
        ...Array.from(knownCloudDatesRef.current),
      ]);
      const removedDates = Array.from(prevDates).filter((d) => !(d in processedLogs));
      removedDates.forEach((d) => pendingRemovedDatesRef.current.add(d));
      Object.keys(processedLogs).forEach((d) => pendingRemovedDatesRef.current.delete(d));

      const snapshotForUndo = latestStateRef.current.logs;
      setLogsHistory((hist) => {
        const newHist = [...hist, snapshotForUndo];
        return newHist.slice(-20);
      });

      setLogs(processedLogs);
      latestStateRef.current.logs = processedLogs;
      saveToStorage('pendingSync', 'true', saveOpts);
      saveToStorage('logs', processedLogs, saveOpts);
      if (saveOpts.expectedUid) {
        markSessionHydrated(saveOpts.expectedUid);
      }

      if (auth.currentUser) {
        runBackgroundSync(
          {
            ...latestStateRef.current,
            logs: processedLogs,
          },
          removedDates,
          version,
          true,
          restoredShiftIds,
          true
        );
      } else {
        triggerSavedIndicator();
        showToast('Changes Saved (Temporary Session)', 'info');
      }
    },
    [
      getInteractiveSaveOptions,
      saveToStorage,
      markSessionHydrated,
      triggerSavedIndicator,
      runBackgroundSync,
      showToast,
    ]
  );

  const undoLogs = useCallback(() => {
    if (logsHistory.length === 0) return;
    const saveOpts = getInteractiveSaveOptions();
    isLocalMutationRef.current = Date.now();
    const version = ++syncVersionRef.current;
    const mutSeq = ++mutationSeqRef.current;
    const rawPrevious = cleanLogsObject(logsHistory[logsHistory.length - 1]);

    const restoredShiftIds = collectShiftIdsAndKeys(rawPrevious);
    const cleanedAfterRestore = removeItemsFromDeleteLists(
      restoredShiftIds,
      tombstonesRef.current,
      deletedKeysRef.current
    );
    restoredShiftIds.forEach((item) => {
      delete deletedKeySeqsRef.current[item];
      pendingRestoredMapRef.current[item] = mutSeq;
    });

    const {
      updatedTombstones,
      updatedDeletedKeys,
      newlyDeletedIds,
      newlyDeletedKeys,
    } = recordDeletedShifts(
      latestStateRef.current.logs,
      rawPrevious,
      cleanedAfterRestore.updatedTombstones,
      cleanedAfterRestore.updatedDeletedKeys,
      mutSeq
    );

    newlyDeletedIds.forEach((id) => {
      delete pendingRestoredMapRef.current[id];
    });
    newlyDeletedKeys.forEach((k) => {
      deletedKeySeqsRef.current[k] = mutSeq;
      delete pendingRestoredMapRef.current[k];
    });

    tombstonesRef.current = updatedTombstones;
    deletedKeysRef.current = updatedDeletedKeys;
    saveToStorage('deletedShifts', tombstonesRef.current, saveOpts);
    saveToStorage('deletedShiftKeys', deletedKeysRef.current, saveOpts);
    saveToStorage('pendingRestoredIds', pendingRestoredMapRef.current, saveOpts);

    const previous = normalizeLogs(
      autoAssignWorkedHolidays(
        filterLogsWithTombstones(
          rawPrevious,
          tombstonesRef.current,
          null,
          deletedKeysRef.current,
          null
        )
      ),
      false
    );

    const prevDates = new Set([
      ...Object.keys(latestStateRef.current.logs || {}),
      ...Array.from(knownCloudDatesRef.current),
    ]);
    const removedDates = Array.from(prevDates).filter((d) => !(d in previous));
    removedDates.forEach((d) => pendingRemovedDatesRef.current.add(d));
    Object.keys(previous).forEach((d) => pendingRemovedDatesRef.current.delete(d));

    setLogs(previous);
    latestStateRef.current.logs = previous;
    setLogsHistory((hist) => hist.slice(0, -1));
    saveToStorage('pendingSync', 'true', saveOpts);
    saveToStorage('logs', previous, saveOpts);
    if (auth.currentUser) {
      runBackgroundSync(
        {
          ...latestStateRef.current,
          logs: previous,
        },
        removedDates,
        version,
        true,
        restoredShiftIds,
        true
      );
    } else {
      triggerSavedIndicator();
      showToast('Changes Saved (Temporary Session)', 'info');
    }
  }, [
    logsHistory,
    getInteractiveSaveOptions,
    saveToStorage,
    triggerSavedIndicator,
    runBackgroundSync,
    showToast,
  ]);

  const updateMidCounts = useCallback(
    (newMids: MidCountsState) => {
      const saveOpts = getInteractiveSaveOptions();
      isLocalMutationRef.current = Date.now();
      const version = ++syncVersionRef.current;
      ++mutationSeqRef.current;
      setMidCounts(newMids);
      latestStateRef.current.midCounts = newMids;
      saveToStorage('pendingSync', 'true', saveOpts);
      saveToStorage('mids', newMids, saveOpts);
      if (auth.currentUser) {
        runBackgroundSync({ ...latestStateRef.current, midCounts: newMids }, [], version, true);
      } else {
        triggerSavedIndicator();
      }
    },
    [getInteractiveSaveOptions, saveToStorage, triggerSavedIndicator, runBackgroundSync]
  );

  const updateFmlaCases = useCallback(
    (newCases: FmlaCase[]) => {
      const saveOpts = getInteractiveSaveOptions();
      isLocalMutationRef.current = Date.now();
      const version = ++syncVersionRef.current;
      ++mutationSeqRef.current;
      setFmlaCases(newCases);
      latestStateRef.current.fmlaCases = newCases;
      saveToStorage('pendingSync', 'true', saveOpts);
      saveToStorage('fmla', newCases, saveOpts);
      if (auth.currentUser) {
        runBackgroundSync({ ...latestStateRef.current, fmlaCases: newCases }, [], version, true);
      } else {
        triggerSavedIndicator();
      }
    },
    [getInteractiveSaveOptions, saveToStorage, triggerSavedIndicator, runBackgroundSync]
  );

  const updateSettings = useCallback(
    (
      newSettings: Partial<Settings>,
      options?: boolean | { silentIndicator?: boolean; localOnly?: boolean }
    ) => {
      const saveOpts = getInteractiveSaveOptions();
      const silentIndicator =
        typeof options === 'boolean' ? options : Boolean(options?.silentIndicator);
      const localOnly = typeof options === 'object' ? Boolean(options?.localOnly) : false;

      const updated = { ...latestStateRef.current.settings, ...newSettings };
      setSettings(updated);
      latestStateRef.current.settings = updated;
      saveToStorage('settings', updated, saveOpts);

      if (localOnly) {
        return;
      }

      isLocalMutationRef.current = Date.now();
      const version = ++syncVersionRef.current;
      ++mutationSeqRef.current;
      saveToStorage('pendingSync', 'true', saveOpts);
      if (auth.currentUser) {
        runBackgroundSync(
          { ...latestStateRef.current, settings: updated },
          [],
          version,
          !silentIndicator
        );
      } else if (!silentIndicator) {
        triggerSavedIndicator();
      }
    },
    [getInteractiveSaveOptions, saveToStorage, triggerSavedIndicator, runBackgroundSync]
  );

  const overwriteSettings = useCallback(
    (allSettings: Settings) => {
      if (!allSettings || typeof allSettings !== 'object') return;
      const saveOpts = getInteractiveSaveOptions();
      isLocalMutationRef.current = Date.now();
      const version = ++syncVersionRef.current;
      ++mutationSeqRef.current;
      const mergedSettings = { ...defaultSettings, ...allSettings };
      setSettings(mergedSettings);
      latestStateRef.current.settings = mergedSettings;
      saveToStorage('pendingSync', 'true', saveOpts);
      saveToStorage('settings', mergedSettings, saveOpts);
      if (auth.currentUser) {
        runBackgroundSync(
          { ...latestStateRef.current, settings: mergedSettings },
          [],
          version,
          true
        );
      } else {
        triggerSavedIndicator();
      }
    },
    [getInteractiveSaveOptions, saveToStorage, triggerSavedIndicator, runBackgroundSync]
  );

  const updateCardPrefs = useCallback(
    (newPrefs: CardPrefs) => {
      const saveOpts = getInteractiveSaveOptions();
      isLocalMutationRef.current = Date.now();
      const version = ++syncVersionRef.current;
      ++mutationSeqRef.current;
      setCardPrefs(newPrefs);
      latestStateRef.current.cardPrefs = newPrefs;
      saveToStorage('pendingSync', 'true', saveOpts);
      saveToStorage('cardPrefs', newPrefs, saveOpts);
      if (auth.currentUser) {
        runBackgroundSync({ ...latestStateRef.current, cardPrefs: newPrefs }, [], version, true);
      } else {
        triggerSavedIndicator();
      }
    },
    [getInteractiveSaveOptions, saveToStorage, triggerSavedIndicator, runBackgroundSync]
  );

  const toggleTheme = (newTheme?: ThemeType) => {
    if (newTheme) {
      setTheme(newTheme);
    } else {
      setTheme((prev) => {
        const currentIdx = themes.indexOf(prev);
        const nextIdx = (currentIdx + 1) % themes.length;
        return themes[nextIdx];
      });
    }
  };

  const clearLogs = useCallback(async () => {
    const saveOpts = getInteractiveSaveOptions();
    isLocalMutationRef.current = Date.now();
    const version = ++syncVersionRef.current;
    const mutSeq = ++mutationSeqRef.current;

    const {
      updatedTombstones,
      updatedDeletedKeys,
      newlyDeletedIds,
      newlyDeletedKeys,
    } = recordDeletedShifts(
      latestStateRef.current.logs,
      {},
      tombstonesRef.current,
      deletedKeysRef.current,
      mutSeq
    );
    tombstonesRef.current = updatedTombstones;
    deletedKeysRef.current = updatedDeletedKeys;
    newlyDeletedIds.forEach((id) => {
      delete pendingRestoredMapRef.current[id];
    });
    newlyDeletedKeys.forEach((k) => {
      deletedKeySeqsRef.current[k] = mutSeq;
      delete pendingRestoredMapRef.current[k];
    });
    saveToStorage('deletedShifts', tombstonesRef.current, saveOpts);
    saveToStorage('deletedShiftKeys', deletedKeysRef.current, saveOpts);
    saveToStorage('pendingRestoredIds', pendingRestoredMapRef.current, saveOpts);

    const removedDates = Array.from(
      new Set([
        ...Object.keys(latestStateRef.current.logs || {}),
        ...Array.from(knownCloudDatesRef.current),
      ])
    );
    removedDates.forEach((d) => pendingRemovedDatesRef.current.add(d));
    knownCloudDatesRef.current.clear();

    setLogs({});
    setMidCounts({});
    latestStateRef.current.logs = {};
    latestStateRef.current.midCounts = {};
    saveToStorage('pendingSync', 'true', saveOpts);
    saveToStorage('logs', {}, saveOpts);
    saveToStorage('mids', {}, saveOpts);

    if (auth.currentUser) {
      await runBackgroundSync(
        {
          ...latestStateRef.current,
          logs: {},
          midCounts: {},
        },
        removedDates,
        version,
        true,
        [],
        true
      );
    } else {
      triggerSavedIndicator();
      showToast('Changes Saved (Temporary Session)', 'info');
    }
  }, [getInteractiveSaveOptions, saveToStorage, runBackgroundSync, triggerSavedIndicator, showToast]);

  // Navigation strictly changes view state only — NEVER calls setLogs, pullFromCloud, or syncToFirebase
  const changeMonth = (n: number) => {
    setDirection(n);
    let m = viewMonth + n;
    let y = viewYear;
    if (m > 11) {
      m = 0;
      y++;
    }
    if (m < 0) {
      m = 11;
      y--;
    }
    setViewMonth(m);
    setViewYear(y);
  };

  const changeYear = (n: number) => {
    setDirection(n);
    setViewYear(viewYear + n);
  };

  const updateLockedMonths = useCallback(
    (nextLockedMonths: string[]) => {
      const saveOpts = getInteractiveSaveOptions();
      const cleaned = Array.isArray(nextLockedMonths) ? nextLockedMonths : [];
      isLocalMutationRef.current = Date.now();
      const version = ++syncVersionRef.current;
      ++mutationSeqRef.current;
      setLockedMonths(cleaned);
      latestStateRef.current.lockedMonths = cleaned;
      saveToStorage('pendingSync', 'true', saveOpts);
      saveToStorage('lockedMonths', cleaned, saveOpts);
      if (auth.currentUser) {
        runBackgroundSync({ ...latestStateRef.current, lockedMonths: cleaned }, [], version, true);
      } else {
        triggerSavedIndicator();
      }
    },
    [getInteractiveSaveOptions, saveToStorage, triggerSavedIndicator, runBackgroundSync]
  );

  const toggleLockMonth = useCallback(
    (year: number, month: number) => {
      const key = `${year}-${String(month + 1).padStart(2, '0')}`;
      const prev = latestStateRef.current.lockedMonths || [];
      const updated = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
      updateLockedMonths(updated);
    },
    [updateLockedMonths]
  );

  const forceSyncToCloud = useCallback(async () => {
    const activeUser = auth.currentUser || user;
    if (!activeUser || !auth.currentUser || auth.currentUser.uid !== activeUser.uid) {
      return false;
    }
    const targetUid = activeUser.uid;
    const startEpoch = authSessionEpochRef.current;
    const isStillValid = () =>
      authSessionEpochRef.current === startEpoch &&
      auth.currentUser !== null &&
      auth.currentUser.uid === targetUid &&
      activeDataOwnerUidRef.current === targetUid;

    if (!isStillValid()) return false;

    isLocalMutationRef.current = Date.now();
    const version = ++syncVersionRef.current;
    let sentMutSeq = mutationSeqRef.current;
    let sentRestoredMapSnapshot: PendingRestoredMap = { ...pendingRestoredMapRef.current };
    inFlightSyncCountRef.current += 1;

    try {
      const resolveLatestSnapshot = (): LatestSyncSnapshot => {
        sentMutSeq = mutationSeqRef.current;
        sentRestoredMapSnapshot = { ...pendingRestoredMapRef.current };
        const filteredLocal = filterLogsWithTombstones(
          latestStateRef.current.logs,
          tombstonesRef.current,
          null,
          deletedKeysRef.current,
          null
        );
        const cleanedLogs = normalizeLogs(autoAssignWorkedHolidays(filteredLocal), false);
        const removedDates = Array.from(
          new Set<string>([
            ...Array.from(pendingRemovedDatesRef.current),
            ...Array.from(knownCloudDatesRef.current).filter((d) => !(d in cleanedLogs)),
          ])
        );

        return {
          data: {
            logs: cleanedLogs,
            deletedShiftIds: buildCloudDeletedIdsMap(tombstonesRef.current),
            deletedShiftKeys: buildCloudDeletedKeysMap(deletedKeysRef.current, tombstonesRef.current),
            midCounts: latestStateRef.current.midCounts || {},
            fmlaCases: latestStateRef.current.fmlaCases || [],
            cardPrefs: latestStateRef.current.cardPrefs || cloneDefaultCardPrefs(),
            settings: latestStateRef.current.settings || cloneDefaultSettings(),
            lockedMonths: latestStateRef.current.lockedMonths || [],
          },
          removedLogDates: removedDates,
          restoredShiftIds: Object.keys(sentRestoredMapSnapshot),
        };
      };

      const initialSnap = resolveLatestSnapshot();
      setLogs(initialSnap.data.logs);
      latestStateRef.current.logs = initialSnap.data.logs;
      saveToStorage('logs', initialSnap.data.logs, { expectedUid: targetUid });

      const res = await syncToFirebase(
        initialSnap.data,
        true,
        initialSnap.removedLogDates,
        initialSnap.restoredShiftIds,
        false,
        resolveLatestSnapshot
      );
      if (!isStillValid()) {
        return false;
      }

      if (res.ok) {
        const mergedTombstones = mergeCloudTombstones(
          tombstonesRef.current,
          res.cloudDeletedIds,
          sentRestoredMapSnapshot
        );
        const prunedTombstones = confirmAndPruneTombstones(mergedTombstones, res.freshCloudLogs);
        tombstonesRef.current = prunedTombstones;
        saveToStorage('deletedShifts', prunedTombstones, { expectedUid: targetUid });

        const mergedDeletedKeys = mergeCloudDeletedKeys(
          deletedKeysRef.current,
          res.cloudDeletedKeys,
          sentRestoredMapSnapshot,
          deletedKeySeqsRef.current
        );
        const prunedDeletedKeys = pruneDeletedShiftKeys(mergedDeletedKeys, res.freshCloudLogs);
        deletedKeysRef.current = prunedDeletedKeys;
        saveToStorage('deletedShiftKeys', prunedDeletedKeys, { expectedUid: targetUid });

        for (const [rk, rkSeq] of Object.entries(pendingRestoredMapRef.current)) {
          if (rkSeq <= sentMutSeq) {
            delete pendingRestoredMapRef.current[rk];
          }
        }
        saveToStorage('pendingRestoredIds', pendingRestoredMapRef.current, {
          expectedUid: targetUid,
        });

        knownCloudDatesRef.current = new Set(
          Object.keys(res.freshCloudLogs || latestStateRef.current.logs || {})
        );
        if (syncVersionRef.current === version && mutationSeqRef.current <= sentMutSeq) {
          pendingRemovedDatesRef.current.clear();
          saveToStorage('pendingSync', 'false', { expectedUid: targetUid });
          markSessionHydrated(targetUid);
        }
        triggerSavedIndicator();
        return true;
      }
      setShowSavedIndicator(false);
      return false;
    } catch (e) {
      if (!isStillValid()) return false;
      setShowSavedIndicator(false);
      console.warn('Force sync to cloud failed:', e);
      throw e;
    } finally {
      if (authSessionEpochRef.current === startEpoch) {
        inFlightSyncCountRef.current = Math.max(0, inFlightSyncCountRef.current - 1);
      }
    }
  }, [user, syncToFirebase, saveToStorage, markSessionHydrated, triggerSavedIndicator]);

  const logout = useCallback(async () => {
    // 1. If online and a recent delete/edit is still syncing or pending, flush it first (up to 3s)
    // so clicking "Delete" then immediately "Sign Out" still commits the delete to Firestore!
    const currentUid = auth.currentUser?.uid || null;
    if (
      currentUid &&
      typeof navigator !== 'undefined' &&
      navigator.onLine !== false &&
      (inFlightSyncCountRef.current > 0 || hasPendingLocalSync(currentUid))
    ) {
      try {
        if (inFlightSyncCountRef.current > 0) {
          const waitStart = Date.now();
          while (inFlightSyncCountRef.current > 0 && Date.now() - waitStart < 3000) {
            await new Promise((r) => setTimeout(r, 80));
          }
        } else {
          await forceSyncToCloud().catch(() => {});
        }
      } catch {}
    }

    // 2. Immediately tear down listeners, bump epoch, wipe memory, wipe sessionStorage & localStorage
    prevUserUid.current = null;
    clearAllScheduleStateInMemory();
    purgeAllPersonalBrowserStorage({ includeSession: true });
    purgePersistentFirebaseCaches({ clearSessionAuthKeys: true });

    try {
      await firebaseLogout();
    } finally {
      purgeAllPersonalBrowserStorage({ includeSession: true });
      purgePersistentFirebaseCaches({ clearSessionAuthKeys: true });
    }
  }, [firebaseLogout, clearAllScheduleStateInMemory, hasPendingLocalSync, forceSyncToCloud]);

  return {
    user,
    login,
    logout,
    isInitializingAuth,
    cloudSyncState,
    cloudSyncError,
    logs,
    updateLogs,
    undoLogs,
    logsHistory,
    midCounts,
    updateMidCounts,
    fmlaCases,
    updateFmlaCases,
    settings,
    updateSettings,
    overwriteSettings,
    cardPrefs,
    updateCardPrefs,
    theme,
    toggleTheme,
    setTheme,
    viewMonth,
    setViewMonth,
    viewYear,
    setViewYear,
    isYearView,
    setIsYearView,
    direction,
    setDirection,
    changeMonth,
    changeYear,
    clearLogs,
    isLocked,
    setIsLocked,
    lockedMonths,
    toggleLockMonth,
    setLockedMonths,
    updateLockedMonths,
    showSavedIndicator,
    syncToGoogleSheets,
    googleAccessToken,
    forceSyncToCloud,
    pullFromCloud,
  };
};
