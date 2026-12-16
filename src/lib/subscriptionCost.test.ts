import { describe, expect, it } from 'vitest';
import type { Entry } from './finance';
import { detectRecurring } from './recurringDetection';
import { recurringOverview } from './recurringOverview';
import type { SourceDocument } from './sourceModel';
import { priceRises, yearlyCost } from './subscriptionCost';

let serial = 0;
function entry(date: string, amount: number, note: string, extra: Partial<Entry> = {}): Entry {
  return { id: `s${String(++serial).padStart(4, '0')}`, date, amount, type: 'expense', walletId: 'a', note, category: 'Tagihan', ...extra };
}
function data(...entries: Entry[]): SourceDocument {
  return { app: 'uangku', version: 1, demo: false, state: { version: 1, entries, wallets: [
    { id: 'a', name: 'Bank A', kind: 'bank', currency: 'IDR', openingBalance: 0 },
    { id: 'c', name: 'Dompet cash', kind: 'cash', currency: 'IDR', openingBalance: 0 },
  ] } };
}
const rows = (input: SourceDocument, today: string) => recurringOverview(input, 'IDR', today);

describe('MW-187a subscription cost', () => {
  it('gives a year of each spending pattern at its own price: 12 months or 52 weeks', () => {
    const input = data(
      entry('2026-04-05', 50_000, 'Sewa Contoh'), entry('2026-05-05', 50_000, 'Sewa Contoh'), entry('2026-06-05', 50_000, 'Sewa Contoh'),
      entry('2026-06-02', 7_000, 'Kopi Contoh'), entry('2026-06-09', 7_000, 'Kopi Contoh'), entry('2026-06-16', 7_000, 'Kopi Contoh'),
      entry('2026-06-04', 9_000, 'Saku Contoh', { type: 'income' }), entry('2026-06-11', 9_000, 'Saku Contoh', { type: 'income' }),
      entry('2026-06-18', 9_000, 'Saku Contoh', { type: 'income' }),
    );
    const list = rows(input, '2026-06-20');
    const by = (name: string) => list.find(row => row.pattern.merchant === name)!;
    expect(by('sewa contoh').yearly).toBe(600_000);
    expect(by('kopi contoh').yearly).toBe(364_000);
    expect(by('saku contoh').yearly).toBeUndefined();
    for (const row of list) expect(row.rise).toBeUndefined();
  });

  it('flags a small rise inside the pattern', () => {
    const input = data(entry('2026-04-05', 50_000, 'Musik Contoh'), entry('2026-05-05', 50_000, 'Musik Contoh'), entry('2026-06-05', 52_000, 'Musik Contoh'));
    const [row] = rows(input, '2026-06-20');
    expect(row.rise).toEqual({ from: 50_000, to: 52_000, date: '2026-06-05' });
    expect(row.yearly).toBe(624_000);
  });

  it('flags a bigger rise on the expected day, which the pattern itself leaves out, and prices the year with it', () => {
    const input = data(
      entry('2026-04-05', 50_000, 'Musik Contoh'), entry('2026-05-05', 50_000, 'Musik Contoh'), entry('2026-06-05', 50_000, 'Musik Contoh'),
      entry('2026-07-07', 60_000, 'Musik Contoh'),
    );
    const [row] = rows(input, '2026-07-10');
    expect(row.pattern.amount).toBe(50_000);
    expect(row.rise).toEqual({ from: 50_000, to: 60_000, date: '2026-07-07' });
    expect(row.yearly).toBe(720_000);
  });

  it('ignores a cheaper charge, a charge far from the expected day, other merchants and other wallets', () => {
    const base = [entry('2026-04-05', 50_000, 'Musik Contoh'), entry('2026-05-05', 50_000, 'Musik Contoh'), entry('2026-06-05', 50_000, 'Musik Contoh')];
    expect(rows(data(...base, entry('2026-07-05', 40_000, 'Musik Contoh')), '2026-07-10')[0].rise).toBeUndefined();
    expect(rows(data(...base, entry('2026-06-20', 90_000, 'Musik Contoh')), '2026-06-25')[0].rise).toBeUndefined();
    expect(rows(data(...base, entry('2026-07-05', 90_000, 'Film Contoh')), '2026-07-10')[0].rise).toBeUndefined();
    expect(rows(data(...base, entry('2026-07-05', 90_000, 'Musik Contoh', { walletId: 'c' })), '2026-07-10')[0].rise).toBeUndefined();
    // A charge after today does not count yet.
    expect(rows(data(...base, entry('2026-07-05', 90_000, 'Musik Contoh')), '2026-07-04')[0].rise).toBeUndefined();
  });

  it('keys rises by the first entry of each pattern and skips income', () => {
    const input = data(
      entry('2026-04-05', 50_000, 'Musik Contoh'), entry('2026-05-05', 50_000, 'Musik Contoh'), entry('2026-06-05', 52_000, 'Musik Contoh'),
      entry('2026-06-04', 9_000, 'Saku Contoh', { type: 'income' }), entry('2026-06-11', 9_000, 'Saku Contoh', { type: 'income' }),
      entry('2026-06-18', 9_500, 'Saku Contoh', { type: 'income' }),
    );
    const patterns = detectRecurring(input, { today: '2026-06-20' });
    const rises = priceRises(input, patterns, '2026-06-20');
    const music = patterns.find(pattern => pattern.merchant === 'musik contoh')!;
    expect([...rises.keys()]).toEqual([music.entryIds[0]]);
  });

  it('gives no year when it would not fit a safe integer', () => {
    const [pattern] = detectRecurring(data(
      entry('2026-04-05', 50_000, 'Sewa Contoh'), entry('2026-05-05', 50_000, 'Sewa Contoh'), entry('2026-06-05', 50_000, 'Sewa Contoh'),
    ), { today: '2026-06-20' });
    expect(yearlyCost({ ...pattern, amount: Number.MAX_SAFE_INTEGER })).toBeNull();
  });
});
