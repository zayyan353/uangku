import { useId, useMemo, useState } from 'react';
import { FoldHeader } from './CashflowOverview';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import HowCounted from './HowCounted';
import { formatDate, formatMoney, type Currency } from '../lib/finance';
import { buildMonthlyTrend, trendDifference, type MonthlyTrend } from '../lib/monthlyTrend';
import { readTrendRange, trendRangeLabel, trendRangeSpan, TREND_RANGES, trendStorage, writeTrendRange, type TrendRange } from '../lib/trendRange';
import type { SourceDocument } from '../lib/sourceModel';
import { useReportExclusions } from '../hooks/useReportExclusions';
import { dateLocale } from '../lib/language';
import { useFold, useOwnPage } from '../hooks/useFold';

interface Props { data: SourceDocument; currency: Currency; today: string }
const monthName = new Intl.DateTimeFormat(dateLocale(), { month: 'short', year: 'numeric', timeZone: 'UTC' });
const shortMonth = new Intl.DateTimeFormat(dateLocale(), { month: 'short', timeZone: 'UTC' });

/**
 * MW-201a: the same months as bars, oldest on the left. Without a category, income and spending side by side; with
 * one, that category's spending. Bar heights are measured against the largest amount shown. Hidden while amounts are
 * hidden, as the table's bars are.
 */
function MonthlyTrendChart({ trend, category }: { trend: MonthlyTrend; category?: string }) {
  const { months } = trend;
  const chosen = (month: MonthlyTrend['months'][number]) => month.expense === null ? null : month.categories.find(([name]) => name === category)?.[1] ?? 0;
  const series = (month: MonthlyTrend['months'][number]): Array<['income' | 'expense', number | null]> =>
    category ? [['expense', chosen(month)]] : [['income', month.income], ['expense', month.expense]];
  const largest = Math.max(0, ...months.flatMap(month => series(month).map(([, value]) => value ?? 0)));
  const own = useOwnPage();
  if (largest === 0) return null;
  // Every month is labelled up to 6 months, then every second, third or fourth, so labels keep their room.
  const every = Math.ceil(months.length / 6);
  const label = (index: number) => {
    const month = months[index].month, date = new Date(`${month}-01T12:00:00Z`);
    const name = shortMonth.format(date);
    return index === 0 || month.endsWith('-01') ? `${name} ${month.slice(2, 4)}` : name;
  };
  // MW-201b: income minus spending as a line under the bars, measured against its own largest distance from zero.
  const difference = category ? null : trendDifference(months);
  const points = difference?.values.map((value, index) =>
    `${((index + 0.5) / months.length * 100).toFixed(2)},${(20 - value / difference.largest * 17).toFixed(2)}`).join(' ');
  const range = `${monthName.format(new Date(`${months[0].month}-01T12:00:00Z`))} sampai ${monthName.format(new Date(`${months[months.length - 1].month}-01T12:00:00Z`))}`;
  return <div className="trend-chart-wrap">
    <div className="trend-chart" role="img" data-testid="trend-chart" data-months={months.length}
      aria-label={`Grafik ${category ? `pengeluaran ${category}` : 'pemasukan dan pengeluaran'} per bulan, ${range}. ${difference ? ' Garis di bawahnya menunjukkan selisih pemasukan dikurangi pengeluaran.' : ''} Angkanya ada di tabel di bawah.`}>
      {months.map((month, index) => <div key={month.month} className={`trend-col${month.partial ? ' partial' : ''}`} data-chart-month={month.month}>
        <div className="trend-col-bars">{series(month).map(([kind, value]) =>
          <span key={kind} className={`trend-col-bar ${kind}`} data-kind={kind}
            style={{ height: `${value ? Math.max(1, value / largest * 100).toFixed(1) : 0}%` }} />)}</div>
        <span className="trend-col-label" aria-hidden="true">{index % every === 0 ? label(index) : ''}</span>
      </div>)}
    </div>
    {difference && <svg className="trend-difference" data-testid="trend-difference" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"
      data-values={difference.values.join(' ')}>
      <line className="trend-difference-zero" x1="0" y1="20" x2="100" y2="20" vectorEffect="non-scaling-stroke" />
      <polyline className="trend-difference-line" points={points} vectorEffect="non-scaling-stroke" />
    </svg>}
    {!category && <p className="trend-legend" aria-hidden="true"><span className="trend-key income" />Pemasukan<span className="trend-key expense" />Pengeluaran
      {difference && <><span className="trend-key difference" />{own ? 'Selisih' : 'Selisih (di atas garis putus-putus berarti pemasukan lebih besar)'}</>}</p>}
  </div>;
}

/**
 * One row per month, oldest first. Without a category: income and spending, every bar measured against the
 * largest amount in the table. With one: that category's spending alone, measured against its largest month.
 */
export function MonthlyTrendTable({ trend, category }: { trend: MonthlyTrend; category?: string }) {
  const { hidden } = usePrivacyAmounts();
  const own = useOwnPage();
  const { currency, months } = trend;
  const chosen = (month: MonthlyTrend['months'][number]) => month.expense === null ? null : month.categories.find(([name]) => name === category)?.[1] ?? 0;
  const largest = Math.max(0, ...months.flatMap(month => category ? [chosen(month) ?? 0] : [month.income ?? 0, month.expense ?? 0]));
  const cell = (kind: 'income' | 'expense' | 'category', value: number | null) => {
    if (value === null) return <td data-trend={kind}><span className="cashflow-none">Terlalu besar</span></td>;
    if (value === 0 && !hidden) return <td data-trend={kind} data-amount={0}><span className="cashflow-none"><span aria-hidden="true">—</span><span className="screen-reader-only">{formatMoney(0, currency)}</span></span></td>;
    return <td data-trend={kind} data-amount={hidden ? undefined : value}><PrivateAmount value={value} currency={currency} />
      {!hidden && <span className="trend-track" aria-hidden="true"><span className={`trend-bar ${kind === 'income' ? 'income' : 'expense'}`} style={{ width: `${Math.max(2, value / largest * 100).toFixed(1)}%` }} /></span>}</td>;
  };
  const empty = months.every(month => month.income === 0 && month.expense === 0);
  const tooLarge = months.some(month => category ? month.expense === null : month.income === null || month.expense === null);
  return <>
    {empty ? <p className="field-help" data-testid="trend-empty">Belum ada pemasukan atau pengeluaran terkonfirmasi dalam rentang ini.</p>
      : <>{!hidden && <MonthlyTrendChart trend={trend} category={category} />}<div className="trend-wrap"><table className="cashflow-table trend-table" data-testid="trend-table" data-category={category || undefined}>
        <thead><tr><th scope="col">Bulan</th>{category ? <th scope="col">Pengeluaran</th> : <><th scope="col">Pemasukan</th><th scope="col">Pengeluaran</th></>}</tr></thead>
        <tbody>{months.map(month => <tr key={month.month} data-month={month.month}>
          <th scope="row">{monthName.format(new Date(`${month.month}-01T12:00:00Z`))}{month.partial && <small className="trend-partial">sampai {formatDate(month.through)}</small>}</th>
          {category ? cell('category', chosen(month)) : <>{cell('income', month.income)}{cell('expense', month.expense)}</>}
        </tr>)}</tbody>
      </table></div></>}
    <HowCounted>{own && !category && <p>Garis di bawah grafik adalah selisihnya. Di atas garis putus-putus berarti pemasukan lebih besar.</p>}<p className="field-help trend-caption">{category ? `Hanya pengeluaran “${category}” yang terkonfirmasi di rekening dan e-wallet ${currency}.` : `Hanya yang terkonfirmasi di rekening dan e-wallet ${currency}, tanpa pindah uang antar dompetmu.`} Catatan “Perlu dicek” belum ikut.{!empty && !hidden && (category ? ' Panjang batang dibandingkan dengan bulan terbesar kategori ini.' : ' Panjang batang dibandingkan dengan angka terbesar di tabel ini.')}{tooLarge && ' “Terlalu besar” berarti jumlah bulan itu melampaui batas hitung aplikasi.'}{trend.undatedPostings > 0 && ` ${trend.undatedPostings} catatan tanpa tanggal tidak masuk bulan mana pun.`}</p></HowCounted>
  </>;
}

/** The table plus, when anything was spent in the window, a choice of one category to follow instead of the totals. */
export function MonthlyTrendView({ trend, category, onCategory }: { trend: MonthlyTrend; category: string; onCategory: (category: string) => void }) {
  // A category that left the window (other currency, new month) falls back to the totals.
  const active = trend.categories.includes(category) ? category : '';
  const own = useOwnPage();
  return <>
    {trend.categories.length > 0 && <label className="field trend-category"><span className="field-label">Kategori</span>
      <select className="select-input" aria-label="Kategori tren" value={active} onChange={event => onCategory(event.target.value)}>
        <option value="">{own ? 'Semua' : 'Semua pemasukan dan pengeluaran'}</option>
        {trend.categories.map(name => <option key={name} value={name}>{name}</option>)}
      </select></label>}
    <MonthlyTrendTable trend={trend} category={active || undefined} />
  </>;
}

function TrendBody({ data, currency, today, range, onRange }: Props & { range: TrendRange; onRange: (range: TrendRange) => void }) {
  const [category, setCategory] = useState('');
  // MW-324a: transactions left out of the report are left out of the trend too.
  const excluded = useReportExclusions().exclusions ?? undefined;
  const result = useMemo(() => {
    try {
      const span = trendRangeSpan(range, data, currency, today);
      return { trend: buildMonthlyTrend(data, { currency, today, months: span.months, excluded }), capped: span.capped };
    } catch (error) { return { error: error instanceof Error ? error.message : 'Tren belum dapat dihitung.' }; }
  }, [data, currency, today, range, excluded]);
  return <>
    <label className="field trend-range"><span className="field-label">Rentang</span>
      <select className="select-input" aria-label="Rentang tren" value={range} onChange={event => onRange(event.target.value as TrendRange)}>
        {TREND_RANGES.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
      </select></label>
    {result.trend ? <>
      <MonthlyTrendView trend={result.trend} category={category} onCategory={setCategory} />
      {result.capped && <p className="field-help" data-testid="trend-capped">Tren menampilkan paling lama 2 tahun terakhir.</p>}
    </> : <p className="notice warning" role="alert">{result.error}</p>}
  </>;
}

/** Folded until asked for: the monthly totals are only worked out while the panel is open. MW-201a: the range is remembered on this device. */
export default function MonthlyTrendPanel(props: Props) {
  const [open, setOpen] = useFold();
  const [range, setRange] = useState<TrendRange>(() => readTrendRange(trendStorage()));
  const controls = useId();
  const pick = (next: TrendRange) => {
    setRange(next);
    writeTrendRange(trendStorage(), next);
  };
  const title = range === 'all' ? 'Tren semua catatan' : `Tren ${trendRangeLabel(range)}`;
  return <section className="panel monthly-trend">
    <FoldHeader mark="trend" title={title} description={`Pemasukan dan pengeluaran per bulan · semua rekening ${props.currency}`}
      open={open} controls={controls} onToggle={() => setOpen(value => !value)} />
    <div id={controls} hidden={!open}>{open && <TrendBody {...props} range={range} onRange={pick} />}</div>
  </section>;
}
