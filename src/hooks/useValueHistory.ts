import { useEffect, useState } from 'react';
import { BACKUP_EXTRAS_SAVED, browserLocks, finishInterruptedRestore, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { saveValueHistory } from '../lib/valueHistoryStore';
import { VALUE_HISTORY_KEY, parseStoredValueHistory, type ValueHistoryEntry } from '../lib/valueHistory';

/** Same-tab signal: every card that reads the value history reloads it after a save. */
const HISTORY_SAVED = 'uangku:value-history-saved';
const unreadableHistory = 'Riwayat nilai tersimpan tidak dapat dibaca. Riwayatnya dikunci agar isi lama tidak tertimpa.';

function load(): { raw: string | null; entries: ValueHistoryEntry[]; error: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(VALUE_HISTORY_KEY);
    return { raw, entries: parseStoredValueHistory(raw), error: '' };
  } catch { return { raw, entries: [], error: unreadableHistory }; }
}

/** MW-184b: the monthly history of the values outside the ledger, under its own key. Saving is refused while the stored text is unreadable. */
export function useValueHistory() {
  const [snapshot, setSnapshot] = useState(load);
  useEffect(() => {
    const refresh = () => setSnapshot(load());
    const changed = (event: StorageEvent) => { if (event.key === VALUE_HISTORY_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    window.addEventListener(HISTORY_SAVED, refresh);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      window.removeEventListener(HISTORY_SAVED, refresh);
    };
  }, []);
  /** Resolves once the list is stored; rejects with a message, leaving storage as it was. */
  async function save(next: readonly ValueHistoryEntry[]): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    try {
      const locks = browserLocks();
      await finishInterruptedRestore(localStorage, locks);
      const saved = await saveValueHistory(localStorage, locks, next, snapshot.raw);
      setSnapshot({ ...saved, error: '' });
      window.dispatchEvent(new Event(HISTORY_SAVED));
      // The automatic backup file rewrites itself, as it does after the other values in the full backup.
      window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
    } catch (error) {
      setSnapshot(load());
      throw error;
    }
  }
  return { ...snapshot, save };
}
