/** MW-324a: the write of the transactions left out of the report (`src/lib/reportExclusions.ts`), apart from the pure codec like the other side values. */
import { parseStoredReportExclusions, serializeReportExclusions, REPORT_EXCLUSIONS_KEY, type ReportExclusions } from './reportExclusions';
import { CATEGORY_LOCK, RESTORE_JOURNAL, restorePending } from './fullRestoreStorage';
import { withMetadataClaims } from './metadataClaims';
import type { PersistenceLocks, PersistenceStorage } from './persistence';

/**
 * Stores the whole list, or removes the key when it is empty. The write holds the lock a full restore holds,
 * claims the exact text the card was built on (`expectedRaw`) and is refused when that text has changed in the
 * meantime or while a restore is being checked. Nothing is written when the text would stay the same. A
 * refusal throws and leaves storage as it was.
 */
export async function saveReportExclusions(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  next: ReportExclusions, expectedRaw: string | null): Promise<{ raw: string | null; exclusions: Set<string> }> {
  const raw = serializeReportExclusions(next);
  const exclusions = parseStoredReportExclusions(raw);
  if (!locks) throw new Error('Browser ini belum mendukung koordinasi penyimpanan. Coba browser yang mendukung Web Locks.');
  const message = 'Daftar transaksi dikecualikan berubah di tab lain. Muat ulang halaman sebelum menyimpan.';
  return locks.runExclusive(CATEGORY_LOCK, () => withMetadataClaims(storage, locks, [{ key: REPORT_EXCLUSIONS_KEY, raw: expectedRaw, message }], guarded => {
    if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
    if (raw !== expectedRaw) {
      if (raw === null) guarded.removeItem(REPORT_EXCLUSIONS_KEY);
      else guarded.setItem(REPORT_EXCLUSIONS_KEY, raw);
    }
    return { raw, exclusions };
  }));
}
