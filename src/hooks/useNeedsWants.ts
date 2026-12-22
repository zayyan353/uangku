import { useEffect, useState } from 'react';
import { BACKUP_EXTRAS_SAVED, browserLocks, finishInterruptedRestore, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { saveNeedsWants } from '../lib/needsWantsStore';
import { NEEDS_WANTS_KEY, parseStoredNeedsWants, type NeedsWantsMark } from '../lib/needsWants';

/** Same-tab signal: everything that reads the marks reloads it after a save. */
const MARKS_SAVED = 'uangku:needs-wants-saved';
const unreadableMarks = 'Pembagian 50/30/20 tersimpan tidak dapat dibaca. Pengaturannya dikunci agar isi lama tidak tertimpa.';

function load(): { raw: string | null; marks: NeedsWantsMark[]; error: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(NEEDS_WANTS_KEY);
    return { raw, marks: parseStoredNeedsWants(raw), error: '' };
  } catch { return { raw, marks: [], error: unreadableMarks }; }
}

/** MW-220a: which expense categories are needs and which are wants, under their own key outside the ledger. */
export function useNeedsWants() {
  const [snapshot, setSnapshot] = useState(load);
  useEffect(() => {
    const refresh = () => setSnapshot(load());
    const changed = (event: StorageEvent) => { if (event.key === NEEDS_WANTS_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    window.addEventListener(MARKS_SAVED, refresh);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      window.removeEventListener(MARKS_SAVED, refresh);
    };
  }, []);
  /** Resolves once the marks are stored; rejects with a message, leaving storage as it was. */
  async function save(next: readonly NeedsWantsMark[]): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    try {
      const locks = browserLocks();
      await finishInterruptedRestore(localStorage, locks);
      const saved = await saveNeedsWants(localStorage, locks, next, snapshot.raw);
      setSnapshot({ ...saved, error: '' });
      window.dispatchEvent(new Event(MARKS_SAVED));
      // The automatic backup file rewrites itself, as it does after the other values in the full backup.
      window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
    } catch (error) {
      setSnapshot(load());
      throw error;
    }
  }
  return { ...snapshot, save };
}
