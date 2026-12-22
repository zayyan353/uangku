import { readFileSync, readdirSync } from 'node:fs';
import { readStylesheet } from './lib/testing/stylesheet';
import { describe, expect, it } from 'vitest';

// MW-248: ukuran ikon dari panduan desain bagian 7. 16 di teks dan tombol, 18 di menu dan kotak ikon,
// 28 untuk keadaan kosong. Pengecualian: logo, grafik, dan ikon 24 di tombol catat bulat di HP.
const css = readStylesheet();

function sources(dir: URL, prefix = ''): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory()
    ? sources(new URL(`${entry.name}/`, dir), `${prefix}${entry.name}/`)
    : entry.name.endsWith('.tsx') && !entry.name.endsWith('.test.tsx') ? [`${prefix}${entry.name}`] : []);
}

describe('icons', () => {
  it('size icons in CSS from the three icon tokens with one stroke width', () => {
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(match => ({ selector: match[1].trim().replace(/\s+/g, ' '), body: match[2] }))
      .filter(rule => /svg$/.test(rule.selector));
    const exempt = ['.brand-mark svg', '.fi-chart svg', '.spending-pace .pace-chart svg', '.spending-pace.pace-category .pace-chart svg', '.mobile-nav button.mobile-record svg'];
    const offenders = rules.filter(rule => !exempt.includes(rule.selector)).flatMap(rule => [...rule.body.matchAll(/(?<![-\w])(width|height):\s*([^;]+)/g)]
      .filter(match => !/^var\(--icon-(sm|md|lg)\)$/.test(match[2].trim())).map(match => `${rule.selector} ${match[1]}: ${match[2].trim()}`));
    expect(rules.length).toBeGreaterThan(30);
    expect(offenders).toEqual([]);
    expect(rules.filter(rule => /stroke-width/.test(rule.body)).map(rule => rule.selector)).toEqual([]);
    expect(css).toMatch(/--icon-sm:\s*16px;[\s\S]*--icon-md:\s*18px;[\s\S]*--icon-lg:\s*28px;/);
  });

  it('pass only 16, 18 or 28 as an icon size in components', () => {
    const root = new URL('./', import.meta.url);
    const sizes = sources(root).flatMap(file => [...readFileSync(new URL(file, root), 'utf8').matchAll(/size=\{(\d+)\}/g)].map(match => `${file} ${match[1]}`));
    expect(sizes.length).toBeGreaterThan(100);
    expect(sizes.filter(entry => !/ (16|18|28)$/.test(entry))).toEqual(['components/AppNavigation.tsx 24']);
  });
});
