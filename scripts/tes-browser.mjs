// Menjalankan tes browser Python (tests/*.py) di PC atau sesi agen tanpa CI.
//
//   npm run tes-browser:siapkan                       sekali: pasang Python Playwright + browser
//   npm run tes-browser -- source_browser.py --mobile satu suite terhadap build produksi baru
//   npm run tes-browser -- ux                         nama pendek: ux -> ux_browser.py
//   npm run tes-browser -- --tanpa-build ux           pakai dist/ yang sudah ada
//   npm run tes-browser -- --kelompok 3               satu kelompok CI dari tests/daftar-suite.json
//
// Semua yang dipasang ada di folder `.venv-browser/` (diabaikan Git): lingkungan
// Python, paket Playwright, dan unduhan browser. Menghapus folder itu
// membatalkan seluruh penyiapan. Skrip ini tidak menyentuh data aplikasi:
// suite memakai context browser baru dan data sintetis, dan preview berjalan
// di port 4173, bukan port 4180 yang dipakai aplikasi sehari-hari.

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { daftarRepo, jalankanRencana, rencanaKelompok } from './suite-browser.mjs';

/** Harus sama dengan versi yang dipasang `.github/workflows/ci.yml`. */
export const VERSI_PLAYWRIGHT = '1.64.1';
/** Versi Python yang dipakai CI; dipakai bila `uv` tersedia untuk menyiapkannya. */
export const VERSI_PYTHON = '3.12';
export const FOLDER_VENV = '.venv-browser';
export const PORT_BAWAAN = 4173;
const BROWSER = ['chromium', 'firefox', 'webkit'];
/** Modul pendukung di tests/ yang bukan suite. */
const BUKAN_SUITE = new Set(['browser_support.py', 'full_backup_browser.py']);

const PETUNJUK = `Pemakaian:
  npm run tes-browser:siapkan [-- --paket-sistem]
  npm run tes-browser -- [--tanpa-build] <suite> [argumen suite]
  npm run tes-browser -- [--tanpa-build] --kelompok <n>

Contoh:
  npm run tes-browser -- source_browser.py --mobile
  npm run tes-browser -- ux
  npm run tes-browser -- --kelompok 3`;

/** Berkas suite di tests/: semua .py kecuali modul pendukung. */
export function daftarSuite(berkas) {
  return berkas.filter((nama) => nama.endsWith('.py') && !BUKAN_SUITE.has(nama)).sort();
}

/** `ux`, `ux_browser`, atau `ux_browser.py` menjadi nama berkas suite; selain itu galat. */
export function namaSuite(masukan, daftar) {
  const polos = masukan.replace(/^tests[\\/]/, '');
  const calon = [polos, `${polos}.py`, `${polos}_browser.py`];
  const cocok = calon.find((nama) => daftar.includes(nama));
  if (!cocok) throw new Error(`Suite "${masukan}" tidak ada. Pilihan: ${daftar.join(', ')}`);
  return cocok;
}

/** Memisahkan perintah, pilihan skrip ini, nama suite, dan argumen untuk suite. */
export function bacaArgumen(argv) {
  if (argv[0] === 'siapkan') {
    const sisa = argv.slice(1);
    const asing = sisa.find((a) => a !== '--paket-sistem');
    if (asing) throw new Error(`Pilihan "${asing}" tidak dikenal untuk siapkan.`);
    return { perintah: 'siapkan', paketSistem: sisa.includes('--paket-sistem') };
  }
  let tanpaBuild = false;
  let kelompok;
  let i = 0;
  for (; i < argv.length && argv[i].startsWith('--'); i += 1) {
    if (argv[i] === '--tanpa-build') tanpaBuild = true;
    else if (argv[i] === '--kelompok') {
      kelompok = argv[i + 1];
      if (!kelompok || kelompok.startsWith('--')) throw new Error('--kelompok butuh nomor kelompok.');
      i += 1;
    } else throw new Error(`Pilihan "${argv[i]}" tidak dikenal sebelum nama suite.`);
  }
  if (kelompok !== undefined) {
    if (i < argv.length) throw new Error('--kelompok menjalankan seluruh kelompok; jangan tambahkan nama suite atau argumen.');
    return { perintah: 'kelompok', tanpaBuild, kelompok };
  }
  if (i >= argv.length) throw new Error('Nama suite belum disebut.');
  return { perintah: 'jalankan', tanpaBuild, suite: argv[i], argumenSuite: argv.slice(i + 1) };
}

/** Python di dalam lingkungan `.venv-browser/`. */
export function pythonVenv(akar, platform = process.platform) {
  return platform === 'win32'
    ? join(akar, FOLDER_VENV, 'Scripts', 'python.exe')
    : join(akar, FOLDER_VENV, 'bin', 'python');
}

/** Unduhan browser ikut di folder yang sama, kecuali pemakai sudah menentukan tempat lain. */
export function lingkungan(akar, env) {
  return {
    ...env,
    PLAYWRIGHT_BROWSERS_PATH: env.PLAYWRIGHT_BROWSERS_PATH || join(akar, FOLDER_VENV, 'browsers'),
  };
}

export function mesinBrowser(env) {
  const nama = (env.UANGKU_BROWSER || 'chromium').trim().toLowerCase() || 'chromium';
  if (!BROWSER.includes(nama)) throw new Error(`UANGKU_BROWSER harus salah satu dari ${BROWSER.join(', ')}, bukan "${nama}".`);
  return nama;
}

export function portTes(env) {
  if (!env.UANGKU_TEST_PORT) return PORT_BAWAAN;
  const port = Number(env.UANGKU_TEST_PORT);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('UANGKU_TEST_PORT harus bilangan bulat 1024-65535.');
  if (port === 4180) throw new Error('Port 4180 dipakai aplikasi sehari-hari; pilih port lain untuk tes.');
  return port;
}

/**
 * Langkah penyiapan sebagai daftar [program, ...argumen]. Dengan `uv`, Python
 * 3.12 diunduh sendiri sehingga sama dengan CI apa pun Python bawaan mesinnya.
 */
export function rencanaSiapkan({ akar, adaUv, adaVenv, pythonSistem, browser, paketSistem, platform = process.platform }) {
  const py = pythonVenv(akar, platform);
  const venv = join(akar, FOLDER_VENV);
  const paket = `playwright==${VERSI_PLAYWRIGHT}`;
  const langkah = [];
  if (adaUv) {
    if (!adaVenv) langkah.push(['uv', 'venv', '--python', VERSI_PYTHON, venv]);
    langkah.push(['uv', 'pip', 'install', '--python', py, paket]);
  } else {
    if (!pythonSistem) throw new Error(`Tidak ada uv maupun Python. Pasang uv, atau Python ${VERSI_PYTHON} ke atas.`);
    if (!adaVenv) langkah.push([pythonSistem, '-m', 'venv', venv]);
    langkah.push([py, '-m', 'pip', 'install', '--disable-pip-version-check', paket]);
  }
  langkah.push([py, '-m', 'playwright', 'install', ...(paketSistem ? ['--with-deps'] : []), browser]);
  return langkah;
}

/** Argumen untuk suite; bukti disimpan di test-results/ (diabaikan Git) bila tidak ditentukan. */
export function argumenUntukSuite(suite, argumenSuite) {
  if (argumenSuite.some((a) => a === '--output' || a.startsWith('--output='))) return argumenSuite;
  const nama = suite.replace(/\.py$/, '') + (argumenSuite.includes('--mobile') ? '-mobile' : '');
  return [...argumenSuite, '--output', join('test-results', nama)];
}

const AKAR = resolve(dirname(fileURLToPath(import.meta.url)), '..');

class PortDipakai extends Error {}

function ada(program) {
  return spawnSync(program, ['--version'], { stdio: 'ignore' }).status === 0;
}

function jalankan([program, ...argumen], env) {
  console.log(`> ${[program, ...argumen].join(' ')}`);
  const hasil = spawnSync(program, argumen, { cwd: AKAR, env, stdio: 'inherit' });
  if (hasil.status !== 0) throw new Error(`Gagal (kode ${hasil.status ?? hasil.signal ?? hasil.error?.message}): ${program}`);
}

function siapkan({ paketSistem }) {
  const env = lingkungan(AKAR, process.env);
  const langkah = rencanaSiapkan({
    akar: AKAR,
    adaUv: ada('uv'),
    adaVenv: existsSync(pythonVenv(AKAR)),
    pythonSistem: ['python3', 'python'].find(ada),
    browser: mesinBrowser(process.env),
    paketSistem,
  });
  for (const satu of langkah) jalankan(satu, env);
  console.log(`Siap. Jalankan misalnya: npm run tes-browser -- ux\nUntuk membatalkan penyiapan, hapus folder ${FOLDER_VENV}.`);
}

async function tungguPreview(url, preview) {
  const dist = readFileSync(join(AKAR, 'dist', 'index.html'));
  for (let i = 0; i < 120; i += 1) {
    if (preview.exitCode !== null) throw new Error(`Preview berhenti sendiri (kode ${preview.exitCode}). Port sudah dipakai? Atur UANGKU_TEST_PORT.`);
    try {
      const jawaban = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (jawaban.ok) {
        // Server lama di port yang sama akan menjawab dengan isi lain; jangan diuji.
        if (dist.equals(Buffer.from(await jawaban.arrayBuffer()))) return;
        throw new PortDipakai(`${url} dijawab server lain, bukan build ini. Hentikan server itu atau atur UANGKU_TEST_PORT.`);
      }
    } catch (galat) {
      if (galat instanceof PortDipakai) throw galat;
    }
    await new Promise((selesai) => setTimeout(selesai, 250));
  }
  throw new Error('Preview produksi tidak menyala dalam 30 detik.');
}

/** Satu suite, atau satu kelompok CI dari tests/daftar-suite.json, sebagai daftar argumen Python. */
function rencanaUji(argumen) {
  if (argumen.perintah === 'kelompok') {
    const browser = mesinBrowser(process.env);
    return rencanaKelompok(daftarRepo(), argumen.kelompok, browser, `test-results/kelompok-${argumen.kelompok}-${browser}`);
  }
  const berkas = namaSuite(argumen.suite, daftarSuite(readdirSync(join(AKAR, 'tests'))));
  return [[join('tests', berkas), ...argumenUntukSuite(berkas, argumen.argumenSuite)]];
}

async function jalankanSuite(argumen) {
  const { tanpaBuild } = argumen;
  const py = pythonVenv(AKAR);
  if (!existsSync(py)) throw new Error('Lingkungan tes browser belum ada. Jalankan dulu: npm run tes-browser:siapkan');
  const rencana = rencanaUji(argumen);
  const port = portTes(process.env);
  const url = `http://127.0.0.1:${port}`;
  const vite = join(AKAR, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!existsSync(vite)) throw new Error('node_modules belum ada. Jalankan dulu: npm ci');

  if (!tanpaBuild) {
    jalankan([process.execPath, join(AKAR, 'node_modules', 'typescript', 'bin', 'tsc'), '-b'], process.env);
    jalankan([process.execPath, vite, 'build'], process.env);
  } else if (!existsSync(join(AKAR, 'dist', 'index.html'))) {
    throw new Error('dist/index.html belum ada; jalankan tanpa --tanpa-build.');
  }

  const preview = spawn(process.execPath, [vite, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    { cwd: AKAR, stdio: 'ignore' });
  try {
    await tungguPreview(url, preview);
    const env = { ...lingkungan(AKAR, process.env), UANGKU_TEST_URL: url, PYTHONUTF8: '1' };
    const kode = jalankanRencana(rencana, py, env);
    if (kode !== 0) throw new Error(`Tes browser gagal (kode ${kode}).`);
  } finally {
    preview.kill();
  }
}

async function utama() {
  try {
    const argumen = bacaArgumen(process.argv.slice(2));
    if (argumen.perintah === 'siapkan') siapkan(argumen);
    else await jalankanSuite(argumen);
  } catch (galat) {
    console.error(`${galat.message}\n\n${PETUNJUK}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await utama();
