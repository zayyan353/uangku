import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Entry } from '../lib/finance';
import type { SourceDocument } from '../lib/sourceModel';
import AgeOfMoneyCard from './AgeOfMoneyCard';

// Sample data only.
const row = (id: string, type: Entry['type'], amount: number, date: string): Entry => ({ id, type, amount, date, category: '', note: '', walletId: 'bank' });
const doc = (entries: Entry[], openingBalance = 0) => ({ app: 'uangku', version: 1, demo: false, state: { version: 1, entries,
  wallets: [{ id: 'bank', name: 'Bank contoh', kind: 'bank', currency: 'IDR', openingBalance }] } }) as unknown as SourceDocument;
const buys = (count: number, date: string) => Array.from({ length: count }, (_, index) => row(`b${index}`, 'expense', 1_000, date));
const render = (data: SourceDocument) => renderToStaticMarkup(<AgeOfMoneyCard data={data} currency="IDR" today="2026-02-28" />);

describe('MW-304: AgeOfMoneyCard', () => {
  it('explains the number it shows', () => {
    const html = render(doc([row('pay', 'income', 50_000, '2026-01-01'), ...buys(10, '2026-01-15')]));
    expect(html).toContain('14 hari');
    expect(html).toContain('Uang yang kamu pakai belakangan ini rata-rata sudah 14 hari ada di rekening sebelum dipakai.');
  });

  it('says how many traceable purchases are still missing', () => {
    const html = render(doc([row('pay', 'income', 50_000, '2026-01-01'), ...buys(3, '2026-01-15')]));
    expect(html).toContain('Belum cukup data');
    expect(html).toContain('Baru 3 dari 10 pengeluaran yang bisa ditelusuri asal uangnya.');
  });
});
