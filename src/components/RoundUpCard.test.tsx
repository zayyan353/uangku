import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { SourceDocument } from '../lib/sourceModel';
import RoundUpCard, { roundUpTransfer } from './RoundUpCard';

const privacy = vi.hoisted(() => ({ hidden: false }));
vi.mock('./PrivacyAmounts', () => ({
  usePrivacyAmounts: () => privacy,
  PrivateAmount: ({ value }: { value: number }) => <span>{value}</span>,
}));

// Sample data only.
const doc = (amounts: number[]) => ({
  demo: false,
  state: { version: 1, wallets: [{ id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 }],
    entries: amounts.map((amount, index) => ({ id: `e${index}`, date: '2026-12-02', type: 'expense', walletId: 'bank', amount, category: 'Makan', note: '' })) },
}) as unknown as SourceDocument;
const render = (amounts: number[]) => renderToStaticMarkup(<RoundUpCard data={doc(amounts)} currency="IDR" today="2026-12-15" />);

describe('MW-197a: RoundUpCard', () => {
  it('starts at Rp5.000 and says what the month\'s purchases would set aside', () => {
    privacy.hidden = false;
    const html = render([2_350_000, 1_210_000]);
    expect(html).toContain('Hitungan pembulatan');
    expect(html).toMatch(/<option value="500000" selected="">/);
    expect(html).toContain('data-amount="440000"');
    expect(html).toContain('dari 2 transaksi');
  });

  it('says so when nothing needs rounding, and hides the amount when amounts are hidden', () => {
    expect(render([1_000_000])).toContain('Belum ada belanja IDR bulan ini');
    privacy.hidden = true;
    const hiddenHtml = render([2_350_000]);
    expect(hiddenHtml).not.toContain('data-amount=');
    expect(hiddenHtml).not.toMatch(/Rp\s*\d/);
    expect(hiddenHtml).toContain('>5.000 IDR</option>');
    privacy.hidden = false;
  });
});

describe('MW-197b: Catat ke tabungan', () => {
  it('shows the button only with a record handler and a sum to set aside', () => {
    privacy.hidden = false;
    const onRecord = vi.fn();
    const html = renderToStaticMarkup(<RoundUpCard data={doc([2_350_000])} currency="IDR" today="2026-12-15" onRecord={onRecord} />);
    expect(html).toContain('data-testid="round-up-record"');
    expect(html).toContain('Catat ke tabungan');
    expect(render([2_350_000])).not.toContain('round-up-record');
    expect(renderToStaticMarkup(<RoundUpCard data={doc([])} currency="IDR" today="2026-12-15" onRecord={onRecord} />)).not.toContain('round-up-record');
  });

  it('fills a transfer with the sum and leaves the savings account to the user', () => {
    expect(roundUpTransfer('IDR', 440_000, 'Rp5.000')).toEqual({
      currency: 'IDR', amount: 440_000, name: 'Sisihkan hasil pembulatan', note: 'Sisihkan hasil pembulatan ke Rp5.000',
      notice: 'Formulir transfer diisi dari Hitungan pembulatan dengan jumlah bulan ini dan tanggal hari ini. Pilih rekening tabungannya, cek dompet asalnya, lalu simpan.',
    });
  });
});
