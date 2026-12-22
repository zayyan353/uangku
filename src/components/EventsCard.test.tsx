import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { MoneyEvent } from '../lib/events';
import type { Entry } from '../lib/finance';
import type { SourceDocument } from '../lib/sourceModel';

const privacy = vi.hoisted(() => ({ hidden: false }));
const stored = vi.hoisted(() => ({ events: [] as MoneyEvent[], error: '' }));
vi.mock('./PrivacyAmounts', async () => {
  const { formatMoney } = await import('../lib/finance');
  return {
    usePrivacyAmounts: () => ({ hidden: privacy.hidden }),
    PrivateAmount: ({ value, currency }: { value: number; currency: import('../lib/finance').Currency }) => privacy.hidden ? `${currency} •••••` : formatMoney(value, currency),
  };
});
vi.mock('../hooks/useEvents', () => ({
  useEvents: () => ({ events: stored.events, raw: null, error: stored.error, save: vi.fn() }),
}));
const { default: EventsCard } = await import('./EventsCard');

// Sample data only.
const entries = [
  { id: 'hotel', type: 'expense', date: '2026-10-10', walletId: 'bank', amount: 150_000_000, category: 'Penginapan', note: 'Hotel contoh' },
  { id: 'food', type: 'expense', date: '2026-10-12', walletId: 'cash', amount: 20_000_000, category: 'Makan', note: '' },
  { id: 'groceries', type: 'expense', date: '2026-10-11', walletId: 'bank', amount: 30_000_000, category: 'Belanja', note: '' },
] as Entry[];
const data: SourceDocument = {
  app: 'uangku', version: 1, demo: false,
  state: { version: 1, entries, wallets: [
    { id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 },
    { id: 'cash', name: 'Tunai', currency: 'IDR', kind: 'cash', openingBalance: 0 },
  ] },
} as SourceDocument;
const trip: MoneyEvent = { id: 'trip', name: 'Trip contoh', from: '2026-10-10', to: '2026-10-14', excluded: ['groceries'] };
const render = (demo = false) => renderToStaticMarkup(<EventsCard demo={demo} data={data} today="2026-12-15" />);

describe('MW-188a events card', () => {
  it('explains events and offers to add one, and nothing with sample data', () => {
    stored.events = []; stored.error = ''; privacy.hidden = false;
    const html = render();
    expect(html).toContain('Tambah acara');
    expect(html).toContain('dari dompet dan kategori mana pun');
    const demo = render(true);
    expect(demo).toContain('bisa dibuat setelah kamu memakai data sendiri');
    expect(demo).not.toContain('Tambah acara');
  });

  it('shows the dates, the total per currency and per category, and how many expenses count', () => {
    stored.events = [trip]; stored.error = ''; privacy.hidden = false;
    const html = render();
    expect(html).toContain('Trip contoh');
    expect(html).toContain('10 Okt 2026 sampai 14 Okt 2026 · 5 hari');
    expect(html).toContain('data-testid="event-total" data-amount="170000000"');
    expect(html).toMatch(/Penginapan<\/dt><dd data-amount="150000000">/);
    expect(html).toMatch(/Makan<\/dt><dd data-amount="20000000">/);
    expect(html).not.toContain('Belanja</dt>');
    expect(html).toContain('Lihat 3 transaksi (2 ikut acara)');
  });

  it('hides the event name and amounts while amounts are hidden', () => {
    stored.events = [trip]; stored.error = ''; privacy.hidden = true;
    const html = render();
    expect(html).toContain('Acara 1');
    expect(html).not.toContain('Trip contoh');
    expect(html).not.toContain('data-amount=');
    expect(html).toContain('IDR •••••');
  });

  it('shows the stored-value error and offers nothing to change', () => {
    stored.events = []; stored.error = 'Acara tersimpan tidak dapat dibaca.'; privacy.hidden = false;
    const html = render();
    expect(html).toContain('Acara tersimpan tidak dapat dibaca.');
    expect(html).not.toContain('Tambah acara');
  });
});

describe('MW-188b refunds in the event', () => {
  it('shows a refund as its own negative line and explains what can be added', () => {
    stored.events = [{ ...trip, excluded: [] }]; stored.error = ''; privacy.hidden = false;
    const refund = { id: 'refund', type: 'income', date: '2026-10-13', walletId: 'bank', amount: 40_000_000, category: 'Pengembalian dana', note: '' } as Entry;
    const html = renderToStaticMarkup(<EventsCard demo={false} data={{ ...data, state: { ...data.state, entries: [...entries, refund] } } as SourceDocument} today="2026-12-15" />);
    expect(html).toContain('data-testid="event-total" data-amount="160000000"');
    expect(html).toContain('<dt>Pengembalian dana</dt><dd data-amount="-40000000">');
    expect(html).toContain('Lihat 4 transaksi (4 ikut acara)');
  });
});
