/** MW-196a: the write of the shared bills (`src/lib/friendSplits.ts`), apart from the pure codec like the other side values. */
import { parseStoredFriendSplits, serializeFriendSplits, FRIEND_SPLITS_KEY, type SplitBill } from './friendSplits';
import { CATEGORY_LOCK, RESTORE_JOURNAL, restorePending } from './fullRestoreStorage';
import { withMetadataClaims } from './metadataClaims';
import type { PersistenceLocks, PersistenceStorage } from './persistence';

/**
 * Stores the whole list, or removes the key when it is empty. The write holds the lock a full restore holds,
 * claims the exact text the card was built on (`expectedRaw`) and is refused when that text has changed in the
 * meantime or while a restore is being checked. Nothing is written when the text would stay the same. A
 * refusal throws and leaves storage as it was.
 */
export async function saveFriendSplits(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  next: readonly SplitBill[], expectedRaw: string | null): Promise<{ raw: string | null; bills: SplitBill[] }> {
  const raw = serializeFriendSplits(next);
  const bills = parseStoredFriendSplits(raw);
  if (!locks) throw new Error('Browser ini belum mendukung koordinasi penyimpanan. Coba browser yang mendukung Web Locks.');
  const message = 'Patungan berubah di tab lain. Muat ulang halaman sebelum menyimpan.';
  return locks.runExclusive(CATEGORY_LOCK, () => withMetadataClaims(storage, locks, [{ key: FRIEND_SPLITS_KEY, raw: expectedRaw, message }], guarded => {
    if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
    if (raw !== expectedRaw) {
      if (raw === null) guarded.removeItem(FRIEND_SPLITS_KEY);
      else guarded.setItem(FRIEND_SPLITS_KEY, raw);
    }
    return { raw, bills };
  }));
}
