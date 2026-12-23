import { isCurrencyCode } from './currencyCatalog';
import { isValidDate, type Currency, type State } from './finance';

/**
 * MW-335a (idea 102): the costs that come at the start of every semester, such as tuition, books, tools and a
 * residence permit renewal. Each cost keeps the amount the owner expects, the day it is next due and, when known, the
 * day it was last due. With a category, the expenses recorded in that category around the last due day give last
 * semester's figure to compare with.
 *
 * Example: "Buku" Rp600.000 due 2027-02-15, last due 2026-09-15, category Buku. Expenses in Buku from 16 Aug to
 * 15 Oct 2026 (30 days either side) add up to last semester's figure.
 *
 * Kept under its own key, outside the ledger, and written into “Cadangkan semuanya”. Nothing is recorded or moved.
 */
export interface SemesterCost {
  id: string;
  name: string;
  currency: Currency;
  /** Expected amount, in minor units. */
  amount: number;
  /** YYYY-MM-DD the cost is next due. */
  dueOn: string;
  /** YYYY-MM-DD it was last due, for last semester's figure. */
  lastDueOn?: string;
  /** Category whose expenses around `lastDueOn` give last semester's figure. */
  category?: string;
}

export const SEMESTER_COSTS_KEY = 'uangku:semester-costs:v1';
export const SEMESTER_COSTS_LIMIT = 16 * 1024;
const MAX_ROWS = 40;
const MAX_NAME = 60;
const MAX_AMOUNT = 1e15;
/** Days either side of the last due day that count towards last semester's figure. */
export const SEMESTER_WINDOW_DAYS = 30;
const FIELDS = ['id', 'name', 'currency', 'amount', 'dueOn', 'lastDueOn', 'category'] as const;

function invalid(detail = 'format tidak valid.'): Error {
  return new Error(`Biaya awal semester: ${detail}`);
}

function plainRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw invalid();
  const record = value as Record<string, unknown>;
  if (Object.getOwnPropertySymbols(record).length) throw invalid();
  for (const key of Object.getOwnPropertyNames(record)) {
    const descriptor = Object.getOwnPropertyDescriptor(record, key)!;
    if (!Object.hasOwn(descriptor, 'value') || !descriptor.enumerable) throw invalid();
  }
  return record;
}

const validDay = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && isValidDate(value);
const cleanText = (value: string) => value.trim().replace(/\s+/g, ' ');
const plainText = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.length <= max && value === cleanText(value) && value.length > 0 && !/[\u0000-\u001f\u007f]/.test(value);

/** Validates and normalises the list. Unknown fields throw, so a list from a newer version is never overwritten unseen. */
export function validateSemesterCosts(value: unknown): SemesterCost[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw invalid();
  if (value.length > MAX_ROWS) throw invalid(`paling banyak ${MAX_ROWS} biaya.`);
  const ids = new Set<string>();
  const result = value.map((item: unknown) => {
    const record = plainRecord(item);
    if (Object.keys(record).some(key => !(FIELDS as readonly string[]).includes(key))) throw invalid('isi tidak dikenal.');
    const { id, name, currency, amount, dueOn, lastDueOn, category } = record;
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(id) || ids.has(id)) throw invalid('id tidak valid.');
    ids.add(id);
    if (!plainText(name, MAX_NAME)) throw invalid('nama tidak valid.');
    if (typeof currency !== 'string' || !isCurrencyCode(currency)) throw invalid('mata uang tidak valid.');
    if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount <= 0 || amount > MAX_AMOUNT) throw invalid('jumlah tidak valid.');
    if (!validDay(dueOn)) throw invalid('tanggal jatuh tempo tidak valid.');
    const row: SemesterCost = { id, name, currency: currency as Currency, amount, dueOn };
    if (Object.hasOwn(record, 'lastDueOn')) {
      if (!validDay(lastDueOn) || lastDueOn >= dueOn) throw invalid('tanggal semester lalu tidak valid.');
      row.lastDueOn = lastDueOn;
    }
    if (Object.hasOwn(record, 'category')) {
      if (!plainText(category, 80)) throw invalid('kategori tidak valid.');
      row.category = category;
    }
    return row;
  });
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > SEMESTER_COSTS_LIMIT) throw invalid('melewati batas 16 KiB.');
  return result;
}

/** Canonical JSON for storage, or null for an empty list: the key is then removed instead of holding "[]". */
export function serializeSemesterCosts(rows: readonly SemesterCost[]): string | null {
  const checked = validateSemesterCosts([...rows]);
  return checked.length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty list; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredSemesterCosts(raw: string | null): SemesterCost[] {
  if (raw === null) return [];
  if (raw.length > SEMESTER_COSTS_LIMIT) throw new Error('Biaya awal semester tersimpan melewati batas 16 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Biaya awal semester tersimpan tidak dapat dibaca.'); }
  return validateSemesterCosts(value);
}

const dayNumber = (date: string) => Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / 86_400_000;

export interface SemesterCostView {
  /** Days from today to the due day; negative once it has passed. */
  daysLeft: number;
  /**
   * Expenses in the cost's category, in wallets of its currency, from 30 days before to 30 days after the last due
   * day. Null without a category or a last due day.
   */
  last: number | null;
}

/** What the list shows for `row` on `today`. */
export function semesterCostView(state: State, row: SemesterCost, today: string): SemesterCostView {
  const daysLeft = dayNumber(row.dueOn) - dayNumber(today);
  if (!row.category || !row.lastDueOn) return { daysLeft, last: null };
  const centre = dayNumber(row.lastDueOn);
  const wallets = new Set(state.wallets.filter(wallet => wallet.currency === row.currency).map(wallet => wallet.id));
  const last = state.entries.filter(entry => entry.type === 'expense' && entry.category === row.category && wallets.has(entry.walletId)
    && Math.abs(dayNumber(entry.date) - centre) <= SEMESTER_WINDOW_DAYS).reduce((sum, entry) => sum + entry.amount, 0);
  return { daysLeft, last };
}

export interface SemesterTotal { currency: Currency; amount: number; last: number; known: number; costs: number }

/** The expected amount per currency of the costs not yet past, with last semester's figure for the costs that have one. */
export function semesterTotals(state: State, rows: readonly SemesterCost[], today: string): SemesterTotal[] {
  const totals = new Map<Currency, SemesterTotal>();
  for (const row of rows) {
    const view = semesterCostView(state, row, today);
    if (view.daysLeft < 0) continue;
    const total = totals.get(row.currency) ?? { currency: row.currency, amount: 0, last: 0, known: 0, costs: 0 };
    total.amount += row.amount;
    total.costs += 1;
    if (view.last !== null) { total.last += view.last; total.known += 1; }
    totals.set(row.currency, total);
  }
  return [...totals.values()];
}
