import { describe, expect, it } from 'vitest';
import { UNCATEGORIZED, type CategorySettings } from './categorySettings';
import { decryptBackup, ENCRYPTED_BACKUP_APP, encryptBackup, isEncryptedBackup, MAX_ENCRYPTED_BACKUP_BYTES, PASSPHRASE_ITERATIONS, passphraseProblem, PassphraseRefusal, WRONG_PASSPHRASE } from './backupPassphrase';
import { parseRestoreFile, restoreFailure, RestoreRefusal, serializeFullBackup } from './fullBackup';
import { NewerVersionError } from './newerVersion';
import { MAX_RESTORE_BYTES, readLedgerEnvelope, type StoredData } from './storage';

// Synthetic data only. Tests use fewer rounds where the round count is not what is being tested.
const FAST = 100_000;
const settings: CategorySettings = { version: 1, keywordPackVersion: 5, names: [UNCATEGORIZED, 'Langganan pribadi'], rules: [] };
const ledger: StoredData = {
  app: 'uangku', version: 1, demo: false,
  state: { version: 1, wallets: [{ id: 'bank', name: 'Bank sintetis', kind: 'bank', currency: 'TRY', openingBalance: 5000 }],
    entries: [{ id: 'tx', date: '2026-10-16', type: 'expense', walletId: 'bank', amount: 250, category: 'Langganan pribadi', note: 'Ürün sintetis — çay' }] },
};
const plain = serializeFullBackup(ledger, settings, { TRY: { 'Langganan pribadi': 100 } });

describe('cadangan berfrasa sandi', () => {
  it('opens to the exact same full backup, which restores like the plain file', async () => {
    const sealed = await encryptBackup(plain, 'kuda-sintetis-77', FAST);
    expect(isEncryptedBackup(sealed)).toBe(true);
    expect(sealed).not.toContain('Bank sintetis');
    expect(sealed).not.toContain('Langganan');
    const opened = await decryptBackup(sealed, 'kuda-sintetis-77');
    expect(opened).toBe(plain);
    expect(parseRestoreFile(opened)).toEqual(parseRestoreFile(plain));
  });

  it('MW-174: carries the overall limit, reference rates and investment values unchanged', async () => {
    const extras = { totalBudgets: { TRY: 500000 }, referenceRates: { base: 'TRY' as const, rates: { IDR: '0.002' } }, investmentValues: { TRY: { value: 900000, returnBp: 300, asOf: '2026-12-03' } } };
    const full = serializeFullBackup(ledger, settings, {}, [], extras);
    const opened = await decryptBackup(await encryptBackup(full, 'kuda-sintetis-77', FAST), 'kuda-sintetis-77');
    expect(opened).toBe(full);
    expect(parseRestoreFile(opened)).toMatchObject(extras);
  });

  it('uses 600.000 PBKDF2 rounds and a fresh salt and IV for every file', async () => {
    const [a, b] = [JSON.parse(await encryptBackup(plain, 'kuda-sintetis-77')), JSON.parse(await encryptBackup(plain, 'kuda-sintetis-77', FAST))];
    expect(a).toMatchObject({ app: ENCRYPTED_BACKUP_APP, version: 1, kdf: 'PBKDF2-SHA-256', iterations: PASSPHRASE_ITERATIONS });
    expect(PASSPHRASE_ITERATIONS).toBe(600_000);
    expect(a.salt).not.toBe(b.salt);
    expect(a.iv).not.toBe(b.iv);
    expect(await decryptBackup(JSON.stringify(a), 'kuda-sintetis-77')).toBe(plain);
  });

  it('refuses a wrong passphrase with its own sentence and never returns text', async () => {
    const sealed = await encryptBackup(plain, 'kuda-sintetis-77', FAST);
    const attempt = decryptBackup(sealed, 'Kuda-sintetis-77');
    await expect(attempt).rejects.toBeInstanceOf(PassphraseRefusal);
    await expect(decryptBackup(sealed, 'Kuda-sintetis-77')).rejects.toThrow(WRONG_PASSPHRASE);
    // The refusal is shown as it is, like other restore refusals.
    const reason = await decryptBackup(sealed, 'salah-sekali').catch(error => error);
    expect(reason).toBeInstanceOf(RestoreRefusal);
    expect(restoreFailure(reason)).toEqual({ message: WRONG_PASSPHRASE, detail: '' });
  });

  it('refuses a changed ciphertext, a changed header, unknown fields, and out-of-range rounds', async () => {
    const sealed = JSON.parse(await encryptBackup(plain, 'kuda-sintetis-77', FAST));
    const flipped = sealed.data[5] === 'A' ? 'B' : 'A';
    const cases = [
      { ...sealed, data: sealed.data.slice(0, 5) + flipped + sealed.data.slice(6) },
      { ...sealed, iterations: FAST + 1 },
      { ...sealed, extra: true },
      { ...sealed, iterations: 1000 },
      { ...sealed, iterations: 1e9 },
      { ...sealed, salt: 'AAAA' },
      { ...sealed, iv: '***' },
      { ...sealed, kdf: 'scrypt' },
      { ...sealed, data: '' },
    ];
    for (const value of cases) await expect(decryptBackup(JSON.stringify(value), 'kuda-sintetis-77')).rejects.toBeInstanceOf(PassphraseRefusal);
    await expect(decryptBackup('{"app":', 'kuda-sintetis-77')).rejects.toBeInstanceOf(PassphraseRefusal);
  });

  it('says a file from a newer version is newer, not wrong', async () => {
    const sealed = JSON.parse(await encryptBackup(plain, 'kuda-sintetis-77', FAST));
    await expect(decryptBackup(JSON.stringify({ ...sealed, version: 2 }), 'kuda-sintetis-77')).rejects.toBeInstanceOf(NewerVersionError);
  });

  it('is refused by the restore parser, including the ledger reader that older versions use', async () => {
    const sealed = await encryptBackup(plain, 'kuda-sintetis-77', FAST);
    expect(() => parseRestoreFile(sealed)).toThrow(RestoreRefusal);
    // Before MW-108 the parser handed unknown apps to the ledger reader; it rejects the envelope.
    expect(() => readLedgerEnvelope(JSON.parse(sealed))).toThrow();
  });

  it('recognises only the envelope', () => {
    expect(isEncryptedBackup(plain)).toBe(false);
    expect(isEncryptedBackup(`{"note":"${ENCRYPTED_BACKUP_APP}"}`)).toBe(false);
    expect(isEncryptedBackup('bukan json')).toBe(false);
    expect(isEncryptedBackup(`  {"app":"${ENCRYPTED_BACKUP_APP}"}`)).toBe(true);
  });

  it('leaves room for the largest restorable backup', () => {
    expect(MAX_ENCRYPTED_BACKUP_BYTES).toBeGreaterThan(Math.ceil((MAX_RESTORE_BYTES + 16) / 3) * 4 + 200);
  });

  it('asks for a usable passphrase typed twice', () => {
    expect(passphraseProblem('pendek', 'pendek')).toMatch(/minimal 8/);
    expect(passphraseProblem(' kuda-sintetis', ' kuda-sintetis')).toMatch(/spasi/);
    expect(passphraseProblem('kuda-sintetis-77', 'kuda-sintetis-78')).toMatch(/belum sama/);
    expect(passphraseProblem('x'.repeat(1025), 'x'.repeat(1025))).toMatch(/maksimal/);
    expect(passphraseProblem('kuda sintetis 77', 'kuda sintetis 77')).toBeNull();
  });
});
