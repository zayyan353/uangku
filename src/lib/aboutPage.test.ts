import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** MW-321 (ide 64): halaman tentang Uangku di public/, disalin apa adanya ke dist. */
const html = readFileSync(new URL('../../public/tentang.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../public/tentang.css', import.meta.url), 'utf8');
const footer = readFileSync(new URL('../components/AppNavigation.tsx', import.meta.url), 'utf8');

describe('MW-321 halaman tentang', () => {
  it('berdiri sendiri: tanpa skrip, tanpa gaya inline, dan CSP ketat', () => {
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/\sstyle=/i);
    expect(html).not.toMatch(/\son[a-z]+=/i);
    const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1] ?? '';
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("style-src 'self'");
    expect(csp).not.toContain('unsafe');
    expect(html).toContain('<html lang="id">');
  });

  it('semua tautan menuju halaman ini sendiri atau aplikasinya', () => {
    const hrefs = [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map(m => m[1]);
    expect(hrefs.length).toBeGreaterThan(4);
    for (const href of hrefs) {
      expect(href).not.toMatch(/^(?:https?:)?\/\//);
      if (href.startsWith('#')) expect(html).toContain(`id="${href.slice(1)}"`);
      else if (href !== './') expect(existsSync(new URL(`../../public/${href}`, import.meta.url))).toBe(true);
    }
    expect(css).not.toMatch(/url\(|@import|https?:/);
  });

  it('tidak memuat harga, testimoni, atau angka karangan', () => {
    const text = html.replace(/<[^>]+>/g, ' ');
    expect(text).not.toMatch(/Rp\s?\d|\$\d|gratis selamanya|testimoni|bintang|\d+\s?(?:ribu|juta)\s+pengguna/i);
  });

  it('footer aplikasi menautkan halaman tentang', () => {
    expect(footer).toContain('href="tentang.html">Tentang Uangku</a>');
  });
});
