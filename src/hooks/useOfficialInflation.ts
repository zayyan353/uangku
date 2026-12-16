import { useEffect, useState } from 'react';
import { BACKUP_EXTRAS_SAVED, browserLocks, finishInterruptedRestore, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { saveOfficialInflation } from '../lib/officialInflationStore';
import { OFFICIAL_INFLATION_KEY, parseStoredOfficialInflation, type OfficialInflation } from '../lib/personalInflation';

/** Same-tab signal: the card reloads the rates after a save. */
const OFFICIAL_INFLATION_SAVED = 'uangku:official-inflation-saved';
const unreadable = 'Inflasi resmi tersimpan tidak dapat dibaca. Pengaturannya dikunci agar isi lama tidak tertimpa.';

function load(): { raw: string | null; rates: OfficialInflation; error: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(OFFICIAL_INFLATION_KEY);
    return { raw, rates: parseStoredOfficialInflation(raw), error: '' };
  } catch { return { raw, rates: {}, error: unreadable }; }
}

/** MW-202a: the official inflation rates under their own key, outside the ledger. Saving is refused while the stored text is unreadable. */
export function useOfficialInflation() {
  const [snapshot, setSnapshot] = useState(load);
  useEffect(() => {
    const refresh = () => setSnapshot(load());
    const changed = (event: StorageEvent) => { if (event.key === OFFICIAL_INFLATION_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    window.addEventListener(OFFICIAL_INFLATION_SAVED, refresh);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      window.removeEventListener(OFFICIAL_INFLATION_SAVED, refresh);
    };
  }, []);
  /** Resolves once the rates are stored; rejects with a message for the card, leaving storage as it was. */
  async function save(next: OfficialInflation): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    try {
      const locks = browserLocks();
      await finishInterruptedRestore(localStorage, locks);
      const saved = await saveOfficialInflation(localStorage, locks, next, snapshot.raw);
      setSnapshot({ ...saved, error: '' });
      window.dispatchEvent(new Event(OFFICIAL_INFLATION_SAVED));
      // The automatic backup file rewrites itself, as it does after the other values in the full backup.
      window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
    } catch (error) {
      setSnapshot(load());
      throw error;
    }
  }
  return { ...snapshot, save };
}
