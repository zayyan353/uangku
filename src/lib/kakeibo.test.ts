import { describe, expect, it } from 'vitest';
import type { Entry } from './finance';
import {
  kakeiboMonth, kakeiboReport, parseStoredKakeibo, previousMonthOf, serializeKakeibo, validateKakeibo, withMonth, type KakeiboSetting,
} from './kakeibo';
import type { SourceDocument } from './sourceModel';

// Sample data only, in minor units.
function entry(id: string, amount: number, date: string, patch: Partial<Entry> = {}): Entry {
  return { id, amount, type: 'expense', category: 'Makan', note: '', walletId: 'bank', date, ...patch };
}
function source(...entries: Entry[]): SourceDocument {
  return { app: 'uangku', version: 1, demo: false, state: { version: 1, entries, wallets: [
    { id: 'bank', name: 'Bank contoh', currency: 'TRY', kind: 'bank', openingBalance: 0 },
    { id: 'cash', name: 'Tunai contoh', currency: 'TRY', kind: 'cash', openingBalance: 0 },
    { id: 'usd', name: 'Dolar contoh', currency: 'USD', kind: 'ewallet', openingBalance: 0 },
  ] } };
}
const setting: KakeiboSetting = {
  months: [{ month: '2026-11', currency: 'TRY', saveGoal: 50_000, improve: 'Masak di rumah' }],
  groups: [{ category: 'Makan', group: 'kebutuhan' }, { category: 'Kopi', group: 'keinginan' }],
};

describe('MW-205a monthly reflection codec', () => {
  it('stores canonical sorted text and reads it back; nothing saved is no key', () => {
    const raw = serializeKakeibo({ months: [...setting.months], groups: [...setting.groups].reverse() });
    expect(raw).toBe('{"months":[{"month":"2026-11","currency":"TRY","saveGoal":50000,"improve":"Masak di rumah"}],"groups":[{"category":"Kopi","group":"keinginan"},{"category":"Makan","group":"kebutuhan"}]}');
    expect(parseStoredKakeibo(raw)).toEqual({ months: setting.months, groups: [setting.groups[1], setting.groups[0]] });
    expect(serializeKakeibo({ months: [], groups: [] })).toBeNull();
    expect(serializeKakeibo(null)).toBeNull();
    expect(parseStoredKakeibo(null)).toBeNull();
  });

  it('refuses unknown fields, bad values and duplicates instead of dropping them', () => {
    const month = setting.months[0];
    for (const bad of [
      [], { months: [], groups: [], extra: 1 }, { months: [{ ...month, extra: 1 }], groups: [] },
      { months: [{ ...month, month: '2026-13' }], groups: [] }, { months: [{ ...month, saveGoal: 0 }], groups: [] },
      { months: [{ ...month, saveGoal: 1.5 }], groups: [] }, { months: [{ ...month, improve: ' x' }], groups: [] },
      { months: [{ ...month, improve: 'x'.repeat(501) }], groups: [] }, { months: [{ ...month, saveGoal: null, improve: '' }], groups: [] },
      { months: [month, month], groups: [] }, { months: [], groups: [{ category: 'Makan', group: 'lain' }] },
      { months: [], groups: [{ category: 'Makan', group: 'kebutuhan' }, { category: 'Makan', group: 'budaya' }] },
    ]) expect(() => validateKakeibo(bad)).toThrow('Refleksi bulanan');
    expect(() => parseStoredKakeibo('{')).toThrow('tidak dapat dibaca');
  });

  it('replaces one month, drops it when both answers are empty, and changes groups', () => {
    const next = withMonth(setting, { month: '2026-11', currency: 'TRY', saveGoal: null, improve: '  Kurangi jajan  ' }, { Kopi: null, Buku: 'budaya' });
    expect(kakeiboMonth(next, '2026-11', 'TRY')).toEqual({ month: '2026-11', currency: 'TRY', saveGoal: null, improve: 'Kurangi jajan' });
    expect(next.groups).toEqual([{ category: 'Makan', group: 'kebutuhan' }, { category: 'Buku', group: 'budaya' }]);
    expect(withMonth(next, { month: '2026-11', currency: 'TRY', saveGoal: null, improve: ' ' }).months).toEqual([]);
    expect(kakeiboMonth(setting, '2026-11', 'USD')).toBeNull();
    expect(previousMonthOf('2027-01')).toBe('2026-12');
    expect(previousMonthOf('2026-12')).toBe('2026-11');
  });
});

describe('MW-205a monthly reflection report', () => {
  it('adds money in and out of the month, every wallet of the currency, with fees and groups', () => {
    const data = source(
      entry('pay', 200_000, '2026-11-01', { type: 'income', category: 'Gaji' }),
      entry('meal', 30_000, '2026-11-03'), entry('cash-meal', 5_000, '2026-11-04', { walletId: 'cash' }),
      entry('coffee', 12_000, '2026-11-05', { category: 'Kopi' }), entry('gift', 8_000, '2026-11-06', { category: 'Hadiah' }),
      entry('fee', 1_000, '2026-11-07', { type: 'transfer', walletId: 'bank', toWalletId: 'cash', toAmount: 1_000, fee: 300 }),
      entry('other-month', 99_000, '2026-10-30'), entry('usd', 99_000, '2026-11-03', { walletId: 'usd' }),
    );
    const report = kakeiboReport(data, 'TRY', '2026-11', setting);
    expect(report).toMatchObject({ income: 200_000, expense: 55_300, left: 144_700 });
    expect(report.categories).toEqual([
      { category: 'Makan', amount: 35_000, group: 'kebutuhan' }, { category: 'Kopi', amount: 12_000, group: 'keinginan' },
      { category: 'Hadiah', amount: 8_000, group: null }, { category: 'Biaya transfer', amount: 300, group: null },
    ]);
    expect(report.groups).toEqual([
      { group: 'kebutuhan', amount: 35_000 }, { group: 'keinginan', amount: 12_000 }, { group: 'budaya', amount: 0 },
      { group: 'tak-terduga', amount: 0 }, { group: null, amount: 8_300 },
    ]);
  });

  it('has no ungrouped row when every category has a group', () => {
    const report = kakeiboReport(source(entry('meal', 1_000, '2026-11-03')), 'TRY', '2026-11', setting);
    expect(report.groups.map(item => item.group)).toEqual(['kebutuhan', 'keinginan', 'budaya', 'tak-terduga']);
    expect(report.left).toBe(-1_000);
  });
});
