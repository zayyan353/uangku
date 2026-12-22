import { describe, expect, it } from 'vitest';
import {
  applySplitInput, evenShares, friendBalances, friendNames, FRIEND_SPLITS_LIMIT, ME, owedShare, parseStoredFriendSplits, removeFriendSplit,
  serializeFriendSplits, setShareSettled, settlementFor, splitInput, validateFriendSplits, type SplitBill, type SplitInput,
} from './friendSplits';

// Sample data only.
const input = (patch: Partial<SplitInput> = {}): SplitInput => ({
  title: 'Makan malam contoh', date: '2026-12-10', currency: 'IDR', total: '300.000', payer: ME, meIncluded: true,
  friends: 'Teman A, Teman B', even: true, amounts: {}, ...patch,
});
const dinner = (): SplitBill[] => applySplitInput([], 'b1', input());

describe('MW-196a: friend splits', () => {
  it('splits evenly with the remainder on the first people, in whole minor units', () => {
    expect(evenShares(1000, ['', 'A', 'B'])).toEqual([334, 333, 333]);
    const [bill] = dinner();
    expect(bill.shares.map(share => [share.name, share.amount])).toEqual([[ME, 10_000_000], ['Teman A', 10_000_000], ['Teman B', 10_000_000]]);
    expect(bill.total).toBe(30_000_000);
  });

  it('reads friends from a comma list, drops repeats and refuses the owner by name', () => {
    expect(friendNames(' Teman A, teman a ,, Teman B ')).toEqual(['Teman A', 'Teman B']);
    expect(() => friendNames('Aku')).toThrow('Aku ikut patungan');
    expect(() => friendNames('x'.repeat(31))).toThrow('Nama teman');
  });

  it('takes typed shares that add up to the total, and says by how much they miss', () => {
    const [bill] = applySplitInput([], 'b1', input({ even: false, amounts: { [ME]: '100.000', 'Teman A': '150.000', 'Teman B': '50.000' } }));
    expect(bill.shares.map(share => share.amount)).toEqual([10_000_000, 15_000_000, 5_000_000]);
    expect(() => applySplitInput([], 'b1', input({ even: false, amounts: { [ME]: '100.000', 'Teman A': '100.000', 'Teman B': '50.000' } })))
      .toThrow(/^Jumlah semua bagian Rp\s250\.000 belum sama dengan total Rp\s300\.000\.$/);
    expect(() => applySplitInput([], 'b1', input({ even: false, amounts: { [ME]: '300.000' } }))).toThrow('Bagian Teman A');
  });

  it('refuses a bill a friend paid that the owner did not join, and a payer who is not in it', () => {
    expect(() => applySplitInput([], 'b1', input({ payer: 'Teman A', meIncluded: false }))).toThrow('kamu harus ikut patungan');
    expect(() => applySplitInput([], 'b1', input({ payer: 'Teman C' }))).toThrow('Yang bayar duluan');
    expect(() => applySplitInput([], 'b1', input({ friends: '' }))).toThrow('Teman yang ikut');
    expect(() => applySplitInput([], 'b1', input({ title: ' ' }))).toThrow('Untuk apa');
    expect(() => applySplitInput([], 'b1', input({ total: '0' }))).toThrow('Total (IDR)');
  });

  it('owes friends\' shares when the owner paid, and the owner\'s share when a friend paid', () => {
    const [mine] = dinner();
    expect(mine.shares.map(share => owedShare(mine, share))).toEqual([false, true, true]);
    const [theirs] = applySplitInput([], 'b2', input({ payer: 'teman a' }));
    expect(theirs.payer).toBe('Teman A');
    expect(theirs.shares.map(share => owedShare(theirs, share))).toEqual([true, false, false]);
    const balances = friendBalances([mine, theirs]);
    expect(balances).toEqual([{ name: 'Teman B', currency: 'IDR', net: 10_000_000, open: 1 }]);
  });

  it('nets what each friend owes and drops a friend once every share is settled', () => {
    let bills = dinner();
    bills = applySplitInput(bills, 'b2', input({ title: 'Tiket contoh', total: '80.000', payer: 'Teman B', friends: 'Teman B' }));
    expect(friendBalances(bills)).toEqual([
      { name: 'Teman A', currency: 'IDR', net: 10_000_000, open: 1 },
      { name: 'Teman B', currency: 'IDR', net: 6_000_000, open: 2 },
    ]);
    bills = setShareSettled(bills, 'b1', 'Teman A', true);
    expect(friendBalances(bills).map(row => row.name)).toEqual(['Teman B']);
    expect(() => setShareSettled(bills, 'b1', ME, true)).toThrow('tidak dapat ditandai');
    bills = setShareSettled(bills, 'b1', 'Teman A', false);
    expect(friendBalances(bills)).toHaveLength(2);
  });

  it('keeps a settled mark when an edit leaves that share alone, and drops it when the share changes', () => {
    let bills = setShareSettled(dinner(), 'b1', 'Teman A', true);
    bills = applySplitInput(bills, 'b1', input({ title: 'Makan malam baru' }));
    expect(bills[0].shares.find(share => share.name === 'Teman A')!.settled).toBe(true);
    bills = applySplitInput(bills, 'b1', input({ total: '450.000' }));
    expect(bills[0].shares.find(share => share.name === 'Teman A')!.settled).toBe(false);
  });

  it('gives back the typed texts for editing', () => {
    const [bill] = applySplitInput([], 'b1', input({ even: false, amounts: { [ME]: '100.000', 'Teman A': '150.000', 'Teman B': '50.000' } }));
    expect(splitInput(bill, 'IDR', '2026-12-15')).toEqual(input({ total: '300000', even: false, amounts: { [ME]: '100000', 'Teman A': '150000', 'Teman B': '50000' } }));
    expect(splitInput(dinner()[0], 'IDR', '2026-12-15').even).toBe(true);
    expect(splitInput(undefined, 'USD', '2026-12-15')).toMatchObject({ currency: 'USD', date: '2026-12-15', payer: ME, meIncluded: true, even: true });
  });

  it('stores nothing when there are no bills, round-trips the stored text and refuses damaged lists', () => {
    expect(serializeFriendSplits([])).toBeNull();
    expect(parseStoredFriendSplits(null)).toEqual([]);
    const bills = dinner();
    expect(parseStoredFriendSplits(serializeFriendSplits(bills))).toEqual(bills);
    expect(removeFriendSplit(bills, 'b1')).toEqual([]);
    const [bill] = bills;
    for (const bad of [
      {}, [{ ...bill, total: 1 }], [{ ...bill, extra: 1 }], [bill, bill],
      [{ ...bill, shares: [{ ...bill.shares[0], settled: true }, ...bill.shares.slice(1)] }],
      [{ ...bill, shares: [bill.shares[0], bill.shares[1], { ...bill.shares[2], name: 'teman a' }] }],
      [{ ...bill, shares: [{ ...bill.shares[0], amount: 30_000_000 }] }],
    ]) expect(() => validateFriendSplits(bad)).toThrow('Patungan');
    expect(() => parseStoredFriendSplits('x'.repeat(FRIEND_SPLITS_LIMIT + 1))).toThrow();
  });
});

describe('MW-196b: what a settled share records', () => {
  it('is money in from a friend when the owner paid, and money out when a friend paid', () => {
    const paid = setShareSettled(dinner(), 'b1', 'Teman A', true)[0];
    expect(settlementFor(paid, 'Teman A')).toEqual({ type: 'income', amount: 10_000_000, currency: 'IDR', note: 'Pelunasan patungan Makan malam contoh dari Teman A' });
    const theirs = applySplitInput([], 'b2', input({ payer: 'Teman B' }));
    const owed = setShareSettled(theirs, 'b2', ME, true)[0];
    expect(settlementFor(owed, ME)).toEqual({ type: 'expense', amount: 10_000_000, currency: 'IDR', note: 'Pelunasan patungan Makan malam contoh ke Teman B' });
  });
  it('refuses a share that is not settled or not owed', () => {
    const bill = dinner()[0];
    expect(() => settlementFor(bill, 'Teman A')).toThrow('Tandai bagian itu lunas dulu');
    expect(() => settlementFor(bill, ME)).toThrow('Tandai bagian itu lunas dulu');
    expect(() => settlementFor(bill, 'Teman Z')).toThrow('Tandai bagian itu lunas dulu');
  });
});
