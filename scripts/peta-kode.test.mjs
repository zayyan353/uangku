import { describe, expect, it } from 'vitest';
import { buatPetaKode, ringkasPerFolder } from './peta-kode.mjs';

/** Hasil dependency-cruiser tiruan: hanya bidang yang dibaca skrip. */
function modul(source, tujuan = []) {
  return {
    source,
    dependencies: tujuan.map((t) => (typeof t === 'string' ? { resolved: t, module: t } : t)),
  };
}

const npm = (resolved, module, tipe = ['npm', 'import']) => ({ resolved, module, dependencyTypes: tipe });

const contoh = {
  modules: [
    modul('src/main.tsx', ['src/App.tsx', 'src/styles.css', npm('node_modules/react-dom/client.js', 'react-dom/client')]),
    modul('src/App.tsx', [
      'src/components/Tabel.tsx',
      'src/components/Modal.tsx',
      'src/lib/uang.ts',
      npm('node_modules/react/index.js', 'react'),
    ]),
    modul('src/styles.css'),
    modul('src/components/Tabel.tsx', ['src/components/Modal.tsx', 'src/lib/uang.ts', 'src/hooks/useData.ts']),
    modul('src/components/Modal.tsx', [npm('node_modules/@scope/ikon/dist/index.js', '@scope/ikon/kecil')]),
    modul('src/components/Modal.test.tsx', ['src/components/Modal.tsx', npm('node_modules/vitest/dist/index.js', 'vitest', ['npm-dev', 'import'])]),
    modul('src/hooks/useData.ts', ['src/lib/uang.ts', 'src/lib/uang.ts']),
    modul('src/lib/uang.ts', ['src/lib/angka.ts', { resolved: 'crypto', module: 'crypto', dependencyTypes: ['core', 'import'] }]),
    modul('src/lib/angka.ts'),
    modul('src/lib/angka.test.ts', ['src/lib/angka.ts', 'src/lib/testing/data.ts']),
    modul('src/lib/testing/data.ts', ['src/lib/angka.ts']),
    modul('vite.config.ts'),
    modul('node_modules/react/index.js'),
  ],
};

describe('ringkasPerFolder', () => {
  const ringkas = ringkasPerFolder(contoh);

  it('menghitung berkas produksi dan berkas tes per folder', () => {
    expect(ringkas.folder).toEqual([
      { nama: 'src', berkas: 3, tes: 0, imporDalam: 2 },
      { nama: 'src/components', berkas: 2, tes: 1, imporDalam: 1 },
      { nama: 'src/hooks', berkas: 1, tes: 0, imporDalam: 0 },
      { nama: 'src/lib', berkas: 2, tes: 1, imporDalam: 1 },
      { nama: 'src/lib/testing', berkas: 0, tes: 1, imporDalam: 0 },
    ]);
  });

  it('menjumlahkan impor antar-folder dari kode produksi saja, tanpa menghitung ganda', () => {
    expect(ringkas.panah).toEqual([
      { dari: 'src', ke: 'src/components', jumlah: 2 },
      { dari: 'src', ke: 'src/lib', jumlah: 1 },
      { dari: 'src/components', ke: 'src/hooks', jumlah: 1 },
      { dari: 'src/components', ke: 'src/lib', jumlah: 1 },
      { dari: 'src/hooks', ke: 'src/lib', jumlah: 1 },
    ]);
  });

  it('mencatat paket luar per folder dengan nama paketnya, tanpa paket tes dan modul bawaan Node', () => {
    expect(ringkas.paket).toEqual([
      { folder: 'src', paket: ['react', 'react-dom'] },
      { folder: 'src/components', paket: ['@scope/ikon'] },
    ]);
  });
});

describe('buatPetaKode', () => {
  const peta = buatPetaKode(contoh);

  it('menghasilkan blok Mermaid dengan satu simpul per folder berisi kode produksi', () => {
    expect(peta).toContain('```mermaid\nflowchart TD\n');
    expect(peta).toContain('  src_components["src/components<br/>2 berkas"]');
    expect(peta).toContain('  src_components -->|1| src_lib');
    expect(peta).not.toContain('src_lib_testing[');
    expect(peta).not.toContain('Modal.tsx');
  });

  it('sama persis untuk masukan yang sama walau urutan modul berbeda', () => {
    const terbalik = { modules: [...contoh.modules].reverse() };
    expect(buatPetaKode(terbalik)).toBe(peta);
  });

  it('memakai akhir baris LF dan diakhiri satu baris kosong', () => {
    expect(peta).not.toContain('\r');
    expect(peta.endsWith('\n')).toBe(true);
    expect(peta.endsWith('\n\n')).toBe(false);
  });

  it('menandai panah yang melanggar batas lib', () => {
    const langgar = {
      modules: [
        modul('src/lib/a.ts', ['src/components/B.tsx']),
        modul('src/components/B.tsx'),
      ],
    };
    const teks = buatPetaKode(langgar);
    expect(teks).toContain('  src_lib -.->|1 melanggar| src_components');
    expect(teks).toContain('Ada 1 impor dari `src/lib`');
  });
});
