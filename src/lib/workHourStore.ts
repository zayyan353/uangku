/** MW-199a: the write of the hourly wage and hours worked (`src/lib/workHours.ts`), apart from the pure codec like the other side values. */
import { parseStoredWorkHours, serializeWorkHours, WORK_HOURS_KEY, type WorkHours } from './workHours';
import { CATEGORY_LOCK, RESTORE_JOURNAL, restorePending } from './fullRestoreStorage';
import { withMetadataClaims } from './metadataClaims';
import type { PersistenceLocks, PersistenceStorage } from './persistence';

/**
 * Stores the record, or removes the key when it is null. The write holds the lock a full restore holds,
 * claims the exact text the card was built on (`expectedRaw`) and is refused when that text has changed in the
 * meantime or while a restore is being checked. Nothing is written when the text would stay the same. A
 * refusal throws and leaves storage as it was.
 */
export async function saveWorkHours(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  next: WorkHours | null, expectedRaw: string | null): Promise<{ raw: string | null; value: WorkHours | null }> {
  const raw = serializeWorkHours(next);
  const value = parseStoredWorkHours(raw);
  if (!locks) throw new Error('Browser ini belum mendukung koordinasi penyimpanan. Coba browser yang mendukung Web Locks.');
  const message = 'Jam kerja berubah di tab lain. Muat ulang halaman sebelum menyimpan.';
  return locks.runExclusive(CATEGORY_LOCK, () => withMetadataClaims(storage, locks, [{ key: WORK_HOURS_KEY, raw: expectedRaw, message }], guarded => {
    if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
    if (raw !== expectedRaw) {
      if (raw === null) guarded.removeItem(WORK_HOURS_KEY);
      else guarded.setItem(WORK_HOURS_KEY, raw);
    }
    return { raw, value };
  }));
}
