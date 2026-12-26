import { describe, expect, it } from 'vitest';
import { bacaDaftar, daftarRepo, idKelompok, jalankanRencana, rencanaKelompok } from './suite-browser.mjs';

const contoh = (kelompok) => JSON.stringify({ kelompok });
const sah = [
  { id: 1, suite: [{ berkas: 'ux_browser.py', bukti: 'ux' }] },
  {
    id: 2,
    suite: [
      { berkas: 'source_browser.py', bukti: 'source' },
      { berkas: 'source_browser.py', argumen: ['--mobile'], bukti: 'source-mobile' },
      { berkas: 'performance_browser.py', argumen: ['--median-budget-ms', '7000'], bukti: 'performance', browser: ['chromium'] },
    ],
  },
];

describe('rencanaKelompok', () => {
  const daftar = bacaDaftar(contoh(sah));

  it('menyusun argumen Python per suite dengan folder bukti masing-masing', () => {
    expect(rencanaKelompok(daftar, '2', 'chromium', '/tmp/bukti')).toEqual([
      ['tests/source_browser.py', '--output', '/tmp/bukti/source'],
      ['tests/source_browser.py', '--mobile', '--output', '/tmp/bukti/source-mobile'],
      ['tests/performance_browser.py', '--median-budget-ms', '7000', '--output', '/tmp/bukti/performance'],
    ]);
  });

  it('melewati suite yang dibatasi ke mesin lain', () => {
    expect(rencanaKelompok(daftar, 2, 'webkit', 'b').map(a => a[0])).toEqual(['tests/source_browser.py', 'tests/source_browser.py']);
  });

  it('menolak kelompok dan browser yang tidak dikenal', () => {
    expect(() => rencanaKelompok(daftar, '4', 'chromium', 'b')).toThrow(/Kelompok tes '4' tidak dikenal\. Pilihan: 1, 2/);
    expect(() => rencanaKelompok(daftar, '', 'chromium', 'b')).toThrow(/tidak dikenal/);
    expect(() => rencanaKelompok(daftar, '1', 'safari', 'b')).toThrow(/Browser "safari" tidak dikenal/);
  });

  it('menolak kelompok yang tidak punya suite untuk mesin itu, alih-alih lulus tanpa tes', () => {
    const hanyaChromium = bacaDaftar(contoh([{ id: 1, suite: [{ berkas: 'performance_browser.py', bukti: 'p', browser: ['chromium'] }] }]));
    expect(rencanaKelompok(hanyaChromium, 1, 'chromium', 'b')).toHaveLength(1);
    expect(() => rencanaKelompok(hanyaChromium, 1, 'firefox', 'b')).toThrow(/Kelompok 1 tidak punya suite untuk firefox/);
  });
});

describe('bacaDaftar', () => {
  it('menolak daftar yang ganjil alih-alih melewatinya diam-diam', () => {
    expect(() => bacaDaftar('{}')).toThrow(/tidak punya kelompok/);
    expect(() => bacaDaftar(contoh([{ id: 1, suite: [] }]))).toThrow(/Kelompok 1 kosong/);
    expect(() => bacaDaftar(contoh([sah[0], { ...sah[0], suite: [{ berkas: 'a_browser.py', bukti: 'a' }] }]))).toThrow(/ganda: 1/);
    expect(() => bacaDaftar(contoh([{ id: 1, suite: [{ berkas: '../x.py', bukti: 'x' }] }]))).toThrow(/berkas suite tidak sah/);
    expect(() => bacaDaftar(contoh([{ id: 1, suite: [{ berkas: 'x.py', bukti: '../x' }] }]))).toThrow(/Folder bukti tidak sah/);
    expect(() => bacaDaftar(contoh([{ id: 1, suite: [{ berkas: 'x.py', bukti: 'x', argumen: ['$(id)'] }] }]))).toThrow(/Argumen tidak sah/);
    expect(() => bacaDaftar(contoh([{ id: 1, suite: [{ berkas: 'x.py', bukti: 'x', argumen: ['--output', 'y'] }] }]))).toThrow(/diatur dari "bukti"/);
    expect(() => bacaDaftar(contoh([{ id: 1, suite: [{ berkas: 'x.py', bukti: 'x', browser: ['edge'] }] }]))).toThrow(/browser tidak sah/);
    expect(() => bacaDaftar(contoh([{ id: 1, suite: [{ berkas: 'x.py', bukti: 'x' }, { berkas: 'y.py', bukti: 'x' }] }]))).toThrow(/"x" dipakai lebih dari satu/);
  });

  it('menerima daftar repo', () => {
    const daftar = daftarRepo();
    expect(idKelompok(daftar)).toEqual([1, 2, 3, 4]);
    for (const id of idKelompok(daftar)) expect(rencanaKelompok(daftar, id, 'webkit', 'b').length).toBeGreaterThan(0);
  });
});

describe('jalankanRencana', () => {
  it('berhenti di suite pertama yang gagal dan meneruskan kodenya', () => {
    const node = process.execPath;
    const log = [];
    const asli = console.log;
    console.log = (baris) => log.push(baris);
    try {
      expect(jalankanRencana([['-e', 'process.exit(0)'], ['-e', 'process.exit(3)'], ['-e', 'process.exit(0)']], node)).toBe(3);
      expect(jalankanRencana([['-e', 'process.exit(0)']], node)).toBe(0);
    } finally {
      console.log = asli;
    }
    expect(log).toHaveLength(3);
  });
});
