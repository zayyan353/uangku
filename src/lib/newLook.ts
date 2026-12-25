/**
 * MW-364: whether this device shows the new look (docs/tampilan-baru.md). A choice about the screen, like the theme:
 * it stays out of the backup file and is the same for every profile. Off until the owner says the new look is ready.
 */
export const NEW_LOOK_KEY = 'uangku:new-look:v1';

export function readNewLook(): boolean {
  try { return globalThis.localStorage?.getItem(NEW_LOOK_KEY) === 'on'; } catch { return false; }
}

/** False when the browser refuses: the choice then holds for this tab only. */
export function writeNewLook(on: boolean): boolean {
  try {
    if (!globalThis.localStorage) return false;
    if (on) globalThis.localStorage.setItem(NEW_LOOK_KEY, 'on'); else globalThis.localStorage.removeItem(NEW_LOOK_KEY);
    return true;
  } catch { return false; }
}
