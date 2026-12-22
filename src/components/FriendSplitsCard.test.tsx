import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { SplitBill } from '../lib/friendSplits';
import FriendSplitsCard from './FriendSplitsCard';

const privacy = vi.hoisted(() => ({ hidden: false }));
const store = vi.hoisted(() => ({ bills: [] as SplitBill[], error: '' }));
vi.mock('./PrivacyAmounts', () => ({
  usePrivacyAmounts: () => privacy,
  PrivateAmount: ({ value }: { value: number }) => <span>{value}</span>,
}));
vi.mock('../hooks/useFriendSplits', () => ({ useFriendSplits: () => ({ ...store, raw: null, save: async () => undefined }) }));

// Sample data only.
const bills: SplitBill[] = [
  { id: 'b1', title: 'Makan contoh', date: '2026-12-10', currency: 'IDR', total: 30_000_000, payer: '',
    shares: [{ name: '', amount: 10_000_000, settled: false }, { name: 'Teman A', amount: 10_000_000, settled: true }, { name: 'Teman B', amount: 10_000_000, settled: false }] },
  { id: 'b2', title: 'Tiket contoh', date: '2026-12-12', currency: 'IDR', total: 8_000_000, payer: 'Teman C',
    shares: [{ name: '', amount: 4_000_000, settled: false }, { name: 'Teman C', amount: 4_000_000, settled: false }] },
];
const render = (demo = false) => renderToStaticMarkup(<FriendSplitsCard demo={demo} currency="IDR" currencies={['IDR']} today="2026-12-15" />);

describe('MW-196a: FriendSplitsCard', () => {
  it('invites a first bill when there is none, and stays out of the sample data', () => {
    store.bills = [];
    expect(render()).toContain('Tambah patungan');
    expect(render()).not.toContain('split-row');
    expect(render(true)).toContain('setelah kamu memakai data sendiri');
  });

  it('shows who still owes whom and each owed share with its mark', () => {
    privacy.hidden = false;
    store.bills = bills;
    const html = render();
    expect(html).toContain('Teman B utang ke kamu');
    expect(html).toContain('Kamu utang ke Teman C');
    expect(html).toContain('data-net="10000000"');
    expect(html).toContain('data-net="-4000000"');
    expect(html).not.toContain('Teman A utang');
    expect(html).toContain('Teman C bayar duluan');
    expect(html).toContain('Tandai lunas Teman B ke kamu untuk Makan contoh');
    expect(html).toContain('Batal lunas Teman A ke kamu untuk Makan contoh');
    expect(html).toContain('Tandai lunas Kamu ke Teman C untuk Tiket contoh');
    expect(html.indexOf('Tiket contoh')).toBeLessThan(html.indexOf('Makan contoh'));
  });

  it('says so once every share is settled', () => {
    privacy.hidden = false;
    store.bills = [{ ...bills[1], shares: [{ ...bills[1].shares[0], settled: true }, bills[1].shares[1]] }];
    expect(render()).toContain('Semua patungan sudah lunas.');
  });

  it('hides names, titles and amounts when amounts are hidden', () => {
    privacy.hidden = true;
    store.bills = bills;
    const html = render();
    for (const word of ['Teman A', 'Teman B', 'Teman C', 'Makan contoh', 'Tiket contoh']) expect(html).not.toContain(word);
    expect(html).toContain('Teman 1');
    expect(html).toContain('Teman 3 bayar duluan');
    expect(html).not.toContain('data-net=');
    privacy.hidden = false;
  });
});

describe('MW-196b: recording a settled share', () => {
  it('offers “Catat” only for settled shares, and only where a form can be opened', () => {
    privacy.hidden = false;
    store.bills = bills;
    const html = renderToStaticMarkup(<FriendSplitsCard demo={false} currency="IDR" currencies={['IDR']} today="2026-12-15" onRecord={() => undefined} />);
    expect(html).toContain('Catat pelunasan Teman A ke kamu untuk Makan contoh');
    expect(html).not.toContain('Catat pelunasan Teman B');
    expect(html).not.toContain('Catat pelunasan Kamu ke Teman C');
    expect(render()).not.toContain('Catat pelunasan');
  });
});
