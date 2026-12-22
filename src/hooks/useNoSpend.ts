import { useEffect, useState } from 'react';
import { BACKUP_EXTRAS_SAVED, browserLocks, finishInterruptedRestore, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { saveNoSpend } from '../lib/noSpendStore';
import { NO_SPEND_KEY, parseStoredNoSpend, type NoSpendCategories } from '../lib/noSpend';

/** Same-tab signal: everything that reads the setting reloads it after a save. */
const NO_SPEND_SAVED = 'uangku:no-spend-saved';
const unreadableNoSpend = 'Pilihan hari tanpa jajan tersimpan tidak dapat dibaca. Pilihannya dikunci agar isi lama tidak tertimpa.';

function load(): { raw: string | null; categories: NoSpendCategories; error: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(NO_SPEND_KEY);
    return { raw, categories: parseStoredNoSpend(raw), error: '' };
  } catch { return { raw, categories: [], error: unreadableNoSpend }; }
}

/** MW-215a: which categories count as jajan for the no-spend days, under their own key outside the ledger. */
export function useNoSpend() {
  const [snapshot, setSnapshot] = useState(load);
  useEffect(() => {
    const refresh = () => setSnapshot(load());
    const changed = (event: StorageEvent) => { if (event.key === NO_SPEND_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    window.addEventListener(NO_SPEND_SAVED, refresh);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      window.removeEventListener(NO_SPEND_SAVED, refresh);
    };
  }, []);
  /** Resolves once the setting is stored; rejects with a message, leaving storage as it was. */
  async function save(next: NoSpendCategories): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    try {
      const locks = browserLocks();
      await finishInterruptedRestore(localStorage, locks);
      const saved = await saveNoSpend(localStorage, locks, next, snapshot.raw);
      setSnapshot({ ...saved, error: '' });
      window.dispatchEvent(new Event(NO_SPEND_SAVED));
      // The automatic backup file rewrites itself, as it does after the other values in the full backup.
      window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
    } catch (error) {
      setSnapshot(load());
      throw error;
    }
  }
  return { ...snapshot, save };
}
