import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { maskedMoney, PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import { FoldHeader } from './CashflowOverview';
import HowCounted from './HowCounted';
import PlanHero from './PlanHero';
import { formatDate, formatMoney, type Currency, type Entry } from '../lib/finance';
import { buildSpendingCalendar, spendingCalendarYears, spendingPattern, summarizeSpendingCalendar, type CalendarDay, type SpendingPatternRow } from '../lib/spendingCalendar';
import type { SourceDocument } from '../lib/sourceModel';
import { useReportExclusions } from '../hooks/useReportExclusions';
import { dateLocale } from '../lib/language';
import { useFold, useOwnPage } from '../hooks/useFold';

interface Props { data: SourceDocument; currency: Currency; today: string; onOpenMonth: (month: string) => void }
interface GridProps extends Props { year?: number }
const weekdays = new Intl.DateTimeFormat(dateLocale(), { weekday: 'short', timeZone: 'UTC' });
const months = new Intl.DateTimeFormat(dateLocale(), { month: 'short', timeZone: 'UTC' });

function DayDetails({ day, entries, currency, onOpenMonth }: {
  day: CalendarDay; entries: Map<string, Entry>; currency: Currency; onOpenMonth: Props['onOpenMonth'];
}) {
  const { hidden } = usePrivacyAmounts();
  const [limit, setLimit] = useState(10);
  const title = `Pengeluaran ${formatDate(day.date)}`;
  return <section className="spending-details" aria-label={title}>
    <h3>{title} · <PrivateAmount value={day.total} currency={currency} /></h3>
    {day.entryIds.length ? <ul>{day.entryIds.slice(0, limit).map(id => {
      const entry = entries.get(id)!;
      const fee = entry.fee ?? 0;
      const amount = (entry.type === 'transfer' ? 0n : BigInt(entry.amount)) + BigInt(fee);
      const typeLabel = entry.type === 'transfer' ? 'Transfer' : 'Pengeluaran';
      return <li key={id}><span>{hidden ? typeLabel : entry.note || typeLabel}<small>
        {entry.type === 'transfer' ? 'Biaya transfer' : entry.category || 'Belum dikategorikan'}
        {entry.type === 'expense' && fee > 0 && <> · termasuk biaya <PrivateAmount value={fee} currency={currency} /></>}
      </small></span><strong><PrivateAmount value={amount} currency={currency} /></strong></li>;
    })}</ul> : <p>Tidak ada pengeluaran tercatat.</p>}
    {limit < day.entryIds.length && <button type="button" className="text-link" onClick={() => setLimit(limit + 10)}>Tampilkan lebih banyak</button>}
    <button type="button" className="text-link" onClick={() => onOpenMonth(day.date.slice(0, 7))}>Lihat bulan ini di Transaksi</button>
  </section>;
}

/** MW-211a: average spending per weekday and per part of the month, over the same 53 weeks. */
function SpendingPatternView({ days, currency }: { days: readonly CalendarDay[]; currency: Currency }) {
  const { hidden } = usePrivacyAmounts();
  const pattern = useMemo(() => spendingPattern(days), [days]);
  if (!pattern.topWeekday) return null;
  const bars = (rows: SpendingPatternRow[], label: string, testId: string) => {
    const peak = Math.max(...rows.map(row => row.average), 1);
    return <ul className="spending-pattern-list" aria-label={label} data-testid={testId}>{rows.map(row =>
      <li key={row.key} data-average={hidden ? undefined : row.average}>
        <span className="spending-pattern-label">{row.label}</span>
        {!hidden && <span className="spending-pattern-bar" aria-hidden="true"><span style={{ width: `${Math.round(row.average / peak * 100)}%` }} /></span>}
        <span className="spending-pattern-value">{hidden ? maskedMoney(currency) : formatMoney(row.average, currency)}</span>
      </li>)}</ul>;
  };
  return <section className="spending-pattern" aria-label="Pola pengeluaran" data-testid="spending-pattern">
    <h3>Paling boros di hari {pattern.topWeekday.label}</h3>
    <HowCounted><p className="field-help">Rata-rata pengeluaran per hari di rentang kalender ini. Jam belanja tidak tercatat, jadi polanya dihitung per hari.</p></HowCounted>
    <div className="spending-pattern-grid">
      <div><h4>Per hari dalam seminggu</h4>{bars(pattern.weekdays, 'Rata-rata per hari dalam seminggu', 'spending-weekday-pattern')}</div>
      <div><h4>Per bagian bulan</h4>{bars(pattern.monthParts, 'Rata-rata per bagian bulan', 'spending-month-pattern')}</div>
    </div>
  </section>;
}

function CalendarGrid({ data, currency, today, onOpenMonth, year }: GridProps) {
  const own = useOwnPage();
  const { hidden } = usePrivacyAmounts();
  const excluded = useReportExclusions().exclusions ?? undefined;
  const model = useMemo(() => {
    try {
      const days = buildSpendingCalendar(data, currency, today, year, excluded);
      return { days, entries: new Map(data.state.entries.map(entry => [entry.id, entry])) };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Pengeluaran harian belum dapat dihitung.' };
    }
  }, [data, currency, today, year, excluded]);
  const labels = useMemo(() => model.days?.map(day =>
    `${formatDate(day.date)}: ${hidden ? maskedMoney(currency) : formatMoney(day.total, currency)}`) ?? [], [model.days, hidden, currency]);
  const scroll = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState((model.days?.length ?? 1) - 1);
  const [selected, setSelected] = useState<number | null>(null);
  useLayoutEffect(() => { if (scroll.current) scroll.current.scrollLeft = scroll.current.scrollWidth; }, [today]);
  if (!model.days) return <p className="notice warning" role="alert">{model.error}</p>;
  const { days, entries } = model;
  function move(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const offsets: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7, Home: -index, End: days.length - 1 - index };
    const offset = offsets[event.key];
    if (offset === undefined) return;
    event.preventDefault();
    const next = Math.max(0, Math.min(days.length - 1, index + offset));
    (grid.current?.children[next] as HTMLButtonElement | undefined)?.focus();
  }
  const weeks = days.filter((_, i) => i % 7 === 0);
  const summary = summarizeSpendingCalendar(days);
  // MW-398b: on a page of its own the picked day opens right under the grid, not below the averages.
  const details = selected !== null && <DayDetails key={days[selected].date} day={days[selected]} entries={entries} currency={currency} onOpenMonth={onOpenMonth} />;
  return <>
    {own ? <><PlanHero label={year ? `Keluar di ${year}` : 'Keluar 53 minggu terakhir'} testId="spending-calendar-summary" amount={summary.total} value={<PrivateAmount value={summary.total} currency={currency} />}
      note={`${summary.spendingDays} hari ada pengeluaran, ${summary.quietDays} hari tidak`} />
      {summary.busiest && <dl className="forecast-steps"><div><dt>{`Paling besar ${formatDate(summary.busiest.date)}`}</dt><dd><PrivateAmount value={summary.busiest.total} currency={currency} /></dd></div></dl>}</>
    : <p className="spending-summary" data-testid="spending-calendar-summary" data-days={summary.spendingDays} data-quiet={summary.quietDays}
      data-total={hidden ? undefined : summary.total}>
      Total <PrivateAmount value={summary.total} currency={currency} /> · {summary.spendingDays} hari ada pengeluaran · {summary.quietDays} hari tanpa pengeluaran
      {summary.busiest && <> · terbesar {formatDate(summary.busiest.date)}{!hidden && <> (<PrivateAmount value={summary.busiest.total} currency={currency} />)</>}</>}
    </p>}
    <div className="spending-track">
      <div className="spending-weekdays" aria-hidden="true">{days.slice(0, 7).map(day => <span key={day.date}>{weekdays.format(new Date(day.date))}</span>)}</div>
      <div className="spending-scroll" ref={scroll} tabIndex={-1}>
        <div className="spending-months" aria-hidden="true">{weeks.map((day, i) =>
          <span key={day.date}>{(!i || weeks[i - 1].date.slice(0, 7) !== day.date.slice(0, 7)) && months.format(new Date(day.date))}</span>)}</div>
        <div className="spending-grid" ref={grid} role="group" aria-label="Pengeluaran per hari">
          {days.map((day, i) => <button key={day.date} type="button" className="spending-day"
            data-level={hidden ? 0 : day.level} title={labels[i]} aria-label={labels[i]} aria-pressed={selected === i}
            tabIndex={i === active ? 0 : -1} onFocus={() => setActive(i)} onKeyDown={event => move(event, i)}
            onClick={() => { setActive(i); setSelected(i); }} />)}
        </div>
      </div>
    </div>
    {own ? <p className="field-help spending-caption">{!hidden && 'Hijau lebih gelap berarti pengeluaran lebih besar. '}Pilih hari untuk melihat transaksi.</p>
      : <p className="field-help spending-caption">{formatDate(days[0].date)} – {formatDate(days[days.length - 1].date)} · {!hidden && 'Hijau lebih gelap berarti pengeluaran lebih besar. '}Pilih hari untuk melihat transaksi.</p>}
    {own && details}
    <SpendingPatternView days={days} currency={currency} />
    {!own && details}
  </>;
}

function CalendarBody(props: Props) {
  const years = useMemo(() => spendingCalendarYears(props.data, props.currency, props.today), [props.data, props.currency, props.today]);
  const [range, setRange] = useState('recent');
  const year = range === 'recent' ? undefined : Number(range);
  return <>
    <label className="field spending-range"><span className="field-label">Rentang kalender</span>
      <select className="select-input" aria-label="Rentang kalender" value={range} onChange={event => setRange(event.target.value)}>
        <option value="recent">53 minggu terakhir</option>
        {years.map(value => <option key={value} value={value}>Tahun {value}</option>)}
      </select></label>
    <CalendarGrid key={range} {...props} year={year} />
  </>;
}

export default function SpendingCalendar(props: Props) {
  const [open, setOpen] = useFold();
  const controls = useId();
  return <section className="panel spending-calendar">
    <FoldHeader mark="calendar" title="Kalender pengeluaran" description={`53 minggu · semua rekening ${props.currency}`}
      open={open} controls={controls} onToggle={() => setOpen(value => !value)} />
    <div id={controls} hidden={!open}>{open && <CalendarBody key={`${props.currency}-${props.today}`} {...props} />}</div>
  </section>;
}
