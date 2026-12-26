import { useMemo, useState } from 'react';
import { formatDate, formatMoney, type Currency } from '../lib/finance';
import { buildMonthlyTrend } from '../lib/monthlyTrend';
import { SAVINGS_RATE_RANGES, savingsRates, type SavingsRateMonth, type SavingsRateRange } from '../lib/savingsRate';
import type { SourceDocument } from '../lib/sourceModel';
import { choiceStorage, readSavingsRateRange, writeSavingsRateRange } from '../lib/viewChoices';
import { usePrivacyAmounts } from './PrivacyAmounts';
import HowCounted from './HowCounted';
import PlanHero from './PlanHero';
import { useOwnPage } from '../hooks/useFold';
import { useReportExclusions } from '../hooks/useReportExclusions';
import { dateLocale } from '../lib/language';

const monthName = new Intl.DateTimeFormat(dateLocale(), { month: 'short', year: 'numeric', timeZone: 'UTC' });

/** The percent in words: kept, spent past income, or no income to measure against. */
export function rateText(month: Pick<SavingsRateMonth, 'rate' | 'income'>): string {
  if (month.rate === null) return month.income === null ? 'Belum terhitung' : 'Tanpa pemasukan';
  return month.rate < 0 ? `Minus ${-month.rate}%` : `${month.rate}%`;
}

/**
 * MW-219a "Rasio tabungan": the share of each month's confirmed income that was not spent, with the average of
 * the finished months. Uses the monthly trend's totals, so it agrees with "Tren bulanan". Percentages stay in
 * privacy mode; the amounts behind them do not. Read-only; the range is remembered on this device (MW-254).
 */
export default function SavingsRateCard({ data, currency, today }: { data: SourceDocument; currency: Currency; today: string }) {
  const { hidden } = usePrivacyAmounts();
  const [range, setRangeState] = useState<SavingsRateRange>(() => readSavingsRateRange(choiceStorage()));
  const setRange = (next: SavingsRateRange) => { setRangeState(next); writeSavingsRateRange(choiceStorage(), next); };
  // MW-324a: as in “Tren bulanan”, transactions left out of the report are not counted.
  const excluded = useReportExclusions().exclusions ?? undefined;
  const rates = useMemo(() => {
    try { return savingsRates(buildMonthlyTrend(data, { currency, today, months: range, excluded })); }
    catch { return null; }
  }, [data, currency, today, range, excluded]);
  // MW-398a: on a page of its own the average leads, above the choice of months.
  const own = useOwnPage(), average = rates?.average ?? null;
  return <section className="panel savings-rate-card" aria-labelledby="savings-rate-title" data-testid="savings-rate" data-range={range}>
    <h2 className="stat-label" id="savings-rate-title">Rasio tabungan</h2>
    {own && average !== null && <PlanHero label={average < 0 ? 'Keluar lebih banyak dari masuk' : 'Pemasukan yang tersisa'} testId="savings-rate-average" amount={average} value={`${Math.abs(average)}%`} note={`Rata-rata ${rates!.averageMonths} bulan penuh`} />}
    <div className="tab-group" role="group" aria-label="Rentang rasio tabungan">
      {SAVINGS_RATE_RANGES.map(months => <button key={months} type="button" className={range === months ? 'active' : ''} aria-pressed={range === months} onClick={() => setRange(months)}>{months} bulan</button>)}
    </div>
    {!rates ? <p className="stat-foot">Rasio tabungan belum bisa dihitung untuk mata uang ini.</p>
      // MW-277: months with nothing recorded at all would only repeat "Tanpa pemasukan".
      : rates.months.every(month => !month.income && !month.expense) ? <p className="stat-foot" data-testid="savings-rate-empty">Belum ada pemasukan atau pengeluaran {currency} dalam {range} bulan terakhir. Rasionya muncul setelah ada yang dicatat.</p> : <>
      {!(own && average !== null) && <p className="savings-rate-average" data-testid="savings-rate-average" data-average={rates.average ?? undefined} data-months={rates.averageMonths}>
        {rates.average === null ? 'Belum ada bulan penuh dengan pemasukan untuk dirata-rata.'
          : rates.average < 0 ? `Rata-rata ${rates.averageMonths} bulan penuh: pengeluaran ${-rates.average}% di atas pemasukan.`
          : `Rata-rata ${rates.averageMonths} bulan penuh: ${rates.average}% pemasukan tidak terpakai.`}
      </p>}
      <ol className="savings-rate-list" data-testid="savings-rate-list">
        {[...rates.months].reverse().map(month => {
          const width = month.rate === null ? 0 : Math.max(0, Math.min(100, month.rate));
          return <li key={month.month} className={`savings-rate-row${month.rate !== null && month.rate < 0 ? ' is-negative' : ''}`} data-testid="savings-rate-row" data-month={month.month} data-rate={month.rate ?? undefined}>
            <span className="savings-rate-month">{monthName.format(new Date(`${month.month}-01T12:00:00Z`))}{month.partial && <small> sampai {formatDate(today)}</small>}</span>
            <svg className="savings-rate-bar" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect className="savings-rate-track" width={100} height={6} /><rect className="savings-rate-fill" width={width} height={6} /></svg>
            <strong className={`savings-rate-value${month.rate === null ? ' is-empty' : ''}`}>{rateText(month)}</strong>
            {!hidden && <RateDetail month={month} currency={currency} />}
          </li>;
        })}
      </ol>
      <HowCounted><p className="stat-foot">Pemasukan dan pengeluaran terkonfirmasi, sama dengan Tren bulanan. Pindah antar dompet tidak dihitung.</p></HowCounted>
    </>}
  </section>;
}

/** The amounts behind a month's percent; MW-310 adds what went out in a month with spending and no income. */
function RateDetail({ month, currency }: { month: SavingsRateMonth; currency: Currency }) {
  if (month.income === 0 && month.expense) return <small className="savings-rate-detail">Keluar {formatMoney(month.expense, currency)} tanpa pemasukan</small>;
  if (month.saved === null || month.income === null || month.income <= 0) return null;
  return <small className="savings-rate-detail">{month.saved < 0 ? `Kurang ${formatMoney(-month.saved, currency)}` : `Sisa ${formatMoney(month.saved, currency)}`} dari pemasukan {formatMoney(month.income, currency)}</small>;
}
