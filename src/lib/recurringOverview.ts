import type { Currency } from './finance';
import { detectRecurring, type RecurringPattern } from './recurringDetection';
import type { SourceDocument } from './sourceModel';

/**
 * Where a pattern stands in the month of `today`:
 * - `arrived`: its newest occurrence is dated this month;
 * - `awaited`: not yet, and the next one is expected this month or was expected earlier;
 * - `later`: nothing is expected this month (this month's came a day or two early, at the end of the last one).
 */
export type RecurringMonthStatus = 'arrived' | 'awaited' | 'later';
export interface RecurringOverviewRow {
  pattern: RecurringPattern;
  walletName: string;
  status: RecurringMonthStatus;
  /** Awaited and already past its expected day. */
  late: boolean;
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
  for (const pattern of detectRecurring(data, { today })) {
    const walletName = names.get(pattern.walletId);
    if (walletName === undefined) continue;
    const status: RecurringMonthStatus = pattern.lastDate.slice(0, 7) === month ? 'arrived'
      : pattern.nextDate.slice(0, 7) <= month ? 'awaited' : 'later';
    rows.push({ pattern, walletName, status, late: status === 'awaited' && pattern.nextDate < today });
  }
  // `sort` is stable, so the order of `detectRecurring` (next day first) holds inside a group.
  return rows.sort((a, b) => RANK[a.status] - RANK[b.status]);
}
