import { useEffect, useState } from 'react';
import { BACKUP_EXTRAS_SAVED, browserLocks, finishInterruptedRestore, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { saveEvents } from '../lib/eventStore';
import { EVENTS_KEY, parseStoredEvents, type MoneyEvent } from '../lib/events';

/** Same-tab signal: every card that reads the events reloads it after a save. */
const EVENTS_SAVED = 'uangku:events-saved';
const unreadableEvents = 'Acara tersimpan tidak dapat dibaca. Daftarnya dikunci agar isi lama tidak tertimpa.';

function load(): { raw: string | null; events: MoneyEvent[]; error: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(EVENTS_KEY);
    return { raw, events: parseStoredEvents(raw), error: '' };
  } catch { return { raw, events: [], error: unreadableEvents }; }
}

/** MW-188a: the events under their own key, outside the ledger. Saving is refused while the stored text is unreadable. */
export function useEvents() {
  const [snapshot, setSnapshot] = useState(load);
  useEffect(() => {
    const refresh = () => setSnapshot(load());
    const changed = (event: StorageEvent) => { if (event.key === EVENTS_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    window.addEventListener(EVENTS_SAVED, refresh);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      window.removeEventListener(EVENTS_SAVED, refresh);
    };
  }, []);
  /** Resolves once the list is stored; rejects with a message for the card, leaving storage as it was. */
  async function save(next: readonly MoneyEvent[]): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    try {
      const locks = browserLocks();
      await finishInterruptedRestore(localStorage, locks);
      const saved = await saveEvents(localStorage, locks, next, snapshot.raw);
      setSnapshot({ ...saved, error: '' });
      window.dispatchEvent(new Event(EVENTS_SAVED));
      // The automatic backup file rewrites itself, as it does after the other values in the full backup.
      window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
    } catch (error) {
      setSnapshot(load());
      throw error;
    }
  }
  return { ...snapshot, save };
}
