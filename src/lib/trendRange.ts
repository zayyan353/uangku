import type { Currency } from './finance';
import type { SourceDocument } from './sourceModel';

/**
 * MW-201a: how far back “Tren” looks. A choice of this device, like the theme: it is not part of the money data and
 * is not written into “Cadangkan semuanya”. The trend itself reads at most 24 months, so “Semua catatan” stops there.
 */
export type TrendRange = '1' | '3' | '6' | '12' | '24' | 'all';

export const TREND_RANGE_KEY = 'uangku:trend-range:v1';
export const TREND_RANGES: ReadonlyArray<{ value: TrendRange; label: string }> = [
  { value: '1', label: '1 bulan' },
  { value: '3', label: '3 bulan' },
  { value: '6', label: '6 bulan' },
  { value: '12', label: '1 tahun' },
  { value: '24', label: '2 tahun' },
  { value: 'all', label: 'Semua catatan' },
];
const MAX_MONTHS = 24;

function isTrendRange(value: unknown): value is TrendRange {
  return TREND_RANGES.some(range => range.value === value);
}

export function trendRangeLabel(range: TrendRange): string {
  return TREND_RANGES.find(item => item.value === range)!.label;
}

/**
 * Calendar months the range covers up to `today`'s month. “Semua catatan” starts at the month of the oldest
 * row in an account or e-wallet of `currency`, at least 1 and at most 24 months; `capped` says it had to stop at 24.
 */
export function trendRangeSpan(range: TrendRange, data: SourceDocument, currency: Currency, today: string): { months: number; capped: boolean } {
  if (range !== 'all') return { months: Number(range), capped: false };
  const wallets = new Set(data.state.wallets.filter(wallet => wallet.kind !== 'cash' && wallet.currency === currency).map(wallet => wallet.id));
  let oldest = today.slice(0, 7);
  for (const entry of data.state.entries) {
    const month = typeof entry.date === 'string' ? entry.date.slice(0, 7) : '';
    if (wallets.has(entry.walletId) && /^\d{4}-\d{2}$/.test(month) && month < oldest) oldest = month;
  }
  const span = (Number(today.slice(0, 4)) - Number(oldest.slice(0, 4))) * 12 + Number(today.slice(5, 7)) - Number(oldest.slice(5, 7)) + 1;
  return { months: Math.min(MAX_MONTHS, Math.max(1, span)), capped: span > MAX_MONTHS };
}

/** This browser's storage, or undefined when merely touching it throws (storage blocked by the browser). */
export function trendStorage(): Storage | undefined {
  try { return globalThis.localStorage ?? undefined; } catch { return undefined; }
}

/** The stored choice, or 6 months when nothing usable is stored or storage cannot be read. */
export function readTrendRange(storage: Pick<Storage, 'getItem'> | undefined): TrendRange {
  try {
    const value = storage?.getItem(TREND_RANGE_KEY);
    return isTrendRange(value) ? value : '6';
  } catch { return '6'; }
}

/** Remembers the choice; false when the browser refused to store it (the choice still holds in this tab). */
export function writeTrendRange(storage: Pick<Storage, 'setItem' | 'removeItem'> | undefined, range: TrendRange): boolean {
  try {
    if (!storage) return false;
    if (range === '6') storage.removeItem(TREND_RANGE_KEY);
    else storage.setItem(TREND_RANGE_KEY, range);
    return true;
  } catch { return false; }
}
