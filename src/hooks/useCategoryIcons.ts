import { useEffect, useState } from 'react';
import { BACKUP_EXTRAS_SAVED, browserLocks, finishInterruptedRestore, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { saveCategoryIcons } from '../lib/categoryIconStore';
import { CATEGORY_ICONS_KEY, parseStoredCategoryIcons, type CategoryIcon } from '../lib/categoryIcons';

/** Same-tab signal: every card that reads the category icons reloads them after a save. */
const ICONS_SAVED = 'uangku:category-icons-saved';
const unreadableIcons = 'Ikon kategori tersimpan tidak dapat dibaca. Daftarnya dikunci agar isi lama tidak tertimpa.';

function load(): { raw: string | null; icons: CategoryIcon[]; error: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(CATEGORY_ICONS_KEY);
    return { raw, icons: parseStoredCategoryIcons(raw), error: '' };
  } catch { return { raw, icons: [], error: unreadableIcons }; }
}

/** MW-198a: the category icons under their own key, outside the ledger. Saving is refused while the stored text is unreadable. */
export function useCategoryIcons() {
  const [snapshot, setSnapshot] = useState(load);
  useEffect(() => {
    const refresh = () => setSnapshot(load());
    const changed = (event: StorageEvent) => { if (event.key === CATEGORY_ICONS_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    window.addEventListener(ICONS_SAVED, refresh);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      window.removeEventListener(ICONS_SAVED, refresh);
    };
  }, []);
  /** Resolves once the list is stored; rejects with a message for the card, leaving storage as it was. */
  async function save(next: readonly CategoryIcon[]): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    try {
      const locks = browserLocks();
      await finishInterruptedRestore(localStorage, locks);
      const saved = await saveCategoryIcons(localStorage, locks, next, snapshot.raw);
      setSnapshot({ ...saved, error: '' });
      window.dispatchEvent(new Event(ICONS_SAVED));
      // The automatic backup file rewrites itself, as it does after the other values in the full backup.
      window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
    } catch (error) {
      setSnapshot(load());
      throw error;
    }
  }
  return { ...snapshot, save };
}
