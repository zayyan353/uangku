/**
 * MW-372: the rows of “Rencana” in the new look. Every card of the old Ringkasan that is not on “Hari ini” has one, and
 * opens on a page of its own at `#/rencana/<id>`. The order is the order on screen. An id is part of an address people
 * may have saved, so it is not renamed.
 */
export type PlanGroup = 'bulan' | 'panjang' | 'laporan' | 'dompet' | 'transaksi' | 'lain';

export const PLAN_GROUPS: readonly { id: PlanGroup; label: string }[] = [
  { id: 'bulan', label: 'Bulan ini' }, { id: 'panjang', label: 'Jangka panjang' }, { id: 'laporan', label: 'Laporan' },
  // MW-377: these are listed on “Dompet”, and their pages lead back there.
  { id: 'dompet', label: 'Lainnya' },
];

const ROWS = [
  { id: 'anggaran', group: 'bulan', label: 'Anggaran', month: true, always: true },
  { id: 'aman', group: 'bulan', label: 'Aman dibelanjakan', always: true },
  { id: 'rutin', group: 'bulan', label: 'Tagihan rutin', always: true },
  { id: 'anggaran-mingguan', group: 'bulan', label: 'Anggaran mingguan', own: true },
  { id: 'anggaran-tag', group: 'bulan', label: 'Anggaran per tag atau dompet', own: true },
  { id: 'kebutuhan', group: 'bulan', label: 'Kebutuhan dan keinginan', month: true },
  { id: 'target-hemat', group: 'bulan', label: 'Target hemat', own: true },
  { id: 'pantau-tempat', group: 'bulan', label: 'Pantau tempat belanja', own: true, everyCurrency: true },
  { id: 'tanpa-jajan', group: 'bulan', label: 'Hari tanpa jajan', own: true },
  { id: 'kartu-kredit', group: 'bulan', label: 'Kartu kredit', own: true, everyCurrency: true },
  { id: 'jatuh-tempo', group: 'bulan', label: 'Jatuh tempo ke kalender', own: true, everyCurrency: true },
  { id: 'gajian', group: 'bulan', label: 'Periode gajian', own: true },
  { id: 'pembagi-gaji', group: 'bulan', label: 'Pembagi gaji' },
  { id: 'tabungan', group: 'panjang', label: 'Target tabungan', own: true, everyCurrency: true },
  { id: 'dana-darurat', group: 'panjang', label: 'Dana darurat', own: true },
  { id: 'utang', group: 'panjang', label: 'Utang dan cicilan', own: true, everyCurrency: true },
  { id: 'patungan', group: 'panjang', label: 'Patungan', own: true, everyCurrency: true },
  { id: 'semester', group: 'panjang', label: 'Biaya semester', own: true, everyCurrency: true },
  { id: 'acara', group: 'panjang', label: 'Acara dan trip', own: true, everyCurrency: true },
  { id: 'kebebasan', group: 'panjang', label: 'Kebebasan finansial' },
  { id: 'aturan-nabung', group: 'panjang', label: 'Aturan nabung', own: true, everyCurrency: true },
  { id: 'tantangan-52', group: 'panjang', label: 'Tantangan 52 minggu', own: true, everyCurrency: true },
  { id: 'pembulatan', group: 'panjang', label: 'Nabung dari pembulatan' },
  { id: 'arus', group: 'laporan', label: 'Uang masuk dan keluar', month: true, always: true },
  { id: 'rekap-bulanan', group: 'laporan', label: 'Rekap bulanan', always: true },
  { id: 'rekap-mingguan', group: 'laporan', label: 'Rekap mingguan', always: true },
  { id: 'rekap-tahunan', group: 'laporan', label: 'Rekap tahunan' },
  { id: 'tren', group: 'laporan', label: 'Tren per bulan', always: true },
  { id: 'kalender', group: 'laporan', label: 'Kalender setahun', always: true },
  { id: 'rasio-tabungan', group: 'laporan', label: 'Rasio tabungan', always: true },
  { id: 'tempat-teratas', group: 'laporan', label: 'Tempat belanja teratas' },
  { id: 'tempat-sering', group: 'laporan', label: 'Tempat yang sering didatangi', own: true, everyCurrency: true },
  { id: 'pemasukan', group: 'laporan', label: 'Pemasukan per sumber' },
  { id: 'perkiraan-saldo', group: 'laporan', label: 'Perkiraan saldo akhir bulan', always: true },
  { id: 'perkiraan-pemasukan', group: 'laporan', label: 'Perkiraan pemasukan' },
  { id: 'umur-uang', group: 'laporan', label: 'Umur uang' },
  { id: 'biaya-harian', group: 'laporan', label: 'Biaya hidup per hari', always: true },
  { id: 'gak-biasa', group: 'laporan', label: 'Pengeluaran gak biasa', always: true },
  { id: 'inflasi', group: 'laporan', label: 'Inflasi pribadi', own: true },
  { id: 'refleksi', group: 'laporan', label: 'Refleksi bulanan', month: true, own: true },
  { id: 'harga-per-pakai', group: 'laporan', label: 'Harga per pakai', own: true, everyCurrency: true },
  { id: 'jam-kerja', group: 'laporan', label: 'Harga dalam jam kerja', own: true, everyCurrency: true },
  { id: 'laporan-sendiri', group: 'laporan', label: 'Laporan buatan sendiri', own: true },
  { id: 'semua-mata-uang', group: 'dompet', label: 'Semua mata uang', always: true, everyCurrency: true },
  { id: 'kekayaan', group: 'dompet', label: 'Kekayaan bersih', own: true, always: true, everyCurrency: true },
  { id: 'grafik-saldo', group: 'dompet', label: 'Grafik saldo per dompet', always: true },
  { id: 'portofolio', group: 'dompet', label: 'Portofolio', own: true, everyCurrency: true },
  { id: 'bunga', group: 'dompet', label: 'Bunga dan deposito', own: true, everyCurrency: true },
  { id: 'saldo-minimum', group: 'dompet', label: 'Saldo minimum dompet', own: true, everyCurrency: true },
  { id: 'kunci-bulan', group: 'dompet', label: 'Kunci bulan', own: true, everyCurrency: true },
  // MW-378: opened from “Lainnya” on “Transaksi”, so it has no row in a list.
  { id: 'ikon-kategori', group: 'transaksi', label: 'Ikon kategori', everyCurrency: true },
  // MW-390: the page behind the last row of “Rencana”, and the one of “Dompet”.
  { id: 'lain', group: 'lain', label: 'Fitur lain' },
  { id: 'lain-dompet', group: 'lain', label: 'Fitur lain' },
] as const satisfies readonly { id: string; group: PlanGroup; label: string; month?: boolean; own?: boolean; always?: boolean; everyCurrency?: boolean }[];

export type PlanId = typeof ROWS[number]['id'];
export interface PlanRow {
  id: PlanId; group: PlanGroup; label: string;
  /** Reads the month picked on screen, so its page has the month control. */
  month?: boolean;
  /** Needs the owner's own data, so it is left out while the sample is shown. */
  own?: boolean;
  /** MW-376: works without being set up and is of use to everyone, so it is never moved to “Fitur lain”. */
  always?: boolean;
  /** MW-394: shows every currency at once, or asks for one in its form, so its page has no currency to pick. */
  everyCurrency?: boolean;
}
export const PLAN_ROWS: readonly PlanRow[] = ROWS;

export function planRow(id: string): PlanRow | undefined {
  return PLAN_ROWS.find(row => row.id === id);
}

/** The page of the menu a row belongs to. */
export function planHome(row: PlanRow): 'overview' | 'wallets' | 'transactions' {
  return row.group === 'dompet' || row.id === 'lain-dompet' ? 'wallets' : row.group === 'transaksi' ? 'transactions' : 'overview';
}

/** The rows the owner never set up: they wait on “Fitur lain” until they are. */
export function othersOf(rows: readonly PlanRow[], used: ReadonlySet<PlanId>): PlanRow[] {
  return rows.filter(row => !row.always && row.group !== 'transaksi' && row.group !== 'lain' && !used.has(row.id));
}
