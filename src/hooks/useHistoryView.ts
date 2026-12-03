import { useEffect, useMemo, useRef, useState } from 'react';
import type { Currency, State } from '../lib/finance';
import type { StoredData } from '../lib/storage';
import { createHistoryIndex, queryHistory, otherCurrencyMatches, paginateHistory, pageOfEntry, type HistoryPeriod, type HistoryQuery } from '../lib/historyView';
import type { PostingContext } from '../lib/transferPostings';
import { createBankEntryTitleLookup } from '../lib/bankEntryHints';
import { isWalletArchived } from '../lib/walletLifecycle';
import { isCashLinkedEntry } from '../lib/cashScope';
import { canCategorize } from '../lib/review';
import type { ReviewReason } from '../lib/reviewStatus';
import type { HistorySort } from '../components/HistoryFilters';
import type { Page } from '../components/AppNavigation';

interface HistoryViewInput {
  page: Page;
  data: StoredData;
  /** The ledger without the cash wallets that are no longer booked (activeAccountState). */
  activeState: State;
  postingContext: PostingContext;
  currency: Currency;
  month: string;
  /** The currency and month Transaksi last showed; a filter change there returns the list to page 1. */
  historyCurrency: Currency;
  historyMonth: string;
  readOnlyEntryIds: ReadonlySet<string>;
  /** Ringkasan shows the latest rows of its own wallet and period from the same query. */
  dashboardWalletId: string | undefined;
  cashflowPeriod: HistoryPeriod;
}

/**
 * MW-144a: the Transaksi list's own state (search word, type filter, period, wallet, category, order, page,
 * selection) and everything derived from it. Moved out of App.tsx unchanged; the effects keep their order.
 */
export function useHistoryView({
  page, data, activeState, postingContext, currency, month, historyCurrency, historyMonth, readOnlyEntryIds, dashboardWalletId, cashflowPeriod,
}: HistoryViewInput) {
  const state = data.state;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [reviewQueueOpen, setReviewQueueOpen] = useState(false);
  const [reviewReason, setReviewReason] = useState<ReviewReason>('all');
  const [historyWallet, setHistoryWallet] = useState('all');
  const [historyPeriod, setHistoryPeriod] = useState<HistoryPeriod>('month');
  const [historyCategory, setHistoryCategory] = useState('all');
  const [historySort, setHistorySort] = useState<HistorySort>('newest');
  /** The period in use before a search widened it to all periods; restored when the search box is emptied. */
  const periodBeforeSearch = useRef<HistoryPeriod | null>(null);
  const [historyPage, setHistoryPage] = useState(1);
  /** Set by Lihat on a saved transaction: the list opens the page that holds this entry. A new object each time, so every press counts. */
  const [entryToShow, setEntryToShow] = useState<{ id: string } | null>(null);
  const [selectedEntryIds, setSelectedEntryIds] = useState<string[]>([]);
  // A change in the filters resets these controls. Selecting rows or paging alone must still work.
  useEffect(() => { if (selectedEntryIds.length) setSelectedEntryIds([]); }, [state, page, currency, month, query, filter, reviewQueueOpen, historyPeriod, historyPage, reviewReason, historyWallet, historyCategory, historySort]);
  useEffect(() => { if (historyPage !== 1) setHistoryPage(1); }, [query, filter, reviewQueueOpen, historyPeriod, historyCurrency, historyMonth, reviewReason, historyWallet, historyCategory, historySort]);
  const archivedWalletIds = useMemo(() => new Set(data.metadata?.walletArchives?.map(row => row.walletId) ?? []), [data.metadata]);
  const isReviewQueue = page === 'transactions' && reviewQueueOpen;
  const validHistoryWallet = activeState.wallets.find(wallet => wallet.id === historyWallet && (reviewQueueOpen ? !isWalletArchived(data, wallet.id) : wallet.currency === historyCurrency))?.id;
  useEffect(() => { if (historyWallet !== 'all' && !validHistoryWallet) setHistoryWallet('all'); }, [historyWallet, validHistoryWallet]);
  const historyIndex = useMemo(() => createHistoryIndex(activeState, postingContext), [activeState, postingContext]);
  const activityWalletId = page === 'overview' ? dashboardWalletId : page === 'transactions' ? validHistoryWallet : undefined;
  const activityPeriod = page === 'overview' ? cashflowPeriod : historyPeriod;
  const activityQuery = page === 'transactions' ? query : '';
  const searching = !!activityQuery.trim();
  // Built only once a search is typed; titles are cached, so a save re-derives only the entry that changed.
  const historyTitles = useMemo(() => searching ? createBankEntryTitleLookup(data) : undefined,
    // The wording index reads metadata only (as in TransactionTable), so a saved edit does not rebuild it.
    [data.metadata, searching]);
  const activityType = page === 'transactions' ? filter : 'all';
  const activityFilters = useMemo<HistoryQuery>(() => ({
    currency, month, query: activityQuery, type: activityType, period: activityPeriod, walletId: activityWalletId, category: page === 'transactions' && historyCategory !== 'all' ? historyCategory : undefined,
    reviewQueue: isReviewQueue, reviewReason, reviewExcludedWalletIds: archivedWalletIds, reviewExcludedEntryIds: readOnlyEntryIds,
    shownText: historyTitles,
  }), [historyTitles, currency, month, activityQuery, activityType, activityPeriod, activityWalletId, isReviewQueue, reviewReason, archivedWalletIds, readOnlyEntryIds, page, historyCategory]);
  const allTransactions = useMemo(() => queryHistory(historyIndex, activityFilters), [historyIndex, activityFilters]);
  const matchesElsewhere = useMemo(() => allTransactions.length ? [] : otherCurrencyMatches(historyIndex, activityFilters),
    [allTransactions, historyIndex, activityFilters]);
  // The index hands rows over newest first; the other orders are a copy, the entries themselves are untouched.
  const orderedTransactions = useMemo(() => page !== 'transactions' || historySort === 'newest' ? allTransactions
    : historySort === 'oldest' ? [...allTransactions].reverse()
    : [...allTransactions].sort((a, b) => (Math.abs(a.amount) - Math.abs(b.amount)) * (historySort === 'largest' ? -1 : 1)), [allTransactions, historySort, page]);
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
  /** Every filter back to its start, as openHistory in App.tsx sets them when it opens Transaksi. */
  function resetHistoryFilters(walletId: string, period: HistoryPeriod, scope: 'history' | 'review') {
    setQuery(''); setHistoryWallet(walletId); setFilter('all'); setReviewQueueOpen(scope === 'review'); setReviewReason('all');
    setHistoryPeriod(period); setHistoryPage(1); setSelectedEntryIds([]); setHistoryCategory('all'); setHistorySort('newest'); periodBeforeSearch.current = null;
  }
  // Money in and out across every row the filters match, in the selected wallet or currency. Transfers between
  // wallets and balance adjustments are neither; the review queue mixes currencies, so it gets no total.
  const historyTotals = useMemo(() => {
    if (page !== 'transactions' || isReviewQueue || !allTransactions.length) return undefined;
    // The stored amounts are exact minor units. Their sum can exceed the safe Number range.
    let inflow = 0n, outflow = 0n;
    for (const entry of allTransactions) {
      if (entry.type === 'transfer' || entry.type === 'adjustment') continue;
      const amount = BigInt(Math.abs(entry.amount));
      if (entry.type === 'income' || entry.type !== 'expense' && entry.amount > 0) inflow += amount;
      else outflow += amount;
    }
    return { inflow, outflow };
  }, [allTransactions, page, isReviewQueue]);
  const selectedSet = useMemo(() => new Set(selectedEntryIds), [selectedEntryIds]);
  const selectedEntries = allTransactions.filter(e => selectedSet.has(e.id) && canCategorize(e) && !isCashLinkedEntry(state, e) && !readOnlyEntryIds.has(e.id));
  const selectableIds = useMemo(() => page === 'transactions' ? allTransactions.filter(e => canCategorize(e) && !isCashLinkedEntry(state, e) && !readOnlyEntryIds.has(e.id)).map(e => e.id) : [], [allTransactions, state, readOnlyEntryIds, page]);
  const selection = {
    ids: selectedSet,
    toggle: (id: string) => setSelectedEntryIds(ids => ids.includes(id) ? ids.filter(value => value !== id) : [...ids, id]),
    toggleAll: () => {
      const eligible = historySlice.entries.filter(entry => canCategorize(entry) && !isCashLinkedEntry(state, entry) && !readOnlyEntryIds.has(entry.id)).map(e => e.id);
      setSelectedEntryIds(eligible.every(id => selectedSet.has(id)) ? [] : eligible);
    },
  };
  return {
    query, setQuery, filter, setFilter, setReviewQueueOpen, reviewReason, setReviewReason,
    setHistoryWallet, historyPeriod, setHistoryPeriod, historyCategory, setHistoryCategory, historySort, setHistorySort,
    periodBeforeSearch, setEntryToShow, setSelectedEntryIds,
    isReviewQueue, validHistoryWallet, activityWalletId, allTransactions, matchesElsewhere, historySlice, historyFiltered,
    turnHistoryPage, resetHistoryFilters, historyTotals, selectedEntries, selectableIds, selection,
  };
}
