import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoredData } from '../lib/storage';
import type { TransferPairSuggestion } from '../lib/transferPairFinder';
import TransferPairFinder from './TransferPairFinder';

const privacy = vi.hoisted(() => ({ hidden: false }));
vi.mock('./PrivacyAmounts', async importOriginal => ({
  ...await importOriginal<typeof import('./PrivacyAmounts')>(),
  usePrivacyAmounts: () => privacy,
}));
vi.mock('./Modal', () => ({ default: ({ title, children }: { title: string; children: ReactNode }) => <div data-title={title}>{children}</div> }));

// Sample data only.
const data = { app: 'uangku', version: 1, demo: false, state: { version: 1, wallets: [
  { id: 'bank', name: 'Bank contoh', kind: 'bank', currency: 'IDR', openingBalance: 0 },
  { id: 'ew', name: 'Dompet contoh', kind: 'ewallet', currency: 'IDR', openingBalance: 0 },
], entries: [
  { id: 'out', date: '2026-11-02', type: 'unreviewed', walletId: 'bank', amount: -25_000_000, category: '', note: 'TOPUP DOMPET CONTOH' },
  { id: 'in', date: '2026-11-03', type: 'income', walletId: 'ew', amount: 25_000_000, category: 'Isi saldo', note: 'Isi saldo dari bank' },
] } } as unknown as StoredData;
const pair = (ambiguous = false): TransferPairSuggestion => ({ debitId: 'out', creditId: 'in', amount: 25_000_000, daysApart: 1, ambiguous });
const render = (pairs: TransferPairSuggestion[]) => renderToStaticMarkup(
  <TransferPairFinder data={data} pairs={pairs} busy={false} onJoin={() => {}} onSkip={() => {}} onClose={() => {}} />);

// MW-274: the pair finder had only a browser test, which never reached the "same amount elsewhere" note.
describe('TransferPairFinder', () => {
  beforeEach(() => { privacy.hidden = false; });

  it('says so when there is no pair to look at', () => {
    const html = render([]);
    expect(html).toContain('data-testid="transfer-pairs-empty"');
    expect(html).not.toContain('data-testid="transfer-pair"');
  });

  it('shows both sides of a pair with its amount and no warning when the pair is clear', () => {
    const html = render([pair()]);
    expect(html).toContain('Keluar dari');
    expect(html).toContain('Bank contoh');
    expect(html).toContain('Masuk ke');
    expect(html).toContain('Dompet contoh');
    expect(html).toMatch(/Rp\s?250\.000/);
    expect(html).toContain('Perlu dicek');
    expect(html).not.toContain('transfer-pair-ambiguous');
  });

  it('asks to look twice when another record has the same amount', () => {
    expect(render([pair(true)])).toContain('data-testid="transfer-pair-ambiguous"');
  });

  // MW-293
  it('names the pair on each button and leaves out an empty category', () => {
    const html = render([pair()]);
    expect(html).toContain('aria-label="Gabung jadi transfer: Bank contoh ke Dompet contoh, 3 Nov 2026"');
    expect(html).toContain('aria-label="Bukan transfer: Bank contoh ke Dompet contoh, 3 Nov 2026"');
    expect(html).toContain('menyembunyikan pasangan itu sampai Uangku dibuka lagi');
  });

  it('shows the app message inside the dialog when one is given', () => {
    const html = renderToStaticMarkup(<TransferPairFinder data={data} receipt={<p data-testid="receipt">Pesan</p>} pairs={[]} busy={false} onJoin={() => {}} onSkip={() => {}} onClose={() => {}} />);
    expect(html).toContain('data-testid="receipt"');
  });

  it('keeps the amount and the notes out while amounts are hidden', () => {
    privacy.hidden = true;
    const html = render([pair()]);
    expect(html).toContain('IDR •••••');
    expect(html).not.toContain('250.000');
    expect(html).not.toContain('TOPUP DOMPET CONTOH');
  });
});
