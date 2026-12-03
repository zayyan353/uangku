/**
 * MW-174: the writes of the reference rates (MW-132b) and the investment values (MW-159b). They live apart from the
 * two codec modules, which the full backup reader uses, so that reading a backup does not depend on the storage locks
 * and the persistence controller (that would close an import cycle through fullBackup and persistence).
 */
import { CATEGORY_LOCK, RESTORE_JOURNAL, restorePending } from './fullRestoreStorage';
import { INVESTMENT_VALUES_KEY, parseStoredInvestmentValues, serializeInvestmentValues, type InvestmentValues } from './investmentValues';
import { withMetadataClaims } from './metadataClaims';
import type { PersistenceLocks, PersistenceStorage } from './persistence';
import { parseStoredReferenceRates, REFERENCE_RATES_KEY, serializeReferenceRates, type ReferenceRates } from './referenceRates';

/**
 * Replaces the stored settings, or removes the key when `next` has no rate. `expectedRaw` is the stored
 * text the form was built from: if another tab changed it since, nothing is written. The write holds
 * the lock a full restore holds, claims the exact text it replaces, and is refused while a restore is
 * being checked. A refusal throws and leaves storage as it was.
 */
export async function saveReferenceRates(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  expectedRaw: string | null, next: ReferenceRates | null): Promise<{ raw: string | null; settings: ReferenceRates | null }> {
  if (!locks) throw new Error('Browser ini belum mendukung koordinasi penyimpanan. Coba browser yang mendukung Web Locks.');
  const raw = serializeReferenceRates(next);
  return locks.runExclusive(CATEGORY_LOCK, async () => {
    const message = 'Kurs acuan berubah di tab lain. Isian diganti dengan kurs terbaru; periksa lalu simpan lagi.';
    return withMetadataClaims(storage, locks, [{ key: REFERENCE_RATES_KEY, raw: expectedRaw, message }], guarded => {
      if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
      if (raw !== expectedRaw) {
        if (raw === null) guarded.removeItem(REFERENCE_RATES_KEY);
        else guarded.setItem(REFERENCE_RATES_KEY, raw);
      }
      return { raw, settings: parseStoredReferenceRates(raw) };
    });
  });
}

/**
 * Stores the whole map. The write holds the lock a full restore holds, claims the exact text the form was
 * built on (`expectedRaw`) and is refused when that text has changed in the meantime or while a restore is
 * being checked. Nothing is written when the text would stay the same. A refusal throws and leaves storage
 * as it was.
 */
export async function saveInvestmentValues(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  next: InvestmentValues, expectedRaw: string | null): Promise<{ raw: string | null; values: InvestmentValues }> {
  const raw = serializeInvestmentValues(next);
  const values = parseStoredInvestmentValues(raw);
  if (!locks) throw new Error('Browser ini belum mendukung koordinasi penyimpanan. Coba browser yang mendukung Web Locks.');
  const message = 'Nilai investasi berubah di tab lain. Muat ulang halaman sebelum menyimpan.';
  return locks.runExclusive(CATEGORY_LOCK, () => withMetadataClaims(storage, locks, [{ key: INVESTMENT_VALUES_KEY, raw: expectedRaw, message }], guarded => {
    if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
    if (raw !== expectedRaw) {
      if (raw === null) guarded.removeItem(INVESTMENT_VALUES_KEY);
      else guarded.setItem(INVESTMENT_VALUES_KEY, raw);
    }
    return { raw, values };
  }));
}
