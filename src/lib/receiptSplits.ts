import type { Entry } from './finance';

/**
 * MW-235a: one receipt split over several categories (idea 30), for example 300 TL of food and 80 TL of soap
 * from one supermarket receipt. Owner decision of 21 December 2026, “Disimpan terpisah”: the lines live under
 * their own key beside the ledger, keyed by the transaction's id, and the transaction itself is not changed.
 * The category report and the budgets count each line under its own category. A split whose lines no longer add
 * up to the transaction (the amount was edited) or whose transaction is no longer an expense is ignored, so the
 * transaction counts under its own category again. The key exists only while at least one split is set, and it
 * is written into “Cadangkan semuanya”.
 */
export interface ReceiptLine { category: string; amount: number }
export type ReceiptSplits = ReadonlyMap<string, readonly ReceiptLine[]>;

export const RECEIPT_SPLITS_KEY = 'uangku:receipt-splits:v1';
export const RECEIPT_SPLITS_LIMIT = 256 * 1024;
const RECEIPT_MIN_LINES = 2;
export const RECEIPT_MAX_LINES = 10;
const MAX_SPLITS = 2000;

const invalid = (detail = 'format tidak valid.') => new Error(`Pecahan struk: ${detail}`);

function plainRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw invalid();
  const record = value as Record<string, unknown>;
  if (Object.getOwnPropertySymbols(record).length) throw invalid();
  for (const key of Object.keys(record)) {
    const descriptor = Object.getOwnPropertyDescriptor(record, key);
    if (!descriptor || !Object.hasOwn(descriptor, 'value') || !descriptor.enumerable) throw invalid();
  }
  return record;
}

function validateLine(value: unknown): ReceiptLine {
  const record = plainRecord(value);
  if (Object.keys(record).sort().join() !== 'amount,category') throw invalid('isi baris tidak dikenal.');
  if (typeof record.category !== 'string' || record.category.trim() !== record.category || !record.category || record.category.length > 80) throw invalid('nama kategori tidak valid.');
  if (typeof record.amount !== 'number' || !Number.isSafeInteger(record.amount) || record.amount <= 0) throw invalid('nominal baris tidak valid.');
  return { category: record.category, amount: record.amount };
}

/** Checks the lines of one split: 2 to 10 lines, each a category and a positive amount, with a safe total. */
function validateReceiptLines(value: unknown): ReceiptLine[] {
  if (!Array.isArray(value) || value.length < RECEIPT_MIN_LINES || value.length > RECEIPT_MAX_LINES) throw invalid(`satu struk dipecah ke ${RECEIPT_MIN_LINES} sampai ${RECEIPT_MAX_LINES} baris.`);
  const lines = value.map(validateLine);
  if (!Number.isSafeInteger(lines.reduce((sum, line) => sum + line.amount, 0))) throw invalid('jumlah baris melewati batas nominal aman.');
  return lines;
}

/** Validates the stored object of splits, keyed by transaction id. Unknown shapes throw rather than being dropped. */
export function validateReceiptSplits(value: unknown): Map<string, ReceiptLine[]> {
  const record = plainRecord(value);
  const ids = Object.keys(record);
  if (ids.length > MAX_SPLITS) throw invalid(`paling banyak ${MAX_SPLITS} transaksi.`);
  const result = new Map<string, ReceiptLine[]>();
  for (const id of ids) {
    if (!id || id.length > 200 || id === '__proto__') throw invalid('identitas transaksi tidak valid.');
    result.set(id, validateReceiptLines(record[id]));
  }
  return result;
}

/** Canonical JSON for storage, sorted by transaction id, or null with no split: the key is then removed. */
export function serializeReceiptSplits(splits: ReceiptSplits | null): string | null {
  if (!splits || splits.size === 0) return null;
  const ids = [...splits.keys()].sort();
  const record: Record<string, ReceiptLine[]> = {};
  for (const id of ids) record[id] = splits.get(id)!.map(({ category, amount }) => ({ category, amount }));
  validateReceiptSplits(record);
  return JSON.stringify(record);
}

/** A missing key is no split; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredReceiptSplits(raw: string | null): Map<string, ReceiptLine[]> | null {
  if (raw === null) return null;
  if (raw.length > RECEIPT_SPLITS_LIMIT) throw new Error('Pecahan struk tersimpan melewati batas 256 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Pecahan struk tersimpan tidak dapat dibaca.'); }
  return validateReceiptSplits(value);
}

const total = (lines: readonly ReceiptLine[]) => lines.reduce((sum, line) => sum + line.amount, 0);

/** The lines that count for this transaction: only for an expense whose amount still equals their total. */
export function activeReceiptSplit(splits: ReceiptSplits | null | undefined, entry: Entry): readonly ReceiptLine[] | null {
  const lines = splits?.get(entry.id);
  return lines && entry.type === 'expense' && total(lines) === entry.amount ? lines : null;
}

/** A split that is stored for this transaction but no longer counts, because the amount or kind changed. */
export function staleReceiptSplit(splits: ReceiptSplits | null | undefined, entry: Entry): boolean {
  return !!splits?.has(entry.id) && !activeReceiptSplit(splits, entry);
}

/** The splits with this transaction's lines set, or removed with null. */
export function withReceiptSplit(splits: ReceiptSplits | null, id: string, lines: readonly ReceiptLine[] | null): Map<string, ReceiptLine[]> {
  const next = new Map<string, ReceiptLine[]>([...(splits ?? new Map<string, readonly ReceiptLine[]>())].map(([key, value]) => [key, [...value]]));
  if (lines) next.set(id, validateReceiptLines(lines.map(({ category, amount }) => ({ category, amount }))));
  else next.delete(id);
  return next;
}

/** What is left to share out (positive) or shared out too much (negative), for the form. */
export function receiptRemainder(entry: Entry, lines: readonly { amount: number | null }[]): number {
  return entry.amount - lines.reduce((sum, line) => sum + (line.amount ?? 0), 0);
}

/** MW-295: what the first line keeps when the others are typed in, or null when an amount is unreadable or nothing is left. */
export function receiptFirstLineRest(entry: Entry, others: readonly (number | null)[]): number | null {
  if (others.some(amount => amount !== null && !Number.isFinite(amount))) return null;
  const rest = entry.amount - others.reduce<number>((sum, amount) => sum + (amount ?? 0), 0);
  return rest > 0 ? rest : null;
}

/** Lines from the form, checked against the transaction. Throws with a message for the form. */
export function receiptLinesFromForm(entry: Entry, rows: readonly { category: string; amount: number | null }[]): ReceiptLine[] {
  if (rows.some(row => !row.category.trim())) throw new Error('Pilih kategori di setiap baris.');
  if (rows.some(row => row.amount === null || row.amount <= 0)) throw new Error('Isi nominal lebih dari nol di setiap baris.');
  if (rows.length < RECEIPT_MIN_LINES) throw new Error('Pecah ke paling sedikit dua baris.');
  const remainder = receiptRemainder(entry, rows);
  if (remainder !== 0) throw new Error(remainder > 0 ? 'Masih ada sisa yang belum dibagi.' : 'Jumlah baris melebihi nominal transaksi.');
  return validateReceiptLines(rows.map(row => ({ category: row.category.trim(), amount: row.amount })));
}
