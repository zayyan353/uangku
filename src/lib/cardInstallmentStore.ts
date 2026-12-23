/** MW-332a: the write of the card installment plans (`src/lib/cardInstallments.ts`), apart from the pure codec like the other side values. */
import { parseStoredCardInstallments, serializeCardInstallments, CARD_INSTALLMENTS_KEY, type CardInstallment } from './cardInstallments';
import { CATEGORY_LOCK, RESTORE_JOURNAL, restorePending } from './fullRestoreStorage';
import { withMetadataClaims } from './metadataClaims';
import type { PersistenceLocks, PersistenceStorage } from './persistence';

/**
 * Stores the whole list, or removes the key when it is empty. The write holds the lock a full restore holds,
 * claims the exact text the card was built on (`expectedRaw`) and is refused when that text has changed in the
 * meantime or while a restore is being checked. Nothing is written when the text would stay the same. A
 * refusal throws and leaves storage as it was.
 */
export async function saveCardInstallments(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  next: readonly CardInstallment[], expectedRaw: string | null): Promise<{ raw: string | null; plans: CardInstallment[] }> {
  const raw = serializeCardInstallments(next);
  const plans = parseStoredCardInstallments(raw);
  if (!locks) throw new Error('Browser ini belum mendukung koordinasi penyimpanan. Coba browser yang mendukung Web Locks.');
  const message = 'Cicilan kartu berubah di tab lain. Muat ulang halaman sebelum menyimpan.';
  return locks.runExclusive(CATEGORY_LOCK, () => withMetadataClaims(storage, locks, [{ key: CARD_INSTALLMENTS_KEY, raw: expectedRaw, message }], guarded => {
    if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
    if (raw !== expectedRaw) {
      if (raw === null) guarded.removeItem(CARD_INSTALLMENTS_KEY);
      else guarded.setItem(CARD_INSTALLMENTS_KEY, raw);
    }
    return { raw, plans };
  }));
}
