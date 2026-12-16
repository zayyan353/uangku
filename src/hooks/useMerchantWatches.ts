import { useEffect, useState } from 'react';
import { BACKUP_EXTRAS_SAVED, browserLocks, finishInterruptedRestore, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { saveMerchantWatches } from '../lib/merchantWatchStore';
import { MERCHANT_WATCH_KEY, parseStoredMerchantWatches, type MerchantWatch } from '../lib/merchantWatch';

/** Same-tab signal: every card that reads the watched places reloads them after a save. */
const WATCHES_SAVED = 'uangku:merchant-watch-saved';
const unreadableWatches = 'Pantauan tempat belanja tersimpan tidak dapat dibaca. Daftarnya dikunci agar isi lama tidak tertimpa.';

function load(): { raw: string | null; watches: MerchantWatch[]; error: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(MERCHANT_WATCH_KEY);
    return { raw, watches: parseStoredMerchantWatches(raw), error: '' };
  } catch { return { raw, watches: [], error: unreadableWatches }; }
}

/** MW-195a: the watched places under their own key, outside the ledger. Saving is refused while the stored text is unreadable. */
export function useMerchantWatches() {
  const [snapshot, setSnapshot] = useState(load);
  useEffect(() => {
    const refresh = () => setSnapshot(load());
    const changed = (event: StorageEvent) => { if (event.key === MERCHANT_WATCH_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    window.addEventListener(WATCHES_SAVED, refresh);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      window.removeEventListener(WATCHES_SAVED, refresh);
    };
  }, []);
  /** Resolves once the list is stored; rejects with a message for the card, leaving storage as it was. */
  async function save(next: readonly MerchantWatch[]): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    try {
      const locks = browserLocks();
      await finishInterruptedRestore(localStorage, locks);
      const saved = await saveMerchantWatches(localStorage, locks, next, snapshot.raw);
      setSnapshot({ ...saved, error: '' });
      window.dispatchEvent(new Event(WATCHES_SAVED));
      // The automatic backup file rewrites itself, as it does after the other values in the full backup.
      window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
    } catch (error) {
      setSnapshot(load());
      throw error;
    }
  }
  return { ...snapshot, save };
}
