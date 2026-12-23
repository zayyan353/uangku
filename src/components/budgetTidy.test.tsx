import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import CategoryManager from './CategoryManager';
import { paceText } from './SpendingPaceChart';
import { defaultCategorySettings } from '../lib/categorySettings';
import { categoryBudgetRows } from '../lib/budgets';
import { incomeOnlyCategories } from '../lib/categoryOrder';
import type { SpendingPace } from '../lib/spendingPace';

vi.mock('./PrivacyAmounts', () => ({ usePrivacyAmounts: () => ({ hidden: false }) }));

// MW-297: three gaps found while checking the monthly budget against the siap-jual standard.
describe('MW-297 monthly budget tidy-up', () => {
  it('lists categories used only for income last, under their own heading', () => {
    const entries = [
      { type: 'income', category: 'Gaji' }, { type: 'income', category: 'Contoh campuran' },
      { type: 'expense', category: 'Contoh campuran' }, { type: 'expense', category: 'Makan & minum' },
      { type: 'income', category: 'Belum dikategorikan' },
    ];
    expect(incomeOnlyCategories(entries)).toEqual(['Gaji']);
    const html = renderToStaticMarkup(<CategoryManager settings={{ ...defaultCategorySettings(), rules: [] }} currency="IDR" currencies={['IDR']}
      incomeOnly={['Gaji']} onSave={async () => true} onClose={() => undefined} />);
    const picker = /<select[^>]*aria-label="Tambah anggaran untuk kategori"[\s\S]*?<\/select>/.exec(html)?.[0] ?? '';
    expect(picker).toContain('<optgroup label="Biasanya untuk pemasukan"><option>Gaji</option></optgroup>');
    expect(picker.indexOf('<option>Gaji</option>')).toBeGreaterThan(picker.indexOf('<option>Beasiswa</option>'));
  });

  it('marks a category row from 80% of its limit, like the month warning', () => {
    const { rows } = categoryBudgetRows([['A', 2_500_000], ['B', 2_000_000], ['C', 3_500_000]], { A: 3_000_000, B: 3_000_000, C: 3_000_000 });
    expect(rows.map(row => [row.name, row.near ?? false, row.over])).toEqual([['A', true, false], ['B', false, false], ['C', false, true]]);
    const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
    expect(app).toContain("row.near ? (row.remaining === 0 ? ', habis' : ', hampir habis') : ''");
    expect(app).toContain("row.over ? ' over-budget' : row.near ? ' near-budget' : ''");
  });

  it('shows the gap to the ideal pace in whole rupiah', () => {
    const pace = { status: 'ahead', difference: 274_194, through: 23, days: 31, start: '2026-12-01' } as unknown as SpendingPace;
    expect(paceText(pace, 'IDR', false)).toMatch(/Rp\s2\.742 di atas garis ideal/);
    expect(paceText({ ...pace, difference: 30 } as SpendingPace, 'IDR', false)).toMatch(/Rp\s1 di atas garis ideal/);
  });
});
