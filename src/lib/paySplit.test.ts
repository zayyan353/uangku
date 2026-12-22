import { describe, expect, it } from 'vitest';
import type { Debt } from './debts';
import type { State } from './finance';
import { monthIncomes, paySplit, pickSalary } from './paySplit';
import type { SavingsGoal } from './savingsGoals';
import { monthlyRoutines, type TransactionTemplate } from './transactionTemplates';

// Sample data only.
const state: State = { version: 1, wallets: [
  { id: 'bank', name: 'Bank contoh', currency: 'TRY', kind: 'bank', openingBalance: 0 },
  { id: 'cash', name: 'Tunai', currency: 'TRY', kind: 'cash', openingBalance: 0 },
  { id: 'idr', name: 'Bank rupiah', currency: 'IDR', kind: 'bank', openingBalance: 0 },
], entries: [
  { id: 'nov', date: '2026-11-28', type: 'income', walletId: 'bank', amount: 90_000, category: 'Gaji', note: '' },
  { id: 'tip', date: '2026-12-03', type: 'income', walletId: 'cash', amount: 5_000, category: 'Tip', note: 'Tip' },
  { id: 'pay', date: '2026-12-05', type: 'income', walletId: 'bank', amount: 100_000, category: 'Gaji', note: 'Gaji Desember' },
  { id: 'gift', date: '2026-12-10', type: 'income', walletId: 'bank', amount: 20_000, category: 'Hadiah & donasi', note: '' },
  { id: 'rp', date: '2026-12-06', type: 'income', walletId: 'idr', amount: 900_000, category: 'Gaji', note: '' },
  { id: 'later', date: '2026-12-20', type: 'income', walletId: 'bank', amount: 100_000, category: 'Gaji', note: '' },
  { id: 'spend', date: '2026-12-07', type: 'expense', walletId: 'bank', amount: 1_000, category: 'Makan', note: '' },
] };
const today = '2026-12-15';

describe('MW-191a pay split', () => {
  it('lists this month\'s income in one currency up to today, newest first', () => {
    expect(monthIncomes(state, 'TRY', today).map(income => income.id)).toEqual(['gift', 'pay', 'tip']);
    expect(monthIncomes(state, 'IDR', today).map(income => income.id)).toEqual(['rp']);
  });

  it('MW-191b: with a payday set, lists the income since payday, last month\'s part of the period included', () => {
    expect(monthIncomes(state, 'TRY', today, 25).map(income => income.id)).toEqual(['gift', 'pay', 'tip', 'nov']);
    expect(monthIncomes(state, 'TRY', today, 6).map(income => income.id)).toEqual(['gift']);
    expect(monthIncomes(state, 'TRY', today, 1).map(income => income.id)).toEqual(['gift', 'pay', 'tip']);
  });

  it('picks the newest Gaji income, or else the largest one', () => {
    expect(pickSalary(monthIncomes(state, 'TRY', today))?.id).toBe('pay');
    expect(pickSalary(monthIncomes(state, 'TRY', today).filter(income => income.category !== 'Gaji'))?.id).toBe('gift');
    expect(pickSalary([])).toBeUndefined();
  });

  it('takes unrecorded bills, unpaid installments and this month\'s goal deposits from the income', () => {
    const rent: TransactionTemplate = { id: 'rent', name: 'Sewa', type: 'expense', walletId: 'bank', currency: 'TRY', category: 'Tagihan', note: '', amount: 40_000, dueDay: 20 };
    const loan: Debt = { id: 'd', name: 'Cicilan contoh', currency: 'TRY', installment: 15_000, total: 6, paid: 1, dueDay: 25, firstMonth: '2026-11' };
    const goal: SavingsGoal = { id: 'g', name: 'Tiket', currency: 'TRY', target: 120_000, saved: 50_000, startMonth: '2026-12', dueOn: '2027-11-30' };
    const split = paySplit({ income: 100_000, currency: 'TRY', today, routines: monthlyRoutines([rent], today), debts: [loan], goals: [goal] });
    expect(split).toEqual({ income: 100_000, bills: 40_000, installments: 15_000, goals: 0, free: 45_000 });
    const behind = { ...goal, saved: 0 };
    expect(paySplit({ income: 50_000, currency: 'TRY', today, routines: monthlyRoutines([rent], today), debts: [loan], goals: [behind] }))
      .toEqual({ income: 50_000, bills: 40_000, installments: 15_000, goals: 10_000, free: -15_000 });
  });

  it('refuses an income that is not a positive amount', () => {
    expect(() => paySplit({ income: 0, currency: 'TRY', today, routines: [], debts: [], goals: [] })).toThrow('Nominal pemasukan tidak valid.');
  });
});
