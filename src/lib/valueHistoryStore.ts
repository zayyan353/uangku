/** MW-184b: the write of the value history (`src/lib/valueHistory.ts`), apart from the pure codec like the other side values. */
import { parseStoredValueHistory, serializeValueHistory, VALUE_HISTORY_KEY, type ValueHistoryEntry } from './valueHistory';
import { CATEGORY_LOCK, RESTORE_JOURNAL, restorePending } from './fullRestoreStorage';
import { withMetadataClaims } from './metadataClaims';
import type { PersistenceLocks, PersistenceStorage } from './persistence';

/**
 * Stores the whole list. The write holds the lock a full restore holds,
 * claims the exact text the history was read as (`expectedRaw`) and is refused when that text has changed in the
 * meantime or while a restore is being checked. Nothing is written when the text would stay the same. A
 * refusal throws and leaves storage as it was.
 */
export async function saveValueHistory(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  next: readonly ValueHistoryEntry[], expectedRaw: string | null): Promise<{ raw: string | null; entries: ValueHistoryEntry[] }> {
  const raw = serializeValueHistory(next);
  const entries = parseStoredValueHistory(raw);
  if (!locks) throw new Error('Browser ini belum mendukung koordinasi penyimpanan. Coba browser yang mendukung Web Locks.');
  const message = 'Riwayat nilai berubah di tab lain. Muat ulang halaman sebelum menyimpan.';
  return locks.runExclusive(CATEGORY_LOCK, () => withMetadataClaims(storage, locks, [{ key: VALUE_HISTORY_KEY, raw: expectedRaw, message }], guarded => {
    if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
    if (raw !== expectedRaw) {
      if (raw === null) guarded.removeItem(VALUE_HISTORY_KEY);
      else guarded.setItem(VALUE_HISTORY_KEY, raw);
    }
    return { raw, entries };
  }));
}
