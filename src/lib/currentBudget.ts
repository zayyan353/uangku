import { budgetAlert, type BudgetAlert } from './budgets';
import { rollBudgetLimits } from './budgetRollover';
import { buildCashflowReport, type CashflowReport } from './cashflowReport';
import type { Currency } from './finance';
import { previousMonth } from './historyView';
import { payPeriodOf } from './payPeriod';
import type { ReceiptSplits } from './receiptSplits';
import type { ReportExclusions } from './reportExclusions';
import type { SourceDocument } from './sourceModel';

export interface CurrentBudgetQuery {
  currency: Currency;
  today: string;
  /** The limits per category, and the one on all spending, in minor units. */
  limits?: Readonly<Record<string, number>>;
  totalLimit?: number;
  /** The payday (MW-189); 1 is the calendar month. */
  payDay?: number;
  /** MW-192: last period's leftover adds to each category limit, and its overspend takes off. */
  rollover?: boolean;
  splits?: ReceiptSplits;
  excluded?: ReportExclusions;
}

function readCurrent(data: SourceDocument, query: CurrentBudgetQuery) {
  const { currency, today, limits, payDay = 1, rollover, splits, excluded } = query;
  const startDay = payDay > 1 ? payDay : undefined;
  const month = startDay ? payPeriodOf(today, startDay).month : today.slice(0, 7);
  const read = (at: string) => buildCashflowReport(data, { currency, month: at, today, period: 'month', startDay, splits, excluded });
  const report = read(month);
  if (report.notStarted) return null;
  const earlier = rollover && limits ? previousMonth(month) : null, last = earlier ? read(earlier) : null;
  const active = limits && last && !last.notStarted ? rollBudgetLimits(limits, last.categoryTotals).limits : limits;
  return { month, report, active };
}

/**
 * MW-369: the one budget warning of the running month, or of the pay period when a payday is set. Rencana can show any
 * month and one wallet; this is always today's budget over all accounts of the currency, by the same rules.
 */
export function currentBudgetAlert(data: SourceDocument, query: CurrentBudgetQuery): BudgetAlert | null {
  if (!query.limits && query.totalLimit === undefined) return null;
  const now = readCurrent(data, query);
  return now && budgetAlert(now.report.categoryTotals, now.active, now.report.categoryExpenseTotal, query.totalLimit, now.month, query.today);
}

/**
 * MW-373: this month's spending against the budget as one figure: the limit on all spending where there is one,
 * otherwise the category limits together with what those categories spent. `limit` is null without a budget.
 */
export function currentBudget(data: SourceDocument, query: CurrentBudgetQuery): { spent: number; limit: number | null; report: CashflowReport } | null {
  const now = readCurrent(data, query);
  if (!now) return null;
  const { report, active } = now;
  if (query.totalLimit !== undefined) return { spent: report.categoryExpenseTotal, limit: query.totalLimit, report };
  if (!active || !Object.keys(active).length) return { spent: report.categoryExpenseTotal, limit: null, report };
  const spent = report.categoryTotals.reduce((sum, [name, amount]) => Object.hasOwn(active, name) ? sum + amount : sum, 0);
  return { spent, limit: Object.values(active).reduce((sum, limit) => sum + limit, 0), report };
}
