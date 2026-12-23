import { isCurrencyCode } from './currencyCatalog';
import { isValidDate, type Currency } from './finance';
import { merchantKey, merchantName } from './merchantKey';
import type { SourceDocument } from './sourceModel';
import { createPostingDateIndex, entryPostings, isExpensePosting, type PostingContext } from './transferPostings';
import { isExcludedFromReport, type ReportExclusions } from './reportExclusions';
import { UNCATEGORIZED } from './categorySettings';

/**
 * MW-202a “Inflasi pribadi”: how much the owner's own prices rose, from purchases repeated at the same place.
 *
 * Two windows of three full calendar months are compared: the three months before the current month, and the same
 * three months a year earlier. Without spending a year earlier, the three months before those are used and the
 * change is scaled to a year. A place counts when it has spending in both windows; its price change is the median
 * amount after against the median amount before, so one large basket does not decide it. Places are averaged per
 * category by what was spent there before, and the categories by their share of all spending before, so the result
 * follows the owner's own mix of spending (a fixed basket, as official price indices are built).
 *
 * Read-only towards the ledger: accounts and e-wallets only (cash is not booked), confirmed spending by posting date,
 * no transfer fees. The official rate the owner types to compare with is kept under its own key (see below).
 */
const MIN_INFLATION_PLACES = 3;
/** A median that moved beyond five times either way is more likely a different purchase than a price change. */
const MAX_RATIO = 5;

interface Window { from: string; to: string }
interface InflationPlace {
  /** The newest note written for the place. */
  name: string;
  category: string;
  /** Median amount per purchase in each window, minor units. */
  before: number;
  after: number;
  /** after ÷ before − 1. */
  change: number;
}
interface InflationCategory {
  category: string;
  /** Weighted price change of the category's places. */
  change: number;
  /** Share of the counted categories' spending in the earlier window, 0 to 1. */
  weight: number;
  places: number;
}
export interface PersonalInflation {
  currency: Currency;
  /** Months between the two windows: 12 (same months a year earlier) or 3 (the three months before). */
  gap: 12 | 3;
  before: Window;
  after: Window;
  /** Price change between the windows. */
  change: number;
  /** The change over a year. Equal to `change` when the gap is 12 months. */
  annual: number;
  /** Largest rise first. */
  places: InflationPlace[];
  /** Largest weight first. */
  categories: InflationCategory[];
  /** Share of the recent window's spending made at the counted places, 0 to 1. */
  coverage: number;
}

interface PlaceTotals { amounts: number[]; total: number; name: string; nameDate: string; category: string }
interface WindowTotals { places: Map<string, PlaceTotals>; categories: Map<string, number>; total: number }

const monthIndex = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
const monthStart = (index: number) => `${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, '0')}-01`;
function monthLast(index: number): string {
  const year = Math.floor(index / 12), month = index % 12;
  return `${monthStart(index).slice(0, 8)}${String(new Date(Date.UTC(year, month + 1, 0)).getUTCDate()).padStart(2, '0')}`;
}
const span = (first: number): Window => ({ from: monthStart(first), to: monthLast(first + 2) });

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b), middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

function collect(data: SourceDocument, wallets: Set<string>, range: Window, context?: PostingContext,
  excluded?: ReportExclusions): WindowTotals | null {
  const result: WindowTotals = { places: new Map(), categories: new Map(), total: 0 };
  const index = createPostingDateIndex(context ?? data.metadata);
  for (const entry of data.state.entries) {
    if (entry.type !== 'expense' || isExcludedFromReport(excluded, entry)) continue;
    for (const posting of entryPostings(entry, index)) {
      if (posting.role !== 'ordinary' || !wallets.has(posting.walletId) || !isExpensePosting(entry, posting)) continue;
      if (posting.date === null || posting.date < range.from || posting.date > range.to) continue;
      const amount = -posting.signedAmount;
      if (!Number.isSafeInteger(amount) || amount <= 0) continue;
      const category = entry.category.trim() || UNCATEGORIZED;
      result.total += amount;
      result.categories.set(category, (result.categories.get(category) ?? 0) + amount);
      if (!Number.isSafeInteger(result.total)) return null;
      const key = merchantKey(entry.note);
      if (!key) continue;
      const place = result.places.get(key);
      if (!place) { result.places.set(key, { amounts: [amount], total: amount, name: merchantName(entry.note), nameDate: posting.date, category }); continue; }
      place.amounts.push(amount);
      place.total += amount;
      if (posting.date >= place.nameDate) { place.name = merchantName(entry.note); place.nameDate = posting.date; place.category = category; }
    }
  }
  return result;
}

/**
 * The owner's own price change in one currency, or null when fewer than three places were bought from in both
 * windows (or the totals pass the safe integer range).
 */
export function personalInflation(data: SourceDocument, currency: Currency, today: string, context?: PostingContext,
  excluded?: ReportExclusions): PersonalInflation | null {
  if (!isCurrencyCode(currency) || !isValidDate(today)) throw new RangeError('Mata uang atau tanggal inflasi pribadi tidak valid.');
  const wallets = new Set(data.state.wallets.filter(w => w.kind !== 'cash' && w.currency === currency).map(w => w.id));
  const current = monthIndex(today);
  const after = span(current - 3);
  const recent = collect(data, wallets, after, context, excluded);
  if (!recent || !recent.total) return null;
  for (const gap of [12, 3] as const) {
    const before = span(current - 3 - gap);
    const earlier = collect(data, wallets, before, context, excluded);
    if (!earlier) return null;
    const result = compare(recent, earlier);
    if (!result) continue;
    const annual = gap === 12 ? result.change : (1 + result.change) ** (12 / gap) - 1;
    return { currency, gap, before, after, ...result, annual };
  }
  return null;
}

function compare(recent: WindowTotals, earlier: WindowTotals): Pick<PersonalInflation, 'change' | 'places' | 'categories' | 'coverage'> | null {
  const places: Array<InflationPlace & { weight: number }> = [];
  let covered = 0;
  for (const [key, then] of earlier.places) {
    const now = recent.places.get(key);
    if (!now) continue;
    const before = median(then.amounts), after = median(now.amounts);
    const ratio = after / before;
    if (!(ratio > 1 / MAX_RATIO && ratio < MAX_RATIO)) continue;
    places.push({ name: now.name, category: then.category, before, after, change: ratio - 1, weight: then.total });
    covered += now.total;
  }
  if (places.length < MIN_INFLATION_PLACES) return null;
  const groups = new Map<string, typeof places>();
  for (const place of places) groups.set(place.category, [...groups.get(place.category) ?? [], place]);
  const spent = [...groups.keys()].reduce((sum, category) => sum + (earlier.categories.get(category) ?? 0), 0);
  const categories: InflationCategory[] = [...groups].map(([category, items]) => {
    const total = items.reduce((sum, item) => sum + item.weight, 0);
    return {
      category, places: items.length,
      change: items.reduce((sum, item) => sum + item.change * item.weight, 0) / total,
      weight: (earlier.categories.get(category) ?? 0) / spent,
    };
  }).sort((a, b) => b.weight - a.weight || a.category.localeCompare(b.category));
  return {
    change: categories.reduce((sum, item) => sum + item.change * item.weight, 0),
    places: places.sort((a, b) => b.change - a.change || a.name.localeCompare(b.name)).map(({ weight: _weight, ...place }) => place),
    categories,
    coverage: covered / recent.total,
  };
}

/**
 * The official yearly inflation the owner types per currency to compare with (for example TÜİK for Lira), in basis
 * points: 3110 = 31,1%. Kept under its own key, outside the ledger, and written into “Cadangkan semuanya” (owner
 * decisions of 15 December 2026, “Pengaturan terpisah” and “Semuanya ke file cadangan”). The key does not exist
 * until a rate is saved.
 */
export type OfficialInflation = Partial<Record<Currency, number>>;
export const OFFICIAL_INFLATION_KEY = 'uangku:official-inflation:v1';
export const OFFICIAL_INFLATION_LIMIT = 4 * 1024;
const MIN_BASIS = -5000, MAX_BASIS = 100000;

function invalid(detail = 'format tidak valid.'): Error {
  return new Error(`Inflasi resmi: ${detail}`);
}

/** Validates the map; currencies are sorted so equal maps serialise identically. Unknown content throws. */
export function validateOfficialInflation(value: unknown): OfficialInflation {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw invalid();
  const record = value as Record<string, unknown>;
  if (Object.getOwnPropertySymbols(record).length) throw invalid();
  const result: OfficialInflation = {};
  for (const code of Object.getOwnPropertyNames(record).sort()) {
    const descriptor = Object.getOwnPropertyDescriptor(record, code)!;
    if (!Object.hasOwn(descriptor, 'value') || !descriptor.enumerable) throw invalid();
    if (!isCurrencyCode(code)) throw invalid(`mata uang ${code} belum didukung.`);
    const basis = record[code];
    if (!Number.isSafeInteger(basis) || (basis as number) < MIN_BASIS || (basis as number) > MAX_BASIS) throw invalid(`angka ${code} harus −50% sampai 1.000%.`);
    result[code] = basis as number;
  }
  return result;
}

/** Canonical JSON for storage, or null for an empty map: the key is then removed. */
export function serializeOfficialInflation(value: OfficialInflation): string | null {
  const checked = validateOfficialInflation(value);
  return Object.keys(checked).length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty map; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredOfficialInflation(raw: string | null): OfficialInflation {
  if (raw === null) return {};
  if (raw.length > OFFICIAL_INFLATION_LIMIT) throw new Error('Inflasi resmi tersimpan melewati batas 4 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Inflasi resmi tersimpan tidak dapat dibaca.'); }
  return validateOfficialInflation(value);
}

/** Sets or removes (null) the rate for one currency. */
export function setOfficialInflation(current: OfficialInflation, currency: Currency, basis: number | null): OfficialInflation {
  const next: OfficialInflation = { ...current };
  if (basis === null) delete next[currency]; else next[currency] = basis;
  return validateOfficialInflation(next);
}

/** “31,1”, “31.1”, “-2” or “31,1%” to basis points; null when the text is not such a number or out of range. */
export function inflationInput(text: string): number | null {
  const match = /^\s*([-−]?)(\d{1,4})(?:[.,](\d{1,2}))?\s*%?\s*$/u.exec(text);
  if (!match) return null;
  const basis = (Number(match[2]) * 100 + Number((match[3] ?? '').padEnd(2, '0'))) * (match[1] ? -1 : 1);
  return basis >= MIN_BASIS && basis <= MAX_BASIS ? basis + 0 : null;
}

/** A fraction as an Indonesian percentage with one decimal: 0.124 → “12,4%”, −0.03 → “−3,0%”. */
export function percentText(fraction: number): string {
  const tenths = Math.round(fraction * 1000);
  const text = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Math.abs(tenths) / 10);
  return `${tenths < 0 ? '−' : ''}${text}%`;
}
