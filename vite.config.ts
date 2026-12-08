import { defineConfig } from 'vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import babel from '@rolldown/plugin-babel';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { execSync } from 'node:child_process';
import { cspPlugin } from './scripts/csp.ts';

/** Short commit of the build, shown in the page footer; 'lokal' when git is not available. */
function buildCommit(): string {
  try { return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() || 'lokal'; }
  catch { return 'lokal'; }
}

/**
 * React Compiler lewat Babel, mode `annotation`: hanya fungsi yang diawali `"use memo"` yang dikompilasi.
 * Berkas tanpa tanda itu tidak dilewatkan ke Babel sama sekali. Membatalkan: hapus `babel(...)` di bawah;
 * tanda `"use memo"` yang tertinggal tidak berpengaruh apa-apa.
 */
const reactCompiler = babel({ presets: [reactCompilerPreset({ compilationMode: 'annotation' })] });

export default defineConfig({
  // cspPlugin sesudah viteSingleFile: hash dihitung dari isi sebaris akhir (MW-107).
  plugins: [react(), reactCompiler, viteSingleFile(), cspPlugin()],
  base: './',
  define: { __UANGKU_BUILD__: JSON.stringify(buildCommit()) },
  server: { host: '127.0.0.1', port: 4180, strictPort: true },
});
