import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { OwnPageContext } from '../hooks/useFold';
import type { PlanId } from '../lib/planRows';
import PartStart from './PartStart';
import { NEEDS, needRow } from './planNeeds';

const start = (plan: PlanId | null) => renderToStaticMarkup(<OwnPageContext.Provider value={plan}>
  <PartStart go={[{ plan: 'tabungan', label: 'Buat target tabungan' }]}><p>Teks lama.</p></PartStart></OwnPageContext.Provider>);

describe('MW-392 a part with nothing in it yet', () => {
  it('says one sentence on its own page, with a way on', () => {
    const html = start('aturan-nabung');
    expect(html).toContain(needRow('aturan-nabung')!.hint);
    expect(html).toContain('href="#/rencana/tabungan"');
    expect(html).not.toContain('Teks lama.');
  });

  it('stays the paragraph it was among the cards of the old look', () => {
    expect(start(null)).toBe('<p>Teks lama.</p>');
  });

  it('keeps the sentence short', () => {
    for (const { hint } of NEEDS.flatMap(need => need.rows)) if (hint) expect(hint.length, hint).toBeLessThanOrEqual(92);
  });
});
