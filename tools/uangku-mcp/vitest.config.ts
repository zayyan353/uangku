import { defineConfig } from 'vitest/config';

// Tes paket ini berakhiran .tes.ts supaya tidak ikut `npm test` aplikasi di akar repo.
export default defineConfig({ test: { include: ['tes/**/*.tes.ts'], testTimeout: 30_000 } });
