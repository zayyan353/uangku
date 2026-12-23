import { describe, expect, it } from 'vitest';
import type { Entry, State } from './finance';
import { applySemesterCostInput, semesterGoalFor, withSemesterGoal, removeSemesterCost, semesterCategories, semesterCostInput, parseStoredSemesterCosts, semesterCostView, semesterTotals, serializeSemesterCosts, validateSemesterCosts, type SemesterCost } from './semesterCosts';

// Sample costs, wallets and amounts only.
const entry = (id: string, amount: number, date: string, category: string, walletId = 'bank', type: Entry['type'] = 'expense'): Entry =>
  ({ id, date, type, walletId, amount, category, note: '' });
const state = (entries: Entry[]): State => ({
  version: 1, entries,
  wallets: [{ id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 },
    { id: 'lira', name: 'Lira contoh', currency: 'TRY', kind: 'bank', openingBalance: 0 }],
} as unknown as State);
const books: SemesterCost = { id: 'buku', name: 'Buku contoh', currency: 'IDR', amount: 600_000_00, dueOn: '2027-02-15', lastDueOn: '2026-09-15', category: 'Buku' };

describe('MW-335a semester costs', () => {
  it('stores rows in one field order and removes the key for an empty list', () => {
    const text = serializeSemesterCosts([{ category: 'Buku', lastDueOn: '2026-09-15', dueOn: '2027-02-15', amount: 1, currency: 'IDR', name: 'Buku', id: 'b' } as never]);
    expect(text).toBe('[{"id":"b","name":"Buku","currency":"IDR","amount":1,"dueOn":"2027-02-15","lastDueOn":"2026-09-15","category":"Buku"}]');
    expect(parseStoredSemesterCosts(text)).toEqual([{ id: 'b', name: 'Buku', currency: 'IDR', amount: 1, dueOn: '2027-02-15', lastDueOn: '2026-09-15', category: 'Buku' }]);
    expect(serializeSemesterCosts([])).toBeNull();
    expect(parseStoredSemesterCosts(null)).toEqual([]);
  });

  it('refuses damaged, unknown and oversized values', () => {
    for (const bad of [{}, [null], [{ ...books, id: '' }], [{ ...books, name: ' Buku' }], [{ ...books, currency: 'XXX' }], [{ ...books, amount: 1.5 }],
      [{ ...books, amount: 0 }], [{ ...books, dueOn: '2027-02-30' }], [{ ...books, lastDueOn: '2027-02-15' }], [{ ...books, category: '' }],
      [books, books], [{ ...books, other: true }]]) expect(() => validateSemesterCosts(bad)).toThrow(/^Biaya awal semester: /);
    expect(() => parseStoredSemesterCosts('{')).toThrow('Biaya awal semester tersimpan tidak dapat dibaca.');
    expect(() => parseStoredSemesterCosts('x'.repeat(17 * 1024))).toThrow('melewati batas 16 KiB');
  });

  it('adds the expenses in the category, in wallets of the currency, 30 days either side of the last due day', () => {
    const data = state([
      entry('in-1', 250_000_00, '2026-08-16', 'Buku'), entry('in-2', 300_000_00, '2026-10-15', 'Buku'),
      entry('early', 1_00, '2026-08-15', 'Buku'), entry('late', 1_00, '2026-10-16', 'Buku'),
      entry('other', 1_00, '2026-09-15', 'Makan'), entry('lira', 1_00, '2026-09-15', 'Buku', 'lira'),
      entry('refund', 1_00, '2026-09-15', 'Buku', 'bank', 'income'),
    ]);
    expect(semesterCostView(data, books, '2027-02-01')).toEqual({ daysLeft: 14, last: 550_000_00 });
    expect(semesterCostView(data, { ...books, category: undefined }, '2027-02-15')).toEqual({ daysLeft: 0, last: null });
    expect(semesterCostView(data, { ...books, lastDueOn: undefined }, '2027-02-20').daysLeft).toBe(-5);
  });

  it('totals the costs not yet past by currency, with last semester for the costs that have it', () => {
    const data = state([entry('in', 500_000_00, '2026-09-10', 'Buku')]);
    const rows: SemesterCost[] = [books, { id: 'izin', name: 'Izin tinggal contoh', currency: 'IDR', amount: 100_000_00, dueOn: '2027-02-20' },
      { id: 'lalu', name: 'Sudah lewat', currency: 'IDR', amount: 1_00, dueOn: '2027-01-01' },
      { id: 'kuliah', name: 'Kuliah contoh', currency: 'TRY', amount: 5_000_00, dueOn: '2027-02-10' }];
    expect(semesterTotals(data, rows, '2027-02-01')).toEqual([
      { currency: 'IDR', amount: 700_000_00, last: 500_000_00, known: 1, costs: 2, firstDue: '2027-02-15' },
      { currency: 'TRY', amount: 5_000_00, last: 0, known: 0, costs: 1, firstDue: '2027-02-10' },
    ]);
  });
});

describe('MW-335b semester cost form', () => {
  const input = { name: '  Buku   kuliah ', currency: 'IDR' as const, amount: '600.000', dueOn: '2027-02-15', lastDueOn: '2026-09-15', category: 'Buku' };

  it('adds a cost, replaces it when edited and drops it when removed', () => {
    const added = applySemesterCostInput([], 'buku', input);
    expect(added).toEqual([{ id: 'buku', name: 'Buku kuliah', currency: 'IDR', amount: 600_000_00, dueOn: '2027-02-15', lastDueOn: '2026-09-15', category: 'Buku' }]);
    expect(semesterCostInput(added[0], 'TRY')).toEqual({ name: 'Buku kuliah', currency: 'IDR', amount: '600000', dueOn: '2027-02-15', lastDueOn: '2026-09-15', category: 'Buku' });
    const edited = applySemesterCostInput(added, 'buku', { ...input, amount: '650.000', lastDueOn: '', category: '' });
    expect(edited).toEqual([{ id: 'buku', name: 'Buku kuliah', currency: 'IDR', amount: 650_000_00, dueOn: '2027-02-15' }]);
    expect(removeSemesterCost(edited, 'buku')).toEqual([]);
    expect(semesterCostInput(undefined, 'TRY')).toEqual({ name: '', currency: 'TRY', amount: '', dueOn: '', lastDueOn: '', category: '' });
  });

  it('names the field that cannot be read', () => {
    expect(() => applySemesterCostInput([], 'a', { ...input, name: ' ' })).toThrow('Isi nama biayanya dulu, misalnya Buku.');
    expect(() => applySemesterCostInput([], 'a', { ...input, amount: '' })).toThrow('Isi perkiraan jumlahnya dulu.');
    expect(() => applySemesterCostInput([], 'a', { ...input, amount: 'enam' })).toThrow(/^Perkiraan jumlah: /);
    expect(() => applySemesterCostInput([], 'a', { ...input, amount: '0' })).toThrow('Perkiraan jumlah harus lebih dari nol.');
    expect(() => applySemesterCostInput([], 'a', { ...input, dueOn: '' })).toThrow('Isi tanggal jatuh temponya dulu.');
    expect(() => applySemesterCostInput([], 'a', { ...input, lastDueOn: '2026-02-30' })).toThrow('Tanggal semester lalu belum valid.');
    expect(() => applySemesterCostInput([], 'a', { ...input, lastDueOn: '2027-03-01' })).toThrow('Tanggal semester lalu harus sebelum tanggal jatuh tempo.');
  });

  it('lists the categories with expenses, without the uncategorised one', () => {
    expect(semesterCategories(state([entry('a', 1, '2026-09-01', 'Buku'), entry('b', 1, '2026-09-01', 'Alat'), entry('c', 1, '2026-09-01', 'Belum dikategorikan'),
      entry('d', 1, '2026-09-01', 'Gaji', 'bank', 'income')]))).toEqual(['Alat', 'Buku']);
  });
});

describe('MW-335c semester costs as a savings goal', () => {
  const total = { currency: 'IDR' as const, amount: 700_000_00, last: 0, known: 0, costs: 2, firstDue: '2027-02-15' };
  const other = { id: 'tiket', name: 'Tiket contoh', currency: 'IDR' as const, target: 1_00, saved: 0, startMonth: '2026-12', dueOn: '2027-06-01' };

  it('adds a goal due on the earliest cost, planned from this month, then follows the total', () => {
    const made = withSemesterGoal([other], total, '2026-12-23', 'semester');
    expect(made[1]).toEqual({ id: 'semester', name: 'Biaya awal semester', currency: 'IDR', target: 700_000_00, saved: 0, startMonth: '2026-12', dueOn: '2027-02-15' });
    expect(semesterGoalFor(made, total)?.id).toBe('semester');
    expect(semesterGoalFor(made, { ...total, currency: 'TRY' })).toBeUndefined();
    const saved = made.map(goal => goal.id === 'semester' ? { ...goal, saved: 200_000_00 } : goal);
    expect(withSemesterGoal(saved, { ...total, amount: 650_000_00 }, '2027-01-05', 'unused')).toEqual([other, { ...saved[1], target: 650_000_00 }]);
    expect(() => withSemesterGoal(saved, { ...total, amount: 100_000_00 }, '2027-01-05', 'unused')).toThrow(/lebih besar dari total biayanya/);
  });
});
