import { useState, type FormEvent } from 'react';
import type { Currency } from '../lib/finance';
import { applyCardExtraInput, cardExtraInput, type CardExtra, type CardExtraInput } from '../lib/cardExtras';
import { usePrivacyAmounts } from './PrivacyAmounts';
import HowCounted from './HowCounted';

interface Props {
  walletId: string;
  cardName: string;
  currency: Currency;
  rows: readonly CardExtra[];
  /** Set while the stored values cannot be read: nothing can be changed, so the old values are never overwritten. */
  locked: boolean;
  onSave: (next: CardExtra[]) => Promise<void>;
}

const FIELDS: { key: keyof CardExtraInput; label: string; placeholder: string; numeric: 'decimal' | 'numeric' }[] = [
  { key: 'limit', label: 'Limit kartu', placeholder: 'Contoh: 10.000.000', numeric: 'decimal' },
  { key: 'points', label: 'Jumlah poin', placeholder: 'Contoh: 12.500', numeric: 'numeric' },
  { key: 'pointValue', label: 'Nilai satu poin', placeholder: 'Contoh: 1', numeric: 'decimal' },
  { key: 'cashback', label: 'Cashback terkumpul', placeholder: 'Contoh: 75.000', numeric: 'decimal' },
];

/**
 * MW-333b (idea 99): the limit of one card and the points and cashback it has collected. Every field may stay blank.
 * Hidden while amounts are hidden, so the form never shows them.
 */
export default function CardExtrasForm({ walletId, cardName, currency, rows, locked, onSave }: Props) {
  const { hidden } = usePrivacyAmounts();
  const [input, setInput] = useState<CardExtraInput | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  if (hidden) return null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!input || pending) return;
    let next: CardExtra[];
    try { next = applyCardExtraInput(rows, walletId, input, currency); }
    catch (error) { setMessage({ text: error instanceof Error ? error.message : 'Isian belum dapat dibaca.', ok: false }); return; }
    setPending(true);
    try {
      await onSave(next);
      setMessage({ text: next.some(row => row.walletId === walletId) ? 'Limit dan poin kartu tersimpan.' : 'Limit dan poin kartu ini dikosongkan.', ok: true });
      setInput(null);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Limit dan poin kartu belum tersimpan.', ok: false });
    } finally { setPending(false); }
  }

  return <div className="card-extras" data-testid="card-extras">
    {input
      ? <form className="fi-investment-form goal-form" onSubmit={submit} noValidate data-testid="card-extras-form">
        <h3 className="forecast-heading">Limit dan poin {cardName}</h3>
        {FIELDS.map(field => <label key={field.key} className="field"><span className="field-label">{field.label}</span>
          <input className="field-input" aria-label={`${field.label} ${cardName}`} inputMode={field.numeric} autoComplete="off" placeholder={field.placeholder}
            value={input[field.key]} disabled={pending} onChange={event => { setInput({ ...input, [field.key]: event.target.value }); setMessage(null); }} /></label>)}
        <HowCounted label="Yang perlu kamu tahu"><p className="field-help">Semua boleh dikosongkan. Sisa limit dihitung dari limit dikurangi utang kartu hari ini. Nilai poin adalah jumlah poin dikali nilai satu poin, ditambah cashback. Uangku tidak mencatat transaksi apa pun di sini; cashback yang cair tetap dicatat sebagai pemasukan, lalu angkanya di sini dikurangi.</p></HowCounted>
        <div className="fi-investment-actions">
          <button type="submit" className="button primary small" disabled={pending}>Simpan limit dan poin</button>
          <button type="button" className="button ghost small" disabled={pending} onClick={() => { setInput(null); setMessage(null); }}>Batal</button>
        </div>
      </form>
      : <button type="button" className="button ghost small" disabled={locked} aria-label={`Atur limit dan poin ${cardName}`}
        onClick={() => { setInput(cardExtraInput(rows.find(row => row.walletId === walletId), currency)); setMessage(null); }}>Atur limit dan poin</button>}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="card-extras-message">{message.text}</p>}
  </div>;
}
