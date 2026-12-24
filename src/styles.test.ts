import { readdirSync, readFileSync } from 'node:fs';
import { readStylesheet } from './lib/testing/stylesheet';
import { describe, expect, it } from 'vitest';

/** Stylesheet without comments, so prose that mentions a keyword is not counted. */
const css = readStylesheet();

/** Returns the body of the first block that starts at `start`, without the outer braces. */
function blockAt(start: number): string {
  const open = css.indexOf('{', start);
  let depth = 0;
  for (let index = open; index < css.length; index += 1) {
    if (css[index] === '{') depth += 1;
    else if (css[index] === '}' && (depth -= 1) === 0) return css.slice(open + 1, index);
  }
  throw new Error('Unclosed CSS block');
}

/** Splits a selector list on top-level commas, ignoring commas inside :is(), :not() and :has(). */
function splitSelectors(list: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < list.length; index += 1) {
    if (list[index] === '(') depth += 1;
    else if (list[index] === ')') depth -= 1;
    else if (list[index] === ',' && depth === 0) { parts.push(list.slice(start, index)); start = index + 1; }
  }
  return [...parts, list.slice(start)].map(part => part.trim().replace(/\s+/g, ' '));
}

/** "<at-rule context> || <selector>" for every rule written for a single selector. */
function singleSelectorRules(source: string, context = ''): string[] {
  const found: string[] = [];
  let start = 0;
  for (let index = 0; index < source.length; index += 1) {
    if (source[index] !== '{') continue;
    const prelude = source.slice(start, index).trim().replace(/\s+/g, ' ');
    let depth = 0;
    let end = index;
    for (; end < source.length; end += 1) {
      if (source[end] === '{') depth += 1;
      else if (source[end] === '}' && (depth -= 1) === 0) break;
    }
    const body = source.slice(index + 1, end);
    if (prelude.startsWith('@')) {
      if (!prelude.startsWith('@keyframes')) found.push(...singleSelectorRules(body, context ? `${context} ${prelude}` : prelude));
    } else if (splitSelectors(prelude).length === 1) {
      found.push(`${context} || ${prelude}`);
    }
    index = end;
    start = end + 1;
  }
  return found;
}

// MW-64: selektor yang masih ditulis di lebih dari satu aturan dalam konteks yang sama.
// `:root` dan `body` sengaja dibiarkan: token dikelompokkan per tema/area dan beberapa
// tes membaca blok token itu.
const ALLOWED_DUPLICATE_SELECTORS = [
  ' || :root',
  ' || body',
];

describe('styles.css', () => {
  it('defines each single selector once per media context, apart from the known exceptions', () => {
    const counts = new Map<string, number>();
    for (const key of singleSelectorRules(css)) counts.set(key, (counts.get(key) ?? 0) + 1);
    expect(counts.size).toBeGreaterThan(100);
    const duplicates = [...counts].filter(([, count]) => count > 1).map(([key]) => key);
    expect(duplicates.filter(key => !ALLOWED_DUPLICATE_SELECTORS.includes(key))).toEqual([]);
  });

  it('uses only the documented breakpoints (MW-67)', () => {
    const official = new Set(['max-width: 370px', 'max-width: 420px', 'max-width: 600px', 'max-width: 640px',
      'min-width: 641px', 'max-width: 760px', 'min-width: 761px', 'max-width: 1000px', 'max-width: 1190px',
      'max-width: 1320px', 'min-width: 1550px']);
    const widths = [...css.matchAll(/@media[^{]*/g)].flatMap(match => [...match[0].matchAll(/\((m(?:ax|in)-width:\s*\d+px)\)/g)].map(part => part[1].replace(/\s+/g, ' ')));
    expect(widths.length).toBeGreaterThan(35);
    expect([...new Set(widths.filter(width => !official.has(width)))]).toEqual([]);
    // Every official width is still in use, so the list at the top of styles.css stays honest.
    expect([...official].filter(width => !widths.includes(width))).toEqual([]);
  });

  it('takes stacking, radius and body text sizes from the shared scale (MW-66)', () => {
    const literal = (property: string) => [...css.matchAll(new RegExp(`(?<![-\\w])${property}:\\s*([^;}]+)`, 'g'))].map(match => match[1].trim());
    // z-index 0 and 1 only order siblings inside one component; anything above that is a layer and has a token.
    expect(literal('z-index').filter(value => !/^(0|1|var\(--z-[a-z-]+\))$/.test(value))).toEqual([]);
    expect(literal('border-radius').filter(value => !value.split(/\s+/).every(part => /^(0|50%|2px|var\(--radius(-[a-z0-9]+)?\))$/.test(part)))).toEqual([]);
    expect(literal('font-size').filter(value => /^1[0-6]px$/.test(value))).toEqual([]);
  });

  it('gives emphasised light-theme text one of two colours (MW-74)', () => {
    // Dark theme sets --text-emphasis; light theme falls back to a token, never to a one-off hex value.
    const fallbacks = [...css.matchAll(/var\(--text-emphasis,\s*([^;}]+?)\)\s*[;}]/g)].map(match => match[1].trim());
    expect(fallbacks.length).toBeGreaterThan(10);
    expect(fallbacks.filter(value => value.includes('#'))).toEqual([]);
    expect(fallbacks.filter(value => value === 'var(--text-accent)').length).toBeGreaterThan(5);
  });

  it('keeps spacing of 16px and more on even values (MW-80)', () => {
    const values = [...css.matchAll(/(?<![-\w])(?:padding|margin|gap|row-gap|column-gap)(?:-[a-z]+)?:\s*([^;}]+)/g)]
      .flatMap(match => [...match[1].matchAll(/(?<![\d.-])(\d+)px/g)].map(part => Number(part[1])));
    expect(values.length).toBeGreaterThan(500);
    expect([...new Set(values.filter(value => value >= 16 && value % 2 === 1))]).toEqual([]);
  });

  it('keeps !important only inside prefers-reduced-motion', () => {
    let rest = css;
    let motionBlocks = 0;
    for (let at = css.indexOf('prefers-reduced-motion'); at !== -1; at = css.indexOf('prefers-reduced-motion', at + 1)) {
      const body = blockAt(at);
      if (body.includes('!important')) motionBlocks += 1;
      rest = rest.replace(body, '');
    }
    expect(motionBlocks).toBeGreaterThan(0);
    const offenders = rest.split('\n').filter(line => line.includes('!important')).map(line => line.trim());
    expect(offenders).toEqual([]);
  });

  it('times every transition and animation with the motion tokens (MW-242)', () => {
    let rest = css;
    for (let at = css.indexOf('prefers-reduced-motion'); at !== -1; at = css.indexOf('prefers-reduced-motion', at + 1)) rest = rest.replace(blockAt(at), '');
    const declarations = [...rest.matchAll(/(?<![-\w])(transition|animation):\s*([^;}]+)/g)].map(match => `${match[1]}: ${match[2].trim()}`);
    expect(declarations.length).toBeGreaterThan(10);
    const offenders = declarations.filter(declaration => {
      const value = declaration.slice(declaration.indexOf(':') + 1);
      if (value.trim() === 'none') return false;
      return value.split(',').some(part => /\ball\b/.test(part) || /\d+m?s\b/.test(part) || !part.includes('var(--motion-') || !part.includes('var(--ease)'));
    });
    expect(offenders).toEqual([]);
  });

  it('rounds cards and panels at 16px, modals at 20px, and keeps inner boxes smaller (MW-243)', () => {
    expect(css).toMatch(/--radius:\s*16px;/);
    expect(css).toMatch(/--radius-modal:\s*20px;/);
    const owners = (token: string) => [...css.matchAll(new RegExp(`([^{}]+)\\{[^{}]*border-radius:[^;}]*var\\(${token}\\)`, 'g'))]
      .flatMap(match => splitSelectors(match[1].trim()));
    expect(owners('--radius').sort()).toEqual(['.balance-card', '.panel', '.purpose-summary', '.recap-card', '.stat-card', '.wallet-card']);
    expect(owners('--radius-modal')).toEqual(['.modal', '.modal', '.modal']);
    expect(owners('--radius-2xl')).toEqual(['.import-file-icon']);
  });

  it('keeps 700 for the brand only (sidebar, and the phone top bar since MW-315) and no letter spacing on text under 16px (MW-244)', () => {
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(match => ({ selectors: splitSelectors(match[1].trim()), body: match[2] }));
    expect(rules.filter(rule => /font-weight:\s*700/.test(rule.body)).flatMap(rule => rule.selectors).sort()).toEqual(['.brand-copy', '.brand-mark', '.topbar-brand-name']);
    const smallest = (size: string) => Number(/(\d+)px/.exec(size)?.[1] ?? 0);
    const offenders = rules.filter(rule => {
      const spacing = /letter-spacing:\s*([^;]+)/.exec(rule.body)?.[1].trim();
      if (!spacing || spacing === '0') return false;
      return smallest(/font-size:\s*([^;]+)/.exec(rule.body)?.[1] ?? '') < 16;
    });
    expect(offenders.map(rule => rule.selectors.join(', '))).toEqual([]);
  });

  it('writes labels in sentence case instead of uppercase (MW-245)', () => {
    expect(css).not.toMatch(/text-transform:\s*uppercase/);
  });

  it('gives depth with two neutral shadow levels, only to floating things (MW-246)', () => {
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(match => ({ selectors: splitSelectors(match[1].trim()), body: match[2] }));
    const level = (selector: string, name: string) => new RegExp(`--${name}:\\s*0 \\d+px \\d+px #000(000)?[0-9a-f]{1,2};`).test(rules.find(rule => rule.selectors.includes(selector))?.body ?? '');
    for (const scope of [':root', 'html[data-theme="dark"]']) for (const name of ['shadow-sm', 'shadow-lg']) expect(level(scope, name), `${scope} ${name}`).toBe(true);
    const shadows = rules.flatMap(rule => [...rule.body.matchAll(/(?<![-\w])box-shadow:\s*([^;]+)/g)].map(match => ({ selectors: rule.selectors, value: match[1].trim() })));
    // Lines drawn with box-shadow (inset outlines, error rings) and "none" are not depth.
    const depth = shadows.filter(shadow => shadow.value !== 'none' && !/^(inset |0 0 0 )/.test(shadow.value));
    expect(depth.filter(shadow => !/^var\(--shadow-(sm|lg)\)$/.test(shadow.value))).toEqual([]);
    expect(depth.flatMap(shadow => shadow.selectors).sort()).toEqual(['.account-panel', '.mobile-nav button.mobile-record', '.modal', '.toast']);
  });

  it('spaces margins, paddings and gaps on the 4px grid (MW-249)', () => {
    // Steps of 1, 2 and 6px stay allowed for hairlines and the inside of small controls.
    const declarations = [...css.matchAll(/(?<![-\w])((?:margin|padding)(?:-[a-z-]+)?|gap|row-gap|column-gap)\s*:\s*([^;}]+)/g)];
    expect(declarations.length).toBeGreaterThan(500);
    const offenders = declarations.flatMap(match => [...match[2].matchAll(/(?<![\d.])(\d+)px\b/g)]
      .map(value => Number(value[1])).filter(value => ![0, 1, 2, 6].includes(value) && value % 4 !== 0)
      .map(value => `${match[1]}: ${match[2].trim()} (${value}px)`));
    expect(offenders).toEqual([]);
  });

  it('lets the balance card lead the overview instead of three equal cards (MW-250)', () => {
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(match => ({ selectors: splitSelectors(match[1].trim()), body: match[2] }));
    const grids = rules.filter(rule => rule.selectors.includes('.overview-grid')).map(rule => /grid-template-columns:\s*([^;]+)/.exec(rule.body)?.[1].trim()).filter(Boolean);
    expect(grids[0]).toBe('minmax(0, 1.7fr) minmax(240px, 1fr)');
    // Every layout has the balance card plus at most one column of small cards beside it.
    for (const columns of grids) expect(columns!.split(/\s+(?=minmax)/).length, columns).toBeLessThanOrEqual(2);
    expect(rules.filter(rule => rule.selectors.some(selector => /\.stat-card$/.test(selector)) && /min-height:\s*[1-9]/.test(rule.body)).map(rule => rule.selectors.join(', '))).toEqual([]);
  });

  it('keeps the QR code square from its box, not from the SVG, so nothing is drawn over it on iPhone Safari (MW-359a)', () => {
    expect(css).toMatch(/\.qr-code-box::before \{[^}]*padding-top: 100%/);
    expect(css).toMatch(/\.qr-code \{[^}]*position: absolute;[^}]*inset: 0;/);
    // The old rule sized the SVG by itself with height: auto, which Safari collapsed to nothing inside the grid.
    expect(css).not.toMatch(/\.qr-code \{[^}]*height: auto/);
    const component = readFileSync('src/components/QrTransferDialogs.tsx', 'utf8');
    expect(component).toMatch(/className="qr-code-box"[\s\S]{0,120}<svg className="qr-code"/);
  });

  it('makes the phone theme button a 44px square like the search and privacy buttons beside it (MW-305)', () => {
    const rule = css.match(/\.topbar \.theme-picker \{([^}]*)\}/g)?.find(text => text.includes('width'));
    expect(rule).toContain('width: 44px');
    expect(rule).toContain('height: 44px');
    expect(rule).toContain('border-radius: var(--radius-md)');
  });

  it('uses only the 400, 500, 600 and 700 font weights', () => {
    const weights = [...css.matchAll(/font-weight:\s*([^;}]+)/g)].map(match => match[1].trim());
    expect(weights.length).toBeGreaterThan(0);
    expect(weights.filter(weight => !['400', '500', '600', '700'].includes(weight))).toEqual([]);
  });

  it('uses the system font stack and bundles no font file', () => {
    // MW-357a: the device's own interface font is the official choice (panduan-desain bagian 4).
    // Inter is never loaded, so naming it only made machines that happen to have it installed look different.
    expect(css).toContain('font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;');
    expect(css).not.toMatch(/font-family:[^;]*\bInter\b/);
    expect(css).not.toContain('@font-face');
  });
});

describe('styles.css split (MW-71)', () => {
  const entry = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');
  const imports = [...entry.matchAll(/@import\s+'\.\/styles\/([^']+)';/g)].map(match => match[1]);

  it('holds only the import list, so the order of the files is the cascade order', () => {
    expect(entry.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@import\s+'[^']+';/g, '').trim()).toBe('');
    expect(imports.length).toBeGreaterThan(5);
  });

  it('imports every file in src/styles exactly once, and nothing imports further', () => {
    const files = readdirSync(new URL('./styles/', import.meta.url)).filter(name => name.endsWith('.css')).sort();
    expect([...imports].sort()).toEqual(files);
    expect(new Set(imports).size).toBe(imports.length);
    for (const name of files) expect(readFileSync(new URL(`./styles/${name}`, import.meta.url), 'utf8')).not.toMatch(/@import/);
  });
});

describe('one block per breakpoint in each file (MW-64c)', () => {
  // Kept apart because joining them would move a rule past another rule of equal weight that styles the
  // same element (see MW-64c in MICRO_TASKS.md). Joining one is fine once that order is shown to hold.
  const KEPT_APART: Record<string, number> = {
    'impor-dan-responsif.css (max-width: 760px)': 2,
    'kategori-dan-arus.css (max-width: 600px)': 8,
    'penyempurnaan.css (max-width: 760px)': 2,
    'tema.css (max-width: 420px)': 2,
    'transaksi.css (max-width: 640px)': 2,
  };

  it('has no second @media block with the same condition outside the documented exceptions', () => {
    const repeated: Record<string, number> = {};
    for (const name of readdirSync(new URL('./styles/', import.meta.url)).filter(file => file.endsWith('.css'))) {
      const text = readFileSync(new URL(`./styles/${name}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      const counts = new Map<string, number>();
      for (const match of text.matchAll(/@media\s*([^{]+?)\s*\{/g)) counts.set(match[1], (counts.get(match[1]) ?? 0) + 1);
      for (const [condition, count] of counts) if (count > 1) repeated[`${name} ${condition}`] = count;
    }
    expect(repeated).toEqual(KEPT_APART);
  });
});

describe('anti-slop check (MW-358)', () => {
  it('draws no decorative rings behind the balance', () => {
    // MW-358a: the rings behind the balance said nothing (panduan-desain bagian 15, bercak di belakang konten).
    expect(css).not.toContain('balance-orbit');
    expect(readFileSync('src/components/CashflowOverview.tsx', 'utf8')).not.toContain('balance-orbit');
  });
});

describe('anti-slop icons (MW-358b)', () => {
  it('uses no sparkle or lightning icons for features', () => {
    // MW-358b: panduan-desain bagian 15, ikon kilau dan petir diganti ikon yang menjelaskan isinya.
    const sources = ['src/App.tsx', 'src/components/TransactionModal.tsx'].map(path => readFileSync(path, 'utf8')).join('\n');
    expect(sources).not.toMatch(/\b(Sparkles?|Zap|WandSparkles|Bot)\b/);
  });
});

describe('anti-slop arrows (MW-358c)', () => {
  it('puts no arrow icon at the end of buttons and links', () => {
    // MW-358c: panduan-desain bagian 15, panah di setiap tombol. Arrows stay only where they show a direction.
    const files = readdirSync('src/components').filter(name => name.endsWith('.tsx') && !name.includes('.test.'))
      .map(name => `src/components/${name}`).concat('src/App.tsx');
    const ending = files.filter(path => /<ArrowRight size=\{\d+\} *\/>\s*<\/button>|<ArrowRight size=\{\d+\} *\/>\s*\n\s*<\/button>/.test(readFileSync(path, 'utf8')));
    expect(ending).toEqual([]);
  });
});

describe('anti-slop surfaces (MW-358d)', () => {
  it('keeps the phone menu solid, with blur only behind dialogs', () => {
    // MW-358d: panduan-desain bagian 15, kaca buram di elemen biasa. Menu bawah HP memakai permukaan padat.
    const blurred = [...css.matchAll(/([^{}]+)\{[^{}]*backdrop-filter[^{}]*\}/g)].map(match => match[1].trim());
    expect(blurred).toEqual(['.modal-backdrop']);
    expect(css).toMatch(/--nav-surface: #18271f;/);
    expect(css).toMatch(/\.mobile-nav \{[^}]*var\(--nav-surface, #fcfff8\)/);
  });
});

describe('anti-slop layout (MW-358e)', () => {
  it('lets the upcoming items grow into the free room instead of a fixed narrow width', () => {
    // MW-358e: di laptop satu-dua tagihan dulu kejepit 168 px di panel lebar, dan "Terlambat · Kemarin" turun baris.
    expect(css).toMatch(/\.upcoming-item \{ flex: 1 0 168px; max-width: 280px;/);
    expect(css).toMatch(/@media \(min-width: 761px\) \{ \.upcoming-item \{ flex-basis: 216px; \} \}/);
  });
});
