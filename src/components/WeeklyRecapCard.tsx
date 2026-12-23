import { useMemo, useState } from 'react';
import { maskedMoney, PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import { useReportExclusions } from '../hooks/useReportExclusions';
import { formatDate, formatMoney, type Currency } from '../lib/finance';
import type { SourceDocument } from '../lib/sourceModel';
import type { PostingContext } from '../lib/transferPostings';
import { weeklyRecap, type RecapWeek } from '../lib/weeklyRecap';
import { useReceiptSplits } from '../hooks/useReceiptSplits';
import { useWeekStart } from '../hooks/useWeekStart';
import { firstWeekday, weekdayNames } from '../lib/weekStart';
import { dateLocale } from '../lib/language';

interface Props { data: SourceDocument; currency: Currency; today: string; postings?: PostingContext }

const short = new Intl.DateTimeFormat(dateLocale(), { day: 'numeric', month: 'short', timeZone: 'UTC' });
const percent = new Intl.NumberFormat('id-ID', { style: 'percent', maximumFractionDigits: 0 });

/** “7–13 Des 2026”, or “28 Des 2026–3 Jan 2027” across a year. */
function weekRange(week: RecapWeek): string {
  const end = formatDate(week.end);
  if (week.start.slice(0, 4) !== week.end.slice(0, 4)) return `${formatDate(week.start)}–${end}`;
  if (week.start.slice(0, 7) !== week.end.slice(0, 7)) return `${short.format(new Date(week.start))}–${end}`;
  return `${Number(week.start.slice(8))}–${end}`;
}

const monthShort = new Intl.DateTimeFormat(dateLocale(), { month: 'short', timeZone: 'UTC' });

/** MW-263: the week's first day, with the month under it only where a month starts, so narrow columns stay apart. */
function WeekLabel({ start, newMonth }: { start: string; newMonth: boolean }) {
  return <span className="recap-week-label">{Number(start.slice(8))}{newMonth && <small>{monthShort.format(new Date(start))}</small>}</span>;
}

/** The only inline style: a bar's height, which comes from the amounts. */
function Bar({ ratio }: { ratio: number }) {
  return <span className="recap-bar" aria-hidden="true"><span className="recap-bar-fill" style={{ height: `${Math.round(Math.max(0, Math.min(1, ratio)) * 100)}%` }} /></span>;
}

function changeText(week: RecapWeek): string {
  const before = week.current ? 'minggu lalu sampai hari yang sama' : 'minggu sebelumnya';
  if (week.total === 0 && week.previous === 0) return week.current ? 'Belum ada pengeluaran minggu ini.' : 'Tidak ada pengeluaran minggu itu.';
  if (week.previous === 0) return `Tidak ada pengeluaran di ${before}.`;
  const change = (week.total - week.previous) / week.previous;
  if (Math.abs(change) < 0.005) return `Sama dengan ${before}.`;
  return `${change > 0 ? 'Naik' : 'Turun'} ${percent.format(Math.abs(change))} dari ${before}.`;
}

/**
 * MW-204a “Rekap mingguan”: the last 12 weeks as bars to pick from, and for the picked week its spending per day,
 * the change against the week before, the top categories, the biggest purchase and the most frequent place.
 */
export default function WeeklyRecapCard({ data, currency, today, postings }: Props) {
  const { hidden } = usePrivacyAmounts();
  // MW-253: receipt split lines count under their own categories, as on the main report.
  const splits = useReceiptSplits().setting ?? undefined;
  const excluded = useReportExclusions().exclusions ?? undefined;
  // MW-344b: the week starts on the day picked on “Anggaran mingguan”, Monday by default.
  const first = firstWeekday(useWeekStart().setting);
  const model = useMemo(() => {
    try { return { weeks: weeklyRecap(data, currency, today, postings, splits, excluded, first) }; }
    catch (error) { return { error: error instanceof Error ? error.message : 'Rekap mingguan belum dapat dihitung.' }; }
  }, [data, currency, today, postings, splits, excluded, first]);
  const [picked, setPicked] = useState<string | null>(null);
  return <section className="panel weekly-recap" aria-labelledby="weekly-recap-title" data-testid="weekly-recap">
    <h2 className="stat-label" id="weekly-recap-title">Rekap mingguan · {currency}</h2>
    {!model.weeks ? <p className="notice warning" role="alert">{model.error}</p>
      // MW-277: twelve empty bars and seven empty days say nothing a sentence can't.
      : model.weeks.every(week => week.total === 0) ? <p className="stat-foot" data-testid="weekly-recap-empty">Belum ada pengeluaran {currency} dalam 12 minggu terakhir. Batang tiap minggu muncul setelah ada pengeluaran yang dicatat.</p>
      : <RecapBody weeks={model.weeks} currency={currency} hidden={hidden} picked={picked} onPick={setPicked} longDays={weekdayNames(first)} />}
  </section>;
}

function RecapBody({ weeks, currency, hidden, picked, onPick, longDays }: {
  weeks: RecapWeek[]; currency: Currency; hidden: boolean; picked: string | null; onPick: (start: string) => void; longDays: string[];
}) {
  const dayNames = longDays.map(name => name.slice(0, 3));
  const week = weeks.find(item => item.start === picked) ?? weeks[weeks.length - 1];
  const most = Math.max(1, ...weeks.map(item => item.total));
  const dayMost = Math.max(1, ...week.days);
  const money = (value: number) => hidden ? maskedMoney(currency) : formatMoney(value, currency);
  const amount = (value: number) => hidden ? undefined : value;
  return <div className="recap-body">
    <div className="recap-weeks" role="group" aria-label="Pilih minggu">
      {weeks.map((item, index) => <button key={item.start} type="button" className="recap-week" aria-pressed={item.start === week.start}
        aria-label={`${item.current ? 'Minggu ini' : `Minggu ${weekRange(item)}`}: ${money(item.total)}`} data-testid="recap-week" data-start={item.start}
        data-total={amount(item.total)} onClick={() => onPick(item.start)}>
        <Bar ratio={item.total / most} />
        <WeekLabel start={item.start} newMonth={index === 0 || weeks[index - 1].start.slice(0, 7) !== item.start.slice(0, 7)} />
      </button>)}
    </div>
    <h3 className="forecast-heading" data-testid="recap-range">{week.current ? `Minggu ini, ${weekRange(week)}` : weekRange(week)}</h3>
    <p className="recap-total"><strong data-testid="recap-total" data-amount={amount(week.total)}><PrivateAmount value={week.total} currency={currency} /></strong>
      <span className="stat-foot" data-testid="recap-change">{changeText(week)}{week.previous > 0 && <> Sebelumnya <PrivateAmount value={week.previous} currency={currency} />.</>}</span></p>
    <ul className="recap-days" aria-label="Pengeluaran per hari">
      {week.days.map((value, index) => {
        const future = index >= week.elapsed;
        return <li key={index} className={future ? 'recap-future' : undefined} data-testid="recap-day" data-amount={future ? undefined : amount(value)}
          aria-label={`${longDays[index]}: ${future ? 'belum lewat' : money(value)}`}>
          <Bar ratio={future ? 0 : value / dayMost} />
          <span className="recap-day-name" aria-hidden="true">{dayNames[index]}</span>
        </li>;
      })}
    </ul>
    {week.categories.length > 0 && <>
      <h3 className="forecast-heading">Kategori teratas</h3>
      <ol className="recap-list">{week.categories.map(item => <li key={item.category} data-testid="recap-category" data-amount={amount(item.amount)}>
        <span>{item.category}</span><span><PrivateAmount value={item.amount} currency={currency} /></span></li>)}</ol>
    </>}
    {(week.biggest || week.frequent) && <dl className="forecast-steps recap-facts">
      {week.biggest && <div data-testid="recap-biggest" data-amount={amount(week.biggest.amount)}><dt>Belanja paling besar</dt>
        <dd>{hidden || !week.biggest.note ? week.biggest.category : week.biggest.note} · {formatDate(week.biggest.date)} · <PrivateAmount value={week.biggest.amount} currency={currency} /></dd></div>}
      {week.frequent && <div data-testid="recap-frequent" data-count={week.frequent.count}><dt>Tempat paling sering</dt>
        <dd>{hidden ? 'Satu tempat' : week.frequent.name} · {week.frequent.count} kali · <PrivateAmount value={week.frequent.amount} currency={currency} /></dd></div>}
    </dl>}
  </div>;
}
