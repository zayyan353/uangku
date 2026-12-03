import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { adalahDokumen, hanyaDokumen } from '../.github/scripts/hanya-dokumen.mjs';

const SKRIP = fileURLToPath(new URL('../.github/scripts/hanya-dokumen.mjs', import.meta.url));

describe('MW-139 hanya dokumen', () => {
  it('menganggap perubahan .md di luar kode situs sebagai dokumen saja', () => {
    expect(hanyaDokumen('MICRO_TASKS.md\n')).toBe(true);
    expect(hanyaDokumen('README.md\nAGENTS.md\ndocs/archive/KERANGKA_HALAMAN.md\n.github/catatan.md\n')).toBe(true);
    expect(hanyaDokumen('README.md\r\nMICRO_TASKS.md\r\n')).toBe(true);
  });

  it('menjalankan tes browser bila ada satu saja file bukan dokumen', () => {
    expect(hanyaDokumen('README.md\nsrc/App.tsx\n')).toBe(false);
    expect(hanyaDokumen('MICRO_TASKS.md\n.github/workflows/ci.yml\n')).toBe(false);
    expect(hanyaDokumen('package-lock.json\n')).toBe(false);
    expect(hanyaDokumen('tests/ux_browser.py\n')).toBe(false);
    expect(hanyaDokumen('docs/gambar.png\n')).toBe(false);
  });

  it('tidak menganggap .md yang bisa ikut dibangun atau disalin ke situs sebagai dokumen', () => {
    expect(adalahDokumen('src/lib/bantuan.md')).toBe(false);
    expect(adalahDokumen('public/catatan.md')).toBe(false);
    expect(adalahDokumen('docs/src/catatan.md')).toBe(true);
  });

  it('gagal ke arah aman untuk daftar kosong dan nama yang aneh', () => {
    expect(hanyaDokumen('')).toBe(false);
    expect(hanyaDokumen('\n')).toBe(false);
    expect(adalahDokumen('"docs/caf\\303\\251.md"')).toBe(false);
    expect(adalahDokumen('docs/dua kata.md')).toBe(false);
    expect(adalahDokumen('README.md.bak')).toBe(false);
    expect(adalahDokumen('README.MD')).toBe(false);
    expect(adalahDokumen('.md')).toBe(false);
  });

  it('mencetak true/false dari stdin, seperti yang dibaca job Jenis perubahan', () => {
    const jalankan = (masukan) => execFileSync(process.execPath, [SKRIP], { input: masukan, encoding: 'utf8' });
    expect(jalankan('README.md\nMICRO_TASKS.md\n')).toBe('true\n');
    expect(jalankan('README.md\nsrc/main.tsx\n')).toBe('false\n');
    expect(jalankan('')).toBe('false\n');
  });
});
