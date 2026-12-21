/** MW-217a: text size and high contrast. A device preference like the theme, so it stays out of the backup file. */
export type TextSize = 'normal' | 'large' | 'larger';
export interface Readability { textSize: TextSize; contrast: boolean }
export const READABILITY_KEY = 'uangku:readability:v1';
export const DEFAULT_READABILITY: Readability = { textSize: 'normal', contrast: false };
export const TEXT_SIZE_LABELS: Record<TextSize, string> = { normal: 'Biasa', large: 'Besar', larger: 'Lebih besar' };

export function sanitizeReadability(value: unknown): Readability {
  if (!value || typeof value !== 'object') return DEFAULT_READABILITY;
  const record = value as Record<string, unknown>;
  const textSize = record.textSize === 'large' || record.textSize === 'larger' ? record.textSize : 'normal';
  return { textSize, contrast: record.contrast === true };
}

export function parseReadability(raw: string | null | undefined): Readability {
  if (!raw) return DEFAULT_READABILITY;
  try { return sanitizeReadability(JSON.parse(raw)); }
  catch { return DEFAULT_READABILITY; }
}

export function readReadability(): Readability {
  try { return parseReadability(globalThis.localStorage?.getItem(READABILITY_KEY)); }
  catch { return DEFAULT_READABILITY; }
}

export function writeReadability(value: Readability): boolean {
  try {
    if (!globalThis.localStorage) return false;
    const clean = sanitizeReadability(value);
    if (clean.textSize === 'normal' && !clean.contrast) globalThis.localStorage.removeItem(READABILITY_KEY);
    else globalThis.localStorage.setItem(READABILITY_KEY, JSON.stringify(clean));
    return true;
  } catch { return false; }
}

/** Kept in step with the uangku-readability-bootstrap script in index.html, which runs before React.
 * A change after startup shows its colours at once: every button would otherwise start a colour
 * transition, and Firefox left some of them stuck at their first frame. */
export function applyReadability(value: Readability, target: Document | undefined = globalThis.document): void {
  if (!target) return;
  const dataset = target.documentElement.dataset;
  const textSize = value.textSize === 'normal' ? undefined : value.textSize;
  const contrast = value.contrast ? 'high' : undefined;
  if (dataset.textSize === textSize && dataset.contrast === contrast) return;
  if (textSize) dataset.textSize = textSize;
  else delete dataset.textSize;
  if (contrast) dataset.contrast = contrast;
  else delete dataset.contrast;
  if (typeof target.getAnimations !== 'function') return;
  for (const animation of target.getAnimations()) {
    if (animation.constructor.name === 'CSSTransition') animation.finish();
  }
}
