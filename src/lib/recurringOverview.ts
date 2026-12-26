import type { Currency } from './finance';
import { detectRecurring, type RecurringPattern } from './recurringDetection';
import type { SourceDocument } from './sourceModel';
import { priceRises, yearlyCost, type PriceRise } from './subscriptionCost';

/**
 * Where a pattern stands in the month of `today`:
 * - `arrived`: its newest occurrence is dated this month;
 * - `awaited`: not yet, and the next one is expected this month or was expected earlier;
 * - `later`: nothing is expected this month (this month's came a day or two early, at the end of the last one).
 */
type RecurringMonthStatus = 'arrived' | 'awaited' | 'later';
export interface RecurringOverviewRow {
  pattern: RecurringPattern;
  walletName: string;
  status: RecurringMonthStatus;
  /** Awaited and already past its expected day. */
  late: boolean;
  /** Spending only: a year at the newest price. */
  yearly?: number;
  /** Spending only: the newest charge costs more than the one before. */
  rise?: PriceRise;
}

const RANK: Record<RecurringMonthStatus, number> = { awaited: 0, arrived: 1, later: 2 };

/**
 * Read-only: the patterns of `detectRecurring` in the bank and e-wallet accounts of one currency, each with its
 * status for the month of `today`. Awaited ones come first, each group in the order of the expected next day.
 */
export function recurringOverview(data: SourceDocument, currency: Currency, today: string): RecurringOverviewRow[] {
  const names = new Map(data.state.wallets
    .filter(wallet => wallet.currency === currency && wallet.kind !== 'cash')
    .map(wallet => [wallet.id, wallet.name]));
  if (!names.size) return [];
  const month = today.slice(0, 7);
  const rows: RecurringOverviewRow[] = [];
  const patterns = detectRecurring(data, { today }).filter(pattern => names.has(pattern.walletId));
  const rises = priceRises(data, patterns, today);
  for (const pattern of patterns) {
    const walletName = names.get(pattern.walletId)!;
    const status: RecurringMonthStatus = pattern.lastDate.slice(0, 7) === month ? 'arrived'
      : pattern.nextDate.slice(0, 7) <= month ? 'awaited' : 'later';
    const row: RecurringOverviewRow = { pattern, walletName, status, late: status === 'awaited' && pattern.nextDate < today };
    if (pattern.type === 'expense') {
      const rise = rises.get(pattern.entryIds[0]);
      const yearly = yearlyCost(pattern, rise);
      if (yearly !== null) row.yearly = yearly;
      if (rise) row.rise = rise;
    }
    rows.push(row);
  }
  // `sort` is stable, so the order of `detectRecurring` (next day first) holds inside a group.
  return rows.sort((a, b) => RANK[a.status] - RANK[b.status]);
}

/** What the rows cost in a year; null when the sum is too large to be exact. */
export const yearlySum = (rows: readonly RecurringOverviewRow[]) =>
  rows.reduce<number | null>((sum, row) => sum === null || row.yearly === undefined ? sum : Number.isSafeInteger(sum + row.yearly) ? sum + row.yearly : null, 0);
