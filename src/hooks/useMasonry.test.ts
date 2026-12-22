import { afterEach, describe, expect, it, vi } from 'vitest';
import { masonryGrid, masonrySpan } from './useMasonry';

class FakeCard {
  props = new Map<string, string>();
  style = { setProperty: (key: string, value: string) => this.props.set(key, value), removeProperty: (key: string) => this.props.delete(key) };
  offsetParent: object | null = {};
  constructor(public height: number) {}
  getBoundingClientRect() { return { height: this.height }; }
}
function fakeGrid(columns: string, heights: number[]) {
  const classes = new Set<string>();
  const children = heights.map(height => new FakeCard(height));
  vi.stubGlobal('HTMLElement', FakeCard);
  vi.stubGlobal('getComputedStyle', () => ({ gridTemplateColumns: columns, columnGap: '16px' }));
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => { run(); return 1; });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  const observers: { disconnect: ReturnType<typeof vi.fn> }[] = [];
  class Observer { disconnect = vi.fn(); observe = vi.fn(); constructor() { observers.push(this); } }
  vi.stubGlobal('ResizeObserver', Observer);
  vi.stubGlobal('MutationObserver', Observer);
  const grid = { children, classList: { toggle: (name: string, on: boolean) => on ? classes.add(name) : classes.delete(name), remove: (name: string) => classes.delete(name) } };
  return { grid: grid as unknown as HTMLElement, classes, children, observers };
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('T14 masonry card grid', () => {
  it('spans the 4px rows a card needs, with the gap under it', () => {
    expect(masonrySpan(100, 16)).toBe(29);
    expect(masonrySpan(101, 16)).toBe(30);
    expect(masonrySpan(0, 0)).toBe(1);
  });

  it('sets each visible card’s span in two columns and clears everything on cleanup', () => {
    const { grid, classes, children, observers } = fakeGrid('400px 400px', [200, 80]);
    children[1].offsetParent = null;
    const cleanup = masonryGrid(grid)!;
    expect(classes.has('is-masonry')).toBe(true);
    expect(children[0].props.get('--masonry-rows')).toBe('54');
    expect(children[1].props.has('--masonry-rows')).toBe(false);
    cleanup();
    expect(classes.has('is-masonry')).toBe(false);
    expect(children[0].props.size).toBe(0);
    expect(observers.every(observer => observer.disconnect.mock.calls.length > 0)).toBe(true);
  });

  it('leaves a one-column grid as the stylesheet lays it out', () => {
    const { grid, classes, children } = fakeGrid('800px', [200]);
    masonryGrid(grid);
    expect(classes.has('is-masonry')).toBe(false);
    expect(children[0].props.size).toBe(0);
  });

  it('does nothing without a grid or ResizeObserver', () => {
    expect(masonryGrid(null)).toBeUndefined();
    const { grid } = fakeGrid('400px 400px', [10]);
    vi.stubGlobal('ResizeObserver', undefined);
    expect(masonryGrid(grid)).toBeUndefined();
  });
});
