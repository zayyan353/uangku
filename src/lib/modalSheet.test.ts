import { readStylesheet } from './testing/stylesheet';
import { describe, expect, it } from 'vitest';

// MW-81: di layar ≤600px modal tampil sebagai lembar bawah (bottom sheet) dengan footer menempel.
const css = readStylesheet();

const blocks = (query: string) => {
  const found: string[] = [];
  let start = css.indexOf(query);
  while (start !== -1) {
    const open = css.indexOf('{', start);
    let depth = 0, end = open;
    for (; end < css.length; end++) {
      if (css[end] === '{') depth++;
      if (css[end] === '}' && --depth === 0) break;
    }
    found.push(css.slice(open + 1, end));
    start = css.indexOf(query, end);
  }
  return found;
};
const rules = (text: string) => [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(match => ({ selector: match[1].trim(), body: match[2] }));
const value = (scope: string, selector: string, property: string) => {
  const hits = rules(scope).filter(rule => rule.selector.split(',').map(part => part.trim()).includes(selector))
    .flatMap(rule => rule.body.split(';').map(part => part.trim()).filter(part => part.startsWith(`${property}:`)))
    .map(part => part.slice(property.length + 1).trim());
  return hits.at(-1);
};
const phone = blocks('@media (max-width: 600px)').join('\n');
// MW-242: durations come from the motion tokens in :root, so a token is read back to its seconds.
const token = (name: string) => new RegExp(`${name}:\\s*([^;]+);`).exec(css)?.[1].trim() ?? '';
const seconds = (animation: string) => Number(/(\d*\.?\d+)s\b/.exec(animation.replace(/var\((--[\w-]+)\)/g, (_, name: string) => token(name)))?.[1]);

describe('modal on phones', () => {
  it('anchors the dialog to the bottom edge at full width', () => {
    expect(value(phone, '.modal-backdrop', 'align-items')).toBe('flex-end');
    expect(value(phone, '.modal-backdrop', 'padding')).toMatch(/^\S+ 0 0$/);
    expect(value(phone, '.modal', 'width')).toBe('100%');
    expect(value(phone, '.modal', 'border-radius')).toMatch(/^(\S+) \1 0 0$/);
  });

  it('keeps the footer visible while only the body scrolls', () => {
    expect(value(css, '.modal', 'display')).toBe('flex');
    expect(value(css, '.modal', 'flex-direction')).toBe('column');
    expect(value(css, '.modal-body', 'overflow-y')).toBe('auto');
    expect(value(css, '.modal-body', 'min-height')).toBe('0');
    expect(value(phone, '.modal', 'padding-bottom')).toContain('env(safe-area-inset-bottom)');
  });

  it('slides up in about 0.18 seconds', () => {
    const animation = value(phone, '.modal', 'animation') ?? '';
    const name = animation.split(/\s+/)[0];
    expect(seconds(animation)).toBeGreaterThanOrEqual(0.16);
    expect(seconds(animation)).toBeLessThanOrEqual(0.22);
    expect(blocks(`@keyframes ${name} `).join('')).toMatch(/translateY\(100%\)/);
    expect(seconds(value(phone, '.modal-backdrop', 'animation') ?? '')).toBeGreaterThanOrEqual(0.16);
  });

  it('still switches every animation off for reduced motion', () => {
    expect(blocks('@media (prefers-reduced-motion: reduce)').join('')).toMatch(/animation:\s*none\s*!important/);
  });
});
