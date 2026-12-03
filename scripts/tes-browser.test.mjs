import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  FOLDER_VENV, VERSI_PLAYWRIGHT, VERSI_PYTHON, argumenUntukSuite, bacaArgumen, daftarSuite,
  lingkungan, mesinBrowser, namaSuite, portTes, pythonVenv, rencanaSiapkan,
} from './tes-browser.mjs';
import { daftarRepo } from './suite-browser.mjs';

const AKAR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const baca = (...bagian) => readFileSync(join(AKAR, ...bagian), 'utf8');

describe('selaras dengan repo', () => {
  it('memasang versi Playwright dan Python yang sama dengan CI', () => {
    const ci = baca('.github', 'workflows', 'ci.yml');
    const versi = [...ci.matchAll(/pip install playwright==([\d.]+)/g)].map((m) => m[1]);
    expect(versi.length).toBeGreaterThan(0);
    expect(new Set(versi)).toEqual(new Set([VERSI_PLAYWRIGHT]));
    expect(ci).toContain(`python-version: '${VERSI_PYTHON}'`);
  });

  it('punya skrip npm dan folder penyiapan yang diabaikan Git', () => {
    const paket = JSON.parse(baca('package.json'));
    expect(paket.scripts['tes-browser']).toBe('node scripts/tes-browser.mjs');
    expect(paket.scripts['tes-browser:siapkan']).toBe('node scripts/tes-browser.mjs siapkan');
    expect(baca('.gitignore').split(/\r?\n/)).toContain(`${FOLDER_VENV}/`);
  });

  it('mengenali setiap suite yang dijalankan CI (daftar tests/daftar-suite.json)', () => {
    const suite = daftarSuite(readdirSync(join(AKAR, 'tests')));
    const diCi = new Set(daftarRepo().kelompok.flatMap((k) => k.suite.map((s) => s.berkas)));
    expect(diCi.size).toBeGreaterThan(10);
    for (const nama of diCi) expect(suite).toContain(nama);
    expect(suite).not.toContain('browser_support.py');
    expect(suite).not.toContain('full_backup_browser.py');
  });
});

describe('namaSuite', () => {
  const daftar = ['browser_smoke.py', 'source_browser.py', 'ux_browser.py'];

  it('menerima nama lengkap, tanpa akhiran, nama pendek, dan awalan tests/', () => {
    expect(namaSuite('ux_browser.py', daftar)).toBe('ux_browser.py');
    expect(namaSuite('ux_browser', daftar)).toBe('ux_browser.py');
    expect(namaSuite('ux', daftar)).toBe('ux_browser.py');
    expect(namaSuite('browser_smoke', daftar)).toBe('browser_smoke.py');
    expect(namaSuite('tests/source_browser.py', daftar)).toBe('source_browser.py');
    expect(namaSuite('tests\\source', daftar)).toBe('source_browser.py');
  });

  it('menolak nama yang tidak ada di daftar, termasuk jalur ke luar tests/', () => {
    expect(() => namaSuite('tidak_ada', daftar)).toThrow(/tidak ada\. Pilihan: browser_smoke\.py/);
    expect(() => namaSuite('../scripts/peta-kode.mjs', daftar)).toThrow(/tidak ada/);
    expect(() => namaSuite('browser_support', daftar)).toThrow(/tidak ada/);
  });
});

describe('bacaArgumen', () => {
  it('memisahkan pilihan skrip, suite, dan argumen suite', () => {
    expect(bacaArgumen(['source_browser.py', '--mobile'])).toEqual(
      { perintah: 'jalankan', tanpaBuild: false, suite: 'source_browser.py', argumenSuite: ['--mobile'] });
    expect(bacaArgumen(['--tanpa-build', 'ux'])).toEqual(
      { perintah: 'jalankan', tanpaBuild: true, suite: 'ux', argumenSuite: [] });
  });

  it('mengenali satu kelompok CI, dengan atau tanpa build', () => {
    expect(bacaArgumen(['--kelompok', '3'])).toEqual({ perintah: 'kelompok', tanpaBuild: false, kelompok: '3' });
    expect(bacaArgumen(['--tanpa-build', '--kelompok', '1'])).toEqual({ perintah: 'kelompok', tanpaBuild: true, kelompok: '1' });
    expect(() => bacaArgumen(['--kelompok'])).toThrow(/butuh nomor kelompok/);
    expect(() => bacaArgumen(['--kelompok', '--tanpa-build'])).toThrow(/butuh nomor kelompok/);
    expect(() => bacaArgumen(['--kelompok', '1', 'ux'])).toThrow(/jangan tambahkan nama suite/);
  });

  it('mengenali siapkan dengan dan tanpa paket sistem', () => {
    expect(bacaArgumen(['siapkan'])).toEqual({ perintah: 'siapkan', paketSistem: false });
    expect(bacaArgumen(['siapkan', '--paket-sistem'])).toEqual({ perintah: 'siapkan', paketSistem: true });
  });

  it('menolak masukan yang tidak lengkap atau tidak dikenal', () => {
    expect(() => bacaArgumen([])).toThrow(/Nama suite belum disebut/);
    expect(() => bacaArgumen(['--tanpa-build'])).toThrow(/Nama suite belum disebut/);
    expect(() => bacaArgumen(['--mobile', 'ux'])).toThrow(/"--mobile" tidak dikenal/);
    expect(() => bacaArgumen(['siapkan', '--lain'])).toThrow(/"--lain" tidak dikenal/);
  });
});

describe('lingkungan', () => {
  it('menaruh Python dan unduhan browser di dalam folder penyiapan', () => {
    expect(pythonVenv('/repo', 'linux')).toBe(join('/repo', FOLDER_VENV, 'bin', 'python'));
    expect(pythonVenv('/repo', 'win32')).toBe(join('/repo', FOLDER_VENV, 'Scripts', 'python.exe'));
    expect(lingkungan('/repo', { A: '1' })).toEqual(
      { A: '1', PLAYWRIGHT_BROWSERS_PATH: join('/repo', FOLDER_VENV, 'browsers') });
  });

  it('menghormati tempat browser yang sudah ditentukan pemakai', () => {
    expect(lingkungan('/repo', { PLAYWRIGHT_BROWSERS_PATH: '/lain' }).PLAYWRIGHT_BROWSERS_PATH).toBe('/lain');
  });

  it('memilih mesin browser seperti harness Python', () => {
    expect(mesinBrowser({})).toBe('chromium');
    expect(mesinBrowser({ UANGKU_BROWSER: ' WebKit ' })).toBe('webkit');
    expect(() => mesinBrowser({ UANGKU_BROWSER: 'safari' })).toThrow(/UANGKU_BROWSER/);
  });

  it('memakai port 4173 dan menolak port aplikasi sehari-hari', () => {
    expect(portTes({})).toBe(4173);
    expect(portTes({ UANGKU_TEST_PORT: '4199' })).toBe(4199);
    expect(() => portTes({ UANGKU_TEST_PORT: '4180' })).toThrow(/4180/);
    expect(() => portTes({ UANGKU_TEST_PORT: 'abc' })).toThrow(/bilangan bulat/);
    expect(() => portTes({ UANGKU_TEST_PORT: '80' })).toThrow(/bilangan bulat/);
  });
});

describe('rencanaSiapkan', () => {
  const dasar = { akar: '/repo', adaVenv: false, browser: 'chromium', paketSistem: false, platform: 'linux' };
  const py = join('/repo', FOLDER_VENV, 'bin', 'python');
  const venv = join('/repo', FOLDER_VENV);

  it('dengan uv: Python CI, lalu Playwright bersemat versi, lalu browser', () => {
    expect(rencanaSiapkan({ ...dasar, adaUv: true })).toEqual([
      ['uv', 'venv', '--python', VERSI_PYTHON, venv],
      ['uv', 'pip', 'install', '--python', py, `playwright==${VERSI_PLAYWRIGHT}`],
      [py, '-m', 'playwright', 'install', 'chromium'],
    ]);
  });

  it('tanpa uv: venv dan pip dari Python yang ada', () => {
    expect(rencanaSiapkan({ ...dasar, adaUv: false, pythonSistem: 'python3' })).toEqual([
      ['python3', '-m', 'venv', venv],
      [py, '-m', 'pip', 'install', '--disable-pip-version-check', `playwright==${VERSI_PLAYWRIGHT}`],
      [py, '-m', 'playwright', 'install', 'chromium'],
    ]);
  });

  it('tidak membuat ulang lingkungan yang sudah ada, dan meneruskan paket sistem serta mesin lain', () => {
    const langkah = rencanaSiapkan({ ...dasar, adaUv: true, adaVenv: true, browser: 'webkit', paketSistem: true });
    expect(langkah.map((l) => l.slice(0, 2).join(' '))).toEqual(['uv pip', `${py} -m`]);
    expect(langkah.at(-1)).toEqual([py, '-m', 'playwright', 'install', '--with-deps', 'webkit']);
  });

  it('gagal dengan pesan jelas bila tidak ada uv maupun Python', () => {
    expect(() => rencanaSiapkan({ ...dasar, adaUv: false, pythonSistem: undefined })).toThrow(/uv maupun Python/);
  });
});

describe('argumenUntukSuite', () => {
  it('menambah folder bukti di test-results bila belum ditentukan', () => {
    expect(argumenUntukSuite('ux_browser.py', [])).toEqual(['--output', join('test-results', 'ux_browser')]);
    expect(argumenUntukSuite('source_browser.py', ['--mobile'])).toEqual(
      ['--mobile', '--output', join('test-results', 'source_browser-mobile')]);
  });

  it('tidak menimpa --output dari pemakai', () => {
    expect(argumenUntukSuite('ux_browser.py', ['--output', 'x'])).toEqual(['--output', 'x']);
    expect(argumenUntukSuite('ux_browser.py', ['--output=x'])).toEqual(['--output=x']);
  });
});
