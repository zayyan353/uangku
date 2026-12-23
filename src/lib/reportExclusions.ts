/**
 * MW-324a (idea 106): transactions the owner leaves out of the report, for example a laptop bought once, a ticket
 * home or money held for someone else, so they do not distort the category totals, budgets and trends. The
 * balances still count them: the money did leave or reach the account.
 *
 * Kept under its own key beside the ledger, keyed by transaction id, so the transaction itself is not changed
 * (the same choice as the receipt splits, owner decision of 21 December 2026, “Disimpan terpisah”), and written
 * into “Cadangkan semuanya” (owner decision of 15 December 2026). The key does not exist until a transaction is
 * excluded and is removed with the last one. An id whose transaction is gone, or is no longer an expense or an
 * income, is kept but has no effect, so it applies again if the transaction comes back from a backup.
 */
import type { Entry } from './finance';

export type ReportExclusions = ReadonlySet<string>;

export const REPORT_EXCLUSIONS_KEY = 'uangku:report-exclusions:v1';
export const REPORT_EXCLUSIONS_LIMIT = 128 * 1024;
const MAX_EXCLUSIONS = 2000;

const invalid = (detail = 'format tidak valid.') => new Error(`Transaksi dikecualikan: ${detail}`);
const validId = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 200
  && value.trim() === value && !/[\u0000-\u001f\u007f]/.test(value);

/**
 * Validates the stored list and returns it sorted, so equal sets serialise identically. Unknown shapes throw
 * rather than being dropped, so a list from a newer version is never overwritten unseen.
 */
export function validateReportExclusions(value: unknown): string[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw invalid();
  if (value.length > MAX_EXCLUSIONS) throw invalid(`paling banyak ${MAX_EXCLUSIONS} transaksi.`);
  const seen = new Set<string>();
  for (const id of value) {
    if (!validId(id)) throw invalid('identitas transaksi tidak valid.');
    if (seen.has(id)) throw invalid('ada transaksi ganda.');
    seen.add(id);
  }
  const result = [...seen].sort();
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > REPORT_EXCLUSIONS_LIMIT) throw invalid('melewati batas 128 KiB.');
  return result;
}

/** Canonical JSON for storage, or null for an empty set: the key is then removed instead of holding "[]". */
export function serializeReportExclusions(ids: Iterable<string>): string | null {
  const checked = validateReportExclusions([...ids]);
  return checked.length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty set; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredReportExclusions(raw: string | null): Set<string> {
  if (raw === null) return new Set();
  if (raw.length > REPORT_EXCLUSIONS_LIMIT) throw new Error('Daftar transaksi dikecualikan melewati batas 128 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Daftar transaksi dikecualikan tidak dapat dibaca.'); }
  return new Set(validateReportExclusions(value));
}

/** Only an expense or an income can be left out; a transfer or a balance fix never counts as spending or income anyway. */
export function canExcludeFromReport(entry: Pick<Entry, 'type'>): boolean {
  return entry.type === 'expense' || entry.type === 'income';
}

/** Whether this transaction is left out of the report right now. */
export function isExcludedFromReport(exclusions: ReportExclusions | null | undefined, entry: Pick<Entry, 'id' | 'type'>): boolean {
  return !!exclusions?.has(entry.id) && canExcludeFromReport(entry);
}

/** Adds or removes one transaction. Throws with a message for the detail view when the limit is reached. */
export function withReportExclusion(exclusions: ReportExclusions | null | undefined, id: string, on: boolean): Set<string> {
  const next = new Set(exclusions ?? []);
  if (on) {
    if (!next.has(id) && next.size >= MAX_EXCLUSIONS) throw new Error(`Sudah ada ${MAX_EXCLUSIONS} transaksi yang dikecualikan. Masukkan lagi salah satunya dulu.`);
    next.add(id);
  } else next.delete(id);
  return new Set(validateReportExclusions([...next]));
}
