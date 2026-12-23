/** MW-348a: the write of the transaction places (`src/lib/entryPlaces.ts`), apart from the pure codec like the other side values. */
import { parseStoredEntryPlaces, serializeEntryPlaces, ENTRY_PLACES_KEY, type EntryPlace } from './entryPlaces';
import { CATEGORY_LOCK, RESTORE_JOURNAL, restorePending } from './fullRestoreStorage';
import { withMetadataClaims } from './metadataClaims';
import type { PersistenceLocks, PersistenceStorage } from './persistence';

/**
 * Stores the whole list, or removes the key when it is empty. The write holds the lock a full restore holds,
 * claims the exact text the list was built on (`expectedRaw`) and is refused when that text has changed in the
 * meantime or while a restore is being checked. Nothing is written when the text would stay the same. A
 * refusal throws and leaves storage as it was.
 */
export async function saveEntryPlaces(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  next: readonly EntryPlace[], expectedRaw: string | null): Promise<{ raw: string | null; rows: EntryPlace[] }> {
  const raw = serializeEntryPlaces(next);
  const rows = parseStoredEntryPlaces(raw);
  if (!locks) throw new Error('Browser ini belum mendukung koordinasi penyimpanan. Coba browser yang mendukung Web Locks.');
  const message = 'Lokasi transaksi berubah di tab lain. Muat ulang halaman sebelum menyimpan.';
  return locks.runExclusive(CATEGORY_LOCK, () => withMetadataClaims(storage, locks, [{ key: ENTRY_PLACES_KEY, raw: expectedRaw, message }], guarded => {
    if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
    if (raw !== expectedRaw) {
      if (raw === null) guarded.removeItem(ENTRY_PLACES_KEY);
      else guarded.setItem(ENTRY_PLACES_KEY, raw);
    }
    return { raw, rows };
  }));
}
