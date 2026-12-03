// Menentukan apakah sebuah pull request hanya mengubah dokumen, sehingga tes browser boleh dilewati.
// Dipakai job "Jenis perubahan" di ci.yml. Masukan: daftar path dari `git diff --name-only --no-renames`
// (satu per baris) lewat stdin. Keluaran: `true` atau `false`.
//
// Sengaja ketat dan gagal ke arah aman: setiap keraguan berarti `false` (tes browser tetap jalan).
// - Daftar kosong: `false`.
// - Hanya file `.md` yang dianggap dokumen.
// - `.md` di `src/` atau `public/` bukan dokumen: bisa ikut dibangun atau disalin ke situs.
// - Path yang dikutip git (nama dengan karakter khusus) tidak berakhiran `.md`, jadi ikut `false`.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const BISA_IKUT_TERBIT = ['src/', 'public/'];

export function adalahDokumen(path) {
  if (!/^[^\s"]+\.md$/.test(path)) return false;
  return !BISA_IKUT_TERBIT.some((awal) => path.startsWith(awal));
}

export function hanyaDokumen(daftar) {
  const path = daftar.split(/\r?\n/).filter((baris) => baris !== '');
  return path.length > 0 && path.every(adalahDokumen);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.stdout.write(hanyaDokumen(readFileSync(0, 'utf8')) ? 'true\n' : 'false\n');
}
