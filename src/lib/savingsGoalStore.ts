/** MW-182a: the write of the savings goals (`src/lib/savingsGoals.ts`), apart from the pure codec like the other side values. */
import { parseStoredSavingsGoals, serializeSavingsGoals, SAVINGS_GOALS_KEY, type SavingsGoal } from './savingsGoals';
import { CATEGORY_LOCK, RESTORE_JOURNAL, restorePending } from './fullRestoreStorage';
import { withMetadataClaims } from './metadataClaims';
import type { PersistenceLocks, PersistenceStorage } from './persistence';

/**
 * Stores the whole list, or removes the key when it is empty. The write holds the lock a full restore holds,
 * claims the exact text the card was built on (`expectedRaw`) and is refused when that text has changed in the
 * meantime or while a restore is being checked. Nothing is written when the text would stay the same. A
 * refusal throws and leaves storage as it was.
 */
export async function saveSavingsGoals(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  next: readonly SavingsGoal[], expectedRaw: string | null): Promise<{ raw: string | null; goals: SavingsGoal[] }> {
  const raw = serializeSavingsGoals(next);
  const goals = parseStoredSavingsGoals(raw);
  if (!locks) throw new Error('Browser ini belum mendukung koordinasi penyimpanan. Coba browser yang mendukung Web Locks.');
  const message = 'Target tabungan berubah di tab lain. Muat ulang halaman sebelum menyimpan.';
  return locks.runExclusive(CATEGORY_LOCK, () => withMetadataClaims(storage, locks, [{ key: SAVINGS_GOALS_KEY, raw: expectedRaw, message }], guarded => {
    if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
    if (raw !== expectedRaw) {
      if (raw === null) guarded.removeItem(SAVINGS_GOALS_KEY);
      else guarded.setItem(SAVINGS_GOALS_KEY, raw);
    }
    return { raw, goals };
  }));
}
