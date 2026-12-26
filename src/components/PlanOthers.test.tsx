import { describe, expect, it } from 'vitest';
import { othersOf, PLAN_ROWS, planHome, planRow } from '../lib/planRows';
import { NEEDS } from './PlanOthers';

describe('MW-390 “Fitur lain”', () => {
  it('has every part that can be missing from the lists, once', () => {
    const listed = NEEDS.flatMap(need => need.rows.map(row => row.id));
    expect(new Set(listed).size).toBe(listed.length);
    // A new part that is not `always` needs a line in NEEDS, or nobody could reach it before it is set up.
    expect([...listed].sort()).toEqual(othersOf(PLAN_ROWS, new Set()).map(row => row.id).sort());
  });

  it('says in one short line what a part does', () => {
    for (const { text } of NEEDS.flatMap(need => need.rows)) {
      // One line on a 375px phone: a second one would move the page when it is opened again.
      expect(text.length, text).toBeLessThanOrEqual(36);
      expect(text, text).not.toMatch(/\.$/);
    }
  });

  it('leaves a part out once it is in use', () => {
    expect(othersOf(PLAN_ROWS, new Set(['utang'] as const)).map(row => row.id)).not.toContain('utang');
  });

  it('knows which page of the menu each row is under', () => {
    expect(['lain', 'utang', 'lain-dompet', 'bunga', 'ikon-kategori'].map(id => planHome(planRow(id)!))).toEqual(['overview', 'overview', 'wallets', 'wallets', 'transactions']);
  });
});
