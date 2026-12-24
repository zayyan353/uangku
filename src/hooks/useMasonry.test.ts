import { afterEach, describe, expect, it, vi } from 'vitest';
import { loneCards, masonryGrid, masonrySpan, pairGrid, planMasonry } from './useMasonry';

class FakeCard {
  props = new Map<string, string>();
  dataset: Record<string, string> = {};
  wide = false;
  style = { setProperty: (key: string, value: string) => this.props.set(key, value), removeProperty: (key: string) => this.props.delete(key) };
  offsetParent: object | null = {};
  children = [{ part: true }];
  constructor(public height: number) {}
  getBoundingClientRect() { return { height: this.height }; }
}
function fakeGrid(columns: string, heights: number[], styleColumns = String(columns.split(' ').filter(Boolean).length)) {
  const classes = new Set<string>();
  const children = heights.map(height => new FakeCard(height));
  vi.stubGlobal('HTMLElement', FakeCard);
  vi.stubGlobal('getComputedStyle', (element: unknown) => ({ gridTemplateColumns: columns, columnGap: '16px',
    getPropertyValue: (name: string) => name === '--masonry-columns' ? ` ${styleColumns}` : element instanceof FakeCard && element.wide ? ' 1' : '' }));
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => { run(); return 1; });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  const observers: { disconnect: ReturnType<typeof vi.fn>; observe: ReturnType<typeof vi.fn> }[] = [];
  class Observer { disconnect = vi.fn(); observe = vi.fn(); constructor() { observers.push(this); } }
  vi.stubGlobal('ResizeObserver', Observer);
  vi.stubGlobal('MutationObserver', Observer);
  const grid = { children, classList: { add: (name: string) => classes.add(name), remove: (name: string) => classes.delete(name) } };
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
    // MW-354a: a card's content is watched too, since a filled card keeps its height when its content shrinks.
    expect(observers[0].observe).toHaveBeenCalledWith(children[0].children[0]);
    cleanup();
    expect(classes.has('is-masonry')).toBe(false);
    expect(children[0].props.size).toBe(0);
    expect(observers.every(observer => observer.disconnect.mock.calls.length > 0)).toBe(true);
  });

  it('places cards in the shorter column and shows a half-width card with no partner wide', () => {
    const { grid, children } = fakeGrid('400px 400px', [200, 80, 120, 300, 90]);
    children[3].wide = true;
    masonryGrid(grid);
    expect(children.map(card => card.props.get('--masonry-column'))).toEqual(['1', '2', '2', '1 / -1', '1 / -1']);
    expect(children[4].dataset.masonryLone).toBe('');
    expect(children[0].dataset.masonryLone).toBeUndefined();
    // 54 rows on the left; 24 + 34 = 58 on the right, so the left card is stretched to meet it.
    expect(children[0].props.get('--masonry-rows')).toBe('58');
    expect(children[0].dataset.masonryFill).toBe('');
    expect(children[3].props.get('--masonry-row')).toBe('59');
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

  it('finds half-width cards with no half-width neighbour', () => {
    expect(loneCards([false, true, false, false, true, false])).toEqual([true, false, false, false, false, true]);
    expect(loneCards([false])).toEqual([true]);
    expect(loneCards([])).toEqual([]);
  });

  it('evens both columns before a wide card and at the end', () => {
    const slots = planMasonry([{ wide: false, rows: 10 }, { wide: false, rows: 30 }, { wide: false, rows: 5 }, { wide: true, rows: 8 }]);
    expect(slots).toEqual([
      { column: '1', row: 1, rows: 10, fill: false },
      { column: '2', row: 1, rows: 30, fill: true },
      { column: '1', row: 11, rows: 20, fill: true },
      { column: '1 / -1', row: 31, rows: 8, fill: false },
    ]);
  });

  it('MW-354a: never stretches a card more than 96px; a pair that ends further apart is stacked', () => {
    // A short card beside a very tall one: both are shown wide, each with its own height across both columns.
    expect(planMasonry([{ wide: false, rows: 40, wideRows: 30 }, { wide: false, rows: 300, wideRows: 200 }, { wide: true, rows: 8 }])).toEqual([
      { column: '1 / -1', row: 1, rows: 30, fill: false },
      { column: '1 / -1', row: 31, rows: 200, fill: false },
      { column: '1 / -1', row: 231, rows: 8, fill: false },
    ]);
    // Within 24 rows the shorter card is still stretched to meet the other column.
    expect(planMasonry([{ wide: false, rows: 40 }, { wide: false, rows: 64 }]).map(slot => [slot.rows, slot.fill])).toEqual([[64, true], [64, true]]);
  });

  it('MW-354a: in a longer run only the last card is shown wide when the columns would end far apart', () => {
    const slots = planMasonry([{ wide: false, rows: 50 }, { wide: false, rows: 48 }, { wide: false, rows: 26 }, { wide: false, rows: 120, wideRows: 70 }]);
    expect(slots.map(slot => slot.column)).toEqual(['1', '2', '2', '1 / -1']);
    expect(slots[3]).toEqual({ column: '1 / -1', row: 75, rows: 70, fill: false });
    expect(slots[0].fill && slots[0].rows === 74).toBe(true);
  });

  it('MW-354b: a short card beside a stack of two that ends far lower is not stretched; the last card goes wide', () => {
    // A few lines on the left; a short card and a long form stacked on the right, then a wide card.
    const slots = planMasonry([{ wide: false, rows: 90 }, { wide: false, rows: 84 }, { wide: false, rows: 300, wideRows: 220 }, { wide: true, rows: 10 }]);
    expect(slots.map(slot => slot.column)).toEqual(['1', '2', '1 / -1', '1 / -1']);
    expect(slots.slice(0, 2).map(slot => [slot.rows, slot.fill])).toEqual([[90, true], [90, true]]);
    expect(slots[2]).toEqual({ column: '1 / -1', row: 91, rows: 220, fill: false });
  });

  it('MW-354r: follows the stylesheet’s one column even while the resolved tracks still hold an implicit second', () => {
    // An iPad turned to portrait: the cards placed in column 2 keep a second track in the resolved list.
    const { grid, classes, children } = fakeGrid('40px 700px', [200, 80], '1');
    children[0].props.set('--masonry-column', '2');
    children[0].dataset.masonryLone = '';
    classes.add('is-masonry');
    masonryGrid(grid);
    expect(classes.has('is-masonry')).toBe(false);
    expect(children[0].props.size).toBe(0);
    expect(children[0].dataset.masonryLone).toBeUndefined();
  });
});

describe('MW-354a pair grid', () => {
  it('stacks two side-by-side cards whose heights differ by more than 96px, and measures them side by side', () => {
    const { grid, children } = fakeGrid('500px 400px', [120, 600]);
    const dataset: Record<string, string> = {};
    const styles = new Map<string, string>();
    const seen: string[] = [];
    Object.assign(grid, { dataset, style: { setProperty: (key: string, value: string) => styles.set(key, value), removeProperty: (key: string) => styles.delete(key) } });
    children[0].getBoundingClientRect = () => { seen.push(styles.get('align-items') ?? ''); return { height: 120 }; };
    const cleanup = pairGrid(grid)!;
    expect(dataset.stacked).toBe('');
    expect(seen).toEqual(['start']);
    expect(styles.size).toBe(0);
    children[1].height = 180;
    pairGrid(grid);
    expect(dataset.stacked).toBeUndefined();
    cleanup();
  });

  it('leaves one column alone', () => {
    const { grid } = fakeGrid('900px', [120, 600]);
    const dataset: Record<string, string> = {};
    Object.assign(grid, { dataset, style: { setProperty: () => {}, removeProperty: () => {} } });
    pairGrid(grid);
    expect(dataset.stacked).toBeUndefined();
  });
});
