import { describe, expect, it } from 'vitest';
import { applyAssetInput, assetInput, parseStoredAssets, removeAsset, serializeAssets, validateAssets, type ManualAsset } from './assets';

// Sample data only.
const gold: ManualAsset = { id: 'a1', name: 'Emas contoh', currency: 'IDR', value: 500_000_000, asOf: '2026-12-01' };

describe('MW-184a other assets storage', () => {
  it('round-trips in one canonical text and removes the key when empty', () => {
    const raw = serializeAssets([{ value: gold.value, asOf: gold.asOf, name: gold.name, id: 'a1', currency: 'IDR' }]);
    expect(raw).toBe(JSON.stringify([gold]));
    expect(parseStoredAssets(raw)).toEqual([gold]);
    expect(serializeAssets([])).toBeNull();
    expect(parseStoredAssets(null)).toEqual([]);
  });

  it('refuses unknown fields, bad values and dates, and duplicate ids', () => {
    for (const bad of [
      [{ ...gold, extra: 1 }], [{ ...gold, value: 0 }], [{ ...gold, value: 1.5 }], [{ ...gold, asOf: '2026-02-30' }],
      [{ ...gold, currency: 'XXX' }], [gold, gold], [{ ...gold, name: ' x' }], {},
    ]) expect(() => validateAssets(bad), JSON.stringify(bad)).toThrow(/^Aset lain:/);
    expect(() => parseStoredAssets('[')).toThrow('Aset lain tersimpan tidak dapat dibaca.');
  });
});

describe('MW-184a other assets form', () => {
  it('adds, revalues today and removes an asset', () => {
    const added = applyAssetInput([], 'a1', { name: '  Emas   contoh ', currency: 'IDR', value: '5.000.000' }, '2026-12-01');
    expect(added).toEqual([gold]);
    expect(assetInput(gold, 'IDR')).toEqual({ name: 'Emas contoh', currency: 'IDR', value: '5000000' });
    expect(assetInput(undefined, 'TRY')).toEqual({ name: '', currency: 'TRY', value: '' });
    expect(applyAssetInput(added, 'a1', { name: 'Emas contoh', currency: 'IDR', value: '5.500.000' }, '2026-12-15'))
      .toEqual([{ ...gold, value: 550_000_000, asOf: '2026-12-15' }]);
    expect(removeAsset(added, 'a1')).toEqual([]);
  });

  it('explains what is wrong', () => {
    expect(() => applyAssetInput([], 'a1', { name: ' ', currency: 'IDR', value: '1' }, '2026-12-01')).toThrow(/^Nama aset/);
    expect(() => applyAssetInput([], 'a1', { name: 'Emas', currency: 'IDR', value: '0' }, '2026-12-01')).toThrow('Nilai sekarang (IDR): isi nominal positif, misalnya 5.000.000.');
  });
});
