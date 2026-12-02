import type { EntryType } from './finance';

/** Indonesian label for each entry type, shared by the table, detail modal and CSV export. */
export const typeLabels: Record<EntryType, string> = { expense: 'Pengeluaran', income: 'Pemasukan', transfer: 'Transfer', movement: 'Perpindahan dana', adjustment: 'Penyesuaian', unreviewed: 'Perlu dicek' };

/**
 * One line under the type tabs of the entry form; "Perpindahan dana" and "Transfer" are otherwise easy to mix up.
 * Money to or from other people is income/expense (decision of 13 Nov 2026, applied to the form by MW-92), so the
 * movement example names the user's own accounts only.
 */
export const typeHints: Record<Exclude<EntryType, 'unreviewed'>, string> = {
  expense: 'Uang keluar untuk belanja atau tagihan.',
  income: 'Uang masuk sebagai penghasilan, mis. gaji atau kiriman.',
  movement: 'Uang masuk atau keluar rekening yang bukan belanja maupun penghasilan, mis. isi saldo e-wallet atau pindah ke rekeningmu sendiri yang tidak dicatat di sini.',
  transfer: 'Pindah uang antara dua dompetmu sendiri. Jumlah seluruh uangmu tidak berubah.',
  adjustment: 'Cocokkan catatan dengan saldo yang sebenarnya ada hari ini.',
};
