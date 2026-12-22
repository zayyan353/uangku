import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// MW-247: teks layar mengikuti panduan desain bagian 11. Tanda pisah panjang hanya boleh berdiri
// sendiri sebagai tanda "kosong" ('—' di sel atau nominal), tidak di dalam kalimat.
function sources(dir: URL, prefix = ''): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory()
    ? sources(new URL(`${entry.name}/`, dir), `${prefix}${entry.name}/`)
    : /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [`${prefix}${entry.name}`] : []);
}

const root = new URL('./', import.meta.url);
const code = (file: string) => readFileSync(new URL(file, root), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

describe('screen text', () => {
  it('uses an em dash only on its own, as an empty placeholder', () => {
    const offenders = sources(root).flatMap(file => [...code(file).matchAll(/.{0,30}—.{0,30}/g)]
      .map(match => match[0]).filter(text => !/(['"`>])—(\1|<)/.test(text)).map(text => `${file}: ${text.trim()}`));
    expect(offenders).toEqual([]);
  });

  it('ends short block titles without a full stop', () => {
    const offenders = sources(root).flatMap(file => [...code(file).matchAll(/<(h[1-6])\b[^>]*>([^<{}]+)<\/\1>/g)]
      .map(match => match[2].trim()).filter(text => text.endsWith('.')).map(text => `${file}: ${text}`));
    expect(offenders).toEqual([]);
    expect(code('components/AppNavigation.tsx')).toContain('<strong>Nggak harus sempurna</strong>');
  });
});
