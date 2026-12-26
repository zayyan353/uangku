import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { Currency } from '../lib/finance';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import type { BudgetSuggestion } from '../lib/budgetSuggest';

interface Props {
  currency: Currency;
  /** The currency's stored limits. */
  current: Readonly<Record<string, number>> | undefined;
  average: BudgetSuggestion | null;
  lastMonth: BudgetSuggestion | null;
  /** Saves the suggested limits over the current ones; rejects with a message and leaves the limits as they were. */
  onApply: (limits: Record<string, number>) => Promise<void>;
}

/** MW-193a: fills category limits from the last three months' average, or from last month, in one press. */
export default function BudgetSuggest({ currency, current, average, lastMonth, onApply }: Props) {
  const { hidden } = usePrivacyAmounts();
  const [basis, setBasis] = useState<'average' | 'last'>('average');
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);
  const chosen = basis === 'average' ? average : lastMonth;
  const rows = chosen ? Object.entries(chosen.limits) : [];
  async function apply() {
    if (!chosen || !rows.length || pending) return;
    setPending(true);
    setMessage(null);
    try {
      await onApply(chosen.limits);
      setMessage({ text: `${rows.length} batas anggaran ${currency} diisi (${chosen.label}). Ubah kapan saja di Kelola kategori.`, failed: false });
    } catch (reason) {
      setMessage({ text: reason instanceof Error ? reason.message : 'Anggaran belum tersimpan.', failed: true });
    } finally { setPending(false); }
  }
  return <details className="budget-suggest" data-testid="budget-suggest">
    <summary>Isi batas anggaran dari riwayat<ChevronDown size={18} aria-hidden="true" /></summary>
    <div className="segmented-control compact" role="group" aria-label="Dasar usulan anggaran">
      {([['average', average], ['last', lastMonth]] as const).map(([key, option]) =>
        <button key={key} type="button" aria-pressed={basis === key} className={basis === key ? 'active' : ''} disabled={!option}
          onClick={() => { setBasis(key); setMessage(null); }}>{key === 'average' ? 'Rata-rata 3 bulan' : 'Bulan lalu'}</button>)}
    </div>
    {!rows.length ? <p className="field-help" data-testid="budget-suggest-empty">Belum ada pengeluaran terkonfirmasi {currency} {chosen ? `untuk usulan ini (${chosen.label})` : 'di bulan-bulan sebelumnya'}.</p> : <>
      <p className="field-help">{chosen!.label}, dibulatkan ke atas. Kategori lain tetap memakai batasnya.</p>
      <dl className="budget-suggest-list">{rows.map(([name, limit], index) => {
        const before = current && Object.hasOwn(current, name) ? current[name] : undefined;
        return <div key={name} data-testid="budget-suggest-row"><dt>{hidden ? `Kategori ${index + 1}` : name}</dt>
          <dd data-amount={hidden ? undefined : limit}>{before !== undefined && before !== limit && <span className="budget-suggest-before">dari <PrivateAmount value={before} currency={currency} /> jadi </span>}<PrivateAmount value={limit} currency={currency} /></dd></div>;
      })}</dl>
      <button type="button" className="button secondary small" disabled={pending} onClick={() => void apply()}>Pakai batas ini</button>
    </>}
    {message && <p className={message.failed ? 'notice warning' : 'field-help'} role={message.failed ? 'alert' : 'status'} data-testid="budget-suggest-message">{message.text}</p>}
  </details>;
}
