import { ArrowDownLeft, ChevronDown } from 'lucide-react';
import { formatDate, type Currency, type State } from '../lib/finance';
import { yearlySum, type RecurringOverviewRow } from '../lib/recurringOverview';
import { isSubscription, type SubscriptionMark } from '../lib/subscriptionMarks';
import { categoryIcon } from './entryIcon';
import PlanHero from './PlanHero';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';

export interface Marking {
  marks: readonly SubscriptionMark[];
  /** Absent while marks cannot be saved, such as with sample data; the boxes are then not shown. */
  onMark?: (row: RecurringOverviewRow, on: boolean) => void;
  busy?: boolean;
}

function when({ pattern, status, late }: RecurringOverviewRow): string {
  if (status === 'arrived') return `Tercatat ${formatDate(pattern.lastDate)}`;
  return late ? `Telat, biasanya ${formatDate(pattern.nextDate)}` : `Sekitar ${formatDate(pattern.nextDate)}`;
}

function Row({ row, currency, category, marking }: { row: RecurringOverviewRow; currency: Currency; category: string; marking: Marking }) {
  const { hidden } = usePrivacyAmounts();
  const { pattern, rise } = row, Icon = pattern.type === 'income' ? ArrowDownLeft : categoryIcon(category);
  return <li><details className="open-row" data-testid="recurring-open" data-status={row.status} data-state={row.late ? 'near' : undefined} data-type={pattern.type}>
    <summary>
      <span className="today-row-icon" aria-hidden="true"><Icon size={18} /></span>
      <span className="today-row-name"><strong>{pattern.merchant}</strong><span>{when(row)}{rise && <span>, harga naik</span>}</span></span>
      <span className="open-row-value" data-amount={hidden ? undefined : pattern.amount}><PrivateAmount value={pattern.amount} currency={currency} /></span>
      <ChevronDown size={18} aria-hidden="true" />
    </summary>
    <div className="open-row-more">
      <p>{pattern.cadence === 'weekly' ? 'Tiap minggu' : 'Tiap bulan'} dari {row.walletName}, {pattern.occurrences} kali berturut-turut.{!pattern.amountExact && ' Nominalnya kira-kira.'}</p>
      {row.yearly !== undefined && <p>Setahun sekitar <PrivateAmount value={row.yearly} currency={currency} /></p>}
      {rise && <p data-testid="price-rise">Harga naik dari <PrivateAmount value={rise.from} currency={currency} /> jadi <PrivateAmount value={rise.to} currency={currency} /> pada {formatDate(rise.date)}</p>}
      {row.yearly !== undefined && marking.onMark && <label className="recurring-mark"><input type="checkbox" checked={isSubscription(marking.marks, pattern.walletId, pattern.merchant)} disabled={marking.busy}
        onChange={event => marking.onMark!(row, event.target.checked)} /> Ini langganan</label>}
    </div>
  </details></li>;
}

/** MW-396: “Tagihan rutin” in the new look: what the bills cost in a year, then one row per pattern that opens to the rest. */
export default function RecurringRows({ rows, currency, marking, entries }: { rows: readonly RecurringOverviewRow[]; currency: Currency; marking: Marking; entries: State['entries'] }) {
  const { hidden } = usePrivacyAmounts();
  if (!rows.length) return <p className="today-empty" data-testid="recurring-empty">Belum ada tagihan yang berulang. Muncul sendiri sesudah tiga kali tercatat berturut-turut.</p>;
  const bills = rows.filter(row => row.yearly !== undefined), income = rows.filter(row => row.yearly === undefined), yearly = yearlySum(bills);
  const subscriptions = bills.filter(row => isSubscription(marking.marks, row.pattern.walletId, row.pattern.merchant)), forSubscriptions = yearlySum(subscriptions);
  const categories = new Map(entries.map(entry => [entry.id, entry.category]));
  const list = (title: string, items: readonly RecurringOverviewRow[]) => items.length > 0 && <section className="today-section" aria-label={title}><h2>{title}</h2>
    <ul className="today-rows">{items.map(row => <Row key={row.pattern.entryIds[0]} row={row} currency={currency} marking={marking} category={categories.get(row.pattern.entryIds.at(-1)!) ?? ''} />)}</ul></section>;
  return <>
    {bills.length > 0 && yearly !== null && <PlanHero label="Tagihan setahun, kira-kira" testId="recurring-yearly-total" amount={yearly} value={<PrivateAmount value={yearly} currency={currency} />}
      note={subscriptions.length > 0 && forSubscriptions !== null ? <span data-testid="recurring-subscriptions" data-amount={hidden ? undefined : forSubscriptions}>Buat langganan <PrivateAmount value={forSubscriptions} currency={currency} /></span> : `${bills.length} tagihan`} />}
    {list('Pengeluaran', bills)}
    {list('Pemasukan', income)}
  </>;
}
