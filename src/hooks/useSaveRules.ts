import { useEffect, useState } from 'react';
import { BACKUP_EXTRAS_SAVED, browserLocks, finishInterruptedRestore, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { markSaveRule, saveSaveRules } from '../lib/saveRulesStore';
import { SAVE_RULES_KEY, parseStoredSaveRules, type SaveRule } from '../lib/saveRules';
import type { SavingsGoal } from '../lib/savingsGoals';

/** Same-tab signals: every card that reads the rules, or the goals, reloads after a save. */
const RULES_SAVED = 'uangku:save-rules-saved';
const GOALS_SAVED = 'uangku:savings-goals-saved';
const unreadable = 'Aturan nabung tersimpan tidak dapat dibaca. Daftarnya dikunci agar isi lama tidak tertimpa.';

function load(): { raw: string | null; rules: SaveRule[]; error: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(SAVE_RULES_KEY);
    return { raw, rules: parseStoredSaveRules(raw), error: '' };
  } catch { return { raw, rules: [], error: unreadable }; }
}

/** MW-206a: the saving rules under their own key, outside the ledger. Saving is refused while the stored text is unreadable. */
export function useSaveRules() {
  const [snapshot, setSnapshot] = useState(load);
  useEffect(() => {
    const refresh = () => setSnapshot(load());
    const changed = (event: StorageEvent) => { if (event.key === SAVE_RULES_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    window.addEventListener(RULES_SAVED, refresh);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      window.removeEventListener(RULES_SAVED, refresh);
    };
  }, []);
  function saved(next: typeof snapshot, goals: boolean) {
    setSnapshot(next);
    window.dispatchEvent(new Event(RULES_SAVED));
    if (goals) window.dispatchEvent(new Event(GOALS_SAVED));
    // The automatic backup file rewrites itself, as it does after the other values in the full backup.
    window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
  }
  /** Resolves once the list is stored; rejects with a message for the card, leaving storage as it was. */
  async function save(next: readonly SaveRule[]): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    try {
      const locks = browserLocks();
      await finishInterruptedRestore(localStorage, locks);
      saved({ ...await saveSaveRules(localStorage, locks, next, snapshot.raw), error: '' }, false);
    } catch (error) {
      setSnapshot(load());
      throw error;
    }
  }
  /** Writes the marked rule and the goal's new amount together. `goalsRaw` is the goals text the card was built on. */
  async function mark(nextRules: readonly SaveRule[], nextGoals: readonly SavingsGoal[], goalsRaw: string | null): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    try {
      const locks = browserLocks();
      await finishInterruptedRestore(localStorage, locks);
      const result = await markSaveRule(localStorage, locks, nextRules, snapshot.raw, nextGoals, goalsRaw);
      saved({ ...result.rules, error: '' }, true);
    } catch (error) {
      setSnapshot(load());
      throw error;
    }
  }
  return { ...snapshot, save, mark };
}
