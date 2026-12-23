import { describe, expect, it } from 'vitest';
import { applyBudgetInputs, applyTotalBudgetInput, budgetAlert, budgetProgress, budgetRemaining, BUDGETS_LIMIT, countedInBudget, budgetInputs, categoryBudgetRows, isEmptyBudgets, parseStoredBudgets, parseStoredTotalBudgets, serializeBudgets, serializeTotalBudgets, TOTAL_BUDGETS_LIMIT, totalBudgetInput, validateBudgets, validateTotalBudgets } from './budgets';

describe('validateBudgets', () => {
  it('accepts per-currency monthly limits in minor units', () => {
    const budgets = { IDR: { 'Makan & minum': 150000000, Transportasi: 50000000 }, TRY: { Belanja: 250000 } };
    expect(validateBudgets(budgets)).toEqual(budgets);
  });

  it('sorts currencies, drops empty sections and normalises names', () => {
    const result = validateBudgets({ TRY: { '  Belanja ': 1 }, EUR: {}, IDR: { 'Café': 2 } });
    expect(Object.keys(result)).toEqual(['IDR', 'TRY']);
    expect(result.TRY).toEqual({ Belanja: 1 });
    expect(Object.keys(result.IDR!)).toEqual(['Café']);
    expect(serializeBudgets({ TRY: { A: 1 }, IDR: { B: 2 } })).toBe(serializeBudgets({ IDR: { B: 2 }, TRY: { A: 1 } }));
  });

  it('treats an empty map as empty', () => {
    expect(validateBudgets({})).toEqual({});
    expect(isEmptyBudgets(validateBudgets({ IDR: {} }))).toBe(true);
    expect(isEmptyBudgets({ IDR: { A: 1 } })).toBe(false);
  });

  it('rejects non-objects, unknown currencies and bad category names', () => {
    for (const bad of [null, [], 'x', 1, { IDR: [] }, { IDR: null }, { XYZ: { A: 1 } }, { idr: { A: 1 } },
      { IDR: { '': 1 } }, { IDR: { '   ': 1 } }, { IDR: { 'a\u0007b': 1 } }, { IDR: { ['x'.repeat(81)]: 1 } },
      { IDR: { 'Belum dikategorikan': 1 } }, { IDR: { Belanja: 1, ' belanja ': 2 } }]) {
      expect(() => validateBudgets(bad), JSON.stringify(bad)).toThrow();
    }
  });

  it('rejects limits that are not positive safe integers', () => {
    for (const limit of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1, '100', null, true]) {
      expect(() => validateBudgets({ IDR: { Belanja: limit } }), String(limit)).toThrow();
    }
    expect(validateBudgets({ IDR: { Belanja: Number.MAX_SAFE_INTEGER } }).IDR!.Belanja).toBe(Number.MAX_SAFE_INTEGER);
  });

  it('rejects accessors, symbols and class instances', () => {
    const accessor = Object.defineProperty({}, 'IDR', { get: () => ({ A: 1 }), enumerable: true });
    expect(() => validateBudgets(accessor)).toThrow();
    expect(() => validateBudgets({ [Symbol('x')]: 1 })).toThrow();
    expect(() => validateBudgets(new Map())).toThrow();
  });

  it('caps categories per currency and total size', () => {
    const many = Object.fromEntries(Array.from({ length: 101 }, (_, i) => [`Kategori ${i}`, 1]));
    expect(() => validateBudgets({ IDR: many })).toThrow(/100/);
    const big = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`${'k'.repeat(70)}${i}`, Number.MAX_SAFE_INTEGER]));
    expect(() => validateBudgets({ IDR: big, TRY: big })).toThrow(/16 KiB/);
    expect(BUDGETS_LIMIT).toBe(16 * 1024);
  });
});

describe('parseStoredBudgets', () => {
  it('reads a missing key as empty and round-trips stored JSON', () => {
    expect(parseStoredBudgets(null)).toEqual({});
    const raw = serializeBudgets({ IDR: { Belanja: 100 } });
    expect(parseStoredBudgets(raw)).toEqual({ IDR: { Belanja: 100 } });
  });

  it('throws on corrupt or oversized stored data instead of returning empty', () => {
    expect(() => parseStoredBudgets('{bad')).toThrow(/tidak dapat dibaca/);
    expect(() => parseStoredBudgets('{"IDR":{"Belanja":-1}}')).toThrow();
    expect(() => parseStoredBudgets(' '.repeat(BUDGETS_LIMIT + 1))).toThrow(/16 KiB/);
  });
});

describe('budget form inputs (MW-12b)', () => {
  const stored = { IDR: { 'Makan & minum': 150000000, Hapus: 5000000 }, TRY: { Belanja: 250050 } };

  it('shows stored limits as editable text and skips Belum dikategorikan', () => {
    expect(budgetInputs(stored, 'IDR', ['Belum dikategorikan', 'Makan & minum', 'Transportasi']))
      .toEqual({ 'Makan & minum': '1500000', Transportasi: '' });
    expect(budgetInputs(stored, 'TRY', ['Belanja'])).toEqual({ Belanja: '2500,50' });
    expect(budgetInputs({}, 'USD', ['Belanja'])).toEqual({ Belanja: '' });
  });

  it('round-trips the editable text without changing stored limits', () => {
    const inputs = budgetInputs(stored, 'TRY', ['Belanja']);
    expect(applyBudgetInputs(stored, 'TRY', inputs)).toEqual(stored);
  });

  it('sets, changes and clears limits for one currency only', () => {
    const next = applyBudgetInputs(stored, 'IDR', { 'Makan & minum': '2.000.000', Transportasi: '750.000,50', Hapus: ' ' });
    expect(next).toEqual({ IDR: { 'Makan & minum': 200000000, Transportasi: 75000050 }, TRY: stored.TRY });
    expect(stored.IDR).toEqual({ 'Makan & minum': 150000000, Hapus: 5000000 });
  });

  it('keeps limits for categories that are not in the form', () => {
    expect(applyBudgetInputs(stored, 'IDR', { Transportasi: '10000' }).IDR)
      .toEqual({ 'Makan & minum': 150000000, Hapus: 5000000, Transportasi: 1000000 });
  });

  it('drops a currency section once every limit is cleared', () => {
    expect(applyBudgetInputs(stored, 'TRY', { Belanja: '' })).toEqual({ IDR: stored.IDR });
    expect(isEmptyBudgets(applyBudgetInputs({ USD: { A: 1 } }, 'USD', { A: '' }))).toBe(true);
  });

  it('refuses zero, negative and malformed amounts', () => {
    for (const text of ['0', '-5', '0,00', 'abc', '1e5', '1,5,5']) {
      expect(() => applyBudgetInputs({}, 'IDR', { Belanja: text }), text).toThrow(/nominal positif/);
    }
  });

  it('still enforces the stored map limits', () => {
    const many = Object.fromEntries(Array.from({ length: 101 }, (_, i) => [`K${i}`, '1']));
    expect(() => applyBudgetInputs({}, 'IDR', many)).toThrow(/maksimal 100/);
  });
});

describe('categoryBudgetRows (MW-12c)', () => {
  const totals: Array<[string, number]> = [['A', 900], ['B', 800], ['C', 700], ['D', 600], ['E', 500], ['F', 400]];

  it('keeps the earlier top-four view when there are no budgets', () => {
    const { rows, hidden } = categoryBudgetRows(totals, undefined);
    expect(rows.map(row => row.name)).toEqual(['A', 'B', 'C', 'D']);
    expect(rows.every(row => row.limit === undefined && !row.over)).toBe(true);
    expect(hidden).toBe(2);
  });

  it('shows used, limit, remaining and over for budgeted categories', () => {
    const { rows } = categoryBudgetRows([['A', 900], ['B', 800]], { A: 1000, B: 500 });
    expect(rows).toEqual([
      { name: 'A', spent: 900, limit: 1000, remaining: 100, over: false, near: true },
      { name: 'B', spent: 800, limit: 500, remaining: -300, over: true },
    ]);
    expect(categoryBudgetRows([['A', 1000]], { A: 1000 }).rows[0].over).toBe(false);
  });

  it('always shows budgeted categories, even outside the top four or without spending', () => {
    const { rows, hidden } = categoryBudgetRows(totals, { F: 300, Zebra: 100, Apel: 50 });
    expect(rows.map(row => row.name)).toEqual(['A', 'B', 'C', 'D', 'F', 'Apel', 'Zebra']);
    expect(rows.find(row => row.name === 'F')).toMatchObject({ over: true, remaining: -100 });
    expect(rows.find(row => row.name === 'Apel')).toMatchObject({ spent: 0, remaining: 50, over: false });
    expect(hidden).toBe(1);
  });
});

describe('budgetProgress', () => {
  it('compares exact minor units before rounding the display', () => {
    const limit = 9_007_199_254_740_990;
    const threshold = 7_205_759_403_792_792;
    for (const [spent, status] of [[0, 'safe'], [threshold - 1, 'safe'], [threshold, 'near'], [limit, 'near'], [limit + 1, 'over']] as const) {
      expect(budgetProgress(spent, limit, '2024-02', '2024-02-15')).toEqual({
        used: spent / limit, elapsed: 15 / 29, status,
      });
    }
  });

  it('counts the local calendar day inclusively and clamps months outside today', () => {
    expect(budgetProgress(175, 100, '2026-02', '2026-02-01')).toEqual({ used: 1.75, elapsed: 1 / 28, status: 'over' });
    expect(budgetProgress(0, 100, '2026-01', '2026-02-01').elapsed).toBe(1);
    expect(budgetProgress(0, 100, '2026-03', '2026-02-01').elapsed).toBe(0);
  });

  it('rejects invalid amounts, limits, and calendar dates', () => {
    for (const [spent, limit] of [[-1, 50], [10, 0], [1.5, 50], [10, Number.MAX_SAFE_INTEGER + 1]]) {
      expect(() => budgetProgress(spent, limit, '2026-04', '2026-04-01')).toThrow(RangeError);
    }
    expect(() => budgetProgress(0, 1, '2026-13', '2026-01-01')).toThrow(RangeError);
    expect(() => budgetProgress(0, 1, '2026-01', '2026-02-29')).toThrow(RangeError);
  });
});

describe('budgetRemaining', () => {
  const limits = { 'Makan & minum': 150_000_000, Transportasi: 50_000_000 };
  const totals: Array<[string, number]> = [['Makan & minum', 146_000_000], ['Belanja', 9_000_000]];

  it('reports what is left of a category limit from confirmed totals', () => {
    expect(budgetRemaining(limits, totals, 'Makan & minum')).toEqual({ limit: 150_000_000, spent: 146_000_000, remaining: 4_000_000 });
    // A budgeted category without spending still has its whole limit left.
    expect(budgetRemaining(limits, totals, 'Transportasi')).toEqual({ limit: 50_000_000, spent: 0, remaining: 50_000_000 });
  });

  it('projects the amount being typed without changing the stored remainder', () => {
    expect(budgetRemaining(limits, totals, 'Makan & minum', 1_500_000)).toEqual({
      limit: 150_000_000, spent: 146_000_000, remaining: 4_000_000, after: 2_500_000,
    });
    expect(budgetRemaining(limits, totals, 'Makan & minum', 4_000_000)?.after).toBe(0);
    expect(budgetRemaining(limits, totals, 'Makan & minum', 4_000_001)?.after).toBe(-1);
    expect(budgetRemaining(limits, [['Makan & minum', 150_000_001]], 'Makan & minum', 10)).toEqual({
      limit: 150_000_000, spent: 150_000_001, remaining: -1, after: -11,
    });
  });

  it('leaves out the projection for amounts that are not positive safe integers', () => {
    for (const pending of [undefined, null, 0, -5, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1]) {
      expect(budgetRemaining(limits, totals, 'Makan & minum', pending)).toEqual({ limit: 150_000_000, spent: 146_000_000, remaining: 4_000_000 });
    }
  });

  it('says nothing for categories without a limit or totals that cannot be compared', () => {
    expect(budgetRemaining(limits, totals, 'Belanja')).toBeNull();
    expect(budgetRemaining(undefined, totals, 'Makan & minum')).toBeNull();
    expect(budgetRemaining({}, totals, 'Makan & minum')).toBeNull();
    // Inherited object keys are not budgets.
    expect(budgetRemaining(limits, totals, 'toString')).toBeNull();
    expect(budgetRemaining(limits, [['Makan & minum', -1]], 'Makan & minum')).toBeNull();
    expect(budgetRemaining(limits, [['Makan & minum', Number.MAX_SAFE_INTEGER + 1]], 'Makan & minum')).toBeNull();
    expect(budgetRemaining({ A: 0 }, [], 'A')).toBeNull();
  });
});

describe('countedInBudget', () => {
  const entry = { type: 'expense', category: 'Makan & minum', date: '2026-10-12' };
  const bank = { kind: 'bank', currency: 'IDR' };
  const counted = (e = entry, wallet = bank, category = 'Makan & minum', month = '2026-10', currency = 'IDR', today = '2026-10-20') =>
    countedInBudget(e, wallet, category, month, currency, today);

  it('recognises a saved expense that the confirmed month total already holds', () => {
    expect(counted()).toBe(true);
    expect(counted({ ...entry, date: '2026-10-20' })).toBe(true);
    expect(counted(entry, { kind: 'ewallet', currency: 'IDR' })).toBe(true);
  });

  it('does not claim entries the account-flow total leaves out', () => {
    expect(countedInBudget(undefined, bank, 'Makan & minum', '2026-10', 'IDR', '2026-10-20')).toBe(false);
    expect(countedInBudget(entry, undefined, 'Makan & minum', '2026-10', 'IDR', '2026-10-20')).toBe(false);
    expect(counted({ ...entry, type: 'unreviewed' })).toBe(false);
    expect(counted({ ...entry, type: 'income' })).toBe(false);
    expect(counted(entry, bank, 'Transportasi')).toBe(false);
    expect(counted(entry, bank, 'Makan & minum', '2026-09')).toBe(false);
    expect(counted(entry, bank, 'Makan & minum', '2026-10', 'TRY')).toBe(false);
    // Cash wallets are outside "semua rekening".
    expect(counted(entry, { kind: 'cash', currency: 'IDR' })).toBe(false);
    // A date after today is not in the total yet.
    expect(counted({ ...entry, date: '2026-10-21' })).toBe(false);
  });

  it('MW-189c: reads a pay period by its first and last day', () => {
    const period = { start: '2026-09-25', end: '2026-10-24' };
    expect(countedInBudget({ ...entry, date: '2026-09-28' }, bank, 'Makan & minum', period, 'IDR', '2026-10-20')).toBe(true);
    expect(countedInBudget(entry, bank, 'Makan & minum', period, 'IDR', '2026-10-20')).toBe(true);
    expect(countedInBudget({ ...entry, date: '2026-09-24' }, bank, 'Makan & minum', period, 'IDR', '2026-10-20')).toBe(false);
    expect(countedInBudget({ ...entry, date: '2026-10-25' }, bank, 'Makan & minum', period, 'IDR', '2026-10-30')).toBe(false);
  });
});

describe('MW-130d overall monthly limit', () => {
  it('keeps one positive limit per supported currency and sorts the currencies', () => {
    expect(validateTotalBudgets({ TRY: 250000, IDR: 500000000 })).toEqual({ IDR: 500000000, TRY: 250000 });
    expect(serializeTotalBudgets({ TRY: 250000, IDR: 500000000 })).toBe('{"IDR":500000000,"TRY":250000}');
    for (const bad of [null, [], 'x', 1, { XYZ: 1 }, { idr: 1 }, { IDR: 0 }, { IDR: -1 }, { IDR: 1.5 }, { IDR: '1' }, { IDR: null },
      { IDR: { Belanja: 1 } }, { IDR: Number.MAX_SAFE_INTEGER + 1 }]) {
      expect(() => validateTotalBudgets(bad), JSON.stringify(bad)).toThrow();
    }
  });

  it('reads a missing key as no limit and stores no key for an empty map', () => {
    expect(parseStoredTotalBudgets(null)).toEqual({});
    expect(serializeTotalBudgets({})).toBeNull();
    const raw = serializeTotalBudgets({ IDR: 500000000 })!;
    expect(parseStoredTotalBudgets(raw)).toEqual({ IDR: 500000000 });
    expect(serializeTotalBudgets(parseStoredTotalBudgets(raw))).toBe(raw);
  });

  it('throws on stored text it cannot read instead of treating it as empty', () => {
    for (const raw of ['{broken', '[]', '"x"', '{"IDR":0}', '{"IDR":{"Belanja":1}}', ' '.repeat(TOTAL_BUDGETS_LIMIT + 1)]) {
      expect(() => parseStoredTotalBudgets(raw), raw.slice(0, 30)).toThrow();
    }
  });

  it('is not readable as category limits, and category limits are not readable as overall limits', () => {
    // The two formats live under different keys; neither parser may accept the other by accident.
    expect(() => parseStoredBudgets('{"IDR":500000000}')).toThrow();
    expect(() => parseStoredTotalBudgets('{"IDR":{"Makan & minum":150000000}}')).toThrow();
    // The category format itself is untouched by the new limit.
    const old = '{"IDR":{"Makan & minum":150000000},"TRY":{"Belanja":250000}}';
    expect(serializeBudgets(parseStoredBudgets(old))).toBe(old);
  });

  it('turns form text into a limit for one currency and leaves the others alone', () => {
    const stored = { TRY: 250000 };
    expect(totalBudgetInput(stored, 'TRY')).toBe('2500');
    expect(totalBudgetInput(stored, 'IDR')).toBe('');
    expect(applyTotalBudgetInput(stored, 'IDR', '5.000.000')).toEqual({ IDR: 500000000, TRY: 250000 });
    expect(applyTotalBudgetInput(stored, 'TRY', '  ')).toEqual({});
    expect(applyTotalBudgetInput({}, 'TRY', '')).toEqual({});
    for (const bad of ['0', '-5', 'abc']) expect(() => applyTotalBudgetInput(stored, 'TRY', bad), bad).toThrow(/nominal positif/);
    expect(stored).toEqual({ TRY: 250000 });
  });
});

describe('MW-130d budgetAlert', () => {
  const month = '2026-10', today = '2026-10-20';
  const totals: Array<[string, number]> = [['Makan', 900], ['Transportasi', 500], ['Lainnya', 100]];
  const alert = (limits: Record<string, number> | undefined, totalLimit?: number) => budgetAlert(totals, limits, 1500, totalLimit, month, today);

  it('keeps the category warning as it was when there is no overall limit', () => {
    expect(alert(undefined)).toBeNull();
    expect(alert({ Makan: 2000 })).toBeNull();
    expect(alert({ Makan: 1000, Transportasi: 400, Lainnya: 1000 })).toEqual({ name: 'Transportasi', spent: 500, limit: 400, status: 'over', others: 1, withTotal: false });
    expect(alert({ Makan: 1000 })).toEqual({ name: 'Makan', spent: 900, limit: 1000, status: 'near', others: 0, withTotal: false });
  });

  it('warns for the overall limit from 80% and above 100%, without any category limit', () => {
    expect(alert(undefined, 1876)).toBeNull();
    expect(alert(undefined, 1875)).toEqual({ spent: 1500, limit: 1875, status: 'near', others: 0, withTotal: true });
    expect(alert(undefined, 1500)).toMatchObject({ status: 'near' });
    expect(alert(undefined, 1499)).toMatchObject({ status: 'over', limit: 1499 });
    expect(alert(undefined, 1499)).not.toHaveProperty('name');
  });

  it('puts a passed limit first, and the overall limit before a category at the same level', () => {
    // Category passed, overall only near: the category leads and the overall limit is counted among the others.
    expect(alert({ Transportasi: 400 }, 1600)).toEqual({ name: 'Transportasi', spent: 500, limit: 400, status: 'over', others: 1, withTotal: true });
    // Both passed: the overall limit leads.
    expect(alert({ Transportasi: 400 }, 1000)).toEqual({ spent: 1500, limit: 1000, status: 'over', others: 1, withTotal: true });
    // Overall safe: it is neither shown nor counted.
    expect(alert({ Transportasi: 400 }, 5000)).toMatchObject({ name: 'Transportasi', others: 0, withTotal: false });
  });

  it('throws for numbers that cannot be compared, so the caller shows nothing', () => {
    expect(() => budgetAlert(totals, undefined, -1, 1000, month, today)).toThrow();
    expect(() => budgetAlert(totals, undefined, 1500, 0, month, today)).toThrow();
  });
});
