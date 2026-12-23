import { describe, expect, it } from 'vitest';
import type { Entry, State } from './finance';
import { cycleDates, statementOnOrAfter, type CreditCardSetting } from './creditCards';
import {
  canSplit, cardCycle, installmentDeferral, installmentRows, installmentSchedule, monthsInput, parseStoredCardInstallments,
  serializeCardInstallments, setInstallment, splittableEntries, validateCardInstallments, type CardInstallment,
} from './cardInstallments';

// Sample data only: statement on the 15th, due on the 5th of the next month.
const card: CreditCardSetting = { walletId: 'card', statementDay: 15, dueDay: 5 };
const wallets: State['wallets'] = [
  { id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 5_000_000_00 },
  { id: 'card', name: 'Kartu contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 },
];
const spend = (id: string, date: string, amount: number, extra: Partial<Entry> = {}): Entry =>
  ({ id, type: 'expense', date, walletId: 'card', amount, category: 'Belanja', note: '', ...extra }) as Entry;
const pay = (id: string, date: string, amount: number): Entry =>
  ({ id, type: 'transfer', date, walletId: 'bank', toWalletId: 'card', amount, toAmount: amount, category: '', note: '' }) as Entry;
const state = (entries: Entry[]): State => ({ version: 1, wallets, entries });
const cycleOn = (ledger: State, plans: CardInstallment[], today: string) => cardCycle(ledger, card, plans, today);

describe('MW-332a card installment storage', () => {
  it('round-trips in one canonical text and removes the key when empty', () => {
    const raw = serializeCardInstallments([{ months: 3, entryId: 'tv' }]);
    expect(raw).toBe('[{"entryId":"tv","months":3}]');
    expect(parseStoredCardInstallments(raw)).toEqual([{ entryId: 'tv', months: 3 }]);
    expect(serializeCardInstallments([])).toBeNull();
    expect(parseStoredCardInstallments(null)).toEqual([]);
  });

  it('refuses unknown fields, months out of range and a purchase planned twice', () => {
    const plan = { entryId: 'tv', months: 3 };
    for (const bad of [[{ ...plan, extra: 1 }], [{ ...plan, months: 1 }], [{ ...plan, months: 37 }], [{ ...plan, months: 2.5 }],
      [plan, plan], [{ ...plan, entryId: '' }], {}]) expect(() => validateCardInstallments(bad), JSON.stringify(bad)).toThrow(/^Cicilan kartu:/);
    expect(() => parseStoredCardInstallments('[')).toThrow('Cicilan kartu tersimpan tidak dapat dibaca.');
  });
});

describe('MW-332a installment schedule', () => {
  it('bills equal parts from the first statement on or after the purchase, the first carrying the remainder', () => {
    expect(installmentSchedule({ date: '2026-03-10', amount: 1_000_000_00 + 1 }, 3, 15)).toEqual([
      { statementOn: '2026-03-15', amount: 333_333_35 },
      { statementOn: '2026-04-15', amount: 333_333_33 },
      { statementOn: '2026-05-15', amount: 333_333_33 },
    ]);
    // Bought on the statement day itself: that statement bills it. Bought the day after: the next one does.
    expect(installmentSchedule({ date: '2026-03-15', amount: 600 }, 2, 15)[0].statementOn).toBe('2026-03-15');
    expect(installmentSchedule({ date: '2026-03-16', amount: 600 }, 2, 15)[0].statementOn).toBe('2026-04-15');
  });

  it('keeps the statement day on the 31st through shorter months and bills a fee with the first installment', () => {
    expect(statementOnOrAfter(31, '2027-02-10')).toBe('2027-02-28');
    expect(installmentSchedule({ date: '2027-02-10', amount: 300, fee: 50 }, 3, 31)).toEqual([
      { statementOn: '2027-02-28', amount: 150 },
      { statementOn: '2027-03-31', amount: 100 },
      { statementOn: '2027-04-30', amount: 100 },
    ]);
  });

  it('only splits expenses with at least one minor unit per installment', () => {
    expect(canSplit(spend('a', '2026-03-10', 2))).toBe(true);
    expect(canSplit(spend('a', '2026-03-10', 2), 3)).toBe(false);
    expect(canSplit({ ...spend('a', '2026-03-10', 500), type: 'income' } as Entry)).toBe(false);
    expect(() => installmentSchedule({ date: '2026-03-10', amount: 2 }, 3, 15)).toThrow('Nominalnya terlalu kecil untuk dicicil.');
  });
});

describe('MW-332a the card bill with installments', () => {
  const tv = spend('tv', '2026-03-10', 3_000_000_00);
  const coffee = spend('kopi', '2026-03-12', 50_000_00);
  const plans = [{ entryId: 'tv', months: 3 }];

  it('bills one installment per statement and keeps the rest out of the running spending', () => {
    const ledger = state([tv, coffee]);
    const march = cycleOn(ledger, plans, '2026-03-20');
    expect(march.billed).toBe(1_050_000_00);
    expect(march.current).toBe(1_000_000_00);
    expect(march.later).toBe(1_000_000_00);
    expect(march.owed).toBe(3_050_000_00);
    // Without the plan the whole purchase is billed at once, as before.
    expect(cycleOn(ledger, [], '2026-03-20').billed).toBe(3_050_000_00);
  });

  it('moves the next installment into the bill after each statement and ends at zero', () => {
    const ledger = state([tv, coffee, pay('p1', '2026-04-01', 1_050_000_00), pay('p2', '2026-05-01', 1_000_000_00)]);
    const april = cycleOn(ledger, plans, '2026-04-20');
    expect([april.billed, april.paidSince, april.due, april.current, april.later]).toEqual([1_000_000_00, 0, 1_000_000_00, 1_000_000_00, 0]);
    const may = cycleOn(ledger, plans, '2026-05-20');
    expect([may.billed, may.due, may.current, may.later, may.owed]).toEqual([1_000_000_00, 1_000_000_00, 0, 0, 1_000_000_00]);
  });

  it('defers a purchase made after the statement into the next statements only', () => {
    const ledger = state([spend('hp', '2026-03-18', 600_00)]);
    const cycle = cycleOn(ledger, [{ entryId: 'hp', months: 3 }], '2026-03-20');
    expect([cycle.billed, cycle.current, cycle.later, cycle.owed]).toEqual([0, 200_00, 400_00, 600_00]);
  });

  it('lets a payment beyond the bill lower the running spending before the later installments', () => {
    const ledger = state([tv, coffee, pay('extra', '2026-03-17', 1_550_000_00)]);
    const cycle = cycleOn(ledger, plans, '2026-03-20');
    expect([cycle.due, cycle.current, cycle.later, cycle.owed]).toEqual([0, 500_000_00, 1_000_000_00, 1_500_000_00]);
  });

  it('ignores a plan whose expense was removed, moved to another wallet or is no longer an expense', () => {
    for (const ledger of [state([coffee]), state([{ ...tv, walletId: 'bank' }, coffee]), state([{ ...tv, type: 'income' } as Entry, coffee])])
      expect(installmentDeferral(ledger, plans, card, cycleDates(card, '2026-03-20'), '2026-03-20')).toEqual({ atStatement: 0, later: 0 });
  });
  it('lists each purchase with what is left, the next installment and its statement', () => {
    const rows = installmentRows(state([tv, spend('hp', '2026-03-18', 600_00)]), [...plans, { entryId: 'hp', months: 3 }], card, '2026-04-20');
    expect(rows.map(row => [row.entry.id, row.billedCount, row.remaining, row.next])).toEqual([
      ['hp', 1, 400_00, { statementOn: '2026-05-15', amount: 200_00 }],
      ['tv', 2, 1_000_000_00, { statementOn: '2026-05-15', amount: 1_000_000_00 }],
    ]);
    expect(installmentRows(state([tv]), plans, card, '2026-05-15')[0]).toMatchObject({ billedCount: 3, remaining: 0, next: null });
  });
});

describe('MW-332b changing the plans', () => {
  it('adds, changes and removes a plan, and reads the months typed', () => {
    let plans = setInstallment([], 'tv', 3);
    plans = setInstallment(plans, 'tv', 6);
    expect(plans).toEqual([{ entryId: 'tv', months: 6 }]);
    expect(setInstallment(plans, 'tv', null)).toEqual([]);
    expect(monthsInput(' 12 ')).toBe(12);
    for (const text of ['1', '37', 'abc', '']) expect(() => monthsInput(text)).toThrow('Isi lama cicilan dengan angka 2 sampai 36 bulan.');
  });

  it('offers only card purchases without a plan, newest first', () => {
    const ledger = state([spend('a', '2026-03-01', 100_00), spend('b', '2026-03-05', 100_00), spend('c', '2026-03-03', 1), { ...spend('d', '2026-03-04', 100_00), walletId: 'bank' }, pay('p', '2026-03-06', 100_00)]);
    expect(splittableEntries(ledger, [{ entryId: 'a', months: 2 }], card).map(entry => entry.id)).toEqual(['b']);
    expect(splittableEntries(state([spend('x', '2026-03-01', 100_00), spend('y', '2026-03-02', 100_00)]), [], card, 1).map(entry => entry.id)).toEqual(['y']);
  });
});
