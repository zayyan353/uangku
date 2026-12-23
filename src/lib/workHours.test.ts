import { describe, expect, it } from 'vitest';
import {
  estimatedPay, expenseWork, formatWork, hoursInput, monthMinutes, monthSpending, parseHours, parseStoredWorkHours, serializeWorkHours, setMonthMinutes, setWage,
  validateWorkHours, workMinutes, WORK_HOURS_LIMIT,
} from './workHours';
import type { SourceDocument } from './sourceModel';

// Sample data only.
const data = {
  demo: false,
  state: {
    version: 1,
    wallets: [
      { id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 },
      { id: 'usd', name: 'Dolar contoh', currency: 'USD', kind: 'bank', openingBalance: 0 },
    ],
    entries: [
      { id: 'a', date: '2026-12-02', type: 'expense', walletId: 'bank', amount: 5_000_000, category: 'Makan', note: 'Makan siang' },
      { id: 'b', date: '2026-12-03', type: 'expense', walletId: 'bank', amount: 35_000_000, category: 'Elektronik', note: 'Earphone contoh' },
      { id: 'c', date: '2026-12-04', type: 'income', walletId: 'bank', amount: 99_000_000, category: 'Gaji', note: '' },
      { id: 'd', date: '2026-11-30', type: 'expense', walletId: 'bank', amount: 1_000_000, category: 'Makan', note: '' },
      { id: 'e', date: '2026-12-05', type: 'expense', walletId: 'usd', amount: 420, category: 'Makan', note: '' },
      { id: 'f', date: '2026-12-06', type: 'unreviewed', walletId: 'bank', amount: 7_000_000, category: '', note: '' },
      { id: 'g', date: '2026-12-07', type: 'expense', walletId: 'bank', amount: 1_000_000, category: 'Transport', note: '' },
    ],
  },
} as unknown as SourceDocument;
const wage = 2_500_000; // Rp25.000 per hour.

describe('MW-199a: price in hours of work', () => {
  it('reads typed hours as minutes and writes them back', () => {
    expect(parseHours('86')).toBe(5160);
    expect(parseHours(' 86,5 ')).toBe(5190);
    expect(parseHours('86.25')).toBe(5175);
    for (const bad of ['', '0', '-3', 'abc', '86,555', '745']) expect(parseHours(bad)).toBeNull();
    expect(hoursInput(5190)).toBe('86,5');
    expect(hoursInput(5160)).toBe('86');
  });

  it('turns minutes into pay and amounts into minutes of work', () => {
    expect(estimatedPay(wage, 5190)).toBe(216_250_000);
    expect(workMinutes(35_000_000, wage)).toBe(840);
    expect(formatWork(840)).toBe('14 jam');
    expect(formatWork(90)).toBe('1,5 jam');
    expect(formatWork(45)).toBe('45 menit');
    expect(formatWork(0)).toBe('kurang dari 1 menit');
  });

  it('keeps the months when the wage changes in the same currency, and starts afresh in another', () => {
    const first = setMonthMinutes(setWage(null, 'IDR', wage), '2026-12', 600);
    const later = setMonthMinutes(first, '2026-11', 300);
    expect(later.months.map(row => row.month)).toEqual(['2026-11', '2026-12']);
    expect(setWage(later, 'IDR', 3_000_000).months).toHaveLength(2);
    expect(setWage(later, 'USD', 1_000).months).toEqual([]);
    expect(monthMinutes(later, '2026-12')).toBe(600);
    expect(setMonthMinutes(later, '2026-12', 0).months.map(row => row.month)).toEqual(['2026-11']);
  });

  it('adds up the month\'s confirmed expenses in the wage currency, largest first', () => {
    const result = monthSpending(data, 'IDR', '2026-12');
    expect(result.total).toBe(41_000_000);
    expect(result.count).toBe(3);
    expect(result.largest.map(row => row.id)).toEqual(['b', 'a', 'g']);
    expect(monthSpending(data, 'USD', '2026-12').total).toBe(420);
    expect(monthSpending(data, 'IDR', '2026-10').count).toBe(0);
  });

  it('stores canonical text, removes the key when empty and refuses anything unknown', () => {
    const value = setMonthMinutes(setWage(null, 'IDR', wage), '2026-12', 600);
    const raw = serializeWorkHours(value)!;
    expect(raw).toBe('{"currency":"IDR","wage":2500000,"months":[{"month":"2026-12","minutes":600}]}');
    expect(parseStoredWorkHours(raw)).toEqual(value);
    expect(serializeWorkHours(null)).toBeNull();
    expect(parseStoredWorkHours(null)).toBeNull();
    expect(() => parseStoredWorkHours('{')).toThrow('tidak dapat dibaca');
    expect(() => parseStoredWorkHours('x'.repeat(WORK_HOURS_LIMIT + 1))).toThrow('16 KiB');
    for (const bad of [
      { ...value, extra: 1 }, { ...value, wage: 0 }, { ...value, wage: 1.5 }, { ...value, currency: 'XXX' },
      { ...value, months: [{ month: '2026-13', minutes: 10 }] }, { ...value, months: [{ month: '2026-12', minutes: 0 }] },
      { ...value, months: [{ month: '2026-12', minutes: 10 }, { month: '2026-12', minutes: 20 }] },
    ]) expect(() => validateWorkHours(bad)).toThrow(/^Jam kerja: /);
  });
});

describe('MW-337a: expenseWork', () => {
  const wage = { currency: 'TRY', wage: 15_000, months: [] } as const;
  it('shows one expense as hours of work in the wage currency', () => {
    expect(expenseWork({ ...wage, months: [] }, 'TRY', 180_000)).toBe('12 jam');
    expect(expenseWork({ ...wage, months: [] }, 'TRY', 2_500)).toBe('10 menit');
  });
  it('stays empty without a wage, in another currency or for a non-positive amount', () => {
    expect(expenseWork(null, 'TRY', 180_000)).toBe('');
    expect(expenseWork({ ...wage, months: [] }, 'IDR', 180_000)).toBe('');
    expect(expenseWork({ ...wage, months: [] }, 'TRY', 0)).toBe('');
  });
});
