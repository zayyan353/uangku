// Jawaban keempat alat, dihitung dari cadangan yang sudah dibaca.
// Semua angka memakai fungsi yang sama dengan aplikasi, jadi hasilnya sama dengan
// yang terlihat di Ringkasan dan Riwayat. Tidak ada yang ditulis ke mana pun.

import type { RestoreFile } from '../../../src/lib/fullBackup';
import { currentCurrencyBalances, formatMoney, walletBalanceAt, type Currency, type Entry, type Wallet } from '../../../src/lib/finance';
import { buildCashflowReport } from '../../../src/lib/cashflowReport';
import { categoryBudgetRows } from '../../../src/lib/budgets';
import { activeAccountState } from '../../../src/lib/cashScope';
import { createHistoryIndex, historyPostingInfo, queryHistory } from '../../../src/lib/historyView';
import { indexBankWording } from '../../../src/lib/bankWording';
import { typeLabels } from '../../../src/lib/entryTypeLabels';
import { priorMonth } from '../../../src/lib/monthOptions';

/** Permintaan yang tidak bisa dijawab; teksnya ditampilkan apa adanya. */
export class GalatPermintaan extends Error {}

const BULAN = /^\d{4}-(0[1-9]|1[0-2])$/;
const TANGGAL = /^\d{4}-\d{2}-\d{2}$/;
const JENIS_DOMPET: Record<Wallet['kind'], string> = { bank: 'bank', ewallet: 'e-wallet', cash: 'tunai' };
export const JENIS_TRANSAKSI = {
  pengeluaran: 'expense', pemasukan: 'income', transfer: 'transfer', perpindahan_dana: 'movement',
  penyesuaian: 'adjustment', perlu_dicek: 'pending',
} as const;
export type JenisTransaksi = keyof typeof JENIS_TRANSAKSI;
export const BATAS_BAWAAN = 20, BATAS_MAKSIMUM = 100, BULAN_MAKSIMUM = 24;

// Pemisah ribuan dan simbol dari Intl memakai spasi tak-putus; spasi biasa lebih aman dibaca ulang.
const uang = (minor: number, currency: Currency): string => formatMoney(minor, currency).replace(/[\u00a0\u202f]/g, ' ');
const sama = (a: string, b: string): boolean => a.trim().toLocaleLowerCase('id-ID') === b.trim().toLocaleLowerCase('id-ID');

function bulanValid(bulan: string, nama: string): string {
  if (!BULAN.test(bulan)) throw new GalatPermintaan(`${nama} harus berbentuk TTTT-BB, mis. 2026-11.`);
  return bulan;
}

function mataUangRekening(wallets: readonly Wallet[]): Currency[] {
  return [...new Set(wallets.map(wallet => wallet.currency))];
}

export interface HasilDompet {
  perTanggal: string;
  dompet: Array<{ nama: string; jenis: string; mataUang: Currency; saldo: string | null; diarsipkan?: true; catatan?: string }>;
  totalPerMataUang: Array<{ mataUang: Currency; saldo: string | null }>;
}

/** Rekening bank dan e-wallet dengan saldo sampai `hariIni`. Dompet tunai lama tidak ikut, sama seperti di aplikasi. */
export function daftarDompet(isi: RestoreFile, hariIni: string): HasilDompet {
  const { state, metadata } = isi.ledger;
  const aktif = activeAccountState(state);
  const arsip = new Set(metadata?.walletArchives?.map(item => item.walletId));
  const total = currentCurrencyBalances(state, hariIni, metadata);
  return {
    perTanggal: hariIni,
    dompet: aktif.wallets.map(wallet => {
      const baris = { nama: wallet.name, jenis: JENIS_DOMPET[wallet.kind], mataUang: wallet.currency, ...(arsip.has(wallet.id) ? { diarsipkan: true as const } : {}) };
      try { return { ...baris, saldo: uang(walletBalanceAt(state, wallet.id, hariIni, metadata), wallet.currency) }; }
      catch (galat) { return { ...baris, saldo: null, catatan: galat instanceof Error ? galat.message : 'Saldo belum bisa dihitung.' }; }
    }),
    totalPerMataUang: mataUangRekening(aktif.wallets).map(mataUang => {
      const saldo = total.get(mataUang);
      return { mataUang, saldo: saldo == null ? null : uang(saldo, mataUang) };
    }),
  };
}

export interface RingkasanMataUang {
  mataUang: Currency;
  pemasukan: string;
  pengeluaran: string;
  selisih: string;
  perKategori: Array<{ kategori: string; pengeluaran: string; anggaran?: string; sisaAnggaran?: string; lewatAnggaran?: true }>;
  saldoAwal: string | null;
  saldoAkhir: string | null;
  /** Transaksi bulan itu yang jenis atau kategorinya belum dipastikan; belum masuk angka di atas sebagai kategori yang benar. */
  perluDicek: number;
  catatan?: string;
}
export interface HasilRingkasan { bulan: string; sampaiTanggal: string; mataUang: RingkasanMataUang[] }

/** Satu bulan per mata uang: pemasukan dan pengeluaran terkonfirmasi, kategori, dan status anggaran. */
export function ringkasanBulan(isi: RestoreFile, hariIni: string, bulan = hariIni.slice(0, 7)): HasilRingkasan {
  bulanValid(bulan, 'bulan');
  const aktif = activeAccountState(isi.ledger.state);
  const riwayat = createHistoryIndex(aktif, isi.ledger.metadata);
  const anggaran = isi.kind === 'full' ? isi.budgets : undefined;
  return {
    bulan, sampaiTanggal: hariIni,
    mataUang: mataUangRekening(aktif.wallets).map(mataUang => {
      const laporan = buildCashflowReport(isi.ledger, { currency: mataUang, month: bulan, today: hariIni, period: 'month' });
      const { rows } = categoryBudgetRows(laporan.categoryTotals, anggaran?.[mataUang], Infinity);
      const catatan = [laporan.notStarted ? 'Bulan ini belum dimulai.' : '', laporan.balanceWarning ?? ''].filter(Boolean).join(' ');
      return {
        mataUang,
        pemasukan: uang(laporan.incomeTotal, mataUang),
        pengeluaran: uang(laporan.categoryExpenseTotal, mataUang),
        selisih: uang(laporan.incomeTotal - laporan.categoryExpenseTotal, mataUang),
        perKategori: rows.map(baris => ({
          kategori: baris.name, pengeluaran: uang(baris.spent, mataUang),
          ...(baris.limit === undefined ? {} : { anggaran: uang(baris.limit, mataUang), sisaAnggaran: uang(baris.remaining!, mataUang) }),
          ...(baris.over ? { lewatAnggaran: true as const } : {}),
        })),
        saldoAwal: laporan.openingBalance === null ? null : uang(laporan.openingBalance, mataUang),
        saldoAkhir: laporan.closingBalance === null ? null : uang(laporan.closingBalance, mataUang),
        perluDicek: queryHistory(riwayat, { currency: mataUang, month: bulan, period: 'month', query: '', type: 'pending' }).length,
        ...(catatan ? { catatan } : {}),
      };
    }),
  };
}

export interface HasilKategori {
  dari: string;
  sampai: string;
  mataUang: Array<{ mataUang: Currency; kategori: Array<{ kategori: string; total: string; perBulan: Record<string, string> }> }>;
  /** Diisi bila kategori yang diminta tidak punya pengeluaran pada rentang itu. */
  kategoriTersedia?: string[];
}

/** Pengeluaran terkonfirmasi per kategori dan per bulan. Tanpa `kategori`, semua kategori dikembalikan. */
export function totalKategori(isi: RestoreFile, hariIni: string, pilihan: { kategori?: string; dari?: string; sampai?: string } = {}): HasilKategori {
  const sampai = bulanValid(pilihan.sampai ?? hariIni.slice(0, 7), 'sampai');
  const bulan = [sampai];
  if (pilihan.dari === undefined) while (bulan.length < 6) bulan.unshift(priorMonth(bulan[0]));
  else {
    const dari = bulanValid(pilihan.dari, 'dari');
    if (dari > sampai) throw new GalatPermintaan('"dari" tidak boleh sesudah "sampai".');
    while (bulan[0] > dari) {
      if (bulan.length === BULAN_MAKSIMUM) throw new GalatPermintaan(`Rentang paling panjang ${BULAN_MAKSIMUM} bulan.`);
      bulan.unshift(priorMonth(bulan[0]));
    }
  }
  const aktif = activeAccountState(isi.ledger.state);
  const dikenal = new Set<string>(isi.kind === 'full' ? isi.categorySettings.names : []);
  const hasil = mataUangRekening(aktif.wallets).map(mataUang => {
    const jumlah = new Map<string, { total: number; perBulan: Record<string, string> }>();
    for (const item of bulan) {
      const laporan = buildCashflowReport(isi.ledger, { currency: mataUang, month: item, today: hariIni, period: 'month' });
      for (const [kategori, nilai] of laporan.categoryTotals) {
        dikenal.add(kategori);
        if (pilihan.kategori !== undefined && !sama(kategori, pilihan.kategori)) continue;
        const baris = jumlah.get(kategori) ?? { total: 0, perBulan: {} };
        baris.total += nilai;
        baris.perBulan[item] = uang(nilai, mataUang);
        jumlah.set(kategori, baris);
      }
    }
    return {
      mataUang,
      kategori: [...jumlah].sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0], 'id-ID'))
        .map(([kategori, baris]) => ({ kategori, total: uang(baris.total, mataUang), perBulan: baris.perBulan })),
    };
  });
  const kosong = pilihan.kategori !== undefined && hasil.every(item => !item.kategori.length);
  return {
    dari: bulan[0], sampai, mataUang: hasil,
    ...(kosong ? { kategoriTersedia: [...dikenal].sort((a, b) => a.localeCompare(b, 'id-ID')) } : {}),
  };
}

export interface PilihanCari {
  teks?: string;
  bulan?: string;
  dari?: string;
  sampai?: string;
  jenis?: JenisTransaksi;
  dompet?: string;
  kategori?: string;
  batas?: number;
}
export interface HasilCari {
  jumlahCocok: number;
  ditampilkan: number;
  transaksi: Array<{
    tanggal: string | null; jenis: string; dompet: string; keDompet?: string; nominal: string; diterima?: string; biaya?: string;
    kategori?: string; catatan?: string; deskripsiBank?: string;
  }>;
}

/** Transaksi yang cocok, terbaru lebih dulu. Teks dicari di catatan, kategori, nama dompet, nominal, dan deskripsi bank. */
export function cariTransaksi(isi: RestoreFile, pilihan: PilihanCari = {}): HasilCari {
  if (pilihan.bulan !== undefined) bulanValid(pilihan.bulan, 'bulan');
  for (const nama of ['dari', 'sampai'] as const) {
    const nilai = pilihan[nama];
    if (nilai !== undefined && !TANGGAL.test(nilai)) throw new GalatPermintaan(`${nama} harus berbentuk TTTT-BB-HH, mis. 2026-11-30.`);
  }
  const batas = pilihan.batas ?? BATAS_BAWAAN;
  if (!Number.isSafeInteger(batas) || batas < 1 || batas > BATAS_MAKSIMUM) throw new GalatPermintaan(`batas harus antara 1 dan ${BATAS_MAKSIMUM}.`);

  const aktif = activeAccountState(isi.ledger.state);
  const semuaDompet = new Map(isi.ledger.state.wallets.map(wallet => [wallet.id, wallet]));
  let hanyaDompet: Wallet | undefined;
  if (pilihan.dompet !== undefined) {
    hanyaDompet = aktif.wallets.find(wallet => sama(wallet.name, pilihan.dompet!));
    if (!hanyaDompet) throw new GalatPermintaan(`Dompet "${pilihan.dompet}" tidak ada. Dompet yang ada: ${aktif.wallets.map(wallet => wallet.name).join(', ') || '(belum ada)'}.`);
  }
  const kategori = pilihan.kategori === undefined ? undefined
    : [...new Set(aktif.entries.map(entry => entry.category.trim() || 'Belum dikategorikan'))].find(nama => sama(nama, pilihan.kategori!)) ?? pilihan.kategori.trim();

  const riwayat = createHistoryIndex(aktif, isi.ledger.metadata);
  const bank = indexBankWording(isi.ledger);
  const cocok = new Map<string, Entry>();
  for (const mataUang of hanyaDompet ? [hanyaDompet.currency] : mataUangRekening(aktif.wallets)) {
    for (const entry of queryHistory(riwayat, {
      currency: mataUang, month: pilihan.bulan ?? '', period: pilihan.bulan === undefined ? 'all' : 'month',
      query: pilihan.teks ?? '', type: pilihan.jenis === undefined ? 'all' : JENIS_TRANSAKSI[pilihan.jenis],
      walletId: hanyaDompet?.id, category: kategori, shownText: item => bank.get(item.id)?.description ?? '',
    })) cocok.set(entry.id, entry);
  }

  const urutan = new Map(aktif.entries.map((entry, posisi) => [entry.id, posisi]));
  const baris = [...cocok.values()].map(entry => ({ entry, tanggal: historyPostingInfo(riwayat, entry.id).dates.at(-1) ?? null }))
    // Transaksi yang tanggalnya belum diketahui tidak ditebak: ia tidak masuk rentang tanggal mana pun.
    .filter(({ tanggal }) => (pilihan.dari === undefined || tanggal !== null && tanggal >= pilihan.dari)
      && (pilihan.sampai === undefined || tanggal !== null && tanggal <= pilihan.sampai))
    .sort((a, b) => (b.tanggal ?? '').localeCompare(a.tanggal ?? '') || urutan.get(b.entry.id)! - urutan.get(a.entry.id)!);

  return {
    jumlahCocok: baris.length,
    ditampilkan: Math.min(baris.length, batas),
    transaksi: baris.slice(0, batas).map(({ entry, tanggal }) => {
      const asal = semuaDompet.get(entry.walletId), tujuan = semuaDompet.get(entry.toWalletId ?? '');
      const mataUang = asal?.currency ?? tujuan!.currency;
      const keluar = entry.type === 'expense' || entry.type === 'transfer';
      const deskripsiBank = bank.get(entry.id)?.description;
      return {
        tanggal,
        jenis: typeLabels[entry.type],
        dompet: asal?.name ?? '(dompet tidak dikenal)',
        ...(entry.type === 'transfer' ? { keDompet: tujuan?.name ?? '(dompet tidak dikenal)' } : {}),
        nominal: uang(keluar ? -entry.amount : entry.amount, mataUang),
        ...(entry.type === 'transfer' && tujuan && tujuan.currency !== mataUang ? { diterima: uang(entry.toAmount ?? 0, tujuan.currency) } : {}),
        ...(entry.fee ? { biaya: uang(entry.fee, mataUang) } : {}),
        ...(entry.type !== 'transfer' && entry.type !== 'adjustment' ? { kategori: entry.category.trim() || 'Belum dikategorikan' } : {}),
        ...(entry.note ? { catatan: entry.note } : {}),
        ...(deskripsiBank && deskripsiBank !== entry.note ? { deskripsiBank } : {}),
      };
    }),
  };
}
