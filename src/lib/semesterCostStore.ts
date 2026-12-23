/** MW-335a: the write of the semester costs (`src/lib/semesterCosts.ts`), apart from the pure codec like the other side values. */
import { parseStoredSemesterCosts, serializeSemesterCosts, SEMESTER_COSTS_KEY, type SemesterCost } from './semesterCosts';
import { CATEGORY_LOCK, RESTORE_JOURNAL, restorePending } from './fullRestoreStorage';
import { withMetadataClaims } from './metadataClaims';
import type { PersistenceLocks, PersistenceStorage } from './persistence';

/**
 * Stores the whole list, or removes the key when it is empty. The write holds the lock a full restore holds,
 * claims the exact text the list was built on (`expectedRaw`) and is refused when that text has changed in the
 * meantime or while a restore is being checked. Nothing is written when the text would stay the same. A
 * refusal throws and leaves storage as it was.
 */
export async function saveSemesterCosts(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  next: readonly SemesterCost[], expectedRaw: string | null): Promise<{ raw: string | null; rows: SemesterCost[] }> {
  const raw = serializeSemesterCosts(next);
  const rows = parseStoredSemesterCosts(raw);
  if (!locks) throw new Error('Browser ini belum mendukung koordinasi penyimpanan. Coba browser yang mendukung Web Locks.');
  const message = 'Biaya awal semester berubah di tab lain. Muat ulang halaman sebelum menyimpan.';
  return locks.runExclusive(CATEGORY_LOCK, () => withMetadataClaims(storage, locks, [{ key: SEMESTER_COSTS_KEY, raw: expectedRaw, message }], guarded => {
    if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
    if (raw !== expectedRaw) {
      if (raw === null) guarded.removeItem(SEMESTER_COSTS_KEY);
      else guarded.setItem(SEMESTER_COSTS_KEY, raw);
    }
    return { raw, rows };
  }));
}
