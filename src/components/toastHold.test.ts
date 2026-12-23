import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');

// MW-294: a message with Urungkan used to vanish after 10 seconds even while it was being read or reached by keyboard.
describe('app message timing', () => {
  it('does not run out while the pointer or focus is on it', () => {
    expect(app).toContain("if (toast && !toast.error && !toastHeld) { const id = setTimeout(dismissToast");
    expect(app).toContain('onPointerEnter={() => setToastHeld(true)}');
    expect(app).toContain('onFocus={() => setToastHeld(true)}');
  });
});
