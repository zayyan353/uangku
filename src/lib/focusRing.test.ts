import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// MW-76: cincin fokus hanya boleh diatur lewat token, supaya lebar dan jaraknya sama di semua kontrol.
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(match => ({ selector: match[1].trim(), body: match[2] }));
const focusRules = rules.filter(rule => /:focus-(visible|within)/.test(rule.selector));
const declarations = (body: string, property: string) =>
  body.split(';').map(part => part.trim()).filter(part => part.startsWith(`${property}:`)).map(part => part.slice(property.length + 1).trim());

describe('focus ring', () => {
  it('defines one width and one offset', () => {
    expect(css).toMatch(/--focus-width:\s*2px;/);
    expect(css).toMatch(/--focus-offset:\s*2px;/);
    expect(css.match(/--focus-(width|offset):/g)).toHaveLength(2);
  });

  it('draws the shared ring on every native control and on summaries', () => {
    const base = focusRules.find(rule => rule.selector.startsWith('button:focus-visible, input:focus-visible'));
    expect(base?.selector).toContain('summary:focus-visible');
    expect(declarations(base!.body, 'outline')).toEqual(['var(--focus-width) solid var(--focus)']);
    expect(declarations(base!.body, 'outline-offset')).toEqual(['var(--focus-offset)']);
  });

  it('never sets a literal width, offset or colour in a focus rule', () => {
    expect(focusRules.length).toBeGreaterThan(3);
    for (const rule of focusRules) {
      for (const value of declarations(rule.body, 'outline')) expect(['none', 'var(--focus-width) solid var(--focus)'], rule.selector).toContain(value);
      for (const value of declarations(rule.body, 'outline-offset')) expect(['var(--focus-offset)', 'var(--focus-offset-inset)'], rule.selector).toContain(value);
      for (const value of declarations(rule.body, 'outline-color')) expect(value, rule.selector).toMatch(/^var\(--[a-z-]+\)$/);
    }
  });

  it('does not show a ring for pointer focus through :focus-within', () => {
    for (const rule of focusRules.filter(rule => rule.selector.includes(':focus-within'))) expect(declarations(rule.body, 'outline'), rule.selector).toEqual([]);
  });
});
