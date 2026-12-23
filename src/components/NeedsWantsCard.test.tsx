import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { NeedsWantsMark } from '../lib/needsWants';

const privacy = vi.hoisted(() => ({ hidden: false }));
const stored = vi.hoisted(() => ({ marks: [] as NeedsWantsMark[], error: '' }));
vi.mock('./PrivacyAmounts', async () => {
  const { formatMoney } = await import('../lib/finance');
  return {
    usePrivacyAmounts: () => ({ hidden: privacy.hidden }),
    PrivateAmount: ({ value, currency }: { value: number; currency: import('../lib/finance').Currency }) => privacy.hidden ? `${currency} •••••` : formatMoney(value, currency),
  };
});
vi.mock('../hooks/useNeedsWants', () => ({ useNeedsWants: () => ({ marks: stored.marks, raw: null, error: stored.error, save: vi.fn() }) }));
const { formatMoney } = await import('../lib/finance');
const { default: NeedsWantsCard } = await import('./NeedsWantsCard');

// Sample data only.
const totals: Array<[string, number]> = [['Sewa', 400_000], ['Makan', 150_000], ['Hiburan', 100_000], ['Lain', 50_000]];
const render = (income: number, demo = false) => renderToStaticMarkup(<NeedsWantsCard demo={demo} currency="TRY" income={income} totals={totals} />);

describe('MW-220a needs and wants card', () => {
  it('sets each side against 50%, 30% and 20% of the income', () => {
    stored.marks = [{ name: 'Sewa', kind: 'need' }, { name: 'Makan', kind: 'need' }, { name: 'Hiburan', kind: 'want' }];
    stored.error = ''; privacy.hidden = false;
    const html = render(1_000_000);
    expect(html).toContain('Pembagian 50/30/20');
    expect(html).toContain('data-testid="needs-wants-income" data-amount="1000000"');
    expect(html).toContain('data-testid="needs-wants-need" data-amount="550000"');
    expect(html).toContain('55% · target 50%');
    expect(html).toContain(`, lewat ${formatMoney(50_000, 'TRY')}.`);
    expect(html).toContain('data-testid="needs-wants-want" data-amount="100000"');
    expect(html).toContain('10% · target 30%');
    expect(html).toContain('masih sesuai.');
    expect(html).toContain('data-testid="needs-wants-saved" data-amount="300000"');
    expect(html).toContain('30% · target 20%');
    // MW-315: saving above its target reads as good news, not as "masih sesuai".
    expect(html).toContain(`, lebih ${formatMoney(100_000, 'TRY')} di atas target.`);
    expect(html).toContain('class="select-input"');
    expect(html).toContain('dari 1 kategori belum dipilih');
    expect(html).toContain(': Lain.');
    // Marked already, so the picker starts closed.
    expect(html).toContain('<details class="needs-wants-edit">');
    expect(html).toContain('<option value="need" selected="">Kebutuhan</option>');
  });

  it('says when spending is above income, and opens the picker before anything is marked', () => {
    stored.marks = []; stored.error = ''; privacy.hidden = false;
    const html = render(500_000);
    expect(html).toContain(`Pengeluaran melebihi pemasukan ${formatMoney(200_000, 'TRY')}.`);
    expect(html).toContain('Minus · target 20%');
    expect(html).toContain('dari 4 kategori belum dipilih');
    expect(html).toContain('<details class="needs-wants-edit" open="">');
  });

  it('waits for income and hides amounts in privacy mode', () => {
    stored.marks = []; stored.error = '';
    expect(render(0)).toContain('Belum ada pemasukan TRY terkonfirmasi bulan ini.');
    privacy.hidden = true;
    const html = render(1_000_000);
    expect(html).not.toContain('data-amount=');
    expect(html).not.toContain(formatMoney(1_000_000, 'TRY'));
    privacy.hidden = false;
    expect(render(1_000_000, true)).toBe('');
  });

  it('MW-220b: names the pay period when a payday is set', () => {
    privacy.hidden = false; stored.marks = []; stored.error = '';
    const period = { start: '2026-11-25', end: '2026-12-24' };
    const html = renderToStaticMarkup(<NeedsWantsCard demo={false} currency="TRY" income={0} totals={totals} period={period} />);
    expect(html).toContain('Periode gajian 25 Nov 2026 sampai 24 Des 2026.');
    expect(html).toContain('Belum ada pemasukan TRY terkonfirmasi di periode ini.');
    expect(html).toContain('Kategori periode ini yang ada pengeluarannya.');
    expect(render(0)).not.toContain('needs-wants-period');
    // MW-308: with income, the line under the title names the pay period too.
    const paid = renderToStaticMarkup(<NeedsWantsCard demo={false} currency="TRY" income={1_000_000} totals={totals} period={period} />);
    expect(paid).toContain('Dari pemasukan terkonfirmasi periode ini');
    expect(paid).not.toContain('Dari pemasukan terkonfirmasi bulan ini');
  });

  it('locks the picker and says why when the stored marks cannot be read', () => {
    stored.marks = []; stored.error = 'Tidak dapat dibaca.';
    const html = render(1_000_000);
    expect(html).toContain('role="alert"');
    expect(html).toContain('disabled=""');
  });
});
