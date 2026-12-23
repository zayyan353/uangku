import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import * as forecastModule from '../lib/balanceForecast';
import type { Entry } from '../lib/finance';
import type { SourceDocument } from '../lib/sourceModel';
import type { PostingContext } from '../lib/transferPostings';

const privacy = vi.hoisted(() => ({ hidden: false }));
vi.mock('./PrivacyAmounts', async () => {
  const { formatMoney } = await import('../lib/finance');
  return {
    usePrivacyAmounts: () => ({ hidden: privacy.hidden }),
    PrivateAmount: ({ value, currency }: { value: number; currency: import('../lib/finance').Currency }) => privacy.hidden ? `${currency} •••••` : formatMoney(value, currency),
  };
});
vi.mock('../lib/balanceForecast', async importOriginal => {
  const actual = await importOriginal<typeof import('../lib/balanceForecast')>();
  return { ...actual, balanceForecast: vi.fn(actual.balanceForecast) };
});
const { default: BalanceForecastCard, BalanceForecastView, YearEndView, plannedPayAmount } = await import('./BalanceForecastCard');
const { yearEndProjection } = await import('../lib/yearEndProjection');
const { monthlyRoutines } = await import('../lib/transactionTemplates');

let serial = 0;
function entry(date: string, amount: number, note: string, extra: Partial<Entry> = {}): Entry {
  return { id: `e${String(++serial).padStart(4, '0')}`, date, amount, type: 'expense', walletId: 'a', note, category: 'Tagihan', ...extra };
}
function data(...entries: Entry[]): SourceDocument {
  return { app: 'uangku', version: 1, demo: false, state: { version: 1, entries, wallets: [
    { id: 'a', name: 'Bank A', kind: 'bank', currency: 'IDR', openingBalance: 1_000_000 },
    { id: 'b', name: 'Dompet B', kind: 'ewallet', currency: 'IDR', openingBalance: 0 },
  ] } };
}
// On 20 June: balance 1.000.000 - 150.000 - 61.000 + 27.000 = 816.000.
const source = () => data(
  entry('2026-04-05', 50_000, 'Sewa Contoh'), entry('2026-05-05', 50_000, 'Sewa Contoh'), entry('2026-06-05', 50_000, 'Sewa Contoh'),
  entry('2026-03-25', 20_000, 'Musik Contoh'), entry('2026-04-26', 21_000, 'Musik Contoh'), entry('2026-05-24', 20_000, 'Musik Contoh'),
  entry('2026-06-04', 9_000, 'Saku Contoh', { type: 'income' }), entry('2026-06-11', 9_000, 'Saku Contoh', { type: 'income' }),
  entry('2026-06-18', 9_000, 'Saku Contoh', { type: 'income' }),
);
const view = (today: string, input = source(), postings?: PostingContext) =>
  renderToStaticMarkup(<BalanceForecastView forecast={forecastModule.balanceForecast(input, 'IDR', today, postings)} currency="IDR" today={today} />);
const rows = (html: string) => [...html.matchAll(/<li[^>]*>.*?<\/li>/g)].map(match => match[0]);

describe('MW-157c balance forecast card', () => {
  it('starts folded and does not search the history until it is opened', () => {
    vi.mocked(forecastModule.balanceForecast).mockClear();
    const html = renderToStaticMarkup(<BalanceForecastCard data={source()} currency="IDR" today="2026-06-20" />);
    expect(forecastModule.balanceForecast).not.toHaveBeenCalled();
    expect(html).toContain('Perkiraan saldo akhir bulan');
    expect(html).toContain('semua rekening IDR');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('data-forecast-fold="true"');
    expect(html).not.toContain('forecast-total');
  });

  it('shows the estimate, how it adds up, and what feeds it', () => {
    const html = view('2026-06-20');
    // 816.000 + 9.000 (25 June) - 20.000 (25 June) = 805.000.
    expect(html).toMatch(/data-testid="forecast-total" data-amount="805000">.*<span class="forecast-badge">Perkiraan<\/span> Saldo 30 Jun 2026<\/span><strong>Rp/);
    expect(html).toMatch(/Saldo hari ini · 20 Jun 2026<\/dt><dd data-testid="forecast-balance" data-amount="816000">Rp/);
    expect(html).toMatch(/\+ Pemasukan rutin yang ditunggu<\/dt><dd data-testid="forecast-income" data-amount="9000">/);
    expect(html).toMatch(/− Pengeluaran rutin dan cicilan yang ditunggu<\/dt><dd data-testid="forecast-expense" data-amount="20000">/);
    const [music, pocket, ...rest] = rows(html);
    expect(rest).toEqual([]);
    expect(music).toContain('data-type="expense" data-date="2026-06-25"');
    expect(music).toContain('<strong class="recurring-name">musik contoh</strong>');
    expect(music).toContain('data-amount="-20000">− sekitar Rp');
    expect(music).toContain('Pengeluaran tiap bulan · Bank A · perkiraan sekitar 25 Jun 2026');
    expect(pocket).toContain('data-type="income" data-date="2026-06-25"');
    expect(pocket).toContain('data-amount="9000">+ Rp');
    expect(pocket).toContain('Pemasukan tiap minggu · Bank A · perkiraan 25 Jun 2026');
    expect(html).not.toContain('forecast-overdue');
    expect(html).not.toContain('forecast-empty');
  });

  it('says how many patterns are overdue and left out', () => {
    const html = view('2026-06-27');
    expect(html).toContain('data-testid="forecast-overdue">2 pola rutin sudah lewat tanggal biasanya dan belum tercatat.');
    // Both expected days (25 June) passed; nothing else is due before July.
    expect(html).toContain('data-testid="forecast-empty"');
    expect(html).toContain('data-testid="forecast-total" data-amount="816000"');
  });

  it('says so when nothing is expected, and always says that it is an estimate and records nothing', () => {
    const empty = view('2026-06-20', data(entry('2026-06-05', 50_000, 'Sekali Contoh')));
    expect(empty).toContain('data-testid="forecast-empty"');
    expect(empty).toContain('data-testid="forecast-total" data-amount="950000"');
    expect(empty).not.toContain('<ul');
    for (const html of [empty, view('2026-06-20')]) {
      expect(html).toContain('<span class="forecast-badge">Perkiraan</span>');
      expect(html).toContain('Ini perkiraan, bukan saldo bank');
      expect(html).toContain('rekening dan e-wallet IDR');
      expect(html).toContain('tidak ada catatan yang dibuat atau diubah');
      // Read-only: no control that could record anything.
      expect(html).not.toMatch(/<button|<input|<a /);
    }
  });

  it('shows no number when the balance of today is unknown', () => {
    const transfer = entry('2026-06-02', 5_000, 'Pindah Contoh', { type: 'transfer', toWalletId: 'b', toAmount: 5_000, category: '' });
    const input = source();
    input.state.entries.push(transfer);
    const html = view('2026-06-20', input, { transfers: [{ entryId: transfer.id, sourceDate: null, destinationDate: '2026-06-02' }] });
    expect(html).toContain('<strong>Belum dapat diperkirakan</strong>');
    expect(html).toContain('data-testid="forecast-balance">Belum dapat dipastikan');
    expect(html).not.toMatch(/data-testid="forecast-total" data-amount/);
    expect(html).toContain('role="status"');
    expect(rows(html)).toHaveLength(2);
  });

  it('hides every amount with the privacy switch but keeps names and dates', () => {
    privacy.hidden = true;
    try {
      const html = view('2026-06-20');
      expect(html).not.toContain('data-amount');
      expect(html).not.toMatch(/Rp\s?\d/);
      expect(html).toContain('IDR •••••');
      expect(html).toContain('musik contoh');
      expect(html).toContain('perkiraan sekitar 25 Jun 2026');
    } finally { privacy.hidden = false; }
  });
});

describe('MW-157d ordinary daily spending in the forecast card', () => {
  // 90 days before 20 June: 22 March to 19 June. 50 of them with 4.000 of one-off spending, 40 without.
  const daily = () => {
    const input = source();
    input.state.entries.push(entry('2026-03-01', 500_000, 'Awal Contoh', { type: 'income' }),
      ...Array.from({ length: 50 }, (_, i) => entry(new Date(Date.UTC(2026, 2, 22 + i)).toISOString().slice(0, 10), 4_000, `Belanja Contoh ${i}`)));
    return input;
  };

  it('shows the guess apart from the estimate, with how it is made', () => {
    const html = view('2026-06-20', daily());
    // 816.000 + 500.000 - 200.000 = 1.116.000 today; + 9.000 - 20.000 still expected = 1.105.000.
    expect(html).toContain('data-testid="forecast-total" data-amount="1105000"');
    expect(html).toMatch(/<span class="forecast-badge">Tebakan<\/span> Pengeluaran harian biasa/);
    // The lower middle of 40 × 0 and 50 × 4.000 is 4.000 (minor units, so Rp 40); 21 to 30 June are 10 days.
    expect(html).toMatch(/− Sekitar Rp\s?40 per hari × 10 hari lagi<\/dt><dd data-testid="forecast-daily-total" data-amount="40000">/);
    expect(html).toMatch(/Saldo 30 Jun 2026 bila ini ikut dihitung<\/dt><dd data-testid="forecast-daily-balance" data-amount="1065000">/);
    expect(html).toContain('Tebakan statistik, terpisah dari perkiraan di atas');
    expect(html).toContain('90 hari terakhir (22 Mar 2026–19 Jun 2026)');
    // The guess comes after the estimate's own caption, and the list of patterns does not change.
    expect(html.indexOf('forecast-daily')).toBeGreaterThan(html.indexOf('forecast-caption'));
    expect(rows(html)).toHaveLength(2);
    expect(html).not.toMatch(/<button|<input|<a /);
  });

  it('says so while the history is shorter than 90 days', () => {
    const html = view('2026-06-20');
    expect(html).toContain('data-testid="forecast-daily-none">Riwayat rekening dan e-wallet IDR belum sampai 90 hari');
    expect(html).not.toContain('forecast-daily-total');
  });

  it('hides its amounts with the privacy switch', () => {
    privacy.hidden = true;
    try {
      const html = view('2026-06-20', daily());
      expect(html).not.toContain('data-amount');
      expect(html).not.toMatch(/Rp\s?\d/);
      expect(html).toContain('× 10 hari lagi');
    } finally { privacy.hidden = false; }
  });
});

describe('MW-212a year-end projection view', () => {
  const input = () => data(
    entry('2026-10-01', 300_000, 'Gaji Contoh', { type: 'income' }), entry('2026-10-12', 100_000, 'Belanja Contoh'),
    entry('2026-11-01', 300_000, 'Gaji Contoh', { type: 'income' }), entry('2026-11-12', 100_000, 'Belanja Contoh'),
  );
  const render = (yearsAhead: 0 | 1) => renderToStaticMarkup(<YearEndView projection={yearEndProjection(input(), 'IDR', '2026-12-16', yearsAhead)}
    currency="IDR" yearsAhead={yearsAhead} onYears={() => undefined} />);
  it('shows the line from today to the chosen 31 December, and hides the amounts in privacy mode', () => {
    privacy.hidden = false;
    const next = render(1);
    expect(next).toContain('data-testid="year-end-balance" data-amount="1400000"');
    expect(next).toContain('data-testid="year-end-average" data-amount="200000"');
    expect(next).toContain('Saldo 31 Des 2027');
    expect(next).toContain('Akhir tahun ini (2026)');
    expect(next).toContain('Akhir tahun depan (2027)');
    expect(next).toContain('2 bulan terakhir yang sudah selesai (Oktober 2026–November 2026)');
    privacy.hidden = true;
    const hidden = render(0);
    expect(hidden).not.toContain('data-amount');
    expect(hidden).toContain('IDR •••••');
    privacy.hidden = false;
  });
});

describe('MW-298 forecast polish', () => {
  it('lists routines and installments with where they come from, and rounds the year-end line to whole rupiah', () => {
    privacy.hidden = false;
    const routines = monthlyRoutines([{ id: 't1', name: 'Kos Contoh', type: 'expense', walletId: 'a', currency: 'IDR', category: 'Tagihan', amount: 30_000, note: '', dueDay: 2 }], '2026-06-20');
    const debts = [{ id: 'd1', name: 'Paylater Contoh', currency: 'IDR' as const, installment: 15_000, total: 6, paid: 0, dueDay: 25, firstMonth: '2026-06' }];
    const html = renderToStaticMarkup(<BalanceForecastView forecast={forecastModule.balanceForecast(source(), 'IDR', '2026-06-20', undefined, { routines, debts })} currency="IDR" today="2026-06-20" />);
    expect(html).toContain('data-source="routine"');
    expect(html).toContain('Pengeluaran dari “Rutin bulan ini” · Bank A · lewat 2 Jun 2026, belum dicatat');
    expect(html).toContain('Cicilan ke-1 dari “Utang dan cicilan” · jatuh tempo 25 Jun 2026');
    expect(html).toContain('dari “Rutin bulan ini” yang belum dicatat');
    const base = yearEndProjection(data(), 'IDR', '2026-12-16', 0);
    const year = renderToStaticMarkup(<YearEndView projection={{ ...base, balance: 1_400_055, averageNet: 123_456, monthsLeft: 2, projected: 1_646_967 }}
      currency="IDR" yearsAhead={0} onYears={() => undefined} />);
    // Rp 1.234,56 a month becomes Rp 1.235; today's balance stays exact and the line adds 2 × Rp 1.235.
    expect(year).toContain('data-testid="year-end-average" data-amount="123500"');
    expect(year).toContain('data-testid="year-end-total" data-amount="1647055"');
  });
});

describe('MW-199b estimated pay as planned income', () => {
  const work = { currency: 'IDR' as const, wage: 30_000, months: [{ month: '2026-05', minutes: 600 }, { month: '2026-06', minutes: 90 }] };
  it('offers this month’s pay only for the wage currency and a month with hours', () => {
    expect(plannedPayAmount(work, 'IDR', '2026-06-20')).toEqual({ amount: 45_000, minutes: 90 });
    expect(plannedPayAmount(work, 'TRY', '2026-06-20')).toBeNull();
    expect(plannedPayAmount(work, 'IDR', '2026-07-01')).toBeNull();
    expect(plannedPayAmount(null, 'IDR', '2026-06-20')).toBeNull();
  });

  const payView = (included: boolean) => renderToStaticMarkup(<BalanceForecastView forecast={forecastModule.balanceForecast(source(), 'IDR', '2026-06-20')}
    currency="IDR" today="2026-06-20" pay={{ amount: 45_000, minutes: 90, included, onInclude: () => {} }} />);

  it('leaves the estimate as it was until the option is ticked', () => {
    const html = payView(false);
    expect(html).toContain('data-testid="forecast-total" data-amount="805000"');
    expect(html).toMatch(/data-testid="forecast-pay-toggle"/);
    expect(html).not.toContain('checked=""');
    expect(html).not.toContain('forecast-pay"');
    expect(html).toContain('Centangnya tidak disimpan dan tidak membuat catatan apa pun.');
  });

  it('adds the pay to the estimate as a planned line once ticked', () => {
    const html = payView(true);
    expect(html).toContain('data-testid="forecast-total" data-amount="850000"');
    expect(html).toContain('checked=""');
    expect(html).toMatch(/<span class="forecast-badge">Rencana<\/span> \+ Perkiraan gaji · 1,5 jam bulan ini<\/dt><dd data-testid="forecast-pay" data-amount="45000">Rp/);
  });

  it('hides the pay amount in privacy mode', () => {
    privacy.hidden = true;
    try {
      const html = payView(true);
      expect(html).not.toMatch(/data-testid="forecast-pay" data-amount/);
      expect(html).toContain('IDR •••••');
    } finally { privacy.hidden = false; }
  });

  it('offers nothing without the pay', () => {
    expect(view('2026-06-20')).not.toContain('forecast-pay');
  });
});
