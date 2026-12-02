// Server MCP Uangku: empat alat baca-saja di atas cadangan lengkap terbaru.

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { deviceDay } from '../../../src/lib/today';
import { bacaCadanganTerbaru, GalatCadangan, type CadanganTerbaca } from './cadangan';
import { BATAS_BAWAAN, BATAS_MAKSIMUM, BULAN_MAKSIMUM, cariTransaksi, daftarDompet, GalatPermintaan, JENIS_TRANSAKSI, ringkasanBulan, totalKategori, type JenisTransaksi } from './alat';

export interface PilihanServer {
  /** Folder tempat file uangku-lengkap-….json disimpan (UANGKU_BACKUP_DIR). */
  folder: string | undefined;
  /** Hari ini sebagai TTTT-BB-HH; untuk tes. Bawaannya tanggal di jam komputer. */
  hariIni?: () => string;
}

export const NAMA_ALAT = ['ringkasan_bulan', 'cari_transaksi', 'total_kategori', 'daftar_dompet'] as const;

// Tidak ada alat yang mengubah apa pun, dan semuanya hanya menyentuh satu folder di komputer ini.
const BACA_SAJA = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const bulan = (keterangan: string) => z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Tulis sebagai TTTT-BB, mis. 2026-11.').describe(keterangan);
const tanggal = (keterangan: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tulis sebagai TTTT-BB-HH, mis. 2026-11-30.').describe(keterangan);

export function buatServer(pilihan: PilihanServer): McpServer {
  const hariIni = pilihan.hariIni ?? (() => deviceDay());
  const server = new McpServer({ name: 'uangku', version: '0.1.0' }, {
    instructions: 'Data berasal dari file cadangan Uangku, bukan dari aplikasinya langsung: angka berlaku sampai waktu cadangan dibuat (lihat "sumber" di setiap hasil). Semua alat hanya membaca. Nominal sudah diformat per mata uang, dan mata uang yang berbeda tidak pernah dijumlahkan.',
  });

  /** Cadangan dibaca ulang pada setiap panggilan, supaya file yang baru disimpan langsung terpakai. */
  async function jawab(hitung: (cadangan: CadanganTerbaca) => object) {
    try {
      const cadangan = await bacaCadanganTerbaru(pilihan.folder);
      const hasil = { sumber: { file: cadangan.nama, cadanganDibuat: cadangan.dibuat }, ...hitung(cadangan) };
      return { content: [{ type: 'text' as const, text: JSON.stringify(hasil, null, 1) }] };
    } catch (galat) {
      const pesan = galat instanceof GalatCadangan || galat instanceof GalatPermintaan ? galat.message
        : `Data cadangan tidak bisa dihitung: ${galat instanceof Error ? galat.message : 'sebab tidak diketahui'}`;
      return { content: [{ type: 'text' as const, text: pesan }], isError: true };
    }
  }

  server.registerTool('ringkasan_bulan', {
    title: 'Ringkasan satu bulan',
    description: 'Pemasukan, pengeluaran per kategori, selisih, status anggaran, dan saldo awal/akhir satu bulan, terpisah per mata uang. Hanya transaksi terkonfirmasi yang dijumlahkan; "perluDicek" menghitung yang belum.',
    inputSchema: { bulan: bulan('Bulan yang diringkas. Kosongkan untuk bulan ini.').optional() },
    annotations: BACA_SAJA,
  }, ({ bulan: pilih }) => jawab(({ isi }) => ringkasanBulan(isi, hariIni(), pilih)));

  server.registerTool('cari_transaksi', {
    title: 'Cari transaksi',
    description: `Mencari transaksi, terbaru lebih dulu. Semua saringan boleh dikosongkan. Paling banyak ${BATAS_MAKSIMUM} baris per panggilan; "jumlahCocok" menyebut berapa yang cocok seluruhnya.`,
    inputSchema: {
      teks: z.string().max(200).describe('Kata yang dicari di catatan, kategori, nama dompet, deskripsi bank, atau nominal (mis. "35000").').optional(),
      bulan: bulan('Hanya transaksi bulan ini.').optional(),
      dari: tanggal('Tanggal paling awal.').optional(),
      sampai: tanggal('Tanggal paling akhir.').optional(),
      jenis: z.enum(Object.keys(JENIS_TRANSAKSI) as [JenisTransaksi, ...JenisTransaksi[]]).describe('Jenis transaksi; "perlu_dicek" berarti jenis atau kategorinya belum dipastikan.').optional(),
      dompet: z.string().max(60).describe('Nama dompet persis seperti di daftar_dompet.').optional(),
      kategori: z.string().max(60).describe('Nama kategori.').optional(),
      batas: z.number().int().min(1).max(BATAS_MAKSIMUM).describe(`Jumlah baris paling banyak; bawaan ${BATAS_BAWAAN}.`).optional(),
    },
    annotations: BACA_SAJA,
  }, saringan => jawab(({ isi }) => cariTransaksi(isi, saringan)));

  server.registerTool('total_kategori', {
    title: 'Total pengeluaran per kategori',
    description: `Pengeluaran terkonfirmasi per kategori dan per bulan, terpisah per mata uang. Tanpa "dari", rentangnya 6 bulan sampai "sampai"; paling panjang ${BULAN_MAKSIMUM} bulan.`,
    inputSchema: {
      kategori: z.string().max(60).describe('Nama kategori. Kosongkan untuk semua kategori.').optional(),
      dari: bulan('Bulan pertama.').optional(),
      sampai: bulan('Bulan terakhir. Kosongkan untuk bulan ini.').optional(),
    },
    annotations: BACA_SAJA,
  }, rentang => jawab(({ isi }) => totalKategori(isi, hariIni(), rentang)));

  server.registerTool('daftar_dompet', {
    title: 'Daftar dompet dan saldo',
    description: 'Rekening bank dan e-wallet beserta saldo tercatat sampai hari ini, dengan total per mata uang.',
    inputSchema: {},
    annotations: BACA_SAJA,
  }, () => jawab(({ isi }) => daftarDompet(isi, hariIni())));

  return server;
}
