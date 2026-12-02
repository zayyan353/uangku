import { describe, expect, it } from 'vitest';
import { appendTemplate, markTemplateRecorded, removeTemplate, setTemplateDueDay, renameTemplate, templateFill, MAX_TEMPLATES, parseStoredTemplates, serializeTemplates, TEMPLATES_LIMIT, validateTemplates, type TransactionTemplate } from './transactionTemplates';

const coffee: TransactionTemplate = { id: 't1', name: 'Kopi pagi', type: 'expense', walletId: 'bank', currency: 'TRY', category: 'Makan & minum', amount: 4500, note: 'Kopi dekat kampus' };
const salary: TransactionTemplate = { id: 't2', name: 'Gaji', type: 'income', walletId: 'bank', currency: 'IDR', category: 'Gaji', note: '' };

describe('validateTemplates (MW-13a)', () => {
  it('accepts templates with and without an amount and keeps their order', () => {
    expect(validateTemplates([coffee, salary])).toEqual([coffee, salary]);
    expect('amount' in validateTemplates([salary])[0]).toBe(false);
  });

  it('trims and normalises text fields', () => {
    expect(validateTemplates([{ ...coffee, name: '  Kopi  ', note: ' x ' }])[0]).toMatchObject({ name: 'Kopi', note: 'x' });
  });

  it('rejects invalid fields instead of dropping them', () => {
    const bad: unknown[] = [
      { ...coffee, type: 'transfer' }, { ...coffee, currency: 'XYZ' }, { ...coffee, amount: 0 },
      { ...coffee, amount: -1 }, { ...coffee, amount: 1.5 }, { ...coffee, amount: '10' },
      { ...coffee, name: '' }, { ...coffee, name: 'x'.repeat(61) }, { ...coffee, note: 'a\u0000b' },
      { ...coffee, category: '' }, { ...coffee, walletId: '' }, { ...coffee, extra: 1 },
      (({ note, ...rest }) => rest)(coffee), null, [], 'x',
    ];
    for (const item of bad) expect(() => validateTemplates([item]), JSON.stringify(item)).toThrow();
    expect(() => validateTemplates({})).toThrow(/daftar/);
  });

  it('rejects duplicate ids and case-insensitive duplicate names', () => {
    expect(() => validateTemplates([coffee, { ...salary, id: 't1' }])).toThrow(/id/);
    expect(() => validateTemplates([coffee, { ...salary, name: 'KOPI PAGI' }])).toThrow(/sudah dipakai/);
  });

  it('enforces the count and size limits', () => {
    const many = Array.from({ length: MAX_TEMPLATES + 1 }, (_, i) => ({ ...salary, id: `t${i}`, name: `T${i}` }));
    expect(() => validateTemplates(many)).toThrow(/maksimal 50/);
    const big = Array.from({ length: 40 }, (_, i) => ({ ...salary, id: `t${i}`, name: `T${i}`, note: 'x'.repeat(2000) }));
    expect(() => validateTemplates(big)).toThrow(/64 KiB/);
  });
});

describe('stored templates', () => {
  it('treats a missing key as empty and throws on unreadable data', () => {
    expect(parseStoredTemplates(null)).toEqual([]);
    expect(parseStoredTemplates(serializeTemplates([coffee]))).toEqual([coffee]);
    expect(() => parseStoredTemplates('{bad')).toThrow(/tidak dapat dibaca/);
    expect(() => parseStoredTemplates('[{"id":1}]')).toThrow();
    expect(() => parseStoredTemplates(' '.repeat(TEMPLATES_LIMIT + 1))).toThrow(/64 KiB/);
  });

  it('appends to the stored list and refuses to replace an unreadable one', () => {
    const first = appendTemplate(null, coffee);
    expect(JSON.parse(first.raw)).toEqual([coffee]);
    expect(appendTemplate(first.raw, salary).templates).toEqual([coffee, salary]);
    expect(() => appendTemplate('{bad', salary)).toThrow(/tidak dapat dibaca/);
    expect(() => appendTemplate(first.raw, { ...salary, name: 'kopi pagi' })).toThrow(/sudah dipakai/);
  });
  it('removes and renames one template without touching the others', () => {
    const both = appendTemplate(appendTemplate(null, coffee).raw, salary);
    expect(removeTemplate(both.raw, coffee.id).templates).toEqual([salary]);
    expect(renameTemplate(both.raw, coffee.id, '  Kopi sore ').templates).toEqual([{ ...coffee, name: 'Kopi sore' }, salary]);
    expect(() => renameTemplate(both.raw, coffee.id, salary.name.toUpperCase())).toThrow(/sudah dipakai/);
    expect(() => renameTemplate(both.raw, coffee.id, '   ')).toThrow();
    expect(() => removeTemplate(both.raw, 'tidak-ada')).toThrow(/sudah tidak ada/);
    expect(() => removeTemplate('{bad', coffee.id)).toThrow(/tidak dapat dibaca/);
    expect(parseStoredTemplates(removeTemplate(removeTemplate(both.raw, coffee.id).raw, salary.id).raw)).toEqual([]);
  });
});

describe('monthly routine fields (MW-133a)', () => {
  const rent: TransactionTemplate = { ...coffee, id: 't3', name: 'Sewa kamar', dueDay: 5, lastRecordedOn: '2026-11-05' };

  it('keeps templates without the new fields byte-identical', () => {
    const before = '[{"id":"t1","name":"Kopi pagi","type":"expense","walletId":"bank","currency":"TRY","category":"Makan & minum","note":"Kopi dekat kampus","amount":4500}]';
    expect(serializeTemplates(parseStoredTemplates(before))).toBe(before);
    expect(Object.keys(parseStoredTemplates(before)[0])).not.toContain('dueDay');
    expect(Object.keys(parseStoredTemplates(before)[0])).not.toContain('lastRecordedOn');
  });

  it('round-trips dueDay and lastRecordedOn, each on its own', () => {
    expect(parseStoredTemplates(serializeTemplates([rent, salary]))).toEqual([rent, salary]);
    expect(validateTemplates([{ ...salary, dueDay: 31 }])[0]).toEqual({ ...salary, dueDay: 31 });
    expect(validateTemplates([{ ...salary, lastRecordedOn: '2024-02-29' }])[0]).toEqual({ ...salary, lastRecordedOn: '2024-02-29' });
  });

  it('rejects invalid values instead of dropping them', () => {
    const bad: unknown[] = [
      { ...coffee, dueDay: 0 }, { ...coffee, dueDay: 32 }, { ...coffee, dueDay: 1.5 }, { ...coffee, dueDay: '5' },
      { ...coffee, dueDay: null }, { ...coffee, dueDay: -3 },
      { ...coffee, lastRecordedOn: '2026-02-30' }, { ...coffee, lastRecordedOn: '2026-2-3' }, { ...coffee, lastRecordedOn: '' },
      { ...coffee, lastRecordedOn: 20261105 }, { ...coffee, lastRecordedOn: null }, { ...coffee, lastRecordedOn: '2026-11-05T00:00:00Z' },
    ];
    for (const item of bad) expect(() => validateTemplates([item]), JSON.stringify(item)).toThrow();
    expect(() => validateTemplates([{ ...coffee, dueDay: 40 }])).toThrow(/jatuh tempo/);
    expect(() => validateTemplates([{ ...coffee, lastRecordedOn: 'kemarin' }])).toThrow(/terakhir dicatat/);
  });

  it('sets and clears the due day without touching other templates', () => {
    const stored = appendTemplate(appendTemplate(null, coffee).raw, salary);
    const set = setTemplateDueDay(stored.raw, salary.id, 28);
    expect(set.templates).toEqual([coffee, { ...salary, dueDay: 28 }]);
    expect(setTemplateDueDay(set.raw, salary.id, 1).templates[1].dueDay).toBe(1);
    expect(setTemplateDueDay(set.raw, salary.id, null).raw).toBe(stored.raw);
    expect(setTemplateDueDay(stored.raw, salary.id, null).raw).toBe(stored.raw);
    expect(() => setTemplateDueDay(stored.raw, salary.id, 0)).toThrow(/jatuh tempo/);
    expect(() => setTemplateDueDay(stored.raw, 'tidak-ada', 5)).toThrow(/sudah tidak ada/);
    expect(() => setTemplateDueDay('{bad', salary.id, 5)).toThrow(/tidak dapat dibaca/);
  });

  it('marks a template recorded and only moves the date forward', () => {
    const stored = appendTemplate(appendTemplate(null, coffee).raw, { ...salary, dueDay: 28 });
    const first = markTemplateRecorded(stored.raw, salary.id, '2026-11-28');
    expect(first.templates).toEqual([coffee, { ...salary, dueDay: 28, lastRecordedOn: '2026-11-28' }]);
    expect(markTemplateRecorded(first.raw, salary.id, '2026-10-28').raw).toBe(first.raw);
    expect(markTemplateRecorded(first.raw, salary.id, '2026-11-28').raw).toBe(first.raw);
    expect(markTemplateRecorded(first.raw, salary.id, '2026-12-01').templates[1].lastRecordedOn).toBe('2026-12-01');
    expect(markTemplateRecorded(stored.raw, coffee.id, '2026-12-02').templates[0]).toEqual({ ...coffee, lastRecordedOn: '2026-12-02' });
    expect(() => markTemplateRecorded(stored.raw, salary.id, '2026-02-30')).toThrow(/tidak valid/);
    expect(() => markTemplateRecorded(stored.raw, 'tidak-ada', '2026-12-01')).toThrow(/sudah tidak ada/);
    expect(() => markTemplateRecorded('{bad', salary.id, '2026-12-01')).toThrow(/tidak dapat dibaca/);
  });

  it('survives a rename and still fills the form as before', () => {
    const stored = appendTemplate(null, rent);
    expect(renameTemplate(stored.raw, rent.id, 'Sewa').templates).toEqual([{ ...rent, name: 'Sewa' }]);
    const fill = templateFill(rent, [{ id: 'bank', currency: 'TRY' }], ['Makan & minum'], '2026-12-02');
    expect(fill).toEqual(templateFill(coffee, [{ id: 'bank', currency: 'TRY' }], ['Makan & minum'], '2026-12-02'));
    expect(fill.date).toBe('2026-12-02');
  });
});

describe('templateFill (MW-13b)', () => {
  const wallets = [{ id: 'bank', currency: 'TRY' as const }, { id: 'idr', currency: 'IDR' as const }];
  const categories = ['Belum dikategorikan', 'Makan & minum', 'Gaji'];

  it('fills type, wallet, amount, category and note, with today as the date', () => {
    expect(templateFill(coffee, wallets, categories, '2026-11-09')).toEqual({
      type: 'expense', walletId: 'bank', amount: 4500, category: 'Makan & minum', note: 'Kopi dekat kampus', date: '2026-11-09', warnings: [] });
    expect(templateFill(salary, wallets, categories, '2026-11-09')).toMatchObject({ type: 'income', walletId: 'bank', amount: null, warnings: [] });
  });

  it('leaves the wallet and amount empty when the wallet is gone', () => {
    const fill = templateFill({ ...coffee, walletId: 'archived' }, wallets, categories, '2026-11-09');
    expect(fill).toMatchObject({ walletId: '', amount: null });
    expect(fill.warnings.join(' ')).toMatch(/tidak aktif/);
  });

  it('drops the amount when the wallet currency changed', () => {
    const fill = templateFill({ ...coffee, walletId: 'idr' }, wallets, categories, '2026-11-09');
    expect(fill).toMatchObject({ walletId: 'idr', amount: null });
    expect(fill.warnings.join(' ')).toMatch(/TRY ke IDR/);
  });

  it('falls back to Belum dikategorikan for a removed category', () => {
    const fill = templateFill({ ...coffee, category: 'Kategori lama' }, wallets, categories, '2026-11-09');
    expect(fill.category).toBe('Belum dikategorikan');
    expect(fill.warnings.join(' ')).toMatch(/Kategori lama/);
  });
});
