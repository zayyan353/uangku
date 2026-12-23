import { formatDate, formatMoney, type State } from '../lib/finance';
import { semesterCostView, semesterTotals, SEMESTER_WINDOW_DAYS, type SemesterCost } from '../lib/semesterCosts';
import type { SourceDocument } from '../lib/sourceModel';
import { useSemesterCosts } from '../hooks/useSemesterCosts';
import { maskedMoney, PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';

interface Props { data: SourceDocument; today: string }

/**
 * MW-335a (idea 102) "Biaya awal semester": the costs that come at the start of each semester, with the days left
 * and, where a category and last semester's due day are set, what was spent in that category last time.
 * Read-only towards the ledger. Hidden until a cost is stored.
 */
export default function SemesterCostsCard({ data, today }: Props) {
  const store = useSemesterCosts();
  const { hidden } = usePrivacyAmounts();
  if (!store.error && store.rows.length === 0) return null;
  const totals = store.error ? [] : semesterTotals(data.state, store.rows, today);
  return <section className="panel semester-card" aria-labelledby="semester-title" data-testid="semester-costs">
    <h2 className="stat-label" id="semester-title">Biaya awal semester</h2>
    {store.error && <p className="notice warning" role="alert">{store.error}</p>}
    {totals.length > 0 && <dl className="forecast-steps semester-steps" data-testid="semester-totals">
      {totals.map(total => <div key={total.currency}>
        <dt>{`Perkiraan semester berikutnya · ${total.currency}`}</dt>
        <dd data-testid="semester-total" data-amount={hidden ? undefined : total.amount}><PrivateAmount value={total.amount} currency={total.currency} /></dd>
        {total.known > 0 && <dd className="stat-foot" data-testid="semester-total-last" data-amount={hidden ? undefined : total.last}>
          {`Semester lalu ${hidden ? maskedMoney(total.currency) : formatMoney(total.last, total.currency)} untuk ${total.known} dari ${total.costs} biaya`}</dd>}
      </div>)}
    </dl>}
    {store.rows.length > 0 && <ul className="goal-list" data-testid="semester-list">
      {store.rows.map((row, index) => <SemesterRow key={row.id} state={data.state} row={row} index={index} today={today} hidden={hidden} />)}
    </ul>}
  </section>;
}

function SemesterRow({ state, row, index, today, hidden }: { state: State; row: SemesterCost; index: number; today: string; hidden: boolean }) {
  const view = semesterCostView(state, row, today);
  const name = hidden ? `Biaya ${index + 1}` : row.name;
  const when = view.daysLeft > 0 ? `${view.daysLeft} hari lagi` : view.daysLeft === 0 ? 'hari ini' : 'sudah lewat';
  return <li data-testid="semester-row">
    <span className="routine-name"><strong>{name}</strong>
      <span>{`${formatDate(row.dueOn)} · ${when}${row.category && !hidden ? ` · ${row.category}` : ''}`}</span>
    </span>
    <span data-testid="semester-amount" data-amount={hidden ? undefined : row.amount}><PrivateAmount value={row.amount} currency={row.currency} /></span>
    <p className="stat-foot semester-note" data-testid="semester-status">{statusText(row, view.last, hidden)}</p>
  </li>;
}

function statusText(row: SemesterCost, last: number | null, hidden: boolean): string {
  if (!row.category || !row.lastDueOn) return 'Isi kategori dan tanggal semester lalu untuk melihat angka semester lalu.';
  if (last === null || last === 0) return hidden ? `Tidak ada pengeluaran di kategori ini sekitar ${formatDate(row.lastDueOn)}.` : `Tidak ada pengeluaran ${row.category} sekitar ${formatDate(row.lastDueOn)}.`;
  const shown = hidden ? maskedMoney(row.currency) : formatMoney(last, row.currency);
  const diff = row.amount - last, gap = hidden ? '' : formatMoney(Math.abs(diff), row.currency);
  const change = diff === 0 ? 'Perkiraan sekarang sama.'
    : diff > 0 ? (hidden ? 'Perkiraan sekarang lebih tinggi.' : `Perkiraan sekarang ${gap} lebih tinggi.`)
      : (hidden ? 'Perkiraan sekarang lebih rendah.' : `Perkiraan sekarang ${gap} lebih rendah.`);
  return `${`Semester lalu ${shown} (${SEMESTER_WINDOW_DAYS} hari sebelum dan sesudah ${formatDate(row.lastDueOn)}).`} ${change}`;
}
