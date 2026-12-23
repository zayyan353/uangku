/** MW-341b: the write of the limits per tag or wallet (`src/lib/scopeBudgets.ts`), apart from the pure codec like the other side values. */
import { parseStoredScopeBudgets, serializeScopeBudgets, SCOPE_BUDGETS_KEY, type ScopeBudget } from './scopeBudgets';
import { CATEGORY_LOCK, RESTORE_JOURNAL, restorePending } from './fullRestoreStorage';
import { withMetadataClaims } from './metadataClaims';
import type { PersistenceLocks, PersistenceStorage } from './persistence';

/**
 * Stores the whole list, or removes the key when it is empty. The write holds the lock a full restore holds,
 * claims the exact text the list was built on (`expectedRaw`) and is refused when that text has changed in the
 * meantime or while a restore is being checked. Nothing is written when the text would stay the same. A
 * refusal throws and leaves storage as it was.
 */
export async function saveScopeBudgets(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  next: readonly ScopeBudget[], expectedRaw: string | null): Promise<{ raw: string | null; rows: ScopeBudget[] }> {
  const raw = serializeScopeBudgets(next);
  const rows = parseStoredScopeBudgets(raw);
  if (!locks) throw new Error('Browser ini belum mendukung koordinasi penyimpanan. Coba browser yang mendukung Web Locks.');
  const message = 'Batas per tag atau dompet berubah di tab lain. Muat ulang halaman sebelum menyimpan.';
  return locks.runExclusive(CATEGORY_LOCK, () => withMetadataClaims(storage, locks, [{ key: SCOPE_BUDGETS_KEY, raw: expectedRaw, message }], guarded => {
    if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
    if (raw !== expectedRaw) {
      if (raw === null) guarded.removeItem(SCOPE_BUDGETS_KEY);
      else guarded.setItem(SCOPE_BUDGETS_KEY, raw);
    }
    return { raw, rows };
  }));
}
