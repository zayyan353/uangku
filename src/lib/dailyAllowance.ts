import { buildCashflowReport } from './cashflowReport';
import { currencyScale } from './currencyCatalog';
import { isValidDate, type Currency } from './finance';
import { previousMonth } from './historyView';
import { detectRecurring } from './recurringDetection';
import type { ReceiptSplits } from './receiptSplits';
import type { ReportExclusions } from './reportExclusions';
import type { SourceDocument } from './sourceModel';
import { dayOfWeek, type FirstWeekday } from './weekStart';

/**
 * MW-363 “Jatah harian”: which finished days of a month stayed within a day's share of the budget, for the highlighted
 * calendar on “Hari ini”. Only a reading of the ledger and the budgets; nothing is stored. The rule is the owner's
 * (25 December 2026) and is written down in docs/tampilan-baru.md.
 */

/** Full months before this one read for the average when there is no budget. */
const HISTORY_MONTHS = 3;
/** Fewer days of history than this say too little about a normal day, so no day is judged. */
const HISTORY_MIN_DAYS = 14;

/**
 * - `within`: finished, and spending was at or under the allowance;
 * - `over`: finished, and spending was above it;
 * - `unjudged`: finished, but there is no allowance to hold it against;
 * - `today`, `ahead`: not finished yet;
 * - `before`: earlier than the first record in this currency.
 */
export type AllowanceState = 'within' | 'over' | 'unjudged' | 'today' | 'ahead' | 'before';
export interface AllowanceDay {
  date: string;
  spent: number;
  /** MW-366: what else went out that day: monthly bills, and with category limits the spending they do not cover. */
  outside: number;
  state: AllowanceState;
}
export interface DailyAllowance {
  /** What one day may cost, in minor units and rounded down to a whole unit; null when there is nothing to base it on. */
  perDay: number | null;
  /** `total`: the limit on all spending; `categories`: the category limits together; `history`: the average of earlier months. */
  source: 'total' | 'categories' | 'history' | null;
  days: AllowanceDay[];
  within: number;
  /** Finished days held against the allowance. */
  judged: number;
}

export interface DailyAllowanceQuery {
  currency: Currency;
  /** YYYY-MM. */
  month: string;
  today: string;
  /** The limit on all spending of the month, in minor units. */
  totalLimit?: number;
  categoryLimits?: Readonly<Record<string, number>>;
  splits?: ReceiptSplits;
  excluded?: ReportExclusions;
}

const daysIn = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
const dayOf = (month: string, day: number) => `${month}-${String(day).padStart(2, '0')}`;

export function dailyAllowance(data: SourceDocument, query: DailyAllowanceQuery): DailyAllowance {
  const { currency, month, today, totalLimit, categoryLimits = {}, splits, excluded } = query;
  if (!isValidDate(today) || !/^\d{4}-\d{2}$/.test(month) || !isValidDate(`${month}-01`)) throw new RangeError('Bulan jatah harian tidak valid.');
  const length = daysIn(month), scale = currencyScale(currency);
  const wallets = new Set(data.state.wallets.filter(wallet => wallet.kind !== 'cash' && wallet.currency === currency).map(wallet => wallet.id));
  const entries = new Map(data.state.entries.filter(entry => wallets.has(entry.walletId)).map(entry => [entry.id, entry]));
  let first: string | null = null;
  for (const entry of entries.values()) if (isValidDate(entry.date) && (first === null || entry.date < first)) first = entry.date;

  // Monthly bills (rent, internet, subscriptions) are left out of the spending and of the allowance alike, so the day
  // the rent is paid is not over by definition. Weekly habits, such as groceries, stay ordinary spending.
  const bills = detectRecurring(data, { today }).filter(pattern => pattern.type === 'expense' && pattern.cadence === 'monthly' && wallets.has(pattern.walletId));
  const billIds = new Set(bills.flatMap(pattern => pattern.entryIds));
  const leftOut: ReportExclusions = new Set([...(excluded ?? []), ...billIds]);
  const spending = (at: string, without: ReportExclusions | undefined) => buildCashflowReport(data, { currency, month: at, today, period: 'month', splits, excluded: without });

  const budgeted = new Set(Object.keys(categoryLimits));
  const categorySum = Object.values(categoryLimits).reduce((sum, limit) => sum + limit, 0);
  /** What the month's bills take from the limit: paid ones at their real amount, one still to come at its usual amount. */
  const billsOf = (counts: (category: string) => boolean) => bills.reduce((sum, pattern) => {
    const paid = pattern.entryIds.flatMap(id => entries.get(id) ?? []);
    if (!counts(paid.reduce((newest, entry) => entry.date > newest.date ? entry : newest).category)) return sum;
    const now = paid.filter(entry => entry.date.startsWith(month));
    if (now.length) return sum + now.reduce((total, entry) => total + (excluded?.has(entry.id) ? 0 : entry.amount), 0);
    return pattern.nextDate.startsWith(month) ? sum + pattern.amount : sum;
  }, 0);

  let source: DailyAllowance['source'] = null, share = 0;
  if (totalLimit !== undefined) { share = (totalLimit - billsOf(() => true)) / length; source = 'total'; }
  else if (budgeted.size) { share = (categorySum - billsOf(name => budgeted.has(name))) / length; source = 'categories'; }
  // A limit that the bills use up says nothing about a day, so earlier months decide instead.
  if (source === null || share < scale) {
    source = null;
    let total = 0, covered = 0;
    for (let at = previousMonth(month), read = 0; at && first !== null && read < HISTORY_MONTHS && at >= first.slice(0, 7); at = previousMonth(at), read++) {
      total += spending(at, leftOut).categoryExpenseTotal;
      // The month of the first record counts from that record on, so a book started on the 20th is not read as thrifty.
      covered += daysIn(at) - (at === first.slice(0, 7) ? Number(first.slice(8, 10)) - 1 : 0);
    }
    if (!Number.isSafeInteger(total)) throw new RangeError('Pengeluaran melewati batas nominal aman.');
    if (covered >= HISTORY_MIN_DAYS && total / covered >= scale) { share = total / covered; source = 'history'; }
  }
  const perDay = source === null ? null : Math.floor(share / scale) * scale;

  const byDay = new Map<string, number>(), allByDay = new Map<string, number>();
  if (month <= today.slice(0, 7)) {
    const report = spending(month, leftOut);
    // Against category limits only the spending those limits cover is counted: like against like.
    const rows: Array<[string, number]> = source === 'categories'
      ? report.categoryExpenseByDay.filter(([name]) => budgeted.has(name)).map(([, date, amount]) => [date, amount]) : report.expenseByDay;
    for (const [date, amount] of rows) byDay.set(date, (byDay.get(date) ?? 0) + amount);
    for (const [date, amount] of spending(month, excluded).expenseByDay) allByDay.set(date, amount);
  }
  const days = Array.from({ length }, (_, index): AllowanceDay => {
    const date = dayOf(month, index + 1), spent = byDay.get(date) ?? 0;
    const state: AllowanceState = date > today ? 'ahead' : date === today ? 'today' : first === null || date < first ? 'before'
      : perDay === null ? 'unjudged' : spent <= perDay ? 'within' : 'over';
    return { date, spent, outside: Math.max(0, (allByDay.get(date) ?? 0) - spent), state };
  });
  const within = days.filter(day => day.state === 'within').length;
  return { perDay, source, days, within, judged: within + days.filter(day => day.state === 'over').length };
}

/** MW-366: whether the highlighter stroke of each day runs on from the day before and into the day after, within a week row. */
export function strokeJoins(days: readonly Pick<AllowanceDay, 'date' | 'state'>[], first: FirstWeekday): { before: boolean; after: boolean }[] {
  const marked = (index: number) => days[index]?.state === 'within';
  return days.map(({ date }, index) => {
    const column = dayOfWeek(date, first);
    return { before: marked(index) && column > 0 && marked(index - 1), after: marked(index) && column < 6 && marked(index + 1) };
  });
}

/** The days of a month before the ledger has been read: nothing is judged yet, so nothing is marked. */
export function plainMonth(today: string): AllowanceDay[] {
  const month = today.slice(0, 7);
  return Array.from({ length: daysIn(month) }, (_, index): AllowanceDay => {
    const date = dayOf(month, index + 1);
    return { date, spent: 0, outside: 0, state: date > today ? 'ahead' : date === today ? 'today' : 'unjudged' };
  });
}

/** MW-368: how many finished days from `start` to `end` (at most a week, so at most two months) stayed within the allowance. */
export function allowanceBetween(data: SourceDocument, query: Omit<DailyAllowanceQuery, 'month'>, start: string, end: string): { within: number; judged: number } {
  const months = [...new Set([start.slice(0, 7), end.slice(0, 7)])];
  const states = months.flatMap(month => dailyAllowance(data, { ...query, month }).days).filter(day => day.date >= start && day.date <= end).map(day => day.state);
  const within = states.filter(state => state === 'within').length;
  return { within, judged: within + states.filter(state => state === 'over').length };
}
