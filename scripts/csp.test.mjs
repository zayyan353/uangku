// MW-107: CSP berbasis hash dihitung dari isi sebaris akhir build satu berkas.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { kebijakanCsp, pasangCsp } from './csp.ts';

const AKAR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sha = (isi) => `'sha256-${createHash('sha256').update(isi, 'utf8').digest('base64')}'`;
const HALAMAN = '<!doctype html><html><head><meta charset="UTF-8" /><script>a()</script><style>b{}</style></head>'
  + '<body><script type="module" crossorigin>c("<\\/script>")</script></body></html>';

describe('MW-107 Content-Security-Policy', () => {
  it('mengizinkan tepat isi skrip dan gaya sebaris; unsafe-inline hanya untuk atribut style', () => {
    const kebijakan = kebijakanCsp(HALAMAN);
    expect(kebijakan).toContain(`script-src ${sha('a()')} ${sha('c("<\\/script>")')};`);
    expect(kebijakan).toContain(`style-src ${sha('b{}')};`);
    expect(kebijakan).toMatch(/^default-src 'none'; /);
    expect(kebijakan).toContain("connect-src 'self' blob:;");
    expect(kebijakan).toContain("worker-src 'self' blob:;");
    expect(kebijakan).toContain("style-src-attr 'unsafe-inline';");
    expect(kebijakan.replace("style-src-attr 'unsafe-inline';", '')).not.toMatch(/unsafe-|\*|https?:/);
  });

  it('menaruh meta tepat sesudah charset, sebelum skrip pertama', () => {
    const html = pasangCsp(HALAMAN);
    const meta = html.indexOf('http-equiv="Content-Security-Policy"');
    expect(meta).toBeGreaterThan(html.indexOf('<meta charset'));
    expect(meta).toBeLessThan(html.indexOf('<script'));
    expect(() => pasangCsp(html)).toThrow(/sudah terpasang/);
  });

  it('menolak menghitung sebelum singlefile menyisipkan skrip dan gaya', () => {
    expect(() => kebijakanCsp('<meta charset="UTF-8"><script type="module" src="./a.js"></script>')).toThrow(/eksternal/);
    expect(() => kebijakanCsp('<meta charset="UTF-8"><script>a()</script><link rel="stylesheet" href="a.css">')).toThrow(/eksternal/);
    expect(() => kebijakanCsp('<meta charset="UTF-8"><p></p>')).toThrow(/tidak ada <script>/);
    expect(() => pasangCsp('<script>a()</script>')).toThrow(/charset/);
  });

  it('dipasang sesudah viteSingleFile di vite.config.ts', () => {
    const konfigurasi = readFileSync(join(AKAR, 'vite.config.ts'), 'utf8');
    expect(konfigurasi).toMatch(/viteSingleFile\(\), cspPlugin\(\)\]/);
  });
});
