import { describe, expect, it } from 'vitest';
import { keyboardFrame } from './keyboardFrame';

describe('MW-328b: fitting dialogs above an on-screen keyboard', () => {
  it('fits the visible part when a keyboard takes the bottom of the page', () => {
    expect(keyboardFrame({ height: 420, offsetTop: 0, scale: 1 }, 844)).toEqual({ top: 0, height: 420 });
    expect(keyboardFrame({ height: 419.6, offsetTop: 120.4, scale: 1 }, 844)).toEqual({ top: 120, height: 420 });
  });

  it('leaves the dialog alone without a keyboard, while zoomed, or without the browser feature', () => {
    expect(keyboardFrame({ height: 800, offsetTop: 0, scale: 1 }, 844)).toBeNull();
    expect(keyboardFrame({ height: 400, offsetTop: 200, scale: 2 }, 844)).toBeNull();
    expect(keyboardFrame(undefined, 844)).toBeNull();
    expect(keyboardFrame({ height: 0, offsetTop: 0, scale: 1 }, 844)).toBeNull();
  });
});
