import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Entry } from '../lib/finance';
import type { StoredData } from '../lib/storage';
import { createHistoryIndex } from '../lib/historyView';
import { createPostingDateIndex } from '../lib/transferPostings';
import { createHistoryStore } from './historyStore';
import { useHistoryView, useRecentEntries } from './useHistoryView';

let serial = 0;
function entry(date: string, amount: number, walletId: string, extra: Partial<Entry> = {}): Entry {
  return { id: `e${String(++serial).padStart(3, '0')}`, date, amount, type: 'expense', walletId, note: 'Contoh', category: 'Makan', ...extra };
}
const sample = (): StoredData => ({ app: 'uangku', version: 1, demo: false, state: { version: 1, wallets: [
  { id: 'a', name: 'Bank A', kind: 'bank', currency: 'IDR', openingBalance: 0 },
  { id: 'b', name: 'Dompet B', kind: 'ewallet', currency: 'IDR', openingBalance: 0 },
  { id: 'u', name: 'Bank U', kind: 'bank', currency: 'USD', openingBalance: 0 },
], entries: [
  entry('2026-06-03', 30_000, 'a'),
  entry('2026-06-10', 500_000, 'a', { type: 'income', category: 'Gaji' }),
  entry('2026-06-12', 12_000, 'b'),
  entry('2026-05-20', 7_000, 'a'),
  entry('2026-06-05', 15, 'u'),
] } });
const indexOf = (data: StoredData) => createHistoryIndex(data.state, createPostingDateIndex(data.metadata));

type View = ReturnType<typeof useHistoryView>;
/** Renders the hook once on the server: the memos run, effects do not. */
function viewOf(store = createHistoryStore(), data = sample()): View {
  let view: View | undefined;
  function Probe() {
    view = useHistoryView({
      store, data, activeState: data.state, historyIndex: indexOf(data), currency: 'IDR', month: '2026-06',
      historyCurrency: 'IDR', historyMonth: '2026-06', readOnlyEntryIds: new Set(),
    });
    return null;
  }
  renderToStaticMarkup(<Probe />);
  if (!view) throw Error('hook did not run');
  return view;
}

describe('useHistoryView (MW-144a, MW-144b)', () => {
  it('starts Transaksi on the month and currency on screen, newest first, page 1', () => {
    const view = viewOf();
    expect(view.query).toBe('');
    expect(view.filter).toBe('all');
    expect(view.historyPeriod).toBe('month');
    expect(view.historySort).toBe('newest');
    expect(view.isReviewQueue).toBe(false);
    expect(view.allTransactions.map(row => row.date)).toEqual(['2026-06-12', '2026-06-10', '2026-06-03']);
    expect(view.historySlice.page).toBe(1);
    expect(view.historyFiltered).toBe(true);
    expect(view.historyTotals).toEqual({ inflow: 500_000n, outflow: 42_000n });
    expect(view.selectableIds).toHaveLength(3);
    expect(view.selection.ids.size).toBe(0);
  });

  it('reads the list state from the store, which outlives the page', () => {
    const store = createHistoryStore();
    store.setQuery('contoh');
    store.setHistoryWallet('b');
    const view = viewOf(store);
    expect(view.query).toBe('contoh');
    expect(view.validHistoryWallet).toBe('b');
    expect(view.allTransactions.map(row => row.walletId)).toEqual(['b']);
  });

  it('gives Ringkasan the rows of its own wallet, and nothing on other pages', () => {
    let rows: Entry[] = [], hidden: Entry[] = [];
    function Probe() {
      const index = indexOf(sample());
      rows = useRecentEntries(index, true, 'IDR', '2026-06', 'a', 'month');
      hidden = useRecentEntries(index, false, 'IDR', '2026-06', 'a', 'month');
      return null;
    }
    renderToStaticMarkup(<Probe />);
    expect(rows.map(row => [row.walletId, row.date])).toEqual([['a', '2026-06-10'], ['a', '2026-06-03']]);
    expect(hidden).toEqual([]);
  });
});

describe('createHistoryStore (MW-144b)', () => {
  it('tells listeners about a change only, and keeps the values App reads when the search word changes', () => {
    const store = createHistoryStore();
    let calls = 0;
    const stop = store.subscribe(() => { calls++; });
    const before = store.get();
    store.setQuery('kopi');
    expect(calls).toBe(1);
    // App reads these three; useSyncExternalStore re-renders it only when one of them changes.
    expect([store.get().historyPeriod, store.get().reviewQueueOpen, store.get().historyWallet]).toEqual([before.historyPeriod, before.reviewQueueOpen, before.historyWallet]);
    store.setQuery('kopi');
    expect(calls).toBe(1);
    store.setSelectedEntryIds(ids => [...ids, 'e1']);
    expect(store.get().selectedEntryIds).toEqual(['e1']);
    stop();
    store.setQuery('teh');
    expect(calls).toBe(2);
  });

  it('opens Transaksi with every filter at its start, as openHistory did', () => {
    const store = createHistoryStore();
    store.setQuery('kopi'); store.setFilter('expense'); store.setHistoryCategory('Makan'); store.setHistorySort('largest');
    store.setHistoryPage(3); store.setSelectedEntryIds(['e1']); store.periodBeforeSearch.current = 'month';
    store.resetHistoryFilters('a', 'all', 'review');
    expect(store.get()).toMatchObject({ query: '', historyWallet: 'a', filter: 'all', reviewQueueOpen: true, reviewReason: 'all',
      historyPeriod: 'all', historyPage: 1, selectedEntryIds: [], historyCategory: 'all', historySort: 'newest' });
    expect(store.periodBeforeSearch.current).toBeNull();
  });

  it('MW-233b: a new category or a reset shows every sub-category again', () => {
    const store = createHistoryStore();
    store.setHistoryCategory('Makan'); store.setHistorySubcategory('Kopi');
    expect(store.get().historySubcategory).toBe('Kopi');
    store.setHistoryCategory('Belanja');
    expect(store.get().historySubcategory).toBeNull();
    store.setHistoryCategory('Makan'); store.setHistorySubcategory('');
    store.resetHistoryFilters('all', 'month', 'history');
    expect(store.get()).toMatchObject({ historyCategory: 'all', historySubcategory: null });
  });

  it('MW-233b: lists only the rows of the chosen sub-category', () => {
    const data = sample();
    data.state.entries[0].subcategory = 'Kopi';
    const store = createHistoryStore();
    store.setHistoryCategory('Makan'); store.setHistorySubcategory('Kopi');
    expect(viewOf(store, data).allTransactions.map(row => row.subcategory)).toEqual(['Kopi']);
    store.setHistorySubcategory('');
    expect(viewOf(store, data).allTransactions.every(row => row.subcategory === undefined && row.category === 'Makan')).toBe(true);
  });

  it('returns to page 1 only when the filters differ from the ones seen last, also across a page change', () => {
    const store = createHistoryStore();
    expect(store.filtersChanged(['', 'all', 'IDR', '2026-06'])).toBe(true);
    // Leaving Transaksi and coming back with the same filters mounts the page again: its page number stays.
    expect(store.filtersChanged(['', 'all', 'IDR', '2026-06'])).toBe(false);
    expect(store.filtersChanged(['', 'all', 'IDR', '2026-05'])).toBe(true);
  });
});

describe('App.tsx after MW-144b', () => {
  const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  const page = readFileSync(new URL('../components/TransactionsPage.tsx', import.meta.url), 'utf8');
  it('MW-208a: reads the typed amount range in the shown currency and lets a date range span months', () => {
    const store = createHistoryStore();
    store.setHistoryRange({ min: '50', max: '400', from: '2026-05-01', to: '2026-06-30' });
    const view = viewOf(store);
    expect(view.allTransactions.map(row => row.date)).toEqual(['2026-06-12', '2026-06-03', '2026-05-20']);
    expect(view.rangeActive).toBe(true);
    expect(view.rangeFrom).toBe('2026-05-01');
    store.setHistoryRange({ min: 'abc', max: '', from: '', to: 'bukan' });
    const loose = viewOf(store);
    expect(loose.rangeActive).toBe(false);
    expect(loose.allTransactions).toHaveLength(3);
    store.resetHistoryFilters('all', 'month', 'history');
    expect(store.get().historyRange).toEqual({ min: '', max: '', from: '', to: '' });
  });

  it('leaves the list state and the Transaksi markup to TransactionsPage', () => {
    for (const name of ['setQuery', 'setFilter', 'setHistoryWallet', 'setHistoryPeriod', 'setHistoryCategory', 'setHistorySort', 'setHistoryPage', 'setSelectedEntryIds', 'setEntryToShow']) {
      expect(app, name).not.toMatch(new RegExp(`\\b${name}\\] = useState`));
    }
    expect(app).not.toContain('queryHistory(');
    expect(app).not.toContain('useHistoryView(');
    expect(app).toContain('<TransactionsPage');
    expect(page).toContain('useHistoryView({');
    expect(page).toContain('data-testid="history-scope"');
    // MW-280: the bulk-category hint only shows when there is something to pick.
    expect(page).toContain("{allTransactions.length > 0 && ' Pilih catatan di halaman ini untuk kategori massal.'}");
    // A keystroke must not reach App: it reads only the period, the review queue and the wallet from the store.
    const read = [...app.matchAll(/useHistoryValue\(historyStore, current => current\.(\w+)\)/g)].map(match => match[1]).sort();
    expect(read).toEqual(['historyPeriod', 'historyWallet', 'reviewQueueOpen']);
    expect(app).not.toMatch(/useHistoryValue\(historyStore, current => current\)/);
    // The CSV keeps its byte order mark as a visible escape, as App.tsx wrote it, not as an invisible character.
    expect(page).toContain('downloadText(`\\ufeff${historyCsv(rows)}`');
    expect(page).not.toContain('﻿');
  });
});
