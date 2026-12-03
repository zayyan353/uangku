import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// MW-63c: kontrol formulir berganti tema lewat token, bukan lewat aturan gelap per komponen.
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(match => ({ selector: match[1].trim().replace(/\s+/g, ' '), body: match[2] }));
const DARK = 'html[data-theme="dark"]';
const darkTokens = rules.find(rule => rule.selector === DARK)!.body;
const darkRules = rules.filter(rule => rule.selector.startsWith(`${DARK} `));

const tokens: Record<string, RegExp> = {
  'control-text': /^var\(--text\)$/,
  'control-outline': /^var\(--control-border\)$/,
  'control-surface': /^var\(--surface\)$/,
  'control-placeholder': /^var\(--text-muted\)$/,
  'control-hover': /^var\(--surface-hover\)$/,
  'control-track': /^#111d16$/,
  'control-selected-text': /^var\(--lime\)$/,
  'control-selected-surface': /^var\(--surface-raised\)$/,
  'select-chevron': /^url\("data:image\/svg\+xml,.*stroke='%23afc2af'.*"\)$/,
  'primary-text': /^var\(--forest\)$/,
  'primary-surface': /^var\(--lime\)$/,
  'primary-hover': /^#e1f4b6$/,
  'danger-text': /^var\(--error-text\)$/,
  'danger-surface': /^var\(--error-surface\)$/,
  'danger-border': /^var\(--error-border\)$/,
  'danger-icon': /^#f0a394$/,
  'nav-active-surface': /^#304329$/,
  'nav-record-text': /^#14241b$/,
};
// Kontrol yang dulu diwarnai ulang oleh aturan gelap tersendiri.
const controlSubjects = [
  '.button.primary', '.button.primary:hover:not(:disabled)', '.button.secondary', '.button.ghost', '.button.danger',
  '.button.secondary:hover:not(:disabled)', '.icon-button', '.icon-button:hover:not(:disabled)', '.icon-button.danger',
  '.row-actions .icon-button', '.wallet-card-top .icon-button', '.field-input', '.select-input', '.search-input input',
  '.field-input.amount-input', '.date-pill', '.date-pill input', '.date-pill select', 'input::placeholder', 'textarea::placeholder',
  '.field-input[aria-invalid="true"]', '.select-input[aria-invalid="true"]', '.search-input input[aria-invalid="true"]',
  '.select-input.select-input', '.category-manager-rules .select-input.select-input', '.import-table .select-input.select-input',
  '.filter-bar .select-input.select-input', '.currency-tab', '.currency-label', '.currency-tab.active', '.currency-tab.active .currency-label',
  '.segmented-control', '.segmented-control button', '.segmented-control button.active', '.segmented-control button:disabled',
  '.tab-group', '.tab-group > button', '.tab-group > button:hover:not(:disabled):not(.active)', '.tab-group > button.active',
  '.mobile-nav button', '.mobile-nav button.active', '.mobile-nav button.mobile-record',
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

// `html[...] :is(a, b)[x]::y` menjadi `a[x]::y` dan `b[x]::y`.
function subjects(selector: string) {
  return splitTopLevel(selector).flatMap(part => {
    const rest = part.slice(DARK.length).trim();
    const wrapped = /^:is\((.*?)\)((?:[:[][^\s]*)?)$/.exec(rest);
    return wrapped ? splitTopLevel(wrapped[1]).map(subject => subject + wrapped[2]) : [rest];
  });
}

describe('theme form controls', () => {
  it('reads the subjects of a grouped dark selector', () => {
    expect(subjects(`${DARK} :is(.button.secondary, .icon-button):hover:not(:disabled)`))
      .toEqual(['.button.secondary:hover:not(:disabled)', '.icon-button:hover:not(:disabled)']);
    expect(subjects(`${DARK} :is(input, textarea)::placeholder`)).toEqual(['input::placeholder', 'textarea::placeholder']);
    expect(subjects(`${DARK} .tab-group > button.active`)).toEqual(['.tab-group > button.active']);
  });

  it('defines every control token for the dark theme', () => {
    for (const [token, value] of Object.entries(tokens)) {
      const match = new RegExp(`(?:^|;)\\s*--${token}:\\s*([^;]+?)\\s*(?:;|$)`).exec(darkTokens);
      expect(match?.[1], token).toMatch(value);
    }
  });

  it('keeps the light value as the fallback wherever such a token is read', () => {
    for (const token of Object.keys(tokens)) {
      const uses = css.match(new RegExp(`var\\(--${token}\\b[^-]`, 'g')) ?? [];
      expect(uses.length, token).toBeGreaterThan(0);
      for (const use of uses) expect(use, token).toBe(`var(--${token},`);
    }
  });

  it('colours no listed control from a dark-only rule', () => {
    const listed = new Set(controlSubjects);
    const offenders = darkRules.flatMap(rule => subjects(rule.selector).filter(subject => listed.has(subject)));
    expect(offenders).toEqual([]);
  });

  it('keeps the dark rules whose light counterpart is the browser default or deliberately weaker', () => {
    const kept = darkRules.map(rule => rule.selector.slice(DARK.length).trim());
    for (const selector of ['select option', 'input', 'input[type="file"]::file-selector-button',
      ':is(button:disabled, .button:disabled, .icon-button:disabled, input:disabled, select:disabled, textarea:disabled)']) {
      expect(kept, selector).toContain(selector);
    }
  });
});
