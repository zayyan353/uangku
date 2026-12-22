import { useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { formatMoney, parseMoney, type Currency, type Entry } from '../lib/finance';
import { formatMoneyInput } from '../lib/moneyFormatting';
import { RECEIPT_MAX_LINES, receiptLinesFromForm, receiptRemainder, type ReceiptLine } from '../lib/receiptSplits';
import { FailureText } from './FailureText';
import Modal from './Modal';
import { PrivateValue } from './PrivacyAmounts';

interface Row { key: number; category: string; amount: string }

/** MW-235a: shares one expense out over several categories. The transaction itself is not changed. */
export default function ReceiptSplitDialog({ entry, currency, categoryNames, lines, onSave, onClose }: {
  entry: Entry; currency: Currency; categoryNames: readonly string[];
  /** The split stored for this transaction, also one that no longer adds up. */
  lines: readonly ReceiptLine[] | null;
  onSave: (lines: ReceiptLine[] | null) => Promise<void>; onClose: () => void;
}) {
  const row = (key: number, category: string, amount: number | null): Row => ({ key, category, amount: amount === null ? '' : formatMoneyInput(amount, currency) });
  const [rows, setRows] = useState<Row[]>(() => lines?.length ? lines.map((line, index) => row(index, line.category, line.amount)) : [row(0, entry.category, entry.amount), row(1, '', null)]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const parsed = rows.map(item => ({ category: item.category, amount: item.amount.trim() ? parseMoney(item.amount, currency) : null }));
  const remainder = receiptRemainder(entry, parsed);
  const names = [...new Set([...categoryNames, ...rows.map(item => item.category).filter(Boolean)])];
  const update = (key: number, change: Partial<Row>) => { setRows(current => current.map(item => item.key === key ? { ...item, ...change } : item)); setError(''); };

  async function run(next: ReceiptLine[] | null) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try { await onSave(next); } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Pecahan struk belum tersimpan.');
    } finally { saving.current = false; setBusy(false); }
  }
  function save() {
    let next: ReceiptLine[];
    try { next = receiptLinesFromForm(entry, parsed); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Periksa baris pecahan.'); return; }
    void run(next);
  }
  return <Modal title="Pecah struk" subtitle="Catatan transaksi tidak berubah. Laporan kategori dan anggaran menghitung tiap baris." onClose={() => { if (!saving.current) onClose(); }}>
    <form onSubmit={event => { event.preventDefault(); save(); }}>
      <div className="modal-body receipt-split" data-testid="receipt-split">
        <p>Total transaksi <strong><PrivateValue text={formatMoney(entry.amount, currency)} currency={currency} /></strong></p>
        <ol className="receipt-lines">{rows.map((item, index) => <li key={item.key} className="receipt-line">
          <label className="field"><span className="field-label">Kategori baris {index + 1}</span>
            <select className="field-input" value={item.category} disabled={busy} onChange={event => update(item.key, { category: event.target.value })}>
              <option value="">Pilih kategori</option>
              {names.map(name => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <label className="field"><span className="field-label">Nominal baris {index + 1}</span>
            <input className="field-input" inputMode="decimal" value={item.amount} disabled={busy} placeholder="0" onChange={event => update(item.key, { amount: event.target.value })} />
          </label>
          <button type="button" className="icon-button" aria-label={`Hapus baris ${index + 1}`} disabled={busy || rows.length <= 2} onClick={() => { setRows(current => current.filter(other => other.key !== item.key)); setError(''); }}><Trash2 size={16} /></button>
        </li>)}</ol>
        <button type="button" className="text-link" disabled={busy || rows.length >= RECEIPT_MAX_LINES} onClick={() => setRows(current => [...current, row(Math.max(...current.map(item => item.key)) + 1, '', remainder > 0 ? remainder : null)])}><Plus size={16} /> Tambah baris</button>
        <p className={remainder === 0 ? 'field-help' : 'field-help receipt-remainder'} data-testid="receipt-remainder" data-remainder={remainder}>
          {remainder === 0 ? 'Semua nominal sudah dibagi.' : remainder > 0 ? <>Sisa belum dibagi <PrivateValue text={formatMoney(remainder, currency)} currency={currency} /></> : <>Lebih <PrivateValue text={formatMoney(-remainder, currency)} currency={currency} /> dari total</>}
        </p>
        {error && <div className="notice error" role="alert"><FailureText text={error} /></div>}
      </div>
      <div className="modal-footer">
        {lines && <button type="button" className="button secondary" disabled={busy} onClick={() => void run(null)}>Hapus pecahan</button>}
        <button type="button" className="button secondary" disabled={busy} onClick={onClose}>Batal</button>
        <button className="button primary" disabled={busy || remainder !== 0}>Simpan pecahan</button>
      </div>
    </form>
  </Modal>;
}
