/** MW-206a: the write of the saving rules (`src/lib/saveRules.ts`), apart from the pure codec like the other side values. */
import { parseStoredSaveRules, serializeSaveRules, SAVE_RULES_KEY, type SaveRule } from './saveRules';
import { parseStoredSavingsGoals, serializeSavingsGoals, SAVINGS_GOALS_KEY, type SavingsGoal } from './savingsGoals';
import { CATEGORY_LOCK, RESTORE_JOURNAL, restorePending } from './fullRestoreStorage';
import { withMetadataClaims } from './metadataClaims';
import type { PersistenceLocks, PersistenceStorage } from './persistence';

const rulesChanged = 'Aturan nabung berubah di tab lain. Muat ulang halaman sebelum menyimpan.';
const goalsChanged = 'Target tabungan berubah di tab lain. Muat ulang halaman sebelum menyimpan.';
const noLocks = 'Browser ini belum mendukung koordinasi penyimpanan. Coba browser yang mendukung Web Locks.';

function write(storage: Pick<PersistenceStorage, 'setItem' | 'removeItem'>, key: string, raw: string | null, expected: string | null) {
  if (raw === expected) return;
  if (raw === null) storage.removeItem(key);
  else storage.setItem(key, raw);
}

/**
 * Stores the whole list, or removes the key when it is empty. The write holds the lock a full restore holds,
 * claims the exact text the card was built on (`expectedRaw`) and is refused when that text has changed in the
 * meantime or while a restore is being checked. A refusal throws and leaves storage as it was.
 */
export async function saveSaveRules(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  next: readonly SaveRule[], expectedRaw: string | null): Promise<{ raw: string | null; rules: SaveRule[] }> {
  const raw = serializeSaveRules(next);
  const rules = parseStoredSaveRules(raw);
  if (!locks) throw new Error(noLocks);
  return locks.runExclusive(CATEGORY_LOCK, () => withMetadataClaims(storage, locks, [{ key: SAVE_RULES_KEY, raw: expectedRaw, message: rulesChanged }], guarded => {
    if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
    write(guarded, SAVE_RULES_KEY, raw, expectedRaw);
    return { raw, rules };
  }));
}

/**
 * “Tandai ke target”: the rule's new `markedThrough` and the goal's new amount are written together, under
 * the same lock and claims, so a purchase is never added to a goal without the rule moving on, or the other
 * way round.
 */
export async function markSaveRule(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  nextRules: readonly SaveRule[], rulesRaw: string | null, nextGoals: readonly SavingsGoal[], goalsRaw: string | null):
  Promise<{ rules: { raw: string | null; rules: SaveRule[] }; goals: { raw: string | null; goals: SavingsGoal[] } }> {
  const raw = serializeSaveRules(nextRules), goalText = serializeSavingsGoals(nextGoals);
  const rules = parseStoredSaveRules(raw), goals = parseStoredSavingsGoals(goalText);
  if (!locks) throw new Error(noLocks);
  return locks.runExclusive(CATEGORY_LOCK, () => withMetadataClaims(storage, locks, [
    { key: SAVE_RULES_KEY, raw: rulesRaw, message: rulesChanged },
    { key: SAVINGS_GOALS_KEY, raw: goalsRaw, message: goalsChanged },
  ], guarded => {
    if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
    write(guarded, SAVE_RULES_KEY, raw, rulesRaw);
    write(guarded, SAVINGS_GOALS_KEY, goalText, goalsRaw);
    return { rules: { raw, rules }, goals: { raw: goalText, goals } };
  }));
}
