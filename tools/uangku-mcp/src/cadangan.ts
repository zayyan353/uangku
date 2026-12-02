// Mencari dan membaca cadangan lengkap Uangku terbaru di satu folder.
// Hanya membaca: tidak ada pemanggilan yang menulis, mengganti nama, atau menghapus file.

import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { parseRestoreFile, restoreFailure, type RestoreFile } from '../../../src/lib/fullBackup';
import { NewerVersionError } from '../../../src/lib/newerVersion';
import { MAX_RESTORE_BYTES } from '../../../src/lib/storage';

/** Kesalahan yang teksnya boleh ditampilkan apa adanya kepada pemakai. */
export class GalatCadangan extends Error {}

export interface FileCadangan {
  nama: string;
  /** Tanggal dan jam lokal dari nama file, mis. "2026-12-01 21:05". */
  dibuat: string;
}

export interface CadanganTerbaca extends FileCadangan {
  isi: RestoreFile;
}

// Nama dari `downloadBackup` di src/App.tsx: uangku-lengkap-YYYY-MM-DD-HHmm.json.
// Bila nama yang sama sudah ada di folder unduhan, Chrome dan Edge menambahkan " (1)", Firefox "(1)".
const NAMA_CADANGAN = /^uangku-lengkap-(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})(?: ?\((\d+)\))?\.json$/;

/** File cadangan lengkap di antara `nama`, yang terbaru lebih dulu. Urutannya dari tanggal dan jam di nama file. */
export function urutkanCadangan(nama: readonly string[]): FileCadangan[] {
  return nama.flatMap(item => {
    const cocok = NAMA_CADANGAN.exec(item);
    return cocok ? [{ nama: item, dibuat: `${cocok[1]} ${cocok[2]}:${cocok[3]}`, salinan: Number(cocok[4] ?? 0) }] : [];
  }).sort((a, b) => b.dibuat.localeCompare(a.dibuat) || b.salinan - a.salinan)
    .map(({ nama: item, dibuat }) => ({ nama: item, dibuat }));
}

export async function cadanganTerbaru(folder: string | undefined): Promise<FileCadangan> {
  if (!folder?.trim()) {
    throw new GalatCadangan('Folder cadangan belum diatur. Isi UANGKU_BACKUP_DIR dengan folder tempat file uangku-lengkap-….json disimpan.');
  }
  let isiFolder: string[];
  try { isiFolder = await readdir(folder); }
  catch { throw new GalatCadangan(`Folder cadangan tidak bisa dibuka: ${folder}`); }
  const [terbaru] = urutkanCadangan(isiFolder);
  if (!terbaru) {
    throw new GalatCadangan(`Belum ada file uangku-lengkap-….json di ${folder}. Buat cadangan lengkap dari Uangku, lalu simpan filenya di folder itu.`);
  }
  return terbaru;
}

/** Membaca dan memeriksa cadangan terbaru dengan pemeriksa yang sama dengan tombol Pulihkan di aplikasi. */
export async function bacaCadanganTerbaru(folder: string | undefined): Promise<CadanganTerbaca> {
  const file = await cadanganTerbaru(folder);
  const jalur = join(folder!, file.nama);
  let teks: string;
  try {
    if ((await stat(jalur)).size > MAX_RESTORE_BYTES) throw new GalatCadangan(`${file.nama} lebih besar dari 32 MiB, jadi tidak dibaca.`);
    teks = await readFile(jalur, 'utf8');
  } catch (galat) {
    if (galat instanceof GalatCadangan) throw galat;
    throw new GalatCadangan(`${file.nama} tidak bisa dibaca dari folder cadangan.`);
  }
  try { return { ...file, isi: parseRestoreFile(teks) }; }
  catch (galat) {
    if (galat instanceof NewerVersionError) {
      throw new GalatCadangan(`${file.nama} dibuat oleh Uangku versi lebih baru. Perbarui kode Uangku di komputer ini, lalu jalankan "npm run build" lagi di tools/uangku-mcp.`);
    }
    const { message, detail } = restoreFailure(galat);
    throw new GalatCadangan(`${file.nama}: ${message}${detail ? ` (${detail})` : ''}`);
  }
}
