import { useEffect, useState } from 'react';
import { BACKUP_EXTRAS_SAVED, browserLocks, finishInterruptedRestore, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { saveWeeklyBudgets } from '../lib/weeklyBudgetStore';
import { WEEKLY_BUDGET_KEY, parseStoredWeeklyBudgets, type WeeklyBudgets } from '../lib/weeklyBudget';

/** Same-tab signal: everything that reads the setting reloads it after a save. */
const WEEKLY_BUDGET_SAVED = 'uangku:weekly-budget-saved';
const unreadableWeekly = 'Anggaran mingguan tersimpan tidak dapat dibaca. Pengaturannya dikunci agar isi lama tidak tertimpa.';

function load(): { raw: string | null; budgets: WeeklyBudgets; error: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(WEEKLY_BUDGET_KEY);
    return { raw, budgets: parseStoredWeeklyBudgets(raw), error: '' };
  } catch { return { raw, budgets: {}, error: unreadableWeekly }; }
}

/** MW-213a: the weekly spending limit per currency, under its own key outside the ledger. */
export function useWeeklyBudget() {
  const [snapshot, setSnapshot] = useState(load);
  useEffect(() => {
    const refresh = () => setSnapshot(load());
    const changed = (event: StorageEvent) => { if (event.key === WEEKLY_BUDGET_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    window.addEventListener(WEEKLY_BUDGET_SAVED, refresh);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      window.removeEventListener(WEEKLY_BUDGET_SAVED, refresh);
    };
  }, []);
  /** Resolves once the setting is stored; rejects with a message, leaving storage as it was. */
  async function save(next: WeeklyBudgets): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    try {
      const locks = browserLocks();
      await finishInterruptedRestore(localStorage, locks);
      const saved = await saveWeeklyBudgets(localStorage, locks, next, snapshot.raw);
      setSnapshot({ ...saved, error: '' });
      window.dispatchEvent(new Event(WEEKLY_BUDGET_SAVED));
      // The automatic backup file rewrites itself, as it does after the other values in the full backup.
      window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
    } catch (error) {
      setSnapshot(load());
      throw error;
    }
  }
  return { ...snapshot, save };
}
