import { UNCATEGORIZED } from './categorySettings';
import { isCurrencyCode } from './currencyCatalog';
import { isValidDate, type Currency, type Entry } from './finance';
import { addMonths } from './debts';
import { activeReceiptSplit, type ReceiptSplits } from './receiptSplits';
import { isExcludedFromReport, type ReportExclusions } from './reportExclusions';
import { noteTags } from './tags';
import type { SourceDocument } from './sourceModel';

/**
 * MW-339a (idea 107) “Laporan buatan sendiri”: the person picks what is counted (spending, income or both), how it is
 * grouped (category, wallet, tag or month), the dates and the chart, and keeps the report to open again. This file
 * only reads; the saved reports have their own key (MW-339b).
 *
 * Only confirmed income and spending count, in wallets of one currency, as in the other reports: transfers,
 * corrections and rows that still wait for a check stay out, and so do transactions left out of reports. A split
 * receipt counts each line in its own category.
 *
 * Saved reports are kept under their own key, outside the ledger, and written into “Cadangkan semuanya”.
 */

export type ReportMeasure = 'expense' | 'income' | 'net';
export type ReportGroup = 'category' | 'wallet' | 'tag' | 'month';
export type ReportShape = 'bars' | 'table';
/** The last `last` months, this month included, or fixed dates. */
export type ReportRange = { last: number } | { from: string; to: string };
export interface ReportDefinition {
  measure: ReportMeasure;
  group: ReportGroup;
  currency: Currency;
  range: ReportRange;
  shape: ReportShape;
}

export const REPORT_LAST_MONTHS = [1, 3, 6, 12, 24] as const;
const NO_TAG = 'Tanpa tag';

interface ReportRow {
  /** Category, wallet id, tag or `YYYY-MM`. */
  key: string;
  label: string;
  income: number;
  expense: number;
  /** Income minus spending for “net”, otherwise the measure itself. */
  value: number;
}
export interface ReportResult {
  from: string;
  to: string;
  rows: ReportRow[];
  /** The measure over every counted transaction. With tags a transaction with two tags is in two rows but counted here once. */
  total: number;
  transactions: number;
}

/** First and last day the report reads; the end is never after today. */
export function reportDates(range: ReportRange, today: string): { from: string; to: string } {
  if (!isValidDate(today)) throw new RangeError('Tanggal hari ini tidak valid.');
  if ('last' in range) {
    if (!Number.isSafeInteger(range.last) || range.last < 1 || range.last > 24) throw new RangeError('Jumlah bulan laporan harus 1 sampai 24.');
    return { from: `${addMonths(today.slice(0, 7), 1 - range.last)}-01`, to: today };
  }
  if (!isValidDate(range.from) || !isValidDate(range.to)) throw new RangeError('Tanggal laporan tidak valid.');
  if (range.from > range.to) throw new RangeError('Tanggal awal laporan harus sebelum tanggal akhirnya.');
  return { from: range.from, to: range.to < today ? range.to : today };
}

function months(from: string, to: string): string[] {
  const list: string[] = [];
  for (let at = from.slice(0, 7); at <= to.slice(0, 7); at = addMonths(at, 1)) list.push(at);
  return list;
}

const bySign = (type: Entry['type']): 'income' | 'expense' | null => type === 'income' ? 'income' : type === 'expense' ? 'expense' : null;

/** Runs a report on the ledger as it is now. */
export function runReport(data: SourceDocument, definition: ReportDefinition, today: string,
  options: { splits?: ReceiptSplits | null; excluded?: ReportExclusions | null } = {}): ReportResult {
  const { from, to } = reportDates(definition.range, today);
  const { measure, group } = definition;
  const wallets = new Map(data.state.wallets.filter(wallet => wallet.currency === definition.currency).map(wallet => [wallet.id, wallet.name]));
  const rows = new Map<string, ReportRow>();
  const row = (key: string, label: string): ReportRow => {
    let found = rows.get(key);
    if (!found) rows.set(key, found = { key, label, income: 0, expense: 0, value: 0 });
    return found;
  };
  if (group === 'month' && from <= to) for (const month of months(from, to)) row(month, month);
  let income = 0, expense = 0, transactions = 0;
  for (const entry of data.state.entries) {
    const side = bySign(entry.type);
    if (!side || (measure !== 'net' && side !== measure)) continue;
    if (!wallets.has(entry.walletId) || !isValidDate(entry.date) || entry.date < from || entry.date > to) continue;
    if (!Number.isSafeInteger(entry.amount) || entry.amount <= 0 || isExcludedFromReport(options.excluded, entry)) continue;
    transactions += 1;
    if (side === 'income') income += entry.amount; else expense += entry.amount;
    const parts: Array<[string, string, number]> = [];
    if (group === 'category') {
      const lines = activeReceiptSplit(options.splits, entry);
      if (lines) for (const line of lines) parts.push([line.category, line.category, line.amount]);
      else { const name = entry.category.trim() || UNCATEGORIZED; parts.push([name, name, entry.amount]); }
    } else if (group === 'wallet') parts.push([entry.walletId, wallets.get(entry.walletId) ?? entry.walletId, entry.amount]);
    else if (group === 'month') parts.push([entry.date.slice(0, 7), entry.date.slice(0, 7), entry.amount]);
    else {
      const tags = noteTags(entry.note);
      if (tags.length === 0) parts.push(['', NO_TAG, entry.amount]);
      for (const tag of tags) parts.push([tag, `#${tag}`, entry.amount]);
    }
    for (const [key, label, amount] of parts) row(key, label)[side] += amount;
  }
  if (!Number.isSafeInteger(income) || !Number.isSafeInteger(expense)) throw new RangeError('Total laporan melewati batas nominal aman.');
  const list = [...rows.values()];
  for (const item of list) item.value = measure === 'income' ? item.income : measure === 'expense' ? item.expense : item.income - item.expense;
  if (group !== 'month') list.sort((a, b) => Math.abs(b.value) - Math.abs(a.value) || a.label.localeCompare(b.label, 'id-ID'));
  const total = measure === 'income' ? income : measure === 'expense' ? expense : income - expense;
  return { from, to, rows: list, total, transactions };
}

/** A report kept to open again. */
export interface SavedReport extends ReportDefinition {
  id: string;
  name: string;
}

export const CUSTOM_REPORTS_KEY = 'uangku:custom-reports:v1';
export const CUSTOM_REPORTS_LIMIT = 16 * 1024;
const MAX_REPORTS = 20;
const MAX_NAME = 60;
const MEASURES: readonly ReportMeasure[] = ['expense', 'income', 'net'];
const GROUPS: readonly ReportGroup[] = ['category', 'wallet', 'tag', 'month'];
const SHAPES: readonly ReportShape[] = ['bars', 'table'];
const FIELDS = ['id', 'name', 'measure', 'group', 'currency', 'range', 'shape'] as const;

function invalid(detail = 'format tidak valid.'): Error {
  return new Error(`Laporan buatan sendiri: ${detail}`);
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

function validRange(value: unknown): ReportRange {
  const record = plainRecord(value);
  const keys = Object.keys(record).sort().join(',');
  if (keys === 'last') {
    const { last } = record;
    if (typeof last !== 'number' || !(REPORT_LAST_MONTHS as readonly number[]).includes(last)) throw invalid('jumlah bulan tidak valid.');
    return { last };
  }
  if (keys === 'from,to') {
    const { from, to } = record;
    if (!validDay(from) || !validDay(to) || from > to) throw invalid('tanggal tidak valid.');
    return { from, to };
  }
  throw invalid('rentang tanggal tidak valid.');
}

/** Validates and normalises the list. Unknown fields throw, so a list from a newer version is never overwritten unseen. */
export function validateCustomReports(value: unknown): SavedReport[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw invalid();
  if (value.length > MAX_REPORTS) throw invalid(`paling banyak ${MAX_REPORTS} laporan.`);
  const ids = new Set<string>();
  const result = value.map((item: unknown): SavedReport => {
    const record = plainRecord(item);
    if (Object.keys(record).some(key => !(FIELDS as readonly string[]).includes(key))) throw invalid('isi tidak dikenal.');
    const { id, name, measure, group, currency, range, shape } = record;
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(id) || ids.has(id)) throw invalid('id tidak valid.');
    ids.add(id);
    if (!plainText(name, MAX_NAME)) throw invalid('nama tidak valid.');
    if (typeof measure !== 'string' || !(MEASURES as readonly string[]).includes(measure)) throw invalid('yang dihitung tidak valid.');
    if (typeof group !== 'string' || !(GROUPS as readonly string[]).includes(group)) throw invalid('pengelompokan tidak valid.');
    if (typeof currency !== 'string' || !isCurrencyCode(currency)) throw invalid('mata uang tidak valid.');
    if (typeof shape !== 'string' || !(SHAPES as readonly string[]).includes(shape)) throw invalid('bentuk tidak valid.');
    return { id, name, measure: measure as ReportMeasure, group: group as ReportGroup, currency: currency as Currency, range: validRange(range), shape: shape as ReportShape };
  });
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > CUSTOM_REPORTS_LIMIT) throw invalid('melewati batas 16 KiB.');
  return result;
}

/** Canonical JSON for storage, or null for an empty list: the key is then removed instead of holding "[]". */
export function serializeCustomReports(rows: readonly SavedReport[]): string | null {
  const checked = validateCustomReports([...rows]);
  return checked.length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty list; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredCustomReports(raw: string | null): SavedReport[] {
  if (raw === null) return [];
  if (raw.length > CUSTOM_REPORTS_LIMIT) throw new Error('Laporan buatan sendiri tersimpan melewati batas 16 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Laporan buatan sendiri tersimpan tidak dapat dibaca.'); }
  return validateCustomReports(value);
}

/** Adds the report, or replaces the one with the same id. A second report with the same name is refused. */
export function putCustomReport(rows: readonly SavedReport[], report: SavedReport): SavedReport[] {
  const name = cleanText(report.name);
  if (!name) throw new Error('Isi nama laporan.');
  const key = name.toLocaleLowerCase('id-ID');
  if (rows.some(row => row.id !== report.id && row.name.toLocaleLowerCase('id-ID') === key)) throw new Error(`Laporan bernama “${name}” sudah ada.`);
  const next = { ...report, name };
  const exists = rows.some(row => row.id === report.id);
  if (!exists && rows.length >= MAX_REPORTS) throw new Error(`Laporan tersimpan paling banyak ${MAX_REPORTS}. Hapus satu dulu.`);
  return validateCustomReports(exists ? rows.map(row => row.id === report.id ? next : row) : [...rows, next]);
}

/** The list without that report. */
export function removeCustomReport(rows: readonly SavedReport[], id: string): SavedReport[] {
  return rows.filter(row => row.id !== id);
}
