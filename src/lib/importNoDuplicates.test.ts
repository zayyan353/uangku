/**
 * MW-346a (idea 117): the owner asked for statement imports that never double a transaction, while genuine
 * twins stay. Uangku already had this; these tests pin the promise down end to end, with made-up statements.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseGenericStatement, type GenericMapping, type GenericTable } from './genericImport';
import { walletBalance, type Wallet } from './finance';
import { prepareSourcedImport } from './sourceCommands';
import type { SourceDocument } from './sourceModel';
import type { ImportPreview } from './importer';

const at = '2026-12-23T12:00:00Z';
const wallet: Wallet = { id: 'bank', name: 'Synthetic bank', currency: 'EUR', kind: 'bank', openingBalance: 0 };
const empty: SourceDocument = { app: 'uangku', version: 1, demo: false, state: { version: 1, wallets: [wallet], entries: [] } };
const mapping: GenericMapping = { headerRow: 0, dateColumn: 0, descriptionColumn: 1, amountMode: 'signed', amountColumn: 2, balanceColumn: 3,
  referenceColumn: 4, currencyColumn: 5, dateFormat: 'iso', decimalSeparator: '.', order: 'oldest', confirmedCurrency: 'EUR' };
const header = ['Date', 'Description', 'Amount', 'Balance', 'Reference', 'Currency'];
// Two equal coffees on 2 Dec are genuine twins: the bank tells them apart by the running balance.
const all = [
  ['2026-12-01', 'Synthetic salary', '500.00', '600.00', '', 'EUR'],
  ['2026-12-02', 'Synthetic coffee', '-3.00', '597.00', '', 'EUR'],
  ['2026-12-02', 'Synthetic coffee', '-3.00', '594.00', '', 'EUR'],
  ['2026-12-03', 'Synthetic bus', '-2.00', '592.00', '', 'EUR'],
  ['2026-12-04', 'Synthetic bread', '-1.50', '590.50', '', 'EUR'],
];
const table = (rows: string[][]): GenericTable => ({ id: 'csv', name: 'Synthetic', values: [header, ...rows], formulas: new Set() });
const read = (data: SourceDocument, rows: string[][]) => parseGenericStatement(table(rows), mapping, data.state.wallets[0], data.state.entries);
function save(data: SourceDocument, preview: ImportPreview, batch: string): SourceDocument {
  const result = prepareSourcedImport(data, data.state.wallets[0], preview, {}, true, batch, at);
  if (result.status !== 'ready') throw new Error(JSON.stringify(result.status));
  return result.data;
}
const balance = (data: SourceDocument) => walletBalance(data.state, wallet.id);

describe('MW-346a statement imports without doubles (idea 117)', () => {
  const first = save(empty, read(empty, all.slice(0, 3)), 'first');

  it('keeps genuine twins: both equal coffees of one day are recorded', () => {
    expect(first.state.entries.filter(entry => entry.note.includes('coffee'))).toHaveLength(2);
    expect(balance(first)).toBe(59400);
  });

  it('marks every row of the same file read again as already recorded, and adds nothing', () => {
    const again = read(first, all.slice(0, 3));
    expect(again.rows.every(row => row.duplicate && !row.selected)).toBe(true);
    expect(again.rows.filter(row => row.selected)).toHaveLength(0);
  });

  it('adds only the new days of an overlapping period, and both twins stay single', () => {
    const overlap = read(first, all.slice(1));
    expect(overlap.rows.map(row => row.duplicate)).toEqual([true, true, false, false]);
    const next = save(first, overlap, 'overlap');
    expect(next.state.entries).toHaveLength(5);
    expect(next.state.entries.filter(entry => entry.note.includes('coffee'))).toHaveLength(2);
    expect(balance(next)).toBe(59050);
  });

  it('keeps the statement in this browser: the reading and saving code makes no network call', () => {
    for (const name of ['importer.ts', 'genericImport.ts', 'jagoStatement.ts', 'sourceCommands.ts', 'importCommit.ts', 'fileRead.ts', 'fileRead.worker.ts', 'fileReadThread.ts']) {
      const code = readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');
      expect(code, name).not.toMatch(/\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource/);
    }
  });
});
