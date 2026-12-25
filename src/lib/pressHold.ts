/**
 * MW-383: work that moves things on the page waits while a finger or mouse button is down. A click only counts when it
 * is pressed and released on the same element, so a card that moved in between swallowed it: the button did nothing.
 */

/** Phones send the click a moment after the finger lifts; a mouse sends it at once, so nothing waits longer for it. */
const AFTER_TOUCH_MS = 60;
/** A press that never ends (the release was lost outside the window) stops holding things back. */
const LONGEST_HOLD_MS = 1_000;

type Target = Pick<EventTarget, 'addEventListener'>;

export function createPressHold(target: Target, later: (run: () => void, ms: number) => unknown = setTimeout) {
  const waiting = new Set<() => void>();
  /** Counts the presses, so the timers of an earlier one do not end a newer one. */
  let press = 0, held = false;
  const release = (of: number) => {
    if (!held || of !== press) return;
    held = false;
    const runs = [...waiting];
    waiting.clear();
    for (const run of runs) run();
  };
  const listen = { capture: true, passive: true } as const;
  target.addEventListener('pointerdown', () => {
    held = true;
    const now = ++press;
    later(() => release(now), LONGEST_HOLD_MS);
  }, listen);
  for (const end of ['pointerup', 'pointercancel']) target.addEventListener(end, event => {
    const now = press;
    later(() => release(now), (event as PointerEvent).pointerType === 'mouse' ? 0 : AFTER_TOUCH_MS);
  }, listen);
  return {
    /** True while a press is on: `run` is then called once after it, however often it is asked for. */
    postpone(run: () => void): boolean {
      if (held) waiting.add(run);
      return held;
    },
    /** Drops work that no longer has a place on the page. */
    forget(run: () => void) { waiting.delete(run); },
  };
}

let shared: ReturnType<typeof createPressHold> | undefined;
/** The one hold of this page; its listeners are added on first use. */
export function pressHold() { return shared ??= createPressHold(typeof window === 'undefined' ? new EventTarget() : window); }
