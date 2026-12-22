import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import SimpleOverviewNote from './SimpleOverviewNote';

describe('MW-234a simple overview note', () => {
  it('says the data stays and offers every card back', () => {
    const html = renderToStaticMarkup(<SimpleOverviewNote onShowAll={() => undefined} />);
    expect(html).toContain('Tampilan sederhana.');
    expect(html).toContain('Datanya tetap ada.');
    expect(html).toContain('Tampilkan semua kartu');
  });
});
