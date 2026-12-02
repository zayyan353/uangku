import { describe, expect, it } from 'vitest';
import type { Entry } from './finance';
import { recurringOverview } from './recurringOverview';
import type { SourceDocument } from './sourceModel';

let serial = 0;
function entry(date: string, amount: number, extra: Partial<Entry> = {}): Entry {
  return { id: `e${String(++serial).padStart(4, '0')}`, date, amount, type: 'expense', walletId: 'a', note: 'Langganan Contoh', category: 'Tagihan', ...extra };
}
function data(...entries: Entry[]): SourceDocument {
  return { app: 'uangku', version: 1, demo: false, state: { version: 1, entries, wallets: [
    { id: 'a', name: 'Bank A', kind: 'bank', currency: 'IDR', openingBalance: 0 },
    { id: 'b', name: 'Dompet B', kind: 'ewallet', currency: 'IDR', openingBalance: 0 },
    { id: 'cash', name: 'Tunai', kind: 'cash', currency: 'IDR', openingBalance: 0 },
    { id: 'usd', name: 'Bank USD', kind: 'bank', currency: 'USD', openingBalance: 0 },
  ] } };
}
const monthly = (day: string, amount: number, extra: Partial<Entry> = {}, months = ['04', '05', '06']) =>
  months.map(month => entry(`2026-${month}-${day}`, amount, extra));

describe('MW-157b recurring overview', () => {
  it('says whether each pattern was already recorded in the month of today', () => {
    const source = data(
      ...monthly('05', 50_000, { note: 'Sewa Contoh' }),
      ...monthly('25', 20_000, { note: 'Musik Contoh' }, ['03', '04', '05']),
    );
    const rows = recurringOverview(source, 'IDR', '2026-06-20');
    expect(rows.map(row => [row.pattern.merchant, row.status, row.late, row.walletName])).toEqual([
      ['musik contoh', 'awaited', false, 'Bank A'],
      ['sewa contoh', 'arrived', false, 'Bank A'],
    ]);
    expect(rows[0].pattern.nextDate).toBe('2026-06-25');
    // Past its expected day and still not recorded: awaited, and late.
    expect(recurringOverview(source, 'IDR', '2026-06-26')[0]).toMatchObject({ status: 'awaited', late: true });
    // On the expected day itself it is not late yet.
    expect(recurringOverview(source, 'IDR', '2026-06-25')[0]).toMatchObject({ status: 'awaited', late: false });
  });

  it('keeps a pattern whose occurrence for this month came at the end of the last one apart from the missing ones', () => {
    // Expected on the 1st; November's came on 30 October, so nothing is due in November.
    const source = data(entry('2026-09-01', 70_000), entry('2026-10-01', 70_000), entry('2026-10-30', 70_000));
    const [row, ...rest] = recurringOverview(source, 'IDR', '2026-11-05');
    expect(rest).toEqual([]);
    expect(row.pattern).toMatchObject({ lastDate: '2026-10-30', nextDate: '2026-12-01' });
    expect(row).toMatchObject({ status: 'later', late: false });
  });

  it('lists what is still awaited first, then what arrived, then what is not due this month', () => {
    const source = data(
      ...monthly('05', 50_000, { note: 'Sudah Contoh' }),
      ...monthly('28', 30_000, { note: 'Belum Contoh' }, ['03', '04', '05']),
      ...monthly('22', 10_000, { note: 'Awal Contoh' }, ['03', '04', '05']),
      entry('2026-04-01', 70_000, { note: 'Nanti Contoh' }), entry('2026-05-01', 70_000, { note: 'Nanti Contoh' }),
      entry('2026-05-30', 70_000, { note: 'Nanti Contoh' }),
    );
    expect(recurringOverview(source, 'IDR', '2026-06-20').map(row => [row.pattern.merchant, row.status])).toEqual([
      ['awal contoh', 'awaited'], ['belum contoh', 'awaited'], ['sudah contoh', 'arrived'], ['nanti contoh', 'later'],
    ]);
  });

  it('reads only bank and e-wallet accounts of the chosen currency and changes nothing', () => {
    const source = data(
      ...monthly('05', 50_000, { walletId: 'b', note: 'Dompet Contoh', type: 'income' }),
      ...monthly('06', 60_000, { walletId: 'cash', note: 'Tunai Contoh' }),
      ...monthly('07', 70_000, { walletId: 'usd', note: 'Dolar Contoh' }),
    );
    const before = JSON.stringify(source);
    expect(recurringOverview(source, 'IDR', '2026-06-20').map(row => [row.pattern.merchant, row.walletName, row.pattern.type]))
      .toEqual([['dompet contoh', 'Dompet B', 'income']]);
    expect(recurringOverview(source, 'USD', '2026-06-20').map(row => row.pattern.merchant)).toEqual(['dolar contoh']);
    expect(recurringOverview(source, 'EUR', '2026-06-20')).toEqual([]);
    expect(JSON.stringify(source)).toBe(before);
  });
});
