import { useEffect, useState } from 'react';
import { BACKUP_EXTRAS_SAVED, browserLocks, finishInterruptedRestore, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { saveFriendSplits } from '../lib/friendSplitStore';
import { FRIEND_SPLITS_KEY, parseStoredFriendSplits, type SplitBill } from '../lib/friendSplits';

/** Same-tab signal: every card that reads the shared bills reloads them after a save. */
const SPLITS_SAVED = 'uangku:friend-splits-saved';
const unreadableSplits = 'Patungan tersimpan tidak dapat dibaca. Daftarnya dikunci agar isi lama tidak tertimpa.';

function load(): { raw: string | null; bills: SplitBill[]; error: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(FRIEND_SPLITS_KEY);
    return { raw, bills: parseStoredFriendSplits(raw), error: '' };
  } catch { return { raw, bills: [], error: unreadableSplits }; }
}

/** MW-196a: the shared bills under their own key, outside the ledger. Saving is refused while the stored text is unreadable. */
export function useFriendSplits() {
  const [snapshot, setSnapshot] = useState(load);
  useEffect(() => {
    const refresh = () => setSnapshot(load());
    const changed = (event: StorageEvent) => { if (event.key === FRIEND_SPLITS_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    window.addEventListener(SPLITS_SAVED, refresh);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      window.removeEventListener(SPLITS_SAVED, refresh);
    };
  }, []);
  /** Resolves once the list is stored; rejects with a message for the card, leaving storage as it was. */
  async function save(next: readonly SplitBill[]): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    try {
      const locks = browserLocks();
      await finishInterruptedRestore(localStorage, locks);
      const saved = await saveFriendSplits(localStorage, locks, next, snapshot.raw);
      setSnapshot({ ...saved, error: '' });
      window.dispatchEvent(new Event(SPLITS_SAVED));
      // The automatic backup file rewrites itself, as it does after the other values in the full backup.
      window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
    } catch (error) {
      setSnapshot(load());
      throw error;
    }
  }
  return { ...snapshot, save };
}
