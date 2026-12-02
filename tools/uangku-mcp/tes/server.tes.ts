import { readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it } from 'vitest';
import { buatBundel } from '../build.mjs';
import { buatServer, NAMA_ALAT } from '../src/server';
import { bukuSintetis, folderCadangan, HARI_INI, NAMA_TERBARU, teksCadangan } from './bahan';

type Hasil = { content: Array<{ type: string; text: string }>; isError?: boolean };

async function sambung(folder: string | undefined) {
  const [sisiKlien, sisiServer] = InMemoryTransport.createLinkedPair();
  await buatServer({ folder, hariIni: () => HARI_INI }).connect(sisiServer);
  const klien = new Client({ name: 'tes', version: '0' });
  await klien.connect(sisiKlien);
  const panggil = async (name: string, args: Record<string, unknown> = {}) => await klien.callTool({ name, arguments: args }) as Hasil;
  return { klien, panggil, data: async (name: string, args?: Record<string, unknown>) => JSON.parse((await panggil(name, args)).content[0].text) };
}

describe('server MCP', () => {
  it('menawarkan tepat empat alat, semuanya ditandai baca-saja', async () => {
    const { klien } = await sambung(await folderCadangan());
    const { tools } = await klien.listTools();
    expect(tools.map(alat => alat.name).sort()).toEqual([...NAMA_ALAT].sort());
    for (const alat of tools) {
      expect(alat.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false, openWorldHint: false });
      expect(alat.description).toBeTruthy();
    }
  });

  it('menjawab setiap alat dari cadangan terbaru dan menyebut file sumbernya', async () => {
    const { data } = await sambung(await folderCadangan());
    const sumber = { file: NAMA_TERBARU, cadanganDibuat: '2026-11-20 09:15' };
    const dompet = await data('daftar_dompet');
    expect(dompet.sumber).toEqual(sumber);
    expect(dompet.totalPerMataUang).toEqual([{ mataUang: 'IDR', saldo: 'Rp 5.662.500' }, { mataUang: 'TRY', saldo: '₺750' }]);
    const ringkasan = await data('ringkasan_bulan');
    expect(ringkasan).toMatchObject({ sumber, bulan: '2026-11' });
    expect(ringkasan.mataUang[0]).toMatchObject({ pemasukan: 'Rp 5.000.000', pengeluaran: 'Rp 237.500', selisih: 'Rp 4.762.500' });
    expect((await data('ringkasan_bulan', { bulan: '2026-10' })).mataUang[0].pengeluaran).toBe('Rp 100.000');
    expect((await data('total_kategori', { kategori: 'Makan & minum' })).mataUang[0].kategori[0].total).toBe('Rp 250.000');
    expect(await data('cari_transaksi', { teks: 'ojek', batas: 5 })).toMatchObject({ sumber, jumlahCocok: 1, transaksi: [{ catatan: 'Ojek contoh', nominal: '-Rp 50.000' }] });
  });

  it('menolak masukan yang salah bentuk dan nama alat yang tidak ada', async () => {
    const { panggil } = await sambung(await folderCadangan());
    for (const [nama, args] of [['ringkasan_bulan', { bulan: 'November' }], ['cari_transaksi', { batas: 1000 }], ['cari_transaksi', { jenis: 'hapus' }], ['hapus_transaksi', {}]] as const) {
      const hasil = await panggil(nama, args).catch(galat => ({ isError: true, content: [{ type: 'text', text: String(galat) }] }));
      expect(hasil.isError, nama).toBe(true);
    }
  });

  it('menjelaskan masalah cadangan sebagai galat alat, bukan server yang mati', async () => {
    const tanpaFolder = await sambung(undefined);
    const hasil = await tanpaFolder.panggil('daftar_dompet');
    expect(hasil.isError).toBe(true);
    expect(hasil.content[0].text).toMatch(/UANGKU_BACKUP_DIR/);

    const rusak = await sambung(await folderCadangan({ [NAMA_TERBARU]: '{ rusak' }));
    expect((await rusak.panggil('ringkasan_bulan')).content[0].text).toMatch(/bukan cadangan Uangku yang bisa dibaca/);
    const galatPermintaan = await (await sambung(await folderCadangan())).panggil('cari_transaksi', { dompet: 'Tidak ada' });
    expect(galatPermintaan).toMatchObject({ isError: true });
    expect(galatPermintaan.content[0].text).toMatch(/Dompet yang ada/);
  });

  it('memakai cadangan yang baru disimpan tanpa perlu dinyalakan ulang', async () => {
    const folder = await folderCadangan();
    const { data } = await sambung(folder);
    expect((await data('daftar_dompet')).dompet[0].nama).toBe('BCA sintetis');
    const baru = bukuSintetis();
    baru.state.wallets[0].name = 'BCA sesudah cadangan baru';
    await writeFile(join(folder, 'uangku-lengkap-2026-11-21-0700.json'), teksCadangan(baru));
    const hasil = await data('daftar_dompet');
    expect(hasil.sumber.file).toBe('uangku-lengkap-2026-11-21-0700.json');
    expect(hasil.dompet[0].nama).toBe('BCA sesudah cadangan baru');
  });

  it('tidak mengubah file cadangan atau isi folder setelah semua alat dipanggil', async () => {
    const folder = await folderCadangan();
    const jalur = join(folder, NAMA_TERBARU);
    const sebelum = { isi: await readFile(jalur), waktu: (await stat(jalur)).mtimeMs };
    const { panggil } = await sambung(folder);
    for (const nama of NAMA_ALAT) expect((await panggil(nama)).isError, nama).toBeFalsy();
    expect((await readFile(jalur)).equals(sebelum.isi)).toBe(true);
    expect((await stat(jalur)).mtimeMs).toBe(sebelum.waktu);
    expect(await readdir(folder)).toEqual([NAMA_TERBARU]);
  });
});

describe('bundel server lewat stdio', () => {
  it('berjalan sebagai proses Node sendiri dan membaca folder dari UANGKU_BACKUP_DIR', async () => {
    const folder = await folderCadangan();
    const keluaran = await folderCadangan({});
    const berkas = join(keluaran, 'server.js');
    await buatBundel(berkas);
    const klien = new Client({ name: 'tes-stdio', version: '0' });
    try {
      await klien.connect(new StdioClientTransport({
        command: process.execPath, args: [berkas], stderr: 'ignore',
        env: { ...process.env as Record<string, string>, UANGKU_BACKUP_DIR: folder },
      }));
      expect((await klien.listTools()).tools.map(alat => alat.name).sort()).toEqual([...NAMA_ALAT].sort());
      const hasil = await klien.callTool({ name: 'daftar_dompet', arguments: {} }) as Hasil;
      const data = JSON.parse(hasil.content[0].text);
      expect(data.sumber.file).toBe(NAMA_TERBARU);
      expect(data.dompet.map((dompet: { nama: string }) => dompet.nama)).toEqual(['BCA sintetis', 'GoPay sintetis', 'Ziraat sintetis']);
      expect(await readdir(folder)).toEqual([NAMA_TERBARU]);
    } finally {
      await klien.close();
      await rm(keluaran, { recursive: true, force: true });
    }
  });
});
