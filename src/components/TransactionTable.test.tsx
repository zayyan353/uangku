import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Entry } from '../lib/finance';
import type { SourceDocument } from '../lib/sourceModel';
vi.mock('./PrivacyAmounts', async importOriginal => {
  const actual = await importOriginal<typeof import('./PrivacyAmounts')>();
  return { ...actual, usePrivacyAmounts: () => ({ hidden: false, toggle: () => {} }), PrivateValue: ({ text }: { text: string }) => text, PrivateAmount: ({ value }: { value: number }) => String(value) };
});
const { default: TransactionTable } = await import('./TransactionTable');
const { formatMinorMoney } = await import('../lib/moneyFormatting');
const render = renderToStaticMarkup;

const entries: Entry[] = [
  { id: 't1', date: '2026-12-20', amount: 50_000, type: 'transfer', walletId: 'a', toWalletId: 'b', toAmount: 50_000, note: '', category: 'Transfer' },
  { id: 'e1', date: '2026-12-21', amount: 12_000, type: 'expense', walletId: 'a', note: 'Kopi contoh', category: 'Makan & minum' },
];
const data: SourceDocument = { app: 'uangku', version: 1, demo: false, state: { version: 1, entries, wallets: [
  { id: 'a', name: 'Bank Contoh', kind: 'bank', currency: 'IDR', openingBalance: 100_000 },
  { id: 'b', name: 'Dompet Contoh', kind: 'ewallet', currency: 'IDR', openingBalance: 0 },
] } };
const meta = (html: string) => [...html.matchAll(/<span class="transaction-mobile-meta">([^<]*)<\/span>/g)].map(match => match[1]);

describe('TransactionTable (MW-317)', () => {
  it('gives a transfer only its date under the route, and other rows the wallet and date', () => {
    const html = render(<TransactionTable entries={entries} state={data.state} data={data} onEdit={() => {}} onDetail={() => {}} />);
    expect(html).toContain('Bank Contoh → Dompet Contoh');
    expect(meta(html)).toEqual(['20 Des 2026', 'Bank Contoh · 21 Des 2026']);
  });

  it('writes a negative amount with a real minus sign, as PrivateAmount does', () => {
    expect(formatMinorMoney(-150_000, 'IDR', 'unicode')).toMatch(/^−Rp\s1\.500$/u);
  });
});
