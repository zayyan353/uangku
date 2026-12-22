import { useEffect, useState } from 'react';
import { BACKUP_EXTRAS_SAVED, browserLocks, finishInterruptedRestore, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { saveChallenge52 } from '../lib/challenge52Store';
import { CHALLENGE52_KEY, parseStoredChallenge52, type Challenge52 } from '../lib/challenge52';

/** Same-tab signal: every card that reads the challenge reloads it after a save. */
const CHALLENGE_SAVED = 'uangku:challenge-52-saved';
const unreadable = 'Tantangan 52 minggu tersimpan tidak dapat dibaca. Isinya dikunci agar isi lama tidak tertimpa.';

function load(): { raw: string | null; setting: Challenge52 | null; error: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(CHALLENGE52_KEY);
    return { raw, setting: parseStoredChallenge52(raw), error: '' };
  } catch { return { raw, setting: null, error: unreadable }; }
}

/** MW-207a: the 52-week challenge under its own key, outside the ledger. Saving is refused while the stored text is unreadable. */
export function useChallenge52() {
  const [snapshot, setSnapshot] = useState(load);
  useEffect(() => {
    const refresh = () => setSnapshot(load());
    const changed = (event: StorageEvent) => { if (event.key === CHALLENGE52_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    window.addEventListener(CHALLENGE_SAVED, refresh);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      window.removeEventListener(CHALLENGE_SAVED, refresh);
    };
  }, []);
  /** Resolves once the setting is stored; rejects with a message for the card, leaving storage as it was. */
  async function save(next: Challenge52 | null): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    try {
      const locks = browserLocks();
      await finishInterruptedRestore(localStorage, locks);
      const saved = await saveChallenge52(localStorage, locks, next, snapshot.raw);
      setSnapshot({ ...saved, error: '' });
      window.dispatchEvent(new Event(CHALLENGE_SAVED));
      // The automatic backup file rewrites itself, as it does after the other values in the full backup.
      window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
    } catch (error) {
      setSnapshot(load());
      throw error;
    }
  }
  return { ...snapshot, save };
}
