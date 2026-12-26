import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { OwnPageContext } from '../hooks/useFold';
import type { PlanId } from '../lib/planRows';
import HowCounted from './HowCounted';

const how = (plan: PlanId | null) => renderToStaticMarkup(<OwnPageContext.Provider value={plan}>
  <HowCounted note="Perkiraan kasar."><p>Penjelasan panjang.</p></HowCounted></OwnPageContext.Provider>);

describe('MW-393 how a figure is made', () => {
  it('is folded on a page of its own, with the one sentence nobody should miss above it', () => {
    const html = how('aman');
    expect(html.indexOf('Perkiraan kasar.')).toBeLessThan(html.indexOf('<details'));
    expect(html).toMatch(/<summary>Cara menghitungnya.*<\/summary>.*Penjelasan panjang\./);
    expect(html).not.toMatch(/<details[^>]* open/);
  });

  it('stays the text it was among the cards of the old look', () => {
    expect(how(null)).toBe('<p>Penjelasan panjang.</p>');
  });
});
