import { describe, expect, it } from 'vitest';
import { CATEGORY_LOCK, RESTORE_JOURNAL } from './fullRestoreStorage';
import {
  addMonths, applyDebtInput, DEBTS_KEY, debtInput, debtStatus, debtTotals, extraPaymentPlan, installmentDueOn, installmentsDueThisMonth, markInstallment,
  MAX_DEBTS, parseStoredDebts, remainingSchedule, removeDebt, serializeDebts, validateDebts, type Debt, type DebtInput,
} from './debts';
import { saveDebts } from './debtStore';
import { storageClaimName } from './metadataClaims';
import type { PersistenceLocks } from './persistence';
import { STORAGE_KEY } from './storage';

class MemoryStorage {
  values = new Map<string, string>();
  writes: Array<[string, string]> = [];
  failOn: string | null = null;
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) {
    if (key === this.failOn) throw new DOMException('Synthetic quota', 'QuotaExceededError');
    this.writes.push([key, value]);
    this.values.set(key, value);
  }
  removeItem(key: string) { this.writes.push([key, '(removed)']); this.values.delete(key); }
}

class MemoryLocks implements PersistenceLocks {
  exclusive: string[] = [];
  claims = new Set<string>();
  async runExclusive<T>(name: string, task: () => T | Promise<T>) { this.exclusive.push(name); return task(); }
  async claim(name: string) {
    if (this.claims.has(name)) return null;
    this.claims.add(name);
    return () => { this.claims.delete(name); };
  }
  async revoke(name: string) { this.claims.delete(name); }
}

// Sample data only: Rp500.000 × 6 due on the 8th from November 2026, and Rp250.000 × 3 due on the 31st.
const paylater: Debt = { id: 'a', name: 'Paylater toko', currency: 'IDR', installment: 50_000_000, total: 6, paid: 2, dueDay: 8, firstMonth: '2026-11' };
const phone: Debt = { id: 'b', name: 'Cicilan HP', currency: 'IDR', installment: 25_000_000, total: 3, paid: 0, dueDay: 31, firstMonth: '2027-01' };
const form = (patch: Partial<DebtInput> = {}): DebtInput => ({ name: 'Paylater toko', currency: 'IDR', installment: '500.000', total: '6', paid: '2', nextDueOn: '2027-01-08', ...patch });

describe('MW-178a debt list format', () => {
  it('serialises in one field order and reads back the same list', () => {
    const raw = serializeDebts([{ firstMonth: '2026-11', dueDay: 8, paid: 2, total: 6, installment: 50_000_000, currency: 'IDR', name: 'Paylater toko', id: 'a' } as Debt]);
    expect(raw).toBe('[{"id":"a","name":"Paylater toko","currency":"IDR","installment":50000000,"total":6,"paid":2,"dueDay":8,"firstMonth":"2026-11"}]');
    expect(serializeDebts(parseStoredDebts(raw))).toBe(raw);
    expect(serializeDebts([])).toBeNull();
    expect(parseStoredDebts(null)).toEqual([]);
  });

  it('rejects anything else instead of dropping it, including fields of a newer version', () => {
    const bad: unknown[] = [null, {}, 'x', [null], [[]], [{ ...paylater, id: '' }], [{ ...paylater, id: 'a b' }], [paylater, { ...phone, id: 'a' }],
      [{ ...paylater, name: '' }], [{ ...paylater, name: ' Paylater' }], [{ ...paylater, name: 'x'.repeat(61) }], [{ ...paylater, name: 'a\nb' }],
      [{ ...paylater, currency: 'XYZ' }], [{ ...paylater, installment: 0 }], [{ ...paylater, installment: 1.5 }], [{ ...paylater, installment: '1' }],
      [{ ...paylater, total: 0 }], [{ ...paylater, total: 601 }], [{ ...paylater, paid: -1 }], [{ ...paylater, paid: 7 }],
      [{ ...paylater, dueDay: 0 }], [{ ...paylater, dueDay: 32 }], [{ ...paylater, firstMonth: '2026-13' }], [{ ...paylater, firstMonth: '2026-1' }],
      [{ ...paylater, installment: Number.MAX_SAFE_INTEGER, total: 2 }], [{ ...paylater, interest: 0 }],
      Array.from({ length: MAX_DEBTS + 1 }, (_, index) => ({ ...paylater, id: `d${index}` }))];
    for (const item of bad) expect(() => validateDebts(item), JSON.stringify(item).slice(0, 80)).toThrow(/Daftar utang/);
    expect(() => parseStoredDebts('{bad')).toThrow(/tidak dapat dibaca/);
    expect(() => parseStoredDebts(' '.repeat(32 * 1024 + 1))).toThrow(/32 KiB/);
  });
});

describe('MW-178a debt schedule', () => {
  it('moves due dates month by month and keeps the due day within shorter months', () => {
    expect(addMonths('2026-11', 2)).toBe('2027-01');
    expect(addMonths('2027-01', -2)).toBe('2026-11');
    expect(installmentDueOn(paylater, 0)).toBe('2026-11-08');
    expect(installmentDueOn(paylater, 5)).toBe('2027-04-08');
    expect(installmentDueOn(phone, 1)).toBe('2027-02-28');
    expect(installmentDueOn({ dueDay: 31, firstMonth: '2028-02' }, 0)).toBe('2028-02-29');
  });

  it('gives what is left, the next due date, the payoff day and lateness', () => {
    expect(debtStatus(paylater, '2026-12-15')).toEqual({ left: 4, remaining: 200_000_000, nextDueOn: '2027-01-08', lastDueOn: '2027-04-08', overdue: false, overdueCount: 0 });
    expect(debtStatus(paylater, '2027-01-08').overdue).toBe(false);
    expect(debtStatus(paylater, '2027-02-09')).toMatchObject({ overdue: true, overdueCount: 2 });
    expect(debtStatus({ ...paylater, paid: 6 }, '2027-12-01')).toEqual({ left: 0, remaining: 0, nextDueOn: null, lastDueOn: '2027-04-08', overdue: false, overdueCount: 0 });
  });

  it('adds up open debts per currency and leaves paid-off ones out', () => {
    const lira: Debt = { ...phone, id: 'c', currency: 'TRY', installment: 100_000, total: 2, paid: 0 };
    expect(debtTotals([paylater, phone, { ...phone, id: 'd', paid: 3 }, lira])).toEqual([
      { currency: 'IDR', remaining: 275_000_000, monthly: 75_000_000, open: 2 },
      { currency: 'TRY', remaining: 200_000, monthly: 100_000, open: 1 },
    ]);
  });

  it('falls month by month to zero when every installment is paid on time', () => {
    expect(remainingSchedule([paylater, phone], 'IDR')).toEqual([
      { month: '2027-01', remaining: 275_000_000 },
      { month: '2027-02', remaining: 200_000_000 },
      { month: '2027-03', remaining: 125_000_000 },
      { month: '2027-04', remaining: 50_000_000 },
      { month: '2027-05', remaining: 0 },
    ]);
    expect(remainingSchedule([paylater], 'TRY')).toEqual([]);
    expect(remainingSchedule([{ ...paylater, paid: 6 }], 'IDR')).toEqual([]);
  });

  it('estimates how much sooner an extra payment each month pays a debt off', () => {
    // 4 × 500.000 left = 2.000.000; paying 700.000 a month takes 3 months instead of 4.
    expect(extraPaymentPlan(paylater, 20_000_000)).toEqual({ months: 3, lastDueOn: '2027-03-08', monthsSaved: 1 });
    expect(extraPaymentPlan(paylater, 1)).toEqual({ months: 4, lastDueOn: '2027-04-08', monthsSaved: 0 });
    expect(extraPaymentPlan(paylater, 200_000_000)).toEqual({ months: 1, lastDueOn: '2027-01-08', monthsSaved: 3 });
    expect(extraPaymentPlan(paylater, 0)).toBeNull();
    expect(extraPaymentPlan({ ...paylater, paid: 6 }, 100)).toBeNull();
  });
});

describe('MW-178a debt form', () => {
  it('turns the next due date and the count already paid into the first month', () => {
    expect(applyDebtInput([], 'a', form())).toEqual([paylater]);
    expect(debtInput(paylater, 'TRY')).toEqual(form({ installment: '500000' }));
    expect(debtInput(undefined, 'TRY')).toEqual({ name: '', currency: 'TRY', installment: '', total: '', paid: '0', nextDueOn: '' });
    const edited = applyDebtInput([paylater, phone], 'a', form({ name: '  Paylater   baru ', paid: '3', nextDueOn: '2027-02-08' }));
    expect(edited).toEqual([{ ...paylater, name: 'Paylater baru', paid: 3 }, phone]);
  });

  it('explains what to fix and changes nothing on invalid text', () => {
    const cases: Array<[Partial<DebtInput>, RegExp]> = [
      [{ name: ' ' }, /Nama utang/], [{ installment: '0' }, /Cicilan per bulan/], [{ installment: 'abc' }, /Cicilan per bulan/],
      [{ total: '0' }, /Jumlah cicilan/], [{ total: '601' }, /Jumlah cicilan/], [{ paid: '7' }, /sudah dibayar: isi angka 0 sampai 6/],
      [{ paid: '6' }, /tidak perlu dicatat/], [{ nextDueOn: '' }, /Jatuh tempo/], [{ installment: '90.000.000.000.000', total: '600' }, /terlalu besar/],
    ];
    for (const [patch, message] of cases) expect(() => applyDebtInput([], 'x', form(patch)), JSON.stringify(patch)).toThrow(message);
    const full = Array.from({ length: MAX_DEBTS }, (_, index) => ({ ...paylater, id: `d${index}` }));
    expect(() => applyDebtInput(full, 'new', form())).toThrow(/sudah berisi 50 utang/);
  });

  it('counts installments one at a time and removes debts', () => {
    expect(markInstallment([paylater], 'a', 1)[0].paid).toBe(3);
    expect(markInstallment([paylater], 'a', -1)[0].paid).toBe(1);
    expect(() => markInstallment([{ ...paylater, paid: 6 }], 'a', 1)).toThrow(/sudah dibayar/);
    expect(() => markInstallment([{ ...paylater, paid: 0 }], 'a', -1)).toThrow(/Belum ada/);
    expect(() => markInstallment([paylater], 'x', 1)).toThrow(/sudah tidak ada/);
    expect(removeDebt([paylater, phone], 'a')).toEqual([phone]);
    // A paid-off debt can still be edited: its form shows the last due date.
    const done = { ...paylater, paid: 6 };
    expect(applyDebtInput([done], 'a', debtInput(done, 'IDR'))).toEqual([done]);
  });
});

const ledger = '{"app":"uangku","version":1,"demo":false,"state":{"version":1,"wallets":[],"entries":[]}}';

describe('MW-178a saving the debt list', () => {
  it('writes under the category lock with a claim, skips unchanged text and removes the key when empty', async () => {
    const storage = new MemoryStorage(), locks = new MemoryLocks();
    storage.values.set(STORAGE_KEY, ledger);
    const first = await saveDebts(storage, locks, [paylater], null);
    expect(locks.exclusive).toEqual([CATEGORY_LOCK]);
    expect(storage.values.get(DEBTS_KEY)).toBe(first.raw);
    expect(first.debts).toEqual([paylater]);
    expect(locks.claims.has(await storageClaimName(null, DEBTS_KEY))).toBe(true);
    storage.writes = [];
    await saveDebts(storage, locks, [paylater], first.raw);
    expect(storage.writes).toEqual([]);
    await saveDebts(storage, locks, [], first.raw);
    expect(storage.values.has(DEBTS_KEY)).toBe(false);
    expect(storage.values.get(STORAGE_KEY)).toBe(ledger);
  });

  it('refuses when another tab changed the list, during a restore, without Web Locks and on a full quota', async () => {
    const storage = new MemoryStorage(), locks = new MemoryLocks();
    const raw = serializeDebts([paylater]);
    storage.values.set(DEBTS_KEY, raw!);
    await expect(saveDebts(storage, locks, [phone], null)).rejects.toThrow(/berubah di tab lain/);
    storage.values.set(RESTORE_JOURNAL, '{}');
    await expect(saveDebts(storage, locks, [phone], raw)).rejects.toThrow(/Pemulihan lengkap/);
    storage.values.delete(RESTORE_JOURNAL);
    await expect(saveDebts(storage, undefined, [phone], raw)).rejects.toThrow(/Web Locks/);
    storage.failOn = DEBTS_KEY;
    await expect(saveDebts(storage, locks, [phone], raw)).rejects.toThrow();
    expect(storage.values.get(DEBTS_KEY)).toBe(raw);
    await expect(saveDebts(storage, locks, [{ ...phone, total: 0 }], raw)).rejects.toThrow(/Daftar utang/);
  });
});

describe('MW-178b installments due this month', () => {
  const debt = (id: string, fields: Partial<Debt>): Debt =>
    ({ id, name: id, currency: 'IDR', installment: 10_000_000, total: 6, paid: 0, dueDay: 8, firstMonth: '2026-12', ...fields });

  it('lists unpaid installments up to the end of the month, late ones first, and marks the next of each debt', () => {
    const rows = installmentsDueThisMonth([
      debt('Telat', { firstMonth: '2026-10', paid: 1 }),
      debt('Akhir', { dueDay: 31 }),
      debt('Lunas', { firstMonth: '2026-10', total: 2, paid: 2 }),
      debt('Nanti', { firstMonth: '2027-01' }),
    ], '2026-12-15');
    expect(rows.map(row => [row.debt.id, row.installment, row.dueOn, row.overdue, row.next])).toEqual([
      ['Telat', 2, '2026-11-08', true, true], ['Telat', 3, '2026-12-08', true, false], ['Akhir', 1, '2026-12-31', false, true]]);
  });

  it('uses the last day of a short month and refuses an invalid day', () => {
    expect(installmentsDueThisMonth([debt('Feb', { dueDay: 31, firstMonth: '2027-02' })], '2027-02-01')[0].dueOn).toBe('2027-02-28');
    expect(() => installmentsDueThisMonth([], '2026-02-30')).toThrow('Tanggal hari ini tidak valid.');
  });
});
