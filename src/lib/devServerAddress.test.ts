import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import config from '../../vite.config';

/**
 * Saved data belongs to the page's origin, so every way of starting the
 * development server has to end up on the same loopback address.
 */
describe('development server address', () => {
  const scripts = (JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> }).scripts;
  const scriptAddress = (script: string) => ({
    host: / --host (\S+)/.exec(script)?.[1],
    port: Number(/ --port (\d+)/.exec(script)?.[1]),
    strictPort: script.includes(' --strictPort'),
  });

  it('plain vite listens where npm run dev listens', () => {
    expect(scriptAddress(scripts.dev)).toEqual({ host: '127.0.0.1', port: 4180, strictPort: true });
    expect(config).toMatchObject({ server: scriptAddress(scripts.dev) });
  });

  it('never listens beyond this computer', () => {
    expect(config).toMatchObject({ server: { host: '127.0.0.1' } });
    expect(readFileSync('vite.config.ts', 'utf8')).not.toContain('0.0.0.0');
  });
});
