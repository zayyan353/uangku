import { chmod, readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { serializeBackup } from '../../../src/lib/storage';
import { bacaCadanganTerbaru, cadanganTerbaru, GalatCadangan, urutkanCadangan } from '../src/cadangan';
import { bukuBank, bukuSintetis, folderCadangan, NAMA_TERBARU, teksCadangan } from './bahan';

describe('memilih cadangan terbaru', () => {
  it('mengurutkan dari tanggal dan jam di nama file dan mengabaikan file lain', () => {
    expect(urutkanCadangan([
      'uangku-lengkap-2026-11-19-2359.json',
      'uangku-lengkap-2026-11-20-0915.json',
      'uangku-lengkap-2026-11-20-0915 (1).json',
      'uangku-lengkap-2026-11-20-0915(2).json',
      'uangku-lengkap-2026-02-01-1200.json',
      'uangku-cadangan-2026-12-01-0000.json',
      'uangku-lengkap-2026-12-31-2359.json.bak',
      'uangku-lengkap-terbaru.json',
      'catatan.txt',
    ])).toEqual([
      { nama: 'uangku-lengkap-2026-11-20-0915(2).json', dibuat: '2026-11-20 09:15' },
      { nama: 'uangku-lengkap-2026-11-20-0915 (1).json', dibuat: '2026-11-20 09:15' },
      { nama: 'uangku-lengkap-2026-11-20-0915.json', dibuat: '2026-11-20 09:15' },
      { nama: 'uangku-lengkap-2026-11-19-2359.json', dibuat: '2026-11-19 23:59' },
      { nama: 'uangku-lengkap-2026-02-01-1200.json', dibuat: '2026-02-01 12:00' },
    ]);
  });

  it('membaca file terbaru, bukan file lama atau cadangan buku saja di folder yang sama', async () => {
    const lama = bukuSintetis();
    lama.state.wallets[0].name = 'Dompet dari cadangan lama';
    const folder = await folderCadangan({
      'uangku-lengkap-2026-11-19-0810.json': teksCadangan(lama),
      [NAMA_TERBARU]: teksCadangan(),
      'uangku-cadangan-2026-12-01-0000.json': serializeBackup(lama),
    });
    const cadangan = await bacaCadanganTerbaru(folder);
    expect(cadangan.nama).toBe(NAMA_TERBARU);
    expect(cadangan.dibuat).toBe('2026-11-20 09:15');
    expect(cadangan.isi.kind).toBe('full');
    expect(cadangan.isi.ledger).toEqual(bukuSintetis());
  });

  it('membaca format tersimpan versi 2 (mutasi bank) sama seperti aplikasi', async () => {
    const folder = await folderCadangan({ [NAMA_TERBARU]: teksCadangan(bukuBank(), {}) });
    expect(JSON.parse(await readFile(join(folder, NAMA_TERBARU), 'utf8')).ledger.version).toBe(2);
    expect((await bacaCadanganTerbaru(folder)).isi.ledger).toEqual(bukuBank());
  });

  it('membaca file bernama cadangan lengkap yang isinya buku format lama tanpa pengaturan kategori', async () => {
    const folder = await folderCadangan({ [NAMA_TERBARU]: JSON.stringify(bukuSintetis(), null, 2) });
    expect((await bacaCadanganTerbaru(folder)).isi).toEqual({ kind: 'ledger', ledger: bukuSintetis() });
  });
});

describe('cadangan yang tidak bisa dipakai', () => {
  it('menjelaskan folder yang belum diatur, tidak ada, atau kosong', async () => {
    await expect(cadanganTerbaru(undefined)).rejects.toThrow(/UANGKU_BACKUP_DIR/);
    await expect(cadanganTerbaru('  ')).rejects.toThrow(GalatCadangan);
    const folder = await folderCadangan({ 'catatan.txt': 'bukan cadangan' });
    await expect(cadanganTerbaru(join(folder, 'tidak-ada'))).rejects.toThrow(/tidak bisa dibuka/);
    await expect(cadanganTerbaru(folder)).rejects.toThrow(/Belum ada file uangku-lengkap/);
  });

  it('menolak file rusak dan file dari versi lebih baru tanpa mengubahnya', async () => {
    const baru = teksCadangan().replace('"version":1', '"version":2');
    for (const [isi, pesan] of [['{ rusak', /bukan cadangan Uangku yang bisa dibaca/], [baru, /versi lebih baru/]] as const) {
      const folder = await folderCadangan({ [NAMA_TERBARU]: isi });
      await expect(bacaCadanganTerbaru(folder)).rejects.toThrow(pesan);
      await expect(bacaCadanganTerbaru(folder)).rejects.toThrow(GalatCadangan);
      expect(await readFile(join(folder, NAMA_TERBARU), 'utf8')).toBe(isi);
    }
  });
});

describe('hanya membaca', () => {
  it('membaca file yang ditandai hanya-baca dan tidak mengubah isi, waktu ubah, atau isi folder', async () => {
    const folder = await folderCadangan();
    const jalur = join(folder, NAMA_TERBARU);
    await chmod(jalur, 0o444);
    const sebelum = { isi: await readFile(jalur), waktu: (await stat(jalur)).mtimeMs, folder: await readdir(folder) };
    await bacaCadanganTerbaru(folder);
    await bacaCadanganTerbaru(folder);
    expect((await readFile(jalur)).equals(sebelum.isi)).toBe(true);
    expect((await stat(jalur)).mtimeMs).toBe(sebelum.waktu);
    expect(await readdir(folder)).toEqual(sebelum.folder);
  });

  it('kode server hanya mengimpor fungsi baca dari node:fs', async () => {
    const sumber = new URL('../src/', import.meta.url);
    const impor: string[] = [];
    for (const nama of await readdir(sumber)) {
      const teks = await readFile(new URL(nama, sumber), 'utf8');
      for (const cocok of teks.matchAll(/import\s+(?:\{([^}]*)\}|[^'"]+)\s+from\s+'node:(fs[^']*|child_process|net|http|https)'/g)) {
        impor.push(...(cocok[1] ?? `*:${cocok[2]}`).split(',').map(bagian => bagian.trim()).filter(Boolean));
      }
    }
    expect(impor.sort()).toEqual(['readFile', 'readdir', 'stat']);
  });
});
