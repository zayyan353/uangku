import { useId, useMemo, useState } from 'react';
import { FoldHeader } from './CashflowOverview';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import HowCounted from './HowCounted';
import { formatDate, type Currency } from '../lib/finance';
import { recurringOverview, type RecurringOverviewRow } from '../lib/recurringOverview';
import { isSubscription, toggleSubscriptionMark, type SubscriptionMark } from '../lib/subscriptionMarks';
import { useSubscriptionMarks } from '../hooks/useSubscriptionMarks';
import type { SourceDocument } from '../lib/sourceModel';
import { useFold } from '../hooks/useFold';

interface Props { data: SourceDocument; currency: Currency; today: string; demo?: boolean }

function statusText({ pattern, status, late }: RecurringOverviewRow, today: string): string {
  const next = `${pattern.dateExact ? '' : 'sekitar '}${formatDate(pattern.nextDate)}`;
  // A weekly pattern stays listed for a week after a missed day; that day is then behind us, not ahead.
  if (status === 'arrived') return `Sudah tercatat bulan ini · ${formatDate(pattern.lastDate)}${pattern.cadence !== 'weekly' ? '' : pattern.nextDate < today ? `, yang berikutnya belum (biasanya ${next})` : `, berikutnya ${next}`}`;
  if (status === 'later') return `Tidak jatuh bulan ini · berikutnya ${next}`;
  return late ? `Belum tercatat bulan ini · biasanya ${next}` : `Belum tercatat bulan ini · perkiraan ${next}`;
}

const yearlySum = (rows: RecurringOverviewRow[]) =>
  rows.reduce<number | null>((sum, row) => sum === null || row.yearly === undefined ? sum : Number.isSafeInteger(sum + row.yearly) ? sum + row.yearly : null, 0);

interface Marking {
  marks: readonly SubscriptionMark[];
  /** Absent while marks cannot be saved, such as with sample data; the boxes are then not shown. */
  onMark?: (row: RecurringOverviewRow, on: boolean) => void;
  busy?: boolean;
}

/**
 * List of what looks recurring, with this month's status. Nothing here records or changes an entry. MW-187b: an
 * expense can be marked as a subscription, which only splits the yearly total.
 */
export function RecurringList({ rows, currency, today, marking }: { rows: RecurringOverviewRow[]; currency: Currency; today: string; marking?: Marking }) {
  const { hidden } = usePrivacyAmounts();
  const spendingRows = rows.filter(row => row.yearly !== undefined);
  const yearly = yearlySum(spendingRows);
  const spending = spendingRows.length;
  const marked = (row: RecurringOverviewRow) => !!marking && isSubscription(marking.marks, row.pattern.walletId, row.pattern.merchant);
  const subscriptions = spendingRows.filter(marked), others = spendingRows.filter(row => !marked(row));
  const subscriptionYearly = yearlySum(subscriptions), otherYearly = yearlySum(others);
  return <>
    {spending > 0 && yearly !== null && <p className="recurring-yearly-total" data-testid="recurring-yearly-total" data-amount={hidden ? undefined : yearly}>Pengeluaran rutin setahun: sekitar <strong><PrivateAmount value={yearly} currency={currency} /></strong> ({spending} tagihan, dengan harga terbaru)</p>}
    {subscriptions.length > 0 && subscriptionYearly !== null && otherYearly !== null && <ul className="recurring-split" data-testid="recurring-split">
      <li data-testid="recurring-subscriptions" data-amount={hidden ? undefined : subscriptionYearly}>Langganan: sekitar <strong><PrivateAmount value={subscriptionYearly} currency={currency} /></strong> setahun ({subscriptions.length} tagihan)</li>
      <li data-testid="recurring-other-bills" data-amount={hidden ? undefined : otherYearly}>Tagihan rutin lain, misalnya sewa atau cicilan: sekitar <strong><PrivateAmount value={otherYearly} currency={currency} /></strong> setahun ({others.length} tagihan)</li>
    </ul>}
    {spending > 0 && marking?.onMark && subscriptions.length === 0 && <p className="field-help" data-testid="recurring-mark-help">Centang “Langganan” di tagihan yang memang langganan, supaya totalnya terpisah dari sewa atau cicilan.</p>}
    {rows.length === 0
      ? <p className="field-help" data-testid="recurring-empty">Belum ada pola rutin yang terlihat. Pola muncul setelah tagihan atau pemasukan yang sama tercatat tiga kali berturut-turut, tiap minggu atau tiap bulan.</p>
      : <ul className="recurring-list" data-testid="recurring-list">{rows.map(row => {
        const { pattern } = row;
        return <li key={pattern.entryIds[0]} className="recurring-row" data-status={row.status} data-late={row.late || undefined} data-cadence={pattern.cadence} data-type={pattern.type}>
          <div className="recurring-main">
            <strong className="recurring-name">{pattern.merchant}</strong>
            <span className="recurring-amount" data-amount={hidden ? undefined : pattern.amount}>{pattern.amountExact ? '' : 'sekitar '}<PrivateAmount value={pattern.amount} currency={currency} /></span>
          </div>
          <p className="recurring-meta">{pattern.type === 'income' ? 'Pemasukan' : 'Pengeluaran'} {pattern.cadence === 'weekly' ? 'tiap minggu' : 'tiap bulan'} · {row.walletName} · {pattern.occurrences} kali berturut-turut</p>
          <p className="recurring-status">{statusText(row, today)}</p>
          {row.yearly !== undefined && <p className="recurring-yearly" data-amount={hidden ? undefined : row.yearly}>Sekitar <PrivateAmount value={row.yearly} currency={currency} /> setahun</p>}
          {row.yearly !== undefined && marking?.onMark && <label className="recurring-mark">
            <input type="checkbox" aria-label={`Tandai ${pattern.merchant} sebagai langganan`} checked={marked(row)} disabled={marking.busy}
              onChange={event => marking.onMark!(row, event.target.checked)} /> Langganan
          </label>}
          {row.rise && <p className="recurring-rise" data-testid="price-rise">Harga naik dari <PrivateAmount value={row.rise.from} currency={currency} /> jadi <PrivateAmount value={row.rise.to} currency={currency} /> pada {formatDate(row.rise.date)}</p>}
        </li>;
      })}</ul>}
    <HowCounted><p className="field-help recurring-caption">Tebakan dari riwayat rekening dan e-wallet {currency}: nominal mirip pada hari yang berdekatan, tiga kali atau lebih berturut-turut. Hanya untuk dibaca; tidak ada catatan yang dibuat atau diubah. Catatan “Perlu dicek” belum ikut.</p></HowCounted>
  </>;
}

function RecurringBody({ data, currency, today, demo }: Props) {
  const result = useMemo(() => {
    try { return { rows: recurringOverview(data, currency, today) }; }
    catch (error) { return { error: error instanceof Error ? error.message : 'Pola rutin belum dapat dicari.' }; }
  }, [data, currency, today]);
  const store = useSubscriptionMarks();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function mark(row: RecurringOverviewRow, on: boolean) {
    setBusy(true); setMessage('');
    try { await store.save(toggleSubscriptionMark(store.marks, row.pattern.walletId, row.pattern.merchant, on)); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Tanda langganan belum tersimpan.'); }
    finally { setBusy(false); }
  }
  if (!result.rows) return <p className="notice warning" role="alert">{result.error}</p>;
  const canMark = !demo && !store.error;
  return <>
    <RecurringList rows={result.rows} currency={currency} today={today} marking={{ marks: store.marks, busy, ...(canMark ? { onMark: (row, on) => void mark(row, on) } : {}) }} />
    {(message || store.error) && <p className="notice warning" role="alert" data-testid="recurring-mark-error">{message || store.error}</p>}
  </>;
}

/** Folded until asked for: the history is only searched while the panel is open. */
export default function RecurringPanel(props: Props) {
  const [open, setOpen] = useFold();
  const controls = useId();
  return <section className="panel recurring-panel">
    <FoldHeader mark="recurring" title="Kelihatannya rutin" description={`Tagihan dan pemasukan yang berulang · semua rekening ${props.currency}`}
      open={open} controls={controls} onToggle={() => setOpen(value => !value)} />
    <div id={controls} hidden={!open}>{open && <RecurringBody {...props} />}</div>
  </section>;
}
