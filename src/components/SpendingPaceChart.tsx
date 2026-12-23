import { formatDate, formatMoney, type Currency } from '../lib/finance';
import { currencyScale } from '../lib/currencyCatalog';
import type { SpendingPace } from '../lib/spendingPace';
import { usePrivacyAmounts } from './PrivacyAmounts';

const CHART_W = 320, CHART_H = 100;

/** A calendar month starts on the 1st; a pay period (MW-189b) starts on payday. */
function calendarMonth(pace: SpendingPace): boolean { return pace.start.endsWith('-01'); }

/** Day `index` (1 is the first day) as "tanggal 12" in a calendar month, or as its date in a pay period. */
function dayText(pace: SpendingPace, index: number): string {
  if (calendarMonth(pace)) return `tanggal ${index}`;
  const day = new Date(`${pace.start}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + index - 1);
  return formatDate(day.toISOString().slice(0, 10));
}

/** Plain words for where spending stands against the even pace, with the amounts left out in privacy mode. */
export function paceText(pace: SpendingPace, currency: Currency, hidden: boolean): string {
  const until = pace.through === pace.days ? (calendarMonth(pace) ? 'sampai akhir bulan' : 'sampai akhir periode') : `sampai ${dayText(pace, pace.through)}`;
  // MW-297: the gap to the ideal line is an estimate, so it is shown in whole units (Rp 2.742, not Rp 2.741,94).
  const scale = currencyScale(currency);
  const amount = (value: number) => hidden ? '' : ` ${formatMoney(Math.round(value / scale) * scale || scale, currency)}`;
  if (pace.status === 'ahead') return `Lebih cepat dari laju anggaran:${amount(pace.difference)} di atas garis ideal ${until}.`;
  if (pace.status === 'behind') return `Di bawah laju anggaran:${amount(-pace.difference)} lebih hemat dari garis ideal ${until}.`;
  return `Sesuai laju anggaran ${until}.`;
}

/**
 * MW-186a: a dashed line for the even pace from nothing to the overall limit, and a solid line for
 * what was really spent, day by day. In privacy mode only the sentence is shown, without amounts.
 */
/**
 * MW-186b: with `category`, the same lines against that category's own budget, drawn smaller under its row.
 */
export default function SpendingPaceChart({ pace, currency, category }: { pace: SpendingPace; currency: Currency; category?: string }) {
  const { hidden } = usePrivacyAmounts();
  const top = Math.max(pace.limit, pace.spent);
  const x = (day: number) => (day / pace.days * CHART_W).toFixed(1);
  const y = (amount: number) => (CHART_H - amount / top * CHART_H).toFixed(1);
  const actual = [`0,${CHART_H}`, ...pace.cumulative.map((amount, index) => `${x(index + 1)},${y(amount)}`)].join(' ');
  const target = category ? `anggaran ${category}` : 'batas seluruh pengeluaran';
  return <div className={`spending-pace pace-${pace.status}${category ? ' pace-category' : ''}`} data-testid={category ? 'category-pace' : 'spending-pace'}
    data-category={category} data-status={pace.status} data-through={pace.through}>
    {!hidden && <figure className="fi-chart pace-chart">
      <svg viewBox={`0 0 ${CHART_W} ${CHART_H}`} preserveAspectRatio="none" role="img"
        aria-label={`Laju belanja${category ? ` ${category}` : ''}: garis putus-putus laju ideal sampai ${target}, garis penuh pengeluaran sebenarnya sampai ${dayText(pace, pace.through)}.`}>
        <line className="fi-chart-spending" x1={0} y1={CHART_H} x2={CHART_W} y2={y(pace.limit)} vectorEffect="non-scaling-stroke" />
        <polyline className="fi-chart-income" fill="none" points={actual} vectorEffect="non-scaling-stroke" />
      </svg>
      {!category && <figcaption className="fi-chart-axis"><span>{calendarMonth(pace) ? 'Tanggal 1' : formatDate(pace.start)}</span><span>{calendarMonth(pace) ? `Tanggal ${pace.days}` : formatDate(pace.end)}</span></figcaption>}
    </figure>}
    {/* MW-319: say which line is which; the small charts under category rows share the overall chart's key. */}
    {!hidden && !category && <p className="pace-legend" aria-hidden="true"><span className="pace-key actual" />Pengeluaran sebenarnya<span className="pace-key ideal" />Laju ideal sampai batas</p>}
    <span className="category-budget-note" data-testid={category ? 'category-pace-text' : 'spending-pace-text'}>{paceText(pace, currency, hidden)}</span>
  </div>;
}
