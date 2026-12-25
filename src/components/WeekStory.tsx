import { useDeferredValue, useMemo, useRef, useState, type ReactNode } from 'react';
import { allowanceBetween } from '../lib/dailyAllowance';
import { formatMoney, type Currency } from '../lib/finance';
import type { ReceiptSplits } from '../lib/receiptSplits';
import type { ReportExclusions } from '../lib/reportExclusions';
import type { SourceDocument } from '../lib/sourceModel';
import { figureSize } from '../lib/todayFigure';
import type { PostingContext } from '../lib/transferPostings';
import { addDays } from '../lib/upcoming';
import { weeklyRecap, weekRange, weekStart } from '../lib/weeklyRecap';
import { dayOfWeek, firstWeekday, type FirstWeekday } from '../lib/weekStart';
import { useWeekStart } from '../hooks/useWeekStart';
import Modal from './Modal';
import { maskedMoney, PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';

interface Props {
  data: SourceDocument; currency: Currency; today: string; postings?: PostingContext;
  totalLimit?: number; categoryLimits?: Readonly<Record<string, number>>;
  splits?: ReceiptSplits; excluded?: ReportExclusions;
}
interface Page { key: string; top: string; big: string; end?: ReactNode }

/** The first days of a new week, when last week's recap is news. After that it is one line. */
const FRESH_DAYS = 3;
/** How far a finger travels sideways before it turns the page, as in the yearly recap. */
const SWIPE = 45;

/**
 * MW-368: last week as a short story, one figure per page: what went out, the usual place, and the days within a day's
 * share. Everything is read from the ledger when it is opened; a page with nothing to say is left out. The full recap
 * with its bars stays on Rencana.
 */
export default function WeekStory(props: Props) {
  const { data, currency, today } = props;
  const first = firstWeekday(useWeekStart().setting);
  const [open, setOpen] = useState(false);
  const start = addDays(weekStart(today, first), -7), end = addDays(start, 6);
  const spent = useMemo(() => {
    const wallets = new Set(data.state.wallets.filter(wallet => wallet.kind !== 'cash' && wallet.currency === currency).map(wallet => wallet.id));
    return data.state.entries.some(entry => entry.type === 'expense' && entry.date >= start && entry.date <= end && wallets.has(entry.walletId));
  }, [data, currency, start, end]);
  if (!spent) return null;
  const fresh = dayOfWeek(today, first) < FRESH_DAYS;
  return <>
    {fresh ? <button type="button" className="week-story-open" data-testid="week-story-open" onClick={() => setOpen(true)}><span>Minggu lalu sudah bisa dibuka</span><span className="week-story-pill">Buka</span></button>
      : <button type="button" className="text-link week-story-link" data-testid="week-story-open" onClick={() => setOpen(true)}>Lihat rekap minggu lalu</button>}
    {open && <StoryDialog {...props} first={first} onClose={() => setOpen(false)} />}
  </>;
}

function StoryDialog({ data, currency, today, postings, totalLimit, categoryLimits, splits, excluded, first, onClose }: Props & { first: FirstWeekday; onClose: () => void }) {
  const { hidden } = usePrivacyAmounts();
  const read = useMemo(() => {
    try { return { week: weeklyRecap(data, currency, today, postings, splits, excluded, first).at(-2)! }; }
    catch (error) { return { problem: error instanceof Error ? error.message : 'Rekap mingguan belum dapat dihitung.' }; }
  }, [data, currency, today, postings, splits, excluded, first]);
  const { week, problem } = read;
  // Judging the days of a long ledger takes a moment, so the first page is shown before it.
  const opened = useDeferredValue(true, false);
  const allowance = useMemo(() => {
    if (!opened || !week) return null;
    try { return allowanceBetween(data, { currency, today, totalLimit, categoryLimits, splits, excluded }, week.start, week.end); }
    catch { return { within: 0, judged: 0 }; }
  }, [opened, week, data, currency, today, totalLimit, categoryLimits, splits, excluded]);
  const [index, setIndex] = useState(0);
  const drag = useRef<{ x: number; y: number } | null>(null);
  if (!week) return <Modal title="Rekap minggu lalu" onClose={onClose}><div className="modal-body"><p className="notice warning" role="alert">{problem}</p></div></Modal>;

  const money = (value: number) => hidden ? maskedMoney(currency) : formatMoney(value, currency);
  const less = week.previous - week.total;
  const pages: Page[] = [{
    key: 'total', top: 'Minggu lalu kamu keluar', big: money(week.total),
    end: week.previous > 0 && (less === 0 ? 'Sama dengan minggu sebelumnya.'
      : <>{less > 0 ? 'Lebih hemat dari minggu sebelumnya:' : 'Lebih banyak dari minggu sebelumnya:'} <PrivateAmount value={Math.abs(less)} currency={currency} /></>),
  }];
  if (week.frequent) pages.push({
    key: 'place', top: 'Paling sering ke', big: hidden ? 'Satu tempat' : week.frequent.name,
    end: <>{week.frequent.count} kali, rata-rata <PrivateAmount value={Math.round(week.frequent.amount / week.frequent.count)} currency={currency} /></>,
  });
  else if (week.biggest) pages.push({
    key: 'biggest', top: 'Belanja paling besar', big: hidden || !week.biggest.note ? week.biggest.category : week.biggest.note,
    end: <PrivateAmount value={week.biggest.amount} currency={currency} />,
  });
  if (allowance && allowance.within > 0) pages.push({ key: 'days', top: 'Di bawah jatah', big: `${allowance.within} hari`, end: `Dari ${allowance.judged} hari minggu lalu.` });
  const count = pages.length + (allowance ? 0 : 1), at = Math.min(index, pages.length - 1), page = pages[at], last = at === count - 1;
  const move = (step: number) => setIndex(Math.max(0, Math.min(pages.length - 1, at + step)));

  return <Modal title="Rekap minggu lalu" subtitle={weekRange(week)} onClose={onClose}>
    <div className="week-story" data-testid="week-story" data-page={page.key} data-pages={allowance ? count : undefined}
      onKeyDown={event => { if (event.key === 'ArrowRight') move(1); else if (event.key === 'ArrowLeft') move(-1); }}
      onPointerDown={event => { if (event.isPrimary && event.button === 0) drag.current = { x: event.clientX, y: event.clientY }; }}
      onPointerCancel={() => { drag.current = null; }}
      onPointerUp={event => {
        const from = drag.current;
        drag.current = null;
        if (!from || !event.isPrimary) return;
        const dx = event.clientX - from.x;
        if (Math.abs(dx) >= SWIPE && Math.abs(dx) > Math.abs(event.clientY - from.y)) move(dx < 0 ? 1 : -1);
      }}>
      <div className="week-story-steps" aria-hidden="true">{Array.from({ length: count }, (_, step) => <span key={step} className={step <= at ? 'is-seen' : undefined} />)}</div>
      <div className="week-story-page" key={page.key} aria-live="polite">
        <p>{page.top}</p>
        <p className="week-story-big" data-size={figureSize(page.big)} data-testid="week-story-big"><span>{page.big}</span></p>
        {page.end && <p data-testid="week-story-end">{page.end}</p>}
      </div>
      <button type="button" className="week-story-next" data-autofocus="" onClick={() => last ? onClose() : move(1)}>{last ? 'Selesai' : 'Lanjut'}</button>
    </div>
  </Modal>;
}
