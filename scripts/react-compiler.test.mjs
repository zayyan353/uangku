// MW-160a: React Compiler berjalan dalam mode `annotation`. Bila sebuah komponen bertanda
// melanggar aturannya, compiler melewatinya tanpa pesan dan build tetap lulus. Tes ini
// menangkap keadaan itu: setiap fungsi bertanda harus benar-benar terkompilasi.

import { transformAsync } from '@babel/core';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const AKAR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TANDA = /^\s*(['"])use memo\1;?\s*$/m;

function berkasBertanda() {
  return readdirSync(join(AKAR, 'src'), { recursive: true, encoding: 'utf8' })
    .filter((nama) => /\.tsx?$/.test(nama) && !/\.test\.tsx?$/.test(nama))
    .map((nama) => join(AKAR, 'src', nama))
    .filter((jalur) => TANDA.test(readFileSync(jalur, 'utf8')))
    .map((jalur) => relative(AKAR, jalur).replaceAll('\\', '/'))
    .sort();
}

async function kompilasi(berkas) {
  const peristiwa = [];
  const hasil = await transformAsync(readFileSync(join(AKAR, berkas), 'utf8'), {
    filename: berkas, babelrc: false, configFile: false,
    parserOpts: { plugins: ['typescript', 'jsx'] },
    plugins: [['babel-plugin-react-compiler', {
      compilationMode: 'annotation',
      logger: { logEvent(_nama, kejadian) { peristiwa.push(kejadian); } },
    }]],
  });
  return { kode: hasil.code, peristiwa };
}

describe('MW-160a React Compiler mode annotation', () => {
  it('vite.config.ts menyalakan compiler jalur Babel hanya untuk fungsi bertanda', () => {
    const konfigurasi = readFileSync(join(AKAR, 'vite.config.ts'), 'utf8');
    expect(konfigurasi).toMatch(/reactCompilerPreset\(\{\s*compilationMode:\s*'annotation'\s*\}\)/);
    expect(konfigurasi).toMatch(/plugins:\s*\[react\(\),\s*reactCompiler,/);
  });

  it('tabel transaksi dan Ringkasan bertanda "use memo"', () => {
    expect(berkasBertanda()).toEqual(expect.arrayContaining([
      'src/components/CashflowOverview.tsx', 'src/components/TransactionTable.tsx',
    ]));
  });

  it('setiap fungsi bertanda terkompilasi, tidak dilewati diam-diam', async () => {
    for (const berkas of berkasBertanda()) {
      const { kode, peristiwa } = await kompilasi(berkas);
      const gagal = peristiwa.filter((p) => p.kind !== 'CompileSuccess')
        .map((p) => `${p.kind}: ${p.detail?.reason ?? p.detail?.options?.reason ?? p.reason ?? ''}`);
      expect(gagal, berkas).toEqual([]);
      expect(peristiwa.filter((p) => p.kind === 'CompileSuccess').length, berkas).toBeGreaterThan(0);
      expect(kode, berkas).toContain('react/compiler-runtime');
    }
  });

  it('fungsi tanpa tanda dibiarkan apa adanya', async () => {
    const { kode, peristiwa } = await kompilasi('src/components/Modal.tsx');
    expect(peristiwa.filter((p) => p.kind === 'CompileSuccess')).toEqual([]);
    expect(kode).not.toContain('react/compiler-runtime');
  });
});
