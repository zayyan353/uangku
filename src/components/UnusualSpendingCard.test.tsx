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
    expect(render(usual)).toContain('Belum ada pengeluaran IDR bulan ini yang jauh di atas biasanya.');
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
