import { useSyncExternalStore } from 'react';
import type { HistoryPeriod, HistoryRange } from '../lib/historyView';
import type { ReviewReason } from '../lib/reviewStatus';
import type { HistorySort } from '../components/HistoryFilters';

/** The Transaksi list's own state: what used to be the useState values of useHistoryView (MW-144a). */
export interface HistoryFilterState {
  query: string;
  filter: string;
  reviewQueueOpen: boolean;
  reviewReason: ReviewReason;
  historyWallet: string;
  historyPeriod: HistoryPeriod;
  historyCategory: string;
  /** MW-233b: null shows every sub-category of the chosen category, '' only rows without one. */
  historySubcategory: string | null;
  historySort: HistorySort;
  /** MW-208a: the amount range as typed and the date range, all empty when unused. */
  historyRange: HistoryRange;
  historyPage: number;
  /** Set by Lihat on a saved transaction: the list opens the page that holds this entry. A new object each time, so every press counts. */
  entryToShow: { id: string } | null;
  selectedEntryIds: string[];
}

const EMPTY_RANGE: HistoryRange = { min: '', max: '', from: '', to: '' };

const START: HistoryFilterState = {
  query: '', filter: 'all', reviewQueueOpen: false, reviewReason: 'all', historyWallet: 'all', historyPeriod: 'month',
  historyCategory: 'all', historySubcategory: null, historySort: 'newest', historyRange: EMPTY_RANGE, historyPage: 1, entryToShow: null, selectedEntryIds: [],
};

type Update<T> = T | ((current: T) => T);

/**
 * MW-144b: the list state lives outside App's render, so the state survives a page change (as it did in App) while
 * only the components that read a value re-render when it changes. Typing in the search box re-renders TransactionsPage;
 * App reads the period, the review queue and the wallet only.
 */
export function createHistoryStore() {
  let state = START;
  /** The period in use before a search widened it to all periods; restored when the search box is emptied. */
  const periodBeforeSearch = { current: null as HistoryPeriod | null };
  let lastFilters: readonly unknown[] | null = null;
  const listeners = new Set<() => void>();
  function patch(next: Partial<HistoryFilterState>) {
    const changed = (Object.keys(next) as (keyof HistoryFilterState)[]).some(key => !Object.is(state[key], next[key]));
    if (!changed) return;
    state = { ...state, ...next };
    for (const listener of [...listeners]) listener();
  }
  function setter<K extends keyof HistoryFilterState>(key: K) {
    return (value: Update<HistoryFilterState[K]>) => patch({ [key]: typeof value === 'function' ? (value as (current: HistoryFilterState[K]) => HistoryFilterState[K])(state[key]) : value } as Partial<HistoryFilterState>);
  }
  return {
    get: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    setQuery: setter('query'),
    setFilter: setter('filter'),
    setReviewQueueOpen: setter('reviewQueueOpen'),
    setReviewReason: setter('reviewReason'),
    setHistoryWallet: setter('historyWallet'),
    setHistoryPeriod: setter('historyPeriod'),
    /** A new category starts with all of its sub-categories shown. */
    setHistoryCategory(category: string) { patch({ historyCategory: category, historySubcategory: null }); },
    setHistorySubcategory: setter('historySubcategory'),
    setHistorySort: setter('historySort'),
    setHistoryRange: setter('historyRange'),
    setHistoryPage: setter('historyPage'),
    setEntryToShow: setter('entryToShow'),
    setSelectedEntryIds: setter('selectedEntryIds'),
    periodBeforeSearch,
    /**
     * Records the filters the list shows and says whether they differ from the ones recorded last. Kept in the store,
     * not in the page, so coming back to Transaksi with the same filters keeps its page number, as it did in App.
     */
    filtersChanged(key: readonly unknown[]): boolean {
      const changed = !lastFilters || lastFilters.length !== key.length || key.some((value, i) => !Object.is(value, lastFilters![i]));
      lastFilters = key;
      return changed;
    },
    /** Every filter back to its start, as openHistory in App.tsx sets them when it opens Transaksi. */
    resetHistoryFilters(walletId: string, period: HistoryPeriod, scope: 'history' | 'review') {
      patch({ query: '', historyWallet: walletId, filter: 'all', reviewQueueOpen: scope === 'review', reviewReason: 'all',
        historyPeriod: period, historyPage: 1, selectedEntryIds: [], historyCategory: 'all', historySubcategory: null, historySort: 'newest', historyRange: EMPTY_RANGE });
      periodBeforeSearch.current = null;
    },
  };
}

export type HistoryStore = ReturnType<typeof createHistoryStore>;

/** Reads one value of the list state; the component re-renders only when that value changes. */
export function useHistoryValue<T>(store: HistoryStore, read: (state: HistoryFilterState) => T): T {
  return useSyncExternalStore(store.subscribe, () => read(store.get()), () => read(store.get()));
}
