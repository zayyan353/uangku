import { useState } from 'react';
import { CalendarClock, Check } from 'lucide-react';
import { dueLabel, type UpcomingItem } from '../lib/upcoming';
import type { MonthlyRoutine, TransactionTemplate } from '../lib/transactionTemplates';
import { useUpcoming, type UpcomingSource } from '../hooks/useUpcoming';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';

interface Props extends UpcomingSource {
  routines: readonly MonthlyRoutine[];
  /** Opens the filled form; the bill is ticked once that record is saved. */
  onRecord: (template: TransactionTemplate) => void;
}

/** Rows shown before “Lihat … lagi”. */
const FIRST_ROWS = 3;
const KIND_LABEL: Record<UpcomingItem['kind'], string> = { routine: 'Rutin', installment: 'Cicilan', card: 'Kartu kredit' };

/**
 * MW-367 “Tagihan berikutnya”: the same bills as “Akan datang”, one row each. The box of a monthly bill opens the filled
 * form, since a tick without a record would free its money while it is still in the wallet; the box of an installment
 * counts it in the debt list. Bills recorded today stay, ticked, until tomorrow. With nothing due it takes no space.
 */
export default function TodayBills({ routines, onRecord, ...source }: Props) {
  const { currency, today, templates } = source;
  const { hidden } = usePrivacyAmounts();
  const { items, error, missing, message, markPaid, undoPaid, locked } = useUpcoming(source);
  const [all, setAll] = useState(false);
  const done = routines.filter(row => row.recorded && row.template.lastRecordedOn === today && row.template.type !== 'income' && row.template.currency === currency);
  if (!items.length && !done.length && !error && !missing && !message) return null;
  const shown = all ? items : items.slice(0, FIRST_ROWS), more = items.length - FIRST_ROWS;
  return <section className="today-section" aria-labelledby="today-bills-title" data-testid="today-bills">
    <h2 id="today-bills-title">Tagihan berikutnya</h2>
    {error && <p className="notice warning" role="alert">{error}</p>}
    {(shown.length > 0 || done.length > 0) && <ul className="today-rows">
      {shown.map((item, index) => {
        const label = hidden ? `${KIND_LABEL[item.kind]} ${index + 1}` : item.name;
        const template = item.templateId ? templates.find(row => row.id === item.templateId) : undefined;
        return <li key={item.key} className="today-row" data-testid="today-bill" data-kind={item.kind} data-due={item.dueOn}>
          {template ? <button type="button" className="today-tick" aria-label={`Catat ${label}`} onClick={() => onRecord(template)}><Check size={18} aria-hidden="true" /></button>
            : item.debtId ? <button type="button" className="today-tick" disabled={locked} aria-label={`Sudah bayar ${label}`}
              onClick={() => void markPaid(item.debtId!, `${label} ditandai sudah dibayar. Transaksinya tetap dicatat sendiri.`)}><Check size={18} aria-hidden="true" /></button>
              : <span className="today-row-icon" aria-hidden="true"><CalendarClock size={18} /></span>}
          <span className="today-row-name"><strong>{label}</strong><span>{item.overdue ? `Terlambat · ${dueLabel(item.dueOn, today)}` : dueLabel(item.dueOn, today)}</span></span>
          <span className={item.amount === null ? 'today-row-amount is-note' : 'today-row-amount'} data-amount={hidden || item.amount === null ? undefined : item.amount}>{item.amount === null ? 'Nominal berubah' : <PrivateAmount value={item.amount} currency={currency} />}</span>
        </li>;
      })}
      {done.map(({ template }, index) => <li key={`done:${template.id}`} className="today-row" data-testid="today-bill-done">
        <span className="today-tick is-done" aria-hidden="true"><Check size={18} /></span>
        <span className="today-row-name"><strong>{hidden ? `${KIND_LABEL.routine} ${items.length + index + 1}` : template.name}</strong><span>Sudah dicatat</span></span>
        {template.amount !== undefined && <span className="today-row-amount"><PrivateAmount value={template.amount} currency={currency} /></span>}
      </li>)}
    </ul>}
    {more > 0 && <button type="button" className="text-link" aria-expanded={all} onClick={() => setAll(value => !value)}>{all ? 'Tutup' : `Lihat ${more} lagi`}</button>}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="today-bills-message">{message.text}{message.debtId && <> <button type="button" className="text-link" disabled={locked} onClick={() => void undoPaid(message.debtId!)}>Urungkan</button></>}</p>}
    {missing && <p className="field-help">{missing}</p>}
  </section>;
}
