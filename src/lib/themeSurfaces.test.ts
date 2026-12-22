import { readStylesheet } from './testing/stylesheet';
import { describe, expect, it } from 'vitest';

// MW-63a: permukaan dan garis berganti tema lewat token, bukan lewat aturan gelap per komponen.
const css = readStylesheet();
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(match => ({ selector: match[1].trim().replace(/\s+/g, ' '), body: match[2] }));
const DARK = 'html[data-theme="dark"]';
const darkTokens = rules.find(rule => rule.selector === DARK)!.body;
const darkRules = rules.filter(rule => rule.selector.startsWith(`${DARK} `));

const tokens = ['divider', 'row-hover', 'row-selected', 'track', 'scrollbar-thumb', 'scrollbar-track',
  'tint-surface', 'tint-border', 'dashed-surface', 'dashed-border', 'drop-active-surface', 'drop-active-border',
  'backdrop', 'nav-surface', 'nav-border', 'import-row-surface'];
// MW-246: bayangan modal, menu munculan, dan navigasi HP kini memakai --shadow-sm dan --shadow-lg dari :root,
// yang ditimpa tema gelap (diperiksa di styles.test.ts).
const surfaces = ['panel', 'stat-card', 'wallet-card', 'modal', 'modal-backdrop', 'modal-header', 'modal-footer',
  'wallet-row', 'wallet-row-wrap', 'wallet-card-footer', 'bulk-review-confirm', 'table-wrap', 'category-track',
  'add-wallet-card', 'import-dropzone', 'generic-import-file', 'review-scope', 'bulk-review-panel',
  'transfer-suggestion', 'import-bulk-category', 'opening-checkbox', 'fx-section', 'import-summary',
  'mobile-nav', 'account-panel'];
// Subjek aturan: salah satu kelas di atas atau sel/baris tabel, boleh diikuti pseudo-class atau .dragging.
const surfaceSubject = new RegExp(`(?:\\.(?:${surfaces.join('|')})|(?:^|[\\s>])(?:tr|th|td))(?::[a-z-]+(?:\\([^)]*\\))?|\\.dragging)*$`);
const paint = /(?:^|;)\s*(?:background(?:-color)?|border(?:-(?:top|right|bottom|left))?(?:-color)?|box-shadow|scrollbar-color)\s*:/;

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

describe('theme surfaces and lines', () => {
  it('recognises a surface as the subject of a dark selector', () => {
    expect(subjects(`${DARK} :is(.panel, .transactions-table tbody tr:has(input.selection-checkbox:checked))`))
      .toEqual(['.panel', '.transactions-table tbody tr:has(input.selection-checkbox:checked)']);
    for (const subject of ['.panel', '.wallet-row:hover', '.import-table td', '.import-dropzone.dragging', '.transactions-table tbody tr:has(input.selection-checkbox:checked)']) expect(subject).toMatch(surfaceSubject);
    for (const subject of ['.mobile-nav button.active', '.modal-close', '.wallet-card-top .icon-button', '.sidebar']) expect(subject).not.toMatch(surfaceSubject);
  });

  it('defines every surface and line token for the dark theme', () => {
    for (const token of tokens) expect(darkTokens, token).toMatch(new RegExp(`(?:^|;)\\s*--${token}:`));
  });

  it('keeps the light value as the fallback wherever such a token is read', () => {
    for (const token of tokens) {
      const uses = css.match(new RegExp(`var\\(--${token}\\b[^-]`, 'g')) ?? [];
      expect(uses.length, token).toBeGreaterThan(0);
      for (const use of uses) expect(use, token).toBe(`var(--${token},`);
    }
  });

  it('paints no surface or line from a dark-only rule', () => {
    // Penjaga pembaca CSS; MW-63c memindahkan kontrol formulir ke token sehingga aturan gelap tinggal sedikit.
    expect(darkRules.length).toBeGreaterThan(8);
    const offenders = darkRules.filter(rule => paint.test(rule.body) && subjects(rule.selector).some(subject => surfaceSubject.test(subject)));
    expect(offenders.map(rule => rule.selector)).toEqual([]);
  });
});
