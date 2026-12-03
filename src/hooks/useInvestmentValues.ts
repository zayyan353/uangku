import { useEffect, useState } from 'react';
import { BACKUP_EXTRAS_SAVED, browserLocks, finishInterruptedRestore, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { saveInvestmentValues } from '../lib/backupExtrasStore';
import { INVESTMENT_VALUES_KEY, parseStoredInvestmentValues, type InvestmentValues } from '../lib/investmentValues';

const unreadableInvestments = 'Nilai investasi tersimpan tidak dapat dibaca. Kolomnya dikunci agar nilai lama tidak tertimpa.';

function load(): { raw: string | null; values: InvestmentValues; error: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(INVESTMENT_VALUES_KEY);
    return { raw, values: parseStoredInvestmentValues(raw), error: '' };
  } catch { return { raw, values: {}, error: unreadableInvestments }; }
}

/** MW-159b: investment values under their own key, outside the ledger. Saving is refused while the stored text is unreadable. */
export function useInvestmentValues() {
  const [snapshot, setSnapshot] = useState(load);
  useEffect(() => {
    const refresh = () => setSnapshot(load());
    const changed = (event: StorageEvent) => { if (event.key === INVESTMENT_VALUES_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    return () => { window.removeEventListener('storage', changed); window.removeEventListener(PROFILE_CHANGED, refresh); };
  }, []);
  /** Resolves once the values are stored; rejects with a message for the form, leaving storage as it was. */
  async function save(next: InvestmentValues, expectedRaw: string | null): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    try {
      const locks = browserLocks();
      await finishInterruptedRestore(localStorage, locks);
      const saved = await saveInvestmentValues(localStorage, locks, next, expectedRaw);
      setSnapshot({ ...saved, error: '' });
      window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
    } catch (error) {
      setSnapshot(load());
      throw error;
    }
  }
  return { ...snapshot, save };
}
