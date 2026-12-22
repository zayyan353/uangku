import { describe, expect, it } from 'vitest';
import type { State } from './finance';
import type { NetWorthRow } from './netWorth';
import { netWorthHistory, parseStoredValueHistory, portfolioHistory, serializeValueHistory, validateValueHistory, valueSnapshot, withSnapshot, type ValueHistoryEntry } from './valueHistory';

// Sample data only.
const entry = (month: string, patch: Partial<ValueHistoryEntry> = {}): ValueHistoryEntry => ({
  currency: 'IDR', month, date: `${month}-10`, investments: 1_000_000, assets: 200_000, portfolio: 0, portfolioCost: 0, debts: 300_000, ...patch,
});
const row = (patch: Partial<NetWorthRow> = {}): NetWorthRow => ({
  currency: 'IDR', wallets: 50_000, investments: 1_000_000, assets: 200_000, portfolio: 0, portfolioAtCost: 0, debts: 300_000, total: 950_000, ...patch,
});

describe('MW-184b value history codec', () => {
  it('sorts by currency then month and round-trips', () => {
    const list = [entry('2026-12'), entry('2026-11', { currency: 'TRY' }), entry('2026-10')];
    const text = serializeValueHistory(list)!;
    expect(parseStoredValueHistory(text).map(item => `${item.currency} ${item.month}`)).toEqual(['IDR 2026-10', 'IDR 2026-12', 'TRY 2026-11']);
    expect(serializeValueHistory([])).toBeNull();
    expect(parseStoredValueHistory(null)).toEqual([]);
  });

  it('refuses unknown fields, a date outside its month, negative amounts and doubled months', () => {
    expect(() => validateValueHistory([{ ...entry('2026-12'), extra: 1 }])).toThrow('isi tidak dikenal');
    expect(() => validateValueHistory([entry('2026-12', { date: '2026-11-30' })])).toThrow('tanggal tidak valid');
    expect(() => validateValueHistory([entry('2026-12', { debts: -1 })])).toThrow('bilangan bulat');
    expect(() => validateValueHistory([entry('2026-12'), entry('2026-12')])).toThrow('bulan ganda');
    expect(() => parseStoredValueHistory('{')).toThrow('tidak dapat dibaca');
  });
});

describe('MW-184b recording', () => {
  it('writes the first month, then only when the amounts change', () => {
    const first = withSnapshot([], valueSnapshot([row()], [], '2026-12-22'))!;
    expect(first).toEqual([entry('2026-12', { date: '2026-12-22' })]);
    expect(withSnapshot(first, valueSnapshot([row()], [], '2026-12-30'))).toBeNull();
    const changed = withSnapshot(first, valueSnapshot([row({ assets: 250_000 })], [], '2026-12-30'))!;
    expect(changed).toEqual([entry('2026-12', { date: '2026-12-30', assets: 250_000 })]);
  });

  it('does not write a new month that repeats the month before, and writes one that differs', () => {
    const history = [entry('2026-12')];
    expect(withSnapshot(history, valueSnapshot([row()], [], '2027-01-05'))).toBeNull();
    expect(withSnapshot(history, valueSnapshot([row({ debts: 0 })], [], '2027-01-05'))).toHaveLength(2);
  });

  it('starts no history from wallets alone, but records a later fall to zero', () => {
    const zero = { investments: 0, assets: 0, debts: 0 };
    expect(withSnapshot([], valueSnapshot([row(zero)], [], '2026-12-22'))).toBeNull();
    expect(withSnapshot([entry('2026-11')], valueSnapshot([row(zero)], [], '2026-12-22'))).toEqual([entry('2026-11'), entry('2026-12', { ...zero, date: '2026-12-22' })]);
  });

  it('records the portfolio cost of the units still held', () => {
    const holdings = [{ id: 'h', name: 'Reksa dana contoh', currency: 'IDR' as const, price: 2_000, priceAsOf: '2026-12-01',
      trades: [{ id: 't', date: '2026-12-01', side: 'buy' as const, units: 100_000_000, amount: 1_500 }] }];
    const [snap] = valueSnapshot([row({ portfolio: 2_000 })], holdings as never, '2026-12-22');
    expect(snap).toMatchObject({ portfolio: 2_000, portfolioCost: 1_500 });
  });
});

describe('MW-184b net worth per month', () => {
  const state = { wallets: [{ id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 100_000 }], entries: [], version: 1 } as unknown as State;

  it('starts at the first recorded month, carries the last entry and ends today', () => {
    const points = netWorthHistory(state, [entry('2026-10'), entry('2026-12', { debts: 0 })], 'IDR', '2026-12-22');
    expect(points.map(point => point.month)).toEqual(['2026-10', '2026-11', '2026-12']);
    expect(points.map(point => point.carried)).toEqual([false, true, false]);
    expect(points[2].date).toBe('2026-12-22');
    expect(points[1].date).toBe('2026-11-30');
    expect(points.map(point => point.total)).toEqual([1_000_000, 1_000_000, 1_300_000]);
    expect(netWorthHistory(state, [], 'IDR', '2026-12-22')).toEqual([]);
    expect(netWorthHistory(state, [entry('2026-10')], 'TRY', '2026-12-22')).toEqual([]);
  });
});

describe('MW-203b portfolio per month', () => {
  it('starts at the first month with a portfolio', () => {
    const points = portfolioHistory([entry('2026-10'), entry('2026-11', { portfolio: 5_000, portfolioCost: 4_000 })], 'IDR', '2026-12-22');
    expect(points).toEqual([
      { month: '2026-11', value: 5_000, cost: 4_000, carried: false },
      { month: '2026-12', value: 5_000, cost: 4_000, carried: true },
    ]);
  });
});
