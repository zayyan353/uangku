/** MW-334a: the write of the wallet interest rates (`src/lib/walletInterest.ts`), apart from the pure codec like the other side values. */
import { parseStoredWalletInterest, serializeWalletInterest, WALLET_INTEREST_KEY, type WalletInterest } from './walletInterest';
import { CATEGORY_LOCK, RESTORE_JOURNAL, restorePending } from './fullRestoreStorage';
import { withMetadataClaims } from './metadataClaims';
import type { PersistenceLocks, PersistenceStorage } from './persistence';

/**
 * Stores the whole list, or removes the key when it is empty. The write holds the lock a full restore holds,
 * claims the exact text the list was built on (`expectedRaw`) and is refused when that text has changed in the
 * meantime or while a restore is being checked. Nothing is written when the text would stay the same. A
 * refusal throws and leaves storage as it was.
 */
export async function saveWalletInterest(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  next: readonly WalletInterest[], expectedRaw: string | null): Promise<{ raw: string | null; rows: WalletInterest[] }> {
  const raw = serializeWalletInterest(next);
  const rows = parseStoredWalletInterest(raw);
  if (!locks) throw new Error('Browser ini belum mendukung koordinasi penyimpanan. Coba browser yang mendukung Web Locks.');
  const message = 'Bunga dompet berubah di tab lain. Muat ulang halaman sebelum menyimpan.';
  return locks.runExclusive(CATEGORY_LOCK, () => withMetadataClaims(storage, locks, [{ key: WALLET_INTEREST_KEY, raw: expectedRaw, message }], guarded => {
    if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
    if (raw !== expectedRaw) {
      if (raw === null) guarded.removeItem(WALLET_INTEREST_KEY);
      else guarded.setItem(WALLET_INTEREST_KEY, raw);
    }
    return { raw, rows };
  }));
}
