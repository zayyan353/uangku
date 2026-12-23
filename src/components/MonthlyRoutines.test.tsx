import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Debt } from '../lib/debts';
import { monthlyRoutines, type TransactionTemplate } from '../lib/transactionTemplates';

const privacy = vi.hoisted(() => ({ hidden: false }));
const stored = vi.hoisted(() => ({ debts: [] as Debt[], error: '' }));
vi.mock('./PrivacyAmounts', async () => {
  const { formatMoney } = await import('../lib/finance');
  return {
    usePrivacyAmounts: () => ({ hidden: privacy.hidden }),
    PrivateAmount: ({ value, currency }: { value: number; currency: import('../lib/finance').Currency }) => privacy.hidden ? `${currency} •••••` : formatMoney(value, currency),
  };
});
vi.mock('../hooks/useDebts', () => ({
  useDebts: () => ({ debts: stored.debts, raw: null, error: stored.error, save: vi.fn() }),
}));
const { default: MonthlyRoutines } = await import('./MonthlyRoutines');

// Sample data only.
const internet: TransactionTemplate = { id: 't', name: 'Internet rumah', type: 'expense', walletId: 'bank', currency: 'IDR', category: 'Tagihan', note: '', amount: 30_000_000, dueDay: 20 };
const paylater: Debt = { id: 'a', name: 'Paylater toko', currency: 'IDR', installment: 50_000_000, total: 6, paid: 1, dueDay: 8, firstMonth: '2026-10' };
const today = '2026-12-15';
const render = (templates: TransactionTemplate[] = [internet], demo = false) => renderToStaticMarkup(
  <MonthlyRoutines demo={demo} routines={monthlyRoutines(templates, today)} today={today} onRecord={() => {}} />);

describe('MW-178b installments in "Rutin bulan ini"', () => {
  it('lists unpaid installments after the routines, with one button for the next installment', () => {
    stored.debts = [paylater]; stored.error = ''; privacy.hidden = false;
    const html = render();
    expect(html).toContain('1 belum dicatat · 2 cicilan belum dibayar');
    expect(html).toContain('Paylater toko · cicilan ke-2');
    expect(html).toContain('Paylater toko · cicilan ke-3');
    expect(html.match(/data-testid="routine-installment"/g)).toHaveLength(2);
    expect(html.match(/aria-label="Sudah bayar /g)).toHaveLength(1);
    expect(html).toContain('aria-label="Sudah bayar Paylater toko · cicilan ke-2"');
    expect(html).toContain('Sesudah cicilan ke-2');
    expect(html).toMatch(/Rp.500\.000/);
    expect(html).toContain('Sudah bayar hanya menghitung cicilan');
  });

  it('shows the panel for installments alone, and nothing for sample data or an empty month', () => {
    stored.debts = [paylater]; privacy.hidden = false;
    const alone = render([]);
    expect(alone).toContain('Rutin bulan ini');
    expect(alone).toContain('Desember 2026 · 2 cicilan belum dibayar');
    expect(render([], true)).toBe('');
    stored.debts = [];
    expect(render([])).toBe('');
    expect(render()).not.toContain('cicilan belum dibayar');
  });

  it('hides debt names and amounts while amounts are hidden', () => {
    stored.debts = [paylater]; privacy.hidden = true;
    const html = render();
    expect(html).not.toContain('Paylater toko');
    expect(html).toContain('Utang 1 · cicilan ke-2');
    expect(html).not.toMatch(/Rp.500\.000/);
    privacy.hidden = false;
  });

  it('keeps the button off while the stored debt list cannot be read', () => {
    stored.debts = [paylater]; stored.error = 'x';
    expect(render()).toMatch(/disabled="" aria-label="Sudah bayar Paylater toko/);
    stored.error = '';
  });
});

describe('MW-291 Sudah dicatat', () => {
  it('offers Sudah dicatat beside Catat for an unrecorded routine, and only when the caller can mark it', () => {
    stored.debts = []; stored.error = ''; privacy.hidden = false;
    const html = renderToStaticMarkup(<MonthlyRoutines routines={monthlyRoutines([internet], today)} today={today} onRecord={() => {}} onMarkRecorded={async () => {}} />);
    expect(html).toContain('aria-label="Tandai Internet rumah sudah dicatat"');
    expect(html).toContain('aria-label="Catat rutin Internet rumah"');
    expect(html).toContain('misalnya dari mutasi bank, bisa ditandai dengan Sudah dicatat');
    expect(render()).not.toContain('Tandai Internet rumah sudah dicatat');
    const done = renderToStaticMarkup(<MonthlyRoutines routines={monthlyRoutines([{ ...internet, lastRecordedOn: '2026-12-02' }], today)} today={today} onRecord={() => {}} onMarkRecorded={async () => {}} />);
    expect(done).not.toContain('Tandai Internet rumah sudah dicatat');
  });
  it('names the routine by number in privacy mode', () => {
    stored.debts = []; privacy.hidden = true;
    const html = renderToStaticMarkup(<MonthlyRoutines routines={monthlyRoutines([internet], today)} today={today} onRecord={() => {}} onMarkRecorded={async () => {}} />);
    expect(html).toContain('aria-label="Tandai Rutin 1 sudah dicatat"');
    privacy.hidden = false;
  });
});

describe('MW-323 routine with a last month', () => {
  it('says this is the last month, and an ended routine is gone', () => {
    stored.debts = []; stored.error = ''; privacy.hidden = false;
    expect(render([{ ...internet, endMonth: '2026-12' }])).toContain('· Bulan terakhir');
    expect(render([{ ...internet, endMonth: '2027-03' }])).not.toContain('Bulan terakhir');
    expect(render([{ ...internet, endMonth: '2026-11' }])).toBe('');
  });
});
