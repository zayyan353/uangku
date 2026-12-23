import { describe, expect, it } from 'vitest';
import type { Entry } from './finance';
import { dailySpending } from './spendingCalendar';
import type { SourceDocument } from './sourceModel';
import { weekStart, weeklyRecap, RECAP_WEEKS } from './weeklyRecap';

// Sample data only, in minor units. 16 December 2026 is a Wednesday.
const today = '2026-12-16';
function entry(id: string, amount: number, date: string, patch: Partial<Entry> = {}): Entry {
  return { id, amount, type: 'expense', category: 'Makan', note: '', walletId: 'bank', date, ...patch };
}
function source(...entries: Entry[]): SourceDocument {
  return { app: 'uangku', version: 1, demo: false, state: { version: 1, entries, wallets: [
    { id: 'bank', name: 'Bank contoh', currency: 'TRY', kind: 'bank', openingBalance: 0 },
    { id: 'cash', name: 'Tunai contoh', currency: 'TRY', kind: 'cash', openingBalance: 0 },
    { id: 'usd', name: 'Dolar contoh', currency: 'USD', kind: 'ewallet', openingBalance: 0 },
  ] } };
}

describe('MW-204a weekly recap', () => {
  it('finds the Monday of a week', () => {
    expect(weekStart('2026-12-16')).toBe('2026-12-14');
    expect(weekStart('2026-12-14')).toBe('2026-12-14');
    expect(weekStart('2026-12-20')).toBe('2026-12-14');
    expect(weekStart('2027-01-01')).toBe('2026-12-28');
  });

  it('shows twelve weeks, the last holding today, with each day of the current week up to today', () => {
    const data = source(entry('mon', 300, '2026-12-14'), entry('wed', 200, today), entry('later', 999, '2026-12-17'),
      entry('cash', 500, '2026-12-15', { walletId: 'cash' }), entry('usd', 500, '2026-12-15', { walletId: 'usd' }),
      entry('income', 900, '2026-12-15', { type: 'income' }));
    const weeks = weeklyRecap(data, 'TRY', today);
    expect(weeks).toHaveLength(RECAP_WEEKS);
    expect(weeks[0]).toMatchObject({ start: '2026-09-28', end: '2026-10-04', current: false, elapsed: 7, total: 0 });
    expect(weeks[11]).toMatchObject({ start: '2026-12-14', end: '2026-12-20', current: true, elapsed: 3, total: 500, days: [300, 0, 200, 0, 0, 0, 0] });
  });

  it('agrees with the spending calendar, transfer fees included', () => {
    const data = source(entry('a', 100, '2026-12-08', { fee: 5 }), entry('b', 250, '2026-12-10'),
      entry('t', 1_000, '2026-12-11', { type: 'transfer', toWalletId: 'usd', toAmount: 30, fee: 7 }));
    const week = weeklyRecap(data, 'TRY', today)[10];
    const calendar = [...dailySpending(data, 'TRY', '2026-12-07', '2026-12-13').values()].reduce((total, day) => total + day.total, 0);
    expect(week.total).toBe(calendar);
    expect(week.categories).toEqual([{ category: 'Makan', amount: 355 }, { category: 'Biaya transfer', amount: 7 }]);
  });

  it('compares the current week with the same days of the week before, and a past week with the whole week before', () => {
    const data = source(entry('p-mon', 100, '2026-12-07'), entry('p-wed', 100, '2026-12-09'), entry('p-fri', 800, '2026-12-11'),
      entry('older', 500, '2026-12-02'), entry('now', 300, '2026-12-15'));
    const weeks = weeklyRecap(data, 'TRY', today);
    expect(weeks[11].previous).toBe(200);
    expect(weeks[10]).toMatchObject({ total: 1_000, previous: 500 });
    // The first shown week still has its week before.
    expect(weeklyRecap(source(entry('x', 40, '2026-09-22')), 'TRY', today)[0].previous).toBe(40);
  });

  it('names the top three categories, the biggest purchase and the most frequent place', () => {
    const data = source(
      entry('c1', 50, '2026-12-08', { note: 'Kopi Senja', category: 'Kopi' }),
      entry('c2', 60, '2026-12-09', { note: 'KOPI SENJA', category: 'Kopi' }),
      entry('c3', 70, '2026-12-10', { note: 'Kopi senja', category: 'Kopi' }),
      entry('m1', 400, '2026-12-10', { note: 'Pasar contoh', category: 'Belanja' }),
      entry('m2', 30, '2026-12-11', { note: 'Pasar contoh', category: 'Belanja' }),
      entry('r1', 90, '2026-12-12', { note: 'Ojek contoh', category: 'Transport' }),
      entry('u1', 10, '2026-12-12', { note: '', category: '' }));
    const week = weeklyRecap(data, 'TRY', today)[10];
    expect(week.categories).toEqual([{ category: 'Belanja', amount: 430 }, { category: 'Kopi', amount: 180 }, { category: 'Transport', amount: 90 }]);
    expect(week.biggest).toMatchObject({ entryId: 'm1', amount: 400, note: 'Pasar contoh' });
    expect(week.frequent).toEqual({ name: 'Kopi senja', count: 3, amount: 180 });
    expect(weeklyRecap(source(entry('one', 5, '2026-12-08', { note: 'Sekali' })), 'TRY', today)[10].frequent).toBeNull();
  });

  it('refuses an invalid date', () => {
    expect(() => weeklyRecap(source(), 'TRY', '2026-02-30')).toThrow(/tidak valid/);
  });
});

describe('MW-344b: weeks from another first day', () => {
  it('starts each week on Saturday or Sunday when chosen', () => {
    expect(weekStart('2026-12-16', 'sabtu')).toBe('2026-12-12');
    expect(weekStart('2026-12-12', 'sabtu')).toBe('2026-12-12');
    expect(weekStart('2026-12-18', 'sabtu')).toBe('2026-12-12');
    expect(weekStart('2026-12-16', 'minggu')).toBe('2026-12-13');
    expect(weekStart('2026-12-19', 'minggu')).toBe('2026-12-13');
    const data = source(entry('fri', 100, '2026-12-11'), entry('sat', 300, '2026-12-12'), entry('wed', 200, today));
    const weeks = weeklyRecap(data, 'TRY', today, undefined, undefined, undefined, 'sabtu');
    expect(weeks).toHaveLength(RECAP_WEEKS);
    expect(weeks[11]).toMatchObject({ start: '2026-12-12', end: '2026-12-18', current: true, elapsed: 5, total: 500, days: [300, 0, 0, 0, 200, 0, 0] });
    expect(weeks[10]).toMatchObject({ start: '2026-12-05', end: '2026-12-11', total: 100 });
  });
});
