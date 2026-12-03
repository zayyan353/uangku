import { currentCurrencyBalances, isValidDate, type Currency } from './finance';
import { detectRecurring, type RecurringPattern } from './recurringDetection';
import type { SourceDocument } from './sourceModel';
import type { PostingContext } from './transferPostings';

/** One expected occurrence of a recurring pattern between `today` and the end of its month. */
interface BalanceForecastItem {
  pattern: RecurringPattern;
  walletName: string;
  /** Expected day, from `today` to the last day of the month. */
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
}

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
 * spending and rows that still wait for a check are not part of the estimate.
 */
export function balanceForecast(data: SourceDocument, currency: Currency, today: string, context?: PostingContext): BalanceForecast {
  if (typeof today !== 'string' || !isValidDate(today)) throw new RangeError('Tanggal acuan perkiraan saldo tidak valid.');
  const monthEnd = lastDayOfMonth(today);
  const names = new Map(data.state.wallets
    .filter(wallet => wallet.currency === currency && wallet.kind !== 'cash')
    .map(wallet => [wallet.id, wallet.name]));
  if (!names.size) return { monthEnd, balance: 0, items: [], income: 0, expense: 0, forecast: 0, overdue: 0 };

  const items: BalanceForecastItem[] = [];
  let overdue = 0;
  for (const pattern of detectRecurring(data, { today })) {
    const walletName = names.get(pattern.walletId);
    if (walletName === undefined) continue;
    if (pattern.nextDate < today) overdue += 1;
    const signed = pattern.type === 'income' ? pattern.amount : -pattern.amount;
    for (let date = pattern.nextDate; date <= monthEnd; date = addDays(date, 7)) {
      if (date >= today) items.push({ pattern, walletName, date, signed });
      if (pattern.cadence !== 'weekly') break;
    }
  }
  // `sort` is stable, so equal days keep the order of `detectRecurring`.
  items.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

  const balance = currentCurrencyBalances(data.state, today, context).get(currency) ?? null;
  let income = 0n, expense = 0n;
  for (const item of items) {
    if (item.signed > 0) income += BigInt(item.signed);
    else expense += BigInt(-item.signed);
  }
  const total = balance === null ? null : BigInt(balance) + income - expense;
  const safe = (value: bigint): number => Number.isSafeInteger(Number(value)) ? Number(value) : Number.MAX_SAFE_INTEGER;
  return {
    monthEnd, balance, items, income: safe(income), expense: safe(expense),
    forecast: total !== null && Number.isSafeInteger(Number(total)) && Number.isSafeInteger(Number(income)) && Number.isSafeInteger(Number(expense)) ? Number(total) : null,
    overdue,
  };
}
