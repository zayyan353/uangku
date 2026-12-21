import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Entry } from '../lib/finance';
import type { OfficialInflation } from '../lib/personalInflation';
import type { SourceDocument } from '../lib/sourceModel';

const privacy = vi.hoisted(() => ({ hidden: false }));
const stored = vi.hoisted(() => ({ rates: {} as OfficialInflation, error: '' }));
vi.mock('./PrivacyAmounts', async () => {
  const { formatMoney } = await import('../lib/finance');
  return {
    usePrivacyAmounts: () => ({ hidden: privacy.hidden }),
    PrivateAmount: ({ value, currency }: { value: number; currency: import('../lib/finance').Currency }) => privacy.hidden ? `${currency} •••••` : formatMoney(value, currency),
  };
});
vi.mock('../hooks/useOfficialInflation', () => ({
  useOfficialInflation: () => ({ rates: stored.rates, raw: null, error: stored.error, save: vi.fn() }),
}));
const { default: PersonalInflationCard } = await import('./PersonalInflationCard');

// Sample data only.
const rows: Array<[string, number, string, string]> = [
  ['2025-09-03', 3_000_000, 'Makan', 'Kopi Senja'], ['2026-10-03', 3_300_000, 'Makan', 'Kopi Senja'],
  ['2025-10-10', 5_000_000, 'Makan', 'Toko Roti'], ['2026-10-10', 5_500_000, 'Makan', 'Toko Roti'],
  ['2025-11-12', 2_000_000, 'Transport', 'Ojek Kampus'], ['2026-11-12', 2_400_000, 'Transport', 'Ojek Kampus'],
];
const entries = rows.map(([date, amount, category, note], index) => ({ id: `e${index}`, type: 'expense', date, walletId: 'bank', amount, category, note })) as Entry[];
const data = (list: Entry[]): SourceDocument => ({
  app: 'uangku', version: 1, demo: false,
  state: { version: 1, entries: list, wallets: [{ id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 }] },
} as SourceDocument);
const render = (list = entries, demo = false) => renderToStaticMarkup(<PersonalInflationCard demo={demo} data={data(list)} currency="IDR" today="2026-12-16" />);

describe('MW-202a personal inflation card', () => {
  it('asks for more data, offers the official rate, and shows nothing with sample data', () => {
    stored.rates = {}; stored.error = ''; privacy.hidden = false;
    const html = render(entries.slice(0, 4));
    expect(html).toContain('Belum cukup data');
    expect(html).toContain('Isi inflasi resmi');
    expect(html).not.toContain('inflation-annual');
    const demo = render(entries, true);
    expect(demo).toContain('dihitung setelah kamu memakai data sendiri');
    expect(demo).not.toContain('Isi inflasi resmi');
  });

  it('shows the yearly rate, the windows, the largest rises and the comparison with the official rate', () => {
    stored.rates = { IDR: 1000 }; stored.error = ''; privacy.hidden = false;
    const html = render();
    // Makan +10% weighs 8 of 10, Transport +20% weighs 2 of 10: 12%.
    expect(html).toContain('data-basis="1200"');
    expect(html).toContain('12,0% <span>per tahun</span>');
    expect(html).toContain('naik 12,0% dari September–November 2025 ke September–November 2026.');
    expect(html).toContain('Dari 3 tempat yang mencakup 100,0% belanja 3 bulan terakhir.');
    expect(html).toContain('Inflasi resmi yang kamu isi 10,0% per tahun. Inflasimu lebih tinggi 2,0 poin.');
    expect(html.indexOf('Ojek Kampus')).toBeLessThan(html.indexOf('Kopi Senja'));
    expect(html).toContain('(+20,0%)');
    expect(html).toContain('Ubah inflasi resmi');
    expect(html).toContain('Hapus inflasi resmi');
  });

  it('hides the places and amounts in privacy mode', () => {
    stored.rates = {}; stored.error = ''; privacy.hidden = true;
    const html = render();
    expect(html).not.toContain('Kopi Senja');
    expect(html).not.toContain('data-before');
    expect(html).toContain('IDR •••••');
    expect(html).toContain('12,0%');
    privacy.hidden = false;
  });

  it('locks the setting when the stored rates are unreadable', () => {
    stored.rates = {}; stored.error = 'Inflasi resmi tersimpan tidak dapat dibaca.';
    const html = render();
    expect(html).toContain('role="alert"');
    expect(html).not.toContain('Isi inflasi resmi');
    stored.error = '';
  });
});
