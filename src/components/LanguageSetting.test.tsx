import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import LanguageSetting from './LanguageSetting';

describe('LanguageSetting', () => {
  it('lists every language in its own name and keeps those names untranslated', () => {
    const html = renderToStaticMarkup(<LanguageSetting value="en" />);
    expect(html).toContain('aria-label="Bahasa"');
    expect(html).not.toContain('<select translate');
    expect(html).toContain('<option value="id" lang="id" translate="no">Bahasa Indonesia</option>');
    expect(html).toContain('<option value="en" lang="en" translate="no" selected="">English</option>');
    expect(html).toContain('<option value="tr" lang="tr" translate="no">Türkçe</option>');
  });

  it('says the choice stays out of the backup', () => {
    expect(renderToStaticMarkup(<LanguageSetting value="id" />)).toContain('tidak ikut cadangan');
  });
});
