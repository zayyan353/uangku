import { describe, expect, it } from 'vitest';
import type { Debt } from './debts';
import { safeToSpend } from './safeToSpend';
import type { SavingsGoal } from './savingsGoals';
import { monthlyRoutines, type TransactionTemplate } from './transactionTemplates';

// Sample data only.
const template = (id: string, fields: Partial<TransactionTemplate>): TransactionTemplate =>
  ({ id, name: id, type: 'expense', walletId: 'bank', currency: 'IDR', category: 'Tagihan', note: '', ...fields });
const templates: TransactionTemplate[] = [
  template('Internet', { amount: 30_000_000, dueDay: 20 }),
  template('Kos', { amount: 150_000_000, dueDay: 5, lastRecordedOn: '2026-12-05' }),
  template('Listrik', { dueDay: 25 }),
  template('Gaji', { type: 'income', amount: 500_000_000, dueDay: 28 }),
  template('Pulsa', { currency: 'TRY', walletId: 'try', amount: 10_000, dueDay: 10 }),
  template('Musik', { amount: 5_000_000, dueDay: 10 }),
  template('Kopi', { amount: 2_000_000 }),
];
const debts: Debt[] = [
  { id: 'paylater', name: 'Paylater toko', currency: 'IDR', installment: 50_000_000, total: 6, paid: 2, dueDay: 8, firstMonth: '2026-10' },
  { id: 'hp', name: 'Cicilan HP', currency: 'IDR', installment: 25_000_000, total: 3, paid: 0, dueDay: 31, firstMonth: '2026-12' },
  { id: 'lunas', name: 'Sudah lunas', currency: 'IDR', installment: 9_000_000, total: 2, paid: 2, dueDay: 1, firstMonth: '2026-11' },
  { id: 'lira', name: 'Kredi', currency: 'TRY', installment: 100_000, total: 4, paid: 0, dueDay: 1, firstMonth: '2026-12' },
];
const today = '2026-12-15';
const run = (balance: number | null, day = today, list = debts) =>
  safeToSpend({ balance, currency: 'IDR', today: day, routines: monthlyRoutines(templates, day), debts: list });

describe('MW-179a safe to spend today', () => {
  it('sets aside unrecorded expense routines and unpaid installments, then spreads the rest over the days left', () => {
    const value = run(1_000_000_000);
    expect(value.monthEnd).toBe('2026-12-31');
    expect(value.days).toBe(17);
    expect(value.items.map(item => [item.kind, item.name, item.dueOn, item.amount, item.overdue, item.installment])).toEqual([
      ['debt', 'Paylater toko', '2026-12-08', 50_000_000, true, 3],
      ['routine', 'Musik', '2026-12-10', 5_000_000, true, undefined],
      ['routine', 'Internet', '2026-12-20', 30_000_000, false, undefined],
      ['debt', 'Cicilan HP', '2026-12-31', 25_000_000, false, 1],
    ]);
    expect(value.routines).toBe(35_000_000);
    expect(value.installments).toBe(75_000_000);
    expect(value.reserved).toBe(110_000_000);
    expect(value.free).toBe(890_000_000);
    expect(value.perDay).toBe(52_352_900);
    expect(value.withoutAmount).toBe(1);
  });

  it('counts every late installment of a debt that is behind', () => {
    const value = run(1_000_000_000, today, [{ ...debts[0], paid: 0 }]);
    expect(value.items.filter(item => item.kind === 'debt').map(item => [item.installment, item.dueOn])).toEqual([
      [1, '2026-10-08'], [2, '2026-11-08'], [3, '2026-12-08']]);
    expect(value.installments).toBe(150_000_000);
  });

  it('shows nothing free when the balance does not cover what is set aside, and nothing at all without a balance', () => {
    const short = run(100_000_000);
    expect(short.free).toBe(-10_000_000);
    expect(short.perDay).toBe(0);
    const unknown = run(null);
    expect(unknown.free).toBeNull();
    expect(unknown.perDay).toBeNull();
    expect(unknown.reserved).toBe(110_000_000);
  });

  it('uses the whole free amount on the last day of the month and refuses an invalid day', () => {
    const last = run(1_000_000_000, '2026-12-31');
    expect(last.days).toBe(1);
    expect(last.perDay).toBe(Math.floor((last.free ?? 0) / 100) * 100);
    expect(() => run(0, '2026-13-01')).toThrow('Tanggal hari ini tidak valid.');
  });

  it('keeps other currencies apart', () => {
    const lira = safeToSpend({ balance: 1_000_000, currency: 'TRY', today, routines: monthlyRoutines(templates, today), debts });
    expect(lira.items.map(item => item.name)).toEqual(['Kredi', 'Pulsa']);
    expect(lira.reserved).toBe(110_000);
    expect(lira.perDay).toBe(52_300);
  });
});

describe('MW-179b savings goals in safe to spend', () => {
  const goal = (id: string, fields: Partial<SavingsGoal>): SavingsGoal =>
    ({ id, name: id, currency: 'IDR', target: 1_200_000_000, saved: 0, startMonth: '2026-12', dueOn: '2027-11-30', ...fields });
  const goals: SavingsGoal[] = [
    goal('Tiket', {}),
    goal('Laptop', { target: 600_000_000, saved: 50_000_000, dueOn: '2027-05-31' }),
    goal('Telat', { target: 100_000_000, saved: 40_000_000, startMonth: '2026-11', dueOn: '2026-12-10' }),
    goal('Lunas', { target: 100_000_000, saved: 100_000_000 }),
    goal('Lira', { currency: 'TRY', target: 1_000_000 }),
  ];
  const withGoals = (list: readonly SavingsGoal[]) =>
    safeToSpend({ balance: 1_000_000_000, currency: 'IDR', today, routines: monthlyRoutines(templates, today), debts, goals: list });

  it('sets aside marked money and the part of this month not yet marked', () => {
    const value = withGoals(goals);
    expect(value.marked).toBe(190_000_000);
    expect(value.goals).toBe(210_000_000);
    expect(value.items.filter(item => item.kind === 'goal').map(item => [item.name, item.dueOn, item.amount, item.overdue])).toEqual([
      ['Telat', '2026-12-10', 60_000_000, true], ['Tiket', '2026-12-31', 100_000_000, false], ['Laptop', '2026-12-31', 50_000_000, false]]);
    const before = withGoals([]);
    expect(before.marked).toBe(0);
    expect(before.goals).toBe(0);
    expect(value.reserved).toBe(before.reserved! + 400_000_000);
    expect(value.free).toBe(before.free! - 400_000_000);
    expect(value.perDay).toBe(Math.floor(value.free! / 17 / 100) * 100);
  });

  it('sets nothing more aside once this month is marked', () => {
    const value = withGoals([goal('Tiket', { saved: 100_000_000 })]);
    expect(value.marked).toBe(100_000_000);
    expect(value.goals).toBe(0);
    expect(value.items.some(item => item.kind === 'goal')).toBe(false);
  });
});

describe('MW-303: safe to spend per day in whole units', () => {
  it('rounds the daily amount down to whole rupiah, never up', () => {
    const value = safeToSpend({ balance: 100_000_00 + 99, currency: 'IDR', today: '2026-12-29', routines: [], debts: [] });
    expect(value.free).toBe(10_000_099);
    expect(value.perDay).toBe(3_333_300);
    expect(value.perDay! * value.days).toBeLessThanOrEqual(value.free!);
  });
});
