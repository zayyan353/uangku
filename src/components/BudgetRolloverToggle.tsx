import { useId, useState } from 'react';
import type { Currency } from '../lib/finance';
import HowCounted from './HowCounted';

interface Props { currency: Currency; on: boolean; error: string; onChange: (on: boolean) => Promise<void> }

/** MW-192a: turns carrying last month's budget leftovers into this month on or off for one currency. */
export default function BudgetRolloverToggle({ currency, on, error, onChange }: Props) {
  const helpId = useId();
  const [pending, setPending] = useState<boolean | null>(null);
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);
  async function change(next: boolean) {
    setPending(next);
    setMessage(null);
    try {
      await onChange(next);
      setMessage({ text: next ? 'Sisa dan lewat anggaran bulan lalu sekarang ikut dihitung.' : 'Anggaran kembali memakai batas yang diatur saja.', failed: false });
    } catch (reason) {
      setMessage({ text: reason instanceof Error ? reason.message : 'Pengaturan belum tersimpan.', failed: true });
    } finally { setPending(null); }
  }
  return <div className="budget-rollover" data-testid="budget-rollover">
    <label className="checkbox-row"><input type="checkbox" checked={pending ?? on} disabled={pending !== null || !!error} aria-describedby={helpId}
      onChange={event => void change(event.target.checked)} /><span>Sisa anggaran bulan lalu ikut ke bulan ini</span></label>
    <HowCounted><p className="field-help" id={helpId}>Berlaku untuk semua anggaran kategori {currency}. Sisa bulan lalu menambah batas bulan ini, dan yang lewat menguranginya. Batas yang kamu atur tidak berubah.</p></HowCounted>
    {(error || message) && <p className={error || message?.failed ? 'notice warning' : 'field-help'} role={error || message?.failed ? 'alert' : 'status'} data-testid="budget-rollover-message">{error || message?.text}</p>}
  </div>;
}
