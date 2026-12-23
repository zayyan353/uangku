/** MW-339a: the write of the saved reports (`src/lib/customReports.ts`), apart from the pure codec like the other side values. */
import { parseStoredCustomReports, serializeCustomReports, CUSTOM_REPORTS_KEY, type SavedReport } from './customReports';
import { CATEGORY_LOCK, RESTORE_JOURNAL, restorePending } from './fullRestoreStorage';
import { withMetadataClaims } from './metadataClaims';
import type { PersistenceLocks, PersistenceStorage } from './persistence';

/**
 * Stores the whole list, or removes the key when it is empty. The write holds the lock a full restore holds,
 * claims the exact text the list was built on (`expectedRaw`) and is refused when that text has changed in the
 * meantime or while a restore is being checked. Nothing is written when the text would stay the same. A
 * refusal throws and leaves storage as it was.
 */
export async function saveCustomReports(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  next: readonly SavedReport[], expectedRaw: string | null): Promise<{ raw: string | null; rows: SavedReport[] }> {
  const raw = serializeCustomReports(next);
  const rows = parseStoredCustomReports(raw);
  if (!locks) throw new Error('Browser ini belum mendukung koordinasi penyimpanan. Coba browser yang mendukung Web Locks.');
  const message = 'Laporan buatan sendiri berubah di tab lain. Muat ulang halaman sebelum menyimpan.';
  return locks.runExclusive(CATEGORY_LOCK, () => withMetadataClaims(storage, locks, [{ key: CUSTOM_REPORTS_KEY, raw: expectedRaw, message }], guarded => {
    if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
    if (raw !== expectedRaw) {
      if (raw === null) guarded.removeItem(CUSTOM_REPORTS_KEY);
      else guarded.setItem(CUSTOM_REPORTS_KEY, raw);
    }
    return { raw, rows };
  }));
}
