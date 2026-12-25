import { describe, expect, it } from 'vitest';
import { allowanceBetween, dailyAllowance, plainMonth, strokeJoins, type DailyAllowanceQuery } from './dailyAllowance';
import type { SourceDocument } from './sourceModel';

// Sample data only.
type Row = [date: string, amount: number, more?: { note?: string; category?: string; wallet?: string; type?: string; toWalletId?: string }];
const doc = (rows: Row[]) => ({
  app: 'uangku', version: 1, demo: false,
  state: {
    version: 1,
    wallets: [
      { id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 },
      { id: 'dompet', name: 'E-wallet contoh', currency: 'IDR', kind: 'ewallet', openingBalance: 0 },
      { id: 'cash', name: 'Cash contoh', currency: 'IDR', kind: 'cash', openingBalance: 0 },
      { id: 'lira', name: 'Lira contoh', currency: 'TRY', kind: 'bank', openingBalance: 0 },
    ],
    entries: rows.map(([date, amount, more = {}], index) => ({
      id: `e${index}`, date, amount, walletId: more.wallet ?? 'bank', type: more.type ?? 'expense', category: more.category ?? 'Makan & minum',
      note: more.note ?? '', ...(more.toWalletId ? { toWalletId: more.toWalletId, toAmount: amount } : {}),
    })),
  },
}) as unknown as SourceDocument;
const rent = (month: string): Row => [`${month}-05`, 90_000_00, { note: 'SEWA CONTOH', category: 'Rumah & sewa' }];
const ask = (rows: Row[], query: Partial<DailyAllowanceQuery> = {}) => dailyAllowance(doc(rows), { currency: 'IDR', month: '2026-12', today: '2026-12-10', ...query });
const states = (rows: Row[], query: Partial<DailyAllowanceQuery> = {}) => ask(rows, query).days.slice(0, 11).map(day => day.state);

describe('MW-363: dailyAllowance', () => {
  it('shares the limit on all spending over the days of the month', () => {
    const result = ask([['2026-12-01', 10_000_00], ['2026-12-02', 10_001_00], ['2026-12-10', 99_000_00]], { totalLimit: 310_000_00 });
    expect(result).toMatchObject({ perDay: 10_000_00, source: 'total', within: 8, judged: 9 });
    // Exactly the allowance is within it; a day without spending is too; today waits until it is over.
    expect(result.days.slice(0, 3)).toEqual([
      { date: '2026-12-01', spent: 10_000_00, outside: 0, state: 'within' }, { date: '2026-12-02', spent: 10_001_00, outside: 0, state: 'over' }, { date: '2026-12-03', spent: 0, outside: 0, state: 'within' }]);
    expect(result.days[9]).toEqual({ date: '2026-12-10', spent: 99_000_00, outside: 0, state: 'today' });
    expect(result.days[10].state).toBe('ahead');
    expect(result.days).toHaveLength(31);
  });

  it('leaves monthly bills out of the day and out of the allowance', () => {
    const rows: Row[] = [rent('2026-09'), rent('2026-10'), rent('2026-11'), rent('2026-12'), ['2026-12-05', 5_000_00]];
    const result = ask(rows, { totalLimit: 400_000_00 });
    // (400.000 - 90.000) / 31 days.
    expect(result.perDay).toBe(10_000_00);
    // The day still says what else went out, so a rent day does not read as a day without spending.
    expect(result.days[4]).toEqual({ date: '2026-12-05', spent: 5_000_00, outside: 90_000_00, state: 'within' });
    // Before the rent is paid, its usual amount is already set aside.
    expect(ask(rows.slice(0, 3), { totalLimit: 400_000_00, today: '2026-12-03' }).perDay).toBe(10_000_00);
  });

  it('uses the category limits together, and counts only what they cover', () => {
    const rows: Row[] = [['2026-12-01', 6_000_00], ['2026-12-02', 50_000_00, { category: 'Belanja' }], ['2026-12-03', 11_000_00]];
    const result = ask(rows, { categoryLimits: { 'Makan & minum': 200_000_00, Transportasi: 110_000_00 } });
    expect(result).toMatchObject({ perDay: 10_000_00, source: 'categories' });
    expect(result.days.slice(0, 3).map(day => day.state)).toEqual(['within', 'within', 'over']);
    expect(result.days[1]).toMatchObject({ spent: 0, outside: 50_000_00 });
    // The limit on all spending comes first when both exist.
    expect(ask(rows, { totalLimit: 620_000_00, categoryLimits: { 'Makan & minum': 1_00 } })).toMatchObject({ perDay: 20_000_00, source: 'total' });
  });

  it('falls back to the average of the three months before', () => {
    const rows: Row[] = [['2026-08-01', 900_000_00], ['2026-09-10', 300_000_00], ['2026-10-10', 310_000_00], ['2026-11-10', 300_000_00], ['2026-12-01', 12_000_00]];
    expect(ask(rows)).toMatchObject({ perDay: 10_000_00, source: 'history', within: 8, judged: 9 });
    // Bills that use up the whole limit say nothing about a day.
    expect(ask([rent('2026-09'), rent('2026-10'), rent('2026-11'), ...rows], { totalLimit: 90_000_00 })).toMatchObject({ perDay: 10_000_00, source: 'history' });
  });

  it('counts the month of the first record from that record on', () => {
    // 11 days of November (20 to 30) and nothing earlier: too little to go by.
    expect(ask([['2026-11-20', 110_000_00], ['2026-12-01', 1_00]])).toMatchObject({ perDay: null, source: null, within: 0, judged: 0 });
    // 16 days, 15 to 30 November.
    expect(ask([['2026-11-15', 160_000_00], ['2026-12-01', 1_00]])).toMatchObject({ perDay: 10_000_00, source: 'history' });
  });

  it('judges no day without a budget or history, and none before the first record', () => {
    expect(states([['2026-12-04', 5_000_00]])).toEqual(['before', 'before', 'before', 'unjudged', 'unjudged', 'unjudged', 'unjudged', 'unjudged', 'unjudged', 'today', 'ahead']);
    expect(ask([], { totalLimit: 310_000_00 })).toMatchObject({ within: 0, judged: 0 });
  });

  it('ignores moves between own wallets, cash, other currencies and rows left out of reports', () => {
    const rows: Row[] = [['2026-12-01', 1_00], ['2026-12-02', 80_000_00, { type: 'transfer', toWalletId: 'dompet', category: '' }],
      ['2026-12-03', 80_000_00, { wallet: 'cash' }], ['2026-12-04', 80_000_00, { wallet: 'lira' }], ['2026-12-05', 80_000_00]];
    const result = ask(rows, { totalLimit: 310_000_00, excluded: new Set(['e4']) });
    expect(result.days.slice(1, 5).map(day => [day.spent, day.state])).toEqual(Array(4).fill([0, 'within']));
  });

  it('reads a finished month in full and refuses a bad month', () => {
    const past = ask([['2026-11-01', 1_00], ['2026-11-30', 90_000_00]], { month: '2026-11', totalLimit: 300_000_00 });
    expect(past).toMatchObject({ perDay: 10_000_00, within: 29, judged: 30 });
    expect(() => ask([], { month: '2026-13' })).toThrow('Bulan jatah harian tidak valid.');
  });
});

describe('MW-366: the highlighted calendar', () => {
  const day = (date: string, state: 'within' | 'over' | 'today' = 'within') => ({ date: `2026-12-${date}`, state });
  const text = (joins: { before: boolean; after: boolean }[]) => joins.map(({ before, after }) => `${before ? '<' : '|'}${after ? '>' : '|'}`).join(' ');

  it('joins neighbouring days into one stroke, and starts a new one on every row', () => {
    // 5 December 2026 is a Saturday, 6 a Sunday, 7 a Monday.
    const days = [day('04'), day('05'), day('06'), day('07'), day('08', 'over'), day('09'), day('10', 'today')];
    expect(text(strokeJoins(days, 'senin'))).toBe('|> <> <| || || || ||');
    expect(text(strokeJoins(days, 'minggu'))).toBe('|> <| |> <| || || ||');
    expect(text(strokeJoins(days, 'sabtu'))).toBe('|| |> <> <| || || ||');
  });

  it('MW-368: counts the days of one week, also across two months', () => {
    const data = doc([['2026-11-30', 30_000_00], ['2026-12-01', 4_000_00], ['2026-12-06', 50_000_00], ['2026-12-07', 99_000_00]]);
    // 310.000 is 10.333 a day in November and 10.000 in December: Monday 30 November and Sunday 6 December are over.
    expect(allowanceBetween(data, { currency: 'IDR', today: '2026-12-10', totalLimit: 310_000_00 }, '2026-11-30', '2026-12-06')).toEqual({ within: 5, judged: 7 });
    expect(allowanceBetween(doc([['2026-12-01', 1_00]]), { currency: 'IDR', today: '2026-12-10' }, '2026-11-30', '2026-12-06')).toEqual({ within: 0, judged: 0 });
  });

  it('shows the dates of the month before the ledger is read', () => {
    const days = plainMonth('2028-02-10');
    expect(days).toHaveLength(29);
    expect(days[8]).toEqual({ date: '2028-02-09', spent: 0, outside: 0, state: 'unjudged' });
    expect(days.slice(9, 11).map(item => item.state)).toEqual(['today', 'ahead']);
  });
});
