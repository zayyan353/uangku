import { pressHold } from '../lib/pressHold';

/**
 * T14 (siap jual): a two-column card grid where a short card no longer leaves an empty gap beside a tall one.
 * While the grid shows more than one column, each card spans as many 4px rows as its height needs.
 * MW-328c: cards are placed by `planMasonry`: a half-width card goes to the shorter column, a wide card (CSS
 * `--masonry-wide: 1`) starts under both columns, a half-width card with no half-width neighbour before the next wide
 * card is shown wide, and where two columns end before a wide card or at the end, the last card of each is given
 * a minimum height that ends both on the same line (a minimum, not a stretch, so a card that grows is measured again).
 * MW-354a: that minimum is at most 96px; where the columns end further apart, the last half-width card is shown wide. Cards keep their DOM order, so keyboard order does not change, and the next card always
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
/** A visible card in DOM order: `rows` at its own width, `wideRows` across both columns (for a half-width card). */
export interface MasonryCard { wide: boolean; rows: number; wideRows?: number }

/** MW-354a: the most a card is stretched to meet the other column (24 rows, 96px). Past that the stretch reads as an
 * empty card, so the last half-width card before the uneven end is shown wide instead. */
const MASONRY_MAX_FILL = 24;

/** Places visible cards (in DOM order) on 1-based grid rows; `rows` are the spans from `masonrySpan`. */
export function planMasonry(cards: readonly MasonryCard[], maxFill = MASONRY_MAX_FILL): MasonrySlot[] {
  const full = cards.map(card => card.wide);
  for (;;) {
    const lone = loneCards(full);
    const placed = placeCards(cards, full.map((isWide, index) => isWide || lone[index]), maxFill);
    if (Array.isArray(placed)) return placed;
    full[placed] = true;
  }
}

/** One placement pass; returns the index of a card to show wide where two columns would end too far apart. */
function placeCards(cards: readonly MasonryCard[], full: readonly boolean[], maxFill: number): MasonrySlot[] | number {
  const slots: MasonrySlot[] = [];
  const bottom = [1, 1];
  const last: (number | undefined)[] = [undefined, undefined];
  const even = (): number | undefined => {
    const end = Math.max(bottom[0], bottom[1]);
    const both = last[0] !== undefined && last[1] !== undefined;
    if (both && end - Math.min(bottom[0], bottom[1]) > maxFill) return Math.max(last[0]!, last[1]!);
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
    return undefined;
  };
  for (const [index, card] of cards.entries()) {
    if (full[index]) {
      const uneven = even();
      if (uneven !== undefined) return uneven;
      const rows = card.wide ? card.rows : card.wideRows ?? card.rows;
      slots.push({ column: '1 / -1', row: bottom[0], rows, fill: false });
      bottom[0] = bottom[1] = bottom[0] + rows;
      continue;
    }
    const side = bottom[1] < bottom[0] ? 1 : 0;
    last[side] = slots.length;
    slots.push({ column: side ? '2' : '1', row: bottom[side], rows: card.rows, fill: false });
    bottom[side] += card.rows;
  }
  return even() ?? slots;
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
  const hold = pressHold();
  const layout = () => {
    frame = 0;
    // MW-383: cards do not move under a finger or a pressed mouse button, or the click is lost.
    if (hold.postpone(schedule)) return;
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
    grid.classList.add('is-masonry');
    const gap = Number.parseFloat(style.columnGap) || 0;
    // MW-354a: every half-width card is measured at half width and across both columns (two forced layouts in this
    // frame, before anything is painted), so whether a card is shown wide never depends on how it was shown last time.
    shown.forEach((card, index) => {
      delete card.dataset.masonryLone;
      delete card.dataset.masonryFill;
      card.style.removeProperty('--masonry-fill');
      if (!wide[index]) card.style.setProperty('--masonry-column', '1');
    });
    const half = shown.map(card => masonrySpan(card.getBoundingClientRect().height, gap));
    shown.forEach((card, index) => { if (!wide[index]) card.dataset.masonryLone = ''; });
    const across = shown.map((card, index) => wide[index] ? half[index] : masonrySpan(card.getBoundingClientRect().height, gap));
    const slots = planMasonry(shown.map((_, index) => ({ wide: wide[index], rows: half[index], wideRows: across[index] })));
    shown.forEach((card, index) => {
      const slot = slots[index];
      if (!wide[index] && slot.column === '1 / -1') card.dataset.masonryLone = '';
      else delete card.dataset.masonryLone;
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
  // A filled card keeps its height whatever its content does, so its content is watched too: text or a picture that
  // grows or shrinks after the layout (a font, a list that fills in) lays the grid out again.
  const watch = () => {
    sizes.disconnect(); sizes.observe(grid);
    for (const card of grid.children) { sizes.observe(card); for (const part of card.children) sizes.observe(part); }
    schedule();
  };
  const children = new MutationObserver(watch);
  children.observe(grid, { childList: true });
  watch();
  return () => {
    if (frame) cancelAnimationFrame(frame);
    hold.forget(schedule);
    sizes.disconnect();
    children.disconnect();
    grid.classList.remove('is-masonry');
    for (const card of grid.children) if (card instanceof HTMLElement) clear(card);
  };
}

/** MW-354a: Dompetmu beside Kategori. Two cards side by side whose heights differ by more than the masonry limit
 * (96px) are stacked, so neither is stretched into a tall empty box; closing or opening one is measured again. The
 * heights are always taken side by side in the same frame, so the choice never flips back and forth. */
export function pairGrid(grid: HTMLElement | null): (() => void) | undefined {
  if (!grid || typeof ResizeObserver === 'undefined') return undefined;
  let frame = 0;
  const hold = pressHold();
  const layout = () => {
    frame = 0;
    // MW-383: cards do not move under a finger or a pressed mouse button, or the click is lost.
    if (hold.postpone(schedule)) return;
    delete grid.dataset.stacked;
    grid.style.setProperty('align-items', 'start');
    const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length;
    const cards = [...grid.children].filter((card): card is HTMLElement => card instanceof HTMLElement && card.offsetParent !== null);
    const heights = cards.map(card => card.getBoundingClientRect().height);
    grid.style.removeProperty('align-items');
    if (columns === 2 && heights.length === 2 && Math.abs(heights[0] - heights[1]) > MASONRY_MAX_FILL * MASONRY_ROW) grid.dataset.stacked = '';
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(layout); };
  const sizes = new ResizeObserver(schedule);
  sizes.observe(grid);
  for (const card of grid.children) sizes.observe(card);
  schedule();
  return () => {
    if (frame) cancelAnimationFrame(frame);
    hold.forget(schedule);
    sizes.disconnect();
    delete grid.dataset.stacked;
  };
}
