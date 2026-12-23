import { describe, expect, it } from 'vitest';
import { balanceForecast } from './balanceForecast';
import type { Debt } from './debts';
import { monthlyRoutines, type TransactionTemplate } from './transactionTemplates';
import type { Entry } from './finance';
import type { SourceDocument } from './sourceModel';

let serial = 0;
function entry(date: string, amount: number, extra: Partial<Entry> = {}): Entry {
  return { id: `e${String(++serial).padStart(4, '0')}`, date, amount, type: 'expense', walletId: 'a', note: 'Langganan Contoh', category: 'Tagihan', ...extra };
}
function data(...entries: Entry[]): SourceDocument {
  return { app: 'uangku', version: 1, demo: false, state: { version: 1, entries, wallets: [
    { id: 'a', name: 'Bank A', kind: 'bank', currency: 'IDR', openingBalance: 1_000_000 },
    { id: 'b', name: 'Dompet B', kind: 'ewallet', currency: 'IDR', openingBalance: 200_000 },
    { id: 'cash', name: 'Tunai', kind: 'cash', currency: 'IDR', openingBalance: 5_000_000 },
    { id: 'usd', name: 'Bank USD', kind: 'bank', currency: 'USD', openingBalance: 300_000 },
  ] } };
}
const monthly = (day: string, amount: number, extra: Partial<Entry> = {}, months = ['04', '05', '06']) =>
  months.map(month => entry(`2026-${month}-${day}`, amount, extra));
const brief = (source: SourceDocument, today: string, currency: 'IDR' | 'USD' = 'IDR') => {
  const result = balanceForecast(source, currency, today);
  return { ...result, items: result.items.map(item => [item.pattern?.merchant ?? item.plan?.name, item.date, item.signed, item.walletName]) };
};

describe('MW-157c balance forecast', () => {
  it('adds what is still expected this month to the actual balance of today', () => {
    const source = data(
      ...monthly('05', 50_000, { note: 'Sewa Contoh' }), // arrived on 5 June; the next one is in July
      ...monthly('25', 20_000, { note: 'Musik Contoh' }, ['03', '04', '05']), // expected 25 June
      ...monthly('28', 300_000, { note: 'Gaji Contoh', type: 'income', walletId: 'b' }, ['03', '04', '05']), // expected 28 June
      entry('2026-06-10', 7_000, { note: 'Sekali Contoh' }),
      entry('2026-06-21', 9_000, { note: 'Besok Contoh' }), // after today: not in the balance
    );
    // Bank A: 1.000.000 - 3×50.000 - 3×20.000 - 7.000 = 783.000; Dompet B: 200.000 + 3×300.000 = 1.100.000.
    expect(brief(source, '2026-06-20')).toEqual({
      monthEnd: '2026-06-30', balance: 1_883_000, income: 300_000, expense: 20_000, forecast: 2_163_000, overdue: 0, merged: 0, daily: null,
      items: [['musik contoh', '2026-06-25', -20_000, 'Bank A'], ['gaji contoh', '2026-06-28', 300_000, 'Dompet B']],
    });
  });

  it('counts an expected day from today on, and leaves out one that already passed', () => {
    const source = data(...monthly('25', 20_000, { note: 'Musik Contoh' }, ['03', '04', '05']));
    // On the expected day itself the bill is still ahead.
    expect(brief(source, '2026-06-25')).toMatchObject({ balance: 1_140_000, expense: 20_000, forecast: 1_120_000, overdue: 0 });
    // A day later it is overdue: not counted, but reported.
    expect(brief(source, '2026-06-26')).toMatchObject({ items: [], income: 0, expense: 0, forecast: 1_140_000, overdue: 1 });
    // A monthly bill that skipped a whole month (expected 25 June, never came) is still only reported in
    // July: its July day is not guessed while the pattern is this late.
    expect(brief(source, '2026-07-02')).toMatchObject({ monthEnd: '2026-07-31', items: [], expense: 0, forecast: 1_140_000, overdue: 1 });
  });

  it('stops at the last day of the month', () => {
    const source = data(
      ...monthly('30', 40_000, { note: 'Akhir Contoh' }, ['03', '04', '05']),
      ...monthly('01', 60_000, { note: 'Awal Contoh' }),
    );
    // Expected 30 June (the last day) counts; 1 July does not.
    expect(brief(source, '2026-06-20')).toMatchObject({
      monthEnd: '2026-06-30', items: [['akhir contoh', '2026-06-30', -40_000, 'Bank A']], forecast: 1_200_000 - 120_000 - 180_000 - 40_000,
    });
    expect(balanceForecast(data(), 'IDR', '2028-02-10').monthEnd).toBe('2028-02-29');
    expect(balanceForecast(data(), 'IDR', '2026-12-31').monthEnd).toBe('2026-12-31');
  });

  it('counts a weekly pattern once for every week left in the month', () => {
    const source = data(entry('2026-06-01', 10_000, { note: 'Saku Contoh', type: 'income' }),
      entry('2026-06-08', 10_000, { note: 'Saku Contoh', type: 'income' }), entry('2026-06-15', 10_000, { note: 'Saku Contoh', type: 'income' }));
    expect(brief(source, '2026-06-16')).toMatchObject({
      balance: 1_230_000, income: 20_000, forecast: 1_250_000, overdue: 0,
      items: [['saku contoh', '2026-06-22', 10_000, 'Bank A'], ['saku contoh', '2026-06-29', 10_000, 'Bank A']],
    });
    // The 22nd passed without a record: only the 29th is still ahead.
    expect(brief(source, '2026-06-23')).toMatchObject({ items: [['saku contoh', '2026-06-29', 10_000, 'Bank A']], income: 10_000, overdue: 1 });
    // A monthly pattern counts once, however many weeks are left.
    const early = data(...monthly('10', 20_000, { note: 'Musik Contoh' }, ['03', '04', '05']));
    expect(brief(early, '2026-06-02')).toMatchObject({ items: [['musik contoh', '2026-06-10', -20_000, 'Bank A']], expense: 20_000 });
  });

  it('reads only bank and e-wallet accounts of the chosen currency', () => {
    const source = data(
      ...monthly('25', 60_000, { walletId: 'cash', note: 'Tunai Contoh' }, ['03', '04', '05']),
      ...monthly('26', 70_000, { walletId: 'usd', note: 'Dolar Contoh' }, ['03', '04', '05']),
    );
    expect(brief(source, '2026-06-20')).toMatchObject({ balance: 1_200_000, items: [], forecast: 1_200_000 });
    expect(brief(source, '2026-06-20', 'USD')).toMatchObject({
      balance: 90_000, items: [['dolar contoh', '2026-06-26', -70_000, 'Bank USD']], forecast: 20_000,
    });
    const cashOnly: SourceDocument = { ...source, state: { ...source.state, wallets: source.state.wallets.filter(wallet => wallet.id === 'cash') } };
    expect(brief(cashOnly, '2026-06-20')).toEqual({ monthEnd: '2026-06-30', balance: 0, items: [], income: 0, expense: 0, forecast: 0, overdue: 0, merged: 0, daily: null });
  });

  it('gives no forecast when the balance of today cannot be determined, but still lists what is expected', () => {
    const transfer = entry('2026-06-02', 5_000, { type: 'transfer', toWalletId: 'b', toAmount: 5_000, category: '' });
    const source = data(...monthly('25', 20_000, { note: 'Musik Contoh' }, ['03', '04', '05']), transfer);
    const result = balanceForecast(source, 'IDR', '2026-06-20', { transfers: [{ entryId: transfer.id, sourceDate: null, destinationDate: '2026-06-02' }] });
    expect(result).toMatchObject({ balance: null, forecast: null, expense: 20_000 });
    expect(result.items).toHaveLength(1);
    const dated = { transfers: [{ entryId: transfer.id, sourceDate: '2026-06-02', destinationDate: '2026-06-02' }] };
    expect(balanceForecast(source, 'IDR', '2026-06-20', dated).forecast).toBe(1_140_000 - 20_000);
  });

  it('rejects an invalid day and changes nothing', () => {
    const source = data(...monthly('25', 20_000, {}, ['03', '04', '05']));
    const before = JSON.stringify(source);
    balanceForecast(source, 'IDR', '2026-06-20');
    expect(JSON.stringify(source)).toBe(before);
    expect(() => balanceForecast(source, 'IDR', '2026-06-31')).toThrow(RangeError);
  });
});

describe('MW-157d ordinary daily spending', () => {
  // On 20 June the 90 days read are 22 March to 19 June.
  const day = (index: number) => new Date(Date.UTC(2026, 2, 22 + index)).toISOString().slice(0, 10);
  const start = (extra: Partial<Entry> = {}) => entry('2026-03-01', 1_000_000, { type: 'income', note: 'Awal Contoh', ...extra });

  it('takes the median spending per day, counting days without spending, times the days left', () => {
    const source = data(start(),
      // 30 days with two purchases of 2.000 and 30 days with one of 6.000; 30 days without spending.
      ...Array.from({ length: 30 }, (_, i) => [entry(day(i), 2_000, { note: 'Warung Contoh' }), entry(day(i), 2_000, { note: 'Kopi Contoh' })]).flat(),
      ...Array.from({ length: 30 }, (_, i) => entry(day(30 + i), 6_000, { note: `Belanja Contoh ${i}` })),
    );
    const result = balanceForecast(source, 'IDR', '2026-06-20');
    // Sorted: 30 × 0, 30 × 4.000, 30 × 6.000; the lower middle (45th) is 4.000. 21 to 30 June: 10 days.
    expect(result.daily).toEqual({ from: '2026-03-22', to: '2026-06-19', perDay: 4_000, days: 10, total: 40_000, forecast: result.forecast! - 40_000 });
    // The estimate itself stays without it.
    expect(result.forecast).toBe(result.balance);
  });

  it('reads only confirmed, non-recurring spending of the chosen accounts before today', () => {
    // 45 days with spending and 45 without: the lower middle is a day without spending.
    const half = Array.from({ length: 45 }, (_, i) => entry(day(i), 3_000, { note: `Belanja Contoh ${i}` }));
    const quiet = (index: number, extra: Partial<Entry>) => entry(day(index), 50_000, { note: `Lain Contoh ${index}`, ...extra });
    const source = data(start(), ...half,
      // A monthly bill, twice on quiet days, belongs to a pattern, so it is not ordinary spending.
      ...monthly('15', 20_000, { note: 'Musik Contoh' }),
      quiet(46, { type: 'income' }), quiet(47, { type: 'unreviewed' }), quiet(48, { walletId: 'cash' }), quiet(49, { walletId: 'usd' }),
      quiet(52, { type: 'transfer', toWalletId: 'b', toAmount: 50_000, category: '' }), quiet(53, { type: 'adjustment' }),
      entry('2026-06-20', 50_000, { note: 'Hari Ini Contoh' }), entry('2026-06-25', 50_000, { note: 'Nanti Contoh' }),
      entry('2026-03-21', 50_000, { note: 'Lama Contoh' }),
    );
    expect([day(54), day(85)]).toEqual(['2026-05-15', '2026-06-15']);
    expect(balanceForecast(source, 'IDR', '2026-06-20').daily).toMatchObject({ perDay: 0, total: 0 });
    // One more day with spending tips the median.
    source.state.entries.push(entry(day(60), 3_000, { note: 'Satu Lagi Contoh' }));
    expect(balanceForecast(source, 'IDR', '2026-06-20').daily).toMatchObject({ perDay: 3_000, days: 10, total: 30_000 });
  });

  it('gives nothing while the history is shorter than 90 days', () => {
    const spending = Array.from({ length: 80 }, (_, i) => entry(day(i + 1), 5_000, { note: `Belanja Contoh ${i}` }));
    expect(balanceForecast(data(...spending), 'IDR', '2026-06-20').daily).toBeNull();
    // Another currency's or a cash account's older record does not make the history long enough.
    expect(balanceForecast(data(...spending, start({ walletId: 'usd' }), start({ walletId: 'cash' })), 'IDR', '2026-06-20').daily).toBeNull();
    expect(balanceForecast(data(...spending, entry(day(0), 1, { type: 'income', note: 'Awal Contoh' })), 'IDR', '2026-06-20').daily)
      .toMatchObject({ perDay: 5_000, days: 10, total: 50_000 });
  });

  it('has no days left on the last day of the month, and no total without a balance', () => {
    const source = data(start(), ...Array.from({ length: 90 }, (_, i) => entry(day(i + 11), 1_000, { note: `Belanja Contoh ${i}` })));
    expect(balanceForecast(source, 'IDR', '2026-06-30').daily).toMatchObject({ from: '2026-04-01', to: '2026-06-29', perDay: 1_000, days: 0, total: 0 });
    const transfer = entry('2026-06-02', 5_000, { type: 'transfer', toWalletId: 'b', toAmount: 5_000, category: '' });
    source.state.entries.push(transfer);
    const unknown = balanceForecast(source, 'IDR', '2026-06-20', { transfers: [{ entryId: transfer.id, sourceDate: null, destinationDate: '2026-06-02' }] });
    expect(unknown.daily).toMatchObject({ total: 10_000, forecast: null });
  });
});

describe('MW-298 routines and installments in the balance forecast', () => {
  const template = (extra: Partial<TransactionTemplate>): TransactionTemplate =>
    ({ id: 't1', name: 'Kos Contoh', type: 'expense', walletId: 'a', currency: 'IDR', category: 'Tagihan', amount: 30_000, note: '', dueDay: 25, ...extra });
  const debt = (extra: Partial<Debt> = {}): Debt =>
    ({ id: 'd1', name: 'Paylater Contoh', currency: 'IDR', installment: 15_000, total: 6, paid: 1, dueDay: 10, firstMonth: '2026-05', ...extra });

  it('counts unrecorded routines and unpaid installments, late ones included', () => {
    const routines = monthlyRoutines([
      template({}),
      template({ id: 't2', name: 'Uang Saku Contoh', type: 'income', walletId: 'b', amount: 100_000, dueDay: 28 }),
      template({ id: 't3', name: 'Sudah Contoh', dueDay: 5, lastRecordedOn: '2026-06-05' }),
      template({ id: 't4', name: 'Bebas Contoh', amount: undefined }),
      template({ id: 't5', name: 'Dolar Contoh', currency: 'USD', walletId: 'usd' }),
      template({ id: 't6', name: 'Telat Contoh', dueDay: 2, amount: 5_000 }),
    ], '2026-06-20');
    // Installment 2 was due 10 June and is unpaid; installment 3 is due in July.
    const result = balanceForecast(data(), 'IDR', '2026-06-20', undefined, { routines, debts: [debt(), debt({ id: 'd2', currency: 'USD' })] });
    expect(result.items.map(item => [item.plan?.kind, item.plan?.name, item.date, item.signed, item.plan?.overdue, item.plan?.installment])).toEqual([
      ['routine', 'Telat Contoh', '2026-06-02', -5_000, true, undefined],
      ['debt', 'Paylater Contoh', '2026-06-10', -15_000, true, 2],
      ['routine', 'Kos Contoh', '2026-06-25', -30_000, false, undefined],
      ['routine', 'Uang Saku Contoh', '2026-06-28', 100_000, false, undefined],
    ]);
    expect(result).toMatchObject({ balance: 1_200_000, income: 100_000, expense: 50_000, forecast: 1_250_000, merged: 0 });
  });

  it('counts a bill once when the history shows the same amount as a routine or an installment', () => {
    const source = data(
      ...monthly('25', 30_000, { note: 'Kos Bulanan' }, ['03', '04', '05']),
      ...monthly('10', 15_000, { note: 'Paylater Bulanan' }, ['03', '04', '05']),
      ...monthly('27', 9_000, { note: 'Musik Contoh' }, ['03', '04', '05']),
    );
    const routines = monthlyRoutines([template({})], '2026-06-20');
    const result = balanceForecast(source, 'IDR', '2026-06-20', undefined, { routines, debts: [debt({ dueDay: 22 })] });
    expect(result.items.map(item => item.pattern?.merchant ?? item.plan?.name)).toEqual(['Paylater Contoh', 'Kos Contoh', 'musik contoh']);
    expect(result).toMatchObject({ expense: 54_000, merged: 2 });
    // Without the plans the history alone counts the rent and the music; the paylater day (10 June) already passed.
    expect(balanceForecast(source, 'IDR', '2026-06-20')).toMatchObject({ expense: 39_000, merged: 0 });
  });
});
