import { useMemo, useState } from 'react';
import { CopyPlus, ListPlus, ListX, Pencil, Split } from 'lucide-react';
import Modal from './Modal';
import SourceDetails from './SourceDetails';
import EntrySheet from './EntrySheet';
import { PrivateAmount, PrivateValue, usePrivacyAmounts } from './PrivacyAmounts';
import { formatDate, type Entry, type State } from '../lib/finance';
import type { StoredData } from '../lib/storage';
import { createBankEntryPresentationLookup } from '../lib/bankEntryHints';
import { entryReviewStatus } from '../lib/reviewStatus';
import { typeLabels } from '../lib/entryTypeLabels';
import type { ReceiptLine } from '../lib/receiptSplits';
import { expenseWork } from '../lib/workHours';
import { useWorkHours } from '../hooks/useWorkHours';

/** Read-only view of one entry: kind, dates, wallets, amounts, category and bank source. */
export default function AmountDetailModal({ entry, state, data, onClose, onEdit, onRepeat, split, staleSplit, onSplit, excluded, onExclude, newLook = false }: { entry: Entry; state: State; data: StoredData; onClose: () => void;
  /** Opens the edit form for this entry. Omitted for read-only history (old cash, archived wallets). */
  onEdit?: () => void;
  /** Opens a new form filled from this entry and dated today. Omitted when the entry cannot be recorded again. */
  onRepeat?: () => void;
  /** MW-235a: the receipt split that counts for this expense, if any. */
  split?: readonly ReceiptLine[] | null;
  /** MW-235a: a split is stored but no longer adds up to this transaction, so it is ignored. */
  staleSplit?: boolean;
  /** MW-235a: opens the split form. Omitted for read-only history, sample data and anything but an expense. */
  onSplit?: () => void;
  /** MW-324a: this transaction is left out of the report; balances still count it. */
  excluded?: boolean;
  /** MW-324a: leaves the transaction out of the report, or counts it again. Omitted for sample data, read-only history and anything but an expense or an income. */
  onExclude?: (on: boolean) => Promise<void>;
  newLook?: boolean }) {
  const [excludeBusy, setExcludeBusy] = useState(false);
  const [excludeError, setExcludeError] = useState('');
  async function toggleExclude() {
    if (!onExclude || excludeBusy) return;
    setExcludeBusy(true); setExcludeError('');
    try { await onExclude(!excluded); } catch (error) { setExcludeError(error instanceof Error ? error.message : 'Pilihan laporan belum tersimpan.'); } finally { setExcludeBusy(false); }
  }
  const { hidden } = usePrivacyAmounts();
  const source = state.wallets.find(wallet => wallet.id === entry.walletId)!;
  const destination = state.wallets.find(wallet => wallet.id === entry.toWalletId);
  const outgoing = entry.type === 'expense' || entry.type === 'transfer' || entry.amount < 0;
  const presentation = useMemo(() => createBankEntryPresentationLookup(data)(entry), [data, entry]);
  const hasSource = !!data.metadata?.links.some(link => link.entryId === entry.id && (link.source || link.destination));
  const review = entryReviewStatus(entry);
  const work = useWorkHours();
  const workText = entry.type === 'expense' ? expenseWork(work.value, source.currency, entry.amount) : '';
  if (newLook) {
    const money = (value: number, currency = source.currency) => <PrivateAmount value={value} currency={currency} />;
    return <Modal title="Rincian transaksi" onClose={onClose}>
      <EntrySheet entry={entry} title={hidden ? typeLabels[entry.type] : presentation.title} source={source} destination={destination} split={split} splitStored={!!split || !!staleSplit}
        problem={excludeError} busy={excludeBusy} excluded={excluded} onClose={onClose} onEdit={onEdit} onRepeat={onRepeat} onSplit={onSplit} onExclude={onExclude ? () => void toggleExclude() : undefined}
        facts={[
          { label: 'Kategori', value: entry.type === 'transfer' ? '' : entry.category },
          { label: 'Perlu dirapikan', value: review.pending ? [review.type ? 'Jenis belum dikonfirmasi' : '', review.category ? 'Kategori belum diisi' : ''].filter(Boolean).join(' · ') : '' },
          { label: 'Nominal diterima', value: destination ? money(entry.toAmount ?? 0, destination.currency) : null },
          { label: 'Kurs transaksi tersimpan', value: entry.rate !== undefined && destination && destination.currency !== source.currency ? <>1 {source.currency} = <PrivateValue text={`${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 20 }).format(entry.rate)} ${destination.currency}`} currency={destination.currency} /></> : null },
          { label: 'Biaya tambahan', value: entry.fee ? money(entry.fee) : null },
          { label: 'Total debit dompet asal', value: entry.fee ? money(entry.amount + entry.fee) : null },
          { label: 'Setara jam kerja', value: workText ? <PrivateValue text={workText} currency={source.currency} /> : null, testId: 'entry-work' },
          { label: 'Catatanmu', value: presentation.noteIsCustom && !!entry.note && (hidden ? 'Disamarkan' : entry.note) },
          { label: 'Keterangan lengkap', value: !hasSource && !!presentation.description && presentation.description !== presentation.title && (hidden ? 'Disamarkan' : presentation.description) },
          { label: 'Pecahan struk', value: staleSplit ? 'Tidak dihitung lagi karena nominal atau jenis transaksi berubah.' : '' },
          { label: 'Laporan', value: excluded ? 'Dikecualikan. Saldo tetap menghitungnya, tetapi kategori, anggaran, dan tren tidak.' : '', testId: 'report-excluded' },
        ]}
        bank={<>{(presentation.bank.kind !== 'none' || presentation.merchant) && <dl className="entry-facts">
          {presentation.bank.kind !== 'none' && <div><dt>Operasi pada mutasi</dt><dd data-bank-operation={presentation.bank.kind}>{presentation.bank.label}</dd></div>}
          {presentation.merchant && <div><dt>Merchant pada mutasi</dt><dd>{hidden ? 'Disamarkan' : presentation.merchant}</dd></div>}</dl>}
          {presentation.bank.kind !== 'none' && <p className="field-help">{presentation.bank.warning}</p>}<SourceDetails data={data} entry={entry} bare /></>} />
    </Modal>;
  }
  return <Modal title="Rincian transaksi" subtitle="Baca saja. Membuka rincian tidak mengubah catatan atau saldo." onClose={onClose}>
    <div className="modal-body amount-detail"><h3>{hidden ? typeLabels[entry.type] : presentation.title}</h3><dl>
      <dt>Jenis catatan</dt><dd>{typeLabels[entry.type]}</dd>{presentation.bank.kind !== 'none' && <><dt>Operasi pada mutasi</dt><dd data-bank-operation={presentation.bank.kind}>{presentation.bank.label}</dd></>}{presentation.merchant && <><dt>Merchant pada mutasi</dt><dd>{hidden ? 'Disamarkan' : presentation.merchant}</dd></>}{review.pending && <><dt>Perlu dirapikan</dt><dd>{[review.type ? 'Jenis belum dikonfirmasi' : '', review.category ? 'Kategori belum diisi' : ''].filter(Boolean).join(' · ')}</dd></>}<dt>Tanggal catatan</dt><dd>{formatDate(entry.date)}</dd>
      <dt>{entry.type === 'transfer' ? 'Dompet asal' : 'Dompet'}</dt><dd>{source.name} · {source.currency}</dd>
      <dt>{outgoing ? 'Nominal keluar' : 'Nominal masuk'}</dt><dd><PrivateAmount value={Math.abs(entry.amount)} currency={source.currency} /></dd>{workText && <><dt>Setara jam kerja</dt><dd data-testid="entry-work"><PrivateValue text={workText} currency={source.currency} /></dd></>}
      {entry.type === 'transfer' && <><dt>Biaya tambahan</dt><dd><PrivateAmount value={entry.fee ?? 0} currency={source.currency} /></dd><dt>Total debit dompet asal</dt><dd><PrivateAmount value={entry.amount + (entry.fee ?? 0)} currency={source.currency} /></dd>{destination && <><dt>Dompet tujuan</dt><dd>{destination.name} · {destination.currency}</dd><dt>Nominal diterima</dt><dd><PrivateAmount value={entry.toAmount ?? 0} currency={destination.currency} /></dd></>}{entry.rate !== undefined && <><dt>Kurs transaksi tersimpan</dt><dd>1 {source.currency} = <PrivateValue text={`${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 20 }).format(entry.rate)} ${destination?.currency ?? ''}`.trim()} currency={destination?.currency ?? source.currency} /></dd></>}</>}
      <dt>Kategori</dt><dd>{entry.category || '—'}</dd>{split && <><dt>Pecahan struk</dt><dd><ul className="receipt-split-list" data-testid="receipt-split-list">{split.map((line, index) => <li key={index}><span>{line.category}</span> <PrivateAmount value={line.amount} currency={source.currency} /></li>)}</ul></dd></>}{staleSplit && <><dt>Pecahan struk</dt><dd>Tidak dihitung lagi karena nominal atau jenis transaksi berubah.</dd></>}{excluded && <><dt>Laporan</dt><dd data-testid="report-excluded">Dikecualikan. Saldo tetap menghitungnya, tetapi kategori, anggaran, dan tren tidak.</dd></>}{presentation.noteIsCustom && <><dt>Catatanmu</dt><dd>{hidden ? 'Disamarkan' : entry.note || '—'}</dd></>}{!hasSource && <><dt>Keterangan lengkap</dt><dd>{hidden ? 'Disamarkan' : presentation.description || '—'}</dd></>}
    </dl>{presentation.bank.kind !== 'none' && <p className="field-help">{presentation.bank.warning}</p>}<SourceDetails data={data} entry={entry} />{excludeError && <p className="notice warning" role="alert">{excludeError}</p>}</div><div className="modal-footer amount-detail-footer"><button className="button secondary" onClick={onClose}>Tutup rincian</button>{onRepeat && <button className="button secondary" title="Buka formulir baru berisi data transaksi ini dengan tanggal hari ini. Transaksi ini tidak berubah." onClick={onRepeat}><CopyPlus size={16} /> Catat lagi seperti ini</button>}{onSplit && <button className="button secondary" data-testid="receipt-split-open" onClick={onSplit}><Split size={16} /> {split || staleSplit ? 'Ubah pecahan' : 'Pecah struk'}</button>}{onExclude && <button className="button secondary" data-testid="report-exclude-toggle" disabled={excludeBusy} aria-pressed={!!excluded} title={excluded ? 'Hitung lagi transaksi ini di kategori, anggaran, dan tren.' : 'Untuk transaksi yang jarang terjadi. Saldo tetap menghitungnya.'} onClick={() => void toggleExclude()}>{excluded ? <ListPlus size={16} /> : <ListX size={16} />} {excluded ? 'Hitung lagi di laporan' : 'Kecualikan dari laporan'}</button>}{onEdit && <button className="button primary" onClick={onEdit}><Pencil size={16} /> Ubah</button>}</div>
  </Modal>;
}
