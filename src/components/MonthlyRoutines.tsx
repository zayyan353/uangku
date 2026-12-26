import { useMemo, useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { installmentsDueThisMonth, markInstallment } from '../lib/debts';
import { monthLabel } from '../lib/historyView';
import type { MonthlyRoutine, TransactionTemplate } from '../lib/transactionTemplates';
import { useDebts } from '../hooks/useDebts';
import HowCounted from './HowCounted';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import { dateLocale } from '../lib/language';

const shortDay = new Intl.DateTimeFormat(dateLocale(), { day: 'numeric', month: 'short', timeZone: 'UTC' });
const dayText = (date: string) => shortDay.format(new Date(`${date}T12:00:00Z`));

/**
 * "Rutin bulan ini": templates with a due day, for the current calendar month, and (MW-178b) the installments of
 * "Utang dan cicilan" still unpaid up to the end of the month.
 * Catat only opens the filled form; nothing is recorded until the user saves it. "Sudah bayar" only counts an
 * installment in the debt list, as on the debt card; the transaction is still recorded separately.
 */
export default function MonthlyRoutines({ demo = false, routines, today, onRecord, onMarkRecorded }: {
  demo?: boolean; routines: readonly MonthlyRoutine[]; today: string; onRecord: (template: TransactionTemplate) => void;
  /** MW-291: marks a routine recorded without opening the form, for a bill already recorded another way (for example from a bank statement). The caller confirms it, with Urungkan. */
  onMarkRecorded?: (template: TransactionTemplate, label: string) => Promise<void>;
}) {
  const { hidden } = usePrivacyAmounts();
  const store = useDebts();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const installments = useMemo(() => {
    if (demo) return [];
    try { return installmentsDueThisMonth(store.debts, today); } catch { return []; }
  }, [demo, store.debts, today]);
  if (!routines.length && !installments.length && !message) return null;
  const open = routines.filter(row => !row.recorded).length;
  const status = [open ? `${open} belum dicatat` : routines.length ? 'Semua sudah dicatat' : '',
    installments.length ? `${installments.length} cicilan belum dibayar` : ''].filter(Boolean).join(' · ');
  const debtIndex = new Map(store.debts.map((debt, index) => [debt.id, index]));

  async function markPaid(id: string, done: string) {
    if (pending) return;
    setPending(true);
    try {
      await store.save(markInstallment(store.debts, id, 1));
      setMessage({ text: done, ok: true });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Daftar utang belum tersimpan.', ok: false });
    } finally { setPending(false); }
  }

  async function markRecorded(template: TransactionTemplate, label: string) {
    if (pending || !onMarkRecorded) return;
    setPending(true);
    try {
      await onMarkRecorded(template, label);
      setMessage(null);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Tanda rutin belum tersimpan.', ok: false });
    } finally { setPending(false); }
  }

  return <section className="panel routine-panel" aria-labelledby="routine-title" data-testid="monthly-routines">
    <div className="panel-header"><div>
      <h2 id="routine-title"><CalendarClock size={16} aria-hidden="true" /> Rutin bulan ini</h2>
      <p>{monthLabel(today.slice(0, 7))}{status ? ` · ${status}` : ''}</p>
    </div></div>
    {(routines.length > 0 || installments.length > 0) && <ul className="routine-list">{routines.map((row, index) => {
      const { template } = row;
      const label = hidden ? `Rutin ${index + 1}` : template.name;
      return <li key={template.id} data-recorded={row.recorded}>
        <span className="routine-name"><strong>{label}</strong>
          <span>Jatuh tempo {dayText(row.dueOn)} · {template.type === 'income' ? 'Pemasukan' : template.type === 'transfer' ? 'Transfer' : 'Pengeluaran'}{template.amount !== undefined && <> · <PrivateAmount value={template.amount} currency={template.currency} /></>}{row.last && ' · Bulan terakhir'}</span>
        </span>
        {row.overdue && <span className="badge unreviewed">Terlambat</span>}
        {row.recorded ? <span className="badge neutral">Sudah dicatat</span>
          : <span className="routine-actions">
            {onMarkRecorded && <button type="button" className="button ghost small" disabled={pending} aria-label={`Tandai ${label} sudah dicatat`} onClick={() => void markRecorded(template, label)}>Sudah dicatat</button>}
            <button type="button" className="button secondary small" aria-label={`Catat rutin ${label}`} onClick={() => onRecord(template)}>Catat</button>
          </span>}
      </li>;
    })}{installments.map(row => {
      const name = hidden ? `Utang ${(debtIndex.get(row.debt.id) ?? 0) + 1}` : row.debt.name;
      const label = `${name} · cicilan ke-${row.installment}`;
      return <li key={`${row.debt.id}#${row.installment}`} data-kind="installment" data-testid="routine-installment">
        <span className="routine-name"><strong>{label}</strong>
          <span>Jatuh tempo {dayText(row.dueOn)} · Cicilan · <PrivateAmount value={row.debt.installment} currency={row.debt.currency} /></span>
        </span>
        {row.overdue && <span className="badge unreviewed">Terlambat</span>}
        {row.next ? <button type="button" className="button secondary small" disabled={pending || !!store.error} aria-label={`Sudah bayar ${label}`}
          onClick={() => void markPaid(row.debt.id, `Cicilan ke-${row.installment} ${name} ditandai sudah dibayar. Transaksinya tetap dicatat sendiri.`)}>Sudah bayar</button>
          : <span className="badge neutral">Sesudah cicilan ke-{row.installment - 1}</span>}
      </li>;
    })}</ul>}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="routine-message">{message.text}</p>}
    <HowCounted label="Soal mencatatnya"><p className="field-help">Tidak ada yang dicatat otomatis. Catat membuka formulir yang sudah terisi; transaksi baru tersimpan setelah kamu menyimpannya. Tagihan yang sudah dicatat dengan cara lain, misalnya dari mutasi bank, bisa ditandai dengan Sudah dicatat.{installments.length > 0 && ' Sudah bayar hanya menghitung cicilan di “Utang dan cicilan”; transaksinya tetap dicatat sendiri.'}</p></HowCounted>
  </section>;
}
