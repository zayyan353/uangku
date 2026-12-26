import { useState, type FormEvent } from 'react';
import { formatDate, formatMoney, type Currency, type Entry, type State } from '../lib/finance';
import type { CreditCardSetting } from '../lib/creditCards';
import { installmentRows, monthsInput, setInstallment, splittableEntries, type CardInstallment } from '../lib/cardInstallments';
import { maskedMoney, usePrivacyAmounts } from './PrivacyAmounts';
import HowCounted from './HowCounted';

interface Props {
  state: State;
  card: CreditCardSetting;
  cardName: string;
  currency: Currency;
  plans: readonly CardInstallment[];
  today: string;
  /** Set while the stored plans cannot be read: the list shows, but nothing can be changed. */
  locked: boolean;
  onSave: (next: CardInstallment[]) => Promise<void>;
}

const purchaseName = (entry: Entry) => entry.note.trim() || entry.category || 'Belanja tanpa keterangan';

/**
 * MW-332b (idea 98): marks a card purchase as installments, and lists each plan with what is still to be billed.
 * The purchase stays one expense in the ledger; the plan only spreads its billing over the statements.
 */
export default function CardInstallments({ state, card, cardName, currency, plans, today, locked, onSave }: Props) {
  const { hidden } = usePrivacyAmounts();
  const rows = installmentRows(state, plans, card, today);
  const choices = splittableEntries(state, plans, card);
  const [form, setForm] = useState<{ entryId: string; months: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  if (rows.length === 0 && choices.length === 0) return null;
  const money = (value: number) => hidden ? maskedMoney(currency) : formatMoney(value, currency);

  async function save(change: () => CardInstallment[], done: string) {
    if (pending) return;
    let next: CardInstallment[];
    try { next = change(); }
    catch (error) { setMessage({ text: error instanceof Error ? error.message : 'Isian belum dapat dibaca.', ok: false }); return; }
    setPending(true);
    try {
      await onSave(next);
      setMessage({ text: done, ok: true });
      setForm(null);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Cicilan kartu belum tersimpan.', ok: false });
    } finally { setPending(false); }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    const { entryId, months } = form;
    void save(() => setInstallment(plans, entryId, monthsInput(months)), 'Cicilan tersimpan. Tagihan kartu ini sudah memakai cicilannya.');
  }

  return <div className="card-installments" data-testid="card-installments">
    <h3 className="forecast-heading">Cicilan di kartu ini</h3>
    {rows.length > 0 && <ul className="goal-list installment-list">{rows.map(row => {
      const name = purchaseName(row.entry);
      return <li key={row.entry.id} data-testid="installment-row">
        <span className="routine-name"><strong>{name}</strong>
          <span>{`Dibeli ${formatDate(row.entry.date)}, ${money(row.entry.amount)} dibagi ke ${row.months} tagihan.`}</span>
          <span data-testid="installment-progress">{row.next
            ? `${row.billedCount} dari ${row.months} sudah ditagih. Berikutnya ${money(row.next.amount)} di tagihan ${formatDate(row.next.statementOn)}, sisanya ${money(row.remaining)}.`
            : `Semua ${row.months} cicilan sudah ditagih.`}</span>
        </span>
        <span className="debt-actions">
          <button type="button" className="button ghost small" disabled={pending || locked} aria-label={`Batalkan cicilan ${name}`}
            onClick={() => void save(() => setInstallment(plans, row.entry.id, null), 'Cicilan dibatalkan. Belanjanya masuk utuh ke tagihan yang mencakup tanggal belinya.')}>Batalkan</button>
        </span>
      </li>;
    })}</ul>}
    {form ? <form className="fi-investment-form goal-form" onSubmit={submit} noValidate data-testid="installment-form">
      <label className="field"><span className="field-label">Belanja yang dicicil</span>
        <select className="field-input" aria-label={`Belanja yang dicicil di ${cardName}`} value={form.entryId} disabled={pending}
          onChange={event => { setForm({ ...form, entryId: event.target.value }); setMessage(null); }}>
          {choices.map(entry => <option key={entry.id} value={entry.id}>{purchaseName(entry)} · {formatDate(entry.date)} · {money(entry.amount)}</option>)}
        </select></label>
      <label className="field"><span className="field-label">Lama cicilan (bulan)</span>
        <input className="field-input" aria-label="Lama cicilan (bulan)" inputMode="numeric" autoComplete="off" maxLength={2} placeholder="Contoh: 6" value={form.months} disabled={pending}
          onChange={event => { setForm({ ...form, months: event.target.value }); setMessage(null); }} /></label>
      <HowCounted label="Yang perlu kamu tahu"><p className="field-help">Belanjanya tetap satu pengeluaran di catatan. Uangku hanya membagi tagihannya rata ke tiap tagihan mulai dari tagihan yang mencakup tanggal belinya; sisa pembagian dan biaya transaksinya masuk ke cicilan pertama. Bunga cicilan catat sebagai pengeluaran sendiri.</p></HowCounted>
      <div className="fi-investment-actions">
        <button type="submit" className="button primary small" disabled={pending}>Simpan cicilan</button>
        <button type="button" className="button ghost small" disabled={pending} onClick={() => { setForm(null); setMessage(null); }}>Batal</button>
      </div>
    </form>
      : choices.length > 0 && <button type="button" className="button secondary small" disabled={pending || locked}
        onClick={() => { setForm({ entryId: choices[0].id, months: '' }); setMessage(null); }}>Jadikan cicilan</button>}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="installments-message">{message.text}</p>}
  </div>;
}
