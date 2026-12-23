import { describe, expect, it } from 'vitest';
import type { Entry } from './finance';
import { assertLockedMonthsUnchanged, brokenMonthLock, lockableMonths, lockStillMatches, makeMonthLock, monthClosing, parseStoredMonthLocks, putMonthLock, removeMonthLock, serializeMonthLocks, validateMonthLocks } from './monthLocks';
import type { SourceDocument } from './sourceModel';

const entry = (id: string, date: string, amount: number, extra: Partial<Entry> = {}): Entry =>
  ({ id, date, amount, type: 'expense', walletId: 'bank', note: 'Sintetis', category: 'Makan', ...extra });
const data = (...entries: Entry[]): SourceDocument => ({ app: 'uangku', version: 1, demo: false, state: { version: 1, entries, wallets: [
  { id: 'bank', name: 'Bank sintetis', kind: 'bank', currency: 'IDR', openingBalance: 1_000_000 },
  { id: 'cash', name: 'Tunai', kind: 'cash', currency: 'IDR', openingBalance: 0 },
] } });
const base = [entry('sep', '2026-09-20', 100_000), entry('oct', '2026-10-05', 50_000), entry('in', '2026-10-25', 300_000, { type: 'income' }), entry('nov', '2026-11-02', 20_000)];

describe('MW-343a: locking a month that matched the bank', () => {
  it('locks an ended month at its closing balance and refuses a running one', () => {
    const lock = makeMonthLock(data(...base), 'bank', '2026-10', '2026-12-10', 'l1');
    expect(lock).toEqual({ id: 'l1', walletId: 'bank', month: '2026-10', lockedOn: '2026-12-10', closing: 1_150_000 });
    expect(monthClosing(data(...base), 'bank', '2026-09')).toBe(900_000);
    expect(() => makeMonthLock(data(...base), 'bank', '2026-12', '2026-12-10', 'l2')).toThrow('sudah lewat');
    expect(() => makeMonthLock(data(...base), 'gone', '2026-10', '2026-12-10', 'l2')).toThrow('belum bisa dihitung');
  });

  it('lets category, note and review changes through, and refuses changes to the money of the month', () => {
    const before = data(...base), locks = [makeMonthLock(before, 'bank', '2026-10', '2026-12-10', 'l1')];
    const change = (patch: Partial<Entry>, id = 'oct') => data(...base.map(item => item.id === id ? { ...item, ...patch } : item));
    expect(brokenMonthLock(before, change({ category: 'Belanja', note: 'Kopi #pipit' }), locks)).toBeNull();
    for (const next of [change({ amount: 60_000 }), change({ date: '2026-11-01' }), change({ walletId: 'cash' }), change({ type: 'income' }),
      data(...base.filter(item => item.id !== 'oct')), data(...base, entry('new', '2026-10-30', 1))]) {
      expect(brokenMonthLock(before, next, locks)?.reason).toBe('postings');
    }
    // September is open, but editing it moves October's closing balance.
    expect(brokenMonthLock(before, change({ amount: 90_000 }, 'sep'), locks)?.reason).toBe('closing');
    // November is open and comes after: no effect on the lock.
    expect(brokenMonthLock(before, change({ amount: 1 }, 'nov'), locks)).toBeNull();
    // An opening balance change shifts every closing balance.
    const opened = { ...before, state: { ...before.state, wallets: before.state.wallets.map(w => w.id === 'bank' ? { ...w, openingBalance: 0 } : w) } };
    expect(brokenMonthLock(before, opened, locks)?.reason).toBe('closing');
    expect(() => assertLockedMonthsUnchanged(before, change({ amount: 60_000 }), locks)).toThrow(/Oktober 2026 di Bank sintetis dikunci.*kategori dan catatannya tetap bisa/);
    expect(() => assertLockedMonthsUnchanged(before, change({ amount: 90_000 }, 'sep'), locks)).toThrow('menggeser saldo akhir Oktober 2026 di Bank sintetis');
    expect(lockStillMatches(before, locks[0])).toBe(true);
    // An unused wallet can be deleted; its lock no longer guards anything.
    const cashLock = makeMonthLock(before, 'cash', '2026-10', '2026-12-10', 'l2');
    const noCash = { ...before, state: { ...before.state, wallets: before.state.wallets.filter(w => w.id !== 'cash') } };
    expect(brokenMonthLock(before, noCash, [cashLock])).toBeNull();
  });

  it('covers both sides of a transfer into a locked wallet', () => {
    const transfer = entry('t', '2026-10-10', 40_000, { type: 'transfer', walletId: 'cash', toWalletId: 'bank', toAmount: 40_000 });
    const before = data(...base, transfer), locks = [makeMonthLock(before, 'bank', '2026-10', '2026-12-10', 'l1')];
    expect(brokenMonthLock(before, data(...base, { ...transfer, toAmount: 30_000 }), locks)?.reason).toBe('postings');
    expect(brokenMonthLock(before, data(...base, { ...transfer, note: 'Setor tunai' }), locks)).toBeNull();
  });

  it('stores locks under their own key and never overwrites a list it cannot read', () => {
    const lock = { id: 'l1', walletId: 'bank', month: '2026-10', lockedOn: '2026-12-10', closing: 1_150_000 };
    expect(parseStoredMonthLocks(serializeMonthLocks([lock]))).toEqual([lock]);
    expect(serializeMonthLocks([])).toBeNull();
    expect(parseStoredMonthLocks(null)).toEqual([]);
    expect(() => parseStoredMonthLocks('{')).toThrow('tidak dapat dibaca');
    expect(() => validateMonthLocks([{ ...lock, extra: 1 }])).toThrow('isi tidak dikenal');
    expect(() => validateMonthLocks([{ ...lock, lockedOn: '2026-10-31' }])).toThrow('sesudah bulannya');
    expect(() => validateMonthLocks([lock, { ...lock, id: 'l2' }])).toThrow('bulan dan dompet yang sama');
    const replaced = putMonthLock([lock], { ...lock, id: 'l2', closing: 1 });
    expect(replaced).toEqual([{ ...lock, id: 'l2', closing: 1 }]);
    expect(removeMonthLock(replaced, 'l2')).toEqual([]);
  });
});

describe('MW-343c: months offered for a lock', () => {
  it('lists ended months newest first, across the turn of the year', () => {
    expect(lockableMonths('2027-02-14', 4)).toEqual(['2027-01', '2026-12', '2026-11', '2026-10']);
    expect(lockableMonths('2026-12-23')).toHaveLength(12);
    expect(lockableMonths('2026-12-23')[0]).toBe('2026-11');
  });
});
