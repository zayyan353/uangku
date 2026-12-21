/** MW-205a: the write of the monthly reflection (`src/lib/kakeibo.ts`), apart from the pure codec like the other side values. */
import { parseStoredKakeibo, serializeKakeibo, KAKEIBO_KEY, type KakeiboSetting } from './kakeibo';
import { CATEGORY_LOCK, RESTORE_JOURNAL, restorePending } from './fullRestoreStorage';
import { withMetadataClaims } from './metadataClaims';
import type { PersistenceLocks, PersistenceStorage } from './persistence';

/**
 * Stores the setting, or removes the key for none. The write holds the lock a full restore holds, claims the
 * exact text the card was built on (`expectedRaw`) and is refused when that text has changed in the meantime
 * or while a restore is being checked. Nothing is written when the text would stay the same. A refusal throws
 * and leaves storage as it was.
 */
export async function saveKakeibo(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  next: KakeiboSetting | null, expectedRaw: string | null): Promise<{ raw: string | null; setting: KakeiboSetting | null }> {
  const raw = serializeKakeibo(next);
  const setting = parseStoredKakeibo(raw);
  if (!locks) throw new Error('Browser ini belum mendukung koordinasi penyimpanan. Coba browser yang mendukung Web Locks.');
  const message = 'Refleksi bulanan berubah di tab lain. Muat ulang halaman sebelum menyimpan.';
  return locks.runExclusive(CATEGORY_LOCK, () => withMetadataClaims(storage, locks, [{ key: KAKEIBO_KEY, raw: expectedRaw, message }], guarded => {
    if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
    if (raw !== expectedRaw) {
      if (raw === null) guarded.removeItem(KAKEIBO_KEY);
      else guarded.setItem(KAKEIBO_KEY, raw);
    }
    return { raw, setting };
  }));
}
