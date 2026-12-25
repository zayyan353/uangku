import type { Currency, Entry, State } from './finance';
import { needsEntryReview, type ReviewReason } from './reviewStatus';
import { noteTags, tagQuery } from './tags';
import { createPostingDateIndex, entryPostings, type PostingContext } from './transferPostings';
import { dateLocale } from './language';

export const HISTORY_PAGE_SIZE = 50;
export type HistoryPeriod = 'month' | 'all';
/** MW-208a: the Transaksi range as typed: amounts in the shown currency, days as YYYY-MM-DD; empty when unused. */
export interface HistoryRange { min: string; max: string; from: string; to: string }
export interface HistoryQuery {
  currency: Currency;
  month: string;
  period: HistoryPeriod;
  query: string;
  type: string;
  reviewQueue?: boolean;
  walletId?: string;
  /** Exact category name; "Belum dikategorikan" also matches an empty category. Transfers and adjustments never match. */
  category?: string;
  /** MW-233b: with a category, one sub-category name, or '' for rows of that category without one. */
  subcategory?: string;
  /** The title a row shows on screen, which can be derived from the bank's wording instead of the stored note.
   *  Asked only for rows a search has not matched otherwise, so it costs nothing without a search. */
  shownText?: (entry: Entry) => string;
  reviewReason?: ReviewReason;
  /** Smallest and largest amount in minor units, read in the viewed currency. Both ends count. */
  minAmount?: number;
  maxAmount?: number;
  /** First and last day, YYYY-MM-DD, both counted. Either one replaces the month, so the range can span months. */
  from?: string;
  to?: string;
  reviewExcludedWalletIds?: ReadonlySet<string>;
  reviewExcludedEntryIds?: ReadonlySet<string>;
}
interface HistoryRow {
  entry: Entry;
  ordinal: number;
  text: string;
  /** MW-322: tags written as #word in the note. */
  tags: string[];
  /** Digits of the entry's amounts, for a search typed as a number. */
  amounts: string[];
  /** The amount the entry moves in each currency it touches, always positive. */
  currencyAmounts: Partial<Record<Currency, number>>;
  currencies: Currency[];
  dates: Partial<Record<Currency, string[]>>;
  undatedCurrencies: ReadonlySet<Currency>;
  walletDates: Record<string, string[]>;
  undatedWalletIds: ReadonlySet<string>;
  allDates: string[];
}
export interface HistoryIndex {
  readonly rows: readonly HistoryRow[];
  readonly rowsByCurrency: ReadonlyMap<Currency, readonly HistoryRow[]>;
  readonly byId: ReadonlyMap<string, HistoryRow>;
  /** Lazily normalized titles for rows whose indexed note, category and amounts did not match. */
  readonly searchTitle: (entry: Entry, read: NonNullable<HistoryQuery['shownText']>) => string;
}

/** Derived read-only index. An entry is never changed to support a filter or sort. */
interface RememberedRow { row: HistoryRow; postingKey: string }
/** The rows of the last index, by record id. Only reused when the wallets read the same. */
const rowMemory: { walletKey: string | null; rows: Map<string, RememberedRow> } = { walletKey: null, rows: new Map() };
/** Same record if every field holds the same plain value. A nested value always counts as changed. */
function sameRecord(a: Entry, b: Entry): boolean {
  if (a === b) return true;
  const keys = Object.keys(a) as Array<keyof Entry>;
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every(key => {
    const value = a[key];
    return (value === null || typeof value !== 'object') && value === b[key];
  });
}

export function createHistoryIndex(state: State, context?: PostingContext): HistoryIndex {
  const wallets = new Map(state.wallets.map(wallet => [wallet.id, wallet]));
  const postingIndex = createPostingDateIndex(context);
  // MW-236a: a save changes one or a few records, so the rows of the others are reused when
  // the record, its postings and the wallets read the same as last time.
  const walletKey = state.wallets.map(wallet => `${wallet.id}\u0000${wallet.currency}\u0000${wallet.name}`).join('\u0001');
  const reuse = rowMemory.walletKey === walletKey ? rowMemory.rows : new Map<string, RememberedRow>();
  const remembered = new Map<string, RememberedRow>();
  const rows = state.entries.map((entry, ordinal) => {
    const postings = entryPostings(entry, postingIndex);
    const postingKey = postings.map(posting => `${posting.walletId}\u0000${posting.date ?? ''}`).join('\u0001');
    const known = reuse.get(entry.id);
    if (known && known.postingKey === postingKey && sameRecord(known.row.entry, entry)) {
      remembered.set(entry.id, known);
      return { ...known.row, entry, ordinal };
    }
    const row = build(entry, postings);
    remembered.set(entry.id, { row, postingKey });
    return { ...row, ordinal };
  });
  rowMemory.walletKey = walletKey;
  rowMemory.rows = remembered;
  function build(entry: Entry, postings: ReturnType<typeof entryPostings>): HistoryRow {
    const source = wallets.get(entry.walletId), destination = wallets.get(entry.toWalletId ?? '');
    const currencies = [...new Set([source?.currency, destination?.currency].filter((code): code is Currency => code !== undefined))];
    const dates: Partial<Record<Currency, string[]>> = {};
    const undatedCurrencies = new Set<Currency>();
    const walletDates: Record<string, string[]> = {};
    const undatedWalletIds = new Set<string>();
    for (const posting of postings) {
      const currency = wallets.get(posting.walletId)?.currency;
      if (!currency) continue;
      if (posting.date === null) { undatedCurrencies.add(currency); undatedWalletIds.add(posting.walletId); }
      else { (dates[currency] ??= []).push(posting.date); (walletDates[posting.walletId] ??= []).push(posting.date); }
    }
    for (const currency of currencies) dates[currency] = [...new Set(dates[currency] ?? [])].sort();
    for (const id of Object.keys(walletDates)) walletDates[id] = [...new Set(walletDates[id])].sort();
    const allDates = [...new Set(Object.values(dates).flat())].sort();
    const currencyAmounts: Partial<Record<Currency, number>> = {};
    if (destination) currencyAmounts[destination.currency] = Math.abs(entry.toAmount ?? entry.amount);
    if (source) currencyAmounts[source.currency] = Math.abs(entry.amount);
    return { entry, ordinal: 0, currencies, currencyAmounts, dates, allDates, undatedCurrencies, walletDates, undatedWalletIds, amounts: [entry.amount, entry.toAmount, entry.fee].flatMap(value => value ? [String(Math.abs(value)).replace(/\D/g, '')] : []),
      tags: noteTags(entry.note),
      text: `${entry.note} ${entry.category} ${entry.subcategory ?? ''} ${source?.name ?? ''} ${destination?.name ?? ''}`.toLocaleLowerCase('id-ID') };
  }
  rows.sort((a, b) => (b.allDates.at(-1) ?? '').localeCompare(a.allDates.at(-1) ?? '') || b.ordinal - a.ordinal);
  const rowsByCurrency = new Map<Currency, HistoryRow[]>();
  for (const currency of new Set(state.wallets.map(wallet => wallet.currency))) {
    rowsByCurrency.set(currency, rows.filter(row => row.currencies.includes(currency))
      .sort((a, b) => (b.dates[currency]?.at(-1) ?? '').localeCompare(a.dates[currency]?.at(-1) ?? '') || b.ordinal - a.ordinal));
  }
  let source: HistoryQuery['shownText'];
  const titles = new Map<Entry, string>();
  function searchTitle(entry: Entry, read: NonNullable<HistoryQuery['shownText']>): string {
    if (source !== read) {
      titles.clear();
      source = read;
    }
    let title = titles.get(entry);
    if (title === undefined) {
      title = read(entry).toLocaleLowerCase('id-ID');
      titles.set(entry, title);
    }
    return title;
  }
  return { rows, rowsByCurrency, byId: new Map(rows.map(row => [row.entry.id, row])), searchTitle };
}


export function queryHistory(index: HistoryIndex, options: HistoryQuery): Entry[] {
  const needle = options.query.trim().toLocaleLowerCase('id-ID');
  // "35.000" or "35000" also finds entries by amount; two digits at least, so a day number does not match every amount.
  // MW-322: "#bali" alone finds that tag exactly, so #bal does not also list #bali.
  const tag = tagQuery(needle);
  const digits = /^[\d.,\s]+$/.test(needle) ? needle.replace(/\D/g, '') : '';
  const amountNeedle = digits.length >= 2 ? digits : '';
  const rows = options.reviewQueue ? index.rows : index.rowsByCurrency.get(options.currency) ?? [];
  const found = rows.filter(row => {
    if (options.reviewQueue && options.reviewExcludedEntryIds?.has(row.entry.id)) return false;
    if (options.walletId && row.entry.walletId !== options.walletId && row.entry.toWalletId !== options.walletId) return false;
    if (options.reviewQueue && (options.reviewExcludedWalletIds?.has(row.entry.walletId) || !!row.entry.toWalletId && options.reviewExcludedWalletIds?.has(row.entry.toWalletId))) return false;
    // Unknown dates remain findable as explicitly undated records. This does
    // not assign their financial postings to the selected calendar month.
    if (options.minAmount !== undefined || options.maxAmount !== undefined) {
      const amount = row.currencyAmounts[options.currency];
      if (amount === undefined || options.minAmount !== undefined && amount < options.minAmount || options.maxAmount !== undefined && amount > options.maxAmount) return false;
    }
    const ranged = !options.reviewQueue && (!!options.from || !!options.to);
    if (ranged && !(options.walletId ? row.walletDates[options.walletId] : row.dates[options.currency])
      ?.some(date => (!options.from || date >= options.from) && (!options.to || date <= options.to))) return false;
    if (!ranged && !options.reviewQueue && options.period === 'month'
      && !(options.walletId ? row.walletDates[options.walletId] : row.dates[options.currency])?.some(date => date.startsWith(options.month))
      && !(options.walletId ? row.undatedWalletIds.has(options.walletId) : row.undatedCurrencies.has(options.currency))) return false;
    if (tag !== null && !row.tags.includes(tag)) return false;
    if (tag === null && needle && !row.text.includes(needle) && !(amountNeedle && row.amounts.some(amount => amount.startsWith(amountNeedle)))
      && !(options.shownText && index.searchTitle(row.entry, options.shownText).includes(needle))) return false;
    if (options.category && (row.entry.type === 'transfer' || row.entry.type === 'adjustment' || (row.entry.category.trim() || 'Belum dikategorikan') !== options.category)) return false;
    if (options.category && options.subcategory !== undefined && (row.entry.subcategory ?? '') !== options.subcategory) return false;
    if ((options.reviewQueue || options.type === 'pending') && !needsEntryReview(row.entry, options.reviewReason)) return false;
    return options.type === 'all' || options.type === 'pending' || row.entry.type === options.type;
  });
  if (options.walletId) found.sort((a, b) => (b.walletDates[options.walletId!]?.at(-1) ?? '').localeCompare(a.walletDates[options.walletId!]?.at(-1) ?? '') || b.ordinal - a.ordinal);
  return found.map(row => row.entry);
}

/** Count the rows a search would show after switching currency. Wallet filters belong to the current currency. */
export function otherCurrencyMatches(index: HistoryIndex, options: HistoryQuery): { currency: Currency; count: number }[] {
  if (!options.query.trim() || options.reviewQueue) return [];
  const matches: { currency: Currency; count: number }[] = [];
  for (const currency of index.rowsByCurrency.keys()) {
    if (currency === options.currency) continue;
    // An amount range is typed in the shown currency, so it means nothing in another one.
    const count = queryHistory(index, { ...options, currency, walletId: undefined, minAmount: undefined, maxAmount: undefined }).length;
    if (count) matches.push({ currency, count });
  }
  return matches;
}

export function historyPostingInfo(index: HistoryIndex, entryId: string, currency?: Currency) {
  const row = index.byId.get(entryId);
  return {
    dates: [...(currency ? row?.dates[currency] ?? [] : row?.allDates ?? [])],
    undated: currency ? !!row?.undatedCurrencies.has(currency) : !!row?.undatedCurrencies.size,
  };
}

/** Whether a record is money in or out. A transfer between the owner's wallets and a balance check are neither. */
export function moneyFlow(entry: Entry): 'in' | 'out' | null {
  if (entry.type === 'transfer' || entry.type === 'adjustment') return null;
  return entry.type === 'income' || entry.type !== 'expense' && entry.amount > 0 ? 'in' : 'out';
}

export function paginateHistory(entries: readonly Entry[], requestedPage: number, pageSize = HISTORY_PAGE_SIZE) {
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 200) throw new RangeError('Ukuran halaman riwayat tidak valid.');
  const pageCount = Math.max(1, Math.ceil(entries.length / pageSize));
  const page = Math.max(1, Math.min(pageCount, Number.isFinite(requestedPage) ? Math.floor(requestedPage) : 1));
  const start = (page - 1) * pageSize;
  return { entries: entries.slice(start, start + pageSize), page, pageCount, start: entries.length ? start + 1 : 0, end: Math.min(start + pageSize, entries.length), total: entries.length };
}

/**
 * The page of a paged list that holds the entry with this id, in the order the list is in.
 * An id that is not in the list gets page 1: a place for it is not guessed.
 */
export function pageOfEntry(entries: readonly Entry[], entryId: string, pageSize = HISTORY_PAGE_SIZE): number {
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 200) throw new RangeError('Ukuran halaman riwayat tidak valid.');
  const position = entries.findIndex(entry => entry.id === entryId);
  return position < 0 ? 1 : Math.floor(position / pageSize) + 1;
}

export function monthLabel(month: string): string {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return month;
  return new Intl.DateTimeFormat(dateLocale(), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T12:00:00Z`));
}

/**
 * MW-190a: while `month` is still running on `today`, the last day of the previous month to compare with,
 * so the 15th is set against the 1st to the 15th. Null when the month is over, not started, or when the
 * same day reaches the previous month's end (then the whole previous month is the fair comparison).
 */
export function sameDayLastMonth(month: string, today: string): string | null {
  const before = previousMonth(month);
  const match = /^(\d{4}-\d{2})-(\d{2})$/.exec(today);
  if (!before || !match || match[1] !== month) return null;
  const day = Number(match[2]);
  const [year, index] = before.split('-').map(Number);
  const length = new Date(Date.UTC(year, index, 0)).getUTCDate();
  if (day >= length) return null;
  return `${before}-${String(day).padStart(2, '0')}`;
}

/** The month before a `YYYY-MM` month, or null for text that is not a month. */
export function previousMonth(month: string): string | null {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!match) return null;
  const year = Number(match[1]), index = Number(match[2]);
  return index === 1 ? `${String(year - 1).padStart(4, '0')}-12` : `${match[1]}-${String(index - 1).padStart(2, '0')}`;
}

/** MW-223a: the same month a year earlier, or null for text that is not a month (or a year before 0001). */
export function sameMonthLastYear(month: string): string | null {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!match || match[1] === '0000') return null;
  return `${String(Number(match[1]) - 1).padStart(4, '0')}-${match[2]}`;
}

/**
 * MW-223a: like {@link sameDayLastMonth}, a year back. While this month runs, the same month last year is cut
 * at the same day; null when the month is over, not started, or the day reaches that month's end.
 */
export function sameDayLastYear(month: string, today: string): string | null {
  const before = sameMonthLastYear(month);
  const match = /^(\d{4}-\d{2})-(\d{2})$/.exec(today);
  if (!before || !match || match[1] !== month) return null;
  const day = Number(match[2]);
  const [year, index] = before.split('-').map(Number);
  if (day >= new Date(Date.UTC(year, index, 0)).getUTCDate()) return null;
  return `${before}-${String(day).padStart(2, '0')}`;
}

/** MW-223a: how spending moved against the same period last year, in whole percent; empty without spending then. */
export function spendingChangeText(now: number, before: number, against: 'tahun lalu' | 'bulan lalu' = 'tahun lalu'): string {
  if (!(before > 0) || !Number.isFinite(now)) return '';
  const percent = Math.round((now - before) / before * 100);
  // MW-300: against a tiny base a percentage like 4.900% says less than plain words.
  if (percent >= 1000) return ` · pengeluaran sekitar ${Math.round(now / before)} kali lipat ${against}`;
  return percent === 0 ? ` · pengeluaran sama dengan ${against}` : ` · pengeluaran ${percent > 0 ? 'naik' : 'turun'} ${Math.abs(percent)}% dari ${against}`;
}
