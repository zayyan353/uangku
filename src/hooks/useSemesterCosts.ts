import { useEffect, useState } from 'react';
import { BACKUP_EXTRAS_SAVED, browserLocks, finishInterruptedRestore, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { saveSemesterCosts } from '../lib/semesterCostStore';
import { SEMESTER_COSTS_KEY, parseStoredSemesterCosts, type SemesterCost } from '../lib/semesterCosts';

/** Same-tab signal: every view that reads the semester costs reloads them after a save. */
const EXTRAS_SAVED = 'uangku:semester-costs-saved';
const unreadable = 'Biaya awal semester tersimpan tidak dapat dibaca. Daftarnya tidak ditampilkan, dan isiannya dikunci agar isi lama tidak tertimpa.';

function load(): { raw: string | null; rows: SemesterCost[]; error: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(SEMESTER_COSTS_KEY);
    return { raw, rows: parseStoredSemesterCosts(raw), error: '' };
  } catch { return { raw, rows: [], error: unreadable }; }
}

/** MW-335a: the semester costs under their own key, outside the ledger. Saving is refused while the stored text is unreadable. */
export function useSemesterCosts() {
  const [snapshot, setSnapshot] = useState(load);
  useEffect(() => {
    const refresh = () => setSnapshot(load());
    const changed = (event: StorageEvent) => { if (event.key === SEMESTER_COSTS_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    window.addEventListener(EXTRAS_SAVED, refresh);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      window.removeEventListener(EXTRAS_SAVED, refresh);
    };
  }, []);
  /** Resolves once the list is stored; rejects with a message for the form, leaving storage as it was. */
  async function save(next: readonly SemesterCost[]): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    try {
      const locks = browserLocks();
      await finishInterruptedRestore(localStorage, locks);
      const saved = await saveSemesterCosts(localStorage, locks, next, snapshot.raw);
      setSnapshot({ raw: saved.raw, rows: saved.rows, error: '' });
      window.dispatchEvent(new Event(EXTRAS_SAVED));
      // The automatic backup file rewrites itself, as it does after the other values in the full backup.
      window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
    } catch (error) {
      setSnapshot(load());
      throw error;
    }
  }
  return { ...snapshot, save };
}
