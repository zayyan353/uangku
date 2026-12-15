import { describe, expect, it } from 'vitest';
import { backupFileCheckCopy, checkBackupFile } from './backupFileCheck';
import { serializeFullBackup, UNREADABLE_RESTORE_FILE } from './fullBackup';
import { UNCATEGORIZED, type CategorySettings } from './categorySettings';
import { makeDemoData, serializeBackup, type StoredData } from './storage';
import type { Entry } from './finance';

const settings: CategorySettings = {
  version: 1, keywordPackVersion: 5, names: [UNCATEGORIZED, 'Kopi sintetis'],
  rules: [{ id: 'r1', keyword: 'KEDAI', category: 'Kopi sintetis', mode: 'auto' }],
};
function entry(id: string, date: string, amount = 1_000): Entry {
  return { id, date, type: 'expense', walletId: 'a', amount, category: UNCATEGORIZED, note: `Synthetic ${id}` };
}
function ledger(entries: Entry[]): StoredData {
  return { app: 'uangku', version: 1, demo: false, state: { version: 1, wallets: [{ id: 'a', name: 'Synthetic bank', kind: 'bank', currency: 'TRY', openingBalance: 0 }], entries } };
}
const three = [entry('e1', '2026-10-01'), entry('e2', '2026-10-02'), entry('e3', '2026-10-03')];
const base = (browser: StoredData | null, categories = settings) => ({ browser, fullBackup: browser && !browser.demo ? serializeFullBackup(browser, categories) : null });

describe('checkBackupFile', () => {
  it('reports a full backup of exactly what is stored as identical', () => {
    const browser = ledger(three), before = JSON.stringify(browser);
    const check = checkBackupFile(serializeFullBackup(browser, settings), base(browser));
    expect(check).toMatchObject({ readable: true, kind: 'full', wallets: 1, entries: 3, categories: 2, rules: 1, match: 'identical', onlyInFile: 0 });
    expect(backupFileCheckCopy(check)).toEqual({
      heading: 'File ini terbaca dan bisa dipakai untuk memulihkan.', warning: false,
      lines: ['Cadangan lengkap: 1 dompet, 3 transaksi, 2 kategori, dan 1 aturan.', 'Isinya sama persis dengan catatan dan pengaturan yang tersimpan di browser ini sekarang.'],
    });
    expect(JSON.stringify(browser)).toBe(before);
  });

  it('MW-174: names the extra sections and compares them too', () => {
    const browser = ledger(three);
    const extras = { totalBudgets: { TRY: 500000 }, referenceRates: { base: 'TRY' as const, rates: { IDR: '0.002' } }, investmentValues: { TRY: { value: 900000, returnBp: 300, asOf: '2026-12-03' } } };
    const file = serializeFullBackup(browser, settings, {}, [], extras);
    const check = checkBackupFile(file, { browser, fullBackup: file });
    expect(check).toMatchObject({ readable: true, match: 'identical', extras: ['batas seluruh pengeluaran', 'kurs acuan', 'nilai investasi'] });
    expect(backupFileCheckCopy(check).lines[0]).toBe('Cadangan lengkap: 1 dompet, 3 transaksi, 2 kategori, dan 1 aturan. Juga berisi batas seluruh pengeluaran, kurs acuan, dan nilai investasi.');
    // The browser holds another investment value: the file is no longer what a backup made now would hold.
    const now = serializeFullBackup(browser, settings, {}, [], { ...extras, investmentValues: { TRY: { value: 1, returnBp: 300, asOf: '2026-12-03' } } });
    expect(checkBackupFile(file, { browser, fullBackup: now })).toMatchObject({ match: 'different' });
    expect(checkBackupFile(serializeFullBackup(browser, settings, {}, [], { referenceRates: extras.referenceRates }), base(browser))).toMatchObject({ match: 'different', extras: ['kurs acuan'] });
    expect(checkBackupFile(serializeFullBackup(browser, settings), base(browser))).toMatchObject({ match: 'identical', extras: [] });
  });

  it('MW-178c: names the debt list and compares it too', () => {
    const browser = ledger(three);
    const debts = [{ id: 'd1', name: 'Paylater sintetis', currency: 'TRY' as const, installment: 500, total: 6, paid: 2, dueDay: 20, firstMonth: '2026-10' }];
    const file = serializeFullBackup(browser, settings, {}, [], { debts });
    const check = checkBackupFile(file, { browser, fullBackup: file });
    expect(check).toMatchObject({ readable: true, match: 'identical', extras: ['daftar utang'] });
    expect(backupFileCheckCopy(check).lines[0]).toBe('Cadangan lengkap: 1 dompet, 3 transaksi, 2 kategori, dan 1 aturan. Juga berisi daftar utang.');
    // One more installment marked paid in the browser: the file no longer matches a backup made now.
    const now = serializeFullBackup(browser, settings, {}, [], { debts: [{ ...debts[0], paid: 3 }] });
    expect(checkBackupFile(file, { browser, fullBackup: now })).toMatchObject({ match: 'different' });
  });

  it('is not misled by formatting: the same content with other whitespace is still identical', () => {
    const browser = ledger(three);
    const pretty = JSON.stringify(JSON.parse(serializeFullBackup(browser, settings)), null, 2);
    expect(checkBackupFile(pretty, base(browser))).toMatchObject({ readable: true, match: 'identical' });
  });

  it('counts records the browser gained after the file was made, and warns', () => {
    const browser = ledger(three);
    const check = checkBackupFile(serializeFullBackup(ledger(three.slice(0, 1)), settings), base(browser));
    expect(check).toMatchObject({ readable: true, match: 'different', onlyInFile: 0, comparison: { onlyInBrowser: 2, browserCount: 3, fileCount: 1 } });
    const copy = backupFileCheckCopy(check);
    expect(copy.warning).toBe(true);
    expect(copy.lines.at(-1)).toBe('2 catatan di browser ini tidak ada di file. Buat cadangan baru supaya ikut tersimpan.');
  });

  it('counts records only the file has, without a warning', () => {
    const check = checkBackupFile(serializeFullBackup(ledger(three), settings), base(ledger(three.slice(0, 2))));
    expect(check).toMatchObject({ readable: true, match: 'different', onlyInFile: 1, comparison: { onlyInBrowser: 0 } });
    const copy = backupFileCheckCopy(check);
    expect(copy.warning).toBe(false);
    expect(copy.lines.at(-1)).toBe('1 transaksi di file tidak ada di browser ini.');
  });

  it('says so when the same records are present but one was edited', () => {
    const edited = ledger([three[0], { ...three[1], amount: 9_999 }, three[2]]);
    const copy = backupFileCheckCopy(checkBackupFile(serializeFullBackup(ledger(three), settings), base(edited)));
    expect(copy.warning).toBe(true);
    expect(copy.lines.at(-1)).toMatch(/^Transaksi yang sama ada di kedua sisi, tetapi isinya tidak sama persis: .*atau pengaturannya berbeda\./);
  });

  it('notices settings that changed while the ledger did not', () => {
    const browser = ledger(three);
    const check = checkBackupFile(serializeFullBackup(browser, settings), base(browser, { ...settings, names: [...settings.names, 'Baru'] }));
    expect(check).toMatchObject({ readable: true, match: 'different', onlyInFile: 0, comparison: { onlyInBrowser: 0 } });
  });

  it('reads a ledger-only backup and compares only wallets and transactions', () => {
    const browser = ledger(three);
    const check = checkBackupFile(serializeBackup(browser), base(browser));
    expect(check).toMatchObject({ readable: true, kind: 'ledger', match: 'identical', categories: 0, rules: 0 });
    expect(backupFileCheckCopy(check).lines).toEqual([
      'Cadangan transaksi saja: 1 dompet dan 3 transaksi. Pengaturan kategori tidak ada di file ini.',
      'Dompet dan transaksinya sama persis dengan yang tersimpan di browser ini sekarang.',
    ]);
    expect(checkBackupFile(serializeBackup(ledger(three.slice(1))), base(browser))).toMatchObject({ readable: true, match: 'different', comparison: { onlyInBrowser: 1 } });
  });

  it('refuses what the restore would refuse, with the same wording and the parser text as detail', () => {
    for (const text of ['bukan json', '{"app":"lain"}', '']) {
      const check = checkBackupFile(text, base(ledger(three)));
      expect(check.readable).toBe(false);
      expect(backupFileCheckCopy(check)).toEqual({ heading: 'File ini tidak lolos uji.', warning: true, lines: [UNREADABLE_RESTORE_FILE] });
    }
    const truncated = serializeFullBackup(ledger(three), settings).slice(0, -20);
    expect(checkBackupFile(truncated, base(ledger(three)))).toMatchObject({ readable: false, message: UNREADABLE_RESTORE_FILE });
    const newer = serializeFullBackup(ledger(three), settings).replace('"version":1', '"version":2');
    const refused = checkBackupFile(newer, base(ledger(three)));
    expect(refused.readable).toBe(false);
    expect(refused.readable ? '' : refused.message).not.toBe(UNREADABLE_RESTORE_FILE);
  });

  it('does not compare with sample data or with stored data that cannot be read', () => {
    const file = serializeFullBackup(ledger(three), settings);
    const demo = checkBackupFile(file, base(makeDemoData()));
    expect(demo).toMatchObject({ readable: true, match: 'unknown', onlyInFile: 0, comparison: { browser: 'demo' } });
    expect(backupFileCheckCopy(demo).lines[1]).toMatch(/^Di browser ini hanya ada data contoh\. Di file: 3 transaksi/);
    const unreadable = checkBackupFile(file, base(null));
    expect(unreadable).toMatchObject({ readable: true, match: 'unknown', comparison: { browser: 'unreadable' } });
    expect(backupFileCheckCopy(unreadable)).toMatchObject({
      warning: false,
      lines: [expect.any(String), 'Catatan yang tersimpan di browser ini tidak dapat dibaca, jadi tidak bisa dibandingkan dengan file.'],
    });
  });

  it('does not call a file identical when no backup of the stored records could be made', () => {
    const browser = ledger(three);
    for (const file of [serializeBackup(browser), serializeFullBackup(browser, settings)]) {
      const check = checkBackupFile(file, { browser, fullBackup: null });
      expect(check).toMatchObject({ readable: true, match: 'unknown', onlyInFile: 0, comparison: { onlyInBrowser: 0, browserCount: 3 } });
      expect(backupFileCheckCopy(check).lines.at(-1)).toBe('Tidak ada catatan yang hanya ada di browser ini. Perubahan pada catatan yang sama tidak dibandingkan.');
    }
  });

  it('does not promise a restore the browser would refuse: full backup over settings from a newer version', () => {
    const browser = ledger(three);
    const full = checkBackupFile(serializeFullBackup(browser, settings), { browser, fullBackup: null, settingsNewer: true });
    expect(full).toMatchObject({ readable: true, refusedHere: true });
    const copy = backupFileCheckCopy(full);
    expect(copy.heading).toBe('File ini terbaca, tetapi belum bisa dipulihkan di browser ini.');
    expect(copy.warning).toBe(true);
    expect(copy.lines.at(-1)).toMatch(/^Pengaturan kategori di browser ini dibuat oleh Uangku versi lebih baru/);
    // A ledger-only file leaves the settings alone, so the restore takes it.
    const ledgerOnly = checkBackupFile(serializeBackup(browser), { browser, fullBackup: null, settingsNewer: true });
    expect(ledgerOnly).toMatchObject({ readable: true, refusedHere: false });
    expect(backupFileCheckCopy(ledgerOnly).heading).toBe('File ini terbaca dan bisa dipakai untuk memulihkan.');
  });

  it('states the plain fact when the browser has no transactions yet', () => {
    const copy = backupFileCheckCopy(checkBackupFile(serializeFullBackup(ledger(three), settings), base(ledger([]))));
    expect(copy.warning).toBe(false);
    expect(copy.lines.slice(1)).toEqual([
      expect.stringMatching(/^Di browser ini belum ada transaksi\. Di file: 3 transaksi/),
      'Isi file tidak sama persis dengan yang tersimpan di browser ini sekarang.',
    ]);
  });
});
