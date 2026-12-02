import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// MW-63b: warna teks berganti tema lewat token, bukan lewat daftar override gelap per komponen.
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(match => ({ selector: match[1].trim().replace(/\s+/g, ' '), body: match[2] }));
const DARK = 'html[data-theme="dark"]';
const darkTokens = rules.find(rule => rule.selector === DARK)!.body;
const darkColorRules = rules.filter(rule => rule.selector.startsWith(`${DARK} `) && /(?:^|;)\s*color\s*:/.test(rule.body));

const tokens = ['text-emphasis', 'text-quiet'];
// Teks yang dulu diwarnai ulang oleh daftar gelap: judul/angka (--text) dan teks pendamping (--text-muted).
const textSubjects = [
  '.page-title', '.stat-value', '.section-title', '.panel-header h2', '.panel-header h3', '.wallet-name', '.wallet-amount',
  '.wallet-card-balance', '.wallet-card-top .wallet-info > strong', '.transaction-title', '.amount-cell strong',
  '.amount-detail-button', '.amount-detail dd', '.empty-state h3', '.import-info h3', '.import-dropzone h3', '.modal-header h2',
  '.breadcrumb strong', '.category-value', '.bulk-review-summary strong', '.review-scope strong', '.transfer-suggestion strong',
  '.import-bulk-category strong', '.bulk-review-confirm strong', '.add-wallet-card > strong',
  '.breadcrumb', '.eyebrow', '.page-subtitle', '.local-indicator', '.stat-label', '.stat-foot', '.section-description',
  '.text-link', '.panel-header p', '.wallet-detail', '.wallet-card-label', '.wallet-card-balance small',
  '.wallet-card-top .wallet-info > span', '.wallet-card-footer', '.category-name', '.category-legend', '.category-budget-note',
  '.empty-state', '.empty-state > svg', '.transaction-note', '.transaction-mobile-meta', '.wallet-table-name', '.date-cell',
  '.transaction-count', '.amount-detail-hint', '.amount-detail dt', '.history-pagination', '.field-label', '.field-help',
  '.field-currency', '.optional', '.checkbox-row', '.confirm-copy', '.modal-header p', '.amount-input > span', '.greeting-leaf',
  '.import-info', '.import-step', '.import-step strong', '.import-actions p', '.import-filter-count', '.import-main > .privacy-note',
  '.import-main > .privacy-note svg', '.bottom-note', '.bulk-review-summary', '.bulk-review-confirm', '.bulk-review-confirm small',
  '.transfer-suggestion', '.transfer-suggestion > svg', '.import-bulk-category', '.review-scope', '.review-scope > svg',
  '.search-input svg', '.wallet-row > svg', '.transactions-table th', '.import-table th', '.transactions-table td', '.import-table td',
  '.transactions-table:not(.import-table) .transaction-mobile-meta', '.category-row.over-budget :is(.category-value, .category-budget-note)',
  '.add-wallet-card', '.bulk-review-panel', '.opening-checkbox', '.fx-section', '.import-summary', '.import-dropzone',
  '.import-dropzone > svg', '.account-hint', '.page-content > .bottom-note > span:first-child',
];

function splitTopLevel(list: string) {
  const parts: string[] = [];
  let depth = 0, start = 0;
  for (let index = 0; index < list.length; index++) {
    if (list[index] === '(') depth++;
    else if (list[index] === ')') depth--;
    else if (list[index] === ',' && depth === 0) { parts.push(list.slice(start, index)); start = index + 1; }
  }
  return [...parts, list.slice(start)].map(part => part.trim());
}

function subjects(selector: string) {
  return splitTopLevel(selector).flatMap(part => {
    const rest = part.slice(DARK.length).trim();
    const wrapped = /^:is\((.*)\)$/.exec(rest);
    return wrapped ? splitTopLevel(wrapped[1]) : [rest];
  });
}

describe('theme text colours', () => {
  it('reads the subjects of a grouped dark selector', () => {
    expect(subjects(`${DARK} :is(.page-title, .amount-cell strong)`)).toEqual(['.page-title', '.amount-cell strong']);
    expect(subjects(`${DARK} .category-row.over-budget :is(.category-value, .category-budget-note)`))
      .toEqual(['.category-row.over-budget :is(.category-value, .category-budget-note)']);
  });

  it('defines every text token for the dark theme from the theme text colours', () => {
    expect(darkTokens).toMatch(/(?:^|;)\s*--text-emphasis:\s*var\(--text\)\s*(?:;|$)/);
    expect(darkTokens).toMatch(/(?:^|;)\s*--text-quiet:\s*var\(--text-muted\)\s*(?:;|$)/);
  });

  it('keeps the light value as the fallback wherever such a token is read', () => {
    for (const token of tokens) {
      const uses = css.match(new RegExp(`var\\(--${token}\\b[^-]`, 'g')) ?? [];
      expect(uses.length, token).toBeGreaterThan(0);
      for (const use of uses) expect(use, token).toBe(`var(--${token},`);
    }
  });

  it('colours no listed text from a dark-only rule', () => {
    const listed = new Set(textSubjects);
    const offenders = darkColorRules.flatMap(rule => subjects(rule.selector).filter(subject => listed.has(subject)));
    expect(offenders).toEqual([]);
  });
});
