import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CreditCardSetting } from '../lib/creditCards';
import type { Entry } from '../lib/finance';
import type { SourceDocument } from '../lib/sourceModel';

const privacy = vi.hoisted(() => ({ hidden: false }));
const stored = vi.hoisted(() => ({ cards: [] as CreditCardSetting[], error: '' }));
vi.mock('./PrivacyAmounts', async () => {
  const { formatMoney } = await import('../lib/finance');
  return {
    usePrivacyAmounts: () => ({ hidden: privacy.hidden }),
    maskedMoney: (currency: string) => `${currency} •••••`,
    PrivateAmount: ({ value, currency }: { value: number; currency: import('../lib/finance').Currency }) => privacy.hidden ? `${currency} •••••` : formatMoney(value, currency),
  };
});
vi.mock('../hooks/useCreditCards', () => ({
  useCreditCards: () => ({ cards: stored.cards, raw: null, error: stored.error, save: vi.fn() }),
}));
const plans = vi.hoisted(() => ({ plans: [] as import('../lib/cardInstallments').CardInstallment[], error: '' }));
vi.mock('../hooks/useCardInstallments', () => ({
  useCardInstallments: () => ({ plans: plans.plans, raw: null, error: plans.error, save: vi.fn() }),
}));
const extras = vi.hoisted(() => ({ rows: [] as import('../lib/cardExtras').CardExtra[], error: '' }));
vi.mock('../hooks/useCardExtras', () => ({
  useCardExtras: () => ({ rows: extras.rows, raw: null, error: extras.error, save: vi.fn() }),
}));
const { default: CreditCardsCard } = await import('./CreditCardsCard');

// Sample data only.
const entries = [
  { id: 'e1', type: 'expense', date: '2026-12-10', walletId: 'card', amount: 50_000_000, category: 'Belanja', note: '' },
  { id: 'e2', type: 'expense', date: '2026-12-18', walletId: 'card', amount: 15_000_000, category: 'Belanja', note: '' },
  { id: 'e3', type: 'transfer', date: '2026-12-19', walletId: 'bank', toWalletId: 'card', amount: 20_000_000, toAmount: 20_000_000, category: '', note: '' },
] as Entry[];
const data: SourceDocument = {
  app: 'uangku', version: 1, demo: false,
  state: { version: 1, entries, wallets: [
    { id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 1_000_000_000 },
    { id: 'card', name: 'Kartu contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 },
    { id: 'cash', name: 'Tunai', currency: 'IDR', kind: 'cash', openingBalance: 0 },
  ] },
} as SourceDocument;
const card: CreditCardSetting = { walletId: 'card', statementDay: 15, dueDay: 5 };
const render = (demo = false, today = '2026-12-20') => renderToStaticMarkup(<CreditCardsCard demo={demo} data={data} today={today} />);

describe('MW-183a credit cards card', () => {
  it('explains how to record a card and offers to add one, and nothing with sample data', () => {
    stored.cards = []; stored.error = ''; privacy.hidden = false;
    const html = render();
    expect(html).toContain('Tambah kartu kredit');
    expect(html).toContain('pembayaran tagihan sebagai transfer ke dompet itu');
    const demo = render(true);
    expect(demo).toContain('bisa diatur setelah kamu memakai data sendiri');
    expect(demo).not.toContain('Tambah kartu kredit');
  });

  it('shows the bill, what was paid, what is left and the running spending', () => {
    stored.cards = [card]; privacy.hidden = false;
    const html = render();
    expect(html).toContain('Kartu contoh');
    expect(html).toContain('Cetak tagihan tiap tanggal 15 · jatuh tempo tiap tanggal 5');
    expect(html).toContain('data-testid="card-row" data-state="open"');
    expect(html).toContain('Belum dibayar');
    expect(html).toContain('Tagihan dicetak 15 Des 2026');
    expect(html).toContain('data-testid="card-billed" data-amount="50000000"');
    expect(html).toContain('data-testid="card-paid" data-amount="20000000"');
    expect(html).toContain('jatuh tempo 5 Jan 2027');
    expect(html).toContain('data-testid="card-due" data-amount="30000000"');
    expect(html).toContain('masuk tagihan 15 Jan 2027');
    expect(html).toContain('data-testid="card-current" data-amount="15000000"');
  });

  it('marks a bill past its due day as late', () => {
    stored.cards = [card]; privacy.hidden = false;
    expect(render(false, '2027-01-06')).toContain('Terlambat');
  });

  it('hides the wallet name and amounts while amounts are hidden', () => {
    stored.cards = [card]; privacy.hidden = true;
    const html = render();
    expect(html).toContain('Kartu 1');
    expect(html).not.toContain('Kartu contoh');
    expect(html).not.toContain('data-amount=');
    expect(html).toContain('IDR •••••');
  });

  it('shows the stored-value error and offers nothing to change', () => {
    stored.cards = []; stored.error = 'Kartu kredit tersimpan tidak dapat dibaca.'; privacy.hidden = false;
    const html = render();
    expect(html).toContain('role="alert"');
    expect(html).not.toContain('Tambah kartu kredit');
  });

  it('MW-332a: bills one installment of a purchase split into installments and shows what is left after the next statement', () => {
    stored.cards = [card]; stored.error = ''; privacy.hidden = false; plans.plans = [{ entryId: 'e1', months: 5 }]; plans.error = '';
    const html = render();
    expect(html).toContain('data-testid="card-billed" data-amount="10000000"');
    // The payment beyond the bill lowers the running spending first: 10M of the next installment + 15M spent − 10M.
    expect(html).toContain('data-testid="card-current" data-amount="15000000"');
    expect(html).toContain('Sisa cicilan sesudah tagihan itu');
    expect(html).toContain('data-testid="card-later" data-amount="30000000"');
    plans.plans = []; plans.error = 'Cicilan kartu tersimpan tidak dapat dibaca. Tagihan dihitung tanpa cicilan, dan daftarnya dikunci agar isi lama tidak tertimpa.';
    expect(render()).toContain('Tagihan dihitung tanpa cicilan');
    expect(render()).not.toContain('card-later');
    plans.error = '';
  });

  it('MW-332b: lists each installment purchase with the next part, and offers the other card purchases', () => {
    stored.cards = [card]; stored.error = ''; privacy.hidden = false; plans.plans = [{ entryId: 'e1', months: 5 }]; plans.error = '';
    const html = render().replace(/\u00a0/g, ' ');
    expect(html).toContain('Cicilan di kartu ini');
    expect(html.match(/data-testid="installment-row"/g)).toHaveLength(1);
    expect(html).toContain('Dibeli 10 Des 2026, Rp 500.000 dibagi ke 5 tagihan.');
    expect(html).toContain('1 dari 5 sudah ditagih. Berikutnya Rp 100.000 di tagihan 15 Jan 2027, sisanya Rp 400.000.');
    expect(html).toContain('aria-label="Batalkan cicilan Belanja"');
    expect(html).toContain('Jadikan cicilan');
    privacy.hidden = true;
    expect(render().replace(/\u00a0/g, ' ')).toContain('Dibeli 10 Des 2026, IDR ••••• dibagi ke 5 tagihan.');
    privacy.hidden = false;
    // While the stored plans cannot be read, the list stays and nothing can be changed.
    plans.error = 'Cicilan kartu tersimpan tidak dapat dibaca.';
    expect(render()).toMatch(/disabled="" aria-label="Batalkan cicilan Belanja"/);
    plans.plans = []; plans.error = '';
  });

  it('MW-333a: shows what is left of the limit and what the points and cashback are worth', () => {
    stored.cards = [card]; stored.error = ''; privacy.hidden = false; plans.plans = []; plans.error = '';
    extras.rows = [{ walletId: 'card', limit: 200_000_000, points: 500, pointValue: 10_000, cashback: 1_000_000 }];
    // The card owes 500 000 + 150 000 − 200 000 = 450 000 today.
    let html = render();
    expect(html).toContain('Sisa limit · 23% terpakai');
    expect(html).toContain('data-testid="card-limit-left" data-amount="155000000"');
    expect(html).toContain('data-testid="card-rewards" data-amount="6000000"');
    extras.rows = [{ walletId: 'card', limit: 30_000_000 }];
    html = render();
    expect(html).toContain('Lewat dari limit · 150% terpakai');
    expect(html).toContain('data-testid="card-limit-left" data-amount="-15000000"');
    expect(html).not.toContain('card-rewards');
    extras.rows = []; extras.error = 'Limit dan poin kartu tersimpan tidak dapat dibaca.';
    html = render();
    expect(html).toContain('Limit dan poin kartu tersimpan tidak dapat dibaca.');
    expect(html).not.toContain('card-limit-left');
    extras.error = '';
  });

  it('MW-333b: offers the limit and points form only while amounts are shown, and locks it when the stored values are unreadable', () => {
    stored.cards = [card]; stored.error = ''; privacy.hidden = false; plans.plans = []; plans.error = ''; extras.rows = []; extras.error = '';
    let html = render();
    expect(html).toContain('aria-label="Atur limit dan poin Kartu contoh"');
    expect(html).not.toMatch(/aria-label="Atur limit dan poin Kartu contoh"[^>]*disabled/);
    extras.error = 'Limit dan poin kartu tersimpan tidak dapat dibaca.';
    expect(render()).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Atur limit dan poin Kartu contoh"|aria-label="Atur limit dan poin Kartu contoh"[^>]*disabled/);
    extras.error = ''; privacy.hidden = true;
    html = render();
    expect(html).not.toContain('Atur limit dan poin');
    privacy.hidden = false;
  });
});
