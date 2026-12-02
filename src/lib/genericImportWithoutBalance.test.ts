import { describe, expect, it } from 'vitest';
import { appendPlainEntries, parseGenericStatement, parseGenericWithoutBalance, plainPreviewStillCurrent, type GenericMapping, type GenericTable } from './genericImport';
import { walletBalance, type Entry, type State, type Wallet } from './finance';
import { parseBackupText, serializeBackup } from './storage';
import { entryReviewStatus } from './reviewStatus';

// MW-135: synthetic files only. A file without a running balance becomes ordinary records, never bank facts.
const wallet: Wallet = { id: 'bank', name: 'Synthetic bank', currency: 'EUR', kind: 'bank', openingBalance: 5000 };
const mapping = (patch: Partial<GenericMapping> = {}): GenericMapping => ({ headerRow: 0, dateColumn: 0, descriptionColumn: 1,
  amountMode: 'signed', amountColumn: 2, balanceColumn: -1, dateFormat: 'iso', decimalSeparator: '.', order: 'oldest', confirmedCurrency: 'EUR', ...patch });
const table = (values: unknown[][] = [
  ['Date', 'Description', 'Amount'],
  ['2026-10-03', 'Synthetic salary', '1000.50'],
  ['2026-10-01', 'Synthetic grocery', '-10.25'],
  ['2026-10-02', 'Synthetic grocery', '-10.25'],
]): GenericTable => ({ id: 'csv', name: 'Synthetic', values, formulas: new Set() });
const state = (entries: Entry[] = []): State => ({ version: 1, wallets: [wallet], entries });
let counter = 0;
const id = () => `plain-${++counter}`;

describe('generic import without a balance column (MW-135)', () => {
  it('reads rows without a balance column and derives no balance', () => {
    const preview = parseGenericWithoutBalance(table(), mapping(), wallet, []);
    expect(preview.rows.map(row => [row.date, row.amount, row.note, row.likelyRecorded])).toEqual([
      ['2026-10-03', 100050, 'Synthetic salary', false],
      ['2026-10-01', -1025, 'Synthetic grocery', false],
      ['2026-10-02', -1025, 'Synthetic grocery', false],
    ]);
    expect(preview.period).toEqual({ start: '2026-10-01', end: '2026-10-03' });
    expect(preview.moneyIn).toBe(100050);
    expect(preview.moneyOut).toBe(2050);
    expect(preview).not.toHaveProperty('openingBalance');
    expect(preview).not.toHaveProperty('closingBalance');
  });

  it('keeps the bank statement path strict: a balance column is still required there', () => {
    expect(() => parseGenericStatement(table(), mapping(), wallet, [])).toThrow(/saldo berjalan wajib ada/);
  });

  it('supports debit and credit columns and keeps a reference in the note', () => {
    const preview = parseGenericWithoutBalance(table([
      ['Tanggal', 'Keterangan', 'Debit', 'Kredit', 'Ref'],
      ['01/10/2026', 'Synthetic fee', '2,50', '', 'A-1'],
      ['02/10/2026', 'Synthetic refund', '', '7,00', ''],
    ]), mapping({ amountMode: 'debit-credit', amountColumn: undefined, debitColumn: 2, creditColumn: 3, referenceColumn: 4, dateFormat: 'dmy', decimalSeparator: ',' }), wallet, []);
    expect(preview.rows.map(row => [row.date, row.amount, row.note])).toEqual([
      ['2026-10-01', -250, 'Synthetic fee · Ref A-1'],
      ['2026-10-02', 700, 'Synthetic refund'],
    ]);
  });

  it('rejects invalid rows with the row number, like the bank path', () => {
    expect(() => parseGenericWithoutBalance(table([['Date', 'Description', 'Amount'], ['2026-10-01', 'Synthetic', '0']]), mapping(), wallet, [])).toThrow(/Baris 2: Nominal nol/);
    expect(() => parseGenericWithoutBalance(table(), mapping({ confirmedCurrency: 'USD' }), wallet, [])).toThrow(/Mata uang file/);
    expect(() => parseGenericWithoutBalance(table(), mapping({ amountColumn: 1 }), wallet, [])).toThrow(/posisi berbeda/);
    expect(() => parseGenericWithoutBalance(table(), mapping(), { ...wallet, kind: 'cash' }, [])).toThrow(/Mata uang file/);
  });

  it('marks rows that look already recorded, once per existing record', () => {
    const existing: Entry[] = [
      { id: 'e1', date: '2026-10-01', type: 'expense', walletId: 'bank', amount: 1025, category: 'Belanja', note: 'Synthetic grocery' },
      { id: 'e2', date: '2026-10-02', type: 'expense', walletId: 'other', amount: 1025, category: 'Belanja', note: 'Synthetic grocery' },
    ];
    const rows = parseGenericWithoutBalance(table([
      ['Date', 'Description', 'Amount'],
      ['2026-10-01', 'Synthetic grocery', '-10.25'],
      ['2026-10-01', 'Synthetic grocery', '-10.25'],
      ['2026-10-02', 'Synthetic grocery', '-10.25'],
    ]), mapping(), wallet, existing).rows;
    expect(rows.map(row => row.likelyRecorded)).toEqual([true, false, false]);
  });

  it('notices records saved after the preview was made', () => {
    const grocery: Entry = { id: 'e1', date: '2026-10-01', type: 'expense', walletId: 'bank', amount: 1025, category: 'Belanja', note: 'Synthetic grocery' };
    const rows = parseGenericWithoutBalance(table(), mapping(), wallet, []).rows;
    expect(plainPreviewStillCurrent(rows, [], 'bank')).toBe(true);
    // Another wallet's record does not matter; the same record in this wallet does.
    expect(plainPreviewStillCurrent(rows, [{ ...grocery, walletId: 'other' }], 'bank')).toBe(true);
    expect(plainPreviewStillCurrent(rows, [grocery], 'bank')).toBe(false);
    const marked = parseGenericWithoutBalance(table(), mapping(), wallet, [grocery]).rows;
    expect(plainPreviewStillCurrent(marked, [grocery], 'bank')).toBe(true);
    // A deleted record also makes the marks stale.
    expect(plainPreviewStillCurrent(marked, [], 'bank')).toBe(false);
  });

  it('saves ordinary records only: no bank identity, no import batch, opening balance unchanged', () => {
    const before = state([{ id: 'keep', date: '2026-09-01', type: 'income', walletId: 'bank', amount: 100, category: 'Gaji', note: 'Synthetic old' }]);
    const preview = parseGenericWithoutBalance(table(), mapping(), wallet, before.entries);
    const { state: after, entries } = appendPlainEntries(before, wallet, preview.rows, id);
    expect(after.wallets).toEqual(before.wallets);
    expect(after.entries.slice(0, 1)).toEqual(before.entries);
    expect(entries).toHaveLength(3);
    for (const entry of entries) {
      expect(entry).not.toHaveProperty('sourceKey');
      expect(entry).not.toHaveProperty('toSourceKey');
      expect(entry).not.toHaveProperty('importBatch');
      expect(entry.category).toBe('Belum dikategorikan');
      expect(entryReviewStatus(entry).pending).toBe(true);
    }
    expect(walletBalance(after, 'bank')).toBe(5000 + 100 + 100050 - 1025 - 1025);
  });

  it('round-trips through the existing backup format', () => {
    const preview = parseGenericWithoutBalance(table(), mapping(), wallet, []);
    const { state: after } = appendPlainEntries(state(), wallet, preview.rows, id);
    const data = { app: 'uangku' as const, version: 1 as const, demo: false, state: after };
    const restored = parseBackupText(serializeBackup(data));
    expect(restored.state).toEqual(after);
  });

  it('refuses a changed wallet, an empty selection, a mismatched type and a reused id', () => {
    const rows = parseGenericWithoutBalance(table(), mapping(), wallet, []).rows;
    expect(() => appendPlainEntries({ ...state(), wallets: [] }, wallet, rows, id)).toThrow(/Dompet tujuan berubah/);
    expect(() => appendPlainEntries({ ...state(), wallets: [{ ...wallet, currency: 'USD' }] }, wallet, rows, id)).toThrow(/Dompet tujuan berubah/);
    expect(() => appendPlainEntries(state(), wallet, [], id)).toThrow(/Belum ada baris/);
    expect(() => appendPlainEntries(state(), wallet, [{ ...rows[0], type: 'expense' }], id)).toThrow(/tidak cocok/);
    const taken = state([{ id: 'same', date: '2026-09-01', type: 'income', walletId: 'bank', amount: 1, category: 'Gaji', note: 'x' }]);
    expect(() => appendPlainEntries(taken, wallet, rows, () => 'same')).toThrow(/ID ini sudah/);
  });
});
