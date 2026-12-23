/**
 * MW-328b: an on-screen keyboard covers the bottom of the page without moving fixed elements (iOS Safari), so a
 * bottom sheet stays under it. While the visible part of the page is clearly shorter than the page, the dialog
 * backdrop is fitted to that visible part. Pinch zoom also shrinks the visible part; that case is left alone.
 */
export interface VisibleViewport { readonly height: number; readonly offsetTop: number; readonly scale: number }

/** Pixels of the page height a keyboard may take before the sheet moves; smaller gaps are browser toolbars. */
const KEYBOARD_MIN = 80;

export function keyboardFrame(viewport: VisibleViewport | null | undefined, pageHeight: number): { top: number; height: number } | null {
  if (!viewport || !(viewport.height > 0) || !(pageHeight > 0)) return null;
  if (Math.abs(viewport.scale - 1) > 0.01) return null;
  if (pageHeight - viewport.height < KEYBOARD_MIN) return null;
  return { top: Math.max(0, Math.round(viewport.offsetTop)), height: Math.round(viewport.height) };
}
