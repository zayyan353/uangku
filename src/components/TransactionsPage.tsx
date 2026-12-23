import { useMemo, type ReactNode } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, CircleHelp, History, Plus, Search } from 'lucide-react';
import { formatDate, formatMoney, subcategoriesOf, unlistedCategoriesOf, type Currency, type Entry, type State } from '../lib/finance';
import type { StoredData } from '../lib/storage';
import { monthLabel, type HistoryIndex } from '../lib/historyView';
import type { PostingContext } from '../lib/transferPostings';
import { isWalletArchived } from '../lib/walletLifecycle';
import { createBankEntryPresentationLookup } from '../lib/bankEntryHints';
import { historyCsv, historyCsvRows } from '../lib/csvExport';
import { downloadText } from '../lib/downloadText';
import { deviceDay } from '../lib/today';
import { tagsInUse } from '../lib/tags';
import { useHistoryView } from '../hooks/useHistoryView';
import type { HistoryStore } from '../hooks/historyStore';
import { TidyCheck } from './TidyCheck';
import { HistoryFilters } from './HistoryFilters';
import BulkReviewPanel from './BulkReviewPanel';
import TransactionTable from './TransactionTable';
import { maskedMoney, usePrivacyAmounts } from './PrivacyAmounts';

/**
 * MW-144b: the Transaksi page owns the list hook, so a keystroke in its search box re-renders this page only.
 * The markup and the handlers are the ones App.tsx had; saving still goes through App's callbacks.
 */
export default function TransactionsPage({
  store, data, activeState, historyIndex, postingContext, today, currency, month, historyCurrency, historyMonth, readOnlyEntryIds,
  tools, pendingReview, categoryNames, notify, onReset, onEdit, onDetail, onBulkCategory, onQuickCategory, onCurrencyChange, onRecord, onImport,
}: {
  store: HistoryStore;
  data: StoredData;
  activeState: State;
  historyIndex: HistoryIndex;
  postingContext: PostingContext;
  /** The clock's day, for "Cek kerapian data". */
  today: string;
  currency: Currency;
  month: string;
  historyCurrency: Currency;
  historyMonth: string;
  readOnlyEntryIds: ReadonlySet<string>;
  /** Kelola kategori and Isi kategori otomatis, above the filters. */
  tools: ReactNode;
  pendingReview: { total: number; type: number; category: number };
  categoryNames: readonly string[];
  notify: (text: string) => void;
  /** Back to every transaction of this month, as "Semua transaksi" and "Reset filter" did in App. */
  onReset: () => void;
  onEdit: (entry: Entry) => void;
  onDetail: (entry: Entry) => void;
  /** Saves one category for the chosen rows; `clear` empties the selection once the save succeeded. */
  onBulkCategory: (entries: Entry[], category: string, confirmUnreviewed: boolean, clear: () => void) => void;
  onQuickCategory: (entry: Entry, category: string) => void;
  onCurrencyChange: (code: Currency) => void;
  onRecord: () => void;
  onImport: () => void;
}) {
  const { hidden } = usePrivacyAmounts();
  const displayMoney = (amount: number | bigint, code: Currency) => hidden ? maskedMoney(code) : formatMoney(amount, code);
  const state = data.state;
  const pendingCount = pendingReview.total;
  const reportMonth = monthLabel(month);
  const {
    query, filter, reviewReason, historyPeriod, historyCategory, historySubcategory, historySort, historyRange, rangeActive, rangeFrom, rangeTo,
    isReviewQueue, validHistoryWallet, allTransactions, matchesElsewhere, historySlice, historyFiltered,
    turnHistoryPage, historyTotals, selectedEntries, selectableIds, selection,
  } = useHistoryView({ store, data, activeState, historyIndex, currency, month, historyCurrency, historyMonth, readOnlyEntryIds });
  const { setQuery, setFilter, setReviewQueueOpen, setReviewReason, setHistoryWallet, setHistoryPeriod, setHistoryCategory, setHistorySubcategory, setHistorySort, setHistoryRange, setSelectedEntryIds, periodBeforeSearch } = store;
  // MW-233b: the sub-categories already used in the chosen category, for its own filter.
  const subcategoryOptions = useMemo(() => historyCategory === 'all' ? [] : subcategoriesOf(state.entries, historyCategory), [state.entries, historyCategory]);
  // Older category names that records still carry stay filterable after they leave the settings.
  // MW-322: tags come from notes, which privacy mode hides, so the picker hides with them.
  const tagOptions = useMemo(() => tagsInUse(state.entries.map(entry => entry.note)).map(item => item.tag), [state.entries]);
  const oldCategoryOptions = useMemo(() => unlistedCategoriesOf(state.entries, categoryNames), [state.entries, categoryNames]);
  function downloadHistoryCsv() {
    // Every row matching the current filters, not only the visible page.
    const presentation = createBankEntryPresentationLookup(data);
    const rows = historyCsvRows(allTransactions, state.wallets, {
      currency: isReviewQueue ? undefined : currency, walletId: validHistoryWallet,
      month: !isReviewQueue && historyPeriod === 'month' && !rangeFrom && !rangeTo ? month : undefined,
      from: isReviewQueue ? undefined : rangeFrom, to: isReviewQueue ? undefined : rangeTo,
      postingContext, title: entry => presentation(entry).title,
    });
    const scope = isReviewQueue ? 'perlu-dirapikan' : `${currency}-${rangeFrom || rangeTo ? `${rangeFrom ?? 'awal'}-sampai-${rangeTo ?? 'sekarang'}` : historyPeriod === 'all' ? 'semua' : reportMonth.replace(/\s+/g, '-').toLowerCase()}`;
    downloadText(`\ufeff${historyCsv(rows)}`, `uangku-riwayat-${scope}-${deviceDay()}.csv`, 'text/csv;charset=utf-8');
    notify(`${allTransactions.length} transaksi diunduh sebagai CSV.`);
  }
  return <section className="panel transactions-panel">{tools}{isReviewQueue && <div className="review-scope"><CircleHelp size={18} /><div><strong>Perlu dirapikan · <span data-testid="review-total" data-count={pendingCount}>{pendingCount}</span> catatan</strong><p>Semua mata uang dan semua periode. <span hidden={!pendingReview.type}><span data-testid="review-types" data-count={pendingReview.type}>{pendingReview.type}</span> jenis perlu dicek{pendingReview.category > 0 ? ' · ' : '. '}</span><span hidden={!pendingReview.category}><span data-testid="review-categories" data-count={pendingReview.category}>{pendingReview.category}</span> kategori belum diisi. </span>Saldo sudah tercatat.</p></div><button className="button secondary small review-back" onClick={onReset}><ChevronLeft size={16} /> Semua transaksi</button></div>}{!isReviewQueue && <TidyCheck state={activeState} today={today} postingContext={postingContext} readOnlyEntryIds={readOnlyEntryIds} onEdit={onEdit} />}<HistoryFilters isReviewQueue={isReviewQueue} query={query} onQueryChange={value => {
        setQuery(value);
        if (value.trim() && !query.trim() && historyPeriod === 'month') { periodBeforeSearch.current = historyPeriod; setHistoryPeriod('all'); }
        else if (!value.trim() && periodBeforeSearch.current) { setHistoryPeriod(periodBeforeSearch.current); periodBeforeSearch.current = null; }
      }}
        sort={historySort}
        onSortChange={setHistorySort}
        range={historyRange}
        rangeActive={rangeActive}
        currencyLabel={currency === 'TRY' ? 'TL' : currency}
        onRangeChange={setHistoryRange}
        tagOptions={hidden ? [] : tagOptions}
        category={historyCategory}
        categoryOptions={categoryNames}
        oldCategoryOptions={oldCategoryOptions}
        onCategoryChange={setHistoryCategory}
        subcategory={historySubcategory}
        subcategoryOptions={subcategoryOptions}
        onSubcategoryChange={setHistorySubcategory}
        walletId={validHistoryWallet ?? 'all'}
        walletOptions={activeState.wallets.filter(wallet => isReviewQueue ? !isWalletArchived(data, wallet.id) : wallet.currency === currency).map(wallet => ({ id: wallet.id, name: wallet.name, archived: isWalletArchived(data, wallet.id) }))}
        onWalletChange={setHistoryWallet}
        typeFilter={filter}
        onTypeFilterChange={setFilter}
        onOpenReview={() => { setFilter('all'); setReviewQueueOpen(true); }}
        reviewReason={reviewReason}
        onReviewReasonChange={setReviewReason}
        onReset={onReset}
        onDownloadCsv={downloadHistoryCsv}
        transactionCount={allTransactions.length}
        pendingCount={pendingCount}
      />{selectedEntries.length > 0 &&
      <BulkReviewPanel
        entries={selectedEntries}
        onApply={(category, confirmUnreviewed) => onBulkCategory(selectedEntries, category, confirmUnreviewed, () => setSelectedEntryIds([]))}
        onClear={() => setSelectedEntryIds([])}
        selectableCount={selectableIds.length}
        onSelectAll={() => setSelectedEntryIds(selectableIds)}
      />}
      <p
        className="field-help history-scope"
        role="status"
        tabIndex={-1}
        data-testid="history-scope"
      >
        <strong>{allTransactions.length} transaksi</strong> · {isReviewQueue ? 'Semua mata uang · semua periode' : `${currency === 'TRY' ? 'TL' : currency} · ${rangeFrom || rangeTo ? `${rangeFrom ? formatDate(rangeFrom) : 'awal'} sampai ${rangeTo ? formatDate(rangeTo) : 'sekarang'}` : historyPeriod === 'all' ? query.trim() && periodBeforeSearch.current ? 'mencari di semua periode' : 'Semua periode' : reportMonth}`}{historyTotals && <> · <span
            data-testid="history-inflow"
            data-amount={hidden ? undefined : historyTotals.inflow.toString()}
          >masuk {displayMoney(historyTotals.inflow, currency)}</span> · <span
            data-testid="history-outflow"
            data-amount={hidden ? undefined : historyTotals.outflow.toString()}
          >keluar {displayMoney(historyTotals.outflow, currency)}</span></>}.{/* MW-280: with nothing listed there is nothing to pick. */}{allTransactions.length > 0 && ' Pilih catatan di halaman ini untuk kategori massal.'}</p>
      <TransactionTable
        entries={historySlice.entries}
        state={state}
        data={data}
        onEdit={onEdit}
        onDetail={onDetail}
        selection={selection}
        groupByDate={historySort === 'newest' || historySort === 'oldest'}
        quickCategory={isReviewQueue ? { names: categoryNames, apply: onQuickCategory } : undefined}
        empty={isReviewQueue && pendingCount === 0
        ? <div className="empty-state" data-testid="review-empty"><CheckCircle2 size={28} /><h3>Semua sudah rapi</h3><p>Tidak ada catatan yang perlu dicek atau diisi kategorinya.</p><div className="empty-actions"><button className="button secondary small" onClick={onReset}>Kembali ke semua transaksi</button></div></div>
        : historyFiltered || matchesElsewhere.length > 0
        ? <div className="empty-state" data-testid="history-empty-filtered"><Search size={28} /><h3>Tidak ada yang cocok</h3><p>Tidak ada transaksi untuk filter atau pencarian ini.</p><div className="empty-actions">
          {matchesElsewhere.map(({ currency: code, count }) => <button key={code} type="button" className="button secondary small" onClick={() => onCurrencyChange(code)}>
            {count} hasil di {code === 'TRY' ? 'TL' : code}
          </button>)}
          <button className="button secondary small" onClick={onReset}>Reset filter</button>{!isReviewQueue && historyPeriod === 'month' && !rangeFrom && !rangeTo && <button className="button secondary small" onClick={() => setHistoryPeriod('all')}>Lihat semua periode</button>}</div></div>
        : <div
          className="empty-state"
          data-testid="history-empty"
        >
          <History size={28} />
          <h3>Belum ada transaksi di sini</h3>
          <p>Mulai dari satu catatan kecil, atau impor mutasi rekeningmu.</p>
          <div className="empty-actions">
            <button
              className="button primary small"
              onClick={onRecord}
            >
              <Plus size={16} /> Catat transaksi pertama</button>
            <button
              className="button secondary small"
              onClick={onImport}
            >Impor mutasi</button>
          </div>
        </div>}
        />{historySlice.total > 0 &&
        <nav
          className="history-pagination"
          aria-label="Halaman riwayat"
        >
          <span role="status">{historySlice.start}–{historySlice.end} dari {historySlice.total} · Halaman {historySlice.page} dari {historySlice.pageCount}</span>{historySlice.pageCount > 1 &&
          <div>
            <button
              className="button secondary small"
              aria-label="Halaman sebelumnya"
              disabled={historySlice.page <= 1}
              onClick={() => turnHistoryPage(historySlice.page - 1)}
            >
              <ChevronLeft size={16} /> Sebelumnya</button>
            <button
              className="button secondary small"
              aria-label="Halaman berikutnya"
              disabled={historySlice.page >= historySlice.pageCount}
              onClick={() => turnHistoryPage(historySlice.page + 1)}
            >Berikutnya <ChevronRight size={16} />
            </button>
          </div>}</nav>}</section>;
}
