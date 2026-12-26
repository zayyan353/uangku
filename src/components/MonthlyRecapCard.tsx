import { useMemo, useState } from 'react';
import { maskedMoney, PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import HowCounted from './HowCounted';
import PlanHero from './PlanHero';
import { useOwnPage } from '../hooks/useFold';
import { useReportExclusions } from '../hooks/useReportExclusions';
import { formatMoney, type Currency } from '../lib/finance';
import { monthLabel } from '../lib/historyView';
import { dateLocale } from '../lib/language';
import { buildMonthlyTrend } from '../lib/monthlyTrend';
import { monthlyRecaps, RECAP_MONTHS, type MonthRecap, type RecapChange } from '../lib/monthlyRecap';
import type { SourceDocument } from '../lib/sourceModel';

interface Props { data: SourceDocument; currency: Currency; today: string }

const percent = new Intl.NumberFormat('id-ID', { style: 'percent', maximumFractionDigits: 0 });
const monthOnly = (month: string) => new Intl.DateTimeFormat(dateLocale(), { month: 'long', timeZone: 'UTC' }).format(new Date(`${month}-01T12:00:00Z`));

/** “Naik 12% dari Oktober”, against the month before. */
function changeText(now: number, before: number, name: string): string {
  if (now === 0 && before === 0) return `Sama-sama kosong di ${name}.`;
  if (before === 0) return `${name} tidak ada.`;
  const change = (now - before) / before;
  if (Math.abs(change) < 0.005) return `Sama dengan ${name}.`;
  return `${change > 0 ? 'Naik' : 'Turun'} ${percent.format(Math.abs(change))} dari ${name}.`;
}

/**
 * MW-349a (idea 119) “Rekap bulanan”: for a finished month, income against spending, the largest spending
 * categories and what changed most since the month before. Only a reading; nothing is stored.
 */
export default function MonthlyRecapCard({ data, currency, today }: Props) {
  const { hidden } = usePrivacyAmounts();
  // As on the trend panel: transactions left out of the report stay out here too.
  const excluded = useReportExclusions().exclusions ?? undefined;
  const model = useMemo(() => {
    try {
      const recaps = monthlyRecaps(buildMonthlyTrend(data, { currency, today, months: RECAP_MONTHS + 2, excluded })).slice(0, RECAP_MONTHS);
      // Months before the first record are not offered.
      let last = recaps.length;
      while (last > 0 && recaps[last - 1].income === 0 && recaps[last - 1].expense === 0) last--;
      return { recaps: recaps.slice(0, last) };
    }
    catch (error) { return { error: error instanceof Error ? error.message : 'Rekap bulanan belum dapat dihitung.' }; }
  }, [data, currency, today, excluded]);
  const [picked, setPicked] = useState<string | null>(null);
  const recaps = model.recaps;
  return <section className="panel weekly-recap monthly-recap" aria-labelledby="monthly-recap-title" data-testid="monthly-recap">
    <h2 className="stat-label" id="monthly-recap-title">Rekap bulanan · {currency}</h2>
    {!recaps ? <p className="notice warning" role="alert">{model.error}</p>
      : !recaps.length
        ? <p className="stat-foot" data-testid="monthly-recap-empty">Rekap muncul setelah ada pemasukan atau pengeluaran {currency} yang terkonfirmasi dalam satu bulan penuh.</p>
        : <>
          <label className="field"><span className="field-label">Bulan</span>
            <select className="select-input" aria-label="Bulan rekap" value={(recaps.find(recap => recap.month === picked) ?? recaps[0]).month} onChange={event => setPicked(event.target.value)}>
              {recaps.map(recap => <option key={recap.month} value={recap.month}>{monthLabel(recap.month)}</option>)}
            </select></label>
          <RecapMonth recap={recaps.find(recap => recap.month === picked) ?? recaps[0]} currency={currency} hidden={hidden} />
        </>}
  </section>;
}

function RecapMonth({ recap, currency, hidden }: { recap: MonthRecap; currency: Currency; hidden: boolean }) {
  // MW-398b: on a page of its own what went out leads.
  const own = useOwnPage();
  const before = monthOnly(recap.previousMonth);
  const amount = (value: number) => hidden ? undefined : value;
  const signed = (value: number) => hidden ? maskedMoney(currency) : `${value > 0 ? '+' : value < 0 ? '−' : ''}${formatMoney(Math.abs(value), currency)}`;
  const net = recap.income - recap.expense, previousNet = recap.previousIncome - recap.previousExpense;
  if (recap.income === 0 && recap.expense === 0) return <p className="stat-foot" data-testid="monthly-recap-quiet">Tidak ada pemasukan atau pengeluaran terkonfirmasi di {monthLabel(recap.month)}.</p>;
  const change = (item: RecapChange, label: string, id: string) => <div data-testid={id} data-amount={amount(item.amount - item.previous)}><dt>{label}</dt>
    <dd>{item.name} · {signed(item.amount - item.previous)} <span className="stat-foot">{item.previous ? <>({before} <PrivateAmount value={item.previous} currency={currency} />)</> : `(tidak ada di ${before})`}</span></dd></div>;
  return <>
    {own ? <PlanHero label="Keluar" testId="monthly-recap-expense" amount={recap.expense} value={<PrivateAmount value={recap.expense} currency={currency} />} note={changeText(recap.expense, recap.previousExpense, before)} />
      : <h3 className="forecast-heading" data-testid="monthly-recap-month">{monthLabel(recap.month)}</h3>}
    <dl className="forecast-steps">
      <div data-testid="monthly-recap-income" data-amount={amount(recap.income)}><dt>Pemasukan</dt>
        <dd><PrivateAmount value={recap.income} currency={currency} /> <span className="stat-foot">{changeText(recap.income, recap.previousIncome, before)}</span></dd></div>
      {!own && <div data-testid="monthly-recap-expense" data-amount={amount(recap.expense)}><dt>Pengeluaran</dt>
        <dd><PrivateAmount value={recap.expense} currency={currency} /> <span className="stat-foot">{changeText(recap.expense, recap.previousExpense, before)}</span></dd></div>}
      <div data-testid="monthly-recap-net" data-amount={amount(net)}><dt>Selisih</dt>
        <dd>{signed(net)} <span className="stat-foot">{before}: {signed(previousNet)}</span></dd></div>
    </dl>
    {recap.categories.length > 0 && <>
      <h3 className="forecast-heading">Kategori paling boros</h3>
      <ol className="recap-list monthly-recap-list">{recap.categories.map(item => <li key={item.name} data-testid="monthly-recap-category" data-amount={amount(item.amount)}>
        <span className="recap-line"><span>{item.name}</span><span><PrivateAmount value={item.amount} currency={currency} /></span></span>
        <span className="stat-foot">{percent.format(item.share)} dari pengeluaran · {item.previous ? <>{before} <PrivateAmount value={item.previous} currency={currency} /></> : `tidak ada di ${before}`}</span>
      </li>)}</ol>
    </>}
    {(recap.rise || recap.fall) && <dl className="forecast-steps recap-facts">
      {recap.rise && change(recap.rise, 'Paling naik', 'monthly-recap-rise')}
      {recap.fall && change(recap.fall, 'Paling turun', 'monthly-recap-fall')}
    </dl>}
    <HowCounted><p className="field-help">Hanya yang terkonfirmasi di rekening dan e-wallet, tanpa pindah uang antar dompetmu, sama seperti ringkasan bulanan.</p></HowCounted>
  </>;
}
