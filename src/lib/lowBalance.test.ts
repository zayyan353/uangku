import { describe, expect, it } from 'vitest';
import type { Debt } from './debts';
import type { Entry } from './finance';
import { balancePath } from './lowBalance';
import type { SavingsGoal } from './savingsGoals';
import type { SourceDocument } from './sourceModel';
import { monthlyRoutines, type TransactionTemplate } from './transactionTemplates';

let serial = 0;
function entry(date: string, amount: number, extra: Partial<Entry> = {}): Entry {
  return { id: `e${String(++serial).padStart(4, '0')}`, date, amount, type: 'expense', walletId: 'a', note: 'Langganan Contoh', category: 'Tagihan', ...extra };
}
function data(...entries: Entry[]): SourceDocument {
  return { app: 'uangku', version: 1, demo: false, state: { version: 1, entries, wallets: [
    { id: 'a', name: 'Bank A', kind: 'bank', currency: 'IDR', openingBalance: 1_000_000 },
    { id: 'cash', name: 'Tunai', kind: 'cash', currency: 'IDR', openingBalance: 5_000_000 },
    { id: 'usd', name: 'Bank USD', kind: 'bank', currency: 'USD', openingBalance: 300_000 },
  ] } };
}
const template = (extra: Partial<TransactionTemplate>): TransactionTemplate =>
  ({ id: 't1', name: 'Sewa Contoh', type: 'expense', walletId: 'a', currency: 'IDR', category: 'Tagihan', amount: 400_000, note: '', dueDay: 1, ...extra });
const debt = (extra: Partial<Debt> = {}): Debt =>
  ({ id: 'd1', name: 'Cicilan Contoh', currency: 'IDR', installment: 150_000, total: 3, paid: 0, dueDay: 20, firstMonth: '2026-06', ...extra });
const goal = (extra: Partial<SavingsGoal> = {}): SavingsGoal =>
  ({ id: 'g1', name: 'Laptop Contoh', currency: 'IDR', target: 300_000, saved: 0, startMonth: '2026-06', dueOn: '2026-08-31', ...extra });

describe('MW-340a balance path to the lowest point', () => {
  it('reads to the end of the third month and marks the thinnest day', () => {
    const routines = monthlyRoutines([template({}), template({ id: 't2', name: 'Gaji Contoh', type: 'income', amount: 500_000, dueDay: 25 })], '2026-06-10');
    const path = balancePath(data(), 'IDR', '2026-06-10', 3, { routines, debts: [debt()] });
    expect(path).toMatchObject({ from: '2026-06-10', to: '2026-09-30', start: 1_000_000, counts: { routine: 2, debt: 1, goal: 0, pattern: 0 } });
    // June's rent on the 1st is already late and not recorded, so it counts today.
    expect(path.points).toEqual([
      { date: '2026-06-10', balance: 600_000 }, { date: '2026-06-20', balance: 450_000 }, { date: '2026-06-25', balance: 950_000 },
      { date: '2026-07-01', balance: 550_000 }, { date: '2026-07-20', balance: 400_000 }, { date: '2026-07-25', balance: 900_000 },
      { date: '2026-08-01', balance: 500_000 }, { date: '2026-08-20', balance: 350_000 }, { date: '2026-08-25', balance: 850_000 },
      { date: '2026-09-01', balance: 450_000 }, { date: '2026-09-25', balance: 950_000 },
    ]);
    expect(path.lowest).toEqual({ date: '2026-08-20', balance: 350_000 });
  });

  it('leaves out a routine recorded this month, one past its last month, and other currencies and cash', () => {
    const templates = [
      template({ lastRecordedOn: '2026-06-01' }),
      template({ id: 't2', name: 'Promo Contoh', amount: 50_000, dueDay: 15, endMonth: '2026-07' }),
      template({ id: 't3', name: 'Tunai Contoh', walletId: 'cash', dueDay: 15 }),
      template({ id: 't4', name: 'Dolar Contoh', walletId: 'usd', currency: 'USD', dueDay: 15 }),
      template({ id: 't5', name: 'Bebas Contoh', amount: undefined, dueDay: 15 }),
    ];
    const path = balancePath(data(), 'IDR', '2026-06-10', 3, { routines: monthlyRoutines(templates, '2026-06-10') });
    expect(path.events.map(event => [event.name, event.date, event.signed])).toEqual([
      ['Promo Contoh', '2026-06-15', -50_000], ['Sewa Contoh', '2026-07-01', -400_000], ['Promo Contoh', '2026-07-15', -50_000],
      ['Sewa Contoh', '2026-08-01', -400_000], ['Sewa Contoh', '2026-09-01', -400_000],
    ]);
  });

  it('stops a debt at its last installment and counts a late one today', () => {
    const path = balancePath(data(), 'IDR', '2026-07-25', 6, { debts: [debt({ paid: 1 }), debt({ id: 'd2', name: 'Lunas Contoh', paid: 3 })] });
    expect(path.events.map(event => [event.name, event.date])).toEqual([['Cicilan Contoh', '2026-07-25'], ['Cicilan Contoh', '2026-08-20']]);
    expect(path.counts.debt).toBe(1);
  });

  it('sets aside what a goal still lacks, then its monthly pace until its month', () => {
    const path = balancePath(data(), 'IDR', '2026-06-10', 3, { goals: [goal(), goal({ id: 'g2', name: 'Selesai Contoh', saved: 300_000 })] });
    expect(path.events.map(event => [event.name, event.date, event.signed])).toEqual([
      ['Laptop Contoh', '2026-06-10', -100_000], ['Laptop Contoh', '2026-07-01', -100_000], ['Laptop Contoh', '2026-08-01', -100_000],
    ]);
    expect(path.lowest).toEqual({ date: '2026-08-01', balance: 700_000 });
  });

  it('repeats a monthly pattern from the history, unless a routine stands for it or it is late', () => {
    const months = ['03', '04', '05'];
    const source = data(
      ...months.map(month => entry(`2026-${month}-12`, 30_000, { note: 'Musik Contoh' })),
      ...months.map(month => entry(`2026-${month}-01`, 400_000, { note: 'Sewa Contoh' })),
      ...['02', '03', '04'].map(month => entry(`2026-${month}-05`, 70_000, { note: 'Berhenti Contoh' })),
    );
    const routines = monthlyRoutines([template({ dueDay: 1 })], '2026-06-10');
    const path = balancePath(source, 'IDR', '2026-06-10', 3, { routines });
    expect(path.events.filter(event => event.source === 'pattern').map(event => [event.name, event.date])).toEqual([
      ['musik contoh', '2026-06-12'], ['musik contoh', '2026-07-12'], ['musik contoh', '2026-08-12'], ['musik contoh', '2026-09-12'],
    ]);
    expect(path.counts).toMatchObject({ routine: 1, pattern: 1 });
  });

  it('keeps today when nothing is ahead, and reads 6 or 12 months', () => {
    expect(balancePath(data(), 'IDR', '2026-06-10', 6)).toEqual({
      from: '2026-06-10', to: '2026-12-31', start: 1_000_000, points: [], lowest: { date: '2026-06-10', balance: 1_000_000 }, events: [],
      counts: { routine: 0, debt: 0, goal: 0, pattern: 0 },
    });
    expect(balancePath(data(), 'IDR', '2026-12-23', 12).to).toBe('2027-12-31');
  });

  it('refuses a bad date or a range it does not offer', () => {
    expect(() => balancePath(data(), 'IDR', '2026-02-30', 3)).toThrow('Tanggal acuan');
    expect(() => balancePath(data(), 'IDR', '2026-06-10', 4 as never)).toThrow('3, 6, atau 12');
  });
});

describe('MW-351a (idea 121): the balance ahead follows the bills found in the history', () => {
  it('repeats a weekly bill every week ahead, and leaves out one seen only twice', () => {
    const weekly = ['01', '08', '15'].map(day => entry(`2026-06-${day}`, 20_000, { note: 'Laundry Contoh' }));
    const twice = ['04', '05'].map(month => entry(`2026-${month}-03`, 90_000, { note: 'Baru Contoh' }));
    const path = balancePath(data(...weekly, ...twice), 'IDR', '2026-06-16', 3);
    const dates = path.events.filter(event => event.source === 'pattern').map(event => event.date);
    expect(dates[0]).toBe('2026-06-22');
    expect(dates).toHaveLength(15);
    expect(dates.at(-1)).toBe('2026-09-28');
    expect(path.events.every(event => event.name === 'laundry contoh')).toBe(true);
    expect(path.counts.pattern).toBe(1);
    expect(path.lowest).toEqual({ date: '2026-09-28', balance: 1_000_000 - 3 * 20_000 - 2 * 90_000 - 15 * 20_000 });
  });
});
