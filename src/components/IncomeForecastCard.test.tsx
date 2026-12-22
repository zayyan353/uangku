import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { Entry } from '../lib/finance';
import type { SourceDocument } from '../lib/sourceModel';
import IncomeForecastCard from './IncomeForecastCard';

const privacy = vi.hoisted(() => ({ hidden: false }));
vi.mock('./PrivacyAmounts', () => ({
  usePrivacyAmounts: () => privacy,
  PrivateAmount: ({ value }: { value: number }) => <span>{privacy.hidden ? '•••' : value}</span>,
}));

// Sample data only.
const doc = (rows: [string, number, string][]) => ({
  app: 'uangku', version: 1, demo: false,
  state: { version: 1, wallets: [{ id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 }],
    entries: rows.map(([date, amount, note], index): Entry => ({ id: `e${index}`, date, type: 'income', walletId: 'bank', amount, category: 'Pemasukan', note })) },
}) as SourceDocument;
const salary: [string, number, string][] = [['2026-09-25', 300_000, 'Gaji Contoh'], ['2026-10-25', 300_000, 'Gaji Contoh'], ['2026-11-25', 300_000, 'Gaji Contoh']];
const render = (rows: [string, number, string][]) => renderToStaticMarkup(<IncomeForecastCard data={doc(rows)} currency="IDR" today="2026-12-16" />);

describe('MW-226a: IncomeForecastCard', () => {
  it('shows the recurring estimate, its sources and the recent average', () => {
    privacy.hidden = false;
    const html = render(salary);
    expect(html).toContain('Perkiraan pemasukan bulan depan');
    expect(html).toContain('data-amount="300000" data-basis="recurring"');
    expect(html).toContain('bonus atau kerja lepas, tidak dihitung; rata-rata di bawah memasukkan semuanya');
    expect(html).toContain(' di Januari 2027');
    expect(html).toContain('<strong>gaji contoh</strong> · Bank contoh · tiap bulan');
    expect(html).toContain('Rata-rata pemasukan September 2026 sampai November 2026: <span>300000</span> per bulan.');
  });

  it('says when it falls back to the average, and when there is nothing to read', () => {
    expect(render([['2026-11-03', 50_000, 'Proyek']])).toContain('Belum ada pemasukan yang tampak rutin');
    expect(render([])).toContain('Belum ada pemasukan IDR terkonfirmasi untuk diperkirakan.');
  });

  it('writes no amount attributes when amounts are hidden', () => {
    privacy.hidden = true;
    const html = render(salary);
    expect(html).not.toContain('data-amount=');
    expect(html).toContain('•••');
    privacy.hidden = false;
  });
});
