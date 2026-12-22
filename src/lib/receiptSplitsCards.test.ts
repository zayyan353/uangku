import { describe, expect, it } from 'vitest';
import { aiSummaryText } from './aiSummaryText';
import { eventSummary } from './events';
import type { Entry, Wallet } from './finance';
import { kakeiboReport } from './kakeibo';
import { noSpendMonth } from './noSpend';
import { ruleProgress, type SaveRule } from './saveRules';
import type { SourceDocument } from './sourceModel';
import { weeklyRecap } from './weeklyRecap';

// Sample data only. One receipt at the shop is split into food and medicine (MW-253).
const wallet: Wallet = { id: 'a', name: 'Synthetic bank', currency: 'TRY', kind: 'bank', openingBalance: 100_000 };
const expense = (id: string, amount: number, category: string, date: string): Entry =>
  ({ id, amount, type: 'expense', note: 'Toko sintetis', date, walletId: 'a', category });
const data: SourceDocument = { app: 'uangku', version: 1, demo: false, state: { version: 1, wallets: [wallet],
  entries: [expense('struk', 100, 'Belanja', '2026-10-07'), expense('lain', 40, 'Makan', '2026-10-08')] } };
const splits = new Map([['struk', [{ category: 'Makan', amount: 70 }, { category: 'Kesehatan', amount: 30 }]]]);

describe('MW-253: receipt splits on every card that uses categories', () => {
  it('Kakeibo counts each line under its own category and keeps the total', () => {
    const plain = kakeiboReport(data, 'TRY', '2026-10', null), split = kakeiboReport(data, 'TRY', '2026-10', null, undefined, splits);
    expect(plain.categories.map(item => [item.category, item.amount])).toEqual([['Belanja', 100], ['Makan', 40]]);
    expect(split.categories.map(item => [item.category, item.amount])).toEqual([['Makan', 110], ['Kesehatan', 30]]);
    expect(split.expense).toBe(plain.expense);
  });

  it('the weekly recap splits the categories but keeps the receipt as one purchase', () => {
    const week = weeklyRecap(data, 'TRY', '2026-10-11', undefined, splits).at(-1)!;
    expect(week.categories).toEqual([{ category: 'Makan', amount: 110 }, { category: 'Kesehatan', amount: 30 }]);
    expect(week.biggest?.amount).toBe(100);
  });

  it('a no-spend day is spent when one line is in a counted category', () => {
    const state = (month: ReturnType<typeof noSpendMonth>) => month.days.find(day => day.date === '2026-10-07')?.state;
    expect(state(noSpendMonth(data, 'TRY', '2026-10', '2026-10-31', ['Kesehatan']))).toBe('clear');
    expect(state(noSpendMonth(data, 'TRY', '2026-10', '2026-10-31', ['Kesehatan'], splits))).toBe('spent');
    expect(state(noSpendMonth(data, 'TRY', '2026-10', '2026-10-31', ['Belanja'], splits))).toBe('clear');
  });

  it('a category save rule counts the receipt once, by its line', () => {
    const habit: SaveRule = { id: 'r', kind: 'habit', goalId: 'g', match: 'category', value: 'Kesehatan', amount: 1_000, markedThrough: '2026-10-01' };
    expect(ruleProgress(data, habit, 'TRY', '2026-10-31').count).toBe(0);
    expect(ruleProgress(data, habit, 'TRY', '2026-10-31', undefined, splits).count).toBe(1);
    const under: SaveRule = { id: 'u', kind: 'under', goalId: 'g', match: 'category', value: 'Makan', amount: null, markedThrough: '2026-10-04' };
    expect(ruleProgress(data, under, 'TRY', '2026-10-31', undefined, splits).weeks.find(week => week.start === '2026-10-05')?.spent).toBe(110);
  });

  it('an event breaks the receipt into its lines', () => {
    const event = { id: 'e', name: 'Acara sintetis', from: '2026-10-01', to: '2026-10-31', excluded: [] };
    const totals = eventSummary(data.state, event, '2026-10-31', splits).totals[0];
    expect(totals.total).toBe(140);
    expect(totals.categories).toEqual([{ name: 'Makan', total: 110 }, { name: 'Kesehatan', total: 30 }]);
  });

  it('the AI summary names the split categories', () => {
    const text = aiSummaryText(data, { currency: 'TRY', month: '2026-10', today: '2026-10-31', splits });
    expect(text).toContain('Kesehatan');
    expect(text).not.toContain('Belanja');
    expect(aiSummaryText(data, { currency: 'TRY', month: '2026-10', today: '2026-10-31' })).toContain('Belanja');
  });
});
