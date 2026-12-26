import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { categoryBudgetRows } from '../lib/budgets';
import BudgetOverview from './BudgetOverview';

vi.mock('./PrivacyAmounts', () => ({
  usePrivacyAmounts: () => ({ hidden: false }),
  PrivateAmount: ({ value }: { value: number }) => <span>{value}</span>,
}));

const totals = [['Makan & minum', 700_00], ['Belanja', 500_00], ['Transportasi', 90_00]] as const;
const page = (limits?: Record<string, number>, totalLimit?: number, carry?: Record<string, number>) => renderToStaticMarkup(<BudgetOverview currency="IDR"
  rows={categoryBudgetRows(totals, limits).rows} spent={1290_00} totalLimit={totalLimit} carry={carry} emojis={new Map([['Belanja', '🛍️']])} subcategories={new Map()}
  pace={() => null} onOpen={() => {}} onManage={() => {}} />);
const figure = (html: string) => Number(html.match(/data-testid="budget-figure" data-amount="(\d+)"/)?.[1]);
const states = (html: string) => [...html.matchAll(/data-category="([^"]+)" data-state="([^"]+)"/g)].map(match => match.slice(1));

describe('MW-395 Anggaran in the new look', () => {
  it('says what went out while there is no limit, and offers to set one', () => {
    const html = page();
    expect(figure(html)).toBe(1290_00);
    expect(html).toContain('Pasang batas, nanti di sini kelihatan sisanya.');
    expect(html).not.toContain('<progress');
  });

  it('takes the category limits together, with only what those categories spent', () => {
    const html = page({ 'Makan & minum': 800_00, Transportasi: 100_00, Hiburan: 50_00 });
    expect(figure(html)).toBe(950_00 - 790_00);
    expect(states(html)).toEqual([['Makan &amp; minum', 'near'], ['Transportasi', 'near'], ['Hiburan', 'within'], ['Belanja', 'open']]);
    expect(html).not.toContain('Pasang batas, nanti');
  });

  it('lets the limit on all spending decide where there is one', () => {
    const html = page({ Belanja: 400_00 }, 1000_00);
    expect(figure(html)).toBe(290_00);
    expect(html).toContain('Lewat dari anggaran');
    expect(states(html)[0]).toEqual(['Belanja', 'over']);
  });

  it('says what last month added to a limit or took from it', () => {
    expect(page({ Belanja: 600_00 }, undefined, { Belanja: 100_00 })).toContain('Ditambah sisa bulan lalu:');
    expect(page({ Belanja: 600_00 }, undefined, { Belanja: -100_00 })).toContain('Dipotong yang lewat bulan lalu:');
  });
});
