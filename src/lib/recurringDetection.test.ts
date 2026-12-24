import { describe, expect, it } from 'vitest';
import type { Entry } from './finance';
import { detectRecurring } from './recurringDetection';
import { SOURCE_POLICY, type SourceDocument } from './sourceModel';

let serial = 0;
function entry(date: string, amount: number, extra: Partial<Entry> = {}): Entry {
  return { id: `e${String(++serial).padStart(4, '0')}`, date, amount, type: 'expense', walletId: 'a', note: 'Langganan Contoh', category: 'Tagihan', ...extra };
}
function data(...entries: Entry[]): SourceDocument {
  return { app: 'uangku', version: 1, demo: false, state: { version: 1, entries, wallets: [
    { id:'a', name:'A', kind:'bank', currency:'IDR', openingBalance:0 },
    { id:'b', name:'B', kind:'ewallet', currency:'IDR', openingBalance:0 },
  ] } };
}
const detect = (entries: Entry[], today = '2026-06-20') => detectRecurring(data(...entries), { today });

describe('recurring detection', () => {
  it('finds an exact monthly bill from three months in a row and says when the next one is expected', () => {
    const rows = [entry('2026-04-05', 50_000), entry('2026-05-05', 50_000), entry('2026-06-05', 50_000)];
    expect(detect(rows)).toEqual([{
      walletId: 'a', type: 'expense', merchant: 'langganan contoh', cadence: 'monthly', amount: 50_000,
      amountExact: true, dateExact: true, nextDate: '2026-07-05', lastDate: '2026-06-05',
      occurrences: 3, entryIds: rows.map(row => row.id),
    }]);
    expect(detect(rows.slice(1))).toEqual([]);
  });

  it('accepts days up to two off and amounts up to 7.5% off, and marks both as approximate', () => {
    const near = detect([entry('2026-03-10', 100_000), entry('2026-04-12', 107_500), entry('2026-05-08', 92_500), entry('2026-06-10', 100_000)]);
    expect(near).toMatchObject([{ cadence: 'monthly', amount: 100_000, amountExact: false, dateExact: false, nextDate: '2026-07-10', occurrences: 4 }]);

    // The expected day is the one that fits best, so days may be four apart (6 and 10 around 8), not five.
    expect(detect([entry('2026-04-06', 100_000), entry('2026-05-10', 100_000), entry('2026-06-10', 100_000)]))
      .toMatchObject([{ dateExact: false, nextDate: '2026-07-08' }]);
    expect(detect([entry('2026-04-05', 100_000), entry('2026-05-10', 100_000), entry('2026-06-10', 100_000)])).toEqual([]);
    // More than 7.5% from the newest amount ends the run.
    expect(detect([entry('2026-04-10', 107_501), entry('2026-05-10', 100_000), entry('2026-06-10', 100_000)])).toEqual([]);
    expect(detect([entry('2026-04-10', 107_500), entry('2026-05-10', 100_000), entry('2026-06-10', 100_000)])).toHaveLength(1);
  });

  it('keeps an end-of-month day exact through short months and across a year boundary', () => {
    const salary = (date: string) => entry(date, 9_000_000, { type: 'income', note: 'Gaji PT Contoh', category: 'Gaji' });
    const result = detect([salary('2026-11-30'), salary('2026-12-31'), salary('2027-01-31'), salary('2027-02-28')], '2027-03-01');
    expect(result).toMatchObject([{ type: 'income', merchant: 'gaji pt contoh', cadence: 'monthly', dateExact: true, nextDate: '2027-03-31', occurrences: 4 }]);
    expect(detect([salary('2026-12-31'), salary('2027-01-31'), salary('2027-02-28')], '2027-03-01'))
      .toMatchObject([{ dateExact: true, nextDate: '2027-03-31' }]);
    expect(detect([salary('2027-11-01'), salary('2027-12-01'), salary('2028-01-01')], '2028-01-02')).toMatchObject([{ nextDate: '2028-02-01' }]);
  });

  it('does not drift: every day is compared with one expected day, not with the previous occurrence', () => {
    // 1, 3, 5, 7: each two days after the last, but no single day of the month fits all four.
    const result = detect([entry('2026-03-01', 10_000), entry('2026-04-03', 10_000), entry('2026-05-05', 10_000), entry('2026-06-07', 10_000)]);
    expect(result).toMatchObject([{ occurrences: 3, dateExact: false, nextDate: '2026-07-05' }]);
  });

  it('finds a weekly pattern and never calls a daily purchase weekly', () => {
    const weekly = detect([entry('2026-05-25', 20_000), entry('2026-06-01', 20_000), entry('2026-06-09', 21_000), entry('2026-06-15', 20_000)]);
    expect(weekly).toMatchObject([{ cadence: 'weekly', amount: 20_000, amountExact: false, dateExact: false, nextDate: '2026-06-22', lastDate: '2026-06-15', occurrences: 4 }]);
    expect(detect([entry('2026-06-01', 20_000), entry('2026-06-08', 20_000), entry('2026-06-15', 20_000)]))
      .toMatchObject([{ cadence: 'weekly', amountExact: true, dateExact: true, nextDate: '2026-06-22' }]);

    const daily = Array.from({ length: 30 }, (_, i) => entry(`2026-06-${String(i + 1).padStart(2, '0')}`, 20_000));
    expect(detect(daily, '2026-06-30')).toEqual([]);
    // Every two weeks is neither weekly nor monthly here.
    expect(detect([entry('2026-05-04', 20_000), entry('2026-05-18', 20_000), entry('2026-06-01', 20_000), entry('2026-06-15', 20_000)])).toEqual([]);
  });

  it('separates wallets, directions and merchants, and two bills of one merchant by amount', () => {
    const months = ['2026-04', '2026-05', '2026-06'];
    const result = detect([
      ...months.map(month => entry(`${month}-02`, 30_000)),
      ...months.map(month => entry(`${month}-02`, 150_000)),
      ...months.map(month => entry(`${month}-03`, 30_000, { walletId: 'b' })),
      ...months.map(month => entry(`${month}-04`, 30_000, { type: 'income' })),
      ...months.map(month => entry(`${month}-06`, 30_000, { note: 'Listrik Contoh' })),
      // One per wallet, direction or merchant is never enough.
      entry('2026-04-09', 70_000, { note: 'Air Contoh' }), entry('2026-05-09', 70_000, { note: 'Air Contoh', walletId: 'b' }),
      entry('2026-06-09', 70_000, { note: 'Air Contoh', type: 'income' }),
    ]);
    expect(result.map(row => [row.nextDate, row.walletId, row.type, row.merchant, row.amount])).toEqual([
      ['2026-07-02', 'a', 'expense', 'langganan contoh', 30_000],
      ['2026-07-02', 'a', 'expense', 'langganan contoh', 150_000],
      ['2026-07-03', 'b', 'expense', 'langganan contoh', 30_000],
      ['2026-07-04', 'a', 'income', 'langganan contoh', 30_000],
      ['2026-07-06', 'a', 'expense', 'listrik contoh', 30_000],
    ]);
  });

  it('ignores a one-off purchase at the same merchant, whatever its amount', () => {
    const bill = [entry('2026-04-05', 50_000), entry('2026-05-05', 50_000), entry('2026-06-05', 50_000)];
    const result = detect([...bill, entry('2026-05-20', 400_000), entry('2026-06-18', 50_000)]);
    expect(result).toMatchObject([{ nextDate: '2026-07-05', lastDate: '2026-06-05', entryIds: bill.map(row => row.id) }]);
  });

  it('never puts one entry in two patterns', () => {
    // 87.000 is within 7.5% of 93.000 but not of 100.000, so it could start a second run over the same two months.
    const rows = [entry('2026-04-05', 93_000), entry('2026-05-05', 93_000), entry('2026-06-03', 87_000), entry('2026-06-05', 100_000)];
    expect(detect(rows)).toMatchObject([{ lastDate: '2026-06-05', occurrences: 3, entryIds: [rows[0].id, rows[1].id, rows[3].id] }]);
  });

  it('counts only confirmed income and spending up to today, and leaves the fee out of the amount', () => {
    const others = (['transfer', 'adjustment', 'unreviewed', 'movement'] as const).flatMap(type =>
      ['2026-04-05', '2026-05-05', '2026-06-05'].map(date => entry(date, 50_000, { type, note: `Rutin ${type}`, ...(type === 'transfer' ? { toWalletId: 'b', toAmount: 50_000 } : {}) })));
    expect(detect(others)).toEqual([]);

    const future = [entry('2026-05-25', 50_000), entry('2026-06-25', 50_000), entry('2026-07-25', 50_000)];
    expect(detect(future, '2026-07-24')).toEqual([]);
    expect(detect(future, '2026-07-25')).toHaveLength(1);

    expect(detect([entry('2026-04-05', 50_000, { fee: 2_500 }), entry('2026-05-05', 50_000, { fee: 2_500 }), entry('2026-06-05', 50_000, { fee: 2_500 })]))
      .toMatchObject([{ amount: 50_000, amountExact: true }]);
    // No merchant key, an unknown wallet, a broken date or a broken amount: skipped, not thrown.
    expect(detect(['2026-04-05', '2026-05-05', '2026-06-05'].flatMap(date => [
      entry(date, 50_000, { note: '2026-01-01 12345678' }), entry(date, 50_000, { walletId: 'hilang' }),
      entry(date, 0), entry(date, 1.5), entry(date.replace('-05', '-99'), 50_000, { note: 'Tanggal Rusak' }),
    ]))).toEqual([]);
  });

  it('keeps a late pattern for one period, then drops it', () => {
    const rows = [entry('2026-02-05', 50_000), entry('2026-03-05', 50_000), entry('2026-04-05', 50_000)];
    expect(detect(rows, '2026-04-05')).toMatchObject([{ nextDate: '2026-05-05' }]);
    // Late: the expected day has passed, the caller sees nextDate before today.
    expect(detect(rows, '2026-06-04')).toMatchObject([{ nextDate: '2026-05-05', lastDate: '2026-04-05' }]);
    expect(detect(rows, '2026-06-05')).toEqual([]);

    const weekly = [entry('2026-06-01', 20_000), entry('2026-06-08', 20_000), entry('2026-06-15', 20_000)];
    expect(detect(weekly, '2026-06-28')).toHaveLength(1);
    expect(detect(weekly, '2026-06-29')).toEqual([]);
  });

  it('reads the merchant from the bank wording when the entry is linked to a statement row', () => {
    const rows = [entry('2026-04-05', 50_000, { note: 'catatan satu' }), entry('2026-05-05', 50_000, { note: 'catatan dua' }), entry('2026-06-05', 50_000, { note: '' })];
    const source = data(...rows);
    source.metadata = {
      policy: SOURCE_POLICY, statements: [],
      facts: rows.map((row, i) => ({
        id: `f${i}`, walletId: 'a', currency: 'IDR', postedOn: row.date, signedAmount: -row.amount, balanceAfter: 0,
        description: `Toko Contoh ${row.date} #F-00000000${i}`, fingerprintVersion: 'generic-v1' as const, fingerprint: `p${i}`,
      })),
      links: rows.map((row, i) => ({ entryId: row.id, source: `f${i}` })),
    };
    expect(detectRecurring(source, { today: '2026-06-20' })).toMatchObject([{ merchant: 'toko contoh', occurrences: 3 }]);
    expect(detect(rows)).toEqual([]);
  });

  it('changes nothing, gives the same answer in any entry order, and rejects a broken reference day', () => {
    const rows = [entry('2026-04-05', 50_000), entry('2026-05-05', 50_000), entry('2026-06-05', 50_000), entry('2026-06-05', 50_000)];
    const source = data(...rows), before = JSON.stringify(source);
    const result = detectRecurring(source, { today: '2026-06-20' });
    expect(JSON.stringify(source)).toBe(before);
    expect(result).toHaveLength(1);
    expect(detect([...rows].reverse())).toEqual(result);
    expect(detect([])).toEqual([]);
    expect(() => detect(rows, '2026-02-30')).toThrow('Tanggal acuan pola rutin tidak valid.');
    expect(detectRecurring(data())).toEqual([]);
  });
});

describe('MW-350a (idea 120): a bill counts as recurring only after three in a row', () => {
  it('waits for the third month, and a skipped month starts the count again', () => {
    const jan = entry('2026-01-07', 75_000), feb = entry('2026-02-07', 75_000), apr = entry('2026-04-07', 75_000), may = entry('2026-05-07', 75_000);
    expect(detect([jan, feb], '2026-02-20')).toEqual([]);
    expect(detect([jan, feb, apr, may], '2026-05-20')).toEqual([]);
    const jun = entry('2026-06-07', 75_000);
    expect(detect([jan, feb, apr, may, jun], '2026-06-20')).toMatchObject([{ occurrences: 3, entryIds: [apr.id, may.id, jun.id], nextDate: '2026-07-07' }]);
  });

  it('waits for the third week of a weekly bill too', () => {
    const one = entry('2026-06-01', 20_000), two = entry('2026-06-08', 20_000);
    expect(detect([one, two], '2026-06-10')).toEqual([]);
    expect(detect([one, two, entry('2026-06-15', 20_000)], '2026-06-16')).toMatchObject([{ cadence: 'weekly', occurrences: 3 }]);
  });
});
