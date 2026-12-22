import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { SourceDocument } from '../lib/sourceModel';
import type { TransactionTemplate } from '../lib/transactionTemplates';
import UpcomingStrip from './UpcomingStrip';

const privacy = vi.hoisted(() => ({ hidden: false }));
vi.mock('./PrivacyAmounts', () => ({
  usePrivacyAmounts: () => privacy,
  PrivateAmount: ({ value }: { value: number }) => <span>{value}</span>,
}));
const debtStore = vi.hoisted(() => ({ debts: [] as import('../lib/debts').Debt[], error: '' }));
vi.mock('../hooks/useDebts', () => ({ useDebts: () => ({ debts: debtStore.debts, error: debtStore.error, save: vi.fn() }) }));
vi.mock('../hooks/useCreditCards', () => ({ useCreditCards: () => ({ cards: [], error: '' }) }));

// Sample data only.
const data = { demo: false, state: { version: 1, wallets: [{ id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 }], entries: [] } } as unknown as SourceDocument;
const templates: TransactionTemplate[] = [
  { id: 't1', name: 'Listrik contoh', type: 'expense', walletId: 'bank', currency: 'IDR', category: 'Tagihan', amount: 250_000_00, note: '', dueDay: 18 },
  { id: 't2', name: 'Air contoh', type: 'expense', walletId: 'bank', currency: 'IDR', category: 'Tagihan', note: '', dueDay: 10 },
];

describe('MW-194a: UpcomingStrip', () => {
  it('shows each bill with its day, amount and kind, late ones marked', () => {
    privacy.hidden = false;
    const html = renderToStaticMarkup(<UpcomingStrip demo={false} data={data} currency="IDR" today="2026-12-15" templates={templates} />);
    expect(html).toContain('Akan datang · 14 hari ke depan');
    expect(html.match(/data-testid="upcoming-item"/g)).toHaveLength(2);
    expect(html).toContain('Terlambat · 5 hari lalu');
    expect(html).toContain('Air contoh');
    expect(html).toContain('Nominal berubah');
    expect(html).toContain('data-amount="25000000"');
  });

  it('hides names and amounts when amounts are hidden, and shows nothing for sample data', () => {
    privacy.hidden = true;
    const html = renderToStaticMarkup(<UpcomingStrip demo={false} data={data} currency="IDR" today="2026-12-15" templates={templates} />);
    expect(html).not.toContain('Listrik contoh');
    expect(html).toContain('Rutin 2');
    expect(html).not.toContain('data-amount="');
    expect(renderToStaticMarkup(<UpcomingStrip demo data={data} currency="IDR" today="2026-12-15" templates={templates} />)).toBe('');
  });

  it('says so when nothing is due', () => {
    privacy.hidden = false;
    const html = renderToStaticMarkup(<UpcomingStrip demo={false} data={data} currency="IDR" today="2026-12-15" templates={[]} />);
    expect(html).toContain('data-testid="upcoming-empty"');
  });

  it('MW-194b offers Catat for this month\'s routines and Sudah bayar for the next installment', () => {
    privacy.hidden = false;
    debtStore.debts = [{ id: 'd1', name: 'Paylater contoh', currency: 'IDR', installment: 50_000_00, total: 6, paid: 2, dueDay: 20, firstMonth: '2026-10' }];
    const plain = renderToStaticMarkup(<UpcomingStrip demo={false} data={data} currency="IDR" today="2026-12-15" templates={templates} />);
    expect(plain).not.toContain('>Catat</button>');
    expect(plain).toContain('aria-label="Sudah bayar Paylater contoh · cicilan ke-3"');
    const html = renderToStaticMarkup(<UpcomingStrip demo={false} data={data} currency="IDR" today="2026-12-15" templates={templates} onRecord={() => {}} />);
    expect(html).toContain('aria-label="Catat Listrik contoh"');
    expect(html).toContain('aria-label="Catat Air contoh"');
    debtStore.debts = [];
  });
});
