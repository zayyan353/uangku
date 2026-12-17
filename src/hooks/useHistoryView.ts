import { useEffect, useMemo } from 'react';
import { parseMoney, type Currency, type State } from '../lib/finance';
import type { StoredData } from '../lib/storage';
import { queryHistory, otherCurrencyMatches, paginateHistory, pageOfEntry, type HistoryIndex, type HistoryPeriod, type HistoryQuery } from '../lib/historyView';
import { createBankEntryTitleLookup } from '../lib/bankEntryHints';
import { isWalletArchived } from '../lib/walletLifecycle';
import { isCashLinkedEntry } from '../lib/cashScope';
import { canCategorize } from '../lib/review';
import { useHistoryValue, type HistoryStore } from './historyStore';

interface HistoryViewInput {
  store: HistoryStore;
  data: StoredData;
  /** The ledger without the cash wallets that are no longer booked (activeAccountState). */
  activeState: State;
  /** Built once in App from activeState and the posting dates; Ringkasan queries the same index. */
  historyIndex: HistoryIndex;
  currency: Currency;
  month: string;
  /** The currency and month Transaksi last showed; a filter change there returns the list to page 1. */
  historyCurrency: Currency;
  historyMonth: string;
  readOnlyEntryIds: ReadonlySet<string>;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function readRangeAmount(text: string, currency: Currency): number | undefined {
  if (!text.trim()) return undefined;
  const amount = parseMoney(text, currency);
  return amount === null ? undefined : Math.abs(amount);
}

/** The chosen wallet while it still fits the list: in the review queue any wallet not archived, otherwise one of the currency shown. */
export function validHistoryWalletId(data: StoredData, activeState: State, historyWallet: string, reviewQueueOpen: boolean, historyCurrency: Currency): string | undefined {
  return activeState.wallets.find(wallet => wallet.id === historyWallet && (reviewQueueOpen ? !isWalletArchived(data, wallet.id) : wallet.currency === historyCurrency))?.id;
}

/**
 * MW-144a: the Transaksi list's own state (search word, type filter, period, wallet, category, order, page,
 * selection) and everything derived from it. MW-144b: the state sits in a HistoryStore and the hook is used by
 * TransactionsPage only, so typing re-renders that page and not App. The effects keep their order.
 */
export function useHistoryView({
  store, data, activeState, historyIndex, currency, month, historyCurrency, historyMonth, readOnlyEntryIds,
}: HistoryViewInput) {
  const state = data.state;
  const {
    query, filter, reviewQueueOpen, reviewReason, historyWallet, historyPeriod, historyCategory, historySubcategory, historySort, historyRange, historyPage, entryToShow, selectedEntryIds,
  } = useHistoryValue(store, current => current);
  const { setHistoryPage, setHistoryWallet, setEntryToShow, setSelectedEntryIds } = store;
  // A change in the filters resets these controls. Selecting rows or paging alone must still work. Opening
  // Transaksi counts as a change, as a page change did when this ran in App: the selection is cleared on the way in.
  useEffect(() => { if (selectedEntryIds.length) setSelectedEntryIds([]); }, [state, currency, month, query, filter, reviewQueueOpen, historyPeriod, historyPage, reviewReason, historyWallet, historyCategory, historySubcategory, historySort, historyRange]);
  // The store remembers the filters seen last, so coming back to Transaksi with the same filters keeps its page.
  const pageFilters = [query, filter, reviewQueueOpen, historyPeriod, historyCurrency, historyMonth, reviewReason, historyWallet, historyCategory, historySubcategory, historySort, historyRange];
  useEffect(() => { if (store.filtersChanged(pageFilters) && historyPage !== 1) setHistoryPage(1); }, pageFilters);
  const archivedWalletIds = useMemo(() => new Set(data.metadata?.walletArchives?.map(row => row.walletId) ?? []), [data.metadata]);
  const isReviewQueue = reviewQueueOpen;
  const validHistoryWallet = validHistoryWalletId(data, activeState, historyWallet, reviewQueueOpen, historyCurrency);
  useEffect(() => { if (historyWallet !== 'all' && !validHistoryWallet) setHistoryWallet('all'); }, [historyWallet, validHistoryWallet]);
  const searching = !!query.trim();
  // Built only once a search is typed; titles are cached, so a save re-derives only the entry that changed.
  const historyTitles = useMemo(() => searching ? createBankEntryTitleLookup(data) : undefined,
    // The wording index reads metadata only (as in TransactionTable), so a saved edit does not rebuild it.
    [data.metadata, searching]);
  // MW-208a: a range end that cannot be read as money or a date is left out, as if empty.
  const minAmount = readRangeAmount(historyRange.min, currency), maxAmount = readRangeAmount(historyRange.max, currency);
  const from = DAY.test(historyRange.from) ? historyRange.from : undefined, to = DAY.test(historyRange.to) ? historyRange.to : undefined;
  const activityFilters = useMemo<HistoryQuery>(() => ({
    currency, month, query, type: filter, period: historyPeriod, walletId: validHistoryWallet, category: historyCategory !== 'all' ? historyCategory : undefined,
    subcategory: historyCategory !== 'all' && historySubcategory !== null ? historySubcategory : undefined,
    reviewQueue: isReviewQueue, reviewReason, reviewExcludedWalletIds: archivedWalletIds, reviewExcludedEntryIds: readOnlyEntryIds,
    shownText: historyTitles, minAmount, maxAmount, from, to,
  }), [minAmount, maxAmount, from, to, historyTitles, currency, month, query, filter, historyPeriod, validHistoryWallet, isReviewQueue, reviewReason, archivedWalletIds, readOnlyEntryIds, historyCategory, historySubcategory]);
  const allTransactions = useMemo(() => queryHistory(historyIndex, activityFilters), [historyIndex, activityFilters]);
  const matchesElsewhere = useMemo(() => allTransactions.length ? [] : otherCurrencyMatches(historyIndex, activityFilters),
    [allTransactions, historyIndex, activityFilters]);
  // The index hands rows over newest first; the other orders are a copy, the entries themselves are untouched.
  const orderedTransactions = useMemo(() => historySort === 'newest' ? allTransactions
    : historySort === 'oldest' ? [...allTransactions].reverse()
    : [...allTransactions].sort((a, b) => (Math.abs(a.amount) - Math.abs(b.amount)) * (historySort === 'largest' ? -1 : 1)), [allTransactions, historySort]);
  const historySlice = paginateHistory(orderedTransactions, historyPage);
  // Lihat: the page that holds the saved row, in the order the list is in now. This effect must stay below the one
  // that returns the list to page 1 when its month or filters change: Lihat triggers both in one commit, and the
  // later one decides the page. Once that page is on screen, its row is brought to the middle of the window,
  // clear of the fixed navigation. An entry that is not in the list leaves page 1 as it is.
  useEffect(() => {
    if (!entryToShow) return;
    const wanted = pageOfEntry(orderedTransactions, entryToShow.id);
    if (historySlice.page !== wanted) { setHistoryPage(wanted); return; }
    setEntryToShow(null);
    const rows = document.querySelectorAll<HTMLTableRowElement>('.transactions-panel tr[data-entry-id]');
    Array.from(rows).find(row => row.dataset.entryId === entryToShow.id)?.scrollIntoView({ block: 'center' });
  }, [entryToShow, historySlice.page, orderedTransactions]);
  // Rows exist but the filters hide them all, as opposed to a ledger with nothing in this currency yet.
  const historyFiltered = (isReviewQueue ? historyIndex.rows.length : historyIndex.rowsByCurrency.get(currency)?.length ?? 0) > 0;
  function turnHistoryPage(next: number) {
    setHistoryPage(next);
    requestAnimationFrame(() => document.querySelector('.history-scope')?.scrollIntoView({ block: 'start' }));
  }
  // Money in and out across every row the filters match, in the selected wallet or currency. Transfers between
  // wallets and balance adjustments are neither; the review queue mixes currencies, so it gets no total.
  const historyTotals = useMemo(() => {
    if (isReviewQueue || !allTransactions.length) return undefined;
    // The stored amounts are exact minor units. Their sum can exceed the safe Number range.
    let inflow = 0n, outflow = 0n;
    for (const entry of allTransactions) {
      if (entry.type === 'transfer' || entry.type === 'adjustment') continue;
      const amount = BigInt(Math.abs(entry.amount));
      if (entry.type === 'income' || entry.type !== 'expense' && entry.amount > 0) inflow += amount;
      else outflow += amount;
    }
    return { inflow, outflow };
  }, [allTransactions, isReviewQueue]);
  const selectedSet = useMemo(() => new Set(selectedEntryIds), [selectedEntryIds]);
  const selectedEntries = allTransactions.filter(e => selectedSet.has(e.id) && canCategorize(e) && !isCashLinkedEntry(state, e) && !readOnlyEntryIds.has(e.id));
  const selectableIds = useMemo(() => allTransactions.filter(e => canCategorize(e) && !isCashLinkedEntry(state, e) && !readOnlyEntryIds.has(e.id)).map(e => e.id), [allTransactions, state, readOnlyEntryIds]);
  const selection = {
    ids: selectedSet,
    toggle: (id: string) => setSelectedEntryIds(ids => ids.includes(id) ? ids.filter(value => value !== id) : [...ids, id]),
    toggleAll: () => {
      const eligible = historySlice.entries.filter(entry => canCategorize(entry) && !isCashLinkedEntry(state, entry) && !readOnlyEntryIds.has(entry.id)).map(e => e.id);
      setSelectedEntryIds(eligible.every(id => selectedSet.has(id)) ? [] : eligible);
    },
  };
  return {
    query, filter, reviewReason, historyPeriod, historyCategory, historySubcategory, historySort, historyRange,
    rangeFrom: from, rangeTo: to,
    rangeActive: minAmount !== undefined || maxAmount !== undefined || !!from || !!to,
    isReviewQueue, validHistoryWallet, allTransactions, matchesElsewhere, historySlice, historyFiltered,
    turnHistoryPage, historyTotals, selectedEntries, selectableIds, selection,
  };
}

/** Ringkasan's "Transaksi terbaru": the rows of its own wallet and period, newest first, from the index Transaksi uses. */
export function useRecentEntries(historyIndex: HistoryIndex, shown: boolean, currency: Currency, month: string, walletId: string | undefined, period: HistoryPeriod) {
  return useMemo(() => shown ? queryHistory(historyIndex, { currency, month, query: '', type: 'all', period, walletId }) : [],
    [historyIndex, shown, currency, month, walletId, period]);
}
