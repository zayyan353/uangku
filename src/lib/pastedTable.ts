import { parseStatementCsv, type GenericTable } from './genericImport';
import { guessCsvSeparator } from './genericImportHints';

/** How the pasted rows were split: a Markdown table, or a separator of the CSV reader. */
type PastedLayout = 'markdown' | ',' | ';' | '\t';
export interface PastedTable { table: GenericTable; layout: PastedLayout }

const MAX_TEXT = 2 * 1024 * 1024;
const fail = (text: string): never => { throw new Error(text); };
const isRule = (cells: readonly string[]) => cells.length > 0 && cells.every(cell => /^:?-{3,}:?$/.test(cell));

/** Rows of a Markdown table (`| a | b |`). Escaped pipes (`\|`) stay in the cell; the `|---|` rule line is dropped. */
function markdownRows(lines: readonly string[]): string[][] {
  const rows: string[][] = [];
  for (const line of lines) {
    let inner = line.trim();
    if (inner.startsWith('|')) inner = inner.slice(1);
    if (inner.endsWith('|') && !inner.endsWith('\\|')) inner = inner.slice(0, -1);
    const cells: string[] = [];
    let cell = '';
    for (let index = 0; index < inner.length; index++) {
      if (inner[index] === '\\' && inner[index + 1] === '|') { cell += '|'; index++; }
      else if (inner[index] === '|') { cells.push(cell.trim()); cell = ''; }
      else cell += inner[index];
    }
    cells.push(cell.trim());
    if (!isRule(cells)) rows.push(cells);
  }
  return rows;
}

/**
 * MW-342a (idea 111): a table pasted as text (copied from a spreadsheet, a note, a chat or a
 * Markdown table) becomes one table for the general import mapper. Nothing is sent anywhere;
 * cells stay text, so numbers and dates go through the same checks as a CSV file.
 * A Markdown table needs its `|---|` rule line. Lines outside the table (a title, a blank line) are left out only around a Markdown table;
 * for other layouts the "Baris judul kolom" choice skips them, as it does for files.
 */
export function readPastedTable(text: string, separator?: ',' | ';' | '\t'): PastedTable {
  if (new TextEncoder().encode(text).length > MAX_TEXT) fail('Teks yang ditempel maksimal 2 MiB. Tempel sebagian dulu.');
  const clean = text.replace(/^\uFEFF/, '').replace(/\u00a0/g, ' ');
  const lines = clean.split(/\r?\n/);
  const piped = lines.filter(line => line.trim().startsWith('|') && line.trim().length > 1);
  let rows: string[][], layout: PastedLayout;
  if (!separator && piped.length >= 2 && piped.some(line => markdownRows([line]).length === 0)) {
    rows = markdownRows(piped); layout = 'markdown';
  } else {
    layout = separator ?? guessCsvSeparator(clean) ?? (clean.includes('\t') ? '\t' : ',');
    rows = parseStatementCsv(clean, layout);
  }
  rows = rows.map(row => row.map(cell => cell.trim())).filter(row => row.some(cell => cell !== ''));
  if (rows.length < 2) fail('Teks yang ditempel belum berbentuk tabel. Tempel judul kolom dan minimal satu baris transaksi, dipisah tab, koma, titik koma, atau garis tegak |.');
  if (rows.length > 50_101) fail('Teks yang ditempel melebihi 50.000 transaksi. Tempel sebagian dulu.');
  return { table: { id: 'pasted', name: 'Teks yang ditempel', values: rows, formulas: new Set() }, layout };
}
