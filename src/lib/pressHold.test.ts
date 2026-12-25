import { describe, expect, it, vi } from 'vitest';
import { createPressHold } from './pressHold';

function setup() {
  const target = new EventTarget(), timers: { run: () => void; ms: number }[] = [];
  const hold = createPressHold(target, (run, ms) => timers.push({ run, ms }));
  /** Runs the timers set so far that last at most `ms`. */
  const pass = (ms: number) => { for (const timer of timers.splice(0)) if (timer.ms <= ms) timer.run(); else timers.push(timer); };
  return { hold, pass, send: (type: string, pointerType = 'touch') => target.dispatchEvent(Object.assign(new Event(type), { pointerType })) };
}

describe('MW-383: work that moves the page waits for the end of a press', () => {
  it('does not hold anything back without a press', () => {
    const { hold } = setup(), run = vi.fn();
    expect(hold.postpone(run)).toBe(false);
    expect(run).not.toHaveBeenCalled();
  });

  it('runs once, a moment after the release, so the click still finds its button', () => {
    const { hold, pass, send } = setup(), run = vi.fn();
    send('pointerdown');
    expect(hold.postpone(run)).toBe(true);
    expect(hold.postpone(run)).toBe(true);
    send('pointerup');
    expect(run).not.toHaveBeenCalled();
    expect(hold.postpone(run)).toBe(true);
    pass(60);
    expect(run).toHaveBeenCalledTimes(1);
    expect(hold.postpone(run)).toBe(false);
  });

  it('ends right after the click of a mouse, so the cards settle as soon as they did before', () => {
    const { hold, pass, send } = setup(), run = vi.fn();
    send('pointerdown', 'mouse'); hold.postpone(run); send('pointerup', 'mouse');
    expect(run).not.toHaveBeenCalled();
    pass(0);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('ends when the page scrolls instead, and after a second when the release is never seen', () => {
    const scroll = setup(), lost = setup(), run = vi.fn();
    scroll.send('pointerdown'); scroll.hold.postpone(run); scroll.send('pointercancel'); scroll.pass(60);
    expect(run).toHaveBeenCalledTimes(1);
    lost.send('pointerdown'); lost.hold.postpone(run); lost.pass(999);
    expect(run).toHaveBeenCalledTimes(1);
    lost.pass(1_000);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('keeps holding when a second press starts before the first one is let go of', () => {
    const { hold, pass, send } = setup(), run = vi.fn();
    send('pointerdown'); hold.postpone(run); send('pointerup'); send('pointerdown');
    pass(60);
    expect(run).not.toHaveBeenCalled();
    send('pointerup'); pass(60);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('forgets work whose cards are gone', () => {
    const { hold, pass, send } = setup(), run = vi.fn();
    send('pointerdown'); hold.postpone(run); hold.forget(run); send('pointerup'); pass(60);
    expect(run).not.toHaveBeenCalled();
  });
});
