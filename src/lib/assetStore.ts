/** MW-184a: the write of the other assets (`src/lib/assets.ts`), apart from the pure codec like the other side values. */
import { parseStoredAssets, serializeAssets, ASSETS_KEY, type ManualAsset } from './assets';
import { CATEGORY_LOCK, RESTORE_JOURNAL, restorePending } from './fullRestoreStorage';
import { withMetadataClaims } from './metadataClaims';
import type { PersistenceLocks, PersistenceStorage } from './persistence';

/**
 * Stores the whole list, or removes the key when it is empty. The write holds the lock a full restore holds,
 * claims the exact text the card was built on (`expectedRaw`) and is refused when that text has changed in the
 * meantime or while a restore is being checked. Nothing is written when the text would stay the same. A
 * refusal throws and leaves storage as it was.
 */
export async function saveAssets(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  next: readonly ManualAsset[], expectedRaw: string | null): Promise<{ raw: string | null; assets: ManualAsset[] }> {
  const raw = serializeAssets(next);
  const assets = parseStoredAssets(raw);
  if (!locks) throw new Error('Browser ini belum mendukung koordinasi penyimpanan. Coba browser yang mendukung Web Locks.');
  const message = 'Aset lain berubah di tab lain. Muat ulang halaman sebelum menyimpan.';
  return locks.runExclusive(CATEGORY_LOCK, () => withMetadataClaims(storage, locks, [{ key: ASSETS_KEY, raw: expectedRaw, message }], guarded => {
    if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
    if (raw !== expectedRaw) {
      if (raw === null) guarded.removeItem(ASSETS_KEY);
      else guarded.setItem(ASSETS_KEY, raw);
    }
    return { raw, assets };
  }));
}
