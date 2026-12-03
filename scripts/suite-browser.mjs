// Membaca tests/daftar-suite.json, satu-satunya daftar suite tes browser, dan menjalankan satu kelompoknya.
//
//   node scripts/suite-browser.mjs <kelompok> <browser> <folder-bukti>
//
// Dipakai job browser di .github/workflows/ci.yml (dengan `python` dari setup-python) dan oleh
// `npm run tes-browser -- --kelompok <n>` (scripts/tes-browser.mjs, dengan Python di .venv-browser/).
// Suite dijalankan berurutan; suite pertama yang gagal menghentikan kelompok dan kodenya diteruskan,
// sama seperti daftar perintah di skrip bash CI sebelumnya.

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const BROWSER = ['chromium', 'firefox', 'webkit'];
export const BERKAS_DAFTAR = join('tests', 'daftar-suite.json');

const NAMA_SUITE = /^[a-z][a-z0-9_]*\.py$/;
const NAMA_BUKTI = /^[a-z0-9][a-z0-9-]*$/;
const ARGUMEN = /^[A-Za-z0-9][A-Za-z0-9.=-]*$|^--[a-z][a-z0-9-]*$/;

/** Memeriksa isi daftar dan mengembalikannya. Isi yang ganjil adalah galat, bukan dilewati diam-diam. */
export function bacaDaftar(teks) {
  const daftar = JSON.parse(teks);
  if (!Array.isArray(daftar?.kelompok) || daftar.kelompok.length === 0) throw new Error('Daftar suite tidak punya kelompok.');
  const id = new Set();
  for (const kelompok of daftar.kelompok) {
    if (!Number.isInteger(kelompok.id) || kelompok.id < 1 || id.has(kelompok.id)) throw new Error(`Id kelompok tidak sah atau ganda: ${kelompok.id}`);
    id.add(kelompok.id);
    if (!Array.isArray(kelompok.suite) || kelompok.suite.length === 0) throw new Error(`Kelompok ${kelompok.id} kosong.`);
    for (const suite of kelompok.suite) {
      if (!NAMA_SUITE.test(suite.berkas ?? '')) throw new Error(`Nama berkas suite tidak sah: ${suite.berkas}`);
      if (!NAMA_BUKTI.test(suite.bukti ?? '')) throw new Error(`Folder bukti tidak sah untuk ${suite.berkas}: ${suite.bukti}`);
      const argumen = suite.argumen ?? [];
      if (!Array.isArray(argumen) || !argumen.every(a => typeof a === 'string' && ARGUMEN.test(a))) throw new Error(`Argumen tidak sah untuk ${suite.berkas}.`);
      if (argumen.some(a => a === '--output' || a.startsWith('--output='))) throw new Error(`--output untuk ${suite.berkas} diatur dari "bukti", bukan dari argumen.`);
      const mesin = suite.browser ?? BROWSER;
      if (!Array.isArray(mesin) || mesin.length === 0 || !mesin.every(b => BROWSER.includes(b))) throw new Error(`Daftar browser tidak sah untuk ${suite.berkas}.`);
    }
  }
  const bukti = daftar.kelompok.flatMap(kelompok => kelompok.suite.map(suite => suite.bukti));
  const ganda = bukti.find((nama, i) => bukti.indexOf(nama) !== i);
  if (ganda) throw new Error(`Folder bukti "${ganda}" dipakai lebih dari satu suite.`);
  return daftar;
}

export function idKelompok(daftar) {
  return daftar.kelompok.map(kelompok => kelompok.id);
}

/** Suite satu kelompok untuk satu mesin, sebagai argumen Python: [jalur suite, ...argumen, --output, folder]. */
export function rencanaKelompok(daftar, kelompok, browser, folderBukti) {
  if (!BROWSER.includes(browser)) throw new Error(`Browser "${browser}" tidak dikenal. Pilihan: ${BROWSER.join(', ')}`);
  const satu = daftar.kelompok.find(k => String(k.id) === String(kelompok));
  if (!satu) throw new Error(`Kelompok tes '${kelompok}' tidak dikenal. Pilihan: ${idKelompok(daftar).join(', ')}`);
  const rencana = satu.suite
    .filter(suite => (suite.browser ?? BROWSER).includes(browser))
    .map(suite => [`tests/${suite.berkas}`, ...(suite.argumen ?? []), '--output', `${folderBukti}/${suite.bukti}`]);
  // Job tanpa satu suite pun akan lulus tanpa menguji apa-apa, padahal job ini gerbang publikasi.
  if (rencana.length === 0) throw new Error(`Kelompok ${satu.id} tidak punya suite untuk ${browser}.`);
  return rencana;
}

const AKAR = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function daftarRepo() {
  return bacaDaftar(readFileSync(join(AKAR, BERKAS_DAFTAR), 'utf8'));
}

/** Menjalankan rencana dengan `python`; berhenti di suite pertama yang gagal. Mengembalikan kode keluar. */
export function jalankanRencana(rencana, python, env = process.env) {
  for (const argumen of rencana) {
    console.log(`> ${[python, ...argumen].join(' ')}`);
    const hasil = spawnSync(python, argumen, { cwd: AKAR, env, stdio: 'inherit' });
    if (hasil.status !== 0) {
      console.error(`Gagal (kode ${hasil.status ?? hasil.signal ?? hasil.error?.message}): ${argumen[0]}`);
      return hasil.status || 1;
    }
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [kelompok, browser, folderBukti, ...sisa] = process.argv.slice(2);
    if (!kelompok || !browser || !folderBukti || sisa.length > 0) throw new Error('Pemakaian: node scripts/suite-browser.mjs <kelompok> <browser> <folder-bukti>');
    process.exitCode = jalankanRencana(rencanaKelompok(daftarRepo(), kelompok, browser, folderBukti), 'python');
  } catch (galat) {
    console.error(`::error::${galat.message}`);
    process.exitCode = 1;
  }
}
