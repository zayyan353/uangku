import { describe, expect, it } from 'vitest';
import { createHistoryIndex, otherCurrencyMatches, HISTORY_PAGE_SIZE, historyPostingInfo, monthLabel, pageOfEntry, paginateHistory, queryHistory, sameDayLastMonth, sameDayLastYear, sameMonthLastYear, spendingChangeText, type HistoryQuery } from './historyView';
import type { Entry, State } from './finance';

const entry = (id: string, date: string, extra: Partial<Entry> = {}): Entry => ({ id, date, walletId: 'try', type: 'expense', amount: 500, category: 'Belanja', note: 'Kopi', ...extra });
const makeState = (entries: Entry[]): State => ({ version: 1, wallets: [
  { id: 'try', name: 'Dompet Lira', currency: 'TRY', kind: 'cash', openingBalance: 0 },
  { id: 'idr', name: 'Bank Rupiah', currency: 'IDR', kind: 'bank', openingBalance: 0 },
], entries });
const query = (extra: Partial<HistoryQuery> = {}): HistoryQuery => ({ currency: 'TRY', month: '2026-10', period: 'month', query: '', type: 'all', ...extra });

describe('read-only transaction history', () => {
  it('indexes a displayed title once across keystrokes and refreshes it when the title lookup changes', () => {
    const row = entry('bank', '2026-10-01');
    const index = createHistoryIndex(makeState([row]));
    let reads = 0;
    const shownText = () => { reads++; return 'TOKO BUKU'; };
    for (const text of ['toko', 'toko b', 'TOKO BUKU']) {
      expect(queryHistory(index, query({ query: text, shownText }))).toEqual([row]);
    }
    expect(reads).toBe(1);
    const changed = () => 'TOKO KACA';
    expect(queryHistory(index, query({ query: 'buku', shownText: changed }))).toEqual([]);
    expect(queryHistory(index, query({ query: 'kaca', shownText: changed }))).toEqual([row]);
  });

  it('uses selected-wallet dates for same-currency split-month filtering and ordering', () => {
    const state = makeState([entry('split', '2026-10-31', { type: 'transfer', toWalletId: 'second', toAmount: 500, category: '' }), entry('ordinary', '2026-10-30')]);
    state.wallets.push({ id: 'second', name: 'Second TRY', currency: 'TRY', kind: 'bank', openingBalance: 0 });
    const context = { transfers: [{ entryId: 'split', sourceDate: '2026-10-31', destinationDate: '2026-11-02' }] };
    const index = createHistoryIndex(state, context);
    expect(queryHistory(index, query({ walletId: 'second', month: '2026-10' }))).toEqual([]);
    expect(queryHistory(index, query({ walletId: 'second', month: '2026-11' })).map(row => row.id)).toEqual(['split']);
    expect(queryHistory(index, query({ walletId: 'try', month: '2026-10' })).map(row => row.id)).toEqual(['split', 'ordinary']);
    const unknown = createHistoryIndex(state, { transfers: [{ ...context.transfers[0], destinationDate: null }] });
    expect(queryHistory(unknown, query({ walletId: 'second', month: '2026-09' })).map(row => row.id)).toEqual(['split']);
    expect(queryHistory(unknown, query({ walletId: 'try', month: '2026-09' }))).toEqual([]);
  });

  it('reads one exact wallet including transfer legs, while archived review rows stay excluded', () => {
    const state = makeState([
      entry('a', '2026-10-01', { category: '', walletId: 'try' }),
      entry('b', '2026-10-01', { category: '', walletId: 'idr' }),
      entry('paired', '2026-10-01', { type: 'transfer', walletId: 'idr', toWalletId: 'try', toAmount: 500, category: '' }),
    ]);
    const before = JSON.stringify(state), index = createHistoryIndex(state);
    expect(new Set(queryHistory(index, query({ walletId: 'try', period: 'all' })).map(row => row.id))).toEqual(new Set(['a', 'paired']));
    expect(queryHistory(index, query({ type: 'pending', reviewQueue: true, reviewExcludedWalletIds: new Set(['try']) })).map(row => row.id)).toEqual(['b']);
    expect(JSON.stringify(state)).toBe(before);
  });

  it('filters independent review reasons without losing the union or changing the ledger', () => {
    const state = makeState([
      entry('type-only', '2025-01-01', { type: 'unreviewed', amount: -500, category: 'Pilihan manual', walletId: 'idr' }),
      entry('category-only', '2026-10-01', { category: 'Belum dikategorikan' }),
      entry('both', '2025-01-02', { type: 'unreviewed', amount: 100, category: '' }),
      entry('done', '2026-10-01'),
    ]);
    const before = JSON.stringify(state), index = createHistoryIndex(state);
    const selected = (reviewReason: 'all' | 'type' | 'category') => queryHistory(index, query({ type: 'pending', reviewQueue: true, reviewReason })).map(row => row.id);
    expect(new Set(selected('all'))).toEqual(new Set(['type-only', 'category-only', 'both']));
    expect(queryHistory(index, query({ type: 'expense', reviewQueue: true })).map(row => row.id)).toEqual(['category-only']);
    expect(queryHistory(index, query({ type: 'expense', reviewQueue: true, reviewReason: 'type' }))).toEqual([]);
    expect(new Set(selected('type'))).toEqual(new Set(['type-only', 'both']));
    expect(new Set(selected('category'))).toEqual(new Set(['category-only', 'both']));
    expect(JSON.stringify(state)).toBe(before);
  });

  it('finds matching notes in all periods while month remains an explicit restriction', () => {
    const index = createHistoryIndex(makeState([entry('old', '2025-01-03'), entry('current', '2026-10-04')]));
    expect(queryHistory(index, query({ query: 'kopi', period: 'all' })).map(e => e.id)).toEqual(['current', 'old']);
    expect(queryHistory(index, query({ query: 'kopi' })).map(e => e.id)).toEqual(['current']);
  });
  it('counts matching rows in other currency tabs using the filters those tabs will show', () => {
    const index = createHistoryIndex(makeState([
      entry('try-old', '2025-01-01', { note: 'Toko sintetis', category: 'Belanja' }),
      entry('try-new', '2026-10-02', { note: 'Judul mentah', category: 'Belanja' }),
      entry('other-category', '2026-10-03', { note: 'Toko sintetis', category: 'Lainnya' }),
      entry('income', '2026-10-04', { type: 'income', note: 'Toko sintetis', category: 'Belanja' }),
    ]));
    const options = query({ currency: 'IDR', period: 'all', walletId: 'idr', query: 'TOKO', category: 'Belanja',
      type: 'expense', shownText: row => row.id === 'try-new' ? 'Toko dari bank' : '' });
    expect(otherCurrencyMatches(index, options)).toEqual([{ currency: 'TRY', count: 2 }]);
    expect(otherCurrencyMatches(index, { ...options, period: 'month' })).toEqual([{ currency: 'TRY', count: 1 }]);
    expect(otherCurrencyMatches(index, { ...options, reviewQueue: true })).toEqual([]);
    expect(otherCurrencyMatches(index, { ...options, query: '   ' })).toEqual([]);
  });
  it('includes both currencies of a transfer and searches both wallet names', () => {
    const index = createHistoryIndex(makeState([entry('fx', '2026-10-04', { type: 'transfer', toWalletId: 'idr', toAmount: 250000, category: '' })]));
    expect(queryHistory(index, query({ currency: 'IDR', query: 'DOMPET LIRA' })).map(e => e.id)).toEqual(['fx']);
    expect(queryHistory(index, query({ query: 'bank rupiah' })).map(e => e.id)).toEqual(['fx']);
  });
  it('keeps review queue across dates and currencies without converting unreviewed flows', () => {
    const state = makeState([entry('pending', '2025-01-01', { walletId: 'idr', type: 'unreviewed', amount: -500 }), entry('done', '2026-10-01')]);
    const found = queryHistory(createHistoryIndex(state), query({ type: 'pending', reviewQueue: true }));
    expect(found.map(e => e.id)).toEqual(['pending']);
    expect(found[0].type).toBe('unreviewed'); expect(found[0].amount).toBe(-500);
  });
  it('sorts equal dates in reverse insertion order with stable IDs, without indexOf scans', () => {
    const state = makeState([entry('first', '2026-10-01'), entry('second', '2026-10-01'), entry('newest', '2026-10-02')]);
    expect(queryHistory(createHistoryIndex(state), query()).map(e => e.id)).toEqual(['newest', 'second', 'first']);
  });
  it('does not mutate frozen financial data during indexing/filtering/paging', () => {
    const state = makeState([entry('a', '2026-10-01'), entry('b', '2025-01-01')]);
    const before = JSON.stringify(state);
    Object.freeze(state.entries); state.entries.forEach(Object.freeze); state.wallets.forEach(Object.freeze); Object.freeze(state.wallets); Object.freeze(state);
    const index = createHistoryIndex(state);
    for (const period of ['all', 'month'] as const) for (const type of ['all', 'expense', 'pending']) paginateHistory(queryHistory(index, query({ period, type, query: 'kopi' })), 1);
    expect(JSON.stringify(state)).toBe(before);
  });
  it('bounds a 10000 row ledger to fifty visible rows, including last and stale pages', () => {
    const entries = Array.from({ length: 10003 }, (_, i) => entry(String(i), '2026-10-01'));
    const first = paginateHistory(entries, 1), last = paginateHistory(entries, 9999);
    expect(HISTORY_PAGE_SIZE).toBe(50); expect(first.entries).toHaveLength(50); expect(first.pageCount).toBe(201);
    expect(last.page).toBe(201); expect(last.entries).toHaveLength(3); expect(last.start).toBe(10001); expect(last.end).toBe(10003);
    expect(paginateHistory([], 100).start).toBe(0); expect(paginateHistory([], 100).page).toBe(1);
    expect(paginateHistory(entries, NaN).page).toBe(1); expect(() => paginateHistory(entries, 1, 10000)).toThrow();
  });
  it('labels selected year as well as month, preserving invalid input', () => {
    expect(monthLabel('2025-12')).toBe('Desember 2025'); expect(monthLabel('2026-01')).toBe('Januari 2026'); expect(monthLabel('2026-13')).toBe('2026-13');
  });
  it('filters a cross-currency transfer using each wallet posting month', () => {
    const state = makeState([entry('fx', '2026-10-01', { type: 'transfer', toWalletId: 'idr', toAmount: 250000, category: '' })]);
    const context = { transfers: [{ entryId: 'fx', sourceDate: '2026-09-30', destinationDate: '2026-10-02' }] };
    const index = createHistoryIndex(state, context);
    expect(queryHistory(index, query({ currency: 'TRY', month: '2026-09' })).map(e => e.id)).toEqual(['fx']);
    expect(queryHistory(index, query({ currency: 'TRY', month: '2026-10' }))).toEqual([]);
    expect(queryHistory(index, query({ currency: 'IDR', month: '2026-10' })).map(e => e.id)).toEqual(['fx']);
    expect(queryHistory(index, query({ currency: 'IDR', month: '2026-09' }))).toEqual([]);
  });
  it('sorts by latest relevant currency leg and keeps each transfer group once', () => {
    const state = makeState([
      entry('fx', '2026-01-01', { type: 'transfer', toWalletId: 'idr', toAmount: 250000, category: '' }),
      entry('cash', '2026-10-10'),
      entry('bank', '2026-10-10', { walletId: 'idr' }),
    ]);
    const index = createHistoryIndex(state, { transfers: [{ entryId: 'fx', sourceDate: '2026-09-30', destinationDate: '2026-12-02' }] });
    expect(queryHistory(index, query({ period: 'all' })).map(e => e.id)).toEqual(['cash', 'fx']);
    expect(queryHistory(index, query({ period: 'all', currency: 'IDR' })).map(e => e.id)).toEqual(['fx', 'bank']);
  });
  it('keeps unknown-date legs visible and exposes their unknown status without guessing dates', () => {
    const state = makeState([entry('unknown', '2020-01-01', { type: 'transfer', toWalletId: 'idr', toAmount: 250000, category: '' })]);
    const index = createHistoryIndex(state, { transfers: [{ entryId: 'unknown', sourceDate: '2026-09-30', destinationDate: null }] });
    expect(queryHistory(index, query({ currency: 'IDR', month: '2026-10' })).map(e => e.id)).toEqual(['unknown']);
    expect(historyPostingInfo(index, 'unknown', 'IDR')).toEqual({ dates: [], undated: true });
    expect(historyPostingInfo(index, 'unknown', 'TRY')).toEqual({ dates: ['2026-09-30'], undated: false });
    expect(historyPostingInfo(index, 'unknown')).toEqual({ dates: ['2026-09-30'], undated: true });
    expect(state.entries[0].date).toBe('2020-01-01');
  });
  it('a same-currency group spans both posting months without duplicate rows', () => {
    const state = makeState([entry('between', '2026-10-02', { type: 'transfer', toWalletId: 'second', toAmount: 500, category: '' })]);
    state.wallets.push({ id: 'second', name: 'Second lira', currency: 'TRY', kind: 'bank', openingBalance: 0 });
    const index = createHistoryIndex(state, { transfers: [{ entryId: 'between', sourceDate: '2026-09-30', destinationDate: '2026-10-02' }] });
    expect(queryHistory(index, query({ month: '2026-09' })).map(e => e.id)).toEqual(['between']);
    expect(queryHistory(index, query({ month: '2026-10' })).map(e => e.id)).toEqual(['between']);
    expect(queryHistory(index, query({ period: 'all' }))).toHaveLength(1);
  });
});

describe('MW-165 pageOfEntry', () => {
  const list = (count: number) => Array.from({ length: count }, (_, i) => entry(`row-${i}`, '2026-10-01'));
  it('names the page a row is on, at both edges of every page', () => {
    const entries = list(68);
    expect(pageOfEntry(entries, 'row-0')).toBe(1);
    expect(pageOfEntry(entries, 'row-49')).toBe(1);
    expect(pageOfEntry(entries, 'row-50')).toBe(2);
    expect(pageOfEntry(entries, 'row-67')).toBe(2);
    expect(pageOfEntry(list(10003), 'row-10002')).toBe(201);
    expect(pageOfEntry(entries, 'row-7', 5)).toBe(2);
  });
  it('opens a page that really holds the row, for every row of a list that does not fill its last page', () => {
    const entries = list(123);
    for (const row of entries) expect(paginateHistory(entries, pageOfEntry(entries, row.id)).entries).toContain(row);
  });
  it('follows the order the list is in', () => {
    const entries = list(68);
    expect(pageOfEntry(entries, 'row-67')).toBe(2);
    expect(pageOfEntry([...entries].reverse(), 'row-67')).toBe(1);
    expect(pageOfEntry([...entries].reverse(), 'row-0')).toBe(2);
  });
  it('stays on page 1 for an id that is not in the list, without guessing a place for it', () => {
    expect(pageOfEntry(list(68), 'missing')).toBe(1);
    expect(pageOfEntry(list(68), '')).toBe(1);
    expect(pageOfEntry(list(68), 'row-6')).toBe(1);
    expect(pageOfEntry([], 'row-0')).toBe(1);
  });
  it('refuses the page sizes the pager refuses', () => {
    for (const size of [0, -1, 1.5, 201, NaN]) expect(() => pageOfEntry(list(3), 'row-0', size)).toThrow(RangeError);
  });
  it('finds a transfer with postings in two months on the page of the month that is opened', () => {
    // Sixty rows on 30 Oct and a transfer debited 30 Sep and credited 1 Oct: in October it is the oldest row.
    const state = makeState([entry('split', '2026-09-30', { type: 'transfer', toWalletId: 'second', toAmount: 500, category: '' }),
      ...Array.from({ length: 60 }, (_, i) => entry(`row-${i}`, '2026-10-30'))]);
    state.wallets.push({ id: 'second', name: 'Second TRY', currency: 'TRY', kind: 'bank', openingBalance: 0 });
    const index = createHistoryIndex(state, { transfers: [{ entryId: 'split', sourceDate: '2026-09-30', destinationDate: '2026-10-01' }] });
    const october = queryHistory(index, query({ month: '2026-10' })), september = queryHistory(index, query({ month: '2026-09' }));
    expect(october).toHaveLength(61); expect(october.at(-1)?.id).toBe('split');
    expect(pageOfEntry(october, 'split')).toBe(2);
    expect(paginateHistory(october, 2).entries.map(row => row.id)).toContain('split');
    expect(september.map(row => row.id)).toEqual(['split']);
    expect(pageOfEntry(september, 'split')).toBe(1);
    // With the destination wallet selected the list is ordered by that wallet's own dates; the page follows.
    const inWallet = queryHistory(index, query({ month: '2026-10', walletId: 'second' }));
    expect(inWallet.map(row => row.id)).toEqual(['split']);
    expect(pageOfEntry(inWallet, 'split')).toBe(1);
  });
});

describe('previousMonth', () => {
  it('steps back one month and across a year', async () => {
    const { previousMonth } = await import('./historyView');
    expect(previousMonth('2026-11')).toBe('2026-10');
    expect(previousMonth('2026-01')).toBe('2025-12');
    expect(previousMonth('2026-13')).toBeNull();
    expect(previousMonth('Nov 2026')).toBeNull();
  });
});

describe('history search and category filter', () => {
  const state = makeState([
    entry('coffee', '2026-10-04', { amount: 35000, note: 'Kopi sore', category: 'Makan & minum' }),
    entry('fare', '2026-10-05', { amount: 99.75, note: 'Ongkos', category: '' }),
    entry('move', '2026-10-06', { type: 'transfer', toWalletId: 'idr', amount: 1500, toAmount: 350000, fee: 25, category: '', note: 'Pindah' }),
    entry('bank', '2026-10-07', { amount: 12, note: 'POS 123 RAW', category: 'Belanja' }),
  ]);
  const ids = (extra: Partial<HistoryQuery>, index = createHistoryIndex(state)) => queryHistory(index, query(extra)).map(item => item.id).sort();
  it('finds entries by a typed amount, with or without grouping', () => {
    expect(ids({ query: '35.000' })).toEqual(['coffee', 'move']);
    expect(ids({ query: '35000' })).toEqual(['coffee', 'move']);
    expect(ids({ query: '99,75' })).toEqual(['fare']);
    expect(ids({ query: '25' })).toEqual(['move']);
  });
  it('does not treat one digit or mixed text as an amount', () => {
    expect(ids({ query: '3' })).toEqual(['bank']); // the note's own "123", not the amounts 35000 or 350000
    expect(ids({ query: '123' })).toEqual(['bank']);
    expect(ids({ query: 'kopi 35' })).toEqual([]);
  });
  it('searches the title shown on screen as well as the stored note', () => {
    let asked = 0;
    const shownText = (item: Entry) => { asked += 1; return item.id === 'bank' ? 'Toko Buku' : item.note; };
    expect(ids({ query: 'toko buku', shownText })).toEqual(['bank']);
    expect(ids({ query: 'pos 123 raw', shownText })).toEqual(['bank']);
    expect(ids({ query: 'toko buku' })).toEqual([]);
    asked = 0;
    expect(ids({ shownText })).toHaveLength(4); // without a search the titles are never asked for
    expect(asked).toBe(0);
  });
  it('filters by category and never matches transfers', () => {
    expect(ids({ category: 'Makan & minum' })).toEqual(['coffee']);
    expect(ids({ category: 'Belum dikategorikan' })).toEqual(['fare']);
    expect(ids({ category: 'Belanja', query: 'pos' })).toEqual(['bank']);
  });
});

describe('MW-190a: sameDayLastMonth', () => {
  it('cuts last month at the same day while this month runs', () => {
    expect(sameDayLastMonth('2026-12', '2026-12-15')).toBe('2026-11-15');
    expect(sameDayLastMonth('2026-12', '2026-12-01')).toBe('2026-11-01');
    expect(sameDayLastMonth('2026-01', '2026-01-10')).toBe('2025-12-10');
  });

  it('compares with the whole month once the day reaches its end, or outside the running month', () => {
    expect(sameDayLastMonth('2026-12', '2026-12-30')).toBeNull(); // November has 30 days
    expect(sameDayLastMonth('2026-12', '2026-12-31')).toBeNull();
    expect(sameDayLastMonth('2027-03', '2027-03-28')).toBeNull(); // February 2027 has 28 days
    expect(sameDayLastMonth('2028-03', '2028-03-28')).toBe('2028-02-28'); // 2028 is a leap year
    expect(sameDayLastMonth('2026-11', '2026-12-15')).toBeNull();
    expect(sameDayLastMonth('2027-01', '2026-12-15')).toBeNull();
    expect(sameDayLastMonth('bukan', '2026-12-15')).toBeNull();
  });
});

describe('MW-208a: amount and date range', () => {
  const ledger = () => createHistoryIndex(makeState([
    entry('small', '2026-09-28', { amount: -2000 }),
    entry('mid', '2026-10-05', { amount: -15000 }),
    entry('big', '2026-11-02', { type: 'income', amount: 90000 }),
    entry('fx', '2026-10-10', { type: 'transfer', toWalletId: 'idr', amount: 40000, toAmount: 1500000, category: '' }),
  ]));

  it('reads amounts without their sign, in the viewed currency, both ends counted', () => {
    const index = ledger();
    expect(queryHistory(index, query({ period: 'all', minAmount: 15000, maxAmount: 40000 })).map(e => e.id)).toEqual(['fx', 'mid']);
    expect(queryHistory(index, query({ period: 'all', minAmount: 50000 })).map(e => e.id)).toEqual(['big']);
    expect(queryHistory(index, query({ period: 'all', maxAmount: 2000 })).map(e => e.id)).toEqual(['small']);
    // The transfer moves 1.500.000 in rupiah, not 40.000.
    expect(queryHistory(index, query({ currency: 'IDR', period: 'all', minAmount: 1000000 })).map(e => e.id)).toEqual(['fx']);
    expect(queryHistory(index, query({ currency: 'IDR', period: 'all', maxAmount: 40000 }))).toEqual([]);
  });

  it('lets a date range span months in place of the chosen month', () => {
    const index = ledger();
    expect(queryHistory(index, query({ from: '2026-09-28', to: '2026-10-05' })).map(e => e.id)).toEqual(['mid', 'small']);
    expect(queryHistory(index, query({ from: '2026-10-06' })).map(e => e.id)).toEqual(['big', 'fx']);
    expect(queryHistory(index, query({ to: '2026-09-30', period: 'all' })).map(e => e.id)).toEqual(['small']);
    expect(queryHistory(index, query({ from: '2026-10-01', to: '2026-10-31', maxAmount: 20000 })).map(e => e.id)).toEqual(['mid']);
  });

  it('does not carry an amount range into other currency counts', () => {
    const index = ledger();
    expect(otherCurrencyMatches(index, query({ currency: 'IDR', period: 'all', query: 'kopi', minAmount: 1000000 }))).toEqual([{ currency: 'TRY', count: 4 }]);
  });
});

describe('MW-233b: sub-categories in Transaksi', () => {
  const rows = [entry('kopi', '2026-10-01', { category: 'Makan', subcategory: 'Kopi', note: 'Pagi' }),
    entry('siang', '2026-10-02', { category: 'Makan', subcategory: 'Siang', note: 'Warung' }),
    entry('polos', '2026-10-03', { category: 'Makan', note: 'Lain' }),
    entry('buku', '2026-10-04', { category: 'Belanja', note: 'Toko' })];
  const index = createHistoryIndex(makeState(rows));
  const ids = (extra: Partial<HistoryQuery>) => queryHistory(index, query(extra)).map(row => row.id);
  it('narrows a category to one sub-category, or to its rows without one', () => {
    expect(ids({ category: 'Makan' })).toEqual(['polos', 'siang', 'kopi']);
    expect(ids({ category: 'Makan', subcategory: 'Kopi' })).toEqual(['kopi']);
    expect(ids({ category: 'Makan', subcategory: '' })).toEqual(['polos']);
    // Without a category the sub-category choice does nothing.
    expect(ids({ subcategory: 'Kopi' })).toHaveLength(4);
  });
  it('finds a row by its sub-category in the search box', () => {
    expect(ids({ query: 'siang' })).toEqual(['siang']);
  });
});

describe('MW-223a: same month last year', () => {
  it('steps back one year and keeps the month', () => {
    expect(sameMonthLastYear('2026-12')).toBe('2025-12');
    expect(sameMonthLastYear('2026-01')).toBe('2025-01');
    expect(sameMonthLastYear('0001-05')).toBe('0000-05');
    expect(sameMonthLastYear('0000-05')).toBeNull();
    expect(sameMonthLastYear('2026-13')).toBeNull();
  });

  it('cuts last year at the same day while this month runs', () => {
    expect(sameDayLastYear('2026-12', '2026-12-16')).toBe('2025-12-16');
    expect(sameDayLastYear('2026-12', '2026-12-31')).toBeNull();
    expect(sameDayLastYear('2028-02', '2028-02-28')).toBeNull(); // February 2027 has 28 days
    expect(sameDayLastYear('2027-02', '2027-02-27')).toBe('2026-02-27');
    expect(sameDayLastYear('2026-11', '2026-12-16')).toBeNull();
    expect(sameDayLastYear('bukan', '2026-12-16')).toBeNull();
  });
});

describe('MW-223a: spendingChangeText', () => {
  it('names the change in whole percent', () => {
    expect(spendingChangeText(1_200, 1_000)).toBe(' · pengeluaran naik 20% dari tahun lalu');
    expect(spendingChangeText(750, 1_000)).toBe(' · pengeluaran turun 25% dari tahun lalu');
    expect(spendingChangeText(1_002, 1_000)).toBe(' · pengeluaran sama dengan tahun lalu');
    expect(spendingChangeText(0, 1_000)).toBe(' · pengeluaran turun 100% dari tahun lalu');
  });

  it('says nothing when there was no spending last year', () => {
    expect(spendingChangeText(500, 0)).toBe('');
    expect(spendingChangeText(1_200, 1_000, 'bulan lalu')).toBe(' · pengeluaran naik 20% dari bulan lalu');
    expect(spendingChangeText(1_000, 1_000, 'bulan lalu')).toBe(' · pengeluaran sama dengan bulan lalu');
    // MW-300: from ten times up, plain words instead of a four-digit percentage.
    expect(spendingChangeText(10_900, 1_000)).toBe(' · pengeluaran naik 990% dari tahun lalu');
    expect(spendingChangeText(11_000, 1_000)).toBe(' · pengeluaran sekitar 11 kali lipat tahun lalu');
    expect(spendingChangeText(50_000, 1_000, 'bulan lalu')).toBe(' · pengeluaran sekitar 50 kali lipat bulan lalu');
  });
});

describe('MW-236a: rows reused after a save', () => {
  it('rebuilds a row whose record changed and keeps the others right', () => {
    const before = makeState([entry('a', '2026-10-01', { note: 'Kopi pagi' }), entry('b', '2026-10-02', { note: 'Roti' })]);
    createHistoryIndex(before);
    const after = makeState([{ ...before.entries[0] }, { ...before.entries[1], note: 'Susu', amount: 700 }]);
    const index = createHistoryIndex(after);
    expect(queryHistory(index, query({ query: 'roti' }))).toEqual([]);
    expect(queryHistory(index, query({ query: 'susu' }))).toEqual([after.entries[1]]);
    expect(queryHistory(index, query({ query: '700' }))).toEqual([after.entries[1]]);
    // The unchanged record is served as the new object, not the one from the earlier save.
    expect(queryHistory(index, query({ query: 'kopi' }))[0]).toBe(after.entries[0]);
    expect(index.byId.get('a')?.ordinal).toBe(0);
  });

  it('rebuilds every row when a wallet is renamed', () => {
    const state = makeState([entry('a', '2026-10-01')]);
    createHistoryIndex(state);
    const renamed = { ...state, wallets: state.wallets.map(wallet => wallet.id === 'try' ? { ...wallet, name: 'Dompet Harian' } : wallet) };
    expect(queryHistory(createHistoryIndex(renamed), query({ query: 'harian' }))).toEqual(state.entries);
  });

  it('rebuilds a transfer row when its posting date moves', () => {
    const state = makeState([entry('t', '2026-10-31', { type: 'transfer', toWalletId: 'second', toAmount: 500, category: '' })]);
    state.wallets.push({ id: 'second', name: 'Second TRY', currency: 'TRY', kind: 'bank', openingBalance: 0 });
    createHistoryIndex(state, { transfers: [{ entryId: 't', sourceDate: '2026-10-31', destinationDate: '2026-11-02' }] });
    const moved = createHistoryIndex(state, { transfers: [{ entryId: 't', sourceDate: '2026-10-31', destinationDate: '2026-12-05' }] });
    expect(moved.byId.get('t')?.walletDates.second).toEqual(['2026-12-05']);
  });
});

describe('MW-322 tag search', () => {
  it('finds a tag exactly, in any case, and leaves other searches as they were', () => {
    const index = createHistoryIndex(makeState([
      entry('a', '2026-10-01', { note: 'Makan malam #Bali' }),
      entry('b', '2026-10-02', { note: 'Tiket #bali-2027' }),
      entry('c', '2026-10-03', { note: 'Oleh-oleh dari bali' }),
    ]));
    expect(queryHistory(index, query({ query: '#bali' })).map(e => e.id)).toEqual(['a']);
    expect(queryHistory(index, query({ query: '#BALI-2027' })).map(e => e.id)).toEqual(['b']);
    expect(queryHistory(index, query({ query: '#bal' }))).toEqual([]);
    expect(queryHistory(index, query({ query: 'bali' })).map(e => e.id).sort()).toEqual(['a', 'b', 'c']);
  });
});

