/** MW-116b: the write of the balance check dates (`src/lib/balanceChecks.ts`), apart from the pure codec like the other side values (MW-252). */
import { BALANCE_CHECKS_KEY, withBalanceCheck, type BalanceChecks } from './balanceChecks';
import { CATEGORY_LOCK, RESTORE_JOURNAL, restorePending } from './fullRestoreStorage';
import { withMetadataClaims } from './metadataClaims';
import type { PersistenceLocks, PersistenceStorage } from './persistence';

/**
 * Stores one wallet's date. The write holds the lock a full restore holds, claims the exact text it
 * replaces, and is refused while a restore is being checked. Nothing is written when the date is
 * already stored. A refusal throws and leaves storage as it was.
 */
export async function recordBalanceCheck(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  walletId: string, day: string): Promise<{ raw: string; checks: BalanceChecks }> {
  if (!locks) throw new Error('Browser ini belum mendukung koordinasi penyimpanan. Coba browser yang mendukung Web Locks.');
  return locks.runExclusive(CATEGORY_LOCK, async () => {
    const raw = storage.getItem(BALANCE_CHECKS_KEY);
    const message = 'Tanggal cek saldo berubah di tab lain.';
    return withMetadataClaims(storage, locks, [{ key: BALANCE_CHECKS_KEY, raw, message }], guarded => {
      if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
      const next = withBalanceCheck(raw, walletId, day);
      if (next.raw !== raw) guarded.setItem(BALANCE_CHECKS_KEY, next.raw);
      return next;
    });
  });
}
