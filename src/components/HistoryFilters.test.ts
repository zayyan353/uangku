import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { unlistedCategoriesOf, type Entry } from '../lib/finance';
import { HistoryFilters } from './HistoryFilters';

const row = (id: string, type: Entry['type'], category: string): Entry =>
  ({ id, date: '2026-10-30', type, walletId: 'a', amount: type === 'income' ? 100 : 50, category, note: 'Synthetic note' });

describe('categories that records still use', () => {
  it('lists names missing from the settings once, in order, and skips transfers and adjustments', () => {
    const entries = [
      row('1', 'expense', 'Makan'), row('2', 'expense', 'Zakat lama'), row('3', 'income', 'Bonus lama'),
      row('4', 'expense', 'Zakat lama'), row('5', 'transfer', 'Hanya transfer'), row('6', 'adjustment', 'Koreksi'),
      row('7', 'unreviewed', ''),
    ];
    expect(unlistedCategoriesOf(entries, ['Makan', 'Belum dikategorikan'])).toEqual(['Bonus lama', 'Zakat lama']);
    expect(unlistedCategoriesOf(entries, ['Makan'])).toEqual(['Belum dikategorikan', 'Bonus lama', 'Zakat lama']);
    expect(unlistedCategoriesOf([], ['Makan'])).toEqual([]);
  });

  it('shows them in their own group of the category filter', () => {
    const noop = () => {};
    const props = {
      isReviewQueue: false, query: '', onQueryChange: noop, walletId: 'all', walletOptions: [], onWalletChange: noop,
      typeFilter: 'all', onTypeFilterChange: noop, category: 'all', categoryOptions: ['Makan'], onCategoryChange: noop,
      subcategory: null, subcategoryOptions: [], onSubcategoryChange: noop, sort: 'newest', onSortChange: noop,
      reviewReason: 'all', onReviewReasonChange: noop, range: { min: '', max: '', from: '', to: '' }, rangeActive: false,
      currencyLabel: 'IDR', onRangeChange: noop, onOpenReview: noop, onReset: noop, onDownloadCsv: noop, transactionCount: 0, pendingCount: 0,
    } as unknown as Parameters<typeof HistoryFilters>[0];
    const without = renderToStaticMarkup(createElement(HistoryFilters, props));
    expect(without).not.toContain('<optgroup');
    const html = renderToStaticMarkup(createElement(HistoryFilters, { ...props, oldCategoryOptions: ['Zakat lama'] }));
    expect(html).toContain('<optgroup label="Tidak ada lagi di pengaturan"><option value="Zakat lama">Zakat lama</option></optgroup>');
  });

  it('MW-322: offers tags as a filter that writes "#tag" into the search', () => {
    const noop = () => {};
    const props = {
      isReviewQueue: false, query: '', onQueryChange: noop, walletId: 'all', walletOptions: [], onWalletChange: noop,
      typeFilter: 'all', onTypeFilterChange: noop, category: 'all', categoryOptions: ['Makan'], onCategoryChange: noop,
      subcategory: null, subcategoryOptions: [], onSubcategoryChange: noop, sort: 'newest', onSortChange: noop,
      reviewReason: 'all', onReviewReasonChange: noop, range: { min: '', max: '', from: '', to: '' }, rangeActive: false,
      currencyLabel: 'IDR', onRangeChange: noop, onOpenReview: noop, onReset: noop, onDownloadCsv: noop, transactionCount: 0, pendingCount: 0,
    } as unknown as Parameters<typeof HistoryFilters>[0];
    expect(renderToStaticMarkup(createElement(HistoryFilters, props))).not.toContain('Filter tag');
    const html = renderToStaticMarkup(createElement(HistoryFilters, { ...props, tagOptions: ['liburan', 'kantor'], query: '#Liburan' }));
    expect(html).toContain('aria-label="Filter tag"');
    expect(html).toContain('<option value="liburan" selected="">#liburan</option><option value="kantor">#kantor</option>');
    // A tag typed by hand that no note uses yet still shows as the current choice.
    const typed = renderToStaticMarkup(createElement(HistoryFilters, { ...props, tagOptions: [], query: '#baru' }));
    expect(typed).toContain('<option value="baru" selected="">#baru</option>');
    expect(renderToStaticMarkup(createElement(HistoryFilters, { ...props, tagOptions: ['liburan'], isReviewQueue: true }))).not.toContain('Filter tag');
  });
});
