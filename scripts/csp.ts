// MW-107: Content-Security-Policy berbasis hash untuk build satu berkas.
//
// `vite-plugin-singlefile` menyisipkan semua skrip dan gaya ke `index.html`, jadi kebijakan
// tidak bisa memakai `'self'` untuk skrip; yang diizinkan hanya isi `<script>`/`<style>` yang
// ada di halaman saat build, lewat hash SHA-256. Hash dihitung SESUDAH singlefile selesai.
//
// Batas yang perlu diingat (lihat MICRO_TASKS.md MW-107): CSP ini tidak menahan skrip di path
// lain pada origin yang sama, dan tidak menahan navigasi. `frame-ancestors` tidak berlaku di meta.

import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';

const BLOK = /<(script|style)\b[^>]*>([\s\S]*?)<\/\1>/gi;

function hash(isi: string): string {
  return `'sha256-${createHash('sha256').update(isi, 'utf8').digest('base64')}'`;
}

/** Kebijakan untuk `html`: hanya skrip dan gaya sebarisnya yang diizinkan, ditambah sumber yang dipakai aplikasi. */
export function kebijakanCsp(html: string): string {
  const skrip = new Set<string>();
  const gaya = new Set<string>();
  for (const [, tag, isi] of html.matchAll(BLOK)) (tag.toLowerCase() === 'script' ? skrip : gaya).add(hash(isi));
  if (/<script\b[^>]*\bsrc=|<link\b[^>]*rel=["']?stylesheet/i.test(html)) throw new Error('MW-107: masih ada skrip/gaya eksternal; CSP harus dihitung sesudah singlefile');
  if (skrip.size === 0) throw new Error('MW-107: tidak ada <script> sebaris; CSP tidak bisa dihitung');
  return [
    "default-src 'none'",
    `script-src ${[...skrip].join(' ')}`,
    `style-src ${[...gaya].join(' ') || "'none'"}`,
    // Atribut style boleh: WebKit memberi gaya sebaris pada bagian dalam <select> (elipsis teks terpotong)
    // dan memblokirnya di bawah CSP. Elemen <style> dan skrip tetap hanya lewat hash; url() dibatasi img-src.
    "style-src-attr 'unsafe-inline'",
    // Ikon (data:/svg), ikon PWA, dan pratinjau berkas.
    "img-src 'self' data: blob:",
    // BUILD_INFO.json dan pemeriksaan versi; blob: hanya berkas yang dibuat halaman ini sendiri
    // (tautan unduh cadangan dibaca ulang oleh tes). Tidak ada host lain.
    "connect-src 'self' blob:",
    "manifest-src 'self'",
    // sw.js (mode luring) dan worker baca berkas yang dibuat dari blob: oleh Vite.
    "worker-src 'self' blob:",
    "base-uri 'none'",
    "form-action 'none'",
    "object-src 'none'",
  ].join('; ');
}

/** Sisipkan `<meta http-equiv="Content-Security-Policy">` tepat sesudah `<meta charset>`. */
export function pasangCsp(html: string): string {
  if (/http-equiv=["']?Content-Security-Policy/i.test(html)) throw new Error('MW-107: CSP sudah terpasang');
  const meta = `<meta http-equiv="Content-Security-Policy" content="${kebijakanCsp(html)}">`;
  const charset = /<meta\s+charset=[^>]*>/i;
  if (!charset.test(html)) throw new Error('MW-107: <meta charset> tidak ditemukan');
  return html.replace(charset, (m) => `${m}\n    ${meta}`);
}

/** Plugin Vite: harus dipasang SESUDAH viteSingleFile() agar hash memakai isi akhir. */
export function cspPlugin(): Plugin {
  return {
    name: 'uangku-csp',
    enforce: 'post',
    apply: 'build',
    // order 'post' seperti singlefile; dipasang sesudahnya di daftar plugin, jadi berjalan sesudahnya.
    generateBundle: { order: 'post', handler(_, bundle) {
      for (const berkas of Object.values(bundle)) {
        if (berkas.type === 'asset' && berkas.fileName.endsWith('.html')) {
          berkas.source = pasangCsp(typeof berkas.source === 'string' ? berkas.source : new TextDecoder().decode(berkas.source));
        }
      }
    } },
  };
}
