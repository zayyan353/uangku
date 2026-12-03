/**
 * "Uji file cadangan" (MW-105d): reads a backup file the user already saved, validates it with the
 * restore parser, and compares it with the records in this browser. Reads only; nothing is stored.
 *
 * Limits: the result is about the one file that was chosen, at the moment it was chosen. Whether a
 * record both sides hold was edited is only known through the exact comparison of the whole content.
 */
import { fullBackupExtraLabels, listWords, parseRestoreFile, restoreFailure, serializeFullBackup } from './fullBackup';
import { compareRestore, restoreComparisonCopy, type RestoreComparison } from './restoreComparison';
import { serializeBackup, type StoredData } from './storage';

export type BackupFileCheck =
  | { readable: false; message: string; detail: string }
  | {
    readable: true;
    kind: 'full' | 'ledger';
    wallets: number;
    entries: number;
    /** Category names and rules in the file; zero for a ledger-only backup, which has no settings. */
    categories: number;
    rules: number;
    /** MW-174: the extra sections the file holds (overall limit, reference rates, investment values); empty for none. */
    extras: string[];
    /**
     * `identical`: the file's content equals what a backup made now would hold (for a ledger-only
     * file: its wallets and transactions). `unknown`: there is nothing of the user's to compare with.
     */
    match: 'identical' | 'different' | 'unknown';
    comparison: RestoreComparison;
    /** File entries with no counterpart in the browser; counted only against the user's own records. */
    onlyInFile: number;
    /** The restore would refuse this readable file here: it is a full backup and the stored settings are from a newer version. */
    refusedHere: boolean;
  };

export interface BackupCheckBase {
  /** The stored records as the app holds them; null when the stored data cannot be read. */
  browser: StoredData | null;
  /** Text of a full backup made now through the controller; null when none can be made. */
  fullBackup: string | null;
  /** The category settings stored here were written by a newer version; the restore refuses a full backup then. */
  settingsNewer?: boolean;
}

function sameContent(file: ReturnType<typeof parseRestoreFile>, base: BackupCheckBase): 'identical' | 'different' | 'unknown' {
  // Only a full backup the controller just made proves that the records held here are the stored ones.
  if (!base.browser || base.browser.demo || base.fullBackup === null) return 'unknown';
  try {
    if (file.kind === 'ledger') return serializeBackup(file.ledger) === serializeBackup(base.browser) ? 'identical' : 'different';
    return serializeFullBackup(file.ledger, file.categorySettings, file.budgets ?? {}, file.templates ?? [], file) === base.fullBackup ? 'identical' : 'different';
  } catch {
    return 'unknown';
  }
}

/** Never throws: a file the restore would refuse comes back as `readable: false` with the same wording. */
export function checkBackupFile(text: string, base: BackupCheckBase): BackupFileCheck {
  let file: ReturnType<typeof parseRestoreFile>;
  try { file = parseRestoreFile(text); } catch (reason) { return { readable: false, ...restoreFailure(reason) }; }
  const match = sameContent(file, base);
  const comparison = compareRestore(base.browser, file.ledger);
  // The same presence rule, read the other way round. The file is never treated as sample data.
  const onlyInFile = base.browser && comparison.browser === 'own' && comparison.browserCount > 0 && match !== 'identical'
    ? compareRestore({ ...file.ledger, demo: false }, base.browser).onlyInBrowser : 0;
  return {
    readable: true, kind: file.kind, wallets: file.ledger.state.wallets.length, entries: file.ledger.state.entries.length,
    categories: file.kind === 'full' ? file.categorySettings.names.length : 0, rules: file.kind === 'full' ? file.categorySettings.rules.length : 0,
    extras: file.kind === 'full' ? fullBackupExtraLabels(file) : [],
    match, comparison, onlyInFile, refusedHere: file.kind === 'full' && base.settingsNewer === true,
  };
}

/** Sentences for the result window. `warning` is set when the file is unusable or lacks something the browser has. */
export function backupFileCheckCopy(check: BackupFileCheck): { heading: string; warning: boolean; lines: string[] } {
  if (!check.readable) return { heading: 'File ini tidak lolos uji.', warning: true, lines: [check.message] };
  const { kind, wallets, entries, categories, rules, extras, match, comparison, onlyInFile } = check;
  const lines = [kind === 'full'
    ? `Cadangan lengkap: ${wallets} dompet, ${entries} transaksi, ${categories} kategori, dan ${rules} aturan.${extras.length ? ` Juga berisi ${listWords(extras)}.` : ''}`
    : `Cadangan transaksi saja: ${wallets} dompet dan ${entries} transaksi. Pengaturan kategori tidak ada di file ini.`];
  let warning = false;
  if (comparison.browser === 'unreadable') {
    lines.push('Catatan yang tersimpan di browser ini tidak dapat dibaca, jadi tidak bisa dibandingkan dengan file.');
  } else if (match === 'identical') {
    lines.push(kind === 'full'
      ? 'Isinya sama persis dengan catatan dan pengaturan yang tersimpan di browser ini sekarang.'
      : 'Dompet dan transaksinya sama persis dengan yang tersimpan di browser ini sekarang.');
  } else {
    const copy = restoreComparisonCopy(comparison);
    lines.push(copy.counts);
    if (comparison.onlyInBrowser) {
      warning = true;
      lines.push(`${copy.difference} Buat cadangan baru supaya ikut tersimpan.`);
    }
    if (onlyInFile) lines.push(`${onlyInFile} transaksi di file tidak ada di browser ini.`);
    if (!comparison.onlyInBrowser && !onlyInFile && comparison.browserCount) {
      if (match === 'different') {
        warning = true;
        lines.push(`Transaksi yang sama ada di kedua sisi, tetapi isinya tidak sama persis: ada yang diubah sesudah file dibuat${kind === 'full' ? ', atau pengaturannya berbeda' : ''}. Buat cadangan baru bila perubahan itu perlu ikut tersimpan.`);
      } else lines.push(copy.difference);
    } else if (!comparison.browserCount && match === 'different') {
      lines.push('Isi file tidak sama persis dengan yang tersimpan di browser ini sekarang.');
    }
  }
  if (check.refusedHere) {
    lines.push('Pengaturan kategori di browser ini dibuat oleh Uangku versi lebih baru, jadi cadangan lengkap belum bisa dipulihkan di sini. Muat ulang halaman dulu.');
    return { heading: 'File ini terbaca, tetapi belum bisa dipulihkan di browser ini.', warning: true, lines };
  }
  return { heading: 'File ini terbaca dan bisa dipakai untuk memulihkan.', warning, lines };
}
