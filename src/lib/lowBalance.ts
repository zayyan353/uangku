import { addMonths, installmentDueOn, type Debt } from './debts';
import { currentCurrencyBalances, isValidDate, type Currency } from './finance';
import { detectRecurring } from './recurringDetection';
import { goalPlan, type SavingsGoal } from './savingsGoals';
import type { SourceDocument } from './sourceModel';
import type { MonthlyRoutine } from './transactionTemplates';
import type { PostingContext } from './transferPostings';

/**
 * MW-340a (idea 108) “Titik saldo terendah ke depan”: the balance of one currency's bank and e-wallet accounts day by
 * day for the next 3 to 12 months, from what is already known to come: the routines in “Rutin bulan ini”, the
 * installments in “Utang dan cicilan”, the monthly deposits of “Target tabungan” and the patterns guessed from the
 * history, as in the month-end estimate. The day the balance is thinnest is marked.
 *
 * Example: 5.000 today, rent 3.000 on the 1st, salary 4.000 on the 25th: the thinnest day is the 1st at 2.000,
 * unless an installment of 2.500 on the 20th takes it to -500 first.
 *
 * Only a reading; nothing is recorded or stored. One-off spending, fees and rows that wait for a check are not
 * part of it, so the real balance is usually lower.
 */

export const LOW_POINT_MONTHS = [3, 6, 12] as const;
export type LowPointMonths = typeof LOW_POINT_MONTHS[number];

type PathSource = 'routine' | 'debt' | 'goal' | 'pattern';
interface PathEvent {
  date: string;
  source: PathSource;
  /** A routine's, debt's or goal's name; a pattern's merchant key. */
  name: string;
  /** Change to the balance in minor units: positive for income, negative for spending or money set aside. */
  signed: number;
}
interface PathPoint { date: string; balance: number }
export interface BalancePath {
  from: string;
  /** Last day of the last month read. */
  to: string;
  /** Today's balance; null when it can't be determined, and then no point or low is given. */
  start: number | null;
  /** The balance at the end of each day that something changes, after today's balance; earliest first. */
  points: PathPoint[];
  /** The thinnest end of day, today included; the earliest on a tie. */
  lowest: PathPoint | null;
  events: PathEvent[];
  /** How many routines, debts, goals and patterns gave at least one event. */
  counts: Record<PathSource, number>;
}

const DAY_MS = 86_400_000;
const addDays = (date: string, days: number): string => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
const lastDay = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
const onDay = (month: string, day: number) => `${month}-${String(Math.min(day, lastDay(month))).padStart(2, '0')}`;

/** The balance path from `today` to the end of the month `months` months later. */
export function balancePath(data: SourceDocument, currency: Currency, today: string, months: LowPointMonths, plans: {
  routines?: readonly MonthlyRoutine[]; debts?: readonly Debt[]; goals?: readonly SavingsGoal[]; context?: PostingContext;
} = {}): BalancePath {
  if (!isValidDate(today)) throw new RangeError('Tanggal acuan perkiraan saldo tidak valid.');
  if (!(LOW_POINT_MONTHS as readonly number[]).includes(months)) throw new RangeError('Rentang perkiraan harus 3, 6, atau 12 bulan.');
  const thisMonth = today.slice(0, 7), lastMonth = addMonths(thisMonth, months);
  const to = onDay(lastMonth, 31);
  const wallets = new Set(data.state.wallets.filter(wallet => wallet.currency === currency && wallet.kind !== 'cash').map(wallet => wallet.id));
  const events: PathEvent[] = [];
  const counts: Record<PathSource, number> = { routine: 0, debt: 0, goal: 0, pattern: 0 };
  const add = (event: PathEvent) => { if (event.date <= to) events.push({ ...event, date: event.date < today ? today : event.date }); };

  // Routines: this month's unless already recorded (a late one still has to go, so it counts today), then every month after until it ends.
  const routineKeys = new Set<string>();
  for (const { template, recorded } of plans.routines ?? []) {
    if (template.currency !== currency || template.amount === undefined || template.type === 'transfer' || template.dueDay === undefined || !wallets.has(template.walletId)) continue;
    routineKeys.add(`${template.walletId}|${template.type}|${template.amount}`);
    const signed = template.type === 'income' ? template.amount : -template.amount;
    let any = false;
    for (let month = thisMonth; month <= lastMonth && (template.endMonth === undefined || month <= template.endMonth); month = addMonths(month, 1)) {
      if (month === thisMonth && recorded) continue;
      add({ date: onDay(month, template.dueDay), source: 'routine', name: template.name, signed });
      any = true;
    }
    if (any) counts.routine += 1;
  }
  // Installments not yet marked paid, late ones counted today.
  const installments = new Set<number>();
  for (const debt of plans.debts ?? []) {
    if (debt.currency !== currency || debt.paid >= debt.total) continue;
    installments.add(debt.installment);
    let any = false;
    for (let index = debt.paid; index < debt.total; index += 1) {
      const dueOn = installmentDueOn(debt, index);
      if (dueOn > to) break;
      add({ date: dueOn, source: 'debt', name: debt.name, signed: -debt.installment });
      any = true;
    }
    if (any) counts.debt += 1;
  }
  // Savings goals: what is still open this month today, then the monthly pace on the 1st of each month until the goal's month.
  for (const goal of plans.goals ?? []) {
    if (goal.currency !== currency) continue;
    const plan = goalPlan(goal, today);
    if (plan.remaining <= 0) continue;
    let left = plan.remaining, any = false;
    const lastGoalMonth = goal.dueOn.slice(0, 7);
    if (plan.thisMonth > 0) { add({ date: today, source: 'goal', name: goal.name, signed: -plan.thisMonth }); left -= plan.thisMonth; any = true; }
    for (let month = addMonths(thisMonth, 1); left > 0 && month <= lastMonth && month <= lastGoalMonth; month = addMonths(month, 1)) {
      if (month < goal.startMonth) continue;
      const amount = Math.min(plan.perMonth, left);
      add({ date: `${month}-01`, source: 'goal', name: goal.name, signed: -amount });
      left -= amount;
      any = true;
    }
    if (any) counts.goal += 1;
  }
  // Patterns guessed from the history, unless a routine or an installment with the same amount already stands for them.
  for (const pattern of detectRecurring(data, { today })) {
    if (!wallets.has(pattern.walletId)) continue;
    if (routineKeys.has(`${pattern.walletId}|${pattern.type}|${pattern.amount}`) || (pattern.type === 'expense' && installments.has(pattern.amount))) continue;
    const signed = pattern.type === 'income' ? pattern.amount : -pattern.amount;
    // A monthly bill already late is not guessed further, as in the month-end estimate: it may have stopped.
    if (pattern.cadence !== 'weekly' && pattern.nextDate < today) continue;
    const day = Number(pattern.nextDate.slice(8, 10));
    let any = false;
    for (let step = 0, date = pattern.nextDate; date <= to; step += 1) {
      // A late weekly occurrence is not counted; the next one is.
      if (date >= today) { add({ date, source: 'pattern', name: pattern.merchant, signed }); any = true; }
      date = pattern.cadence === 'weekly' ? addDays(date, 7) : onDay(addMonths(pattern.nextDate.slice(0, 7), step + 1), day);
    }
    if (any) counts.pattern += 1;
  }
  events.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

  const start = currentCurrencyBalances(data.state, today, plans.context).get(currency) ?? null;
  if (start === null) return { from: today, to, start, points: [], lowest: null, events, counts };
  const points: PathPoint[] = [];
  let balance = start;
  for (const event of events) {
    balance += event.signed;
    if (!Number.isSafeInteger(balance)) throw new RangeError('Perkiraan saldo melewati batas nominal aman.');
    const last = points[points.length - 1];
    if (last?.date === event.date) last.balance = balance;
    else points.push({ date: event.date, balance });
  }
  // The end of today is today's balance after anything counted today.
  let lowest: PathPoint = points[0]?.date === today ? points[0] : { date: today, balance: start };
  for (const point of points) if (point.balance < lowest.balance) lowest = point;
  return { from: today, to, start, points, lowest, events, counts };
}
