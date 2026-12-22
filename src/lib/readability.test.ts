import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyReadability, DEFAULT_READABILITY, parseReadability, readReadability, READABILITY_KEY, sanitizeReadability, writeReadability, type Readability } from './readability';

afterEach(() => vi.unstubAllGlobals());

function documentStub() {
  return { documentElement: { dataset: {} as Record<string, string> } };
}

function storage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => { values.set(key, value); }),
    removeItem: vi.fn((key: string) => { values.delete(key); }),
  };
}

describe('readability preference', () => {
  it('keeps only known sizes and a real true for contrast', () => {
    expect(sanitizeReadability({ textSize: 'large', contrast: true })).toEqual({ textSize: 'large', contrast: true });
    expect(sanitizeReadability({ textSize: 'larger', contrast: 'yes' })).toEqual({ textSize: 'larger', contrast: false });
    expect(sanitizeReadability({ textSize: 'huge', contrast: 1 })).toEqual(DEFAULT_READABILITY);
    expect(sanitizeReadability(null)).toEqual(DEFAULT_READABILITY);
    expect(sanitizeReadability('large')).toEqual(DEFAULT_READABILITY);
  });

  it('reads broken or missing values as the default', () => {
    expect(parseReadability(null)).toEqual(DEFAULT_READABILITY);
    expect(parseReadability('{broken')).toEqual(DEFAULT_READABILITY);
    expect(parseReadability('"large"')).toEqual(DEFAULT_READABILITY);
    expect(parseReadability('{"textSize":"large","contrast":true}')).toEqual({ textSize: 'large', contrast: true });
  });

  it('writes its own key only and removes it when back to the default', () => {
    const ledger = '{"version":1,"transactions":[]}';
    const store = storage({ 'uangku:v1': ledger });
    vi.stubGlobal('localStorage', store);
    expect(writeReadability({ textSize: 'larger', contrast: false })).toBe(true);
    expect(store.values.get(READABILITY_KEY)).toBe('{"textSize":"larger","contrast":false}');
    expect(readReadability()).toEqual({ textSize: 'larger', contrast: false });
    expect(writeReadability(DEFAULT_READABILITY)).toBe(true);
    expect(store.values.has(READABILITY_KEY)).toBe(false);
    expect(store.values.get('uangku:v1')).toBe(ledger);
    expect(store.setItem.mock.calls.every(([key]) => key === READABILITY_KEY)).toBe(true);
  });

  it('survives storage that throws', () => {
    vi.stubGlobal('localStorage', { getItem() { throw Error('blocked'); }, setItem() { throw Error('blocked'); } });
    expect(readReadability()).toEqual(DEFAULT_READABILITY);
    expect(writeReadability({ textSize: 'large', contrast: true })).toBe(false);
  });

  it('sets and clears the html attributes', () => {
    const target = documentStub();
    applyReadability({ textSize: 'large', contrast: true }, target as unknown as Document);
    expect(target.documentElement.dataset).toEqual({ textSize: 'large', contrast: 'high' });
    applyReadability(DEFAULT_READABILITY, target as unknown as Document);
    expect(target.documentElement.dataset).toEqual({});
    expect(() => applyReadability(DEFAULT_READABILITY, undefined)).not.toThrow();
  });

  it('ends the colour transitions a change after startup starts', () => {
    class CSSTransition { finish = vi.fn(); }
    class CSSAnimation { finish = vi.fn(); }
    const transitions = [new CSSTransition(), new CSSTransition()];
    const looping = new CSSAnimation();
    const dataset: Record<string, string> = {};
    const getAnimations = vi.fn(() => [...transitions, looping]);
    const target = { documentElement: { dataset }, getAnimations } as unknown as Document;
    applyReadability({ textSize: 'larger', contrast: true }, target);
    expect(dataset).toEqual({ textSize: 'larger', contrast: 'high' });
    expect(transitions.map(t => t.finish.mock.calls.length)).toEqual([1, 1]);
    expect(looping.finish).not.toHaveBeenCalled();
    applyReadability({ textSize: 'larger', contrast: true }, target);
    expect(getAnimations).toHaveBeenCalledTimes(1);
  });
});

describe('first paint agrees with the mounted readability choice', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  const bootstrap = html.match(/<script id="uangku-readability-bootstrap">([\s\S]*?)<\/script>/)?.[1];
  if (!bootstrap) throw new Error('Readability bootstrap missing');

  const stored: (string | null)[] = [null, '{broken', '"large"', 'null', '{"textSize":"huge","contrast":"yes"}',
    '{"textSize":"large","contrast":false}', '{"textSize":"larger","contrast":true}', '{"contrast":true}'];
  it.each(stored)('applies %s the same way before React', raw => {
    const early = documentStub();
    const getItem = vi.fn(() => raw);
    runInNewContext(bootstrap, { document: early, localStorage: { getItem } });
    const mounted = documentStub();
    const value: Readability = parseReadability(raw);
    applyReadability(value, mounted as unknown as Document);
    expect(early.documentElement.dataset).toEqual(mounted.documentElement.dataset);
    expect(getItem).toHaveBeenCalledExactlyOnceWith(READABILITY_KEY);
  });

  it('renders safely when storage is unavailable', () => {
    const target = documentStub();
    runInNewContext(bootstrap, { document: target, localStorage: { getItem() { throw Error('blocked'); } } });
    expect(target.documentElement.dataset).toEqual({});
  });
});

describe('readability styles', () => {
  const css = readFileSync(new URL('../styles/keterbacaan.css', import.meta.url), 'utf8');
  it('enlarges every text size token for both larger sizes, in order', () => {
    for (const size of ['large', 'larger']) {
      const block = css.match(new RegExp(`html\\[data-text-size="${size}"\\] \\{([^}]*)\\}`))?.[1] ?? '';
      const values = ['xs', 'sm', 'md', 'base', 'lg', 'xl'].map(token => Number(block.match(new RegExp(`--text-${token}: (\\d+)px`))?.[1]));
      expect(values.every(Number.isFinite)).toBe(true);
      expect(values).toEqual([...values].sort((a, b) => a - b));
    }
  });

  it('gives the dark theme its own high-contrast colours', () => {
    expect(css).toMatch(/html\[data-contrast="high"\] \{[^}]*--text-muted: var\(--text\)/);
    expect(css).toMatch(/html\[data-theme="dark"\]\[data-contrast="high"\] \{[^}]*--line:/);
  });
});
