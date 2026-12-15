import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Debt } from '../lib/debts';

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
const { default: DebtsCard } = await import('./DebtsCard');

// Sample data only.
const paylater: Debt = { id: 'a', name: 'Paylater toko', currency: 'IDR', installment: 50_000_000, total: 6, paid: 2, dueDay: 8, firstMonth: '2026-11' };
const render = (demo = false, today = '2026-12-15') => renderToStaticMarkup(<DebtsCard demo={demo} currency="IDR" currencies={['IDR', 'TRY']} today={today} />);

describe('MW-178a debts card', () => {
  it('offers to add a debt when none is stored, and leaves sample data without the list', () => {
    stored.debts = []; stored.error = ''; privacy.hidden = false;
    const html = render();
    expect(html).toContain('Utang dan cicilan');
    expect(html).toContain('Tambah utang');
    expect(html).not.toContain('data-testid="debt-chart"');
    const demo = render(true);
    expect(demo).toContain('bisa dicatat setelah kamu memakai data sendiri');
    expect(demo).not.toContain('Tambah utang');
  });

  it('shows what is left, the next installment, the payoff date, a chart and the extra-payment estimate', () => {
    stored.debts = [paylater, { ...paylater, id: 'b', name: 'Cicilan lama', paid: 6 }]; privacy.hidden = false;
    const html = render();
    expect(html).toContain('Sisa yang harus dibayar · IDR · 1 utang');
    expect(html).toContain('data-amount="200000000"');
    expect(html).toContain('Cicilan ke-3 dari 6');
    expect(html).toContain('jatuh tempo 8 Jan 2027');
    expect(html).toContain('perkiraan lunas 8 Apr 2027');
    expect(html).toContain('Lunas · 6 cicilan');
    expect(html).toContain('data-testid="debt-chart" data-currency="IDR" data-months="4"');
    expect(html).toContain('Tanpa tambahan: 4 cicilan lagi, lunas 8 Apr 2027.');
    expect(html).toContain('aria-label="Sudah bayar cicilan Paylater toko"');
    expect(html).not.toContain('Terlambat');
  });

  it('marks a late installment', () => {
    stored.debts = [paylater]; privacy.hidden = false;
    expect(render(false, '2027-02-09')).toContain('Terlambat 2 cicilan');
  });

  it('hides names, amounts and the chart while amounts are hidden', () => {
    stored.debts = [paylater]; privacy.hidden = true;
    const html = render();
    expect(html).not.toContain('Paylater toko');
    expect(html).toContain('Utang 1');
    expect(html).not.toContain('data-amount=');
    expect(html).not.toContain('debt-chart');
    expect(html).not.toContain('500.000');
    privacy.hidden = false;
  });

  it('locks the list when the stored value cannot be read', () => {
    stored.debts = []; stored.error = 'Daftar utang tersimpan tidak dapat dibaca. Daftarnya dikunci agar isi lama tidak tertimpa.';
    const html = render();
    expect(html).toContain('tidak dapat dibaca');
    expect(html).not.toContain('Tambah utang');
    stored.error = '';
  });
});
