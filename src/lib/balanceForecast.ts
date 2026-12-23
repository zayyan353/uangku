import { installmentDueOn, type Debt } from './debts';
import { currentCurrencyBalances, isValidDate, type Currency } from './finance';
import { detectRecurring, type RecurringPattern } from './recurringDetection';
import type { SourceDocument } from './sourceModel';
import type { MonthlyRoutine } from './transactionTemplates';
import type { PostingContext } from './transferPostings';

/** MW-298: something the person set up themselves, a routine in “Rutin bulan ini” or a debt installment. */
interface PlannedItem {
  kind: 'routine' | 'debt';
  name: string;
  /** Installment number (1 = the first) of a debt. */
  installment?: number;
  /** The due date already passed and it is still not recorded or paid; counted all the same. */
  overdue: boolean;
}

/** One expected occurrence of a recurring pattern between `today` and the end of its month. */
interface BalanceForecastItem {
  /** Set for a pattern guessed from the history; `plan` is set instead for what the person set up. */
  pattern?: RecurringPattern;
  plan?: PlannedItem;
  /** Empty for a debt, which belongs to no wallet. */
  walletName: string;
  /** Expected day, from `today` to the last day of the month; earlier for a late routine or installment. */
  date: string;
  /** Change to the balance in minor units: positive for income, negative for spending. */
  signed: number;
}
export interface BalanceForecast {
  /** Last day of the month of `today`. */
  monthEnd: string;
  /** Actual balance of the currency's bank and e-wallet accounts on `today`; `null` when it cannot be determined. */
  balance: number | null;
  /** Expected occurrences, earliest first. */
  items: BalanceForecastItem[];
  /** Sum of the expected income, and of the expected spending (both positive). */
  income: number;
  expense: number;
  /** `balance + income - expense`; `null` when the balance is unknown or the sum is not representable. */
  forecast: number | null;
  /** Patterns whose expected day already passed without a record. They are not counted. */
  overdue: number;
  /** MW-298: guessed patterns left out because a routine or an installment with the same amount stands for them. */
  merged: number;
  /** Statistical guess of ordinary spending for the rest of the month, kept apart from `forecast`. */
  daily: DailySpending | null;
}
/** MW-157d: median of the non-recurring spending per day over the last 90 days, times the days left. */
interface DailySpending {
  /** First and last day read: the 90 days before `today`. */
  from: string;
  to: string;
  /** Median of the 90 daily totals (days without spending count as zero); the lower one of the middle two. */
  perDay: number;
  /** Days after `today` up to the last day of the month. */
  days: number;
  /** `perDay * days`. */
  total: number;
  /** `forecast - total`; `null` when `forecast` is. */
  forecast: number | null;
}

export const DAILY_SPENDING_DAYS = 90;

const DAY_MS = 86_400_000;
const addDays = (date: string, days: number): string =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
function lastDayOfMonth(date: string): string {
  const year = Number(date.slice(0, 4)), month = Number(date.slice(5, 7));
  return `${date.slice(0, 8)}${String(new Date(Date.UTC(year, month, 0)).getUTCDate()).padStart(2, '0')}`;
}

/**
 * Read-only estimate of the month-end balance of one currency: the actual balance of its bank and e-wallet
 * accounts on `today`, plus every occurrence that the patterns of `detectRecurring` expect from `today` to
 * the last day of the month. A weekly pattern can contribute several times. An expected day that already
 * passed without a record is not counted; `overdue` says how many patterns that concerns. Fees, one-off
 * spending and rows that still wait for a check are not part of the estimate. MW-298: `plans` adds this
 * month's routines not yet recorded and installments not yet paid, late ones included, and a guessed
 * pattern with the same amount is then left out (`merged`).
 */
export function balanceForecast(data: SourceDocument, currency: Currency, today: string, context?: PostingContext,
  plans: { routines?: readonly MonthlyRoutine[]; debts?: readonly Debt[] } = {}): BalanceForecast {
  if (typeof today !== 'string' || !isValidDate(today)) throw new RangeError('Tanggal acuan perkiraan saldo tidak valid.');
  const monthEnd = lastDayOfMonth(today);
  const names = new Map(data.state.wallets
    .filter(wallet => wallet.currency === currency && wallet.kind !== 'cash')
    .map(wallet => [wallet.id, wallet.name]));
  if (!names.size) return { monthEnd, balance: 0, items: [], income: 0, expense: 0, forecast: 0, overdue: 0, merged: 0, daily: null };

  const items: BalanceForecastItem[] = [];
  // MW-298: routines and installments the person set up come first. A routine counts until it is recorded
  // through “Catat”, an installment until it is marked paid, late ones included: the money still has to go.
  const routineKeys = new Set<string>();
  for (const { template, dueOn, recorded, overdue } of plans.routines ?? []) {
    if (recorded || template.currency !== currency || template.amount === undefined || template.type === 'transfer') continue;
    const walletName = names.get(template.walletId);
    if (walletName === undefined || dueOn > monthEnd) continue;
    routineKeys.add(`${template.walletId}|${template.type}|${template.amount}`);
    items.push({ plan: { kind: 'routine', name: template.name, overdue }, walletName, date: dueOn,
      signed: template.type === 'income' ? template.amount : -template.amount });
  }
  const installments = new Set<number>();
  for (const debt of plans.debts ?? []) {
    if (debt.currency !== currency) continue;
    for (let index = debt.paid; index < debt.total; index += 1) {
      const dueOn = installmentDueOn(debt, index);
      if (dueOn > monthEnd) break;
      installments.add(debt.installment);
      items.push({ plan: { kind: 'debt', name: debt.name, installment: index + 1, overdue: dueOn < today }, walletName: '', date: dueOn, signed: -debt.installment });
    }
  }
  const recurring = new Set<string>();
  let overdue = 0, merged = 0;
  for (const pattern of detectRecurring(data, { today })) {
    for (const id of pattern.entryIds) recurring.add(id);
    const walletName = names.get(pattern.walletId);
    if (walletName === undefined) continue;
    // The same bill guessed from the history is counted once, as the routine or the installment.
    if (routineKeys.has(`${pattern.walletId}|${pattern.type}|${pattern.amount}`) || (pattern.type === 'expense' && installments.has(pattern.amount))) {
      merged += 1;
      continue;
    }
    if (pattern.nextDate < today) overdue += 1;
    const signed = pattern.type === 'income' ? pattern.amount : -pattern.amount;
    for (let date = pattern.nextDate; date <= monthEnd; date = addDays(date, 7)) {
      if (date >= today) items.push({ pattern, walletName, date, signed });
      if (pattern.cadence !== 'weekly') break;
    }
  }
  // `sort` is stable, so on one day routines come first, then installments, then patterns in `detectRecurring` order.
  items.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

  const balance = currentCurrencyBalances(data.state, today, context).get(currency) ?? null;
  let income = 0n, expense = 0n;
  for (const item of items) {
    if (item.signed > 0) income += BigInt(item.signed);
    else expense += BigInt(-item.signed);
  }
  const total = balance === null ? null : BigInt(balance) + income - expense;
  const safe = (value: bigint): number => Number.isSafeInteger(Number(value)) ? Number(value) : Number.MAX_SAFE_INTEGER;
  const forecast = total !== null && Number.isSafeInteger(Number(total)) && Number.isSafeInteger(Number(income)) && Number.isSafeInteger(Number(expense)) ? Number(total) : null;
  return {
    monthEnd, balance, items, income: safe(income), expense: safe(expense), forecast, overdue, merged,
    daily: dailySpending(data, new Set(names.keys()), recurring, today, monthEnd, forecast),
  };
}

/**
 * Confirmed spending of the given accounts that belongs to no recurring pattern, per day over the 90 days
 * before `today`; its median times the days left after `today`. `null` while the accounts' history does not
 * reach back 90 days, because the missing days would count as days without spending.
 */
function dailySpending(data: SourceDocument, wallets: Set<string>, recurring: Set<string>, today: string, monthEnd: string, forecast: number | null): DailySpending | null {
  const from = addDays(today, -DAILY_SPENDING_DAYS), to = addDays(today, -1);
  const totals = new Map<string, bigint>();
  let reaches = false;
  for (const entry of data.state.entries) {
    if (!wallets.has(entry.walletId) || !isValidDate(entry.date)) continue;
    if (entry.date <= from) reaches = true;
    if (entry.type !== 'expense' || recurring.has(entry.id) || entry.date < from || entry.date > to) continue;
    if (!Number.isSafeInteger(entry.amount) || entry.amount <= 0) continue;
    totals.set(entry.date, (totals.get(entry.date) ?? 0n) + BigInt(entry.amount));
  }
  if (!reaches) return null;
  const days = [...totals.values()];
  while (days.length < DAILY_SPENDING_DAYS) days.push(0n);
  days.sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
  const perDay = days[Math.floor((DAILY_SPENDING_DAYS - 1) / 2)];
  const left = Math.round((Date.parse(`${monthEnd}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS);
  const sum = perDay * BigInt(left);
  if (!Number.isSafeInteger(Number(sum))) return null;
  const rest = forecast === null ? null : BigInt(forecast) - sum;
  return {
    from, to, perDay: Number(perDay), days: left, total: Number(sum),
    forecast: rest !== null && Number.isSafeInteger(Number(rest)) ? Number(rest) : null,
  };
}
