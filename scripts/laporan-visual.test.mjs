import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { bacaHasil, susunLaporan } from '../.github/scripts/laporan-visual.mjs';

const hasil = (changed) => ({ dist_sha256: 'a'.repeat(64), max_diff: 0, changed_pixels: changed });

describe('MW-155c laporan perbandingan tangkapan layar', () => {
  it('melaporkan semua gambar sama tanpa peringatan', () => {
    const laporan = susunLaporan({
      hasil: hasil({ 'ringkasan-1440-light.png': 0, 'dompet-390-dark.png': 0 }),
      statusAcuan: 0,
      statusKandidat: 0,
    });
    expect(laporan.anotasi).toEqual({ jenis: 'notice', pesan: expect.stringContaining('2/2') });
    expect(laporan.ringkasan).toContain('| `dompet-390-dark.png` | 0 |');
    expect(laporan.ringkasan).toContain('Laporan saja');
  });

  it('memberi peringatan, bukan kegagalan, saat ada piksel yang berubah', () => {
    const laporan = susunLaporan({
      hasil: hasil({ 'ringkasan-1440-light.png': 0, 'transaksi-390-dark.png': 37 }),
      statusAcuan: 0,
      statusKandidat: 1,
    });
    expect(laporan.anotasi.jenis).toBe('warning');
    expect(laporan.anotasi.pesan).toContain('1 dari 2');
    expect(laporan.ringkasan).toContain('| `transaksi-390-dark.png` | 37 |');
    // Gambar yang berubah ditulis lebih dulu.
    expect(laporan.ringkasan.indexOf('transaksi-390-dark')).toBeLessThan(laporan.ringkasan.indexOf('ringkasan-1440-light'));
  });

  it('membedakan kegagalan pengambilan dari perbedaan tampilan', () => {
    const acuan = susunLaporan({ hasil: null, statusAcuan: 1, statusKandidat: null });
    expect(acuan.anotasi.jenis).toBe('warning');
    expect(acuan.anotasi.pesan).toMatch(/main/);
    const kandidat = susunLaporan({ hasil: null, statusAcuan: 0, statusKandidat: 1 });
    expect(kandidat.anotasi.pesan).toMatch(/pull request/);
    // JSON ada tetapi kodenya bukan 0/1: tetap dianggap gagal, tidak dianggap "semua sama".
    const aneh = susunLaporan({ hasil: hasil({ 'a.png': 0 }), statusAcuan: 0, statusKandidat: 2 });
    expect(aneh.anotasi.jenis).toBe('warning');
    expect(aneh.anotasi.pesan).not.toMatch(/sama/);
  });

  it('tidak menganggap hasil tanpa gambar sebagai lulus', () => {
    const kosong = susunLaporan({ hasil: hasil({}), statusAcuan: 0, statusKandidat: 0 });
    expect(kosong.anotasi.jenis).toBe('warning');
    const tanpaPembanding = susunLaporan({ hasil: hasil({ 'a.png': null }), statusAcuan: 0, statusKandidat: 0 });
    expect(tanpaPembanding.anotasi.jenis).toBe('warning');
  });
});

describe('MW-155c membaca folder hasil', () => {
  let folder;
  afterEach(() => folder && rmSync(folder, { recursive: true, force: true }));

  it('membaca status dan JSON, dan tahan terhadap berkas yang hilang atau rusak', () => {
    folder = mkdtempSync(join(tmpdir(), 'visual-'));
    expect(bacaHasil(folder)).toEqual({ hasil: null, statusAcuan: null, statusKandidat: null });
    writeFileSync(join(folder, 'status-acuan'), '0\n');
    writeFileSync(join(folder, 'status-kandidat'), '1\n');
    writeFileSync(join(folder, 'hasil.json'), 'Traceback: bukan JSON');
    expect(bacaHasil(folder)).toEqual({ hasil: null, statusAcuan: 0, statusKandidat: 1 });
    writeFileSync(join(folder, 'hasil.json'), JSON.stringify(hasil({ 'a.png': 3 })));
    expect(bacaHasil(folder).hasil.changed_pixels).toEqual({ 'a.png': 3 });
    expect(readFileSync(join(folder, 'status-acuan'), 'utf8')).toBe('0\n');
  });
});
