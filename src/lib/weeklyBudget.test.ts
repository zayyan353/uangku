import { describe, expect, it } from 'vitest';
import { parseStoredWeeklyBudgets, serializeWeeklyBudgets, setWeeklyBudget, validateWeeklyBudgets, weekStatus, weeklyBudgetInput } from './weeklyBudget';
import type { Entry } from './finance';
import type { SourceDocument } from './sourceModel';

let serial = 0;
const entry = (date: string, amount: number, walletId = 'a', type: Entry['type'] = 'expense'): Entry =>
  ({ id: `w${String(++serial).padStart(4, '0')}`, date, amount, type, walletId, note: 'Contoh', category: 'Makan' });
const data = (...entries: Entry[]): SourceDocument => ({ app: 'uangku', version: 1, demo: false, state: { version: 1, entries, wallets: [
  { id: 'a', name: 'Bank A', kind: 'bank', currency: 'IDR', openingBalance: 1_000_000 },
  { id: 'cash', name: 'Tunai', kind: 'cash', currency: 'IDR', openingBalance: 0 },
] } });

describe('MW-213a weekly budgets', () => {
  it('stores one positive limit per currency, sorted, and removes the key when none is left', () => {
    const both = setWeeklyBudget(setWeeklyBudget({}, 'TRY', 30_000), 'IDR', 50_000_000);
    expect(serializeWeeklyBudgets(both)).toBe('{"IDR":50000000,"TRY":30000}');
    expect(parseStoredWeeklyBudgets(serializeWeeklyBudgets(both))).toEqual(both);
    expect(serializeWeeklyBudgets(setWeeklyBudget(setWeeklyBudget(both, 'IDR', null), 'TRY', null))).toBeNull();
    expect(parseStoredWeeklyBudgets(null)).toEqual({});
    for (const bad of [[], { XXX: 1 }, { IDR: 0 }, { IDR: -5 }, { IDR: 1.5 }, { IDR: '5' }]) expect(() => validateWeeklyBudgets(bad)).toThrow();
    expect(() => parseStoredWeeklyBudgets('{')).toThrow('tidak dapat dibaca');
  });

  it('reads a typed limit, and an empty field clears it', () => {
    expect(weeklyBudgetInput('500.000', 'IDR')).toBe(50_000_000);
    expect(weeklyBudgetInput('  ', 'IDR')).toBeNull();
    expect(() => weeklyBudgetInput('0', 'IDR')).toThrow('lebih dari nol');
    expect(() => weeklyBudgetInput('abc', 'IDR')).toThrow();
  });

  it('counts Monday up to today against the limit and splits what is left over the days to Sunday', () => {
    const source = data(
      entry('2026-12-13', 99_000), // Sunday of the week before
      entry('2026-12-14', 100_000), entry('2026-12-16', 50_000),
      entry('2026-12-16', 70_000, 'cash'), // cash is not counted, as in the other spending figures
      entry('2026-12-17', 40_000), // tomorrow
      entry('2026-12-15', 500_000, 'a', 'income'),
    );
    expect(weekStatus(source, 'IDR', '2026-12-16', 400_000)).toEqual({
      start: '2026-12-14', end: '2026-12-20', spent: 150_000, limit: 400_000, left: 250_000, daysLeft: 5, perDay: 50_000,
    });
    expect(weekStatus(source, 'IDR', '2026-12-20', 100_000)).toMatchObject({ start: '2026-12-14', spent: 190_000, left: -90_000, daysLeft: 1, perDay: 0 });
    expect(weekStatus(source, 'IDR', '2026-12-14', 100_000)).toMatchObject({ start: '2026-12-14', end: '2026-12-20', spent: 100_000, daysLeft: 7 });
    expect(() => weekStatus(source, 'IDR', '2026-12-16', 0)).toThrow(RangeError);
    // MW-307: per day is rounded down to whole units: Rp 2.500,00 over 3 days is Rp 833, not Rp 833,33.
    expect(weekStatus(source, 'IDR', '2026-12-18', 440_000)).toMatchObject({ spent: 190_000, left: 250_000, daysLeft: 3, perDay: 83_300 });
  });
});
