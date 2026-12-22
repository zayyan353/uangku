import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { SourceDocument } from '../lib/sourceModel';
import DailyCostCard from './DailyCostCard';

const privacy = vi.hoisted(() => ({ hidden: false }));
vi.mock('./PrivacyAmounts', () => ({
  usePrivacyAmounts: () => privacy,
  PrivateAmount: ({ value }: { value: number }) => <span>{privacy.hidden ? '•••' : value}</span>,
}));

// Sample data only.
const doc = (rows: [string, number][]) => ({
  demo: false,
  state: { version: 1, wallets: [{ id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 }],
    entries: rows.map(([date, amount], index) => ({ id: `e${index}`, date, type: 'expense', walletId: 'bank', amount, category: 'Makan', note: '' })) },
}) as unknown as SourceDocument;
const render = (rows: [string, number][]) => renderToStaticMarkup(<DailyCostCard data={doc(rows)} currency="IDR" today="2026-12-16" />);

describe('MW-225a: DailyCostCard', () => {
  it('shows this month per day and the recent average with the change', () => {
    privacy.hidden = false;
    const html = render([['2026-11-10', 300_000], ['2026-12-02', 240_000]]);
    expect(html).toContain('Biaya hidup per hari');
    expect(html).toContain('data-amount="15000" data-days="16"');
    expect(html).toContain('dalam 16 hari pertama Desember 2026.');
    expect(html).toContain('Rata-rata November 2026: <span>10000</span> per hari.');
    expect(html).toContain('Bulan ini 50% lebih tinggi.');
  });

  it('says so when there is nothing to count', () => {
    expect(render([])).toContain('Belum ada pengeluaran IDR terkonfirmasi untuk dihitung.');
  });

  it('keeps amounts and the change out of view when amounts are hidden', () => {
    privacy.hidden = true;
    const html = render([['2026-11-10', 300_000], ['2026-12-02', 240_000]]);
    expect(html).not.toContain('data-amount=');
    expect(html).not.toContain('data-change=');
    expect(html).not.toContain('lebih tinggi');
    privacy.hidden = false;
  });
});
