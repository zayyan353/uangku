import { useId, useMemo, useState } from 'react';
import { FoldHeader } from './CashflowOverview';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import { formatDate, formatMoney, type Currency } from '../lib/finance';
import { buildMonthlyTrend, type MonthlyTrend } from '../lib/monthlyTrend';
import type { SourceDocument } from '../lib/sourceModel';

interface Props { data: SourceDocument; currency: Currency; today: string }
const monthName = new Intl.DateTimeFormat('id-ID', { month: 'short', year: 'numeric', timeZone: 'UTC' });

/** One row per month, oldest first; every bar is measured against the largest amount in the table. */
export function MonthlyTrendTable({ trend }: { trend: MonthlyTrend }) {
  const { hidden } = usePrivacyAmounts();
  const { currency, months } = trend;
  const largest = Math.max(0, ...months.flatMap(month => [month.income ?? 0, month.expense ?? 0]));
  const cell = (kind: 'income' | 'expense', value: number | null) => {
    if (value === null) return <td data-trend={kind}><span className="cashflow-none">Terlalu besar</span></td>;
    if (value === 0 && !hidden) return <td data-trend={kind} data-amount={0}><span className="cashflow-none"><span aria-hidden="true">—</span><span className="screen-reader-only">{formatMoney(0, currency)}</span></span></td>;
    return <td data-trend={kind} data-amount={hidden ? undefined : value}><PrivateAmount value={value} currency={currency} />
      {!hidden && <span className="trend-track" aria-hidden="true"><span className={`trend-bar ${kind}`} style={{ width: `${Math.max(2, value / largest * 100).toFixed(1)}%` }} /></span>}</td>;
  };
  const empty = months.every(month => month.income === 0 && month.expense === 0);
  return <>
    {empty ? <p className="field-help" data-testid="trend-empty">Belum ada pemasukan atau pengeluaran terkonfirmasi dalam enam bulan ini.</p>
      : <div className="trend-wrap"><table className="cashflow-table trend-table" data-testid="trend-table">
        <thead><tr><th scope="col">Bulan</th><th scope="col">Pemasukan</th><th scope="col">Pengeluaran</th></tr></thead>
        <tbody>{months.map(month => <tr key={month.month} data-month={month.month}>
          <th scope="row">{monthName.format(new Date(`${month.month}-01T12:00:00Z`))}{month.partial && <small className="trend-partial">sampai {formatDate(month.through)}</small>}</th>
          {cell('income', month.income)}{cell('expense', month.expense)}
        </tr>)}</tbody>
      </table></div>}
    <p className="field-help trend-caption">Hanya yang terkonfirmasi di rekening dan e-wallet {currency}, tanpa pindah uang antar dompetmu. Catatan “Perlu dicek” belum ikut.{!empty && !hidden && ' Panjang batang dibandingkan dengan angka terbesar di tabel ini.'}{months.some(month => month.income === null || month.expense === null) && ' “Terlalu besar” berarti jumlah bulan itu melampaui batas hitung aplikasi.'}{trend.undatedPostings > 0 && ` ${trend.undatedPostings} catatan tanpa tanggal tidak masuk bulan mana pun.`}</p>
  </>;
}

function TrendBody({ data, currency, today }: Props) {
  const result = useMemo(() => {
    try { return { trend: buildMonthlyTrend(data, { currency, today }) }; }
    catch (error) { return { error: error instanceof Error ? error.message : 'Tren belum dapat dihitung.' }; }
  }, [data, currency, today]);
  return result.trend ? <MonthlyTrendTable trend={result.trend} /> : <p className="notice warning" role="alert">{result.error}</p>;
}

/** Folded until asked for: the six-month totals are only worked out while the panel is open. */
export default function MonthlyTrendPanel(props: Props) {
  const [open, setOpen] = useState(false);
  const controls = useId();
  return <section className="panel monthly-trend">
    <FoldHeader mark="trend" title="Tren 6 bulan" description={`Pemasukan dan pengeluaran per bulan · semua rekening ${props.currency}`}
      open={open} controls={controls} onToggle={() => setOpen(value => !value)} />
    <div id={controls} hidden={!open}>{open && <TrendBody {...props} />}</div>
  </section>;
}
