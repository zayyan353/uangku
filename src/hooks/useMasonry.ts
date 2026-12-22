/**
 * T14 (siap jual): a two-column card grid where a short card no longer leaves an empty gap beside a tall one.
 * While the grid shows more than one column, each card spans as many 4px rows as its height needs, so the next card
 * starts right under the shorter one. Cards keep their DOM order, so reading and keyboard order do not change.
 * In one column, or where ResizeObserver is missing, the grid stays as the stylesheet lays it out.
 */
const MASONRY_ROW = 4;

/** Rows a card of `height` px spans, with the grid's `gap` px kept under it. */
export function masonrySpan(height: number, gap: number): number {
  return Math.max(1, Math.ceil((height + gap) / MASONRY_ROW));
}

/** Ref callback for a grid element; returns its cleanup (React 19 ref callbacks). */
export function masonryGrid(grid: HTMLElement | null): (() => void) | undefined {
  if (!grid || typeof ResizeObserver === 'undefined') return undefined;
  let frame = 0;
  const layout = () => {
    frame = 0;
    const style = getComputedStyle(grid);
    const columns = style.gridTemplateColumns.split(' ').filter(Boolean).length;
    const on = columns > 1;
    grid.classList.toggle('is-masonry', on);
    const gap = Number.parseFloat(style.columnGap) || 0;
    for (const card of grid.children) {
      if (!(card instanceof HTMLElement)) continue;
      if (on && card.offsetParent !== null) card.style.setProperty('--masonry-rows', String(masonrySpan(card.getBoundingClientRect().height, gap)));
      else card.style.removeProperty('--masonry-rows');
    }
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
    for (const card of grid.children) if (card instanceof HTMLElement) card.style.removeProperty('--masonry-rows');
  };
}
