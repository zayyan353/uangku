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
});
