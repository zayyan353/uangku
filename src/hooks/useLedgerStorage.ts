/** Fresh minimum reconstruction; no persistence writes occur in effects. */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { makeDemoData, readStored, STORAGE_KEY } from '../lib/storage';
import { LedgerPersistenceController, type CandidateOptions, type PersistencePorts, type PersistenceStatus } from '../lib/persistence';
import { acknowledgeSetAsideJournals, browserLocks, finishInterruptedRestore, PROFILE_CHANGED, RESTORE_JOURNAL, restorePending, SET_ASIDE_JOURNAL, unseenSetAsideJournals } from '../lib/fullRestoreStorage';
import type { StoredData } from '../lib/storage';

function readLedger() {
  const stored = readStored();
  if (stored.newerVersion) return stored;
  try {
    if (localStorage.getItem(RESTORE_JOURNAL) !== null) {
      return { ...stored, data: makeDemoData(), blocked: true, error: restorePending };
    }
  } catch { /* readStored supplies the protected state for inaccessible storage. */ }
  return stored;
}
function browserStorage() { try { return globalThis.localStorage; } catch { return undefined; } }
function browserPorts(): PersistencePorts {
  return {
    read: readLedger,
    storage: browserStorage,
    locks: browserLocks,
    profileChanged: () => window.dispatchEvent(new Event(PROFILE_CHANGED)),
  };
}

export const PERSISTENCE_LABELS: Record<PersistenceStatus, string> = {
  unsaved: 'Belum tersimpan', saving: 'Sedang menyimpan…', saved: 'Tersimpan di browser',
  failed: 'Belum tersimpan · penyimpanan gagal', conflict: 'Belum tersimpan · konflik perubahan',
  unsupported: 'Penyimpanan aman tidak didukung', blocked: 'Data lama dilindungi · pemulihan diperlukan',
};

export function useLedgerStorage() {
  const [controller] = useState(() => new LedgerPersistenceController(readLedger(), browserPorts()));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  // MW-104: unreadable restore journals that were set aside and not yet acknowledged.
  const [setAsideJournals, setSetAsideJournals] = useState(() => unseenSetAsideJournals(browserStorage()));
  useEffect(() => {
    let active = true;
    async function refresh() {
      try { await finishInterruptedRestore(localStorage, browserLocks()); }
      catch { /* Keep interrupted records protected; retry on focus or the next change. */ }
      if (!active) return;
      controller.checkRemote();
      setSetAsideJournals(unseenSetAsideJournals(browserStorage()));
    }
    function storageChanged(event: StorageEvent) {
      if (event.key === null || event.key === STORAGE_KEY || event.key === RESTORE_JOURNAL ||
          event.key.startsWith(SET_ASIDE_JOURNAL)) void refresh();
    }
    function beforeUnload(event: BeforeUnloadEvent) {
      const current = controller.getSnapshot();
      if (!current.dirty && !current.pending) return;
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('storage', storageChanged);
    window.addEventListener('focus', refresh);
    window.addEventListener(PROFILE_CHANGED, refresh);
    window.addEventListener('beforeunload', beforeUnload);
    void refresh();
    return () => {
      active = false;
      window.removeEventListener('storage', storageChanged);
      window.removeEventListener('focus', refresh);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      window.removeEventListener('beforeunload', beforeUnload);
    };
  }, [controller]);
  return {
    ...state,
    label: PERSISTENCE_LABELS[state.status],
    setCandidate: (next: StoredData, message?: string, options?: CandidateOptions) => controller.setCandidate(next, message, options),
    recoveryText: controller.recoveryText,
    exportFullBackup: controller.exportFullBackup,
    retry: controller.retry,
    restorePrevious: controller.restorePrevious,
    reloadLatest: controller.reloadLatest,
    setAsideJournals,
    /** Hides the notice now. Once the mark is stored the count is read again, so a refresh in between cannot bring it back. */
    acknowledgeSetAsideJournals: () => {
      setSetAsideJournals(0);
      const storage = browserStorage();
      if (storage) void acknowledgeSetAsideJournals(storage, browserLocks()).then(stored => {
        if (stored) setSetAsideJournals(unseenSetAsideJournals(browserStorage()));
      });
    },
  };
}
