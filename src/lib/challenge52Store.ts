/** MW-207a: the write of the 52-week challenge (`src/lib/challenge52.ts`), apart from the pure codec like the other side values. */
import { parseStoredChallenge52, serializeChallenge52, CHALLENGE52_KEY, type Challenge52 } from './challenge52';
import { CATEGORY_LOCK, RESTORE_JOURNAL, restorePending } from './fullRestoreStorage';
import { withMetadataClaims } from './metadataClaims';
import type { PersistenceLocks, PersistenceStorage } from './persistence';

/**
 * Stores the setting, or removes the key for none. The write holds the lock a full restore holds, claims the
 * exact text the card was built on (`expectedRaw`) and is refused when that text has changed in the meantime
 * or while a restore is being checked. Nothing is written when the text would stay the same. A refusal throws
 * and leaves storage as it was.
 */
export async function saveChallenge52(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  next: Challenge52 | null, expectedRaw: string | null): Promise<{ raw: string | null; setting: Challenge52 | null }> {
  const raw = serializeChallenge52(next);
  const setting = parseStoredChallenge52(raw);
  if (!locks) throw new Error('Browser ini belum mendukung koordinasi penyimpanan. Coba browser yang mendukung Web Locks.');
  const message = 'Tantangan 52 minggu berubah di tab lain. Muat ulang halaman sebelum menyimpan.';
  return locks.runExclusive(CATEGORY_LOCK, () => withMetadataClaims(storage, locks, [{ key: CHALLENGE52_KEY, raw: expectedRaw, message }], guarded => {
    if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
    if (raw !== expectedRaw) {
      if (raw === null) guarded.removeItem(CHALLENGE52_KEY);
      else guarded.setItem(CHALLENGE52_KEY, raw);
    }
    return { raw, setting };
  }));
}
