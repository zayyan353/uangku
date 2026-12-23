import { describe, expect, it } from 'vitest';
import { readStylesheet } from '../lib/testing/stylesheet';

// MW-285: a 60-letter wallet name with no spaces ran under the "Atur" button and gave the page a sideways scroll.
describe('wallet card name', () => {
  it('is cut with an ellipsis inside its column', () => {
    const css = readStylesheet().replace(/\s+/g, ' ');
    expect(css).toContain('.wallet-card-top .wallet-info > strong { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;');
    expect(css).toContain('.wallet-info { flex: 1; min-width: 0; }');
  });
});
