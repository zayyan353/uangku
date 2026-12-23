/** MW-344b: the write of the first weekday (`src/lib/weekStart.ts`), apart from the pure codec like the other side values. */
import { parseStoredWeekStart, serializeWeekStart, WEEK_START_KEY, type WeekStart } from './weekStart';
import { CATEGORY_LOCK, RESTORE_JOURNAL, restorePending } from './fullRestoreStorage';
import { withMetadataClaims } from './metadataClaims';
import type { PersistenceLocks, PersistenceStorage } from './persistence';

/**
 * Stores the setting, or removes the key for the default. The write holds the lock a full restore holds, claims the
 * exact text the card was built on (`expectedRaw`) and is refused when that text has changed in the meantime
 * or while a restore is being checked. Nothing is written when the text would stay the same. A refusal throws
 * and leaves storage as it was.
 */
export async function saveWeekStart(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  next: WeekStart | null, expectedRaw: string | null): Promise<{ raw: string | null; setting: WeekStart | null }> {
  const raw = serializeWeekStart(next);
  const setting = parseStoredWeekStart(raw);
  if (!locks) throw new Error('Browser ini belum mendukung koordinasi penyimpanan. Coba browser yang mendukung Web Locks.');
  const message = 'Hari awal minggu berubah di tab lain. Muat ulang halaman sebelum menyimpan.';
  return locks.runExclusive(CATEGORY_LOCK, () => withMetadataClaims(storage, locks, [{ key: WEEK_START_KEY, raw: expectedRaw, message }], guarded => {
    if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
    if (raw !== expectedRaw) {
      if (raw === null) guarded.removeItem(WEEK_START_KEY);
      else guarded.setItem(WEEK_START_KEY, raw);
    }
    return { raw, setting };
  }));
}
