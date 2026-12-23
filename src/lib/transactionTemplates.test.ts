import { describe, expect, it } from 'vitest';
import { appendTemplate, markRoutineRecorded, restoreRoutineRecorded, markTemplateRecorded, monthlyRoutines, removeTemplate, setTemplateDueDay, renameTemplate, routineEndOptions, setRoutineEndMonth, templateFill, MAX_TEMPLATES, parseStoredTemplates, serializeTemplates, TEMPLATES_LIMIT, validateTemplates, type TransactionTemplate } from './transactionTemplates';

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

describe('monthlyRoutines (MW-133b)', () => {
  const rent: TransactionTemplate = { ...coffee, id: 'r1', name: 'Sewa', dueDay: 5 };
  const net: TransactionTemplate = { ...coffee, id: 'r2', name: 'Internet', dueDay: 20 };
  const endOfMonth: TransactionTemplate = { ...salary, id: 'r3', name: 'Gaji akhir bulan', dueDay: 31 };

  it('lists only templates with a due day, unrecorded first by due date', () => {
    const rows = monthlyRoutines([coffee, net, { ...rent, lastRecordedOn: '2026-12-03' }, endOfMonth, salary], '2026-12-21');
    expect(rows.map(row => [row.template.name, row.dueOn, row.recorded, row.overdue])).toEqual([
      ['Internet', '2026-12-20', false, true],
      ['Gaji akhir bulan', '2026-12-31', false, false],
      ['Sewa', '2026-12-05', true, false],
    ]);
    expect(monthlyRoutines([coffee, salary], '2026-12-21')).toEqual([]);
  });

  it('uses the last day of a shorter month and is not overdue on the due day itself', () => {
    expect(monthlyRoutines([endOfMonth], '2027-02-28')[0]).toMatchObject({ dueOn: '2027-02-28', overdue: false });
    expect(monthlyRoutines([endOfMonth], '2028-02-10')[0].dueOn).toBe('2028-02-29');
    expect(monthlyRoutines([endOfMonth], '2026-11-30')[0].dueOn).toBe('2026-11-30');
    expect(monthlyRoutines([rent], '2026-12-05')[0].overdue).toBe(false);
    expect(monthlyRoutines([rent], '2026-12-06')[0].overdue).toBe(true);
  });

  it('counts a record from an earlier month as not recorded this month', () => {
    expect(monthlyRoutines([{ ...rent, lastRecordedOn: '2026-11-30' }], '2026-12-01')[0].recorded).toBe(false);
    expect(monthlyRoutines([{ ...rent, lastRecordedOn: '2026-12-01' }], '2026-12-01')[0].recorded).toBe(true);
    expect(monthlyRoutines([{ ...rent, lastRecordedOn: '2027-01-02' }], '2026-12-31')[0].recorded).toBe(true);
  });

  it('keeps list order for routines due on the same day and rejects an invalid day', () => {
    const twin = { ...net, id: 'r4', name: 'Listrik' };
    expect(monthlyRoutines([net, twin], '2026-12-01').map(row => row.template.name)).toEqual(['Internet', 'Listrik']);
    expect(() => monthlyRoutines([rent], '2026-13-01')).toThrow(/tidak valid/);
  });

  it('marks only a routine: a template without a due day keeps its stored bytes', () => {
    const raw = serializeTemplates([coffee, rent]);
    expect(markRoutineRecorded(raw, coffee.id, '2026-12-02')).toBeNull();
    expect(markRoutineRecorded(raw, 'gone', '2026-12-02')).toBeNull();
    expect(markRoutineRecorded(null, rent.id, '2026-12-02')).toBeNull();
    const marked = markRoutineRecorded(raw, rent.id, '2026-12-02')!;
    expect(marked.templates).toEqual([coffee, { ...rent, lastRecordedOn: '2026-12-02' }]);
    expect(monthlyRoutines(parseStoredTemplates(marked.raw), '2026-12-10')[0]).toMatchObject({ recorded: true, overdue: false });
    expect(() => markRoutineRecorded('{bad', rent.id, '2026-12-02')).toThrow(/tidak dapat dibaca/);
  });

  it('MW-291: Urungkan puts back the date a Sudah dicatat mark replaced', () => {
    const raw = serializeTemplates([coffee, rent]);
    const marked = markRoutineRecorded(raw, rent.id, '2026-12-02')!;
    const back = restoreRoutineRecorded(marked.raw, rent.id, undefined)!;
    expect(back.raw).toBe(raw);
    const earlier = markRoutineRecorded(raw, rent.id, '2026-11-03')!;
    const again = markRoutineRecorded(earlier.raw, rent.id, '2026-12-02')!;
    expect(restoreRoutineRecorded(again.raw, rent.id, '2026-11-03')!.templates).toEqual([coffee, { ...rent, lastRecordedOn: '2026-11-03' }]);
    expect(restoreRoutineRecorded(raw, coffee.id, undefined)).toBeNull();
    expect(restoreRoutineRecorded(raw, 'gone', undefined)).toBeNull();
    expect(() => restoreRoutineRecorded(marked.raw, rent.id, '2026-13-01')).toThrow(/tidak valid/);
  });

  it('clearing the due day forgets the record too, restoring the bytes from before the routine', () => {
    const before = serializeTemplates([coffee, salary]);
    const marked = markRoutineRecorded(setTemplateDueDay(before, coffee.id, 5).raw, coffee.id, '2027-12-02')!;
    expect(monthlyRoutines(marked.templates, '2026-12-10')[0].recorded).toBe(true);
    // Changing the day keeps the record; only "Bukan rutin" drops it.
    expect(setTemplateDueDay(marked.raw, coffee.id, 9).templates[0]).toEqual({ ...coffee, dueDay: 9, lastRecordedOn: '2027-12-02' });
    const cleared = setTemplateDueDay(marked.raw, coffee.id, null);
    expect(cleared.raw).toBe(before);
    expect(monthlyRoutines(setTemplateDueDay(cleared.raw, coffee.id, 5).templates, '2026-12-10')[0]).toMatchObject({ recorded: false, overdue: true });
  });
});

describe('transfer templates (MW-133c)', () => {
  const saving: TransactionTemplate = { id: 'x1', name: 'Tabungan bulanan', type: 'transfer', walletId: 'bank', toWalletId: 'save', currency: 'TRY', category: '', amount: 50000, fee: 250, note: 'Sisihkan' };
  const wallets = [{ id: 'bank', currency: 'TRY' as const }, { id: 'save', currency: 'TRY' as const }, { id: 'idr', currency: 'IDR' as const }];

  it('validates and stores a transfer template, with and without amount and fee', () => {
    expect(validateTemplates([saving])).toEqual([saving]);
    const plain = (({ amount, fee, ...rest }) => rest)(saving);
    expect(validateTemplates([plain])).toEqual([plain]);
    // Field order is fixed: the destination follows the source wallet; amount and fee follow the note.
    expect(serializeTemplates([saving])).toBe('[{"id":"x1","name":"Tabungan bulanan","type":"transfer","walletId":"bank","toWalletId":"save","currency":"TRY","category":"","note":"Sisihkan","amount":50000,"fee":250}]');
    const stored = appendTemplate(serializeTemplates([coffee, salary]), saving);
    expect(parseStoredTemplates(stored.raw)).toEqual([coffee, salary, saving]);
  });

  it('rejects a transfer template that is missing or misuses its fields', () => {
    const bad: unknown[] = [
      (({ toWalletId, ...rest }) => rest)(saving), { ...saving, toWalletId: 'bank' }, { ...saving, toWalletId: '' },
      { ...saving, category: 'Tabungan' }, { ...saving, fee: 0 }, { ...saving, fee: 1.5 }, { ...saving, fee: '250' },
      { ...coffee, toWalletId: 'save' }, { ...coffee, fee: 100 },
    ];
    for (const item of bad) expect(() => validateTemplates([item]), JSON.stringify(item)).toThrow();
  });

  it('keeps expense and income templates byte-identical next to a transfer template', () => {
    const before = serializeTemplates([coffee, salary]);
    const withTransfer = appendTemplate(before, saving);
    expect(removeTemplate(withTransfer.raw, saving.id).raw).toBe(before);
  });

  it('fills both wallets, amount, fee and note with today as the date', () => {
    expect(templateFill(saving, wallets, ['Belum dikategorikan'], '2026-12-03')).toEqual({
      type: 'transfer', walletId: 'bank', toWalletId: 'save', amount: 50000, fee: 250, category: '', note: 'Sisihkan', date: '2026-12-03', warnings: [] });
  });

  it('leaves the destination for the user when it is gone, and never guesses a rate', () => {
    const gone = templateFill({ ...saving, toWalletId: 'archived' }, wallets, [], '2026-12-03');
    expect(gone).toMatchObject({ walletId: 'bank', toWalletId: '', amount: 50000, fee: 250 });
    expect(gone.warnings.join(' ')).toMatch(/tujuan/);
    const cross = templateFill({ ...saving, toWalletId: 'idr' }, wallets, [], '2026-12-03');
    expect(cross).toMatchObject({ toWalletId: 'idr', amount: 50000, fee: 250 });
    expect(cross.warnings.join(' ')).toMatch(/Kurs/);
    const noSource = templateFill({ ...saving, walletId: 'archived' }, wallets, [], '2026-12-03');
    expect(noSource).toMatchObject({ walletId: '', toWalletId: 'save', amount: null, fee: null });
    const changed = templateFill({ ...saving, walletId: 'idr', toWalletId: 'bank' }, wallets, [], '2026-12-03');
    expect(changed).toMatchObject({ walletId: 'idr', amount: null, fee: null });
  });

  it('can be a monthly routine and is marked like the others', () => {
    const raw = setTemplateDueDay(serializeTemplates([saving]), saving.id, 25).raw;
    const marked = markRoutineRecorded(raw, saving.id, '2026-12-25')!;
    expect(monthlyRoutines(marked.templates, '2026-12-26')[0]).toMatchObject({ dueOn: '2026-12-25', recorded: true });
    expect(setTemplateDueDay(marked.raw, saving.id, null).raw).toBe(serializeTemplates([saving]));
  });
});

describe('routine end month (MW-323)', () => {
  const rent: TransactionTemplate = { ...coffee, id: 'r1', name: 'Sewa', dueDay: 5 };
  const promo: TransactionTemplate = { ...coffee, id: 'r2', name: 'Langganan promo', dueDay: 12, endMonth: '2027-01' };

  it('validates endMonth and only on a routine', () => {
    expect(validateTemplates([promo])).toEqual([promo]);
    expect(() => validateTemplates([{ ...promo, endMonth: '2027-13' }])).toThrow('bulan terakhir rutin tidak valid');
    expect(() => validateTemplates([{ ...promo, endMonth: '2027-01-12' }])).toThrow('bulan terakhir rutin tidak valid');
    const { dueDay: _day, ...plain } = promo;
    expect(() => validateTemplates([plain])).toThrow('hanya untuk rutin bulanan');
  });

  it('keeps a routine without an end byte-identical', () => {
    const raw = serializeTemplates(validateTemplates([rent]));
    expect(raw).not.toContain('endMonth');
    expect(serializeTemplates(parseStoredTemplates(raw))).toBe(raw);
  });

  it('sets and clears the last month without touching the record or other templates', () => {
    const raw = serializeTemplates(validateTemplates([{ ...rent, lastRecordedOn: '2026-12-05' }, coffee]));
    const set = setRoutineEndMonth(raw, 'r1', '2027-03');
    expect(set.templates).toEqual([{ ...rent, endMonth: '2027-03', lastRecordedOn: '2026-12-05' }, coffee]);
    expect(setRoutineEndMonth(set.raw, 'r1', null).raw).toBe(raw);
    expect(() => setRoutineEndMonth(raw, 't1', '2027-03')).toThrow('Pilih dulu tanggal jatuh temponya');
    expect(() => setRoutineEndMonth(raw, 'gone', '2027-03')).toThrow('Template sudah tidak ada');
    expect(() => setRoutineEndMonth(raw, 'r1', '2027-3')).toThrow('Bulan terakhir rutin tidak valid');
  });

  it('a new due day keeps the end; Bukan rutin drops it with the record', () => {
    const raw = JSON.stringify([{ ...promo, lastRecordedOn: '2026-12-12' }]);
    expect(setTemplateDueDay(raw, 'r2', 20).templates[0]).toEqual({ ...promo, dueDay: 20, lastRecordedOn: '2026-12-12' });
    const { dueDay: _day, endMonth: _end, ...plain } = promo;
    expect(setTemplateDueDay(raw, 'r2', null).templates[0]).toEqual(plain);
  });

  it('runs up to and including its last month, then stops', () => {
    expect(monthlyRoutines([promo, rent], '2026-12-21').map(row => [row.template.name, row.last])).toEqual([['Sewa', false], ['Langganan promo', false]]);
    expect(monthlyRoutines([promo], '2027-01-03').map(row => [row.template.name, row.last])).toEqual([['Langganan promo', true]]);
    expect(monthlyRoutines([promo, rent], '2027-02-01').map(row => row.template.name)).toEqual(['Sewa']);
  });

  it('offers this month and two years on, counting this month, and keeps a stored month outside them', () => {
    const options = routineEndOptions('2026-12-21');
    expect(options).toHaveLength(24);
    expect(options[0]).toEqual({ value: '2026-12', label: 'Berakhir bulan ini' });
    expect(options[2]).toEqual({ value: '2027-02', label: 'Sampai Februari 2027 · 3 bulan' });
    expect(options[23].value).toBe('2028-11');
    expect(routineEndOptions('2026-12-21', '2026-10')[0]).toEqual({ value: '2026-10', label: 'Sudah berakhir Oktober 2026' });
    expect(routineEndOptions('2026-12-21', '2030-06').at(-1)).toEqual({ value: '2030-06', label: 'Sampai Juni 2030' });
    expect(routineEndOptions('2026-12-21', '2027-02')).toHaveLength(24);
  });
});
