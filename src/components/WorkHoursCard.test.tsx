import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SourceDocument } from '../lib/sourceModel';
import type { WorkHours } from '../lib/workHours';
import WorkHoursCard from './WorkHoursCard';

const privacy = vi.hoisted(() => ({ hidden: false }));
const store = vi.hoisted(() => ({ value: null as WorkHours | null, error: '' }));
vi.mock('./PrivacyAmounts', () => ({
  usePrivacyAmounts: () => privacy,
  PrivateAmount: ({ value }: { value: number }) => <span>{privacy.hidden ? 'IDR •••••' : value}</span>,
  PrivateValue: ({ text }: { text: string }) => <span>{privacy.hidden ? 'IDR •••••' : text}</span>,
  maskedMoney: (currency: string) => `${currency} •••••`,
}));
vi.mock('../hooks/useWorkHours', () => ({ useWorkHours: () => ({ ...store, raw: null, save: async () => undefined }) }));

// Sample data only.
const doc = (amounts: number[]) => ({
  demo: false,
  state: { version: 1, wallets: [{ id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 }],
    entries: amounts.map((amount, index) => ({ id: `e${index}`, date: '2026-12-02', type: 'expense', walletId: 'bank', amount, category: 'Elektronik', note: `Barang ${index}` })) },
}) as unknown as SourceDocument;
const render = (amounts: number[], demo = false) =>
  renderToStaticMarkup(<WorkHoursCard demo={demo} data={doc(amounts)} currency="IDR" currencies={['IDR']} today="2026-12-15" />);

describe('MW-199a: WorkHoursCard', () => {
  beforeEach(() => { privacy.hidden = false; store.value = null; store.error = ''; });

  it('asks for a wage first, and waits for the owner\'s own data in the demo', () => {
    expect(render([])).toContain('Isi upah per jam');
    expect(render([], true)).toContain('setelah kamu memakai data sendiri');
  });

  it('shows the estimated pay and the month\'s spending as hours of work', () => {
    store.value = { currency: 'IDR', wage: 2_500_000, months: [{ month: '2026-12', minutes: 5190 }] };
    const html = render([35_000_000, 5_000_000]);
    expect(html).toContain('86,5 jam');
    expect(html).toContain('data-amount="216250000"');
    expect(html).toContain('setara <strong><span>16 jam</span></strong> kerja, dari 2 transaksi');
    expect(html).toContain('14 jam');
    expect(html).toContain('Barang 0');
  });

  it('keeps amounts, hours from spending and notes out of view when amounts are hidden', () => {
    store.value = { currency: 'IDR', wage: 2_500_000, months: [{ month: '2026-12', minutes: 5190 }] };
    privacy.hidden = true;
    const html = render([35_000_000]);
    expect(html).not.toContain('data-amount=');
    expect(html).not.toMatch(/Rp\s*\d/);
    expect(html).not.toContain('14 jam');
    expect(html).not.toContain('Barang 0');
    expect(html).toContain('Elektronik');
  });
});
