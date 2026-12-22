import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ReadabilitySettings from './ReadabilitySettings';

describe('ReadabilitySettings', () => {
  it('shows the three sizes, the chosen one and the contrast box', () => {
    const html = renderToStaticMarkup(<ReadabilitySettings value={{ textSize: 'larger', contrast: true }} onChange={() => {}} />);
    expect(html).toContain('aria-label="Ukuran huruf"');
    expect(html).toContain('<option value="normal">Biasa</option>');
    expect(html).toContain('<option value="large">Besar</option>');
    expect(html).toContain('<option value="larger" selected="">Lebih besar</option>');
    expect(html).toContain('type="checkbox" checked=""');
    expect(html).toContain('Kontras tinggi');
    expect(html).toContain('tidak ikut cadangan');
  });

  it('leaves the box unticked by default', () => {
    const html = renderToStaticMarkup(<ReadabilitySettings value={{ textSize: 'normal', contrast: false }} onChange={() => {}} />);
    expect(html).toContain('<option value="normal" selected="">Biasa</option>');
    expect(html).not.toContain('checked');
  });
});
