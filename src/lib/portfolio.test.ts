import { describe, expect, it } from 'vitest';
import {
  addTrade, applyHoldingInput, holdingSummary, parseStoredPortfolio, parseUnits, portfolioTotals, removeHolding, removeTrade,
  serializePortfolio, unitsText, validatePortfolio, PORTFOLIO_LIMIT, type PortfolioHolding,
} from './portfolio';

// Sample data only, in minor units and 1/100.000.000 units.
const coin = (trades: PortfolioHolding['trades'] = [], price: number | null = null): PortfolioHolding =>
  ({ id: 'c1', name: 'Koin contoh', currency: 'TRY', price, priceAsOf: price === null ? null : '2026-12-10', trades });
const buy = (id: string, date: string, units: number, amount: number) => ({ id, date, side: 'buy' as const, units, amount });
const sell = (id: string, date: string, units: number, amount: number) => ({ id, date, side: 'sell' as const, units, amount });

describe('MW-203a portfolio average cost', () => {
  it('works out the average buy price, the money still in, the realized and the unrealized result', () => {
    // 2 units for 200, 2 more for 300: average 125 a unit. Sell 1 for 180: 55 profit taken, 3 units at 375 left.
    const summary = holdingSummary(coin([buy('a', '2026-10-01', 200_000_000, 200_00), buy('b', '2026-11-01', 200_000_000, 300_00),
      sell('c', '2026-12-01', 100_000_000, 180_00)], 150_00));
    expect(summary).toEqual({ units: 300_000_000n, cost: 375_00n, average: 125_00n, bought: 500_00n, sold: 180_00n, realized: 55_00n, value: 450_00n, unrealized: 75_00n });
  });

  it('counts trades by date, keeps same-day order, and empties the cost when everything is sold', () => {
    const summary = holdingSummary(coin([sell('s', '2026-12-02', 100_000_000, 90_00), buy('b', '2026-12-01', 100_000_000, 100_00)], 80_00));
    expect(summary).toMatchObject({ units: 0n, cost: 0n, average: null, realized: -10_00n, value: null, unrealized: null });
  });

  it('refuses a sell larger than what is held on its date', () => {
    expect(() => holdingSummary(coin([buy('b', '2026-12-05', 100_000_000, 100_00), sell('s', '2026-12-01', 50_000_000, 60_00)]))).toThrow(/lebih banyak/);
    expect(() => validatePortfolio([coin([sell('s', '2026-12-01', 1, 1)])])).toThrow(/lebih banyak/);
  });

  it('values fractions of a unit exactly', () => {
    const summary = holdingSummary(coin([buy('b', '2026-12-01', 1_250_000, 15_000_00)], 1_500_000_00));
    expect(summary.value).toBe(18_750_00n);
    expect(summary.average).toBe(1_200_000_00n);
  });
});

describe('MW-203a units text', () => {
  it('reads units the Indonesian way with up to 8 decimals', () => {
    expect(parseUnits('0,0125')).toBe(1_250_000);
    expect(parseUnits('1.250,5')).toBe(125_050_000_000);
    expect(parseUnits('3')).toBe(300_000_000);
    expect(parseUnits(' 0,00000001 ')).toBe(1);
    for (const bad of ['', '0', '0,000000001', '1.5', '1,2,3', '-1', 'abc', '1.25']) expect(parseUnits(bad)).toBeNull();
  });

  it('writes units without trailing zeros', () => {
    expect(unitsText(150_000_000)).toBe('1,5');
    expect(unitsText(1_250)).toBe('0,0000125');
    expect(unitsText(125_000_000_000n)).toBe('1.250');
  });
});

describe('MW-203a portfolio storage', () => {
  it('keeps no key for an empty list and reads back what it writes', () => {
    expect(serializePortfolio([])).toBeNull();
    expect(parseStoredPortfolio(null)).toEqual([]);
    const list = [coin([buy('a', '2026-10-01', 100_000_000, 100_00)], 120_00)];
    expect(parseStoredPortfolio(serializePortfolio(list))).toEqual(list);
  });

  it('refuses unknown fields, bad values and oversized text', () => {
    expect(() => validatePortfolio([{ ...coin(), extra: 1 }])).toThrow(/tidak dikenal/);
    expect(() => validatePortfolio([{ ...coin(), price: 5, priceAsOf: null }])).toThrow(/harga/);
    expect(() => validatePortfolio([coin([{ ...buy('a', '2026-10-01', 1, 1), side: 'gift' } as never])])).toThrow(/jenis/);
    expect(() => validatePortfolio([coin([buy('a', '2026-10-01', 1.5, 1)])])).toThrow(/bilangan bulat/);
    expect(() => validatePortfolio([coin(), coin()])).toThrow(/ID aset/);
    expect(() => parseStoredPortfolio('{')).toThrow(/tidak dapat dibaca/);
    expect(() => parseStoredPortfolio('x'.repeat(PORTFOLIO_LIMIT + 1))).toThrow(/64 KiB/);
  });
});

describe('MW-203a portfolio edits', () => {
  it('adds a holding, dates a new price today and keeps the date when the price stays', () => {
    let list = applyHoldingInput([], 'c1', { name: ' Koin   contoh ', currency: 'TRY', price: '' }, '2026-12-16');
    expect(list).toEqual([coin()]);
    list = applyHoldingInput(list, 'c1', { name: 'Koin contoh', currency: 'TRY', price: '150' }, '2026-12-16');
    expect(list[0]).toMatchObject({ price: 150_00, priceAsOf: '2026-12-16' });
    list = applyHoldingInput(list, 'c1', { name: 'Koin baru', currency: 'TRY', price: '150' }, '2026-12-20');
    expect(list[0]).toMatchObject({ name: 'Koin baru', priceAsOf: '2026-12-16' });
    expect(() => applyHoldingInput(list, 'c2', { name: '', currency: 'TRY', price: '' }, '2026-12-16')).toThrow(/Nama/);
    expect(() => applyHoldingInput(list, 'c2', { name: 'X', currency: 'TRY', price: 'abc' }, '2026-12-16')).toThrow(/Harga sekarang/);
  });

  it('adds buys and sells, refuses an oversell, and keeps the currency once there are trades', () => {
    let list = [coin()];
    list = addTrade(list, 'c1', 't1', { date: '2026-12-01', side: 'buy', units: '2', amount: '200' });
    expect(() => addTrade(list, 'c1', 't2', { date: '2026-12-02', side: 'sell', units: '3', amount: '300' })).toThrow(/lebih banyak dari unit/);
    expect(() => addTrade(list, 'c1', 't2', { date: '2026-12-02', side: 'buy', units: '1.5', amount: '300' })).toThrow(/koma/);
    expect(() => addTrade(list, 'c1', 't2', { date: '', side: 'buy', units: '1', amount: '1' })).toThrow(/Tanggal/);
    expect(() => addTrade(list, 'c1', 't2', { date: '2026-12-02', side: 'sell', units: '1', amount: '' })).toThrow(/Total diterima/);
    list = addTrade(list, 'c1', 't2', { date: '2026-12-02', side: 'sell', units: '1', amount: '150' });
    expect(holdingSummary(list[0]).realized).toBe(50_00n);
    expect(() => applyHoldingInput(list, 'c1', { name: 'Koin contoh', currency: 'IDR', price: '' }, '2026-12-16')).toThrow(/Mata uang/);
    expect(() => removeTrade(list, 'c1', 't1')).toThrow(/penjualan sesudahnya/);
    list = removeTrade(list, 'c1', 't2');
    expect(list[0].trades.map(trade => trade.id)).toEqual(['t1']);
    expect(removeHolding(list, 'c1')).toEqual([]);
  });

  it('totals per currency at the typed price, or at cost without one', () => {
    const totals = portfolioTotals([
      coin([buy('a', '2026-10-01', 100_000_000, 100_00)], 130_00),
      { ...coin([buy('b', '2026-10-01', 100_000_000, 40_00)]), id: 'c2' },
      { ...coin([buy('c', '2026-10-01', 100_000_000, 1_000_00)], 2_000_00), id: 'c3', currency: 'IDR' },
    ]);
    expect(totals).toEqual([{ currency: 'TRY', value: 170_00n, atCost: 1 }, { currency: 'IDR', value: 2_000_00n, atCost: 0 }]);
  });
});
