import { describe, expect, it } from 'vitest';
import { readStylesheet } from '../lib/testing/stylesheet';

// MW-278: a phone or iPad can't drop a file, so the drop words give way to the file's name there.
describe('import drop zone on touch screens', () => {
  const css = readStylesheet().replace(/\s+/g, ' ');
  it('shows the tap words only where the main pointer is coarse and cannot hover', () => {
    expect(css).toContain('.drop-say-tap { display: none; }');
    expect(css).toContain('@media (hover: none) and (pointer: coarse) { .drop-say-drag { display: none; } .drop-say-tap { display: inline; } }');
  });
});
