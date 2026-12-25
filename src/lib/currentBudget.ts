import { budgetAlert, type BudgetAlert } from './budgets';
import { rollBudgetLimits } from './budgetRollover';
import { buildCashflowReport } from './cashflowReport';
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

/**
 * MW-369: the one budget warning of the running month, or of the pay period when a payday is set. Rencana can show any
 * month and one wallet; this is always today's budget over all accounts of the currency, by the same rules.
 */
export function currentBudgetAlert(data: SourceDocument, query: CurrentBudgetQuery): BudgetAlert | null {
  const { currency, today, limits, totalLimit, payDay = 1, rollover, splits, excluded } = query;
  if (!limits && totalLimit === undefined) return null;
  const startDay = payDay > 1 ? payDay : undefined;
  const month = startDay ? payPeriodOf(today, startDay).month : today.slice(0, 7);
  const read = (at: string) => buildCashflowReport(data, { currency, month: at, today, period: 'month', startDay, splits, excluded });
  const report = read(month);
  if (report.notStarted) return null;
  const earlier = rollover && limits ? previousMonth(month) : null, last = earlier ? read(earlier) : null;
  const active = limits && last && !last.notStarted ? rollBudgetLimits(limits, last.categoryTotals).limits : limits;
  return budgetAlert(report.categoryTotals, active, report.categoryExpenseTotal, totalLimit, month, today);
}
