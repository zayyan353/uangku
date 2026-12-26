import { useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { formatMoney, parseMoney, type Currency, type Entry } from '../lib/finance';
import { formatMoneyInput } from '../lib/moneyFormatting';
import { RECEIPT_MAX_LINES, receiptFirstLineRest, receiptLinesFromForm, receiptRemainder, type ReceiptLine } from '../lib/receiptSplits';
import { FailureText } from './FailureText';
import Modal from './Modal';
import { PrivateAmount, PrivateValue } from './PrivacyAmounts';
import PlanHero, { PlanBar } from './PlanHero';

interface Row { key: number; category: string; amount: string }

/** MW-235a: shares one expense out over several categories. The transaction itself is not changed. */
export default function ReceiptSplitDialog({ entry, currency, categoryNames, lines, onSave, onClose, newLook = false }: {
  entry: Entry; currency: Currency; categoryNames: readonly string[];
  /** The split stored for this transaction, also one that no longer adds up. */
  lines: readonly ReceiptLine[] | null;
  onSave: (lines: ReceiptLine[] | null) => Promise<void>; onClose: () => void; newLook?: boolean;
}) {
  const row = (key: number, category: string, amount: number | null): Row => ({ key, category, amount: amount === null ? '' : formatMoneyInput(amount, currency) });
  const [rows, setRows] = useState<Row[]>(() => lines?.length ? lines.map((line, index) => row(index, line.category, line.amount)) : [row(0, entry.category, entry.amount), row(1, '', null)]);
  const [error, setError] = useState('');
  // MW-295: on a new split the first line keeps whatever the other lines leave, until its own amount is typed.
  const [firstTyped, setFirstTyped] = useState(!!lines?.length);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const parsed = rows.map(item => ({ category: item.category, amount: item.amount.trim() ? parseMoney(item.amount, currency) : null }));
  const remainder = receiptRemainder(entry, parsed);
  const names = [...new Set([...categoryNames, ...rows.map(item => item.category).filter(Boolean)])];
  const update = (key: number, change: Partial<Row>) => { setRows(current => fillFirst(current.map(item => item.key === key ? { ...item, ...change } : item), firstTyped || (key === current[0]?.key && 'amount' in change))); setError(''); if (key === rows[0]?.key && 'amount' in change) setFirstTyped(true); };
  /** The first line gets the total less the other lines while it was not typed in and the rest still fits. */
  function fillFirst(next: Row[], typed: boolean): Row[] {
    if (typed || !next.length) return next;
    const rest = receiptFirstLineRest(entry, next.slice(1).map(item => item.amount.trim() ? parseMoney(item.amount, currency) ?? Number.NaN : null));
    return rest === null ? next : [{ ...next[0], amount: formatMoneyInput(rest, currency) }, ...next.slice(1)];
  }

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
  return <Modal title="Pecah struk" subtitle={newLook ? undefined : 'Catatan transaksi tidak berubah. Laporan kategori dan anggaran menghitung tiap baris.'} onClose={() => { if (!saving.current) onClose(); }}>
    <form className={newLook ? 'tx-form' : undefined} onSubmit={event => { event.preventDefault(); save(); }}>
      <div className="modal-body receipt-split" data-testid="receipt-split">
        {newLook ? <PlanHero label={remainder > 0 ? 'Sisa belum dibagi' : remainder < 0 ? 'Lebih dari total' : 'Total transaksi'} testId="receipt-hero" amount={remainder}
          value={<PrivateAmount value={remainder === 0 ? entry.amount : Math.abs(remainder)} currency={currency} />} note={entry.note || entry.category}>
          <PlanBar spent={entry.amount - remainder} limit={entry.amount} label="Bagian yang sudah dibagi" /></PlanHero>
          : <p>Total transaksi <strong><PrivateValue text={formatMoney(entry.amount, currency)} currency={currency} /></strong></p>}
        <ol className="receipt-lines">{rows.map((item, index) => <li key={item.key} className="receipt-line">
          <label className="field"><span className="field-label">Kategori baris {index + 1}</span>
            <select className="select-input" value={item.category} disabled={busy} onChange={event => update(item.key, { category: event.target.value })}>
              <option value="">Pilih kategori</option>
              {names.map(name => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <label className="field"><span className="field-label">Nominal baris {index + 1}</span>
            <input className="field-input" inputMode="decimal" value={item.amount} disabled={busy} placeholder="0" onChange={event => update(item.key, { amount: event.target.value })} />
          </label>
          <button type="button" className="icon-button" aria-label={`Hapus baris ${index + 1}`} disabled={busy || rows.length <= 2} onClick={() => { setRows(current => fillFirst(current.filter(other => other.key !== item.key), firstTyped || index === 0)); if (index === 0) setFirstTyped(true); setError(''); }}><Trash2 size={16} /></button>
        </li>)}</ol>
        <button type="button" className="text-link" disabled={busy || rows.length >= RECEIPT_MAX_LINES} onClick={() => setRows(current => [...current, row(Math.max(...current.map(item => item.key)) + 1, '', remainder > 0 ? remainder : null)])}><Plus size={16} /> Tambah baris</button>
        <p hidden={newLook && remainder !== 0} className={remainder === 0 ? 'field-help' : 'field-help receipt-remainder'} data-testid="receipt-remainder" data-remainder={remainder}>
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
