import { describe, expect, it } from 'vitest';
import { readPastedTable } from './pastedTable';
import { parseGenericWithoutBalance } from './genericImport';
import type { Wallet } from './finance';

const wallet: Wallet = { id: 'w', name: 'Dompet sintetis', kind: 'ewallet', currency: 'IDR', openingBalance: 0 };

describe('MW-342a: tables pasted as text', () => {
  it('reads a Markdown table, drops the rule line, keeps escaped pipes and ignores text around it', () => {
    const { table, layout } = readPastedTable([
      'Ini transaksinya:', '',
      '| Tanggal | Keterangan | Nominal |',
      '|:---|---|---:|',
      '| 2026-12-01 | Kopi \\| susu | -25.000 |',
      '| 2026-12-02 | Transfer masuk | 100.000 |',
      '', 'Semoga membantu.',
    ].join('\n'));
    expect(layout).toBe('markdown');
    expect(table.values).toEqual([
      ['Tanggal', 'Keterangan', 'Nominal'],
      ['2026-12-01', 'Kopi | susu', '-25.000'],
      ['2026-12-02', 'Transfer masuk', '100.000'],
    ]);
  });

  it('treats piped lines without a rule line as ordinary text', () => {
    expect(readPastedTable('| a | b\n| 1 | 2').layout).not.toBe('markdown');
  });

  it('reads tab-separated rows copied from a spreadsheet and drops blank lines', () => {
    const { table, layout } = readPastedTable('Tanggal\tKeterangan\tNominal\r\n01/12/2026\tParkir\t-5.000\r\n\r\n02/12/2026\tGaji\t1.000.000\r\n');
    expect(layout).toBe('\t');
    expect(table.values).toHaveLength(3);
    expect(table.values[2]).toEqual(['02/12/2026', 'Gaji', '1.000.000']);
  });

  it('guesses a semicolon, follows a chosen separator and keeps quoted text', () => {
    expect(readPastedTable('a;b\n1;"x; y"').table.values[1]).toEqual(['1', 'x; y']);
    expect(readPastedTable('a;b,c\n1;2,3', ',').table.values).toEqual([['a;b', 'c'], ['1;2', '3']]);
  });

  it('refuses text that is not a table, and very long text', () => {
    expect(() => readPastedTable('cuma satu baris')).toThrow('belum berbentuk tabel');
    expect(() => readPastedTable('   \n\n')).toThrow('belum berbentuk tabel');
    expect(() => readPastedTable('x'.repeat(2 * 1024 * 1024 + 1))).toThrow('maksimal 2 MiB');
  });

  it('feeds the mapper used for files without a balance column', () => {
    const { table } = readPastedTable('| Tanggal | Keterangan | Nominal |\n|---|---|---|\n| 2026-12-01 | Kopi sintetis | -25.000 |\n| 2026-12-02 | Masuk sintetis | 100.000 |');
    const preview = parseGenericWithoutBalance(table, {
      headerRow: 0, dateColumn: 0, descriptionColumn: 1, balanceColumn: -1, amountMode: 'signed', amountColumn: 2,
      dateFormat: 'iso', decimalSeparator: ',', order: 'oldest', confirmedCurrency: 'IDR',
    }, wallet, []);
    expect(preview.rows.map(row => [row.date, row.amount])).toEqual([['2026-12-01', -2_500_000], ['2026-12-02', 10_000_000]]);
    expect(preview.moneyOut).toBe(2_500_000);
  });
});
