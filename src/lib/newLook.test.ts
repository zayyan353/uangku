import { afterEach, describe, expect, it, vi } from 'vitest';
import { NEW_LOOK_KEY, readNewLook, writeNewLook } from './newLook';
import { DEVICE_KEYS, PROFILE_KEYS } from './profiles';

function storage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return { map, getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => void map.set(key, value), removeItem: (key: string) => void map.delete(key) };
}

describe('MW-364: the new look is a choice of this device', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is off until chosen, and leaves no key behind when switched back', () => {
    const local = storage();
    vi.stubGlobal('localStorage', local);
    expect(readNewLook()).toBe(false);
    expect(writeNewLook(true)).toBe(true);
    expect(local.map.get(NEW_LOOK_KEY)).toBe('on');
    expect(readNewLook()).toBe(true);
    writeNewLook(false);
    expect([...local.map.keys()]).toEqual([]);
  });

  it('reads anything it does not know as the old look, and survives a browser without storage', () => {
    vi.stubGlobal('localStorage', storage({ [NEW_LOOK_KEY]: 'yes' }));
    expect(readNewLook()).toBe(false);
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('refused'); }, setItem: () => { throw new Error('refused'); } });
    expect(readNewLook()).toBe(false);
    expect(writeNewLook(true)).toBe(false);
  });

  it('belongs to the device, not to a profile', () => {
    expect(DEVICE_KEYS).toContain(NEW_LOOK_KEY);
    expect(PROFILE_KEYS).not.toContain(NEW_LOOK_KEY);
  });
});
