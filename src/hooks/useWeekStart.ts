import { useEffect, useState } from 'react';
import { BACKUP_EXTRAS_SAVED, browserLocks, finishInterruptedRestore, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { saveWeekStart } from '../lib/weekStartStore';
import { WEEK_START_KEY, parseStoredWeekStart, type WeekStart } from '../lib/weekStart';

/** Same-tab signal: every card that reads the first weekday reloads it after a save. */
const WEEK_START_SAVED = 'uangku:week-start-saved';
const unreadable = 'Hari awal minggu tersimpan tidak dapat dibaca. Minggu dihitung mulai Senin, dan pilihannya dikunci agar isi lama tidak tertimpa.';

function load(): { raw: string | null; setting: WeekStart | null; error: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(WEEK_START_KEY);
    return { raw, setting: parseStoredWeekStart(raw), error: '' };
  } catch { return { raw, setting: null, error: unreadable }; }
}

/** MW-344b: the first weekday under its own key, outside the ledger. Saving is refused while the stored text is unreadable. */
export function useWeekStart() {
  const [snapshot, setSnapshot] = useState(load);
  useEffect(() => {
    const refresh = () => setSnapshot(load());
    const changed = (event: StorageEvent) => { if (event.key === WEEK_START_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    window.addEventListener(WEEK_START_SAVED, refresh);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      window.removeEventListener(WEEK_START_SAVED, refresh);
    };
  }, []);
  /** Resolves once the setting is stored; rejects with a message for the card, leaving storage as it was. */
  async function save(next: WeekStart | null): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    try {
      const locks = browserLocks();
      await finishInterruptedRestore(localStorage, locks);
      const saved = await saveWeekStart(localStorage, locks, next, snapshot.raw);
      setSnapshot({ ...saved, error: '' });
      window.dispatchEvent(new Event(WEEK_START_SAVED));
      // The automatic backup file rewrites itself, as it does after the other values in the full backup.
      window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
    } catch (error) {
      setSnapshot(load());
      throw error;
    }
  }
  return { ...snapshot, save };
}
