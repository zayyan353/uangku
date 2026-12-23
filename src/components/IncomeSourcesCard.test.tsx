import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { Entry } from '../lib/finance';
import type { SourceDocument } from '../lib/sourceModel';
import IncomeSourcesCard from './IncomeSourcesCard';

const privacy = vi.hoisted(() => ({ hidden: false }));
vi.mock('./PrivacyAmounts', () => ({
  usePrivacyAmounts: () => privacy,
  PrivateAmount: ({ value }: { value: number }) => <span>{privacy.hidden ? '•••' : value}</span>,
}));

// Sample data only.
const doc = (rows: [string, number, string][]) => ({
  app: 'uangku', version: 1, demo: false,
  state: { version: 1, wallets: [{ id: 'bank', name: 'Bank contoh', currency: 'TRY', kind: 'bank', openingBalance: 0 }],
    entries: rows.map(([date, amount, category], index): Entry => ({ id: `e${index}`, date, type: 'income', walletId: 'bank', amount, category, note: 'Contoh' })) },
}) as SourceDocument;
const render = (rows: [string, number, string][], today = '2026-12-16') => renderToStaticMarkup(<IncomeSourcesCard data={doc(rows)} currency="TRY" today={today} />);
const salaryAndTips: [string, number, string][] = [
  ['2026-10-05', 80_000, 'Gaji'], ['2026-11-05', 80_000, 'Gaji'], ['2026-10-20', 10_000, 'Tip'], ['2026-11-20', 30_000, 'Tip'],
];

describe('MW-336a: IncomeSourcesCard', () => {
  it('lists each source with its share, steadiness and average', () => {
    privacy.hidden = false;
    const html = render(salaryAndTips);
    expect(html).toContain('Pemasukan per sumber');
    expect(html).toContain('Dari pemasukan Oktober 2026 sampai November 2026, dipisah menurut kategorinya.');
    expect(html).toContain('<strong>Gaji</strong> · 80% · stabil tiap bulan');
    expect(html).toContain('<strong>Tip</strong> · 20% · tiap bulan, jumlahnya naik turun');
    expect(html).toContain('<span>80000</span> per bulan');
    expect(html).not.toContain('income-sources-hint');
  });

  it('hides names and amounts in privacy mode', () => {
    privacy.hidden = true;
    const html = render(salaryAndTips);
    expect(html).toContain('<strong>Sumber 1</strong>');
    expect(html).not.toContain('Gaji');
    expect(html).not.toContain('data-amount');
    privacy.hidden = false;
  });

  it('suggests splitting one category, and waits for a full month', () => {
    expect(render([['2026-11-05', 80_000, 'Pemasukan']])).toContain('Semua pemasukan ada di satu kategori.');
    const early = render([['2026-12-05', 80_000, 'Gaji']]);
    expect(early).toContain('Belum ada bulan yang selesai.');
    expect(early).not.toContain('per bulan');
    expect(render([])).toContain('Belum ada pemasukan TRY terkonfirmasi untuk dipisah per sumber.');
  });
});
