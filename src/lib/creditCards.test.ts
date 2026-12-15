import { describe, expect, it } from 'vitest';
import type { Entry, State } from './finance';
import {
  applyCreditCardInput, creditCardCycle, creditCardInput, cycleDates, parseStoredCreditCards, removeCreditCard,
  serializeCreditCards, validateCreditCards, type CreditCardSetting,
} from './creditCards';

// Sample data only: statement on the 15th, due on the 5th of the next month.
const card: CreditCardSetting = { walletId: 'card', statementDay: 15, dueDay: 5 };
const wallets: State['wallets'] = [
  { id: 'bank', name: 'Bank contoh', currency: 'IDR', kind: 'bank', openingBalance: 5_000_000_00 },
  { id: 'card', name: 'Kartu contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 },
];
let next = 0;
const spend = (date: string, amount: number): Entry => ({ id: `e${next++}`, type: 'expense', date, walletId: 'card', amount, category: 'Belanja', note: '' }) as Entry;
const pay = (date: string, amount: number): Entry => ({ id: `e${next++}`, type: 'transfer', date, walletId: 'bank', toWalletId: 'card', amount, toAmount: amount, category: '', note: '' }) as Entry;
const state = (entries: Entry[]): State => ({ version: 1, wallets, entries });

describe('MW-183a credit card storage', () => {
  it('round-trips in one canonical text and removes the key when empty', () => {
    const raw = serializeCreditCards([{ dueDay: 5, walletId: 'card', statementDay: 15 }]);
    expect(raw).toBe(JSON.stringify([card]));
    expect(parseStoredCreditCards(raw)).toEqual([card]);
    expect(serializeCreditCards([])).toBeNull();
    expect(parseStoredCreditCards(null)).toEqual([]);
  });

  it('refuses unknown fields, bad days, the same day twice and a wallet used twice', () => {
    for (const bad of [
      [{ ...card, extra: 1 }], [{ ...card, statementDay: 0 }], [{ ...card, dueDay: 32 }], [{ ...card, dueDay: 1.5 }],
      [{ ...card, dueDay: 15 }], [card, card], [{ ...card, walletId: '' }], {},
    ]) expect(() => validateCreditCards(bad), JSON.stringify(bad)).toThrow(/^Kartu kredit:/);
    expect(() => parseStoredCreditCards('[')).toThrow('Kartu kredit tersimpan tidak dapat dibaca.');
  });
});

describe('MW-183a cycle dates', () => {
  it('uses the last statement on or before today and the first due day after it', () => {
    expect(cycleDates(card, '2026-12-20')).toEqual({ statementOn: '2026-12-15', previousStatementOn: '2026-11-15', dueOn: '2027-01-05', nextStatementOn: '2027-01-15' });
    expect(cycleDates(card, '2026-12-15').statementOn).toBe('2026-12-15');
    expect(cycleDates(card, '2026-12-14')).toEqual({ statementOn: '2026-11-15', previousStatementOn: '2026-10-15', dueOn: '2026-12-05', nextStatementOn: '2026-12-15' });
  });

  it('keeps the due day in the same month when it falls after the statement, and clamps to short months', () => {
    expect(cycleDates({ statementDay: 1, dueDay: 25 }, '2026-12-10').dueOn).toBe('2026-12-25');
    expect(cycleDates({ statementDay: 31, dueDay: 20 }, '2027-02-28')).toMatchObject({ statementOn: '2027-02-28', previousStatementOn: '2027-01-31', dueOn: '2027-03-20' });
  });
});

describe('MW-183a cycle amounts', () => {
  const entries = [spend('2026-11-20', 300_000_00), spend('2026-12-10', 200_000_00), spend('2026-12-18', 150_000_00)];

  it('tells the bill of the last statement apart from the spending since', () => {
    const cycle = creditCardCycle(state(entries), card, '2026-12-20');
    expect(cycle).toMatchObject({ billed: 500_000_00, paidSince: 0, due: 500_000_00, current: 150_000_00, owed: 650_000_00, state: 'open' });
  });

  it('takes payments after the statement off the bill first, then off the running spending', () => {
    expect(creditCardCycle(state([...entries, pay('2026-12-19', 200_000_00)]), card, '2026-12-20'))
      .toMatchObject({ paidSince: 200_000_00, due: 300_000_00, current: 150_000_00, state: 'open' });
    expect(creditCardCycle(state([...entries, pay('2026-12-19', 600_000_00)]), card, '2026-12-20'))
      .toMatchObject({ due: 0, current: 50_000_00, owed: 50_000_00, state: 'paid' });
    // A payment dated after today is not counted yet.
    expect(creditCardCycle(state([...entries, pay('2026-12-25', 600_000_00)]), card, '2026-12-20').due).toBe(500_000_00);
  });

  it('is overdue after the due day and has no bill when nothing was owed at the statement', () => {
    expect(creditCardCycle(state(entries), card, '2027-01-05').state).toBe('open');
    expect(creditCardCycle(state(entries), card, '2027-01-06').state).toBe('overdue');
    expect(creditCardCycle(state(entries.slice(0, 2)), { walletId: 'card', statementDay: 15, dueDay: 5 }, '2027-01-14'))
      .toMatchObject({ statementOn: '2026-12-15', dueOn: '2027-01-05', due: 500_000_00, state: 'overdue' });
    expect(creditCardCycle(state([spend('2026-12-18', 1_000_00)]), card, '2026-12-20')).toMatchObject({ billed: 0, due: 0, current: 1_000_00, state: 'none' });
  });

  it('refuses a missing wallet', () => {
    expect(() => creditCardCycle(state([]), { ...card, walletId: 'gone' }, '2026-12-20')).toThrow('Dompet kartu ini sudah tidak ada.');
  });
});

describe('MW-183a form', () => {
  const ids = new Set(['bank', 'card']);

  it('adds, edits and removes a card', () => {
    const added = applyCreditCardInput([], undefined, { walletId: 'card', statementDay: '15', dueDay: ' 5 ' }, ids);
    expect(added).toEqual([card]);
    expect(creditCardInput(card, 'card')).toEqual({ walletId: 'card', statementDay: '15', dueDay: '5' });
    expect(creditCardInput(undefined, 'bank')).toEqual({ walletId: 'bank', statementDay: '', dueDay: '' });
    expect(applyCreditCardInput(added, 'card', { walletId: 'card', statementDay: '20', dueDay: '10' }, ids)).toEqual([{ walletId: 'card', statementDay: 20, dueDay: 10 }]);
    expect(removeCreditCard(added, 'card')).toEqual([]);
  });

  it('explains what is wrong', () => {
    expect(() => applyCreditCardInput([], undefined, { walletId: 'x', statementDay: '15', dueDay: '5' }, ids)).toThrow('Pilih dompet kartu kredit.');
    expect(() => applyCreditCardInput([card], undefined, { walletId: 'card', statementDay: '15', dueDay: '5' }, ids)).toThrow('Dompet ini sudah dipakai untuk kartu lain.');
    expect(() => applyCreditCardInput([], undefined, { walletId: 'card', statementDay: '32', dueDay: '5' }, ids)).toThrow('Isi tanggal cetak tagihan dengan angka 1 sampai 31.');
    expect(() => applyCreditCardInput([], undefined, { walletId: 'card', statementDay: '15', dueDay: '' }, ids)).toThrow('Isi tanggal jatuh tempo dengan angka 1 sampai 31.');
    expect(() => applyCreditCardInput([], undefined, { walletId: 'card', statementDay: '15', dueDay: '15' }, ids)).toThrow('Tanggal jatuh tempo harus berbeda dari tanggal cetak tagihan.');
  });
});
