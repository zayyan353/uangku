import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
const privacy = vi.hoisted(() => ({ hidden: false }));
vi.mock('./PrivacyAmounts', () => ({ usePrivacyAmounts: () => privacy }));
const { default: FrequentPlacesCard, FrequentPlacesBody } = await import('./FrequentPlacesCard');
import { type Entry } from '../lib/finance';
import { type SourceDocument } from '../lib/sourceModel';

const entry = (id: string, date: string, category: string): Entry => ({ id, type: 'expense', date, walletId: 'kas', amount: 2500000, category, note: 'Kopi Contoh' });
const data = (entries: Entry[]): SourceDocument => ({ app: 'uangku', version: 1, demo: false, state: { version: 1, entries,
  wallets: [{ id: 'kas', kind: 'cash', currency: 'IDR', name: 'Kas', openingBalance: 0 }] } });
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').replaceAll('&amp;', '&').trim();
const coffees = [entry('1', '2026-12-01', 'Makan & minum'), entry('2', '2026-12-04', 'Makan & minum'), entry('3', '2026-12-09', 'Belanja')];
const points = coffees.map((row, index) => ({ entryId: row.id, lat: -7.25 + index * 0.0001, lon: 112.75 }));

describe('places visited often (MW-348c, idea 113)', () => {
  it('stays folded until opened', () => {
    expect(text(renderToStaticMarkup(<FrequentPlacesCard data={data(coffees)} rows={points} error="" />))).not.toContain('kopi contoh');
  });

  it('lists each place with its visits, its usual category and the last visit', () => {
    expect(text(renderToStaticMarkup(<FrequentPlacesBody data={data(coffees)} rows={points} error="" />)))
      .toBe('1 kopi contoh 3 transaksi · paling sering Makan & minum (2 dari 3) · terakhir 9 Des 2026');
  });

  it('names no place in privacy mode', () => {
    privacy.hidden = true;
    try { expect(text(renderToStaticMarkup(<FrequentPlacesBody data={data(coffees)} rows={points} error="" />))).toContain('1 Tempat 1 3 transaksi'); }
    finally { privacy.hidden = false; }
  });

  it('says how a place gets listed when there is none yet', () => {
    expect(text(renderToStaticMarkup(<FrequentPlacesBody data={data(coffees)} rows={[]} error="" />))).toContain('tekan “Simpan lokasi sekarang”');
    expect(text(renderToStaticMarkup(<FrequentPlacesBody data={data(coffees)} rows={points.slice(0, 2)} error="" />))).toContain('Belum ada tempat dengan 3 transaksi atau lebih.');
    expect(text(renderToStaticMarkup(<FrequentPlacesBody data={data(coffees)} rows={points} error="Lokasi transaksi tersimpan tidak dapat dibaca." />))).toBe('Lokasi transaksi tersimpan tidak dapat dibaca.');
  });
});
