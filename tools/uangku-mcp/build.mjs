// Membuat dist/server.js: satu file berisi server dan semua yang diimpornya,
// termasuk pembaca cadangan dari src/lib aplikasi. Tidak menyentuh build aplikasi.

import { build } from 'esbuild';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const folder = dirname(fileURLToPath(import.meta.url));

/** @param {string} [outfile] */
export function buatBundel(outfile = resolve(folder, 'dist/server.js')) {
  return build({
    absWorkingDir: folder,
    entryPoints: ['src/main.ts'],
    outfile,
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'esm',
    // Beberapa pustaka di dalam SDK masih CommonJS dan memanggil require().
    banner: { js: "import { createRequire as __buatRequire } from 'node:module';\nconst require = __buatRequire(import.meta.url);" },
    logLevel: 'warning',
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await buatBundel();
