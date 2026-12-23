import { useMemo, type ReactNode } from 'react';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Banknote, Bike, Bus, Clapperboard, Coffee, Gift, GraduationCap, HeartPulse, History, House, Landmark, Pencil, Plane, ReceiptText, Repeat, Shirt, ShoppingBag, ShoppingBasket, SlidersHorizontal, Wifi, type LucideIcon } from 'lucide-react';
import { formatDate, formatMoney, type Entry, type State } from '../lib/finance';
import type { StoredData } from '../lib/storage';
import { canCategorize } from '../lib/review';
import { transferPostingDates } from '../lib/transferPostings';
import { archivedReadOnlyEntryIds } from '../lib/walletLifecycle';
import { isCashLinkedEntry } from '../lib/cashScope';
import { createBankEntryPresentationLookup } from '../lib/bankEntryHints';
import { entryReviewStatus } from '../lib/reviewStatus';
import { typeLabels } from '../lib/entryTypeLabels';
import { PrivateAmount, PrivateValue, usePrivacyAmounts } from './PrivacyAmounts';
import { useCategoryIcons } from '../hooks/useCategoryIcons';
import { categoryIconMap } from '../lib/categoryIcons';
import { useReceiptSplits } from '../hooks/useReceiptSplits';
import { activeReceiptSplit } from '../lib/receiptSplits';
import { incomeOnlyCategories, orderCategories, type OrderedCategories } from '../lib/categoryOrder';

/** Icons for the built-in expense categories; a renamed or personal category keeps the plain arrow. */
const CATEGORY_ICONS: Record<string, LucideIcon> = {
  'Makan & minum': Coffee, 'Bahan makanan': ShoppingBasket, 'Belanja': ShoppingBag, 'Belanja online': ShoppingBag,
  'Transportasi': Bus, 'Scooter': Bike, 'Perjalanan': Plane, 'Tagihan': ReceiptText, 'Internet & pulsa': Wifi,
  'Langganan': Repeat, 'Kesehatan': HeartPulse, 'Pendidikan': GraduationCap, 'Hiburan': Clapperboard,
  'Rumah & sewa': House, 'Kebutuhan rumah': House, 'Pakaian': Shirt, 'Hadiah & donasi': Gift,
  'Biaya bank': Landmark, 'Tarik tunai': Banknote,
};

/** Transaction rows for the overview and history pages. */
export default function TransactionTable({ entries, state, data, onEdit, onDetail, selection, empty, groupByDate = false, quickCategory }: {
  entries: Entry[]; state: State; data: StoredData; onEdit: (entry: Entry) => void; onDetail: (entry: Entry) => void;
  selection?: { ids: Set<string>; toggle: (id: string) => void; toggleAll: () => void };
  /** Shown in place of the table when there are no rows; the caller knows whether filters hid them. */
  empty?: ReactNode;
  /** Phones: a date label above the first row of each day. Only for lists ordered by date. */
  groupByDate?: boolean;
  /** Review queue: rows still without a category get a category picker of their own. */
  quickCategory?: { names: readonly string[]; apply: (entry: Entry, category: string) => void };
}) {
  'use memo';
  const { hidden } = usePrivacyAmounts();
  // MW-318: like the record form, the quick picker puts first the categories already used for that kind of entry, so a spending row opens on spending categories, not Gaji.
  const quickOrder = useMemo(() => {
    if (!quickCategory) return null;
    const names = quickCategory.names.filter(name => name !== 'Belum dikategorikan');
    const byType = new Map<string, OrderedCategories>();
    const incomeOnly = new Set(incomeOnlyCategories(state.entries));
    const order = (type: string): OrderedCategories => {
      const ordered = orderCategories(names, state.entries, type);
      // Categories only ever used for income, such as Gaji, go last on a spending row.
      return type === 'expense' ? { ...ordered, rest: [...ordered.rest.filter(name => !incomeOnly.has(name)), ...ordered.rest.filter(name => incomeOnly.has(name))] } : ordered;
    };
    return (type: string) => byType.get(type) ?? byType.set(type, order(type)).get(type)!;
  }, [quickCategory, state.entries]);
  const categoryIcons = useCategoryIcons().icons;
  const emojis = useMemo(() => categoryIconMap(categoryIcons), [categoryIcons]);
  const splits = useReceiptSplits().setting;
  const readOnlyEntryIds = useMemo(() => archivedReadOnlyEntryIds(data), [data]);
  // Taken out of `data` so the cache key is exactly what the lookup reads; React Compiler rejects a narrower key than the closure.
  const { metadata } = data;
  const bankPresentation = useMemo(() => createBankEntryPresentationLookup({ metadata }), [metadata]);
  if (!entries.length) return empty ?? <div className="empty-state"><History size={28} /><h3>Belum ada transaksi di sini</h3><p>Mulai dari satu catatan kecil, atau impor mutasi rekeningmu.</p></div>;
  const eligible = entries.filter(entry => canCategorize(entry) && !isCashLinkedEntry(state, entry) && !readOnlyEntryIds.has(entry.id));
  const selectedCount = eligible.filter(e => selection?.ids.has(e.id)).length;
  // Kode mata uang di kolom Dompet hanya berguna bila tabel mencampur beberapa mata uang (mis. antrean rapikan).
  const mixedCurrencies = new Set(entries.map(entry => state.wallets.find(w => w.id === entry.walletId)?.currency)).size > 1;
  return <div className="table-wrap"><table className="transactions-table"><thead><tr>
    <th>{selection && <label className="selection-hit"><input className="selection-checkbox" type="checkbox" aria-label="Pilih semua transaksi yang terlihat" disabled={!eligible.length} checked={eligible.length > 0 && selectedCount === eligible.length} ref={input => { if (input) input.indeterminate = selectedCount > 0 && selectedCount < eligible.length; }} onChange={selection.toggleAll} /></label>}Transaksi</th><th className="wallet-column">Dompet</th><th className="date-column">Tanggal</th><th className="amount-column">Nominal</th><th className="actions-column"><span className="screen-reader-only">Aksi</span></th>
  </tr></thead><tbody>{entries.map((entry, position) => {
    const wallet = state.wallets.find(w => w.id === entry.walletId)!;
    const destination = state.wallets.find(w => w.id === entry.toWalletId);
    const positive = entry.type === 'income' || ((entry.type === 'adjustment' || entry.type === 'unreviewed' || entry.type === 'movement') && entry.amount > 0);
    const dates = entry.type === 'transfer' ? transferPostingDates(entry, data.metadata) : null;
    const presentation = bankPresentation(entry);
    const bank = presentation.bank;
    const privateTitle = bank.kind === 'none' ? typeLabels[entry.type] : bank.label;
    const rowLabel = hidden ? `${privateTitle} · ${wallet.name} · ${formatDate(entry.date)}` : entry.note || typeLabels[entry.type];
    const review = entryReviewStatus(entry);
    const knownCategory = review.category ? '' : entry.category;
    // MW-233b: a sub-category follows its category, as in "Makan › Kopi".
    let subtitle = entry.category ? entry.subcategory ? `${entry.category} › ${entry.subcategory}` : entry.category : typeLabels[entry.type];
    if (quickCategory) subtitle = review.type ? knownCategory : typeLabels[entry.type];
    else if (entry.type === 'transfer') subtitle = `${wallet.name} → ${destination?.name}`;
    else if (review.type) subtitle = [knownCategory, 'Jenis belum dikonfirmasi'].filter(Boolean).join(' · ');
    // MW-235a: a split receipt names its lines' categories; the transaction keeps its own category.
    const split = quickCategory ? null : activeReceiptSplit(splits, entry);
    if (split) subtitle = `Dipecah: ${[...new Set(split.map(line => line.category))].join(', ')}`;
    // MW-317: when the line above already reads “BCA → BCA Digital”, the small line under it gives only the date.
    const routeShown = entry.type === 'transfer' && !quickCategory && !split;
    const archived = isCashLinkedEntry(state, entry) || readOnlyEntryIds.has(entry.id);
    const Icon = entry.type === 'transfer' ? ArrowLeftRight : entry.type === 'adjustment' ? SlidersHorizontal : positive ? ArrowDownLeft : CATEGORY_ICONS[entry.category] ?? ArrowUpRight;
    // MW-198a: the owner's own emoji for the category, where one is set, in place of the arrow or built-in icon.
    const emoji = entry.type === 'transfer' || entry.type === 'adjustment' || positive ? undefined : emojis.get(entry.category);
    const sameDay = !!dates?.source && dates.source === dates.destination;
    const legacyNote = dates?.basis === 'legacy-assumed' && !data.demo && <small className="field-help legacy-transfer-note">Satu tanggal untuk kedua sisi; tanggal bank tiap sisi belum dipastikan</small>;
    const received = entry.type === 'transfer' && destination && (destination.currency !== wallet.currency || (entry.toAmount ?? 0) !== Math.abs(entry.amount));
    const dateLabel = groupByDate && entry.date !== entries[position - 1]?.date ? formatDate(entry.date) : null;
    const sign = entry.type === 'transfer' ? '' : positive ? '+' : '−';
    const amounts = <>
      <strong className={entry.type === 'transfer' ? '' : positive ? 'amount-positive' : 'amount-negative'}>
        <PrivateValue text={sign + formatMoney(Math.abs(entry.amount), wallet.currency)} currency={wallet.currency} />
      </strong>
      {received && <span className="transaction-note">→ <PrivateAmount value={entry.toAmount ?? 0} currency={destination.currency} /></span>}
      {entry.fee ? <span className="transaction-note">Biaya <PrivateAmount value={entry.fee} currency={wallet.currency} /></span> : null}
    </>;
    return <tr key={entry.id} data-entry-id={entry.id}>
      <td>{dateLabel && <div className="date-group-label">{dateLabel}</div>}<div className={`transaction-cell ${selection ? 'selectable' : ''}`}>
        {selection && <label className="selection-hit"><input className="selection-checkbox" type="checkbox" aria-label={`Pilih ${rowLabel} untuk kategori`} title={canCategorize(entry) ? 'Pilih untuk kategori massal' : 'Transfer dan penyesuaian tidak memakai kategori belanja'} disabled={!canCategorize(entry) || archived} checked={canCategorize(entry) && !archived && selection.ids.has(entry.id)} onChange={() => selection.toggle(entry.id)} /></label>}
        <span className={`transaction-icon ${entry.type}`}>{emoji ? <span className="transaction-emoji" aria-hidden="true">{emoji}</span> : <Icon size={18} />}</span><div><button type="button" className="transaction-title transaction-open" title="Lihat rincian" onClick={() => onDetail(entry)}>{hidden ? privateTitle : presentation.title}</button>
          {subtitle && <span className="transaction-note">{subtitle}</span>}
          {!quickCategory && review.category && !review.type && <span className="field-help review-reason">Kategori belum diisi; jenis pengeluaran/pemasukan sudah diketahui.</span>}
          {bank.kind !== "none" && <span className="field-help bank-operation-hint" data-bank-operation={bank.kind}>{bank.label}{bank.kind === 'card-purchase' && (review.category || entry.category === 'Belanja') ? ' · tujuan belanja belum spesifik' : ''}</span>}{!hidden && presentation.description && presentation.title !== presentation.description && <details className="bank-wording"><summary>Keterangan bank asli</summary><p>{presentation.description}</p></details>}{quickCategory && review.category && !archived && canCategorize(entry) && <select className="select-input quick-category" aria-label={`Kategori untuk ${rowLabel}`} value="" onChange={event => { if (event.target.value) quickCategory.apply(entry, event.target.value); }}><option value="" disabled>Pilih kategori…</option>{quickOptions(quickOrder!(entry.type), entry.type)}</select>}<span className="transaction-mobile-meta">{routeShown ? formatDate(entry.date) : `${wallet.name} · ${formatDate(entry.date)}`}</span></div>
      </div></td>
      <td className="wallet-column"><span className="wallet-table-name">{wallet.name}</span>{mixedCurrencies && <span className="transaction-note">{wallet.currency}</span>}</td><td className="date-cell date-column">{dates ? sameDay ? <>{formatDate(dates.source!)}{legacyNote}</> : <><span>Debit: {dates.source ? formatDate(dates.source) : 'Belum diketahui'}</span><span className="transaction-note">Kredit: {dates.destination ? formatDate(dates.destination) : 'Belum diketahui'}</span>{legacyNote}</> : formatDate(entry.date)}</td>
      <td className="amount-cell amount-column">{hidden ? <div>{amounts}</div> : <button type="button" className="amount-detail-button" aria-label={`Rincian transaksi ${rowLabel}`} onClick={() => onDetail(entry)}>
        {amounts}<span className="amount-detail-hint">Rincian transaksi</span>
      </button>}{quickCategory ? <div className="review-badges">
        {review.type && <span className="badge unreviewed">Cek jenis</span>}
        {review.category && <span className="badge unreviewed">Isi kategori</span>}
      </div> : review.type && <span className="badge unreviewed">Perlu dicek</span>}</td>
      <td className="actions-column">{archived ? <span className="field-help">Arsip · baca saja</span> : <div className="row-actions"><button className={entry.type === 'unreviewed' ? 'button secondary small' : 'icon-button'} aria-label={`${entry.type === 'unreviewed' ? 'Cek' : 'Ubah'} ${hidden ? rowLabel : entry.note || 'transaksi'}`} onClick={() => onEdit(entry)}>{entry.type === 'unreviewed' ? 'Cek' : <Pencil size={16} />}</button></div>}</td>
    </tr>;
  })}</tbody></table></div>;
}

/** MW-318: the quick picker's options, grouped as on the record form when the ledger has history for this kind. */
function quickOptions({ frequent, rest }: OrderedCategories, type: string): ReactNode {
  if (frequent.length === 0) return rest.map(name => <option key={name}>{name}</option>);
  return <>
    <optgroup label={`Sering dipakai untuk ${type === 'income' ? 'pemasukan' : type === 'movement' ? 'perpindahan dana' : 'pengeluaran'}`}>{frequent.map(name => <option key={name}>{name}</option>)}</optgroup>
    <optgroup label="Kategori lain">{rest.map(name => <option key={name}>{name}</option>)}</optgroup>
  </>;
}
