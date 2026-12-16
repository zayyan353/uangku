import { describe, expect, it } from 'vitest';
import { markRule, newSaveRule, parseStoredSaveRules, removeSaveRule, ruleProgress, serializeSaveRules, type SaveRule } from './saveRules';
import type { SavingsGoal } from './savingsGoals';
import type { SourceDocument } from './sourceModel';

// Sample data only.
const goal: SavingsGoal = { id: 'g1', name: 'Tiket contoh', currency: 'IDR', target: 100_000_000, saved: 0, startMonth: '2026-12', dueOn: '2027-06-01' };
const expense = (id: string, date: string, amount: number, category: string, note = '', walletId = 'bank') =>
  ({ id, date, type: 'expense', walletId, amount, category, note });
const doc = (entries: unknown[]) => ({
  demo: false,
  state: {
    version: 1,
    wallets: [
      { id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 },
      { id: 'usd', name: 'Dolar contoh', currency: 'USD', kind: 'bank', openingBalance: 0 },
    ],
    entries,
  },
}) as unknown as SourceDocument;
const habit: SaveRule = { id: 'r1', kind: 'habit', goalId: 'g1', match: 'category', value: 'Kopi', amount: 1_000_000, markedThrough: '2026-12-10' };

describe('MW-206a: saving rules', () => {
  it('round-trips the list and removes the key when empty', () => {
    const raw = serializeSaveRules([habit]);
    expect(parseStoredSaveRules(raw)).toEqual([habit]);
    expect(serializeSaveRules([])).toBeNull();
    expect(parseStoredSaveRules(null)).toEqual([]);
    expect(() => parseStoredSaveRules('{')).toThrow('Aturan nabung tersimpan tidak dapat dibaca.');
    expect(() => parseStoredSaveRules(JSON.stringify([{ ...habit, extra: 1 }]))).toThrow('isi tidak dikenal');
    expect(() => parseStoredSaveRules(JSON.stringify([{ ...habit, kind: 'under' }]))).toThrow('aturan hemat tidak valid');
  });

  it('starts counting from the day a rule is made', () => {
    const [made] = newSaveRule([], { kind: 'habit', goalId: 'g1', match: 'category', value: '  Kopi ', amount: '10.000' }, goal, '2026-12-16', 'r1');
    expect(made).toEqual({ id: 'r1', kind: 'habit', goalId: 'g1', match: 'category', value: 'Kopi', amount: 1_000_000, markedThrough: '2026-12-15' });
    const [under] = newSaveRule([], { kind: 'under', goalId: 'g1', match: 'category', value: 'Makan', amount: '' }, goal, '2026-12-16', 'r2');
    expect(under).toMatchObject({ kind: 'under', amount: null, markedThrough: '2026-12-13' });
    expect(() => newSaveRule([], { kind: 'habit', goalId: 'x', match: 'category', value: 'Kopi', amount: '1' }, undefined, '2026-12-16', 'r3')).toThrow('Pilih target tabungan.');
    expect(() => newSaveRule([], { kind: 'habit', goalId: 'g1', match: 'category', value: 'Kopi', amount: 'nol' }, goal, '2026-12-16', 'r3')).toThrow('Isi nominal positif dalam IDR');
    expect(() => newSaveRule([], { kind: 'habit', goalId: 'g1', match: 'place', value: ' ', amount: '1' }, goal, '2026-12-16', 'r3')).toThrow('Isi nama tempatnya.');
  });

  it('counts each matching purchase after the last mark, in the goal currency only', () => {
    const data = doc([
      expense('a', '2026-12-10', 3_000_000, 'Kopi'),
      expense('b', '2026-12-11', 3_000_000, 'Kopi'),
      expense('c', '2026-12-15', 2_500_000, 'Kopi'),
      expense('d', '2026-12-17', 3_000_000, 'Kopi'),
      expense('e', '2026-12-12', 400, 'Kopi', '', 'usd'),
      expense('f', '2026-12-12', 9_000_000, 'Makan'),
    ]);
    expect(ruleProgress(data, habit, 'IDR', '2026-12-16')).toEqual({ amount: 2_000_000, count: 2, through: '2026-12-16', weeks: [] });
    const place: SaveRule = { ...habit, match: 'place', value: 'Kedai contoh' };
    const notes = doc([expense('a', '2026-12-11', 1, 'Makan', 'Kedai contoh'), expense('b', '2026-12-12', 1, 'Makan', 'Toko lain')]);
    expect(ruleProgress(notes, place, 'IDR', '2026-12-16')).toMatchObject({ amount: 1_000_000, count: 1 });
  });

  it('sets aside what a finished week stayed under the usual of the eight weeks before', () => {
    const before = ['2026-10-05', '2026-10-12', '2026-10-19', '2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23']
      .map((date, index) => expense(`w${index}`, date, 1_000_000, 'Makan'));
    const data = doc([...before, expense('x', '2026-12-01', 400_000, 'Makan'), expense('y', '2026-12-08', 2_000_000, 'Makan'), expense('z', '2026-12-15', 1, 'Makan')]);
    const rule: SaveRule = { id: 'r2', kind: 'under', goalId: 'g1', match: 'category', value: 'Makan', amount: null, markedThrough: '2026-11-29' };
    const progress = ruleProgress(data, rule, 'IDR', '2026-12-16');
    expect(progress.weeks).toEqual([
      { start: '2026-11-30', spent: 400_000, usual: 1_000_000, saved: 600_000 },
      { start: '2026-12-07', spent: 2_000_000, usual: 925_000, saved: 0 },
    ]);
    expect(progress).toMatchObject({ amount: 600_000, count: 1, through: '2026-12-13' });
  });

  it('moves the count forward when marked, and removes a rule', () => {
    expect(markRule([habit], 'r1', '2026-12-16')[0].markedThrough).toBe('2026-12-16');
    expect(() => markRule([habit], 'gone', '2026-12-16')).toThrow('Aturan ini sudah tidak ada.');
    expect(removeSaveRule([habit], 'r1')).toEqual([]);
  });
});
