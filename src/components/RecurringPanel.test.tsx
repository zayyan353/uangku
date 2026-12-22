import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Entry } from '../lib/finance';
import * as overviewModule from '../lib/recurringOverview';
import type { SourceDocument } from '../lib/sourceModel';

const privacy = vi.hoisted(() => ({ hidden: false }));
vi.mock('./PrivacyAmounts', async () => {
  const { formatMoney } = await import('../lib/finance');
  return {
    usePrivacyAmounts: () => ({ hidden: privacy.hidden }),
    PrivateAmount: ({ value, currency }: { value: number; currency: import('../lib/finance').Currency }) => privacy.hidden ? `${currency} •••••` : formatMoney(value, currency),
  };
});
vi.mock('../lib/recurringOverview', async importOriginal => {
  const actual = await importOriginal<typeof import('../lib/recurringOverview')>();
  return { ...actual, recurringOverview: vi.fn(actual.recurringOverview) };
});
const { default: RecurringPanel, RecurringList } = await import('./RecurringPanel');

let serial = 0;
function entry(date: string, amount: number, note: string, extra: Partial<Entry> = {}): Entry {
  return { id: `e${String(++serial).padStart(4, '0')}`, date, amount, type: 'expense', walletId: 'a', note, category: 'Tagihan', ...extra };
}
function data(...entries: Entry[]): SourceDocument {
  return { app: 'uangku', version: 1, demo: false, state: { version: 1, entries, wallets: [
    { id: 'a', name: 'Bank A', kind: 'bank', currency: 'IDR', openingBalance: 0 },
  ] } };
}
const source = () => data(
  entry('2026-04-05', 50_000, 'Sewa Contoh'), entry('2026-05-05', 50_000, 'Sewa Contoh'), entry('2026-06-05', 50_000, 'Sewa Contoh'),
  entry('2026-03-25', 20_000, 'Musik Contoh'), entry('2026-04-26', 21_000, 'Musik Contoh'), entry('2026-05-24', 20_000, 'Musik Contoh'),
  entry('2026-06-04', 9_000, 'Saku Contoh', { type: 'income' }), entry('2026-06-11', 9_000, 'Saku Contoh', { type: 'income' }),
  entry('2026-06-18', 9_000, 'Saku Contoh', { type: 'income' }),
  entry('2026-04-01', 70_000, 'Nanti Contoh'), entry('2026-05-01', 70_000, 'Nanti Contoh'), entry('2026-05-30', 70_000, 'Nanti Contoh'),
);
const list = (today: string, input = source()) =>
  renderToStaticMarkup(<RecurringList rows={overviewModule.recurringOverview(input, 'IDR', today)} currency="IDR" today={today} />);
const rows = (html: string) => [...html.matchAll(/<li[^>]*>.*?<\/li>/g)].map(match => match[0]);

describe('MW-157b recurring panel', () => {
  it('starts folded and does not search the history until it is opened', () => {
    vi.mocked(overviewModule.recurringOverview).mockClear();
    const html = renderToStaticMarkup(<RecurringPanel data={source()} currency="IDR" today="2026-06-20" />);
    expect(overviewModule.recurringOverview).not.toHaveBeenCalled();
    expect(html).toContain('Kelihatannya rutin');
    expect(html).toContain('semua rekening IDR');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('data-recurring-fold="true"');
    expect(html).not.toContain('<ul');
  });

  it('shows each pattern with its amount, rhythm, wallet and status for this month', () => {
    const items = rows(list('2026-06-20'));
    expect(items).toHaveLength(4);
    // Awaited first; inside a group the nearest expected day first.
    const [music, pocket, rent, later] = items;
    expect(music).toContain('data-status="awaited"');
    expect(music).not.toContain('data-late');
    expect(music).toContain('<strong class="recurring-name">musik contoh</strong>');
    expect(music).toContain('data-amount="20000">sekitar Rp');
    expect(music).toContain('Pengeluaran tiap bulan · Bank A · 3 kali berturut-turut');
    expect(music).toContain('Belum tercatat bulan ini · perkiraan sekitar 25 Jun 2026');

    expect(rent).toContain('data-status="arrived"');
    expect(rent).toContain('data-amount="50000">Rp');
    expect(rent).toContain('<p class="recurring-status">Sudah tercatat bulan ini · 5 Jun 2026</p>');

    expect(pocket).toContain('data-cadence="weekly"');
    expect(pocket).toContain('data-type="income"');
    expect(pocket).toContain('Pemasukan tiap minggu · Bank A · 3 kali berturut-turut');
    expect(pocket).toContain('Sudah tercatat bulan ini · 18 Jun 2026, berikutnya 25 Jun 2026');

    expect(later).toContain('data-status="later"');
    expect(later).toContain('Tidak jatuh bulan ini · berikutnya sekitar 1 Jul 2026');
  });

  it('marks an awaited pattern as late once its expected day has passed', () => {
    const [music] = rows(list('2026-06-27'));
    expect(music).toContain('data-status="awaited" data-late="true"');
    expect(music).toContain('Belum tercatat bulan ini · biasanya sekitar 25 Jun 2026');
  });

  it('does not call a missed weekly day the next one', () => {
    // Recorded on 4, 11 and 18 June; the 25th passed without one and the pattern stays listed until 2 July.
    const pocket = (today: string) => rows(list(today)).find(row => row.includes('saku contoh'));
    expect(pocket('2026-06-25')).toContain('Sudah tercatat bulan ini · 18 Jun 2026, berikutnya 25 Jun 2026</p>');
    expect(pocket('2026-06-26')).toContain('Sudah tercatat bulan ini · 18 Jun 2026, yang berikutnya belum (biasanya 25 Jun 2026)</p>');
  });

  it('says so when nothing looks recurring, and always says that nothing is recorded', () => {
    const empty = list('2026-06-20', data(entry('2026-06-05', 50_000, 'Sekali Contoh')));
    expect(empty).toContain('data-testid="recurring-empty"');
    expect(empty).not.toContain('<ul');
    for (const html of [empty, list('2026-06-20')]) {
      expect(html).toContain('tidak ada catatan yang dibuat atau diubah');
      expect(html).toContain('rekening dan e-wallet IDR');
    }
    // Read-only: no control that could record anything.
    expect(list('2026-06-20')).not.toMatch(/<button|<input|<a /);
  });

  it('MW-187a: gives a year of each bill, their total, and flags a price rise', () => {
    const html = list('2026-06-20');
    // Rent 50 000 x 12, music 20 000 x 12 and the later bill 70 000 x 12; weekly income has no year.
    expect(html).toContain('data-testid="recurring-yearly-total" data-amount="1680000">Pengeluaran rutin setahun: sekitar <strong>Rp');
    expect(html).toContain('(3 tagihan, dengan harga terbaru)');
    const [music, pocket, rent] = rows(html);
    expect(rent).toContain('<p class="recurring-yearly" data-amount="600000">Sekitar Rp');
    expect(music).toContain('data-amount="240000"');
    expect(pocket).not.toContain('recurring-yearly');
    expect(html).not.toContain('price-rise');
    const risen = list('2026-06-20', data(
      entry('2026-04-05', 50_000, 'Sewa Contoh'), entry('2026-05-05', 50_000, 'Sewa Contoh'), entry('2026-06-05', 52_000, 'Sewa Contoh'),
    ));
    expect(risen).toMatch(/data-testid="price-rise">Harga naik dari Rp\s?500 jadi Rp\s?520 pada 5 Jun 2026</);
    expect(risen).toContain('data-amount="624000"');
  });

  it('MW-187b: splits the yearly total by the bills marked as a subscription', () => {
    const today = '2026-06-20', overview = overviewModule.recurringOverview(source(), 'IDR', today);
    const music = overview.find(row => row.pattern.merchant.toLowerCase().includes('musik'))!.pattern;
    const marked = (marks: Array<{ walletId: string; merchant: string }>) => renderToStaticMarkup(<RecurringList rows={overview} currency="IDR" today={today}
      marking={{ marks, onMark: () => undefined }} />);
    const none = marked([]);
    expect(none).toContain('data-testid="recurring-mark-help"');
    expect(none).not.toContain('recurring-split');
    // A box on each bill, none on the weekly income.
    expect([...none.matchAll(/aria-label="Tandai ([^"]+) sebagai langganan"/g)]).toHaveLength(3);
    const html = marked([{ walletId: music.walletId, merchant: music.merchant }]);
    expect(html).toContain('data-testid="recurring-subscriptions" data-amount="240000">Langganan: sekitar <strong>Rp');
    expect(html).toContain('(1 tagihan)');
    expect(html).toContain('data-testid="recurring-other-bills" data-amount="1440000">Tagihan rutin lain, misalnya sewa atau cicilan');
    expect(html).toContain('data-amount="1680000">Pengeluaran rutin setahun');
    expect(html).not.toContain('recurring-mark-help');
    expect(html).toMatch(new RegExp(`aria-label="Tandai ${music.merchant} sebagai langganan" checked=""`));
    // Without a way to save, as with sample data, the marks still split the total but no box is shown.
    const view = renderToStaticMarkup(<RecurringList rows={overview} currency="IDR" today={today} marking={{ marks: [{ walletId: music.walletId, merchant: music.merchant }] }} />);
    expect(view).toContain('recurring-split');
    expect(view).not.toContain('<input');
  });

  it('hides the amounts with the privacy switch but keeps the status', () => {
    privacy.hidden = true;
    try {
      const html = list('2026-06-20');
      expect(html).not.toContain('data-amount');
      expect(html).not.toMatch(/Rp\s?\d/);
      expect(html).toContain('IDR •••••');
      expect(html).toContain('Sudah tercatat bulan ini · 5 Jun 2026');
    } finally { privacy.hidden = false; }
  });
});
