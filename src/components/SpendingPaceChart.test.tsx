import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import SpendingPaceChart, { paceText } from './SpendingPaceChart';
import { spendingPace, spendingPaceBetween } from '../lib/spendingPace';

const privacy = vi.hoisted(() => ({ hidden: false }));
vi.mock('./PrivacyAmounts', () => ({ usePrivacyAmounts: () => ({ hidden: privacy.hidden }) }));

describe('MW-186a spending pace chart', () => {
  const pace = spendingPace([['2026-12-01', 1_000_000], ['2026-12-02', 500_000]], '2026-12', '2026-12-02', 3_100_000)!;

  it('draws the even pace dashed and the real spending solid', () => {
    privacy.hidden = false;
    const html = renderToStaticMarkup(<SpendingPaceChart pace={pace} currency="IDR" />);
    expect(html).toContain('data-status="ahead"');
    expect(html).toContain('class="fi-chart-spending"');
    expect(html).toContain('points="0,100 10.3,67.7 20.6,51.6"');
    expect(html).toContain('Tanggal 31');
    expect(html).toContain('Lebih cepat dari laju anggaran: Rp');
    // MW-319: a key names the two lines.
    expect(html).toContain('<span class="pace-key actual"></span>Pengeluaran sebenarnya<span class="pace-key ideal"></span>Laju ideal sampai batas');
  });

  it('keeps only the sentence, without amounts, in privacy mode', () => {
    privacy.hidden = true;
    const html = renderToStaticMarkup(<SpendingPaceChart pace={pace} currency="IDR" />);
    expect(html).not.toContain('<svg');
    expect(html).not.toContain('pace-legend');
    expect(html).toContain('Lebih cepat dari laju anggaran: di atas garis ideal sampai tanggal 2.');
  });

  it('MW-186b: draws a smaller chart against one category budget, named for that category', () => {
    privacy.hidden = false;
    const html = renderToStaticMarkup(<SpendingPaceChart pace={pace} currency="IDR" category="Makan" />);
    expect(html).toContain('data-testid="category-pace"');
    expect(html).toContain('data-category="Makan"');
    expect(html).toContain('pace-category');
    expect(html).toContain('Laju belanja Makan: garis putus-putus laju ideal sampai anggaran Makan');
    expect(html).not.toContain('Tanggal 31');
    expect(html).not.toContain('pace-legend');
    expect(html).toContain('data-testid="category-pace-text"');
  });

  it('words each status', () => {
    const behind = spendingPace([], '2026-11', '2026-12-02', 100)!;
    expect(paceText(behind, 'IDR', true)).toBe('Di bawah laju anggaran: lebih hemat dari garis ideal sampai akhir bulan.');
    expect(paceText(spendingPace([], '2026-12', '2026-12-01', 100_000)!, 'IDR', false)).toBe('Sesuai laju anggaran sampai tanggal 1.');
  });
});

describe('MW-189b pace over a pay period', () => {
  it('names dates instead of day numbers', () => {
    privacy.hidden = false;
    const pace = spendingPaceBetween([['2026-11-26', 7_000]], '2026-11-25', '2026-12-24', '2026-12-15', 10_000)!;
    expect(paceText(pace, 'IDR', true)).toBe('Sesuai laju anggaran sampai 15 Des 2026.');
    const html = renderToStaticMarkup(<SpendingPaceChart pace={pace} currency="IDR" />);
    expect(html).toContain('25 Nov 2026');
    expect(html).toContain('24 Des 2026');
    expect(html).not.toContain('Tanggal 30');
    const past = spendingPaceBetween([], '2026-10-25', '2026-11-24', '2026-12-15', 100)!;
    expect(paceText(past, 'IDR', true)).toBe('Di bawah laju anggaran: lebih hemat dari garis ideal sampai akhir periode.');
  });
});
