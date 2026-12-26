import { useId, useMemo, useState } from 'react';
import { FoldHeader } from './CashflowOverview';
import { useReportExclusions } from '../hooks/useReportExclusions';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import { balanceForecast, DAILY_SPENDING_DAYS, type BalanceForecast } from '../lib/balanceForecast';
import { formatDate, type Currency } from '../lib/finance';
import { monthLabel } from '../lib/historyView';
import { PROJECTION_MONTHS, yearEndProjection, type YearEndProjection } from '../lib/yearEndProjection';
import type { SourceDocument } from '../lib/sourceModel';
import type { MonthlyRoutine } from '../lib/transactionTemplates';
import type { PostingContext } from '../lib/transferPostings';
import { useDebts } from '../hooks/useDebts';
import { currencyScale } from '../lib/currencyCatalog';
import { estimatedPay, formatWork, monthMinutes, type WorkHours } from '../lib/workHours';
import { useWorkHours } from '../hooks/useWorkHours';
import LowBalanceView from './LowBalanceView';
import HowCounted from './HowCounted';
import PlanHero from './PlanHero';
import { useFold, useOwnPage } from '../hooks/useFold';

interface Props { data: SourceDocument; currency: Currency; today: string; postings?: PostingContext; routines?: readonly MonthlyRoutine[] }

/** MW-199b: this month's estimated pay from “Harga dalam jam kerja”, offered as planned income. */
export interface PlannedPay { amount: number; minutes: number; included: boolean; onInclude: (value: boolean) => void }

/** Pay for the hours logged this month, when the wage is in this currency and any hours are logged. */
export function plannedPayAmount(work: WorkHours | null, currency: Currency, today: string): { amount: number; minutes: number } | null {
  if (!work || work.currency !== currency) return null;
  const minutes = monthMinutes(work, today.slice(0, 7));
  if (minutes <= 0) return null;
  try { return { amount: estimatedPay(work.wage, minutes), minutes }; } catch { return null; }
}

/** Read-only estimate with the patterns that feed it. Nothing here records or changes an entry. */
export function BalanceForecastView({ forecast, currency, today, pay }: { forecast: BalanceForecast; currency: Currency; today: string; pay?: PlannedPay | null }) {
  const { hidden } = usePrivacyAmounts();
  const shown = (value: number) => hidden ? undefined : value;
  const { balance, items, overdue, merged } = forecast;
  const payId = useId();
  const added = pay?.included ? pay.amount : 0;
  // MW-396: on a page of its own the figure leads, and a line with nothing in it is left out.
  const own = useOwnPage();
  const total = forecast.forecast === null || !Number.isSafeInteger(forecast.forecast + added) ? null : forecast.forecast + added;
  return <>
    {own ? <PlanHero label={`Kira-kira saldo ${formatDate(forecast.monthEnd)}`} testId="forecast-total" amount={total ?? undefined} value={total === null ? 'Belum dapat diperkirakan' : <PrivateAmount value={total} currency={currency} />} />
    : <p className="forecast-total" data-testid="forecast-total" data-amount={total === null ? undefined : shown(total)}>
      <span className="forecast-total-label"><span className="forecast-badge">Perkiraan</span> Saldo {formatDate(forecast.monthEnd)}</span>
      <strong>{total === null ? 'Belum dapat diperkirakan' : <PrivateAmount value={total} currency={currency} />}</strong>
    </p>}
    <dl className="forecast-steps">
      <div><dt>{own ? 'Saldo hari ini' : `Saldo hari ini · ${formatDate(today)}`}</dt><dd data-testid="forecast-balance" data-amount={balance === null ? undefined : shown(balance)}>{balance === null ? 'Belum dapat dipastikan' : <PrivateAmount value={balance} currency={currency} />}</dd></div>
      {(!own || forecast.income > 0) && <div><dt>{own ? '+ Pemasukan yang ditunggu' : '+ Pemasukan rutin yang ditunggu'}</dt><dd data-testid="forecast-income" data-amount={shown(forecast.income)}><PrivateAmount value={forecast.income} currency={currency} /></dd></div>}
      {(!own || forecast.expense > 0) && <div><dt>{own ? '− Tagihan dan cicilan' : '− Pengeluaran rutin dan cicilan yang ditunggu'}</dt><dd data-testid="forecast-expense" data-amount={shown(forecast.expense)}><PrivateAmount value={forecast.expense} currency={currency} /></dd></div>}
      {pay?.included && <div><dt><span className="forecast-badge">Rencana</span> + Perkiraan gaji · {formatWork(pay.minutes)} bulan ini</dt><dd data-testid="forecast-pay" data-amount={shown(pay.amount)}><PrivateAmount value={pay.amount} currency={currency} /></dd></div>}
    </dl>
    {pay && <div className="forecast-pay-option">
      <label className="checkbox-row"><input type="checkbox" data-testid="forecast-pay-toggle" checked={pay.included} aria-describedby={payId} onChange={event => pay.onInclude(event.target.checked)} />
        <span>Hitung perkiraan gaji dari “Harga dalam jam kerja” sebagai pemasukan rencana</span></label>
      <p className="field-help" id={payId}>Upah per jam × jam yang sudah dicatat bulan ini. Jangan dicentang bila gajinya sudah muncul di daftar pola rutin di bawah, supaya tidak terhitung dua kali. Centangnya tidak disimpan dan tidak membuat catatan apa pun.</p>
    </div>}
    {balance === null && <p className="notice warning" role="status">Saldo hari ini belum dapat dipastikan, jadi perkiraannya belum bisa dihitung. Lihat “Saldo per mata uang” untuk penyebabnya.</p>}
    {(!own || items.length > 0) && <h3 className="forecast-heading">Yang ikut dihitung</h3>}
    {items.length === 0
      ? <p className="field-help" data-testid="forecast-empty">{own ? 'Sampai akhir bulan tidak ada tagihan atau pemasukan yang ditunggu.' : 'Tidak ada rutin, cicilan, atau pola rutin yang ditunggu dari hari ini sampai akhir bulan, jadi perkiraannya sama dengan saldo hari ini.'}</p>
      : <ul className="recurring-list" data-testid="forecast-list">{items.map(({ pattern, plan, walletName, date, signed }) =>
        <li key={pattern ? `${pattern.entryIds[0]}-${date}` : `${plan?.kind}-${plan?.name}-${plan?.installment ?? ''}-${date}`} className="recurring-row forecast-row"
          data-type={signed < 0 ? 'expense' : 'income'} data-date={date} data-source={plan?.kind ?? 'pattern'}>
          <div className="recurring-main">
            <strong className="recurring-name">{pattern ? pattern.merchant : plan?.name}</strong>
            <span className="recurring-amount" data-amount={shown(signed)}>{signed < 0 ? '− ' : '+ '}{pattern && !pattern.amountExact ? 'sekitar ' : ''}<PrivateAmount value={Math.abs(signed)} currency={currency} /></span>
          </div>
          <p className="recurring-meta">{own ? `${plan?.kind === 'debt' ? `Cicilan ke-${plan.installment}, ` : ''}${plan?.overdue ? 'lewat' : 'sekitar'} ${formatDate(date)}` : pattern
            ? <>{pattern.type === 'income' ? 'Pemasukan' : 'Pengeluaran'} {pattern.cadence === 'weekly' ? 'tiap minggu' : 'tiap bulan'} · {walletName} · perkiraan {pattern.dateExact ? '' : 'sekitar '}{formatDate(date)}</>
            : plan?.kind === 'debt'
              ? <>Cicilan ke-{plan.installment} dari “Utang dan cicilan” · {plan.overdue ? `lewat ${formatDate(date)}, belum ditandai dibayar` : `jatuh tempo ${formatDate(date)}`}</>
              : <>{signed < 0 ? 'Pengeluaran' : 'Pemasukan'} dari “Rutin bulan ini” · {walletName} · {plan?.overdue ? `lewat ${formatDate(date)}, belum dicatat` : `jatuh tempo ${formatDate(date)}`}</>}</p>
        </li>)}</ul>}
    {overdue > 0 && <p className="field-help forecast-overdue" data-testid="forecast-overdue">{overdue} pola rutin sudah lewat tanggal biasanya dan belum tercatat. Yang sudah lewat tidak ikut dihitung; lihat “Kelihatannya rutin”.</p>}
    {merged > 0 && <p className="field-help" data-testid="forecast-merged">{merged} pola dari riwayat nominalnya sama dengan rutin atau cicilan di atas, jadi dihitung sekali saja.</p>}
    <HowCounted><p className="field-help recurring-caption forecast-caption">Ini perkiraan, bukan saldo bank: saldo rekening dan e-wallet {currency} hari ini, ditambah pemasukan dan dikurangi pengeluaran dari “Rutin bulan ini” yang belum dicatat, cicilan di “Utang dan cicilan” yang belum ditandai dibayar, dan pola rutin yang ditebak dari riwayat dan belum lewat tanggalnya bulan ini. Belanja lain, biaya admin, dan catatan “Perlu dicek” tidak ikut. Hanya untuk dibaca; tidak ada catatan yang dibuat atau diubah.</p></HowCounted>
    <DailySpendingView forecast={forecast} currency={currency} />
  </>;
}

/** MW-157d: a statistical guess, shown apart so that the estimate above stays what the history shows. */
function DailySpendingView({ forecast, currency }: { forecast: BalanceForecast; currency: Currency }) {
  const { hidden } = usePrivacyAmounts();
  const shown = (value: number) => hidden ? undefined : value;
  const { daily } = forecast;
  const own = useOwnPage();
  return <div className="forecast-daily" data-testid="forecast-daily">
    <h3 className="forecast-heading"><span className="forecast-badge">Tebakan</span> {own ? 'Kalau belanja seperti biasa' : 'Pengeluaran harian biasa'}</h3>
    {daily === null
      ? <p className="field-help" data-testid="forecast-daily-none">Riwayat rekening dan e-wallet {currency} belum sampai {DAILY_SPENDING_DAYS} hari, jadi pengeluaran harian biasa belum ditebak.</p>
      : <>
        <dl className="forecast-steps">
          <div><dt>− Sekitar <PrivateAmount value={daily.perDay} currency={currency} /> per hari × {daily.days} hari lagi</dt><dd data-testid="forecast-daily-total" data-amount={shown(daily.total)}><PrivateAmount value={daily.total} currency={currency} /></dd></div>
          <div><dt>{own ? `Saldo ${formatDate(forecast.monthEnd)}` : `Saldo ${formatDate(forecast.monthEnd)} bila ini ikut dihitung`}</dt><dd data-testid="forecast-daily-balance" data-amount={daily.forecast === null ? undefined : shown(daily.forecast)}>{daily.forecast === null ? 'Belum dapat diperkirakan' : <PrivateAmount value={daily.forecast} currency={currency} />}</dd></div>
        </dl>
        <HowCounted><p className="field-help forecast-daily-caption">Tebakan statistik, terpisah dari perkiraan di atas: nilai tengah (median) pengeluaran yang tidak rutin per hari selama {DAILY_SPENDING_DAYS} hari terakhir ({formatDate(daily.from)}–{formatDate(daily.to)}); hari tanpa pengeluaran dihitung nol. Belanja sebulan ini bisa jauh lebih besar atau lebih kecil.</p></HowCounted>
      </>}
  </div>;
}

/** MW-212a: a straight line from today's balance with the average of the last finished months. */
export function YearEndView({ projection, currency, yearsAhead, onYears }: { projection: YearEndProjection; currency: Currency; yearsAhead: 0 | 1; onYears: (value: 0 | 1) => void }) {
  const { hidden } = usePrivacyAmounts();
  const shown = (value: number) => hidden ? undefined : value;
  const { balance, months, target } = projection;
  // MW-298: a straight-line guess months ahead is shown in whole units; cents would claim a precision it lacks.
  const scale = currencyScale(currency);
  const whole = (value: number | null) => value === null ? null : Math.round(value / scale) * scale;
  const averageNet = whole(projection.averageNet);
  // Today's balance stays exact; only what the line adds on top of it is rounded.
  const added = averageNet === null ? null : whole(averageNet * projection.monthsLeft);
  const projected = projection.projected === null || balance === null || added === null || !Number.isSafeInteger(balance + added) ? null : balance + added;
  const year = Number(target.slice(0, 4));
  const label = useId();
  return <div className="forecast-year" data-testid="year-end">
    <h3 className="forecast-heading"><span className="forecast-badge">Tebakan</span> Proyeksi saldo akhir tahun</h3>
    <label className="field-help forecast-year-pick" htmlFor={label}>Sampai
      <select id={label} className="field-input" aria-label="Proyeksi sampai" value={yearsAhead} onChange={event => onYears(event.target.value === '1' ? 1 : 0)}>
        <option value={0}>Akhir tahun ini ({year - yearsAhead})</option>
        <option value={1}>Akhir tahun depan ({year - yearsAhead + 1})</option>
      </select>
    </label>
    {averageNet === null
      ? <p className="field-help" data-testid="year-end-none">Belum ada bulan {currency} yang sudah selesai dengan pemasukan atau pengeluaran, jadi rata-rata per bulan belum bisa dihitung.</p>
      : <>
        <dl className="forecast-steps">
          <div><dt>Saldo hari ini</dt><dd data-testid="year-end-balance" data-amount={balance === null ? undefined : shown(balance)}>{balance === null ? 'Belum dapat dipastikan' : <PrivateAmount value={balance} currency={currency} />}</dd></div>
          <div><dt>{averageNet < 0 ? '−' : '+'} Rata-rata sisa per bulan × {projection.monthsLeft.toLocaleString('id-ID', { maximumFractionDigits: 1 })} bulan lagi</dt><dd data-testid="year-end-average" data-amount={shown(averageNet)}><PrivateAmount value={Math.abs(averageNet)} currency={currency} /> per bulan</dd></div>
          <div><dt>Saldo {formatDate(target)}</dt><dd data-testid="year-end-total" data-amount={projected === null ? undefined : shown(projected)}><strong>{projected === null ? 'Belum dapat diperkirakan' : <PrivateAmount value={projected} currency={currency} />}</strong></dd></div>
        </dl>
        <HowCounted><p className="field-help forecast-daily-caption">Garis lurus, bukan janji: rata-rata pemasukan dikurangi pengeluaran {months.length === 1 ? `bulan ${monthLabel(months[0])}` : `${months.length} bulan terakhir yang sudah selesai (${monthLabel(months[0])}–${monthLabel(months[months.length - 1])})`}, maksimal {PROJECTION_MONTHS} bulan, dianggap terus sama sampai {formatDate(target)}. Kenaikan gaji, cicilan baru, atau belanja besar sekali jalan bisa mengubahnya.</p></HowCounted>
      </>}
  </div>;
}

function ForecastBody({ data, currency, today, postings, routines }: Props) {
  const [yearsAhead, setYearsAhead] = useState<0 | 1>(0);
  const [withPay, setWithPay] = useState(false);
  const work = useWorkHours();
  const payAmount = data.demo ? null : plannedPayAmount(work.value, currency, today);
  const pay: PlannedPay | null = payAmount && { ...payAmount, included: withPay, onInclude: setWithPay };
  const debts = useDebts().debts;
  const result = useMemo(() => {
    const plans = data.demo ? {} : { routines, debts };
    try { return { forecast: balanceForecast(data, currency, today, postings, plans) }; }
    catch (error) { return { error: error instanceof Error ? error.message : 'Perkiraan saldo belum dapat dihitung.' }; }
  }, [data, currency, today, postings, routines, debts]);
  const excluded = useReportExclusions().exclusions ?? undefined;
  const projection = useMemo(() => {
    try { return yearEndProjection(data, currency, today, yearsAhead, postings, excluded); } catch { return null; }
  }, [data, currency, today, yearsAhead, postings, excluded]);
  return result.forecast ? <>
    <BalanceForecastView forecast={result.forecast} currency={currency} today={today} pay={pay} />
    {projection && <YearEndView projection={projection} currency={currency} yearsAhead={yearsAhead} onYears={setYearsAhead} />}
    <LowBalanceView data={data} currency={currency} today={today} postings={postings} routines={routines} />
  </> : <p className="notice warning" role="alert">{result.error}</p>;
}

/** Folded until asked for: the history is only searched while the card is open. */
export default function BalanceForecastCard(props: Props) {
  const [open, setOpen] = useFold();
  const controls = useId();
  return <section className="panel forecast-panel">
    <FoldHeader mark="forecast" title="Perkiraan saldo akhir bulan" description={`Saldo hari ini ditambah rutin, cicilan, dan pola rutin yang belum lewat, plus proyeksi akhir tahun dan titik saldo terendah · semua rekening ${props.currency}`}
      open={open} controls={controls} onToggle={() => setOpen(value => !value)} />
    <div id={controls} hidden={!open}>{open && <ForecastBody {...props} />}</div>
  </section>;
}
