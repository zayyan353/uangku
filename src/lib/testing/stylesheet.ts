// MW-71: styles.css hanya berisi daftar @import ke src/styles/. Tes yang memeriksa aturan CSS membaca
// gabungannya lewat fungsi ini, dalam urutan yang sama dengan cascade.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ENTRY = resolve(dirname(fileURLToPath(import.meta.url)), '../../styles.css');

function inline(path: string, seen: Set<string>): string {
  if (seen.has(path)) throw new Error(`@import melingkar: ${path}`);
  seen.add(path);
  return readFileSync(path, 'utf8').replace(/@import\s+['"]([^'"]+)['"]\s*;/g, (_, target: string) => inline(resolve(dirname(path), target), seen));
}

/** Seluruh stylesheet aplikasi dengan @import disatukan; komentar dibuang kecuali `withComments`. */
export function readStylesheet({ withComments = false } = {}): string {
  const css = inline(ENTRY, new Set());
  return withComments ? css : css.replace(/\/\*[\s\S]*?\*\//g, '');
}
