import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** Stylesheet without comments, so prose that mentions a keyword is not counted. */
const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Returns the body of the first block that starts at `start`, without the outer braces. */
function blockAt(start: number): string {
  const open = css.indexOf('{', start);
  let depth = 0;
  for (let index = open; index < css.length; index += 1) {
    if (css[index] === '{') depth += 1;
    else if (css[index] === '}' && (depth -= 1) === 0) return css.slice(open + 1, index);
  }
  throw new Error('Unclosed CSS block');
}

describe('styles.css', () => {
  it('keeps !important only inside prefers-reduced-motion', () => {
    let rest = css;
    let motionBlocks = 0;
    for (let at = css.indexOf('prefers-reduced-motion'); at !== -1; at = css.indexOf('prefers-reduced-motion', at + 1)) {
      const body = blockAt(at);
      if (body.includes('!important')) motionBlocks += 1;
      rest = rest.replace(body, '');
    }
    expect(motionBlocks).toBeGreaterThan(0);
    const offenders = rest.split('\n').filter(line => line.includes('!important')).map(line => line.trim());
    expect(offenders).toEqual([]);
  });

  it('uses only the 400, 500, 600 and 700 font weights', () => {
    const weights = [...css.matchAll(/font-weight:\s*([^;}]+)/g)].map(match => match[1].trim());
    expect(weights.length).toBeGreaterThan(0);
    expect(weights.filter(weight => !['400', '500', '600', '700'].includes(weight))).toEqual([]);
  });

  it('keeps the system font stack and bundles no font file', () => {
    // Inter stays first: devices that have it installed (including the CI browsers) render with it,
    // and dropping it changes every text width there. No @font-face: the app never ships a font file.
    expect(css).toContain('font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;');
    expect(css).not.toContain('@font-face');
  });
});
