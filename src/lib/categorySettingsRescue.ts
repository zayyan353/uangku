import { effectiveCategorySettings } from './categorySettingsUpgrade';
import { NewerVersionError } from './newerVersion';

/** Side copy of stored category settings this build could not read, written just before a save replaces them. */
export const UNREADABLE_CATEGORIES_KEY = 'uangku:categories:v1:unreadable';
export const unreadableCopyRefused = 'Salinan pengaturan lama belum dapat disimpan di browser ini, jadi pengaturan lama tidak diganti. Kosongkan ruang penyimpanan lalu coba lagi.';

/** True for stored text that is present, not from a newer Uangku, and still fails to load. */
export function isUnreadableCategorySettings(raw: string | null): raw is string {
  if (raw === null) return false;
  try { effectiveCategorySettings(raw); return false; }
  catch (error) { return !(error instanceof NewerVersionError); }
}

/**
 * Call under the category lock, before the settings key is written. Readable settings write nothing.
 * A refused copy throws, so the unreadable text stays where it is.
 */
export function keepUnreadableCategorySettings(storage: Pick<Storage, 'getItem' | 'setItem'>, raw: string | null): void {
  if (!isUnreadableCategorySettings(raw)) return;
  try {
    if (storage.getItem(UNREADABLE_CATEGORIES_KEY) !== raw) storage.setItem(UNREADABLE_CATEGORIES_KEY, raw);
    if (storage.getItem(UNREADABLE_CATEGORIES_KEY) === raw) return;
  } catch { /* reported below */ }
  throw Error(unreadableCopyRefused);
}

export function unreadableCategorySettingsFileName(now = new Date()): string {
  return `uangku-pengaturan-kategori-lama-mentah-${now.toISOString().slice(0, 10)}.txt`;
}
