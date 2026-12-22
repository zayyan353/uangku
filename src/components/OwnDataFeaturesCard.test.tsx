import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import OwnDataFeaturesCard, { OWN_DATA_FEATURES } from './OwnDataFeaturesCard';

describe('OwnDataFeaturesCard', () => {
  it('names every feature that opens with the owner own data, once each', () => {
    const html = renderToStaticMarkup(<OwnDataFeaturesCard />);
    expect(html).toContain('Terbuka setelah memakai data sendiri');
    expect(new Set(OWN_DATA_FEATURES).size).toBe(OWN_DATA_FEATURES.length);
    for (const name of OWN_DATA_FEATURES) expect(html).toContain(`<li>${name}</li>`);
    expect(html.match(/<li>/g)).toHaveLength(OWN_DATA_FEATURES.length);
  });
});
