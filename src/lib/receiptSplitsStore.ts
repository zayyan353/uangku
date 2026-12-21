/** MW-235a: the write of the receipt splits (`src/lib/receiptSplits.ts`), apart from the pure codec like the other side values. */
import { parseStoredReceiptSplits, serializeReceiptSplits, RECEIPT_SPLITS_KEY, type ReceiptSplits } from './receiptSplits';
import { CATEGORY_LOCK, RESTORE_JOURNAL, restorePending } from './fullRestoreStorage';
import { withMetadataClaims } from './metadataClaims';
import type { PersistenceLocks, PersistenceStorage } from './persistence';

/**
 * Stores the setting, or removes the key for none. The write holds the lock a full restore holds, claims the
 * exact text the card was built on (`expectedRaw`) and is refused when that text has changed in the meantime
 * or while a restore is being checked. Nothing is written when the text would stay the same. A refusal throws
 * and leaves storage as it was.
 */
export async function saveReceiptSplits(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  next: ReceiptSplits | null, expectedRaw: string | null): Promise<{ raw: string | null; setting: ReceiptSplits | null }> {
  const raw = serializeReceiptSplits(next);
  const setting = parseStoredReceiptSplits(raw);
  if (!locks) throw new Error('Browser ini belum mendukung koordinasi penyimpanan. Coba browser yang mendukung Web Locks.');
  const message = 'Pecahan struk berubah di tab lain. Muat ulang halaman sebelum menyimpan.';
  return locks.runExclusive(CATEGORY_LOCK, () => withMetadataClaims(storage, locks, [{ key: RECEIPT_SPLITS_KEY, raw: expectedRaw, message }], guarded => {
    if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
    if (raw !== expectedRaw) {
      if (raw === null) guarded.removeItem(RECEIPT_SPLITS_KEY);
      else guarded.setItem(RECEIPT_SPLITS_KEY, raw);
    }
    return { raw, setting };
  }));
}
