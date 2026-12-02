import { describe, expect, it } from 'vitest';
import { parseRestoreFile } from '../../../src/lib/fullBackup';
import { cariTransaksi, daftarDompet, GalatPermintaan, ringkasanBulan, totalKategori } from '../src/alat';
import { bukuBank, bukuSintetis, HARI_INI, teksCadangan } from './bahan';

const isi = parseRestoreFile(teksCadangan());
const isiBank = parseRestoreFile(teksCadangan(bukuBank(), {}));

describe('daftar_dompet', () => {
  it('memberi saldo sampai hari ini per dompet dan total per mata uang, tanpa menjumlah lintas mata uang', () => {
    // BCA: 1.000.000 + 5.000.000 − 150.000 − 35.000 − 200.000 − 2.500 − 100.000; belanja 25 Nov belum terjadi.
    expect(daftarDompet(isi, HARI_INI)).toEqual({
      perTanggal: '2026-11-20',
      dompet: [
        { nama: 'BCA sintetis', jenis: 'bank', mataUang: 'IDR', saldo: 'Rp 5.512.500' },
        { nama: 'GoPay sintetis', jenis: 'e-wallet', mataUang: 'IDR', saldo: 'Rp 150.000' },
        { nama: 'Ziraat sintetis', jenis: 'bank', mataUang: 'TRY', saldo: '₺750' },
      ],
      totalPerMataUang: [{ mataUang: 'IDR', saldo: 'Rp 5.662.500' }, { mataUang: 'TRY', saldo: '₺750' }],
    });
  });

  it('menandai dompet yang diarsipkan dan tidak menampilkan dompet tunai lama', () => {
    expect(daftarDompet(isiBank, HARI_INI).dompet).toEqual([{ nama: 'Bank sintetis', jenis: 'bank', mataUang: 'TRY', diarsipkan: true, saldo: '₺47,50' }]);
    const buku = bukuSintetis();
    buku.state.wallets.push({ id: 'kas', name: 'Kas lama', kind: 'cash', currency: 'IDR', openingBalance: 7_000_000 });
    const hasil = daftarDompet(parseRestoreFile(teksCadangan(buku)), HARI_INI);
    expect(hasil.dompet.map(dompet => dompet.nama)).toEqual(['BCA sintetis', 'GoPay sintetis', 'Ziraat sintetis']);
    expect(hasil.totalPerMataUang[0]).toEqual({ mataUang: 'IDR', saldo: 'Rp 5.662.500' });
  });
});

describe('ringkasan_bulan', () => {
  it('meringkas bulan ini per mata uang dengan kategori, anggaran, dan yang perlu dicek', () => {
    const hasil = ringkasanBulan(isi, HARI_INI);
    expect(hasil.bulan).toBe('2026-11');
    expect(hasil.mataUang).toEqual([
      {
        mataUang: 'IDR', pemasukan: 'Rp 5.000.000', pengeluaran: 'Rp 237.500', selisih: 'Rp 4.762.500',
        perKategori: [
          { kategori: 'Makan & minum', pengeluaran: 'Rp 150.000', anggaran: 'Rp 100.000', sisaAnggaran: '-Rp 50.000', lewatAnggaran: true },
          { kategori: 'Transportasi', pengeluaran: 'Rp 50.000' },
          { kategori: 'Belum dikategorikan', pengeluaran: 'Rp 35.000' },
          { kategori: 'Biaya transfer', pengeluaran: 'Rp 2.500' },
          { kategori: 'Hiburan', pengeluaran: 'Rp 0', anggaran: 'Rp 50.000', sisaAnggaran: 'Rp 50.000' },
        ],
        saldoAwal: 'Rp 900.000', saldoAkhir: 'Rp 5.662.500', perluDicek: 1,
      },
      {
        mataUang: 'TRY', pemasukan: '₺0', pengeluaran: '₺250', selisih: '-₺250',
        perKategori: [{ kategori: 'Makan & minum', pengeluaran: '₺250' }],
        saldoAwal: '₺1.000', saldoAkhir: '₺750', perluDicek: 0,
      },
    ]);
  });

  it('meringkas bulan lain, menandai bulan yang belum dimulai, dan menolak bulan yang salah tulis', () => {
    const oktober = ringkasanBulan(isi, HARI_INI, '2026-10').mataUang[0];
    expect(oktober).toMatchObject({ pemasukan: 'Rp 0', pengeluaran: 'Rp 100.000', selisih: '-Rp 100.000', saldoAwal: 'Rp 1.000.000', saldoAkhir: 'Rp 900.000' });
    expect(ringkasanBulan(isi, HARI_INI, '2027-01').mataUang[0]).toMatchObject({ pengeluaran: 'Rp 0', saldoAkhir: null, catatan: 'Bulan ini belum dimulai.' });
    expect(() => ringkasanBulan(isi, HARI_INI, '2026-13')).toThrow(GalatPermintaan);
    expect(() => ringkasanBulan(isi, HARI_INI, 'November')).toThrow(/TTTT-BB/);
  });

  it('tetap meringkas cadangan tanpa anggaran', () => {
    const tanpa = ringkasanBulan(parseRestoreFile(teksCadangan(bukuSintetis(), {})), HARI_INI).mataUang[0];
    expect(tanpa.perKategori[0]).toEqual({ kategori: 'Makan & minum', pengeluaran: 'Rp 150.000' });
    expect(tanpa.perKategori.map(baris => baris.kategori)).not.toContain('Hiburan');
  });
});

describe('total_kategori', () => {
  it('menjumlah enam bulan terakhir per kategori dan per bulan', () => {
    const hasil = totalKategori(isi, HARI_INI);
    expect([hasil.dari, hasil.sampai]).toEqual(['2026-06', '2026-11']);
    expect(hasil.mataUang[0].kategori[0]).toEqual({ kategori: 'Makan & minum', total: 'Rp 250.000', perBulan: { '2026-10': 'Rp 100.000', '2026-11': 'Rp 150.000' } });
    expect(hasil.mataUang[1]).toEqual({ mataUang: 'TRY', kategori: [{ kategori: 'Makan & minum', total: '₺250', perBulan: { '2026-11': '₺250' } }] });
    expect(hasil.kategoriTersedia).toBeUndefined();
  });

  it('menyaring satu kategori tanpa peduli huruf besar dan mengikuti rentang yang diminta', () => {
    const hasil = totalKategori(isi, HARI_INI, { kategori: 'makan & MINUM', dari: '2026-10', sampai: '2026-10' });
    expect(hasil.mataUang).toEqual([
      { mataUang: 'IDR', kategori: [{ kategori: 'Makan & minum', total: 'Rp 100.000', perBulan: { '2026-10': 'Rp 100.000' } }] },
      { mataUang: 'TRY', kategori: [] },
    ]);
  });

  it('menyebut kategori yang ada bila yang diminta tidak punya pengeluaran', () => {
    const hasil = totalKategori(isi, HARI_INI, { kategori: 'Liburan ke bulan' });
    expect(hasil.mataUang.every(item => item.kategori.length === 0)).toBe(true);
    expect(hasil.kategoriTersedia).toContain('Makan & minum');
    expect(hasil.kategoriTersedia).toContain('Biaya transfer');
  });

  it('menolak rentang terbalik atau lebih dari 24 bulan', () => {
    expect(() => totalKategori(isi, HARI_INI, { dari: '2026-12', sampai: '2026-11' })).toThrow(/tidak boleh sesudah/);
    expect(() => totalKategori(isi, HARI_INI, { dari: '2024-11', sampai: '2026-11' })).toThrow(/24 bulan/);
    expect(totalKategori(isi, HARI_INI, { dari: '2024-12', sampai: '2026-11' }).dari).toBe('2024-12');
  });
});

describe('cari_transaksi', () => {
  it('tanpa saringan memberi semua transaksi, terbaru lebih dulu', () => {
    const hasil = cariTransaksi(isi);
    expect(hasil.jumlahCocok).toBe(8);
    expect(hasil.transaksi.map(baris => baris.tanggal)).toEqual(['2026-11-25', '2026-11-10', '2026-11-08', '2026-11-07', '2026-11-05', '2026-11-03', '2026-11-01', '2026-10-12']);
    expect(hasil.transaksi[1]).toEqual({ tanggal: '2026-11-10', jenis: 'Transfer', dompet: 'BCA sintetis', keDompet: 'GoPay sintetis', nominal: '-Rp 200.000', biaya: 'Rp 2.500', catatan: 'Isi saldo contoh' });
    expect(hasil.transaksi[6]).toEqual({ tanggal: '2026-11-01', jenis: 'Pemasukan', dompet: 'BCA sintetis', nominal: 'Rp 5.000.000', kategori: 'Gaji', catatan: 'Gaji sintetis' });
  });

  it('menyaring dengan teks, nominal, bulan, rentang tanggal, jenis, dompet, dan kategori', () => {
    const catatan = (pilihan: Parameters<typeof cariTransaksi>[1]) => cariTransaksi(isi, pilihan).transaksi.map(baris => baris.catatan);
    expect(catatan({ teks: 'WARUNG' })).toEqual(['Warung contoh', 'Warung bulan lalu']);
    expect(catatan({ teks: '35.000' })).toEqual(['Belanja kecil']);
    expect(catatan({ teks: 'warung', bulan: '2026-10' })).toEqual(['Warung bulan lalu']);
    expect(catatan({ dari: '2026-11-04', sampai: '2026-11-07' })).toEqual(['Belanja kecil', 'Ojek contoh']);
    expect(catatan({ jenis: 'pemasukan' })).toEqual(['Gaji sintetis']);
    expect(catatan({ jenis: 'perlu_dicek' })).toEqual(['Belanja kecil']);
    expect(catatan({ dompet: 'gopay sintetis' })).toEqual(['Isi saldo contoh', 'Ojek contoh']);
    expect(catatan({ kategori: 'makan & minum' })).toEqual(['Kantin contoh', 'Warung contoh', 'Warung bulan lalu']);
    expect(catatan({ teks: 'tidak ada yang begini' })).toEqual([]);
  });

  it('membatasi jumlah baris tetapi tetap menyebut berapa yang cocok', () => {
    expect(cariTransaksi(isi, { batas: 3 })).toMatchObject({ jumlahCocok: 8, ditampilkan: 3 });
    expect(cariTransaksi(isi, { batas: 3 }).transaksi).toHaveLength(3);
    expect(() => cariTransaksi(isi, { batas: 0 })).toThrow(GalatPermintaan);
    expect(() => cariTransaksi(isi, { batas: 101 })).toThrow(/antara 1 dan 100/);
  });

  it('menemukan transaksi dari deskripsi bank dan menampilkannya di samping catatan', () => {
    expect(cariTransaksi(isiBank, { teks: 'mutasi asli' }).transaksi).toEqual([{
      tanggal: '2026-10-16', jenis: 'Pengeluaran', dompet: 'Bank sintetis', nominal: '-₺2,50',
      kategori: 'Belanja manual', catatan: 'Ürün sintetis', deskripsiBank: 'Mutasi asli sintetis',
    }]);
  });

  it('menolak dompet yang tidak ada dan tanggal yang salah tulis dengan pesan yang bisa ditindaklanjuti', () => {
    expect(() => cariTransaksi(isi, { dompet: 'Bank antah berantah' })).toThrow(/Dompet yang ada: BCA sintetis, GoPay sintetis, Ziraat sintetis/);
    expect(() => cariTransaksi(isi, { dari: '1 November' })).toThrow(/TTTT-BB-HH/);
    expect(() => cariTransaksi(isi, { bulan: '2026-11-01' })).toThrow(/TTTT-BB/);
  });
});
