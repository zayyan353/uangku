/** MW-189a: the write of the payday setting (`src/lib/payPeriod.ts`), apart from the pure codec like the other side values. */
import { parseStoredPayPeriod, serializePayPeriod, PAY_PERIOD_KEY, type PayPeriodSetting } from './payPeriod';
import { CATEGORY_LOCK, RESTORE_JOURNAL, restorePending } from './fullRestoreStorage';
import { withMetadataClaims } from './metadataClaims';
import type { PersistenceLocks, PersistenceStorage } from './persistence';

/**
 * Stores the setting, or removes the key for none. The write holds the lock a full restore holds, claims the
 * exact text the card was built on (`expectedRaw`) and is refused when that text has changed in the meantime
 * or while a restore is being checked. Nothing is written when the text would stay the same. A refusal throws
 * and leaves storage as it was.
 */
export async function savePayPeriod(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  next: PayPeriodSetting | null, expectedRaw: string | null): Promise<{ raw: string | null; setting: PayPeriodSetting | null }> {
  const raw = serializePayPeriod(next);
  const setting = parseStoredPayPeriod(raw);
  if (!locks) throw new Error('Browser ini belum mendukung koordinasi penyimpanan. Coba browser yang mendukung Web Locks.');
  const message = 'Periode gajian berubah di tab lain. Muat ulang halaman sebelum menyimpan.';
  return locks.runExclusive(CATEGORY_LOCK, () => withMetadataClaims(storage, locks, [{ key: PAY_PERIOD_KEY, raw: expectedRaw, message }], guarded => {
    if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
    if (raw !== expectedRaw) {
      if (raw === null) guarded.removeItem(PAY_PERIOD_KEY);
      else guarded.setItem(PAY_PERIOD_KEY, raw);
    }
    return { raw, setting };
  }));
}
