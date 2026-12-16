import { useEffect, useState } from 'react';
import { BACKUP_EXTRAS_SAVED, browserLocks, finishInterruptedRestore, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { saveWorkHours } from '../lib/workHourStore';
import { WORK_HOURS_KEY, parseStoredWorkHours, type WorkHours } from '../lib/workHours';

/** Same-tab signal: every card that reads the wage reloads it after a save. */
const WORK_HOURS_SAVED = 'uangku:work-hours-saved';
const unreadableWork = 'Jam kerja tersimpan tidak dapat dibaca. Isiannya dikunci agar isi lama tidak tertimpa.';

function load(): { raw: string | null; value: WorkHours | null; error: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(WORK_HOURS_KEY);
    return { raw, value: parseStoredWorkHours(raw), error: '' };
  } catch { return { raw, value: null, error: unreadableWork }; }
}

/** MW-199a: the hourly wage and hours worked under their own key, outside the ledger. Saving is refused while the stored text is unreadable. */
export function useWorkHours() {
  const [snapshot, setSnapshot] = useState(load);
  useEffect(() => {
    const refresh = () => setSnapshot(load());
    const changed = (event: StorageEvent) => { if (event.key === WORK_HOURS_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    window.addEventListener(WORK_HOURS_SAVED, refresh);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      window.removeEventListener(WORK_HOURS_SAVED, refresh);
    };
  }, []);
  /** Resolves once the record is stored; rejects with a message for the card, leaving storage as it was. */
  async function save(next: WorkHours | null): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    try {
      const locks = browserLocks();
      await finishInterruptedRestore(localStorage, locks);
      const saved = await saveWorkHours(localStorage, locks, next, snapshot.raw);
      setSnapshot({ ...saved, error: '' });
      window.dispatchEvent(new Event(WORK_HOURS_SAVED));
      // The automatic backup file rewrites itself, as it does after the other values in the full backup.
      window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
    } catch (error) {
      setSnapshot(load());
      throw error;
    }
  }
  return { ...snapshot, save };
}
