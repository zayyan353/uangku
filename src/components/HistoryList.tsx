import { useMemo, useState, type ReactNode } from 'react';
import { CheckCheck, ChevronRight, Download, Ellipsis, ListChecks, Search, Shapes, SlidersHorizontal, Tags, X, type LucideIcon } from 'lucide-react';
import { createBankEntryPresentationLookup } from '../lib/bankEntryHints';
import { categoryIconMap } from '../lib/categoryIcons';
import { typeLabels } from '../lib/entryTypeLabels';
import { formatDate, formatMoney, type Currency, type Entry, type EntryType } from '../lib/finance';
import { moneyFlow } from '../lib/historyView';
import { activeReceiptSplit } from '../lib/receiptSplits';
import { isExcludedFromReport } from '../lib/reportExclusions';
import { entryReviewStatus } from '../lib/reviewStatus';
import type { StoredData } from '../lib/storage';
import { longDay } from '../lib/todayFigure';
import { addDays } from '../lib/upcoming';
import type { HistoryStore } from '../hooks/historyStore';
import { useCategoryIcons } from '../hooks/useCategoryIcons';
import type { useHistoryView } from '../hooks/useHistoryView';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useReceiptSplits } from '../hooks/useReceiptSplits';
import { useReportExclusions } from '../hooks/useReportExclusions';
import EntryRow from './EntryRow';
import Modal from './Modal';
import { maskedMoney, usePrivacyAmounts } from './PrivacyAmounts';

/** What “Lainnya” on Transaksi offers; one that is missing cannot be used right now. */
export interface HistoryActions { onCategories?: () => void; onCategoryIcons?: () => void; onAutomation?: () => void }

const SORTS = [{ id: 'oldest', label: 'Terlama dulu' }, { id: 'largest', label: 'Nominal terbesar' }, { id: 'smallest', label: 'Nominal terkecil' }];

/**
 * MW-378 “Transaksi” in the new look: a search box, three kinds, and the records under their day. The other filters and
 * the tools are on two sheets; a filter in use shows as a chip that takes it away. Reads the same list as the old page.
 */
export default function HistoryList({ view, store, data, today, currency, filters, tidy, empty, pages, pendingCount, actions, onQuery, onReset, onCsv, onPick, onDetail }: {
  view: ReturnType<typeof useHistoryView>; store: HistoryStore; data: StoredData; today: string; currency: Currency;
  /** The filter fields, for the sheet. */
  filters: ReactNode;
  /** “Cek kerapian data”, made only while its sheet is open since it reads the whole ledger. */
  tidy: (close: () => void) => ReactNode;
  empty: ReactNode; pages: ReactNode; pendingCount: number; actions: HistoryActions;
  onQuery: (text: string) => void; onReset: () => void; onCsv: () => void; onPick: () => void; onDetail: (entry: Entry) => void;
}) {
  const { hidden } = usePrivacyAmounts();
  // MW-379: a wide screen has room for the filters next to the list, so they need no sheet there.
  const wide = useMediaQuery('(min-width: 1001px)');
  const [sheet, setSheet] = useState<'filters' | 'more' | null>(null);
  const { query, filter, historyCategory, historySubcategory, historySort, historyRange, rangeActive, rangeFrom, rangeTo, validHistoryWallet, allTransactions, historySlice, historyTotals } = view;
  const icons = useCategoryIcons().icons, splits = useReceiptSplits().setting, exclusions = useReportExclusions().exclusions;
  const emojis = useMemo(() => categoryIconMap(icons), [icons]);
  const { metadata } = data;
  const present = useMemo(() => createBankEntryPresentationLookup({ metadata }), [metadata]);
  const wallets = useMemo(() => new Map(data.state.wallets.map(wallet => [wallet.id, wallet])), [data.state.wallets]);
  const byDay = historySort === 'newest' || historySort === 'oldest';
  // Over every matching record, not the page: a page can end in the middle of a day.
  const spent = useMemo(() => {
    const totals = new Map<string, bigint>();
    for (const entry of allTransactions) if (moneyFlow(entry) === 'out') totals.set(entry.date, (totals.get(entry.date) ?? 0n) + BigInt(Math.abs(entry.amount)));
    return totals;
  }, [allTransactions]);
  const money = (amount: bigint) => hidden ? maskedMoney(currency) : formatMoney(amount, currency);
  const days: { date: string; rows: Entry[] }[] = [];
  for (const entry of historySlice.entries) {
    if (byDay && days.at(-1)?.date === entry.date) days.at(-1)!.rows.push(entry);
    else if (byDay || !days.length) days.push({ date: entry.date, rows: [entry] });
    else days[0].rows.push(entry);
  }
  const chips: { label: string; clear: () => void }[] = [];
  if (validHistoryWallet) chips.push({ label: wallets.get(validHistoryWallet)!.name, clear: () => store.setHistoryWallet('all') });
  if (!['all', 'expense', 'income'].includes(filter)) chips.push({ label: typeLabels[filter as EntryType], clear: () => store.setFilter('all') });
  if (historyCategory !== 'all') chips.push({ label: historySubcategory ? `${historyCategory} › ${historySubcategory}` : historyCategory, clear: () => store.setHistoryCategory('all') });
  if (rangeActive && (rangeFrom || rangeTo)) chips.push({ label: [rangeFrom, rangeTo].map(date => date ? formatDate(date) : '…').join(' – '), clear: () => store.setHistoryRange({ ...historyRange, from: '', to: '' }) });
  if (rangeActive && (historyRange.min || historyRange.max)) chips.push({ label: 'Nominal', clear: () => store.setHistoryRange({ ...historyRange, min: '', max: '' }) });
  const sorted = SORTS.find(item => item.id === historySort);
  if (sorted) chips.push({ label: sorted.label, clear: () => store.setHistorySort('newest') });

  function detail(entry: Entry): string {
    const parts: string[] = [], review = entryReviewStatus(entry);
    if (!byDay) parts.push(formatDate(entry.date));
    if (review.type || review.category) parts.push('Perlu dicek');
    if (entry.type === 'transfer') parts.push(`${wallets.get(entry.walletId)?.name ?? 'Dompet'} → ${wallets.get(entry.toWalletId ?? '')?.name ?? 'Dompet'}`);
    if (activeReceiptSplit(splits, entry)) parts.push('Dipecah');
    if (isExcludedFromReport(exclusions, entry)) parts.push('Tidak masuk laporan');
    return parts.join(' · ');
  }
  const close = () => setSheet(null);
  const tools: { label: string; icon: LucideIcon; run?: () => void }[] = [
    { label: 'Pilih beberapa', icon: ListChecks, run: allTransactions.length ? onPick : undefined },
    { label: 'Unduh CSV', icon: Download, run: allTransactions.length ? onCsv : undefined },
    { label: 'Kelola kategori', icon: Tags, run: actions.onCategories },
    { label: 'Ikon kategori', icon: Shapes, run: actions.onCategoryIcons },
    { label: 'Isi kategori otomatis', icon: CheckCheck, run: actions.onAutomation },
  ];
  return <div className="history-page"><div className="history-list" data-testid="history-list">
    <div className="history-top">
      <label className="search-input"><Search size={18} aria-hidden="true" /><input type="search" placeholder="Cari" aria-label="Cari transaksi" value={query} onChange={event => onQuery(event.target.value)} /></label>
      {!wide && <button type="button" className="icon-button" aria-label="Saring" title="Saring" onClick={() => setSheet('filters')}><SlidersHorizontal size={18} /></button>}
      <button type="button" className="icon-button" aria-label="Lainnya" title="Lainnya" onClick={() => setSheet('more')}><Ellipsis size={18} /></button>
    </div>
    <div className="history-kinds" role="group" aria-label="Filter jenis transaksi">
      {[{ id: 'all', label: 'Semua' }, { id: 'expense', label: 'Keluar' }, { id: 'income', label: 'Masuk' }].map(kind => <button key={kind.id} type="button" aria-pressed={filter === kind.id} onClick={() => store.setFilter(kind.id)}>{kind.label}</button>)}
    </div>
    {chips.length > 0 && <ul className="history-chips" aria-label="Filter aktif">{chips.map(chip => <li key={chip.label}><button type="button" data-testid="history-chip" onClick={chip.clear}><span>{chip.label}</span><X size={16} aria-label="Hapus filter" /></button></li>)}</ul>}
    {pendingCount > 0 && <button type="button" className="today-row history-tidy" data-testid="history-review" onClick={() => { store.setFilter('all'); store.setReviewQueueOpen(true); }}>
      <span className="today-row-name"><strong>{`Rapikan ${pendingCount} catatan`}</strong></span><ChevronRight size={18} aria-hidden="true" /></button>}
    <p className="history-scope history-sum" role="status" tabIndex={-1} data-testid="history-scope"><span>{`${allTransactions.length} transaksi`}</span>{historyTotals && <>
      {historyTotals.inflow > 0n && <span data-testid="history-inflow" data-amount={hidden ? undefined : historyTotals.inflow.toString()}>{`Masuk ${money(historyTotals.inflow)}`}</span>}
      {historyTotals.outflow > 0n && <span data-testid="history-outflow" data-amount={hidden ? undefined : historyTotals.outflow.toString()}>{`Keluar ${money(historyTotals.outflow)}`}</span>}</>}</p>
    {!historySlice.entries.length ? empty : days.map(({ date, rows }) => <section key={byDay ? date : 'all'} className="history-day" data-testid="history-day" data-day={byDay ? date : undefined}>
      {byDay && <h2><span>{date === today ? 'Hari ini' : date === addDays(today, -1) ? 'Kemarin' : date.slice(0, 4) === today.slice(0, 4) ? longDay(date) : formatDate(date)}</span>
        {spent.has(date) && <span data-testid="history-day-spent" data-amount={hidden ? undefined : spent.get(date)!.toString()}>{`Keluar ${money(spent.get(date)!)}`}</span>}</h2>}
      <ul className="today-rows">{rows.map(entry => <EntryRow key={entry.id} entry={entry} wallet={wallets.get(entry.walletId)!} shown={present(entry)} emojis={emojis} detail={detail(entry)} onDetail={onDetail} />)}</ul>
    </section>)}
    {pages}
    {sheet === 'filters' && !wide && <Modal title="Saring" onClose={close}><div className="modal-body history-sheet" data-testid="history-filters">{filters}
      <div className="history-sheet-actions"><button type="button" className="button secondary" onClick={() => { onReset(); close(); }}>Reset filter</button><button type="button" className="button primary" onClick={close}>{`Lihat ${allTransactions.length} transaksi`}</button></div></div></Modal>}
    {sheet === 'more' && <Modal title="Lainnya" onClose={close}><div className="modal-body history-sheet" data-testid="history-more">
      <ul className="today-rows">{tools.map(({ label, icon: Icon, run }) => <li key={label}><button type="button" className="today-row" disabled={!run} onClick={() => { close(); run?.(); }}>
        <span className="today-row-icon" aria-hidden="true"><Icon size={18} /></span><span className="today-row-name"><strong>{label}</strong></span><ChevronRight size={18} aria-hidden="true" /></button></li>)}</ul>
      {tidy(close)}</div></Modal>}
  </div>
  {wide && <aside className="history-aside" aria-label="Saring" data-testid="history-filters"><h2>Saring</h2>{filters}<button type="button" className="button secondary" onClick={onReset}>Reset filter</button></aside>}</div>;
}
