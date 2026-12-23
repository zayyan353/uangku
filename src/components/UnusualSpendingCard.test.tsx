import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { SourceDocument } from '../lib/sourceModel';
import UnusualSpendingCard from './UnusualSpendingCard';

const privacy = vi.hoisted(() => ({ hidden: false }));
vi.mock('./PrivacyAmounts', () => ({
  usePrivacyAmounts: () => privacy,
  PrivateAmount: ({ value }: { value: number }) => <span>{privacy.hidden ? '•••' : value}</span>,
}));

// Sample data only.
const doc = (amounts: [string, number][]) => ({
  demo: false,
  state: { version: 1, wallets: [{ id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 }],
    entries: amounts.map(([date, amount], index) => ({ id: `e${index}`, date, type: 'expense', walletId: 'bank', amount, category: 'Makan', note: index === 5 ? 'Restoran contoh' : '' })) },
}) as unknown as SourceDocument;
const usual: [string, number][] = [['2026-10-01', 50_000], ['2026-10-15', 40_000], ['2026-11-01', 60_000], ['2026-11-10', 50_000], ['2026-11-20', 45_000]];
const render = (rows: [string, number][]) => renderToStaticMarkup(<UnusualSpendingCard data={doc(rows)} currency="IDR" today="2026-12-16" />);

describe('MW-224a: UnusualSpendingCard', () => {
  it('lists the expense with its category, place and how far above usual it is', () => {
    privacy.hidden = false;
    const html = render([...usual, ['2026-12-05', 210_000]]);
    expect(html).toContain('Pengeluaran gak biasa');
    expect(html).toContain('data-amount="210000"');
    expect(html).toContain('data-typical="50000"');
    expect(html).toContain('5 Des 2026 · Restoran contoh');
    expect(html).toContain('sekitar 4,2× biasanya (<span>50000</span>)');
  });

  it('says so when nothing stands out', () => {
    expect(render([...usual, ['2026-12-05', 55_000]])).toContain('Belum ada pengeluaran IDR bulan ini yang jauh di atas biasanya. 1 dari 1 pengeluaran sudah dibandingkan.');
  });

  it('MW-301: names the month, tells an empty month and a month without history apart, and opens the rest', () => {
    const empty = render(usual);
    expect(empty).toContain('Desember 2026 sampai 16 Des 2026 · semua dompet IDR');
    expect(empty).toContain('Belum ada pengeluaran IDR terkonfirmasi di Desember 2026 sampai hari ini.');
    expect(render([['2026-12-05', 210_000]])).toContain('1 pengeluaran bulan ini belum bisa dibandingkan: kategorinya belum punya 5 catatan dalam 6 bulan sebelum Desember 2026.');
    const many = render([...usual, ...Array.from({ length: 7 }, (_, index): [string, number] => [`2026-12-0${index + 1}`, 200_000 + index * 10_000])]);
    expect(many.match(/data-testid="unusual-item"/g)).toHaveLength(5);
    expect(many).toContain('Tampilkan 2 lagi');
  });

  it('keeps amounts, the place and the ratio out of view when amounts are hidden', () => {
    privacy.hidden = true;
    const html = render([...usual, ['2026-12-05', 210_000]]);
    expect(html).not.toContain('data-amount=');
    expect(html).not.toContain('Restoran contoh');
    expect(html).not.toContain('×');
    expect(html).toContain('jauh di atas biasanya');
    privacy.hidden = false;
  });
});
