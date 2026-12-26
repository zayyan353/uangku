import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GuideSearchButton } from './GuideSearch';

describe('MW-231a: guide search from any page', () => {
  it('is one labelled button until opened', () => {
    const html = renderToStaticMarkup(<GuideSearchButton newLook={false} onOpenSection={() => {}} onOpenGuide={() => {}} />);
    expect(html).toContain('aria-label="Cari di panduan"');
    expect(html).toContain('data-testid="guide-search-open"');
    expect(html).not.toContain('role="dialog"');
  });
});
