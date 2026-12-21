/** MW-202a: the write of the official inflation rates (`src/lib/personalInflation.ts`), apart from the pure codec like the other side values. */
import { OFFICIAL_INFLATION_KEY, parseStoredOfficialInflation, serializeOfficialInflation, type OfficialInflation } from './personalInflation';
import { CATEGORY_LOCK, RESTORE_JOURNAL, restorePending } from './fullRestoreStorage';
import { withMetadataClaims } from './metadataClaims';
import type { PersistenceLocks, PersistenceStorage } from './persistence';

/**
 * Stores the rates, or removes the key when none is left. The write holds the lock a full restore holds, claims the
 * exact text the card was built on (`expectedRaw`) and is refused when that text has changed in the meantime or while
 * a restore is being checked. A refusal throws and leaves storage as it was.
 */
export async function saveOfficialInflation(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  next: OfficialInflation, expectedRaw: string | null): Promise<{ raw: string | null; rates: OfficialInflation }> {
  const raw = serializeOfficialInflation(next);
  const rates = parseStoredOfficialInflation(raw);
  if (!locks) throw new Error('Browser ini belum mendukung koordinasi penyimpanan. Coba browser yang mendukung Web Locks.');
  const message = 'Inflasi resmi berubah di tab lain. Muat ulang halaman sebelum menyimpan.';
  return locks.runExclusive(CATEGORY_LOCK, () => withMetadataClaims(storage, locks, [{ key: OFFICIAL_INFLATION_KEY, raw: expectedRaw, message }], guarded => {
    if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
    if (raw !== expectedRaw) {
      if (raw === null) guarded.removeItem(OFFICIAL_INFLATION_KEY);
      else guarded.setItem(OFFICIAL_INFLATION_KEY, raw);
    }
    return { raw, rates };
  }));
}
