import { describe, expect, it } from 'vitest';
import type { Currency } from './currencyCatalog';
import { CATEGORY_LOCK, RESTORE_JOURNAL } from './fullRestoreStorage';
import type { PersistenceLocks } from './persistence';
import {
  MAX_REFERENCE_RATES, REFERENCE_RATES_KEY, estimateReferenceTotal, isAmbiguousRateText, parseRateText, parseStoredReferenceRates,
  rateInputText, ratesFromForm, serializeReferenceRates, validateReferenceRates,
} from './referenceRates';
import { saveReferenceRates } from './backupExtrasStore';

class MemoryStorage {
  values = new Map<string, string>();
  writes: Array<[string, string]> = [];
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.writes.push([key, value]); this.values.set(key, value); }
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

const balances = (rows: Array<[string, number | null]>) => new Map(rows as Array<[Currency, number | null]>);

describe('MW-132b reference rates', () => {
  it('reads typed rates with a comma or a dot and refuses thousands separators, zero and signs', () => {
    expect(parseRateText('470')).toBe('470');
    expect(parseRateText(' 0,0291 ')).toBe('0.0291');
    expect(parseRateText('34.50')).toBe('34.5');
    expect(parseRateText('007,000')).toBe('7');
    expect(parseRateText('1,000')).toBe('1');
    expect(parseRateText('34.5000')).toBe('34.5');
    for (const bad of ['', '0', '0,000', '-1', '1.000', '16.500', '1.000.000', '1,5,0', '1e3', 'abc', '1 000', '1'.repeat(16)]) {
      expect(parseRateText(bad), bad).toBeNull();
    }
    expect(rateInputText('0.0291')).toBe('0,0291');
    expect(isAmbiguousRateText(' 16.000 ')).toBe(true);
    expect(isAmbiguousRateText('16000')).toBe(false);
    expect(isAmbiguousRateText('34.5')).toBe(false);
  });

  it('validates stored settings and rejects anything else instead of dropping it', () => {
    expect(JSON.stringify(validateReferenceRates({ rates: { USD: '16000', TRY: '470' }, base: 'IDR' })))
      .toBe('{"base":"IDR","rates":{"TRY":"470","USD":"16000"}}');
    const bad: unknown[] = [null, [], 'x', {}, { base: 'IDR' }, { base: 'XXX1', rates: {} }, { base: 'IDR', rates: [] },
      { base: 'IDR', rates: { IDR: '1' } }, { base: 'IDR', rates: { usd: '1' } }, { base: 'IDR', rates: { USD: 1 } },
      { base: 'IDR', rates: { USD: '0' } }, { base: 'IDR', rates: { USD: '1,5' } }, { base: 'IDR', rates: { USD: '01' } },
      { base: 'IDR', rates: { USD: '1.50' } }, { base: 'IDR', rates: {}, extra: true }];
    for (const item of bad) expect(() => validateReferenceRates(item), JSON.stringify(item)).toThrow(/Kurs acuan/);
    const many = Object.fromEntries(Array.from({ length: MAX_REFERENCE_RATES + 1 }, (_, i) => [`A${i}`, '1']));
    expect(() => validateReferenceRates({ base: 'IDR', rates: many })).toThrow(/Kurs acuan/);
  });

  it('treats a missing key as no rates and throws on unreadable stored text', () => {
    expect(parseStoredReferenceRates(null)).toBeNull();
    expect(() => parseStoredReferenceRates('{bad')).toThrow(/tidak dapat dibaca/);
    expect(() => parseStoredReferenceRates('x'.repeat(17 * 1024))).toThrow(/16 KiB/);
    expect(serializeReferenceRates({ base: 'IDR', rates: {} })).toBeNull();
    expect(serializeReferenceRates(null)).toBeNull();
  });

  it('estimates the total exactly in base minor units, rounding once at the end', () => {
    const rates = validateReferenceRates({ base: 'JPY', rates: { TRY: '4.705', USD: '150' } });
    // ¥1.000.000 (JPY has 0 digits) + 250,00 TRY (¥1.176,25) + 12,34 USD (¥1.851) = ¥1.003.027,25.
    expect(estimateReferenceTotal(balances([['JPY', 1_000_000], ['TRY', 25_000], ['USD', 1_234]]), rates))
      .toEqual({ kind: 'ok', total: 1_003_027 });
    // 0,01 USD * 50 = ¥0,5 → 1 (half away from zero), also for a negative balance.
    const fifty = validateReferenceRates({ base: 'JPY', rates: { USD: '50' } });
    expect(estimateReferenceTotal(balances([['USD', 1]]), fifty)).toEqual({ kind: 'ok', total: 1 });
    expect(estimateReferenceTotal(balances([['USD', -1]]), fifty)).toEqual({ kind: 'ok', total: -1 });
    // Rounding happens once: ¥0,25 + ¥0,25 is ¥0,5 → 1, where rounding each currency first would give 0.
    const quarter = validateReferenceRates({ base: 'JPY', rates: { TRY: '25', USD: '25' } });
    expect(estimateReferenceTotal(balances([['TRY', 1], ['USD', 1]]), quarter)).toEqual({ kind: 'ok', total: 1 });
    // A base with digits: Rp100.000,00 at 0,000062 USD = 6,20 USD, plus 5,00 USD.
    const usd = validateReferenceRates({ base: 'USD', rates: { IDR: '0.000062' } });
    expect(estimateReferenceTotal(balances([['IDR', 10_000_000], ['USD', 500]]), usd)).toEqual({ kind: 'ok', total: 1_120 });
  });

  it('gives no total when a rate is missing, a balance is unknown, or the total is too large', () => {
    const rates = validateReferenceRates({ base: 'IDR', rates: { TRY: '470' } });
    expect(estimateReferenceTotal(balances([['IDR', 1], ['TRY', 1], ['USD', 1]]), rates)).toEqual({ kind: 'missing', currencies: ['USD'] });
    expect(estimateReferenceTotal(balances([['IDR', 1], ['TRY', null], ['USD', 1]]), rates)).toEqual({ kind: 'unknown', currencies: ['TRY'] });
    const huge = validateReferenceRates({ base: 'IDR', rates: { TRY: '999999999999999' } });
    expect(estimateReferenceTotal(balances([['TRY', Number.MAX_SAFE_INTEGER]]), huge)).toEqual({ kind: 'too-large' });
  });

  it('creates the key on the first save, replaces it, and removes it when the last rate is cleared', async () => {
    const storage = new MemoryStorage(), locks = new MemoryLocks();
    const first = await saveReferenceRates(storage, locks, null, { base: 'IDR', rates: { TRY: '470' } });
    expect(first.raw).toBe('{"base":"IDR","rates":{"TRY":"470"}}');
    expect(storage.getItem(REFERENCE_RATES_KEY)).toBe(first.raw);
    expect(locks.exclusive).toEqual([CATEGORY_LOCK]);
    const second = await saveReferenceRates(storage, locks, first.raw, { base: 'USD', rates: { TRY: '0.029' } });
    expect(second.settings).toEqual({ base: 'USD', rates: { TRY: '0.029' } });
    const cleared = await saveReferenceRates(storage, locks, second.raw, { base: 'USD', rates: {} });
    expect(cleared).toEqual({ raw: null, settings: null });
    expect(storage.values.has(REFERENCE_RATES_KEY)).toBe(false);
    expect(storage.writes.at(-1)).toEqual([REFERENCE_RATES_KEY, '(removed)']);
  });

  it('refuses a stale form, a pending restore, missing Web Locks and invalid settings without writing', async () => {
    const storage = new MemoryStorage(), locks = new MemoryLocks();
    storage.values.set(REFERENCE_RATES_KEY, '{"base":"IDR","rates":{"TRY":"471"}}');
    await expect(saveReferenceRates(storage, locks, null, { base: 'IDR', rates: { TRY: '470' } })).rejects.toThrow(/tab lain/);
    await expect(saveReferenceRates(storage, locks, '{"base":"IDR","rates":{"TRY":"470"}}', null)).rejects.toThrow(/tab lain/);
    storage.values.set(RESTORE_JOURNAL, '{}');
    await expect(saveReferenceRates(storage, locks, '{"base":"IDR","rates":{"TRY":"471"}}', null)).rejects.toThrow();
    storage.values.delete(RESTORE_JOURNAL);
    await expect(saveReferenceRates(storage, undefined, null, null)).rejects.toThrow(/Web Locks/);
    await expect(saveReferenceRates(storage, locks, '{"base":"IDR","rates":{"TRY":"471"}}',
      { base: 'IDR', rates: { TRY: '-1' } })).rejects.toThrow(/Kurs acuan/);
    expect(storage.writes).toEqual([]);
    expect(storage.getItem(REFERENCE_RATES_KEY)).toBe('{"base":"IDR","rates":{"TRY":"471"}}');
  });

  it('builds rates from the form without dropping a stored rate whose field was never shown or edited', () => {
    const settings = validateReferenceRates({ base: 'IDR', rates: { EUR: '17500', TRY: '470', USD: '16000' } });
    const others = ['TRY', 'USD', 'EUR'] as Currency[];
    // EUR appeared after the form was filled (no input yet): its stored rate stays. An emptied field removes its rate.
    expect(ratesFromForm(settings, 'IDR' as Currency, others, { TRY: ' 471,5 ', USD: '' }))
      .toEqual({ rates: { EUR: '17500', TRY: '471.5' } });
    expect(ratesFromForm(settings, 'IDR' as Currency, others, { TRY: '470', USD: '1.000,5' })).toEqual({ invalid: 'USD' });
    // A new base starts empty: old rates mean something else there, and the base itself never has a rate.
    expect(ratesFromForm(settings, 'USD' as Currency, ['IDR', 'TRY'] as Currency[], { IDR: '0,000062', TRY: '' }))
      .toEqual({ rates: { IDR: '0.000062' } });
    expect(ratesFromForm(null, 'IDR' as Currency, ['TRY'] as Currency[], {})).toEqual({ rates: {} });
  });
});
