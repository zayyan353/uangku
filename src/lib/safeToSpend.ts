import { currencyScale } from './currencyCatalog';
import { isValidDate, type Currency } from './finance';
import { installmentDueOn, type Debt } from './debts';
import { goalPlan, type SavingsGoal } from './savingsGoals';
import type { MonthlyRoutine } from './transactionTemplates';

/** One amount set aside from today's balance before the rest is spread over the days left. */
interface SafeToSpendItem {
  kind: 'routine' | 'debt' | 'goal';
  /** Template id, debt id with the installment number (`id#3`), or `goal:` and the savings goal id. */
  id: string;
  name: string;
  /** Installment number (1 = the first) for a debt; undefined for a routine. */
  installment?: number;
  dueOn: string;
  amount: number;
  /** Due date already passed and still not recorded or paid. */
  overdue: boolean;
}

export interface SafeToSpend {
  /** Last day of the month of `today`. */
  monthEnd: string;
  /** Days from `today` to `monthEnd`, both included. */
  days: number;
  /** Today's balance of the currency's bank and e-wallet accounts; `null` when it cannot be determined. */
  balance: number | null;
  /** Expense routines not yet recorded this month, unpaid installments due up to `monthEnd` and this month's
   * savings goal deposits not yet marked; earliest first. */
  items: SafeToSpendItem[];
  routines: number;
  installments: number;
  /** MW-179b: money already marked for savings goals of this currency (it stays in the balance). */
  marked: number;
  /** MW-179b: this month's savings goal deposits not yet marked (late goals: everything still missing). */
  goals: number;
  /** `routines + installments + marked + goals`; `null` when not representable. */
  reserved: number | null;
  /** `balance - reserved`; `null` when the balance is unknown or the sum is not representable. */
  free: number | null;
  /** `free` spread over `days`, rounded down; 0 when nothing is free; `null` when `free` is. */
  perDay: number | null;
  /** Unrecorded expense routines of this currency without a fixed amount: not set aside. */
  withoutAmount: number;
}

const DAY_MS = 86_400_000;
const toSafe = (value: bigint): number | null => Number.isSafeInteger(Number(value)) ? Number(value) : null;

function lastDayOfMonth(date: string): string {
  const year = Number(date.slice(0, 4)), month = Number(date.slice(5, 7));
  return `${date.slice(0, 8)}${String(new Date(Date.UTC(year, month, 0)).getUTCDate()).padStart(2, '0')}`;
}

/**
 * MW-179a "Aman dibelanjakan hari ini", read-only: today's balance of the bank and e-wallet accounts of one
 * currency, minus this month's expense routines not yet recorded and the installments still unpaid up to the end
 * of the month (late ones included), spread over the days left. MW-179b: money marked for savings goals and this
 * month's goal deposits not yet marked are set aside too. Expected income is not counted: only money that
 * is already there. Transfers and income routines set nothing aside.
 */
export function safeToSpend({ balance, currency, today, routines, debts, goals = [] }: {
  balance: number | null; currency: Currency; today: string; routines: readonly MonthlyRoutine[]; debts: readonly Debt[];
  goals?: readonly SavingsGoal[];
}): SafeToSpend {
  if (!isValidDate(today)) throw new RangeError('Tanggal hari ini tidak valid.');
  const monthEnd = lastDayOfMonth(today);
  const days = Math.round((Date.parse(`${monthEnd}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS) + 1;
  const items: SafeToSpendItem[] = [];
  let withoutAmount = 0;
  let routineSum = 0n, debtSum = 0n;
  for (const { template, dueOn, recorded, overdue } of routines) {
    if (recorded || template.type !== 'expense' || template.currency !== currency) continue;
    if (template.amount === undefined) { withoutAmount += 1; continue; }
    items.push({ kind: 'routine', id: template.id, name: template.name, dueOn, amount: template.amount, overdue });
    routineSum += BigInt(template.amount);
  }
  for (const debt of debts) {
    if (debt.currency !== currency) continue;
    for (let index = debt.paid; index < debt.total; index += 1) {
      const dueOn = installmentDueOn(debt, index);
      if (dueOn > monthEnd) break;
      items.push({ kind: 'debt', id: `${debt.id}#${index + 1}`, name: debt.name, installment: index + 1, dueOn, amount: debt.installment, overdue: dueOn < today });
      debtSum += BigInt(debt.installment);
    }
  }
  // MW-179b: marked money is spoken for, and so is what this month's plan still asks to set aside.
  let markedSum = 0n, goalSum = 0n;
  for (const goal of goals) {
    if (goal.currency !== currency) continue;
    markedSum += BigInt(goal.saved);
    const { thisMonth, state } = goalPlan(goal, today);
    if (thisMonth <= 0) continue;
    const dueOn = goal.dueOn < monthEnd ? goal.dueOn : monthEnd;
    items.push({ kind: 'goal', id: `goal:${goal.id}`, name: goal.name, dueOn, amount: thisMonth, overdue: state === 'overdue' });
    goalSum += BigInt(thisMonth);
  }
  // `sort` is stable: routines keep their order before debts on the same day.
  items.sort((a, b) => a.dueOn < b.dueOn ? -1 : a.dueOn > b.dueOn ? 1 : 0);
  const reservedBig = routineSum + debtSum + markedSum + goalSum;
  const reserved = toSafe(reservedBig);
  const free = balance === null || reserved === null ? null : toSafe(BigInt(balance) - reservedBig);
  // MW-303: rounded down to whole units of the currency; cents in a daily allowance only add noise.
  const unit = BigInt(currencyScale(currency));
  const perDay = free === null ? null : free <= 0 ? 0 : Number(BigInt(free) / BigInt(days) / unit * unit);
  return {
    monthEnd, days, balance, items,
    routines: toSafe(routineSum) ?? Number.MAX_SAFE_INTEGER, installments: toSafe(debtSum) ?? Number.MAX_SAFE_INTEGER,
    marked: toSafe(markedSum) ?? Number.MAX_SAFE_INTEGER, goals: toSafe(goalSum) ?? Number.MAX_SAFE_INTEGER,
    reserved, free, perDay, withoutAmount,
  };
}
