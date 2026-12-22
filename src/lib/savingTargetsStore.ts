/** MW-232a: the write of the saving targets (`src/lib/savingTargets.ts`), apart from the pure codec like the other side values. */
import { parseStoredSavingTargets, serializeSavingTargets, SAVING_TARGETS_KEY, type SavingTarget } from './savingTargets';
import { CATEGORY_LOCK, RESTORE_JOURNAL, restorePending } from './fullRestoreStorage';
import { withMetadataClaims } from './metadataClaims';
import type { PersistenceLocks, PersistenceStorage } from './persistence';

/**
 * Stores the list, or removes the key when it is empty. The write holds the lock a full restore holds, claims the
 * exact text the card was built on (`expectedRaw`) and is refused when that text has changed in the meantime
 * or while a restore is being checked. Nothing is written when the text would stay the same. A refusal throws
 * and leaves storage as it was.
 */
export async function saveSavingTargets(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  next: SavingTarget[], expectedRaw: string | null): Promise<{ raw: string | null; targets: SavingTarget[] }> {
  const raw = serializeSavingTargets(next);
  const value = parseStoredSavingTargets(raw);
  if (!locks) throw new Error('Browser ini belum mendukung koordinasi penyimpanan. Coba browser yang mendukung Web Locks.');
  const message = 'Target hemat berubah di tab lain. Muat ulang halaman sebelum menyimpan.';
  return locks.runExclusive(CATEGORY_LOCK, () => withMetadataClaims(storage, locks, [{ key: SAVING_TARGETS_KEY, raw: expectedRaw, message }], guarded => {
    if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
    if (raw !== expectedRaw) {
      if (raw === null) guarded.removeItem(SAVING_TARGETS_KEY);
      else guarded.setItem(SAVING_TARGETS_KEY, raw);
    }
    return { raw, targets: value };
  }));
}
