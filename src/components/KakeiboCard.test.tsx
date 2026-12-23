import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Entry } from '../lib/finance';
import type { KakeiboSetting } from '../lib/kakeibo';
import type { SourceDocument } from '../lib/sourceModel';

const privacy = vi.hoisted(() => ({ hidden: false }));
const stored = vi.hoisted(() => ({ setting: null as KakeiboSetting | null, error: '' }));
vi.mock('./PrivacyAmounts', async () => {
  const { formatMoney } = await import('../lib/finance');
  return {
    usePrivacyAmounts: () => ({ hidden: privacy.hidden }),
    PrivateAmount: ({ value, currency }: { value: number; currency: import('../lib/finance').Currency }) => privacy.hidden ? `${currency} •••••` : formatMoney(value, currency),
  };
});
vi.mock('../hooks/useKakeibo', () => ({
  useKakeibo: () => ({ setting: stored.setting, raw: null, error: stored.error, save: vi.fn() }),
}));
const { default: KakeiboCard } = await import('./KakeiboCard');

// Sample data only, in minor units.
function entry(id: string, amount: number, date: string, patch: Partial<Entry> = {}): Entry {
  return { id, amount, type: 'expense', category: 'Makan', note: '', walletId: 'bank', date, ...patch };
}
const data: SourceDocument = { app: 'uangku', version: 1, demo: false, state: { version: 1, wallets: [
  { id: 'bank', name: 'Bank contoh', currency: 'TRY', kind: 'bank', openingBalance: 0 },
], entries: [
  entry('pay', 200_000, '2026-12-01', { type: 'income', category: 'Gaji' }),
  entry('meal', 30_000, '2026-12-03'), entry('coffee', 12_000, '2026-12-05', { category: 'Kopi' }),
] } };
const render = (demo = false) => renderToStaticMarkup(<KakeiboCard demo={demo} data={data} currency="TRY" month="2026-12" />);

afterEach(() => { privacy.hidden = false; stored.setting = null; stored.error = ''; });

describe('MW-205a KakeiboCard', () => {
  it('asks the four questions with money in and out from the ledger', () => {
    const html = render();
    expect(html).toContain('Refleksi bulanan · TRY');
    expect(html).toContain('data-testid="kakeibo-income" data-amount="200000"');
    expect(html).toContain('Belum ada target.');
    expect(html).toContain('data-testid="kakeibo-expense" data-amount="42000"');
    expect(html).toContain('data-group="none" data-amount="42000"');
    expect(html).toContain('Belum dijawab.');
    expect(html).toContain('Isi refleksi Desember 2026');
    expect(html).not.toContain('data-testid="kakeibo-last"');
  });

  it('shows the target, the groups, this month’s answer and last month’s answer', () => {
    stored.setting = {
      months: [{ month: '2026-11', currency: 'TRY', saveGoal: null, improve: 'Kurangi kopi' },
        { month: '2026-12', currency: 'TRY', saveGoal: 180_000, improve: 'Bawa bekal' }],
      groups: [{ category: 'Makan', group: 'kebutuhan' }, { category: 'Kopi', group: 'keinginan' }],
    };
    const html = render();
    expect(html).toContain('Bulan lalu kamu menulis: “Kurangi kopi”');
    expect(html).toContain('data-goal="180000" data-left="158000"');
    expect(html).toContain('kurang ₺220 dari target.');
    expect(html).toContain('data-group="kebutuhan" data-amount="30000"');
    expect(html).toContain('data-group="keinginan" data-amount="12000"');
    expect(html).not.toContain('data-group="none"');
    expect(html).toContain('Bawa bekal');
    expect(html).toContain('Ubah refleksi Desember 2026');
  });

  it('names the month shown and says plainly when more went out than came in (MW-309)', () => {
    stored.setting = { months: [{ month: '2026-12', currency: 'TRY', saveGoal: 180_000, improve: '' }], groups: [] };
    const html = render();
    expect(html).toContain('Sisa Desember 2026');
    expect(html).not.toContain('bulan ini');
    // Sample data: more went out than came in.
    const over: SourceDocument = { ...data, state: { ...data.state, entries: [...data.state.entries, entry('rent', 250_000, '2026-12-08', { category: 'Sewa' })] } };
    const short = renderToStaticMarkup(<KakeiboCard demo={false} data={over} currency="TRY" month="2026-12" />);
    expect(short).toContain('lebih besar ₺920 dari uang masuk, jadi belum ada yang ditabung.');
    expect(short).not.toContain('-₺');
    stored.setting = null;
    expect(renderToStaticMarkup(<KakeiboCard demo={false} data={over} currency="TRY" month="2026-12" />)).toContain('Belum ada target. Uang keluar Desember 2026 lebih besar ₺920 dari uang masuk.');
  });

  it('hides amounts and written answers in privacy mode', () => {
    privacy.hidden = true;
    stored.setting = { months: [{ month: '2026-11', currency: 'TRY', saveGoal: null, improve: 'Kurangi kopi' },
      { month: '2026-12', currency: 'TRY', saveGoal: 180_000, improve: 'Bawa bekal' }], groups: [] };
    const html = render();
    expect(html).not.toContain('data-amount=');
    expect(html).not.toContain('data-goal=');
    expect(html).not.toContain('₺2.000');
    expect(html).not.toContain('Kurangi kopi');
    expect(html).not.toContain('Bawa bekal');
    expect(html).toContain('Jawabanmu bulan lalu disembunyikan.');
  });

  it('waits for real data in the demo', () => {
    expect(render(true)).toContain('Refleksi bulanan bisa diisi setelah kamu memakai data sendiri.');
  });
});
