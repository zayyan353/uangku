import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = readFileSync(new URL('./RecoveryImportView.tsx', import.meta.url), 'utf8');

describe('import preview row names', () => {
  it('names each row by its description and date, never by the internal row id', () => {
    const labels = [...source.matchAll(/aria-label=\{`([^`]*)`\}/g)].map(match => match[1]);
    expect(labels.filter(label => label.includes('${row.id}'))).toEqual([]);
    expect(labels).toEqual(expect.arrayContaining(['Pilih ${rowName}', 'Jenis transaksi ${rowName}', 'Kategori mutasi ${rowName}']));
    expect(source).toContain("const rowName = `${hidden ? 'Keterangan disamarkan' : view.title}, ${formatDate(row.date)}`;");
  });
});

describe('saved import summary', () => {
  it('comes into view after a save and wraps a long wallet name', () => {
    expect(source).toContain("if (lastImport) resultRef.current?.scrollIntoView?.({ block: 'nearest' });");
    expect(source).toContain('<section ref={resultRef} className="panel import-result"');
    const css = readFileSync(new URL('../styles/impor.css', import.meta.url), 'utf8');
    expect(css).toMatch(/\.import-result-copy \{[^}]*overflow-wrap: anywhere;/);
  });
});

describe('a file that was already imported', () => {
  it('says plainly that nothing is left to save', () => {
    expect(source).toContain('currentRows.every(row => row.duplicate) && <p className="notice success" role="status" data-testid="import-all-known">');
    expect(source).toContain('mutasi di file ini sudah tercatat di dompet ini, jadi tidak ada yang perlu disimpan.');
  });
});
