import { describe, expect, it } from 'vitest';
import { CATEGORY_SETTINGS_LIMIT, UNCATEGORIZED, validateCategorySettings, type CategorySettings } from './categorySettings';
import { fullBackupExtraLabels, parseRestoreFile, restoreExtrasSentence, restoreFailure, RestoreRefusal, serializeFullBackup, UNREADABLE_RESTORE_FILE } from './fullBackup';
import { BUDGETS_LIMIT, serializeTotalBudgets } from './budgets';
import { REFERENCE_RATES_LIMIT, serializeReferenceRates } from './referenceRates';
import { serializeInvestmentValues } from './investmentValues';
import { serializeDebts } from './debts';
import { serializeSavingsGoals } from './savingsGoals';
import { serializeCreditCards } from './creditCards';
import { serializeAssets } from './assets';
import { serializeCategoryIcons } from './categoryIcons';
import { serializeEvents } from './events';
import { serializeSaveRules } from './saveRules';
import { serializeChallenge52 } from './challenge52';
import { serializeReceiptSplits } from './receiptSplits';
import { serializeSavingTargets } from './savingTargets';
import { serializeViewMode } from './viewMode';
import { serializePayPeriod } from './payPeriod';
import { serializeBudgetRollover } from './budgetRollover';
import { serializeMerchantWatches } from './merchantWatch';
import { serializeFriendSplits } from './friendSplits';
import { serializeWorkHours } from './workHours';
import { serializeEmergencyFund } from './emergencyFund';
import { serializeOfficialInflation } from './personalInflation';
import { serializePortfolio, type PortfolioHolding } from './portfolio';
import { serializeKakeibo } from './kakeibo';
import { serializeWeeklyBudgets } from './weeklyBudget';
import { serializeUseItems } from './costPerUse';
import { serializeNoSpend } from './noSpend';
import { serializeNeedsWants } from './needsWants';
import { serializeWalletMinimums } from './walletMinimum';
import { serializeBalanceChecks } from './balanceChecks';
import { serializeSubscriptionMarks } from './subscriptionMarks';
import { serializeValueHistory, type ValueHistoryEntry } from './valueHistory';
import { serializeReportExclusions } from './reportExclusions';
import { serializeWalletGroups } from './walletGroups';
import { serializeCardInstallments } from './cardInstallments';
import { serializeCardExtras } from './cardExtras';
import { serializeWalletInterest } from './walletInterest';
import { serializeSemesterCosts } from './semesterCosts';
import { serializeCustomReports } from './customReports';
import { serializeScopeBudgets } from './scopeBudgets';
import { serializeMonthLocks } from './monthLocks';
import { serializeWeekStart } from './weekStart';
import { TEMPLATES_LIMIT } from './transactionTemplates';
import { MAX_RESTORE_BYTES, parseBackupText, serializeBackup, type StoredData } from './storage';

const categories: CategorySettings = {
  version: 1, keywordPackVersion: 5,
  names: [UNCATEGORIZED, 'Langganan pribadi', 'Belum pernah dipakai'],
  rules: [
    { id: 'second-id', keyword: 'TOKO DETAIL', category: 'Belum pernah dipakai', mode: 'suggest' },
    { id: 'first-id', keyword: 'TOKO', category: 'Langganan pribadi', mode: 'auto' },
  ],
};

function ledger(): StoredData {
  return {
    app: 'uangku', version: 1, demo: false,
    state: {
      version: 1,
      wallets: [{ id: 'bank', name: 'Bank sintetis', kind: 'bank', currency: 'TRY', openingBalance: 5000 }],
      entries: [{ id: 'tx', date: '2026-10-16', type: 'expense', walletId: 'bank',
        amount: 250, category: 'Belanja manual', note: 'Ürün sintetis' }],
    },
  };
}

function bankLedger(): StoredData {
  const data = ledger();
  const fingerprint = 'ziraat:0000000000000001';
  data.state.entries[0].sourceKey = fingerprint;
  data.metadata = {
    policy: 'unverified-unless-linked',
    facts: [{ id: 'fact', walletId: 'bank', currency: 'TRY', postedOn: '2026-10-16',
      signedAmount: -250, balanceAfter: 4750, description: 'Mutasi asli sintetis',
      fingerprintVersion: 'ziraat-v1', fingerprint, reference: '000000009' }],
    links: [{ entryId: 'tx', source: 'fact' }],
    statements: [{ id: 'statement', walletId: 'bank', currency: 'TRY', periodStart: '2026-10-16',
      periodEnd: '2026-10-16', openingBalance: 5000, closingBalance: 4750, rowIds: ['fact'] }],
    annotations: [{ sourceId: 'fact', category: 'Belanja manual', note: 'Ürün sintetis', confirmedType: 'expense' }],
    walletArchives: [{ walletId: 'bank', at: '2026-10-30T12:00:00.000Z' }],
  };
  return data;
}

describe('full and legacy backup files', () => {
  it('preserves the exact ledger wire and all category choices, rules, order, IDs and pack version', () => {
    const data = bankLedger();
    const raw = serializeFullBackup(data, categories);
    const wire = JSON.parse(raw);
    expect(wire.ledger.version).toBe(2);
    expect(JSON.stringify(wire.ledger)).toBe(serializeBackup(data));
    expect(wire.categorySettings).toEqual(categories);
    expect(parseRestoreFile(raw)).toEqual({ kind: 'full', ledger: data, categorySettings: categories });
  });

  it('does not fill absent legacy pack markers or replace custom rules with defaults', () => {
    const minimal: CategorySettings = { version: 1, names: [UNCATEGORIZED, 'Lama'], rules: [] };
    expect(parseRestoreFile(serializeFullBackup(ledger(), minimal))).toEqual({
      kind: 'full', ledger: ledger(), categorySettings: minimal,
    });
  });

  it('accepts plain, compact, and signed-movement financial files without inventing settings', () => {
    const movement = ledger();
    movement.state.entries[0] = { ...movement.state.entries[0], type: 'movement', amount: -250 };
    for (const data of [ledger(), bankLedger(), movement]) {
      const wire = serializeBackup(data);
      expect(parseRestoreFile(wire)).toEqual({ kind: 'ledger', ledger: parseBackupText(wire) });
      expect(parseRestoreFile(serializeFullBackup(data, categories))).toEqual({
        kind: 'full', ledger: data, categorySettings: categories,
      });
    }
  });

  it('rejects the entire file for unknown versions, fields, missing sections, or corrupt component data', () => {
    const full = JSON.parse(serializeFullBackup(ledger(), categories));
    const compact = JSON.parse(serializeFullBackup(bankLedger(), categories));
    for (const payload of [
      { ...full, version: 2 }, { ...full, added: true }, { ...full, ledger: undefined },
      { ...full, categorySettings: undefined }, { ...full, ledger: { ...full.ledger, state: null } },
      { ...compact, ledger: { ...compact.ledger, codec: 'future-codec' } },
      { ...full, categorySettings: { ...categories, keywordPackVersion: 42 } },
      { ...full, categorySettings: { ...categories, rules: [{ ...categories.rules[0], mode: 'unknown' }] } },
      { ...full, categorySettings: { ...categories, extra: true } },
    ]) expect(() => parseRestoreFile(JSON.stringify(payload))).toThrow();
    expect(() => parseRestoreFile('{"app":')).toThrow();
  });

  it('MW-88a: a file that is not a readable Uangku backup gets one plain message, with the parser text only as a detail', () => {
    const failure = (text: string) => { try { parseRestoreFile(text); } catch (reason) { return restoreFailure(reason); } throw new Error('Expected a refusal'); };
    const plain = 'File ini bukan cadangan Uangku yang bisa dibaca. Pilih file uangku-lengkap-….json atau uangku-cadangan-….json.';
    expect(UNREADABLE_RESTORE_FILE).toBe(plain);
    const whole = serializeFullBackup(ledger(), categories);
    // Not JSON, a backup cut off mid-file, JSON of another kind, and an Uangku file whose content fails validation.
    for (const text of ['Ini bukan cadangan', whole.slice(0, Math.floor(whole.length / 2)), '{"halo":"dunia"}', '[]', 'null', '42', '"teks"',
      JSON.stringify({ ...JSON.parse(whole), added: true }), JSON.stringify({ app: 'uangku', version: 1, demo: false, state: null })]) {
      const shown = failure(text);
      expect(shown.message, text.slice(0, 40)).toBe(plain);
      expect(shown.detail.length, text.slice(0, 40)).toBeGreaterThan(0);
      expect(shown.message).not.toMatch(/JSON|Unexpected|Unterminated|position/);
    }
    expect(failure(whole.slice(0, Math.floor(whole.length / 2))).detail).toMatch(/JSON/);
    // Refusals that already say what is wrong are shown as they are, with nothing to open.
    expect(failure(' '.repeat(MAX_RESTORE_BYTES + 1))).toEqual({ message: 'Ukuran mentah file pemulihan maksimal 32 MiB.', detail: '' });
    const parsed = JSON.parse(whole);
    const newer = 'Data ini dibuat oleh Uangku versi lebih baru. Muat ulang halaman.';
    for (const value of [
      { ...parsed, version: 2, extra: true },
      { ...parsed, categorySettings: { version: 2, extra: true } },
      { ...parsed, categorySettings: { ...parsed.categorySettings, keywordPackVersion: 999 } },
      { ...parsed, ledger: { app: 'uangku', version: 4 } },
      { app: 'uangku', version: 2, codec: 'table-tuples-v8', extra: true },
      { app: 'uangku', version: 1, demo: false, state: { version: 2, wallets: [], entries: [] } },
    ]) expect(failure(JSON.stringify(value))).toEqual({ message: newer, detail: '' });
    for (const value of [
      { ...parsed, version: '2' }, { ...parsed, version: 0 }, { ...parsed, version: 1.5 },
      { ...parsed, categorySettings: { ...parsed.categorySettings, keywordPackVersion: '8' } },
      { app: 'lain', version: 9 }, { app: 'uangku', version: 2, codec: 'future-codec' },
      { app: 'uangku', version: 1, demo: false, state: { version: -1, wallets: [], entries: [] } },
    ]) expect(failure(JSON.stringify(value)).message).toBe(plain);
    // The rule is the whole sentence, not the words inside a longer validator text.
    expect(restoreFailure(new Error('Metadata sumber tidak valid: Versi fingerprint sumber belum didukung.')).message).toBe(plain);
    expect(restoreFailure(new RestoreRefusal('Selesaikan penyimpanan dulu.'))).toEqual({ message: 'Selesaikan penyimpanan dulu.', detail: '' });
    // Anything else thrown on the way is treated as unreadable, never passed through.
    expect(restoreFailure(new TypeError('Cannot read properties of null'))).toEqual({ message: plain, detail: 'Cannot read properties of null' });
    expect(restoreFailure(undefined)).toEqual({ message: plain, detail: '' });
    expect(() => parseRestoreFile(whole)).not.toThrow();
  });

  it('enforces raw-file, nested category-byte and nesting limits before applying any restore', () => {
    const full = JSON.parse(serializeFullBackup(ledger(), categories));
    expect(() => parseRestoreFile(' '.repeat(MAX_RESTORE_BYTES + 1))).toThrow(/32 MiB/);
    const padded = ' '.repeat(CATEGORY_SETTINGS_LIMIT) + 'Kafe';
    expect(() => parseRestoreFile(JSON.stringify({ ...full,
      categorySettings: { version: 1, names: [UNCATEGORIZED, padded], rules: [] },
    }))).toThrow(/ukuran/i);
    const nested = '['.repeat(70) + 'null' + ']'.repeat(70);
    expect(() => parseRestoreFile(JSON.stringify(full).replace('"rules":[', '"rules":[' + nested + ','))).toThrow(/kedalaman/i);
  });
});

describe('optional budgets in full backups (MW-12a)', () => {
  const budgets = { IDR: { 'Makan & minum': 150000000 }, TRY: { 'Langganan pribadi': 9999 } };

  it('keeps files without budgets byte-identical to the earlier format', () => {
    const legacy = `{"app":"uangku-full-backup","version":1,"ledger":${serializeBackup(ledger())},"categorySettings":${JSON.stringify(validateCategorySettings(categories))}}`;
    expect(serializeFullBackup(ledger(), categories)).toBe(legacy);
    expect(serializeFullBackup(ledger(), categories, {})).toBe(legacy);
    expect(serializeFullBackup(ledger(), categories, { IDR: {} })).toBe(legacy);
    expect(Object.keys(JSON.parse(legacy))).toEqual(['app', 'version', 'ledger', 'categorySettings']);
  });

  it('restores older full backups that have no budget section', () => {
    const legacy = `{"app":"uangku-full-backup","version":1,"ledger":${serializeBackup(ledger())},"categorySettings":${JSON.stringify(validateCategorySettings(categories))}}`;
    const restored = parseRestoreFile(legacy);
    expect(restored.kind).toBe('full');
    if (restored.kind !== 'full') return;
    expect(restored.budgets).toBeUndefined();
    expect('budgets' in restored).toBe(false);
    expect(restored.categorySettings).toEqual(categories);
  });

  it('round-trips budgets after the existing sections, leaving ledger and categories unchanged', () => {
    const text = serializeFullBackup(bankLedger(), categories, budgets);
    const file = JSON.parse(text);
    expect(Object.keys(file)).toEqual(['app', 'version', 'ledger', 'categorySettings', 'budgets']);
    expect(file.version).toBe(1);
    expect(text.startsWith(serializeFullBackup(bankLedger(), categories).slice(0, -1))).toBe(true);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.budgets).toEqual(budgets);
    expect(restored.categorySettings).toEqual(categories);
    expect(serializeBackup(restored.ledger)).toBe(serializeBackup(parseBackupText(serializeBackup(bankLedger()))));
  });

  it('rejects the whole file when the budget section is invalid', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [null, [], { XYZ: { A: 1 } }, { IDR: { Belanja: -1 } }, { IDR: { Belanja: 1.5 } }, { IDR: { [UNCATEGORIZED]: 1 } }]) {
      expect(() => parseRestoreFile(JSON.stringify({ ...base, budgets: bad })), JSON.stringify(bad)).toThrow();
    }
    expect(() => parseRestoreFile(JSON.stringify({ ...base, budgets: { IDR: { A: 1 } }, extra: 1 }))).toThrow(/extra/);
  });

  it('bounds the budget section before validating it', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    const huge = { IDR: Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`${'x'.repeat(60)}${i}`, 1])) };
    expect(JSON.stringify(huge).length).toBeGreaterThan(BUDGETS_LIMIT);
    expect(() => parseRestoreFile(JSON.stringify({ ...base, budgets: huge }))).toThrow();
  });
});

describe('optional templates in full backups (MW-13a)', () => {
  const templates = [{ id: 't1', name: 'Kopi pagi', type: 'expense' as const, walletId: 'w1', currency: 'TRY' as const, category: 'Makan & minum', amount: 4500, note: 'Kopi' }];
  const budgets = { IDR: { 'Makan & minum': 150000000 } };

  it('keeps files without templates identical to the earlier format', () => {
    expect(serializeFullBackup(ledger(), categories, {}, [])).toBe(serializeFullBackup(ledger(), categories));
    expect(serializeFullBackup(ledger(), categories, budgets, [])).toBe(serializeFullBackup(ledger(), categories, budgets));
  });

  it('restores backups without a template section and leaves templates undefined', () => {
    const restored = parseRestoreFile(serializeFullBackup(ledger(), categories, budgets));
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect('templates' in restored).toBe(false);
    expect(restored.budgets).toEqual(budgets);
  });

  it('round-trips templates after the other sections', () => {
    const text = serializeFullBackup(ledger(), categories, budgets, templates);
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'budgets', 'templates']);
    expect(Object.keys(JSON.parse(serializeFullBackup(ledger(), categories, {}, templates)))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'templates']);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.templates).toEqual(templates);
    const routine = [{ ...templates[0], dueDay: 5, lastRecordedOn: '2026-11-05' }];
    const routineFile = parseRestoreFile(serializeFullBackup(ledger(), categories, {}, routine));
    expect(routineFile.kind === 'full' && routineFile.templates).toEqual(routine);
    // MW-133c: a transfer template (destination, fee, no category) survives the full backup unchanged.
    const transfer = [{ id: 'tx-1', name: 'Tabungan', type: 'transfer' as const, walletId: templates[0].walletId, toWalletId: 'tabungan', currency: templates[0].currency, category: '', note: '', amount: 1000, fee: 50, dueDay: 25 }];
    const transferFile = parseRestoreFile(serializeFullBackup(ledger(), categories, {}, transfer));
    expect(transferFile.kind === 'full' && transferFile.templates).toEqual(transfer);
    expect(restored.budgets).toEqual(budgets);
  });

  it('rejects the whole file when the template section is invalid or oversized', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [null, {}, [{ ...templates[0], amount: -1 }], [{ ...templates[0], type: 'transfer' }], [templates[0], templates[0]]]) {
      expect(() => parseRestoreFile(JSON.stringify({ ...base, templates: bad })), JSON.stringify(bad)).toThrow();
    }
    const huge = Array.from({ length: 40 }, (_, i) => ({ ...templates[0], id: `t${i}`, name: `T${i}`, note: 'x'.repeat(2000) }));
    expect(JSON.stringify(huge).length).toBeGreaterThan(TEMPLATES_LIMIT);
    expect(() => parseRestoreFile(JSON.stringify({ ...base, templates: huge }))).toThrow();
  });
});

describe('MW-174: overall limit, reference rates and investment values in full backups', () => {
  const extras = {
    totalBudgets: { IDR: 500000000, TRY: 2500000 },
    referenceRates: { base: 'IDR' as const, rates: { TRY: '470', USD: '16250.5' } },
    investmentValues: { IDR: { value: 5000000000, returnBp: 300, asOf: '2026-12-03' } },
  };
  const budgets = { IDR: { 'Makan & minum': 150000000 } };
  const templates = [{ id: 't1', name: 'Kopi pagi', type: 'expense' as const, walletId: 'w1', currency: 'TRY' as const, category: 'Makan & minum', amount: 4500, note: 'Kopi' }];

  it('keeps files without these values byte-identical to the earlier format', () => {
    const earlier = serializeFullBackup(ledger(), categories, budgets, templates);
    expect(serializeFullBackup(ledger(), categories, budgets, templates, {})).toBe(earlier);
    // Empty values have no stored key, so they have no section either.
    expect(serializeFullBackup(ledger(), categories, budgets, templates, { totalBudgets: {}, referenceRates: { base: 'IDR', rates: {} }, investmentValues: {} })).toBe(earlier);
  });

  it('round-trips the three sections after the others, in the text each value is stored with', () => {
    const text = serializeFullBackup(ledger(), categories, budgets, templates, extras);
    const file = JSON.parse(text);
    expect(Object.keys(file)).toEqual(['app', 'version', 'ledger', 'categorySettings', 'budgets', 'templates', 'totalBudgets', 'referenceRates', 'investmentValues']);
    expect(file.version).toBe(1);
    expect(text).toContain(`"totalBudgets":${serializeTotalBudgets(extras.totalBudgets)}`);
    expect(text).toContain(`"referenceRates":${serializeReferenceRates(extras.referenceRates)}`);
    expect(text).toContain(`"investmentValues":${serializeInvestmentValues(extras.investmentValues)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.totalBudgets).toEqual(extras.totalBudgets);
    expect(restored.referenceRates).toEqual(extras.referenceRates);
    expect(restored.investmentValues).toEqual(extras.investmentValues);
    expect(restored.budgets).toEqual(budgets);
    expect(restored.templates).toEqual(templates);
    expect(serializeFullBackup(restored.ledger, restored.categorySettings, restored.budgets, restored.templates, restored)).toBe(text);
    expect(fullBackupExtraLabels(restored)).toEqual(['batas seluruh pengeluaran', 'kurs acuan', 'nilai investasi']);
  });

  it('writes each section on its own', () => {
    for (const name of ['totalBudgets', 'referenceRates', 'investmentValues'] as const) {
      const text = serializeFullBackup(ledger(), categories, {}, [], { [name]: extras[name] });
      expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', name]);
      const restored = parseRestoreFile(text);
      if (restored.kind !== 'full') throw new Error('expected full backup');
      expect(restored[name]).toEqual(extras[name]);
    }
  });

  it('reads an older file without the sections and leaves them undefined', () => {
    const restored = parseRestoreFile(serializeFullBackup(ledger(), categories, budgets, templates));
    if (restored.kind !== 'full') throw new Error('expected full backup');
    for (const name of ['totalBudgets', 'referenceRates', 'investmentValues']) expect(name in restored).toBe(false);
    expect(fullBackupExtraLabels(restored)).toEqual([]);
  });

  it('refuses the whole file, in words, when a section is damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    const bad: Array<[string, unknown, string]> = [
      ['totalBudgets', { IDR: -1 }, 'batas seluruh pengeluaran'],
      ['totalBudgets', [], 'batas seluruh pengeluaran'],
      ['referenceRates', { base: 'IDR', rates: { TRY: '0' } }, 'kurs acuan'],
      ['referenceRates', { base: 'IDR', rates: { IDR: '1' } }, 'kurs acuan'],
      ['referenceRates', null, 'kurs acuan'],
      ['investmentValues', { IDR: { value: 1, returnBp: 3000, asOf: '2026-12-03' } }, 'nilai investasi'],
      ['investmentValues', { IDR: { value: 1, returnBp: 300, asOf: '2026-12-03', extra: 1 } }, 'nilai investasi'],
      ['investmentValues', { IDR: { value: 1, returnBp: 300, asOf: '2026-02-30' } }, 'nilai investasi'],
    ];
    for (const [name, value, label] of bad) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, [name]: value })); } catch (error) { reason = error; }
      expect(reason, `${name} ${JSON.stringify(value)}`).toBeInstanceOf(RestoreRefusal);
      expect(restoreFailure(reason).message).toBe(`Bagian ${label} di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.`);
    }
    const huge = { base: 'IDR', rates: Object.fromEntries(Array.from({ length: 150 }, (_, i) => [`X${i}`, '9'.repeat(120)])) };
    expect(JSON.stringify(huge).length).toBeGreaterThan(REFERENCE_RATES_LIMIT);
    expect(() => parseRestoreFile(JSON.stringify({ ...base, referenceRates: huge }))).toThrow(RestoreRefusal);
  });

  it('reads an empty section as a value with nothing in it', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    const restored = parseRestoreFile(JSON.stringify({ ...base, totalBudgets: {}, investmentValues: {} }));
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.totalBudgets).toEqual({});
    expect(restored.investmentValues).toEqual({});
  });
});

describe('MW-178c: the debt list in full backups', () => {
  // Sample data only.
  const debts = [
    { id: 'd1', name: 'Paylater sintetis', currency: 'IDR' as const, installment: 5000000, total: 6, paid: 2, dueDay: 20, firstMonth: '2026-10' },
    { id: 'd2', name: 'Kartu contoh', currency: 'TRY' as const, installment: 12000, total: 3, paid: 0, dueDay: 31, firstMonth: '2026-12' },
  ];

  it('writes the list last, in its stored text, and reads it back', () => {
    const investmentValues = { IDR: { value: 5000000000, returnBp: 300, asOf: '2026-12-03' } };
    const text = serializeFullBackup(ledger(), categories, {}, [], { investmentValues, debts });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'investmentValues', 'debts']);
    expect(text).toContain(`"debts":${serializeDebts(debts)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.debts).toEqual(debts);
    expect(serializeFullBackup(restored.ledger, restored.categorySettings, restored.budgets, restored.templates, restored)).toBe(text);
    expect(fullBackupExtraLabels(restored)).toEqual(['nilai investasi', 'daftar utang']);
  });

  it('adds no section for an empty list and leaves it undefined in an older file', () => {
    const earlier = serializeFullBackup(ledger(), categories);
    expect(serializeFullBackup(ledger(), categories, {}, [], { debts: [] })).toBe(earlier);
    const restored = parseRestoreFile(earlier);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect('debts' in restored).toBe(false);
  });

  it('refuses the whole file, in words, when the list is damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [{}, null, [{ ...debts[0], paid: 7 }], [{ ...debts[0], extra: 1 }], [debts[0], debts[0]],
      Array.from({ length: 51 }, (_, i) => ({ ...debts[0], id: `d${i}` }))]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, debts: bad })); } catch (error) { reason = error; }
      expect(reason, JSON.stringify(bad).slice(0, 80)).toBeInstanceOf(RestoreRefusal);
      expect(restoreFailure(reason).message).toBe('Bagian daftar utang di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-182a: savings goals in full backups', () => {
  // Sample data only.
  const savingsGoals = [{ id: 'g1', name: 'Tiket contoh', currency: 'IDR' as const, target: 1200000000, saved: 500000000, startMonth: '2026-07', dueOn: '2027-06-01' }];

  it('writes the goals last, in their stored text, and reads them back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { savingsGoals });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'savingsGoals']);
    expect(text).toContain(`"savingsGoals":${serializeSavingsGoals(savingsGoals)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.savingsGoals).toEqual(savingsGoals);
    expect(fullBackupExtraLabels(restored)).toEqual(['target tabungan']);
    expect(serializeFullBackup(ledger(), categories, {}, [], { savingsGoals: [] })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when the goals are damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [{}, [{ ...savingsGoals[0], saved: 1300000000 }], [{ ...savingsGoals[0], extra: 1 }]]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, savingsGoals: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian target tabungan di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-183a: credit card settings in full backups', () => {
  const creditCards = [{ walletId: 'bank', statementDay: 15, dueDay: 5 }];

  it('writes the cards last, in their stored text, and reads them back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { creditCards });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'creditCards']);
    expect(text).toContain(`"creditCards":${serializeCreditCards(creditCards)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.creditCards).toEqual(creditCards);
    expect(fullBackupExtraLabels(restored)).toEqual(['kartu kredit']);
    expect(serializeFullBackup(ledger(), categories, {}, [], { creditCards: [] })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when the cards are damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [{}, [{ ...creditCards[0], dueDay: 15 }], [{ ...creditCards[0], extra: 1 }]]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, creditCards: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian kartu kredit di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-184a: other assets in full backups', () => {
  // Sample data only.
  const assets = [{ id: 'a1', name: 'Emas contoh', currency: 'IDR' as const, value: 500000000, asOf: '2026-12-01' }];

  it('writes the assets last, in their stored text, and reads them back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { assets });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'assets']);
    expect(text).toContain(`"assets":${serializeAssets(assets)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.assets).toEqual(assets);
    expect(fullBackupExtraLabels(restored)).toEqual(['aset lain']);
    expect(serializeFullBackup(ledger(), categories, {}, [], { assets: [] })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when the assets are damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [{}, [{ ...assets[0], value: 0 }], [{ ...assets[0], extra: 1 }]]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, assets: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian aset lain di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-198a: category icons in full backups', () => {
  // Sample data only.
  const categoryIcons = [{ name: 'Makan & minum', icon: '🍜' }];

  it('writes the icons last, in their stored text, and reads them back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { categoryIcons });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'categoryIcons']);
    expect(text).toContain(`"categoryIcons":${serializeCategoryIcons(categoryIcons)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.categoryIcons).toEqual(categoryIcons);
    expect(fullBackupExtraLabels(restored)).toEqual(['ikon kategori']);
    expect(serializeFullBackup(ledger(), categories, {}, [], { categoryIcons: [] })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when the icons are damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [{}, [{ ...categoryIcons[0], icon: 'ab' }], [{ ...categoryIcons[0], extra: 1 }]]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, categoryIcons: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian ikon kategori di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-188a: events in full backups', () => {
  const events = [{ id: 'trip', name: 'Trip contoh', from: '2026-10-10', to: '2026-10-14', excluded: ['e2'] }];

  it('writes the events last, in their stored text, and reads them back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { events });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'events']);
    expect(text).toContain(`"events":${serializeEvents(events)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.events).toEqual(events);
    expect(fullBackupExtraLabels(restored)).toEqual(['acara']);
    expect(serializeFullBackup(ledger(), categories, {}, [], { events: [] })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when the events are damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [{}, [{ ...events[0], to: '2026-10-01' }], [{ ...events[0], extra: 1 }]]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, events: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian acara di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-189a: the payday in full backups', () => {
  const payPeriod = { startDay: 25 };

  it('writes the payday last, in its stored text, and reads it back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { payPeriod });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'payPeriod']);
    expect(text).toContain(`"payPeriod":${serializePayPeriod(payPeriod)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.payPeriod).toEqual(payPeriod);
    expect(fullBackupExtraLabels(restored)).toEqual(['tanggal gajian']);
  });

  it('refuses the whole file, in words, when the payday is damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [[], { startDay: 1 }, { startDay: 25, extra: 1 }]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, payPeriod: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian tanggal gajian di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-192a: budget rollover in full backups', () => {
  it('writes the setting last, in its stored text, and reads it back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { budgetRollover: ['IDR'] });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'budgetRollover']);
    expect(text).toContain(`"budgetRollover":${serializeBudgetRollover(['IDR'])}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.budgetRollover).toEqual(['IDR']);
    expect(fullBackupExtraLabels(restored)).toEqual(['anggaran berlanjut']);
    expect(serializeFullBackup(ledger(), categories, {}, [], { budgetRollover: [] })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when the setting is damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [{}, ['XXX'], ['IDR', 'IDR']]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, budgetRollover: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian anggaran berlanjut di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-195a: watched places in full backups', () => {
  // Sample data only.
  const merchantWatches = [{ id: 'm1', name: 'Kantin contoh', keyword: 'kantin', currency: 'IDR' as const, limit: 30000000 }];

  it('writes the watches last, in their stored text, and reads them back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { merchantWatches });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'merchantWatches']);
    expect(text).toContain(`"merchantWatches":${serializeMerchantWatches(merchantWatches)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.merchantWatches).toEqual(merchantWatches);
    expect(fullBackupExtraLabels(restored)).toEqual(['pantauan tempat belanja']);
    expect(serializeFullBackup(ledger(), categories, {}, [], { merchantWatches: [] })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when the watches are damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [{}, [{ ...merchantWatches[0], limit: 0 }], [{ ...merchantWatches[0], extra: 1 }]]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, merchantWatches: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian pantauan tempat belanja di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-196a: shared bills in full backups', () => {
  // Sample data only.
  const friendSplits = [{ id: 'b1', title: 'Makan contoh', date: '2026-12-10', currency: 'IDR' as const, total: 30000000, payer: '', shares: [{ name: '', amount: 15000000, settled: false }, { name: 'Teman A', amount: 15000000, settled: false }] }];

  it('writes the bills last, in their stored text, and reads them back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { friendSplits });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'friendSplits']);
    expect(text).toContain(`"friendSplits":${serializeFriendSplits(friendSplits)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.friendSplits).toEqual(friendSplits);
    expect(fullBackupExtraLabels(restored)).toEqual(['patungan']);
    expect(serializeFullBackup(ledger(), categories, {}, [], { friendSplits: [] })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when the bills are damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [{}, [{ ...friendSplits[0], total: 1 }], [{ ...friendSplits[0], extra: 1 }]]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, friendSplits: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian patungan di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-199a: hourly wage and hours worked in full backups', () => {
  const workHours = { currency: 'TRY' as const, wage: 15000, months: [{ month: '2026-11', minutes: 5160 }, { month: '2026-12', minutes: 600 }] };

  it('writes the wage last, in its stored text, and reads it back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { workHours });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'workHours']);
    expect(text).toContain(`"workHours":${serializeWorkHours(workHours)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.workHours).toEqual(workHours);
    expect(fullBackupExtraLabels(restored)).toEqual(['jam kerja']);
    expect(serializeFullBackup(ledger(), categories, {}, [], {})).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when the wage is damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [[], { ...workHours, wage: 0 }, { ...workHours, extra: 1 }, { ...workHours, months: [workHours.months[1], workHours.months[0]] }]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, workHours: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian jam kerja di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-200a: emergency fund targets in full backups', () => {
  const emergencyFund = { TRY: { months: 6, wallets: ['bank'] } };

  it('writes the targets last, in their stored text, and reads them back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { emergencyFund });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'emergencyFund']);
    expect(text).toContain(`"emergencyFund":${serializeEmergencyFund(emergencyFund)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.emergencyFund).toEqual(emergencyFund);
    expect(fullBackupExtraLabels(restored)).toEqual(['dana darurat']);
    expect(serializeFullBackup(ledger(), categories, {}, [], { emergencyFund: {} })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when the targets are damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [[], { TRY: { months: 0, wallets: [] } }, { TRY: { months: 6, wallets: [], extra: 1 } }]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, emergencyFund: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian dana darurat di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-202a: the official inflation rates in full backups', () => {
  const officialInflation = { IDR: 280, TRY: 3110 };

  it('writes the rates last, in their stored text, and reads them back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { payPeriod: { startDay: 25 }, officialInflation });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'payPeriod', 'officialInflation']);
    expect(text).toContain(`"officialInflation":${serializeOfficialInflation(officialInflation)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.officialInflation).toEqual(officialInflation);
    expect(fullBackupExtraLabels(restored)).toEqual(['tanggal gajian', 'inflasi resmi']);
    expect(Object.keys(JSON.parse(serializeFullBackup(ledger(), categories, {}, [], { officialInflation: {} })))).not.toContain('officialInflation');
  });

  it('refuses the whole file, in words, when the rates are damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [[], { XXX: 1 }, { TRY: 1.5 }]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, officialInflation: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian inflasi resmi di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-203a: the portfolio in full backups', () => {
  // Sample data only.
  const portfolio: PortfolioHolding[] = [{ id: 'c1', name: 'Koin contoh', currency: 'TRY', price: 150_00, priceAsOf: '2026-12-10',
    trades: [{ id: 't1', date: '2026-12-01', side: 'buy', units: 100_000_000, amount: 120_00 }] }];

  it('writes the portfolio last, in its stored text, and reads it back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { payPeriod: { startDay: 25 }, portfolio });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'payPeriod', 'portfolio']);
    expect(text).toContain(`"portfolio":${serializePortfolio(portfolio)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.portfolio).toEqual(portfolio);
    expect(fullBackupExtraLabels(restored)).toEqual(['tanggal gajian', 'portofolio']);
    expect(Object.keys(JSON.parse(serializeFullBackup(ledger(), categories, {}, [], { portfolio: [] })))).not.toContain('portfolio');
  });

  it('refuses the whole file, in words, when the portfolio is damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [{}, [{ ...portfolio[0], extra: 1 }], [{ ...portfolio[0], trades: [{ ...portfolio[0].trades[0], side: 'sell' }] }]]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, portfolio: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian portofolio di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-205a: the monthly reflection in full backups', () => {
  const kakeibo = { months: [{ month: '2026-11', currency: 'TRY' as const, saveGoal: 50_000, improve: 'Masak di rumah' }], groups: [{ category: 'Makan', group: 'kebutuhan' as const }] };

  it('writes the reflection last, in its stored text, and reads it back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { kakeibo });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'kakeibo']);
    expect(text).toContain(`"kakeibo":${serializeKakeibo(kakeibo)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.kakeibo).toEqual(kakeibo);
    expect(fullBackupExtraLabels(restored)).toEqual(['refleksi bulanan']);
  });

  it('refuses the whole file, in words, when the reflection is damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [[], { months: [], groups: [], extra: 1 }, { months: [{ ...kakeibo.months[0], saveGoal: -1 }], groups: [] }]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, kakeibo: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian refleksi bulanan di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-206a: the saving rules in full backups', () => {
  const saveRules = [{ id: 'r1', kind: 'habit' as const, goalId: 'g1', match: 'category' as const, value: 'Kopi', amount: 1000, markedThrough: '2026-12-01' }];

  it('writes the rules last, in their stored text, and reads them back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { saveRules });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'saveRules']);
    expect(text).toContain(`"saveRules":${serializeSaveRules(saveRules)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.saveRules).toEqual(saveRules);
    expect(fullBackupExtraLabels(restored)).toEqual(['aturan nabung']);
    expect(serializeFullBackup(ledger(), categories, {}, [], { saveRules: [] })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when the rules are damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [{}, [{ ...saveRules[0], amount: 0 }], [{ ...saveRules[0], extra: 1 }]]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, saveRules: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian aturan nabung di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-207a: the 52-week challenge in full backups', () => {
  const challenge52 = { currency: 'TRY' as const, unit: 1000, start: '2026-11-30', done: 2 };

  it('writes the challenge last, in its stored text, and reads it back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { challenge52 });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'challenge52']);
    expect(text).toContain(`"challenge52":${serializeChallenge52(challenge52)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.challenge52).toEqual(challenge52);
    expect(fullBackupExtraLabels(restored)).toEqual(['tantangan 52 minggu']);
  });

  it('refuses the whole file, in words, when the challenge is damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [[], { ...challenge52, start: '2026-12-01' }, { ...challenge52, done: 53 }, { ...challenge52, extra: 1 }]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, challenge52: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian tantangan 52 minggu di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-232a: the saving targets in full backups', () => {
  const savingTargets = [{ currency: 'TRY' as const, category: 'Makan', percent: 20 }];

  it('writes the targets last, in their stored text, and reads them back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { savingTargets });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'savingTargets']);
    expect(text).toContain(`"savingTargets":${serializeSavingTargets(savingTargets)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.savingTargets).toEqual(savingTargets);
    expect(fullBackupExtraLabels(restored)).toEqual(['target hemat']);
  });

  it('refuses the whole file, in words, when the targets are damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [{}, [{ ...savingTargets[0], percent: 0 }], [{ ...savingTargets[0], extra: 1 }]]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, savingTargets: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian target hemat di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-213a: weekly budgets in full backups', () => {
  it('writes the limits last, in their stored text, and reads them back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { weeklyBudgets: { IDR: 50_000_000 } });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'weeklyBudgets']);
    expect(text).toContain(`"weeklyBudgets":${serializeWeeklyBudgets({ IDR: 50_000_000 })}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.weeklyBudgets).toEqual({ IDR: 50_000_000 });
    expect(fullBackupExtraLabels(restored)).toEqual(['anggaran mingguan']);
    expect(serializeFullBackup(ledger(), categories, {}, [], { weeklyBudgets: {} })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when the limits are damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [[], { XXX: 1 }, { IDR: 0 }, { IDR: 1.5 }]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, weeklyBudgets: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian anggaran mingguan di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-234a: the view mode in full backups', () => {
  const viewMode = { overview: 'sederhana' as const };

  it('writes the simple mode last, in its stored text, and reads it back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { viewMode });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'viewMode']);
    expect(text).toContain(`"viewMode":${serializeViewMode(viewMode)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.viewMode).toEqual(viewMode);
    expect(fullBackupExtraLabels(restored)).toEqual(['mode tampilan']);
  });

  it('leaves the default out, so a file without the choice stays as before', () => {
    expect(serializeFullBackup(ledger(), categories, {}, [], { viewMode: { overview: 'lengkap' } })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when the mode is damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of ['sederhana', { overview: 'mini' }, { overview: 'sederhana', extra: 1 }]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, viewMode: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian mode tampilan di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-214a: cost-per-use items in full backups', () => {
  const item = { id: 'laptop', name: 'Laptop contoh', currency: 'TRY' as const, price: 3_000_000, bought: '2026-10-01', uses: 12 };
  it('writes the list last, in its stored text, and reads it back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { costPerUse: [item] });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'costPerUse']);
    expect(text).toContain(`"costPerUse":${serializeUseItems([item])}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.costPerUse).toEqual([item]);
    expect(fullBackupExtraLabels(restored)).toEqual(['harga per pakai']);
    expect(serializeFullBackup(ledger(), categories, {}, [], { costPerUse: [] })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when the list is damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [{}, [{ id: 'x' }], [{ ...item, uses: -1 }], [item, item]]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, costPerUse: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian harga per pakai di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-235a: the receipt splits in full backups', () => {
  const receiptSplits = new Map([['e1', [{ category: 'Makan', amount: 30000 }, { category: 'Kebutuhan rumah', amount: 8000 }]]]);

  it('writes the splits last, in their stored text, and reads them back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { receiptSplits });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'receiptSplits']);
    expect(text).toContain(`"receiptSplits":${serializeReceiptSplits(receiptSplits)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.receiptSplits).toEqual(receiptSplits);
    expect(fullBackupExtraLabels(restored)).toEqual(['pecahan struk']);
  });

  it('leaves no section without a split', () => {
    expect(serializeFullBackup(ledger(), categories, {}, [], { receiptSplits: new Map() })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when the splits are damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [[], { e1: [{ category: 'Makan', amount: 1 }] }, { e1: [{ category: 'Makan', amount: 1 }, { category: 'Makan', amount: 0 }] }, { e1: [{ category: 'Makan', amount: 1, extra: 1 }, { category: 'Makan', amount: 1 }] }]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, receiptSplits: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian pecahan struk di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-215a: no-spend categories in full backups', () => {
  it('writes the pick last, in its stored text, and reads it back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { noSpend: ['Jajan contoh'] });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'noSpend']);
    expect(text).toContain(`"noSpend":${serializeNoSpend(['Jajan contoh'])}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.noSpend).toEqual(['Jajan contoh']);
    expect(fullBackupExtraLabels(restored)).toEqual(['hari tanpa jajan']);
    expect(serializeFullBackup(ledger(), categories, {}, [], { noSpend: [] })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when the pick is damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [{}, [''], ['Jajan', 'Jajan'], [1]]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, noSpend: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian hari tanpa jajan di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-220a: 50/30/20 marks in full backups', () => {
  it('writes the marks last, in their stored text, and reads them back', () => {
    const marks = [{ name: 'Sewa', kind: 'need' as const }, { name: 'Hiburan', kind: 'want' as const }];
    const text = serializeFullBackup(ledger(), categories, {}, [], { budgetRollover: ['IDR'], needsWants: marks });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'budgetRollover', 'needsWants']);
    expect(text).toContain(`"needsWants":${serializeNeedsWants(marks)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.needsWants).toEqual([{ name: 'Hiburan', kind: 'want' }, { name: 'Sewa', kind: 'need' }]);
    expect(fullBackupExtraLabels(restored)).toEqual(['anggaran berlanjut', 'pembagian 50/30/20']);
    expect(serializeFullBackup(ledger(), categories, {}, [], { needsWants: [] })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when the marks are damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [{}, [{ name: 'Sewa', kind: 'lain' }], [{ name: 'Sewa', kind: 'need' }, { name: 'Sewa', kind: 'want' }]]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, needsWants: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian pembagian 50/30/20 di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-227a: wallet minimums in full backups', () => {
  // Sample data only.
  const walletMinimums = [{ walletId: 'bank', minimum: 5000000 }];

  it('writes the minimums last, in their stored text, and reads them back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { walletMinimums });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'walletMinimums']);
    expect(text).toContain(`"walletMinimums":${serializeWalletMinimums(walletMinimums)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.walletMinimums).toEqual(walletMinimums);
    expect(fullBackupExtraLabels(restored)).toEqual(['saldo minimum dompet']);
    expect(serializeFullBackup(ledger(), categories, {}, [], { walletMinimums: [] })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when the minimums are damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [{}, [{ ...walletMinimums[0], minimum: 0 }], [{ ...walletMinimums[0], extra: 1 }]]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, walletMinimums: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian saldo minimum dompet di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-252: balance check dates in full backups', () => {
  // Sample data only.
  const balanceChecks = { bank: '2026-12-01', ewallet: '2026-12-20' };

  it('writes the dates last, in their stored text, and reads them back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { balanceChecks });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'balanceChecks']);
    expect(text).toContain(`"balanceChecks":${serializeBalanceChecks(balanceChecks)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.balanceChecks).toEqual(balanceChecks);
    expect(fullBackupExtraLabels(restored)).toEqual(['tanggal cek saldo']);
    expect(serializeFullBackup(ledger(), categories, {}, [], { balanceChecks: {} })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when the dates are damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [[], { bank: 'kemarin' }, { bank: 5 }]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, balanceChecks: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian tanggal cek saldo di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-187b: subscription marks in full backups', () => {
  // Sample data only.
  const subscriptionMarks = [{ walletId: 'bank', merchant: 'streaming contoh' }];

  it('writes the marks last, in their stored text, and reads them back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { subscriptionMarks });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'subscriptionMarks']);
    expect(text).toContain(`"subscriptionMarks":${serializeSubscriptionMarks(subscriptionMarks)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.subscriptionMarks).toEqual(subscriptionMarks);
    expect(fullBackupExtraLabels(restored)).toEqual(['tanda langganan']);
    expect(serializeFullBackup(ledger(), categories, {}, [], { subscriptionMarks: [] })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when the marks are damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [{}, [{ walletId: 'bank' }], [{ ...subscriptionMarks[0], extra: 1 }], [subscriptionMarks[0], subscriptionMarks[0]]]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, subscriptionMarks: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian tanda langganan di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-184b: value history in full backups', () => {
  // Sample data only.
  const valueHistory: ValueHistoryEntry[] = [{ currency: 'IDR', month: '2026-12', date: '2026-12-22', investments: 2000000, assets: 500000, portfolio: 120000, portfolioCost: 100000, debts: 300000 }];

  it('writes the history last, in its stored text, and reads it back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { valueHistory });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'valueHistory']);
    expect(text).toContain(`"valueHistory":${serializeValueHistory(valueHistory)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.valueHistory).toEqual(valueHistory);
    expect(fullBackupExtraLabels(restored)).toEqual(['riwayat nilai']);
    expect(serializeFullBackup(ledger(), categories, {}, [], { valueHistory: [] })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when the history is damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [{}, [{ currency: 'IDR' }], [{ ...valueHistory[0], extra: 1 }], [valueHistory[0], valueHistory[0]], [{ ...valueHistory[0], date: '2026-11-30' }], [{ ...valueHistory[0], debts: -1 }]]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, valueHistory: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian riwayat nilai di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-313: restoreExtrasSentence', () => {
  it('names up to three sections and counts a longer list with three examples', () => {
    expect(restoreExtrasSentence([])).toBe('');
    expect(restoreExtrasSentence(['kurs acuan', 'daftar utang'])).toBe('Kurs acuan dan daftar utang dari file juga menggantikan isian di browser ini.');
    expect(restoreExtrasSentence(['a', 'b', 'c', 'd', 'e'])).toBe('5 jenis isian lain dari file, misalnya a, b, dan c, juga menggantikan isian di browser ini.');
  });
});

describe('MW-324a: report exclusions in full backups', () => {
  // Sample ids only.
  const reportExclusions = ['laptop-contoh', 'tiket-contoh'];

  it('writes the list last, in its stored text, and reads it back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { reportExclusions });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'reportExclusions']);
    expect(text).toContain(`"reportExclusions":${serializeReportExclusions(reportExclusions)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.reportExclusions).toEqual(reportExclusions);
    expect(fullBackupExtraLabels(restored)).toEqual(['transaksi dikecualikan dari laporan']);
    expect(serializeFullBackup(ledger(), categories, {}, [], { reportExclusions: [] })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when the list is damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [{}, [1], ['laptop-contoh', 'laptop-contoh']]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, reportExclusions: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian transaksi dikecualikan dari laporan di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-327a: wallet groups in full backups', () => {
  // Sample wallet ids and group names only.
  const walletGroups = [{ walletId: 'bank-contoh', group: 'Indonesia' }, { walletId: 'kartu-contoh', group: 'Turki' }];

  it('writes the groups last, in their stored text, and reads them back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { walletGroups });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'walletGroups']);
    expect(text).toContain(`"walletGroups":${serializeWalletGroups(walletGroups)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.walletGroups).toEqual(walletGroups);
    expect(fullBackupExtraLabels(restored)).toEqual(['kelompok dompet']);
    expect(serializeFullBackup(ledger(), categories, {}, [], { walletGroups: [] })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when the groups are damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [{}, [{ walletId: 'bank-contoh' }], [{ walletId: 'bank-contoh', group: ' Indonesia' }]]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, walletGroups: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian kelompok dompet di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-332a: card installments in full backups', () => {
  // Sample transaction ids only.
  const cardInstallments = [{ entryId: 'tv-contoh', months: 6 }, { entryId: 'hp-contoh', months: 3 }];

  it('writes the plans last, in their stored text, and reads them back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { cardInstallments });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'cardInstallments']);
    expect(text).toContain(`"cardInstallments":${serializeCardInstallments(cardInstallments)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.cardInstallments).toEqual(cardInstallments);
    expect(fullBackupExtraLabels(restored)).toEqual(['cicilan kartu']);
    expect(serializeFullBackup(ledger(), categories, {}, [], { cardInstallments: [] })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when the plans are damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [{}, [{ entryId: 'tv-contoh' }], [{ entryId: 'tv-contoh', months: 1 }]]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, cardInstallments: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian cicilan kartu di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-333a: card limits, points and cashback in full backups', () => {
  // Sample wallet ids and amounts only.
  const cardExtras = [{ walletId: 'kartu-contoh', limit: 5_000_000_00, points: 1200, pointValue: 100 }, { walletId: 'kartu-dua', cashback: 25_000_00 }];

  it('writes the rows last, in their stored text, and reads them back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { cardExtras });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'cardExtras']);
    expect(text).toContain(`"cardExtras":${serializeCardExtras(cardExtras)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.cardExtras).toEqual(cardExtras);
    expect(fullBackupExtraLabels(restored)).toEqual(['limit dan poin kartu']);
    expect(serializeFullBackup(ledger(), categories, {}, [], { cardExtras: [] })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when the rows are damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [{}, [{ limit: 10 }], [{ walletId: 'kartu-contoh', limit: -1 }], [{ walletId: 'kartu-contoh', bonus: 1 }]]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, cardExtras: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian limit dan poin kartu di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-334a: wallet interest rates in full backups', () => {
  // Sample wallet ids and rates only.
  const walletInterest = [{ walletId: 'tabungan-contoh', rate: 450, tax: 1500 }, { walletId: 'deposito-contoh', rate: 4000, maturesOn: '2027-03-01' }];

  it('writes the rows last, in their stored text, and reads them back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { walletInterest });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'walletInterest']);
    expect(text).toContain(`"walletInterest":${serializeWalletInterest(walletInterest)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.walletInterest).toEqual(walletInterest);
    expect(fullBackupExtraLabels(restored)).toEqual(['bunga dompet']);
    expect(serializeFullBackup(ledger(), categories, {}, [], { walletInterest: [] })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when the rows are damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [{}, [{ rate: 10 }], [{ walletId: 'tabungan-contoh', rate: -1 }], [{ walletId: 'tabungan-contoh', rate: 1, bonus: 1 }], [{ walletId: 'tabungan-contoh', rate: 1, maturesOn: '2027-02-30' }]]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, walletInterest: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian bunga dompet di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-335a: semester costs in full backups', () => {
  // Sample names and amounts only.
  const semesterCosts = [{ id: 'buku-contoh', name: 'Buku contoh', currency: 'IDR' as const, amount: 600_000_00, dueOn: '2027-02-15', lastDueOn: '2026-09-15', category: 'Buku' }];

  it('writes the rows last, in their stored text, and reads them back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { semesterCosts });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'semesterCosts']);
    expect(text).toContain(`"semesterCosts":${serializeSemesterCosts(semesterCosts)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.semesterCosts).toEqual(semesterCosts);
    expect(fullBackupExtraLabels(restored)).toEqual(['biaya awal semester']);
    expect(serializeFullBackup(ledger(), categories, {}, [], { semesterCosts: [] })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when the rows are damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [{}, [{ id: 'a' }], [{ ...semesterCosts[0], amount: 0 }], [{ ...semesterCosts[0], bonus: 1 }], [{ ...semesterCosts[0], lastDueOn: '2027-03-01' }]]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, semesterCosts: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian biaya awal semester di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-339a: saved reports in full backups', () => {
  // Sample names only.
  const customReports = [
    { id: 'makan-bulanan', name: 'Makan per bulan', measure: 'expense' as const, group: 'month' as const, currency: 'IDR' as const, range: { last: 6 }, shape: 'bars' as const },
    { id: 'liburan', name: 'Liburan #bali', measure: 'net' as const, group: 'tag' as const, currency: 'IDR' as const, range: { from: '2027-01-20', to: '2027-02-05' }, shape: 'table' as const },
  ];

  it('writes the reports last, in their stored text, and reads them back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { customReports });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'customReports']);
    expect(text).toContain(`"customReports":${serializeCustomReports(customReports)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.customReports).toEqual(customReports);
    expect(fullBackupExtraLabels(restored)).toEqual(['laporan buatan sendiri']);
    expect(serializeFullBackup(ledger(), categories, {}, [], { customReports: [] })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when the reports are damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [{}, [{ id: 'a' }], [{ ...customReports[0], range: { last: 5 } }], [{ ...customReports[0], chart: 'pie' }], [{ ...customReports[1], range: { from: '2027-02-05', to: '2027-01-20' } }]]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, customReports: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian laporan buatan sendiri di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-341a: limits per tag or wallet in full backups', () => {
  // Sample names only.
  const scopeBudgets = [
    { id: 'tag-liburan', kind: 'tag' as const, target: 'liburan', currency: 'IDR' as const, limit: 50_000_000 },
    { id: 'dompet-tunai', kind: 'wallet' as const, target: 'tunai', currency: 'IDR' as const, limit: 20_000_000 },
  ];

  it('writes the limits last, in their stored text, and reads them back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { scopeBudgets });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'scopeBudgets']);
    expect(text).toContain(`"scopeBudgets":${serializeScopeBudgets(scopeBudgets)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.scopeBudgets).toEqual(scopeBudgets);
    expect(fullBackupExtraLabels(restored)).toEqual(['anggaran per tag atau dompet']);
    expect(serializeFullBackup(ledger(), categories, {}, [], { scopeBudgets: [] })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when the limits are damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [{}, [{ id: 'a' }], [{ ...scopeBudgets[0], limit: 0 }], [{ ...scopeBudgets[0], target: '#Liburan' }], [scopeBudgets[0], { ...scopeBudgets[0], id: 'dua' }]]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, scopeBudgets: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian anggaran per tag atau dompet di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-343a: locked months in full backups', () => {
  // Sample wallet only.
  const monthLocks = [{ id: 'kunci-okt', walletId: 'bank-contoh', month: '2026-10', lockedOn: '2026-11-03', closing: 125_000_000 }];

  it('writes the locks last, in their stored text, and reads them back', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { monthLocks });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'monthLocks']);
    expect(text).toContain(`"monthLocks":${serializeMonthLocks(monthLocks)}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.monthLocks).toEqual(monthLocks);
    expect(fullBackupExtraLabels(restored)).toEqual(['kunci bulan']);
    expect(serializeFullBackup(ledger(), categories, {}, [], { monthLocks: [] })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when the locks are damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [{}, [{ id: 'a' }], [{ ...monthLocks[0], month: '2026-13' }], [{ ...monthLocks[0], lockedOn: '2026-10-31' }], [monthLocks[0], { ...monthLocks[0], id: 'dua' }]]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, monthLocks: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian kunci bulan di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-344a: the first weekday in full backups', () => {
  it('writes a chosen first weekday last and reads it back; Senin writes nothing', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { weekStart: { first: 'sabtu' } });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'weekStart']);
    expect(text).toContain(`"weekStart":${serializeWeekStart({ first: 'sabtu' })}`);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.weekStart).toEqual({ first: 'sabtu' });
    expect(fullBackupExtraLabels(restored)).toEqual(['hari awal minggu']);
    expect(serializeFullBackup(ledger(), categories, {}, [], { weekStart: { first: 'senin' } })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when the choice is damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [[], {}, { first: 'jumat' }, { first: 'sabtu', extra: 1 }]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, weekStart: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian hari awal minggu di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-345a: receipt photos in full backups', () => {
  const photo = { id: 'foto-1', entryId: 'kopi', type: 'image/jpeg' as const, data: '/9j/AAAAAAAA', width: 900, height: 1200, addedOn: '2026-12-20' };
  it('writes the photos last and reads them back; no photos writes nothing', () => {
    const text = serializeFullBackup(ledger(), categories, {}, [], { weekStart: { first: 'sabtu' }, photos: [photo] });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'weekStart', 'photos']);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.photos).toEqual([photo]);
    expect(fullBackupExtraLabels(restored)).toEqual(['hari awal minggu', 'foto bukti']);
    expect(serializeFullBackup(ledger(), categories, {}, [], { photos: [] })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when a photo is damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [{}, [{ ...photo, type: 'image/gif' }], [{ ...photo, data: 'iVBORw0KGgoAAAAA' }]]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, photos: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian foto bukti di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});

describe('MW-348a: transaction places in full backups', () => {
  const place = { entryId: 'kopi', lat: -6.2, lon: 106.816666, accuracy: 12 };
  it('writes the places before the photos and reads them back; no places writes nothing', () => {
    const photo = { id: 'foto-1', entryId: 'kopi', type: 'image/jpeg' as const, data: '/9j/AAAAAAAA', width: 900, height: 1200, addedOn: '2026-12-20' };
    const text = serializeFullBackup(ledger(), categories, {}, [], { places: [place], photos: [photo] });
    expect(Object.keys(JSON.parse(text))).toEqual(['app', 'version', 'ledger', 'categorySettings', 'places', 'photos']);
    const restored = parseRestoreFile(text);
    if (restored.kind !== 'full') throw new Error('expected full backup');
    expect(restored.places).toEqual([place]);
    expect(fullBackupExtraLabels(restored)).toEqual(['lokasi transaksi', 'foto bukti']);
    expect(serializeFullBackup(ledger(), categories, {}, [], { places: [] })).toBe(serializeFullBackup(ledger(), categories));
  });

  it('refuses the whole file, in words, when a place is damaged', () => {
    const base = JSON.parse(serializeFullBackup(ledger(), categories));
    for (const bad of [{}, [{ entryId: 'kopi' }], [{ ...place, lat: 91 }], [{ ...place, lon: 1.1234567 }], [{ ...place, accuracy: -1 }], [place, place], [{ ...place, note: 'x' }]]) {
      let reason: unknown;
      try { parseRestoreFile(JSON.stringify({ ...base, places: bad })); } catch (error) { reason = error; }
      expect(restoreFailure(reason).message).toBe('Bagian lokasi transaksi di file cadangan ini rusak atau tidak dikenali, jadi file ini tidak dipulihkan. Isi browser tidak diubah.');
    }
  });
});
