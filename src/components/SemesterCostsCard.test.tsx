import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Entry } from '../lib/finance';
import type { SourceDocument } from '../lib/sourceModel';
import type { SemesterCost } from '../lib/semesterCosts';

const privacy = vi.hoisted(() => ({ hidden: false }));
const stored = vi.hoisted(() => ({ rows: [] as SemesterCost[], error: '' }));
vi.mock('./PrivacyAmounts', async () => {
  const { formatMoney } = await import('../lib/finance');
  return {
    usePrivacyAmounts: () => ({ hidden: privacy.hidden }),
    maskedMoney: (currency: string) => `${currency} •••••`,
    PrivateAmount: ({ value, currency }: { value: number; currency: import('../lib/finance').Currency }) => privacy.hidden ? `${currency} •••••` : formatMoney(value, currency),
  };
});
const savedGoals = vi.hoisted(() => ({ goals: [] as import('../lib/savingsGoals').SavingsGoal[] }));
vi.mock('../hooks/useSavingsGoals', () => ({
  useSavingsGoals: () => ({ goals: savedGoals.goals, raw: null, error: '', save: vi.fn() }),
}));
vi.mock('../hooks/useSemesterCosts', () => ({
  useSemesterCosts: () => ({ rows: stored.rows, raw: null, error: stored.error, save: vi.fn() }),
}));
const { default: SemesterCostsCard } = await import('./SemesterCostsCard');

// Sample data only.
const entries = [
  { id: 'b1', type: 'expense', date: '2026-09-10', walletId: 'bank', amount: 500_000_00, category: 'Buku', note: '' },
] as Entry[];
const data: SourceDocument = {
  app: 'uangku', version: 1, demo: false,
  state: { version: 1, entries, wallets: [{ id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 }] },
} as SourceDocument;
const books: SemesterCost = { id: 'buku', name: 'Buku contoh', currency: 'IDR', amount: 600_000_00, dueOn: '2027-02-15', lastDueOn: '2026-09-15', category: 'Buku' };
const render = () => renderToStaticMarkup(<SemesterCostsCard data={data} today="2027-02-01" />);
const plain = (html: string) => html.replace(/[\u00a0\u202f]/g, ' ');

describe('MW-335a semester costs card', () => {
  it('explains itself and offers the form until a cost is stored (MW-335b)', () => {
    stored.rows = []; stored.error = '';
    const html = render();
    expect(html).toContain('Catat biaya yang datang tiap awal semester');
    expect(html).toContain('>Tambah biaya semester</button>');
    expect(html).not.toContain('semester-totals');
  });

  it('lists each cost with the days left and last semester, and totals the costs still to come', () => {
    privacy.hidden = false; stored.error = '';
    stored.rows = [books, { id: 'izin', name: 'Izin tinggal contoh', currency: 'IDR', amount: 100_000_00, dueOn: '2027-02-01' }];
    const html = plain(render());
    expect(html).toContain('Biaya awal semester');
    expect(html).toContain('Buku contoh');
    expect(html).toContain('14 hari lagi · Buku');
    expect(html).toContain('hari ini');
    expect(html).toContain('data-testid="semester-total" data-amount="70000000"');
    expect(html).toContain('data-testid="semester-total-last" data-amount="50000000"');
    expect(html).toContain('untuk 1 dari 2 biaya');
    expect(html).toContain('Semester lalu Rp 500.000 (30 hari sebelum dan sesudah');
    expect(html).toContain('Perkiraan sekarang Rp 100.000 lebih tinggi.');
    expect(html).toContain('Isi kategori dan tanggal semester lalu untuk melihat angka semester lalu.');
    expect(html).toContain('aria-label="Ubah biaya Buku contoh"');
  });

  it('offers a savings goal for the total, then says when the goal matches it (MW-335c)', () => {
    privacy.hidden = false; stored.error = '';
    stored.rows = [books];
    savedGoals.goals = [];
    expect(render()).toContain('aria-label="Jadikan target tabungan IDR"');
    const goal = { id: 'g', name: 'Biaya awal semester', currency: 'IDR' as const, target: 600_000_00, saved: 0, startMonth: '2027-02', dueOn: '2027-02-15' };
    savedGoals.goals = [goal];
    expect(render()).toContain('Sudah jadi target tabungan.');
    savedGoals.goals = [{ ...goal, target: 500_000_00 }];
    expect(render()).toContain('aria-label="Samakan target tabungan IDR"');
    savedGoals.goals = [];
  });

  it('hides the names, categories and amounts when amounts are hidden', () => {
    privacy.hidden = true; stored.error = '';
    stored.rows = [books];
    const html = plain(render());
    expect(html).toContain('Biaya 1');
    expect(html).not.toContain('Buku contoh');
    expect(html).not.toContain(' · Buku');
    expect(html).not.toContain('data-amount');
    expect(html).not.toContain('500.000');
    privacy.hidden = false;
  });

  it('shows the reason and no list when the stored value cannot be read', () => {
    stored.rows = []; stored.error = 'Biaya awal semester tersimpan tidak dapat dibaca.';
    const html = render();
    expect(html).toContain('role="alert"');
    expect(html).not.toContain('semester-row');
    expect(html).not.toContain('Tambah biaya semester');
    stored.error = '';
  });
});
