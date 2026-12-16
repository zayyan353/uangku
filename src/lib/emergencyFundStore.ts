/** MW-200a: the write of the emergency fund targets (`src/li./emergencyFund.ts`), apart from the pure codec like the other side values. */
import { parseStoredEmergencyFund, serializeEmergencyFund, EMERGENCY_FUND_KEY, type EmergencyFund } from './emergencyFund';
import { CATEGORY_LOCK, RESTORE_JOURNAL, restorePending } from './fullRestoreStorage';
import { withMetadataClaims } from './metadataClaims';
import type { PersistenceLocks, PersistenceStorage } from './persistence';

/**
 * Stores the record, or removes the key when it is empty. The write holds the lock a full restore holds,
 * claims the exact text the card was built on (`expectedRaw`) and is refused when that text has changed in the
 * meantime or while a restore is being checked. Nothing is written when the text would stay the same. A
 * refusal throws and leaves storage as it was.
 */
export async function saveEmergencyFund(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  next: EmergencyFund, expectedRaw: string | null): Promise<{ raw: string | null; value: EmergencyFund }> {
  const raw = serializeEmergencyFund(next);
  const value = parseStoredEmergencyFund(raw);
  if (!locks) throw new Error('Browser ini belum mendukung koordinasi penyimpanan. Coba browser yang mendukung Web Locks.');
  const message = 'Dana darurat berubah di tab lain. Muat ulang halaman sebelum menyimpan.';
  return locks.runExclusive(CATEGORY_LOCK, () => withMetadataClaims(storage, locks, [{ key: EMERGENCY_FUND_KEY, raw: expectedRaw, message }], guarded => {
    if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
    if (raw !== expectedRaw) {
      if (raw === null) guarded.removeItem(EMERGENCY_FUND_KEY);
      else guarded.setItem(EMERGENCY_FUND_KEY, raw);
    }
    return { raw, value };
  }));
}
