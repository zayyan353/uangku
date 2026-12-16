import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SourceDocument } from './sourceModel';
import { readTrendRange, TREND_RANGE_KEY, trendRangeLabel, trendRangeSpan, trendStorage, writeTrendRange } from './trendRange';

// Sample data only.
const data = (dates: string[]) => ({
  demo: false,
  state: {
    version: 1,
    wallets: [
      { id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 },
      { id: 'cash', name: 'Tunai contoh', currency: 'IDR', kind: 'cash', openingBalance: 0 },
    ],
    entries: dates.map((date, index) => ({ id: `e${index}`, date, type: 'expense', walletId: index === 0 ? 'cash' : 'bank', amount: 100, category: 'Makan', note: '' })),
  },
}) as unknown as SourceDocument;

function memory(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => { items.set(key, value); },
    removeItem: (key: string) => { items.delete(key); },
  };
}

describe('MW-201a: trend range', () => {
  it('turns a fixed range into months and names it', () => {
    expect(trendRangeSpan('1', data([]), 'IDR', '2026-12-15')).toEqual({ months: 1, capped: false });
    expect(trendRangeSpan('12', data([]), 'IDR', '2026-12-15')).toEqual({ months: 12, capped: false });
    expect(trendRangeLabel('12')).toBe('1 tahun');
    expect(trendRangeLabel('all')).toBe('Semua catatan');
  });

  it('starts “Semua catatan” at the oldest account row, leaves cash out and stops at two years', () => {
    // The cash row from 2020 is not part of the trend.
    expect(trendRangeSpan('all', data(['2020-01-01', '2026-03-10', '2026-12-01']), 'IDR', '2026-12-15')).toEqual({ months: 10, capped: false });
    expect(trendRangeSpan('all', data(['2020-01-01']), 'IDR', '2026-12-15')).toEqual({ months: 1, capped: false });
    expect(trendRangeSpan('all', data(['2020-01-01', '2023-05-01']), 'IDR', '2026-12-15')).toEqual({ months: 24, capped: true });
    expect(trendRangeSpan('all', data(['2020-01-01', '2026-12-01']), 'USD', '2026-12-15')).toEqual({ months: 1, capped: false });
  });

  it('remembers a choice other than six months, and falls back to six months on anything else', () => {
    const storage = memory();
    expect(readTrendRange(storage)).toBe('6');
    expect(writeTrendRange(storage, '12')).toBe(true);
    expect(storage.items.get(TREND_RANGE_KEY)).toBe('12');
    expect(readTrendRange(storage)).toBe('12');
    writeTrendRange(storage, '6');
    expect(storage.items.has(TREND_RANGE_KEY)).toBe(false);
    expect(readTrendRange(memory({ [TREND_RANGE_KEY]: '7' }))).toBe('6');
    expect(readTrendRange(undefined)).toBe('6');
    expect(readTrendRange({ getItem: () => { throw new Error('blocked'); } })).toBe('6');
    expect(writeTrendRange({ setItem: () => { throw new Error('full'); }, removeItem: () => undefined }, 'all')).toBe(false);
  });

  it('treats storage that throws when touched as missing, so the trend still shows', () => {
    vi.stubGlobal('localStorage', undefined);
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new DOMException('denied', 'SecurityError'); } });
    expect(trendStorage()).toBeUndefined();
    expect(readTrendRange(trendStorage())).toBe('6');
  });
  afterEach(() => { vi.unstubAllGlobals(); });
});
