import { useEffect, useState } from 'react';
import { BACKUP_EXTRAS_SAVED, browserLocks, finishInterruptedRestore, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { saveSavingTargets } from '../lib/savingTargetsStore';
import { SAVING_TARGETS_KEY, parseStoredSavingTargets, type SavingTarget } from '../lib/savingTargets';

/** Same-tab signal: every card that reads the saving targets reloads it after a save. */
const TARGETS_SAVED = 'uangku:saving-targets-saved';
const unreadable = 'Target hemat tersimpan tidak dapat dibaca. Isinya dikunci agar isi lama tidak tertimpa.';

function load(): { raw: string | null; targets: SavingTarget[]; error: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(SAVING_TARGETS_KEY);
    return { raw, targets: parseStoredSavingTargets(raw), error: '' };
  } catch { return { raw, targets: [], error: unreadable }; }
}

/** MW-232a: the saving targets under its own key, outside the ledger. Saving is refused while the stored text is unreadable. */
export function useSavingTargets() {
  const [snapshot, setSnapshot] = useState(load);
  useEffect(() => {
    const refresh = () => setSnapshot(load());
    const changed = (event: StorageEvent) => { if (event.key === SAVING_TARGETS_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    window.addEventListener(TARGETS_SAVED, refresh);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      window.removeEventListener(TARGETS_SAVED, refresh);
    };
  }, []);
  /** Resolves once the list is stored; rejects with a message for the card, leaving storage as it was. */
  async function save(next: SavingTarget[]): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    try {
      const locks = browserLocks();
      await finishInterruptedRestore(localStorage, locks);
      const saved = await saveSavingTargets(localStorage, locks, next, snapshot.raw);
      setSnapshot({ ...saved, error: '' });
      window.dispatchEvent(new Event(TARGETS_SAVED));
      // The automatic backup file rewrites itself, as it does after the other values in the full backup.
      window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
    } catch (error) {
      setSnapshot(load());
      throw error;
    }
  }
  return { ...snapshot, save };
}
