import { useEffect, useState } from 'react';
import { BACKUP_EXTRAS_SAVED, browserLocks, finishInterruptedRestore, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { saveBudgetRollover } from '../lib/budgetRolloverStore';
import { BUDGET_ROLLOVER_KEY, parseStoredBudgetRollover, type BudgetRollover } from '../lib/budgetRollover';

/** Same-tab signal: everything that reads the setting reloads it after a save. */
const ROLLOVER_SAVED = 'uangku:budget-rollover-saved';
const unreadableRollover = 'Pengaturan anggaran berlanjut tersimpan tidak dapat dibaca. Pengaturannya dikunci agar isi lama tidak tertimpa.';

function load(): { raw: string | null; rollover: BudgetRollover; error: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(BUDGET_ROLLOVER_KEY);
    return { raw, rollover: parseStoredBudgetRollover(raw), error: '' };
  } catch { return { raw, rollover: [], error: unreadableRollover }; }
}

/** MW-192a: which currencies carry budget leftovers into the next month, under their own key outside the ledger. */
export function useBudgetRollover() {
  const [snapshot, setSnapshot] = useState(load);
  useEffect(() => {
    const refresh = () => setSnapshot(load());
    const changed = (event: StorageEvent) => { if (event.key === BUDGET_ROLLOVER_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    window.addEventListener(ROLLOVER_SAVED, refresh);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      window.removeEventListener(ROLLOVER_SAVED, refresh);
    };
  }, []);
  /** Resolves once the setting is stored; rejects with a message, leaving storage as it was. */
  async function save(next: BudgetRollover): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    try {
      const locks = browserLocks();
      await finishInterruptedRestore(localStorage, locks);
      const saved = await saveBudgetRollover(localStorage, locks, next, snapshot.raw);
      setSnapshot({ ...saved, error: '' });
      window.dispatchEvent(new Event(ROLLOVER_SAVED));
      // The automatic backup file rewrites itself, as it does after the other values in the full backup.
      window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
    } catch (error) {
      setSnapshot(load());
      throw error;
    }
  }
  return { ...snapshot, save };
}
