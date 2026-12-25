import { buildCashflowReport } from './cashflowReport';
import { UNCATEGORIZED } from './categorySettings';
import type { Currency } from './finance';
import { previousMonth } from './historyView';
import type { ReceiptSplits } from './receiptSplits';
import { SAVING_BASE_MONTHS } from './savingTargets';
import type { SourceDocument } from './sourceModel';

/** What “Target hemat” compares: this month per category, and up to three months before it, newest first. */
interface SavingTargetMonths { earlier: Array<Array<[string, number]>>; current: Map<string, number>; categories: string[]; day: number; days: number }

export function readMonths(data: SourceDocument, currency: Currency, today: string, splits?: ReceiptSplits): SavingTargetMonths | null {
  const month = today.slice(0, 7);
  const report = buildCashflowReport(data, { currency, month, today, period: 'month', splits });
  if (report.notStarted) return null;
  const earlier: Array<Array<[string, number]>> = [];
  let cursor: string | null = month;
  for (let step = 0; step < SAVING_BASE_MONTHS && cursor; step += 1) {
    cursor = previousMonth(cursor);
    const past = cursor ? buildCashflowReport(data, { currency, month: cursor, today, period: 'month', splits }) : null;
    if (!past || past.notStarted) break;
    earlier.push(past.categoryTotals);
  }
  const names = new Set<string>();
  for (const totals of earlier) for (const [name, amount] of totals) if (amount > 0 && name !== UNCATEGORIZED) names.add(name);
  const [year, index] = month.split('-').map(Number);
  return {
    earlier, current: new Map(report.categoryTotals),
    categories: [...names].sort((a, b) => a.localeCompare(b, 'id-ID')),
    day: Number(today.slice(8, 10)), days: new Date(Date.UTC(year, index, 0)).getUTCDate(),
  };
}
