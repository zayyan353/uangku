import { isValidDate, type Currency, type State } from './finance';
import type { Debt } from './debts';
import { safeToSpend } from './safeToSpend';
import type { SavingsGoal } from './savingsGoals';
import type { MonthlyRoutine } from './transactionTemplates';

/** One income of the month that the split can start from. */
export interface IncomeChoice { id: string; date: string; amount: number; category: string; note: string }

/** This month's income in one currency, from any wallet (cash included), newest first. */
export function monthIncomes(state: State, currency: Currency, today: string): IncomeChoice[] {
  if (!isValidDate(today)) throw new RangeError('Tanggal hari ini tidak valid.');
  const month = today.slice(0, 7);
  const wallets = new Set(state.wallets.filter(wallet => wallet.currency === currency).map(wallet => wallet.id));
  return state.entries
    .filter(entry => entry.type === 'income' && wallets.has(entry.walletId) && entry.date.slice(0, 7) === month && entry.date <= today && entry.amount > 0)
    .map(({ id, date, amount, category, note }) => ({ id, date, amount, category, note }))
    .sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : b.amount - a.amount);
}

/** The salary to split: the newest income in the Gaji category, otherwise the largest income of the month. */
export function pickSalary(incomes: readonly IncomeChoice[]): IncomeChoice | undefined {
  const salary = incomes.find(income => income.category.trim().toLowerCase() === 'gaji');
  if (salary) return salary;
  let largest: IncomeChoice | undefined;
  for (const income of incomes) if (!largest || income.amount > largest.amount) largest = income;
  return largest;
}

export interface PaySplit {
  income: number;
  /** Expense routines of this month not yet recorded. */
  bills: number;
  /** Installments still unpaid up to the end of the month, late ones included. */
  installments: number;
  /** This month's savings goal deposits not yet marked. */
  goals: number;
  /** `income - bills - installments - goals`; negative when the income does not cover them; null when not representable. */
  free: number | null;
}

/**
 * MW-191a "Pembagi gaji": a plan for one income, nothing moves. The parts are the same ones that
 * "Aman dibelanjakan hari ini" sets aside, except money already marked for goals, which is not new income.
 */
export function paySplit({ income, currency, today, routines, debts, goals }: {
  income: number; currency: Currency; today: string; routines: readonly MonthlyRoutine[]; debts: readonly Debt[]; goals: readonly SavingsGoal[];
}): PaySplit {
  if (!Number.isSafeInteger(income) || income <= 0) throw new RangeError('Nominal pemasukan tidak valid.');
  const parts = safeToSpend({ balance: income, currency, today, routines, debts, goals });
  const rest = BigInt(income) - BigInt(parts.routines) - BigInt(parts.installments) - BigInt(parts.goals);
  const free = Number.isSafeInteger(Number(rest)) ? Number(rest) : null;
  return { income, bills: parts.routines, installments: parts.installments, goals: parts.goals, free };
}
