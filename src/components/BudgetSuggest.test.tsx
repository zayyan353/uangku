import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import BudgetSuggest from './BudgetSuggest';

vi.mock('./PrivacyAmounts', () => ({
  usePrivacyAmounts: () => ({ hidden: false }),
  PrivateAmount: ({ value }: { value: number }) => <span>{value}</span>,
}));

describe('MW-193a: BudgetSuggest', () => {
  const apply = async () => {};
  const average = { label: 'Rata-rata 3 bulan terakhir', limits: { Makan: 60_000, Transport: 3_000 } };

  it('lists each suggested limit and what it replaces', () => {
    const html = renderToStaticMarkup(<BudgetSuggest currency="TRY" current={{ Makan: 50_000 }} average={average} lastMonth={null} onApply={apply} />);
    expect(html).toContain('Isi batas anggaran dari riwayat');
    expect(html).toContain('Rata-rata 3 bulan terakhir, dibulatkan ke atas.');
    expect(html.match(/data-testid="budget-suggest-row"/g)).toHaveLength(2);
    expect(html).toContain('data-amount="60000"');
    expect(html).toContain('dari <span>50000</span> jadi');
    expect(html).toContain('Pakai batas ini');
    // No month to copy: that choice cannot be picked.
    expect(html).toMatch(/<button type="button" aria-pressed="false" class="" disabled="">Bulan lalu<\/button>/);
  });

  it('says when there is nothing to suggest from', () => {
    const html = renderToStaticMarkup(<BudgetSuggest currency="TRY" current={undefined} average={null} lastMonth={null} onApply={apply} />);
    expect(html).toContain('data-testid="budget-suggest-empty"');
    expect(html).not.toContain('Pakai batas ini');
  });
});
