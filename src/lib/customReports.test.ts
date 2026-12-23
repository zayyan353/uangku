import { describe, expect, it } from 'vitest';
import type { Entry } from './finance';
import { parseStoredCustomReports, putCustomReport, removeCustomReport, reportDates, runReport, serializeCustomReports, type ReportDefinition, type SavedReport } from './customReports';
import type { SourceDocument } from './sourceModel';

// Sample data only.
let serial = 0;
const entry = (date: string, type: Entry['type'], amount: number, category: string, extra: Partial<Entry> = {}): Entry =>
  ({ id: `r${String(++serial).padStart(4, '0')}`, date, amount, type, walletId: 'a', note: 'Contoh', category, ...extra });
const data = (...entries: Entry[]): SourceDocument => ({ app: 'uangku', version: 1, demo: false, state: { version: 1, entries, wallets: [
  { id: 'a', name: 'Bank A', kind: 'bank', currency: 'TRY', openingBalance: 0 },
  { id: 'b', name: 'Dompet B', kind: 'cash', currency: 'TRY', openingBalance: 0 },
  { id: 'usd', name: 'Bank USD', kind: 'bank', currency: 'USD', openingBalance: 0 },
] } });
const report = (extra: Partial<ReportDefinition>): ReportDefinition =>
  ({ measure: 'expense', group: 'category', currency: 'TRY', range: { last: 3 }, shape: 'bars', ...extra });
const today = '2026-12-16';
const sample = () => data(
  entry('2026-10-02', 'expense', 30_000, 'Makan', { note: 'Makan siang #kampus' }),
  entry('2026-11-05', 'expense', 50_000, 'Belanja', { walletId: 'b', note: 'Pasar #rumah #mingguan' }),
  entry('2026-12-01', 'expense', 20_000, 'Makan'),
  entry('2026-12-03', 'income', 100_000, 'Gaji'),
  entry('2026-12-04', 'income', 10_000, 'Tip', { walletId: 'b' }),
  entry('2026-09-30', 'expense', 99_000, 'Makan'),
  entry('2026-12-20', 'expense', 99_000, 'Makan'),
  entry('2026-11-10', 'expense', 99_000, 'Makan', { walletId: 'usd' }),
  entry('2026-11-11', 'transfer', 99_000, '', { toWalletId: 'b' }),
  entry('2026-11-12', 'unreviewed', -99_000, ''),
  entry('2026-11-13', 'expense', 99_000, 'Makan', { id: 'left-out' }),
);

describe('MW-339a: reportDates', () => {
  it('counts back from this month or keeps fixed dates up to today', () => {
    expect(reportDates({ last: 1 }, today)).toEqual({ from: '2026-12-01', to: today });
    expect(reportDates({ last: 12 }, today)).toEqual({ from: '2026-01-01', to: today });
    expect(reportDates({ from: '2026-03-01', to: '2027-01-31' }, today)).toEqual({ from: '2026-03-01', to: today });
    expect(() => reportDates({ last: 0 }, today)).toThrow('1 sampai 24');
    expect(() => reportDates({ from: '2026-05-01', to: '2026-04-01' }, today)).toThrow('sebelum');
  });
});

describe('MW-339a: runReport', () => {
  const excluded = new Set(['left-out']);
  it('groups spending by category, largest first, with only confirmed rows of one currency in the dates', () => {
    const result = runReport(sample(), report({}), today, { excluded });
    expect(result).toMatchObject({ from: '2026-10-01', to: today, total: 100_000, transactions: 3 });
    expect(result.rows.map(row => [row.label, row.value])).toEqual([['Belanja', 50_000], ['Makan', 50_000]]);
  });

  it('groups income by wallet and spending by tag, a transaction with two tags in both', () => {
    expect(runReport(sample(), report({ measure: 'income', group: 'wallet' }), today, { excluded }).rows.map(row => [row.label, row.value]))
      .toEqual([['Bank A', 100_000], ['Dompet B', 10_000]]);
    const tags = runReport(sample(), report({ group: 'tag' }), today, { excluded });
    expect(tags.rows.map(row => [row.label, row.value])).toEqual([['#mingguan', 50_000], ['#rumah', 50_000], ['#kampus', 30_000], ['Tanpa tag', 20_000]]);
    expect(tags.total).toBe(100_000);
  });

  it('shows every month for net money, including months with nothing', () => {
    const result = runReport(sample(), report({ measure: 'net', group: 'month', range: { from: '2026-09-15', to: '2026-12-31' } }), today, { excluded });
    expect(result.rows.map(row => [row.key, row.income, row.expense, row.value])).toEqual([
      ['2026-09', 0, 99_000, -99_000], ['2026-10', 0, 30_000, -30_000], ['2026-11', 0, 50_000, -50_000], ['2026-12', 110_000, 20_000, 90_000],
    ]);
    expect(result.total).toBe(-89_000);
  });

  it('counts each line of a split receipt in its own category', () => {
    const split = data(entry('2026-12-02', 'expense', 40_000, 'Belanja', { id: 'split' }));
    const splits = new Map([['split', [{ category: 'Makan', amount: 25_000 }, { category: 'Rumah', amount: 15_000 }]]]);
    expect(runReport(split, report({}), today, { splits }).rows.map(row => [row.label, row.value])).toEqual([['Makan', 25_000], ['Rumah', 15_000]]);
    expect(runReport(split, report({ group: 'wallet' }), today, { splits }).rows.map(row => [row.label, row.value])).toEqual([['Bank A', 40_000]]);
  });

  it('is empty when nothing matches', () => {
    expect(runReport(data(), report({ currency: 'EUR' }), today)).toEqual({ from: '2026-10-01', to: today, rows: [], total: 0, transactions: 0 });
  });
});

describe('MW-339a: saved reports', () => {
  const first: SavedReport = { id: 'r1', name: 'Makan per bulan', ...report({ group: 'month', range: { last: 6 } }) };
  it('adds, renames and removes a report, refusing a second with the same name', () => {
    const one = putCustomReport([], { ...first, name: '  Makan   per bulan ' });
    expect(one).toEqual([first]);
    expect(() => putCustomReport(one, { ...first, id: 'r2', name: 'makan PER bulan' })).toThrow('sudah ada');
    const two = putCustomReport(one, { ...first, id: 'r2', name: 'Liburan', range: { from: '2027-01-20', to: '2027-02-05' }, group: 'tag', shape: 'table' });
    expect(putCustomReport(two, { ...first, name: 'Makan tiap bulan' }).map(row => row.name)).toEqual(['Makan tiap bulan', 'Liburan']);
    expect(removeCustomReport(two, 'r1').map(row => row.id)).toEqual(['r2']);
    expect(() => putCustomReport([], { ...first, name: ' ' })).toThrow('Isi nama');
  });

  it('stores canonical text, removes the key when empty and refuses unknown or damaged text', () => {
    expect(serializeCustomReports([])).toBeNull();
    expect(parseStoredCustomReports(serializeCustomReports([first]))).toEqual([first]);
    expect(parseStoredCustomReports(null)).toEqual([]);
    expect(() => parseStoredCustomReports('{')).toThrow('tidak dapat dibaca');
    expect(() => parseStoredCustomReports(JSON.stringify([{ ...first, colour: 'red' }]))).toThrow('isi tidak dikenal');
    expect(() => parseStoredCustomReports(JSON.stringify([{ ...first, range: { last: 6, from: '2026-01-01' } }]))).toThrow('rentang');
    expect(() => parseStoredCustomReports(JSON.stringify([first, first]))).toThrow('id tidak valid');
  });
});
