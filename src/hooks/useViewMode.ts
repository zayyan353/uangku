import { useEffect, useState } from 'react';
import { BACKUP_EXTRAS_SAVED, browserLocks, finishInterruptedRestore, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { saveViewMode } from '../lib/viewModeStore';
import { VIEW_MODE_KEY, parseStoredViewMode, type ViewMode } from '../lib/viewMode';

/** Same-tab signal: every part that reads the view mode reloads it after a save. */
const VIEW_MODE_SAVED = 'uangku:view-mode-saved';
const unreadable = 'Mode tampilan tersimpan tidak dapat dibaca. Ringkasan tampil lengkap, dan pilihan dikunci agar isi lama tidak tertimpa.';

function load(): { raw: string | null; setting: ViewMode | null; error: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(VIEW_MODE_KEY);
    return { raw, setting: parseStoredViewMode(raw), error: '' };
  } catch { return { raw, setting: null, error: unreadable }; }
}

/** MW-234a: the view mode under its own key, outside the ledger. Saving is refused while the stored text is unreadable. */
export function useViewMode() {
  const [snapshot, setSnapshot] = useState(load);
  useEffect(() => {
    const refresh = () => setSnapshot(load());
    const changed = (event: StorageEvent) => { if (event.key === VIEW_MODE_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    window.addEventListener(VIEW_MODE_SAVED, refresh);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      window.removeEventListener(VIEW_MODE_SAVED, refresh);
    };
  }, []);
  /** Resolves once the setting is stored; rejects with a message for the card, leaving storage as it was. */
  async function save(next: ViewMode | null): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    try {
      const locks = browserLocks();
      await finishInterruptedRestore(localStorage, locks);
      const saved = await saveViewMode(localStorage, locks, next, snapshot.raw);
      setSnapshot({ ...saved, error: '' });
      window.dispatchEvent(new Event(VIEW_MODE_SAVED));
      // The automatic backup file rewrites itself, as it does after the other values in the full backup.
      window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
    } catch (error) {
      setSnapshot(load());
      throw error;
    }
  }
  return { ...snapshot, save };
}
