/** MW-215a: the write of the no-spend categories (`src/lib/noSpend.ts`), apart from the pure codec like the other side values. */
import { NO_SPEND_KEY, parseStoredNoSpend, serializeNoSpend, type NoSpendCategories } from './noSpend';
import { CATEGORY_LOCK, RESTORE_JOURNAL, restorePending } from './fullRestoreStorage';
import { withMetadataClaims } from './metadataClaims';
import type { PersistenceLocks, PersistenceStorage } from './persistence';

/**
 * Stores the list, or removes the key when it is empty. The write holds the lock a full restore holds, claims the
 * exact text the card was built on (`expectedRaw`) and is refused when that text has changed in the meantime or
 * while a restore is being checked. Nothing is written when the text would stay the same. A refusal throws and
 * leaves storage as it was.
 */
export async function saveNoSpend(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  next: NoSpendCategories, expectedRaw: string | null): Promise<{ raw: string | null; categories: NoSpendCategories }> {
  const raw = serializeNoSpend(next);
  const categories = parseStoredNoSpend(raw);
  if (!locks) throw new Error('Browser ini belum mendukung koordinasi penyimpanan. Coba browser yang mendukung Web Locks.');
  const message = 'Pilihan hari tanpa jajan berubah di tab lain. Muat ulang halaman sebelum menyimpan.';
  return locks.runExclusive(CATEGORY_LOCK, () => withMetadataClaims(storage, locks, [{ key: NO_SPEND_KEY, raw: expectedRaw, message }], guarded => {
    if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
    if (raw !== expectedRaw) {
      if (raw === null) guarded.removeItem(NO_SPEND_KEY);
      else guarded.setItem(NO_SPEND_KEY, raw);
    }
    return { raw, categories };
  }));
}
