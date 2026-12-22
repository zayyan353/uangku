import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EmergencyFund } from '../lib/emergencyFund';
import type { SourceDocument } from '../lib/sourceModel';
import EmergencyFundCard, { emergencyDeposit } from './EmergencyFundCard';

const privacy = vi.hoisted(() => ({ hidden: false }));
const store = vi.hoisted(() => ({ value: {} as EmergencyFund, error: '' }));
vi.mock('./PrivacyAmounts', () => ({
  usePrivacyAmounts: () => privacy,
  PrivateAmount: ({ value }: { value: number }) => <span>{privacy.hidden ? 'IDR •••••' : value}</span>,
}));
vi.mock('../hooks/useEmergencyFund', () => ({ useEmergencyFund: () => ({ ...store, raw: null, save: async () => undefined }) }));

// Sample data only: Rp500.000 of spending in each of three full months, Rp1.500.000 in the fund account.
const doc = (months: string[]) => ({
  demo: false,
  state: {
    version: 1,
    wallets: [
      { id: 'daily', name: 'Harian contoh', currency: 'IDR', kind: 'bank', openingBalance: 1_000_000_000 },
      { id: 'fund', name: 'Tabungan contoh', currency: 'IDR', kind: 'bank', openingBalance: 150_000_000 },
    ],
    entries: months.map((month, index) => ({ id: `e${index}`, date: `${month}-10`, type: 'expense', walletId: 'daily', amount: 50_000_000, category: 'Makan', note: '' })),
  },
}) as unknown as SourceDocument;
const render = (months: string[], demo = false) => renderToStaticMarkup(<EmergencyFundCard demo={demo} data={doc(months)} currency="IDR" today="2026-12-15" />);

describe('MW-200a: EmergencyFundCard', () => {
  beforeEach(() => { privacy.hidden = false; store.value = {}; store.error = ''; });

  it('offers to set a target, and waits for the owner\'s own data in the demo', () => {
    expect(render([])).toContain('Atur dana darurat');
    expect(render([], true)).toContain('setelah kamu memakai data sendiri');
  });

  it('waits for three full months of spending before showing a target', () => {
    store.value = { IDR: { months: 6, wallets: ['fund'] } };
    expect(render(['2026-11'])).toContain('minimal 3 bulan penuh');
  });

  it('shows how far the chosen accounts are, and hides the amounts when amounts are hidden', () => {
    store.value = { IDR: { months: 6, wallets: ['fund'] } };
    const html = render(['2026-09', '2026-10', '2026-11']);
    expect(html).toContain('data-percent="50"');
    expect(html).toContain('<strong>50%</strong> dari target 6 bulan');
    expect(html).toContain('Cukup untuk sekitar 3 bulan');
    expect(html).toContain('data-amount="300000000"');
    privacy.hidden = true;
    const hiddenHtml = render(['2026-09', '2026-10', '2026-11']);
    expect(hiddenHtml).not.toContain('data-amount=');
    expect(hiddenHtml).not.toMatch(/Rp\s*\d/);
  });

  it('offers to record a deposit into the fund account while the target is not reached (MW-200b)', () => {
    store.value = { IDR: { months: 6, wallets: ['fund'] } };
    const months = ['2026-09', '2026-10', '2026-11'];
    const withRecord = renderToStaticMarkup(<EmergencyFundCard demo={false} data={doc(months)} currency="IDR" today="2026-12-15" onRecord={() => undefined} />);
    expect(withRecord).toContain('data-testid="emergency-record"');
    expect(render(months)).not.toContain('emergency-record');
    store.value = { IDR: { months: 3, wallets: ['fund'] } };
    expect(renderToStaticMarkup(<EmergencyFundCard demo={false} data={doc(months)} currency="IDR" today="2026-12-15" onRecord={() => undefined} />)).not.toContain('emergency-record');
    const fill = emergencyDeposit({ id: 'fund', name: 'Tabungan contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 }, false);
    expect(fill).toMatchObject({ currency: 'IDR', toWalletId: 'fund', note: 'Setoran dana darurat' });
    expect(fill.amount).toBeUndefined();
    expect(fill.notice).toContain('ke Tabungan contoh');
    expect(emergencyDeposit({ id: 'fund', name: 'Tabungan contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 }, true).notice).not.toContain('Tabungan contoh');
  });
});
