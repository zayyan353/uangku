/**
 * Web Share for one file (MW-105c): hands a backup to the system share sheet, where a phone
 * offers "Simpan ke File" and other apps. The ordinary download stays the default path.
 *
 * Limits: the browser only reports that the sheet was completed, not that the file was kept.
 */
type ShareNavigator = {
  canShare?: (data: { files: File[] }) => boolean;
  share?: (data: { files: File[] }) => Promise<void>;
};

/**
 * - `shared`: the share sheet was completed.
 * - `cancelled`: the user closed the sheet.
 * - `needs-gesture`: the browser wants a fresh tap (the first one was used up while the file was prepared).
 * - `failed`: sharing is unavailable or was refused for another reason.
 */
export type ShareOutcome = 'shared' | 'cancelled' | 'needs-gesture' | 'failed';

function browserNavigator(): ShareNavigator | undefined {
  return typeof navigator === 'undefined' ? undefined : navigator as ShareNavigator;
}

export function textFile(content: string, name: string, type = 'application/json'): File | null {
  try { return new File([content], name, { type }); } catch { return null; }
}

/** True only when this browser says it can share exactly this file. */
export function canShareFile(file: File | null, nav: ShareNavigator | undefined = browserNavigator()): boolean {
  if (!file || !nav || typeof nav.share !== 'function' || typeof nav.canShare !== 'function') return false;
  try { return nav.canShare({ files: [file] }) === true; } catch { return false; }
}

/** Whether a JSON backup can be offered to the share sheet; asked with a tiny file of the same type. */
export function canShareBackupFiles(nav: ShareNavigator | undefined = browserNavigator()): boolean {
  return canShareFile(textFile('{}', 'uangku-lengkap.json'), nav);
}

export async function shareFile(file: File, nav: ShareNavigator | undefined = browserNavigator()): Promise<ShareOutcome> {
  if (!canShareFile(file, nav)) return 'failed';
  try {
    await nav!.share!({ files: [file] });
    return 'shared';
  } catch (reason) {
    const name = reason !== null && typeof reason === 'object' && 'name' in reason ? (reason as { name?: unknown }).name : undefined;
    return name === 'AbortError' ? 'cancelled' : name === 'NotAllowedError' ? 'needs-gesture' : 'failed';
  }
}
