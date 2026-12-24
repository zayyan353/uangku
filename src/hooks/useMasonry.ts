/**
 * T14 (siap jual): a two-column card grid where a short card no longer leaves an empty gap beside a tall one.
 * While the grid shows more than one column, each card spans as many 4px rows as its height needs.
 * MW-328c: cards are placed by `planMasonry`: a half-width card goes to the shorter column, a wide card (CSS
 * `--masonry-wide: 1`) starts under both columns, a half-width card with no half-width neighbour before the next wide
 * card is shown wide, and where two columns end before a wide card or at the end, the last card of each is given
 * a minimum height that ends both on the same line (a minimum, not a stretch, so a card that grows is measured again). Cards keep their DOM order, so keyboard order does not change, and the next card always
 * goes to the column that ends higher, so reading order stays close to it.
 * In one column, or where ResizeObserver is missing, the grid stays as the stylesheet lays it out.
 */
const MASONRY_ROW = 4;

/** Rows a card of `height` px spans, with the grid's `gap` px kept under it. */
export function masonrySpan(height: number, gap: number): number {
  return Math.max(1, Math.ceil((height + gap) / MASONRY_ROW));
}

/** Which half-width cards have no half-width neighbour between the wide cards around them, so are shown wide. */
export function loneCards(wide: readonly boolean[]): boolean[] {
  return wide.map((isWide, index) => !isWide
    && (index === 0 || wide[index - 1]) && (index === wide.length - 1 || wide[index + 1]));
}

export interface MasonrySlot { column: '1' | '2' | '1 / -1'; row: number; rows: number; fill: boolean }

/** Places visible cards (in DOM order) on 1-based grid rows; `rows` are the spans from `masonrySpan`. */
export function planMasonry(cards: readonly { wide: boolean; rows: number }[]): MasonrySlot[] {
  const slots: MasonrySlot[] = [];
  const bottom = [1, 1];
  const last: (number | undefined)[] = [undefined, undefined];
  const even = () => {
    const end = Math.max(bottom[0], bottom[1]);
    const both = last[0] !== undefined && last[1] !== undefined;
    for (const side of [0, 1]) {
      const index = last[side];
      // Both last cards are filled to the same grid line, since a card's own height rarely ends on a 4px row.
      if (index !== undefined && both) {
        slots[index].rows += end - bottom[side];
        slots[index].fill = true;
      }
      bottom[side] = end;
      last[side] = undefined;
    }
  };
  for (const card of cards) {
    if (card.wide) {
      even();
      slots.push({ column: '1 / -1', row: bottom[0], rows: card.rows, fill: false });
      bottom[0] = bottom[1] = bottom[0] + card.rows;
      continue;
    }
    const side = bottom[1] < bottom[0] ? 1 : 0;
    last[side] = slots.length;
    slots.push({ column: side ? '2' : '1', row: bottom[side], rows: card.rows, fill: false });
    bottom[side] += card.rows;
  }
  even();
  return slots;
}

const PROPS = ['--masonry-rows', '--masonry-row', '--masonry-column', '--masonry-fill'];

function clear(card: HTMLElement) {
  for (const prop of PROPS) card.style.removeProperty(prop);
  delete card.dataset.masonryLone;
  delete card.dataset.masonryFill;
}

/** Ref callback for a grid element; returns its cleanup (React 19 ref callbacks). */
export function masonryGrid(grid: HTMLElement | null): (() => void) | undefined {
  if (!grid || typeof ResizeObserver === 'undefined') return undefined;
  let frame = 0;
  const layout = () => {
    frame = 0;
    const style = getComputedStyle(grid);
    // MW-354r: the column count comes from the stylesheet, not from the resolved track list. Once a card is placed in
    // column 2, the resolved list keeps an implicit second column after the stylesheet drops to one (an iPad turned
    // from landscape to portrait), so the grid would stay in two columns: a thin strip beside a wide one, overlapping.
    const on = style.getPropertyValue('--masonry-columns').trim() === '2';
    const cards = [...grid.children].filter((card): card is HTMLElement => card instanceof HTMLElement);
    if (!on) {
      grid.classList.remove('is-masonry');
      for (const card of cards) clear(card);
      return;
    }
    const shown = cards.filter(card => card.offsetParent !== null);
    for (const card of cards) if (!shown.includes(card)) clear(card);
    const wide = shown.map(card => getComputedStyle(card).getPropertyValue('--masonry-wide').trim() === '1');
    const lone = loneCards(wide);
    shown.forEach((card, index) => {
      if (lone[index]) card.dataset.masonryLone = '';
      else delete card.dataset.masonryLone;
      delete card.dataset.masonryFill;
      card.style.removeProperty('--masonry-fill');
    });
    grid.classList.add('is-masonry');
    const gap = Number.parseFloat(style.columnGap) || 0;
    const slots = planMasonry(shown.map((card, index) => ({
      wide: wide[index] || lone[index], rows: masonrySpan(card.getBoundingClientRect().height, gap) })));
    shown.forEach((card, index) => {
      const slot = slots[index];
      card.style.setProperty('--masonry-rows', String(slot.rows));
      card.style.setProperty('--masonry-row', String(slot.row));
      card.style.setProperty('--masonry-column', slot.column);
      if (slot.fill) {
        card.style.setProperty('--masonry-fill', `${slot.rows * MASONRY_ROW - gap}px`);
        card.dataset.masonryFill = '';
      }
    });
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(layout); };
  const sizes = new ResizeObserver(schedule);
  const watch = () => { sizes.disconnect(); sizes.observe(grid); for (const card of grid.children) sizes.observe(card); schedule(); };
  const children = new MutationObserver(watch);
  children.observe(grid, { childList: true });
  watch();
  return () => {
    if (frame) cancelAnimationFrame(frame);
    sizes.disconnect();
    children.disconnect();
    grid.classList.remove('is-masonry');
    for (const card of grid.children) if (card instanceof HTMLElement) clear(card);
  };
}
