import { useEffect, useState } from 'react';
import { browserLocks, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { parseStoredReferenceRates, REFERENCE_RATES_KEY, saveReferenceRates, type ReferenceRates } from '../lib/referenceRates';

type Loaded = { raw: string | null; settings: ReferenceRates | null; unreadable: boolean };

/** An unreadable stored value shows no estimate and is left as it is (the form stays locked). */
function load(): Loaded {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(REFERENCE_RATES_KEY);
    return { raw, settings: parseStoredReferenceRates(raw), unreadable: false };
  } catch { return { raw, settings: null, unreadable: true }; }
}

/** MW-132b: reference rates for the estimated total, kept under their own key outside the ledger and backups. */
export function useReferenceRates() {
  const [loaded, setLoaded] = useState(load);
  useEffect(() => {
    const refresh = () => setLoaded(load());
    const changed = (event: StorageEvent) => { if (event.key === REFERENCE_RATES_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    return () => { window.removeEventListener('storage', changed); window.removeEventListener(PROFILE_CHANGED, refresh); };
  }, []);
  /** Resolves to an error message, or null once the rates are stored. Success is shown only after the write. */
  async function save(next: ReferenceRates | null): Promise<string | null> {
    if (loaded.unreadable) return 'Kurs acuan tersimpan tidak dapat dibaca, jadi tidak ditimpa.';
    try {
      const saved = await saveReferenceRates(localStorage, browserLocks(), loaded.raw, next);
      setLoaded({ ...saved, unreadable: false });
      return null;
    } catch (error) {
      // A refusal leaves storage as it was; show what is stored now (another tab may have changed it).
      setLoaded(load());
      return error instanceof Error ? error.message : 'Kurs acuan belum tersimpan.';
    }
  }
  return { ...loaded, save };
}
