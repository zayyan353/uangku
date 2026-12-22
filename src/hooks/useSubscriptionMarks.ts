import { useEffect, useState } from 'react';
import { BACKUP_EXTRAS_SAVED, browserLocks, finishInterruptedRestore, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { saveSubscriptionMarks } from '../lib/subscriptionMarksStore';
import { SUBSCRIPTION_MARKS_KEY, parseStoredSubscriptionMarks, type SubscriptionMark } from '../lib/subscriptionMarks';

/** Same-tab signal: every card that reads the subscription marks reloads them after a save. */
const MARKS_SAVED = 'uangku:subscription-marks-saved';
const unreadableMarks = 'Tanda langganan tersimpan tidak dapat dibaca. Daftarnya dikunci agar isi lama tidak tertimpa.';

function load(): { raw: string | null; marks: SubscriptionMark[]; error: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(SUBSCRIPTION_MARKS_KEY);
    return { raw, marks: parseStoredSubscriptionMarks(raw), error: '' };
  } catch { return { raw, marks: [], error: unreadableMarks }; }
}

/** MW-187b: the subscription marks under their own key, outside the ledger. Saving is refused while the stored text is unreadable. */
export function useSubscriptionMarks() {
  const [snapshot, setSnapshot] = useState(load);
  useEffect(() => {
    const refresh = () => setSnapshot(load());
    const changed = (event: StorageEvent) => { if (event.key === SUBSCRIPTION_MARKS_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    window.addEventListener(MARKS_SAVED, refresh);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      window.removeEventListener(MARKS_SAVED, refresh);
    };
  }, []);
  /** Resolves once the list is stored; rejects with a message for the list, leaving storage as it was. */
  async function save(next: readonly SubscriptionMark[]): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    try {
      const locks = browserLocks();
      await finishInterruptedRestore(localStorage, locks);
      const saved = await saveSubscriptionMarks(localStorage, locks, next, snapshot.raw);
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
