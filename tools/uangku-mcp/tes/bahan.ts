// Cadangan sintetis untuk tes. Semua nama, nominal, dan deskripsi di sini karangan.

import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defaultCategorySettings } from '../../../src/lib/categorySettings';
import { serializeFullBackup } from '../../../src/lib/fullBackup';
import type { BudgetMap } from '../../../src/lib/budgets';
import type { StoredData } from '../../../src/lib/storage';

export const HARI_INI = '2026-11-20';
export const NAMA_TERBARU = 'uangku-lengkap-2026-11-20-0915.json';

/** IDR dan TRY sama-sama dua desimal: 15_000_000 berarti Rp 150.000. */
export function bukuSintetis(): StoredData {
  return {
    app: 'uangku', version: 1, demo: false,
    state: {
      version: 1,
      wallets: [
        { id: 'bca', name: 'BCA sintetis', kind: 'bank', currency: 'IDR', openingBalance: 100_000_000 },
        { id: 'gopay', name: 'GoPay sintetis', kind: 'ewallet', currency: 'IDR', openingBalance: 0 },
        { id: 'ziraat', name: 'Ziraat sintetis', kind: 'bank', currency: 'TRY', openingBalance: 100_000 },
      ],
      entries: [
        { id: 'e1', date: '2026-11-01', type: 'income', walletId: 'bca', amount: 500_000_000, category: 'Gaji', note: 'Gaji sintetis' },
        { id: 'e2', date: '2026-11-03', type: 'expense', walletId: 'bca', amount: 15_000_000, category: 'Makan & minum', note: 'Warung contoh' },
        { id: 'e3', date: '2026-11-05', type: 'expense', walletId: 'gopay', amount: 5_000_000, category: 'Transportasi', note: 'Ojek contoh' },
        { id: 'e4', date: '2026-11-07', type: 'expense', walletId: 'bca', amount: 3_500_000, category: 'Belum dikategorikan', note: 'Belanja kecil' },
        { id: 'e5', date: '2026-11-10', type: 'transfer', walletId: 'bca', amount: 20_000_000, toWalletId: 'gopay', toAmount: 20_000_000, fee: 250_000, category: '', note: 'Isi saldo contoh' },
        { id: 'e6', date: '2026-10-12', type: 'expense', walletId: 'bca', amount: 10_000_000, category: 'Makan & minum', note: 'Warung bulan lalu' },
        { id: 'e7', date: '2026-11-08', type: 'expense', walletId: 'ziraat', amount: 25_000, category: 'Makan & minum', note: 'Kantin contoh' },
        // Sesudah HARI_INI: belum masuk saldo maupun laporan.
        { id: 'e8', date: '2026-11-25', type: 'expense', walletId: 'bca', amount: 1_000_000, category: 'Belanja', note: 'Rencana belanja' },
      ],
    },
  };
}

export const ANGGARAN: BudgetMap = { IDR: { 'Makan & minum': 10_000_000, Hiburan: 5_000_000 } };

/** Buku dengan mutasi bank tertaut dan dompet yang diarsipkan (format tersimpan versi 2). */
export function bukuBank(): StoredData {
  const fingerprint = 'ziraat:0000000000000001';
  return {
    app: 'uangku', version: 1, demo: false,
    state: {
      version: 1,
      wallets: [{ id: 'bank', name: 'Bank sintetis', kind: 'bank', currency: 'TRY', openingBalance: 5000 }],
      entries: [{ id: 'tx', date: '2026-10-16', type: 'expense', walletId: 'bank', amount: 250, category: 'Belanja manual', note: 'Ürün sintetis', sourceKey: fingerprint }],
    },
    metadata: {
      policy: 'unverified-unless-linked',
      facts: [{ id: 'fact', walletId: 'bank', currency: 'TRY', postedOn: '2026-10-16', signedAmount: -250, balanceAfter: 4750,
        description: 'Mutasi asli sintetis', fingerprintVersion: 'ziraat-v1', fingerprint, reference: '000000009' }],
      links: [{ entryId: 'tx', source: 'fact' }],
      statements: [{ id: 'statement', walletId: 'bank', currency: 'TRY', periodStart: '2026-10-16', periodEnd: '2026-10-16',
        openingBalance: 5000, closingBalance: 4750, rowIds: ['fact'] }],
      annotations: [{ sourceId: 'fact', category: 'Belanja manual', note: 'Ürün sintetis', confirmedType: 'expense' }],
      walletArchives: [{ walletId: 'bank', at: '2026-10-30T12:00:00.000Z' }],
    },
  };
}

export const teksCadangan = (buku: StoredData = bukuSintetis(), anggaran: BudgetMap = ANGGARAN): string =>
  serializeFullBackup(buku, defaultCategorySettings(), anggaran);

/** Folder sementara berisi file-file yang diberikan; isi bawaan: satu cadangan sintetis terbaru. */
export async function folderCadangan(file: Record<string, string> = { [NAMA_TERBARU]: teksCadangan() }): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'uangku-mcp-tes-'));
  for (const [nama, isi] of Object.entries(file)) await writeFile(join(folder, nama), isi);
  return folder;
}
