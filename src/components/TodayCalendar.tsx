import { useDeferredValue, useId, useMemo, useState } from 'react';
import { dailyAllowance, plainMonth, strokeJoins, type AllowanceState } from '../lib/dailyAllowance';
import { formatDate, type Currency } from '../lib/finance';
import type { ReceiptSplits } from '../lib/receiptSplits';
import type { ReportExclusions } from '../lib/reportExclusions';
import type { SourceDocument } from '../lib/sourceModel';
import { longDay } from '../lib/todayFigure';
import { dayOfWeek, firstWeekday, type FirstWeekday } from '../lib/weekStart';
import { useWeekStart } from '../hooks/useWeekStart';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';

interface Props {
  data: SourceDocument; currency: Currency; today: string;
  totalLimit?: number; categoryLimits?: Readonly<Record<string, number>>;
  splits?: ReceiptSplits; excluded?: ReportExclusions;
}

const WEEKDAYS: Record<FirstWeekday, readonly string[]> = {
  senin: ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'],
  sabtu: ['Sab', 'Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum'],
  minggu: ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'],
};
const STATE_WORDS: Record<AllowanceState, string> = {
  within: 'di bawah jatah', over: 'lewat jatah', unjudged: 'belum dinilai', today: 'hari ini', ahead: 'belum lewat', before: 'belum ada catatan',
};

/**
 * MW-366: this month on “Hari ini”, with a highlighter stroke over every finished day that stayed within a day's share.
 * A day over its share stays plain. Read-only. Reading a long ledger takes a moment, so the dates are painted first and
 * the strokes follow (`useDeferredValue`).
 */
export default function TodayCalendar({ data, currency, today, totalLimit, categoryLimits, splits, excluded }: Props) {
  const { hidden } = usePrivacyAmounts();
  const first = firstWeekday(useWeekStart().setting);
  const captionId = useId();
  const [picked, setPicked] = useState<string | null>(null);
  const wanted = useMemo(() => ({ data, currency, today, totalLimit, categoryLimits, splits, excluded }), [data, currency, today, totalLimit, categoryLimits, splits, excluded]);
  const query = useDeferredValue(wanted, null);
  const read = useMemo(() => {
    if (!query) return {};
    try { return { result: dailyAllowance(query.data, { ...query, month: query.today.slice(0, 7) }) }; }
    catch (error) { return { problem: error instanceof Error ? error.message : 'Kalender bulan ini belum dapat dihitung.' }; }
  }, [query]);
  const { result, problem } = read;
  const days = useMemo(() => result?.days ?? plainMonth(today), [result, today]);
  const joins = useMemo(() => strokeJoins(days, first), [days, first]);
  // The stroke of the last finished day is drawn on opening the page; the others are already there.
  const newest = days[days.findIndex(day => day.state === 'today') - 1]?.date;
  const shown = days.find(day => day.date === picked && day.state !== 'ahead' && day.state !== 'before');

  return <section className="today-calendar" aria-label="Kalender bulan ini" data-testid="today-calendar" data-ready={result ? 'true' : undefined}
    data-source={result?.source ?? undefined} data-within={result?.within} data-judged={result?.judged}>
    <div className="today-weekdays" aria-hidden="true">{WEEKDAYS[first].map(name => <span key={name}>{name}</span>)}</div>
    <ol className="today-days">
      {days.map(({ date, state }, index) => {
        const number = Number(date.slice(8)), label = `${formatDate(date)}: ${STATE_WORDS[state]}`;
        const names = ['today-day', `is-${state}`, joins[index].before && 'joins-before', joins[index].after && 'joins-after',
          state === 'within' && date === newest && 'is-new', index === 0 && `starts-${dayOfWeek(date, first) + 1}`].filter(Boolean).join(' ');
        return <li key={date} className={names} data-state={state}>
          {state === 'ahead' || state === 'before' ? <span className="today-day-number">{number}</span>
            : <button type="button" className="today-day-number" aria-label={label} aria-pressed={shown?.date === date} aria-controls={captionId}
              onClick={() => setPicked(value => value === date ? null : date)}>{number}</button>}
        </li>;
      })}
    </ol>
    {problem ? <p className="notice warning" role="alert">{problem}</p> : <div className="today-caption" id={captionId} aria-live="polite" data-testid="today-caption">
      {shown && result ? <>
        <p className="today-caption-main">{longDay(shown.date)}</p>
        <p className="today-caption-more" data-spent={hidden ? undefined : shown.spent}>
          <span>Keluar <PrivateAmount value={shown.spent} currency={currency} /></span>
          {shown.outside > 0 && <span>Di luar jatah <PrivateAmount value={shown.outside} currency={currency} /></span>}
        </p>
      </> : result && result.perDay === null ? <p className="today-caption-more">Stabilo muncul kalau ada anggaran atau catatan bulan lalu.</p>
        : result && result.perDay !== null ? <>
          <p className="today-caption-main">{result.judged ? `${result.within} dari ${result.judged} hari di bawah jatah` : 'Hari ini dinilai besok.'}</p>
          <p className="today-caption-more" data-per-day={hidden ? undefined : result.perDay}><span>Jatah rata-rata sehari <PrivateAmount value={result.perDay} currency={currency} /></span></p>
        </> : null}
    </div>}
  </section>;
}
