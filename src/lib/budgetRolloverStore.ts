/** MW-192a: the write of the budget rollover setting (`src/lib/budgetRollover.ts`), apart from the pure codec like the other side values. */
import { BUDGET_ROLLOVER_KEY, parseStoredBudgetRollover, serializeBudgetRollover, type BudgetRollover } from './budgetRollover';
import { CATEGORY_LOCK, RESTORE_JOURNAL, restorePending } from './fullRestoreStorage';
import { withMetadataClaims } from './metadataClaims';
import type { PersistenceLocks, PersistenceStorage } from './persistence';

/**
 * Stores the list, or removes the key when it is empty. The write holds the lock a full restore holds, claims the
 * exact text the toggle was built on (`expectedRaw`) and is refused when that text has changed in the meantime or
 * while a restore is being checked. Nothing is written when the text would stay the same. A refusal throws and
 * leaves storage as it was.
 */
export async function saveBudgetRollover(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  next: BudgetRollover, expectedRaw: string | null): Promise<{ raw: string | null; rollover: BudgetRollover }> {
  const raw = serializeBudgetRollover(next);
  const rollover = parseStoredBudgetRollover(raw);
  if (!locks) throw new Error('Browser ini belum mendukung koordinasi penyimpanan. Coba browser yang mendukung Web Locks.');
  const message = 'Pengaturan anggaran berlanjut berubah di tab lain. Muat ulang halaman sebelum menyimpan.';
  return locks.runExclusive(CATEGORY_LOCK, () => withMetadataClaims(storage, locks, [{ key: BUDGET_ROLLOVER_KEY, raw: expectedRaw, message }], guarded => {
    if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
    if (raw !== expectedRaw) {
      if (raw === null) guarded.removeItem(BUDGET_ROLLOVER_KEY);
      else guarded.setItem(BUDGET_ROLLOVER_KEY, raw);
    }
    return { raw, rollover };
  }));
}
