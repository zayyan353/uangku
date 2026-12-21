/**
 * MW-234a: how much the Ringkasan page shows. “Lengkap” is every card, as before; “Sederhana” keeps the balance,
 * the safe-to-spend line, money in and out, categories with their budgets and the latest transactions, and folds
 * the other cards away. Kept under its own key beside the ledger (owner decision of 15 December 2026,
 * “Pengaturan terpisah”) and written into “Cadangkan semuanya”. The key exists only while “Sederhana” is chosen:
 * “Lengkap” is the default and removes it. Nothing here changes the ledger.
 */
export type OverviewMode = 'lengkap' | 'sederhana';
export interface ViewMode { overview: OverviewMode }

export const VIEW_MODE_KEY = 'uangku:view-mode:v1';
export const VIEW_MODE_LIMIT = 256;
export const OVERVIEW_MODES: readonly OverviewMode[] = ['lengkap', 'sederhana'];

const invalid = (detail = 'format tidak valid.') => new Error(`Mode tampilan: ${detail}`);

/** Validates the setting. Unknown fields throw rather than being dropped, so a newer value is never overwritten unseen. */
export function validateViewMode(value: unknown): ViewMode {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw invalid();
  const record = value as Record<string, unknown>;
  if (Object.getOwnPropertySymbols(record).length || Object.keys(record).join() !== 'overview') throw invalid('isi tidak dikenal.');
  const descriptor = Object.getOwnPropertyDescriptor(record, 'overview');
  if (!descriptor || !Object.hasOwn(descriptor, 'value') || !descriptor.enumerable) throw invalid();
  if (typeof record.overview !== 'string' || !(OVERVIEW_MODES as readonly string[]).includes(record.overview)) throw invalid('pilihan tidak dikenal.');
  return { overview: record.overview as OverviewMode };
}

/** Canonical JSON for storage, or null for the default “Lengkap”: the key is then removed. */
export function serializeViewMode(mode: ViewMode | null): string | null {
  if (!mode) return null;
  const { overview } = validateViewMode({ ...mode });
  return overview === 'lengkap' ? null : JSON.stringify({ overview });
}

/** A missing key is the default; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredViewMode(raw: string | null): ViewMode | null {
  if (raw === null) return null;
  if (raw.length > VIEW_MODE_LIMIT) throw new Error('Mode tampilan tersimpan melewati batas.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Mode tampilan tersimpan tidak dapat dibaca.'); }
  return validateViewMode(value);
}

/** The Ringkasan mode in effect: the default when nothing is stored. */
export const overviewMode = (mode: ViewMode | null): OverviewMode => mode?.overview ?? 'lengkap';
