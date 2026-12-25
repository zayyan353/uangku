import { Download, Search } from 'lucide-react';
import type { ReviewReason } from '../lib/reviewStatus';
import type { HistoryRange } from '../lib/historyView';
import { tagQuery } from '../lib/tags';

export type HistorySort = 'newest' | 'oldest' | 'largest' | 'smallest';
export interface HistoryWalletOption {
  id: string;
  name: string;
  archived: boolean;
}

/** Filter bar above the transaction history and the review queue. */
export function HistoryFilters({
  isReviewQueue, query, onQueryChange,
  walletId, walletOptions, onWalletChange, typeFilter, onTypeFilterChange,
  category, categoryOptions, oldCategoryOptions = [], onCategoryChange, subcategory, subcategoryOptions, onSubcategoryChange,
  tagOptions = [], sort, onSortChange, range, rangeActive, currencyLabel, onRangeChange,
  reviewReason, onReviewReasonChange, onOpenReview, onReset, onDownloadCsv, transactionCount, pendingCount, sheet = false,
}: {
  isReviewQueue: boolean;
  query: string;
  onQueryChange: (value: string) => void;
  walletId: string;
  walletOptions: HistoryWalletOption[];
  onWalletChange: (walletId: string) => void;
  typeFilter: string;
  /** 'all' or a category name. */
  category: string;
  categoryOptions: readonly string[];
  /** Category names still used by records but no longer in the category settings. */
  oldCategoryOptions?: readonly string[];
  onCategoryChange: (category: string) => void;
  /** MW-233b: null for every sub-category, '' for rows without one. */
  subcategory: string | null;
  /** Sub-categories used in the chosen category; the picker shows only when there are some. */
  subcategoryOptions: readonly string[];
  onSubcategoryChange: (subcategory: string | null) => void;
  /** MW-322: tags written as #word in notes, most used first. The picker writes "#tag" into the search. */
  tagOptions?: readonly string[];
  sort: HistorySort;
  onSortChange: (sort: HistorySort) => void;
  /** MW-208a: amount and date range as typed. Hidden in the review queue, which mixes currencies and periods. */
  range: HistoryRange;
  /** True when at least one end of the range could be read and so narrows the list. */
  rangeActive: boolean;
  currencyLabel: string;
  onRangeChange: (range: HistoryRange) => void;
  onTypeFilterChange: (filter: string) => void;
  reviewReason: ReviewReason;
  onReviewReasonChange: (reason: ReviewReason) => void;
  onOpenReview: () => void;
  onReset: () => void;
  /** Downloads every row matching the current filters (all pages). */
  onDownloadCsv: () => void;
  transactionCount: number;
  pendingCount: number;
  /** MW-378: only the fields, for the sheet of the new look, which has its own search box and buttons. */
  sheet?: boolean;
}) {
  const activeTag = tagQuery(query);
  return <div className="filter-bar"><div className="filter-fields">{!sheet && <label className="search-input"><Search size={18} /><input placeholder="Cari keterangan, kategori, nominal…" aria-label="Cari transaksi" value={query} onChange={e => onQueryChange(e.target.value)} /></label>}<select aria-label="Dompet riwayat" className="select-input" value={walletId} onChange={event => onWalletChange(event.target.value)}><option value="all">Semua dompet</option>{walletOptions.map(wallet => <option key={wallet.id} value={wallet.id}>{wallet.name}{wallet.archived ? ' (arsip)' : ''}</option>)}</select><select aria-label="Filter jenis transaksi" className="select-input" value={typeFilter} onChange={e => onTypeFilterChange(e.target.value)}><option value="all">Semua jenis</option><option value="expense">Pengeluaran</option><option value="income">Pemasukan</option><option value="transfer">Transfer</option><option value="movement">Perpindahan dana</option><option value="adjustment">Penyesuaian</option></select><select aria-label="Filter kategori" className="select-input" value={category} onChange={event => onCategoryChange(event.target.value)}><option value="all">Semua kategori</option>{categoryOptions.map(name => <option key={name} value={name}>{name}</option>)}{oldCategoryOptions.length > 0 && <optgroup label="Tidak ada lagi di pengaturan">{oldCategoryOptions.map(name => <option key={name} value={name}>{name}</option>)}</optgroup>}</select>{category !== 'all' && subcategoryOptions.length > 0 && <select aria-label="Filter sub-kategori" className="select-input" value={subcategory === null ? 'all' : subcategory === '' ? 'none' : `sub:${subcategory}`} onChange={event => { const value = event.target.value; onSubcategoryChange(value === 'all' ? null : value === 'none' ? '' : value.slice(4)); }}><option value="all">Semua sub-kategori</option>{subcategoryOptions.map(name => <option key={name} value={`sub:${name}`}>{name}</option>)}<option value="none">Tanpa sub-kategori</option></select>}{!isReviewQueue && (tagOptions.length > 0 || activeTag) && <select aria-label="Filter tag" className="select-input" value={activeTag ?? 'all'} onChange={event => onQueryChange(event.target.value === 'all' ? '' : `#${event.target.value}`)}><option value="all">Semua tag</option>{activeTag && !tagOptions.includes(activeTag) && <option value={activeTag}>#{activeTag}</option>}{tagOptions.map(tag => <option key={tag} value={tag}>#{tag}</option>)}</select>}<select aria-label="Urutan transaksi" className="select-input" value={sort} onChange={event => onSortChange(event.target.value as HistorySort)}><option value="newest">Terbaru dulu</option><option value="oldest">Terlama dulu</option><option value="largest">Nominal terbesar</option><option value="smallest">Nominal terkecil</option></select>{isReviewQueue && <select aria-label="Alasan perlu dirapikan" className="select-input" value={reviewReason} onChange={event => onReviewReasonChange(event.target.value as ReviewReason)}><option value="all">Semua alasan</option><option value="type">Jenis perlu dicek</option><option value="category">Kategori belum diisi</option></select>}</div>
    {!isReviewQueue && <details className="filter-range" open={rangeActive || undefined} data-testid="history-range"><summary>Filter lanjutan{rangeActive && <span className="filter-range-on" data-testid="history-range-on"> · aktif</span>}</summary><div className="filter-range-fields">
      <label className="filter-range-field"><span>Nominal dari ({currencyLabel})</span><input className="field-input" inputMode="decimal" placeholder="0" aria-label="Nominal dari" value={range.min} onChange={event => onRangeChange({ ...range, min: event.target.value })} /></label>
      <label className="filter-range-field"><span>Nominal sampai ({currencyLabel})</span><input className="field-input" inputMode="decimal" placeholder="Tanpa batas" aria-label="Nominal sampai" value={range.max} onChange={event => onRangeChange({ ...range, max: event.target.value })} /></label>
      <label className="filter-range-field"><span>Tanggal dari</span><input className="field-input" type="date" aria-label="Tanggal dari" value={range.from} max={range.to || undefined} onChange={event => onRangeChange({ ...range, from: event.target.value })} /></label>
      <label className="filter-range-field"><span>Tanggal sampai</span><input className="field-input" type="date" aria-label="Tanggal sampai" value={range.to} min={range.from || undefined} onChange={event => onRangeChange({ ...range, to: event.target.value })} /></label>
    </div><p className="filter-range-note">Nominal dibaca tanpa tanda plus atau minus. Rentang tanggal menggantikan bulan yang dipilih.</p></details>}
    {!sheet && <div className="filter-summary"><div className="filter-summary-count">{!isReviewQueue && pendingCount > 0 && <button className="button secondary small" onClick={onOpenReview}>Rapikan {pendingCount} catatan</button>}</div><div className="filter-actions"><button type="button" className="button secondary small" onClick={onReset}>Reset filter</button><button type="button" className="button secondary small" disabled={transactionCount === 0} onClick={onDownloadCsv}><Download size={16} /> Unduh CSV</button></div></div>}</div>;
}
