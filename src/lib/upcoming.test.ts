import { describe, expect, it } from 'vitest';
import type { Entry, State } from './finance';
import type { Debt } from './debts';
import type { TransactionTemplate } from './transactionTemplates';
import { addDays, dueLabel, upcomingItems } from './upcoming';

// Sample data only.
const wallets: State['wallets'] = [
  { id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 5_000_000_00 },
  { id: 'card', name: 'Kartu contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 },
  { id: 'usd', name: 'Dolar contoh', currency: 'USD', kind: 'bank', openingBalance: 0 },
];
const template = (id: string, dueDay: number, extra: Partial<TransactionTemplate> = {}): TransactionTemplate =>
  ({ id, name: `Rutin ${id}`, type: 'expense', walletId: 'bank', currency: 'IDR', category: 'Tagihan', amount: 10_000_00, note: '', dueDay, ...extra });
const debt: Debt = { id: 'd1', name: 'Paylater contoh', currency: 'IDR', installment: 50_000_00, total: 6, paid: 2, dueDay: 20, firstMonth: '2026-10' };
const spend: Entry = { id: 's1', type: 'expense', date: '2026-12-10', walletId: 'card', amount: 300_000_00, category: 'Belanja', note: '' } as Entry;

describe('MW-194a: upcoming bills', () => {
  const base = { today: '2026-12-15', currency: 'IDR' as const, state: { version: 1 as const, wallets, entries: [] }, templates: [], debts: [], cards: [] };

  it('lists routines, installments and late ones up to 14 days ahead, earliest first', () => {
    const items = upcomingItems({ ...base,
      templates: [template('late', 10), template('soon', 18), template('next', 2), template('far', 14), template('done', 16, { lastRecordedOn: '2026-12-01' }),
        template('pay', 25, { type: 'income' }), template('usd', 18, { currency: 'USD' }), template('vary', 29, { amount: undefined })],
      debts: [debt] });
    expect(items.map(item => [item.kind, item.name, item.dueOn, item.overdue])).toEqual([
      ['routine', 'Rutin next', '2026-12-02', true],
      ['routine', 'Rutin late', '2026-12-10', true],
      ['routine', 'Rutin far', '2026-12-14', true],
      ['routine', 'Rutin soon', '2026-12-18', false],
      ['installment', 'Paylater contoh · cicilan ke-3', '2026-12-20', false],
      ['routine', 'Rutin vary', '2026-12-29', false],
    ]);
    expect(items.find(item => item.name === 'Rutin vary')?.amount).toBeNull();
    // MW-194b: this month's routines carry their template; the next unpaid installment carries its debt.
    expect(items.filter(item => item.kind === 'routine').every(item => item.templateId === item.key.split(':')[1])).toBe(true);
    expect(items.find(item => item.kind === 'installment')?.debtId).toBe('d1');
    const behind = upcomingItems({ ...base, debts: [{ ...debt, paid: 1 }] });
    expect(behind.map(item => [item.name, item.debtId])).toEqual([['Paylater contoh · cicilan ke-2', 'd1'], ['Paylater contoh · cicilan ke-3', undefined]]);
    // Late in the month the window reaches next month's routines and installments.
    const later = upcomingItems({ ...base, today: '2026-12-25', templates: [template('next', 2, { lastRecordedOn: '2026-12-03' })], debts: [{ ...debt, paid: 3 }] });
    expect(later.map(item => [item.name, item.dueOn])).toEqual([['Rutin next', '2027-01-02']]);
    expect(later[0].templateId).toBeUndefined();
    const january = upcomingItems({ ...base, today: '2027-01-10', debts: [{ ...debt, paid: 3 }] });
    expect(january.map(item => [item.name, item.dueOn, item.overdue])).toEqual([['Paylater contoh · cicilan ke-4', '2027-01-20', false]]);
  });

  it('adds an unpaid credit card bill due in the window', () => {
    const state = { version: 1 as const, wallets, entries: [spend] };
    const items = upcomingItems({ ...base, today: '2026-12-25', state, cards: [{ walletId: 'card', statementDay: 15, dueDay: 5 }] });
    expect(items).toEqual([{ kind: 'card', key: 'card:card:2026-12-15', name: 'Tagihan Kartu contoh', dueOn: '2027-01-05', amount: 300_000_00, overdue: false }]);
    expect(upcomingItems({ ...base, today: '2026-12-16', state, cards: [{ walletId: 'card', statementDay: 15, dueDay: 5 }] })).toEqual([]);
  });

  it('MW-323: a routine stops after its last month', () => {
    const keys = (templates: TransactionTemplate[]) => upcomingItems({ ...base, today: '2026-12-25', templates }).map(item => item.key);
    expect(keys([template('a', 3)])).toEqual(['routine:a:2026-12', 'routine:a:2027-01']);
    expect(keys([template('a', 3, { endMonth: '2026-12', lastRecordedOn: '2026-12-03' })])).toEqual([]);
    expect(keys([template('a', 28, { endMonth: '2026-12' })])).toEqual(['routine:a:2026-12']);
  });

  it('labels days for the chips', () => {
    expect(addDays('2026-12-25', 14)).toBe('2027-01-08');
    expect(dueLabel('2026-12-15', '2026-12-15')).toBe('Hari ini');
    expect(dueLabel('2026-12-16', '2026-12-15')).toBe('Besok');
    expect(dueLabel('2026-12-17', '2026-12-15')).toBe('Lusa');
    expect(dueLabel('2026-12-14', '2026-12-15')).toBe('Kemarin');
    expect(dueLabel('2026-12-10', '2026-12-15')).toBe('5 hari lalu');
    expect(dueLabel('2026-12-21', '2026-12-15')).toMatch(/21 Des/);
  });
});
