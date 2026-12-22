import { isCurrencyCode } from './currencyCatalog';
import { addMonths } from './debts';
import { isValidDate, walletBalanceAt, type Currency, type State } from './finance';
import type { NetWorthRow } from './netWorth';
import { holdingSummary, type PortfolioHolding } from './portfolio';
import type { PostingContext } from './transferPostings';

/**
 * MW-184b: the values Uangku cannot work out from the ledger, written down once a month per currency so the
 * net worth and the portfolio can be drawn over time: the investment value, the other assets, the portfolio at
 * the typed prices and at cost, and the debts still to pay. Owner decision of 22 December 2026: “Simpan
 * riwayatnya”, so the history starts on the day this version first runs and nothing earlier is guessed.
 *
 * One entry per currency and month; the latest values of a month replace the earlier ones of that month, with
 * the day they were seen. Kept under its own key, outside the ledger, and written into “Cadangkan semuanya”
 * (owner decision of 15 December 2026). The key does not exist until a first entry is recorded.
 *
 * Example (sample): { currency: 'IDR', month: '2026-12', date: '2026-12-22', investments: 2000000000,
 * assets: 500000000, portfolio: 120000000, portfolioCost: 100000000, debts: 300000000 }.
 */
export interface ValueHistoryEntry {
  currency: Currency;
  /** YYYY-MM. */
  month: string;
  /** The day these values were seen, inside `month`. */
  date: string;
  investments: number;
  assets: number;
  /** Portfolio at the typed prices, at cost where no price is typed. */
  portfolio: number;
  /** What the units still held cost, at average cost. */
  portfolioCost: number;
  debts: number;
}

export const VALUE_HISTORY_KEY = 'uangku:value-history:v1';
export const VALUE_HISTORY_LIMIT = 128 * 1024;
/** 100 years of months for a few currencies, far above what fits in the byte limit anyway. */
const MAX_ENTRIES = 1200;
const AMOUNTS = ['assets', 'debts', 'investments', 'portfolio', 'portfolioCost'] as const;
const FIELDS = ['currency', 'date', 'month', ...AMOUNTS].sort().join();

function invalid(detail = 'format tidak valid.'): Error {
  return new Error(`Riwayat nilai: ${detail}`);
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

const order = (a: ValueHistoryEntry, b: ValueHistoryEntry) => a.currency.localeCompare(b.currency) || a.month.localeCompare(b.month);

/**
 * Validates and normalises the list: sorted by currency then month, fields in one order, so equal lists serialise
 * identically. Unknown fields throw rather than being dropped, so a list from a newer version is never overwritten unseen.
 */
export function validateValueHistory(value: unknown): ValueHistoryEntry[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw invalid();
  if (value.length > MAX_ENTRIES) throw invalid(`paling banyak ${MAX_ENTRIES} bulan.`);
  const seen = new Set<string>();
  const result = value.map((entry: unknown): ValueHistoryEntry => {
    const item = plainRecord(entry);
    if (Object.keys(item).sort().join() !== FIELDS) throw invalid('isi tidak dikenal.');
    const { currency, month, date } = item;
    if (typeof currency !== 'string' || !isCurrencyCode(currency)) throw invalid('mata uang tidak dikenal.');
    if (typeof month !== 'string' || !/^\d{4}-\d{2}$/.test(month) || !isValidDate(`${month}-01`)) throw invalid('bulan tidak valid.');
    if (typeof date !== 'string' || !isValidDate(date) || date.slice(0, 7) !== month) throw invalid('tanggal tidak valid.');
    for (const field of AMOUNTS) {
      const amount = item[field];
      if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount < 0) throw invalid('nilai harus bilangan bulat nol atau lebih dalam satuan terkecil.');
    }
    const key = `${currency} ${month}`;
    if (seen.has(key)) throw invalid('ada bulan ganda.');
    seen.add(key);
    const amounts = Object.fromEntries(AMOUNTS.map(field => [field, item[field] as number])) as Record<typeof AMOUNTS[number], number>;
    return { currency: currency as Currency, month, date, investments: amounts.investments, assets: amounts.assets,
      portfolio: amounts.portfolio, portfolioCost: amounts.portfolioCost, debts: amounts.debts };
  }).sort(order);
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > VALUE_HISTORY_LIMIT) throw invalid('melewati batas 128 KiB.');
  return result;
}

/** Canonical JSON for storage, or null for an empty list: the key is then removed instead of holding "[]". */
export function serializeValueHistory(entries: readonly ValueHistoryEntry[]): string | null {
  const checked = validateValueHistory([...entries]);
  return checked.length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty list; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredValueHistory(raw: string | null): ValueHistoryEntry[] {
  if (raw === null) return [];
  if (raw.length > VALUE_HISTORY_LIMIT) throw new Error('Riwayat nilai tersimpan melewati batas 128 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Riwayat nilai tersimpan tidak dapat dibaca.'); }
  return validateValueHistory(value);
}

const safe = (value: bigint): number => {
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < 0n) throw new RangeError('Nilai portofolio melebihi batas angka yang dapat dihitung dengan tepat.');
  return Number(value);
};

/** What today's values of each currency would write: one entry per net worth row. */
export function valueSnapshot(rows: readonly NetWorthRow[], holdings: readonly PortfolioHolding[], today: string): ValueHistoryEntry[] {
  const cost = new Map<Currency, bigint>();
  for (const holding of holdings) {
    const summary = holdingSummary(holding);
    if (summary.units > 0n) cost.set(holding.currency, (cost.get(holding.currency) ?? 0n) + summary.cost);
  }
  return rows.map(row => ({ currency: row.currency, month: today.slice(0, 7), date: today, investments: row.investments, assets: row.assets,
    portfolio: row.portfolio, portfolioCost: safe(cost.get(row.currency) ?? 0n), debts: row.debts }));
}

const sameAmounts = (a: ValueHistoryEntry, b: ValueHistoryEntry) => AMOUNTS.every(field => a[field] === b[field]);

/**
 * The history with today's snapshot in it, or null when nothing would change: a month whose amounts are already
 * the same keeps its entry and date, and a new month that repeats the month before is not written (it is carried).
 */
export function withSnapshot(history: readonly ValueHistoryEntry[], snapshot: readonly ValueHistoryEntry[]): ValueHistoryEntry[] | null {
  let changed = false;
  const next = [...history];
  for (const entry of snapshot) {
    const index = next.findIndex(item => item.currency === entry.currency && item.month === entry.month);
    if (index >= 0) {
      if (sameAmounts(next[index], entry)) continue;
      next[index] = entry;
    } else {
      const before = next.filter(item => item.currency === entry.currency && item.month < entry.month).at(-1);
      if (before && sameAmounts(before, entry)) continue;
      // Wallets alone come from the ledger, so a currency starts its history only once something else is typed.
      if (!before && AMOUNTS.every(field => entry[field] === 0)) continue;
      next.push(entry);
    }
    changed = true;
  }
  return changed ? validateValueHistory(next) : null;
}

function monthEnd(month: string): string {
  const day = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  return `${month}-${String(day).padStart(2, '0')}`;
}

/** The months from the first recorded one of `currency` through `today`'s, with the entry that held in each (carried forward). */
function monthsWithEntries(history: readonly ValueHistoryEntry[], currency: Currency, today: string): { month: string; entry: ValueHistoryEntry }[] {
  const own = history.filter(entry => entry.currency === currency && entry.month <= today.slice(0, 7));
  if (!own.length) return [];
  const result: { month: string; entry: ValueHistoryEntry }[] = [];
  let index = 0;
  for (let month = own[0].month; month <= today.slice(0, 7); month = addMonths(month, 1)) {
    while (index + 1 < own.length && own[index + 1].month <= month) index += 1;
    result.push({ month, entry: own[index] });
  }
  return result;
}

export interface NetWorthPoint {
  month: string;
  /** Month end, or today for the running month. */
  date: string;
  /** Wallets on `date` plus the recorded values less the debts; null when a wallet balance cannot be known on `date`. */
  total: number | null;
  /** True when no entry was recorded in this month and the one before is carried. */
  carried: boolean;
}

/** MW-184b: net worth at the end of each month since the history began, wallets from the ledger and the rest from the history. */
export function netWorthHistory(state: State, history: readonly ValueHistoryEntry[], currency: Currency, today: string, context?: PostingContext): NetWorthPoint[] {
  return monthsWithEntries(history, currency, today).map(({ month, entry }) => {
    const date = month === today.slice(0, 7) ? today : monthEnd(month);
    let wallets: bigint | null = 0n;
    for (const wallet of state.wallets) {
      if (wallet.currency !== currency || wallets === null) continue;
      try { wallets += BigInt(walletBalanceAt(state, wallet.id, date, context)); } catch { wallets = null; }
    }
    const total = wallets === null ? null : wallets + BigInt(entry.investments) + BigInt(entry.assets) + BigInt(entry.portfolio) - BigInt(entry.debts);
    if (total !== null && (total > BigInt(Number.MAX_SAFE_INTEGER) || total < -BigInt(Number.MAX_SAFE_INTEGER))) throw new RangeError('Kekayaan bersih melebihi batas angka yang dapat dihitung dengan tepat.');
    return { month, date, total: total === null ? null : Number(total), carried: entry.month !== month };
  });
}

export interface PortfolioPoint { month: string; value: number; cost: number; carried: boolean }

/** MW-203b: the portfolio at the prices typed by then, and its cost, at the end of each month since the history began. */
export function portfolioHistory(history: readonly ValueHistoryEntry[], currency: Currency, today: string): PortfolioPoint[] {
  const points = monthsWithEntries(history, currency, today).map(({ month, entry }) => ({ month, value: entry.portfolio, cost: entry.portfolioCost, carried: entry.month !== month }));
  const first = points.findIndex(point => point.value > 0 || point.cost > 0);
  return first < 0 ? [] : points.slice(first);
}
