import { useMemo, useState, type ReactNode } from 'react';
import { CheckCheck, ListChecks, Search, SlidersHorizontal } from 'lucide-react';
import { canCategorize } from '../lib/review';
import { createBankEntryPresentationLookup } from '../lib/bankEntryHints';
import { categoryIconMap } from '../lib/categoryIcons';
import { typeLabels } from '../lib/entryTypeLabels';
import { formatDate, type Entry } from '../lib/finance';
import { isCashLinkedEntry } from '../lib/cashScope';
import { entryReviewStatus } from '../lib/reviewStatus';
import type { StoredData } from '../lib/storage';
import type { HistoryStore } from '../hooks/historyStore';
import { useCategoryIcons } from '../hooks/useCategoryIcons';
import type { useHistoryView } from '../hooks/useHistoryView';
import EntryRow from './EntryRow';
import Modal from './Modal';
import PlanHero from './PlanHero';
import { usePrivacyAmounts } from './PrivacyAmounts';
import QuickCategory, { useQuickOrder } from './QuickCategory';

/**
 * MW-405c “Perlu dirapikan” in the new look: how many records are left, one button that fills what the rules know, and a
 * row per record with the one or two things it still needs. Reads the same queue as the old page.
 */
export default function ReviewList({ view, store, data, readOnlyEntryIds, pending, categoryNames, filters, empty, pages, onQuery, onPick, onDetail, onEdit, onCategory, onAutomation }: {
  view: ReturnType<typeof useHistoryView>; store: HistoryStore; data: StoredData; readOnlyEntryIds: ReadonlySet<string>;
  pending: { total: number; type: number; category: number }; categoryNames: readonly string[];
  filters: ReactNode; empty: ReactNode; pages: ReactNode;
  onQuery: (text: string) => void; onPick: () => void; onDetail: (entry: Entry) => void; onEdit: (entry: Entry) => void;
  onCategory: (entry: Entry, category: string) => void; onAutomation?: () => void;
}) {
  const { hidden } = usePrivacyAmounts();
  const [filtering, setFiltering] = useState(false);
  const { query, allTransactions, historySlice } = view;
  const icons = useCategoryIcons().icons, emojis = useMemo(() => categoryIconMap(icons), [icons]);
  const { metadata } = data;
  const present = useMemo(() => createBankEntryPresentationLookup({ metadata }), [metadata]);
  const wallets = useMemo(() => new Map(data.state.wallets.map(wallet => [wallet.id, wallet])), [data.state.wallets]);
  const order = useQuickOrder(categoryNames, data.state.entries);
  if (!pending.total) return empty;
  /** Every filter off, and still in the queue. */
  const reset = () => { onQuery(''); store.setFilter('all'); store.setHistoryWallet('all'); store.setHistoryCategory('all'); store.setReviewReason('all'); };
  const parts = [pending.type > 0 && `${pending.type} jenis perlu dicek`, pending.category > 0 && `${pending.category} kategori belum diisi`].filter(Boolean).join(' · ');
  return <div className="review-list" data-testid="review-list">
    <PlanHero label="Saldo sudah tercatat" testId="review-total" amount={pending.total} value={`${pending.total} catatan`} note={parts} />
    {onAutomation && <button type="button" className="button primary review-automation" onClick={onAutomation}><CheckCheck size={18} /> Isi kategori otomatis</button>}
    <div className="history-top">
      <label className="search-input"><Search size={18} aria-hidden="true" /><input type="search" placeholder="Cari" aria-label="Cari transaksi" value={query} onChange={event => onQuery(event.target.value)} /></label>
      <button type="button" className="icon-button" aria-label="Saring" title="Saring" onClick={() => setFiltering(true)}><SlidersHorizontal size={18} /></button>
      <button type="button" className="icon-button" aria-label="Pilih beberapa" title="Pilih beberapa" onClick={onPick}><ListChecks size={18} /></button>
    </div>
    {allTransactions.length !== pending.total && <p className="history-scope history-sum" role="status"><span>{`${allTransactions.length} transaksi`}</span><button type="button" className="text-link" onClick={reset}>Reset filter</button></p>}
    {!historySlice.entries.length ? empty : <ul className="today-rows">{historySlice.entries.map(entry => {
      const wallet = wallets.get(entry.walletId)!, shown = present(entry), review = entryReviewStatus(entry);
      const label = hidden ? `${shown.bank.kind === 'none' ? typeLabels[entry.type] : shown.bank.label} · ${wallet.name} · ${formatDate(entry.date)}` : entry.note || typeLabels[entry.type];
      const locked = readOnlyEntryIds.has(entry.id) || isCashLinkedEntry(data.state, entry);
      return <EntryRow key={entry.id} entry={entry} wallet={wallet} shown={shown} emojis={emojis} detail={`${formatDate(entry.date)} · ${wallet.name}`} onDetail={onDetail}>
        {!locked && <div className="review-needs">
          {review.type && <button type="button" className="button secondary" aria-label={`Cek jenis ${label}`} onClick={() => onEdit(entry)}>Cek jenis</button>}
          {review.category && canCategorize(entry) && <QuickCategory entry={entry} label={label} order={order} onPick={onCategory} />}</div>}
      </EntryRow>;
    })}</ul>}
    {historySlice.pageCount > 1 && pages}
    {filtering && <Modal title="Saring" onClose={() => setFiltering(false)}><div className="modal-body history-sheet" data-testid="history-filters">{filters}
      <div className="history-sheet-actions"><button type="button" className="button secondary" onClick={() => { reset(); setFiltering(false); }}>Reset filter</button><button type="button" className="button primary" onClick={() => setFiltering(false)}>{`Lihat ${allTransactions.length} transaksi`}</button></div></div></Modal>}
  </div>;
}
