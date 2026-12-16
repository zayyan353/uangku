import { useEffect, useState } from 'react';
import { BACKUP_EXTRAS_SAVED, browserLocks, finishInterruptedRestore, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { saveKakeibo } from '../lib/kakeiboStore';
import { KAKEIBO_KEY, parseStoredKakeibo, type KakeiboSetting } from '../lib/kakeibo';

/** Same-tab signal: every card that reads the reflection reloads it after a save. */
const KAKEIBO_SAVED = 'uangku:kakeibo-saved';
const unreadable = 'Refleksi bulanan tersimpan tidak dapat dibaca. Isinya dikunci agar isi lama tidak tertimpa.';

function load(): { raw: string | null; setting: KakeiboSetting | null; error: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KAKEIBO_KEY);
    return { raw, setting: parseStoredKakeibo(raw), error: '' };
  } catch { return { raw, setting: null, error: unreadable }; }
}

/** MW-205a: the monthly reflection under its own key, outside the ledger. Saving is refused while the stored text is unreadable. */
export function useKakeibo() {
  const [snapshot, setSnapshot] = useState(load);
  useEffect(() => {
    const refresh = () => setSnapshot(load());
    const changed = (event: StorageEvent) => { if (event.key === KAKEIBO_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    window.addEventListener(KAKEIBO_SAVED, refresh);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      window.removeEventListener(KAKEIBO_SAVED, refresh);
    };
  }, []);
  /** Resolves once the setting is stored; rejects with a message for the card, leaving storage as it was. */
  async function save(next: KakeiboSetting | null): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    try {
      const locks = browserLocks();
      await finishInterruptedRestore(localStorage, locks);
      const saved = await saveKakeibo(localStorage, locks, next, snapshot.raw);
      setSnapshot({ ...saved, error: '' });
      window.dispatchEvent(new Event(KAKEIBO_SAVED));
      // The automatic backup file rewrites itself, as it does after the other values in the full backup.
      window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
    } catch (error) {
      setSnapshot(load());
      throw error;
    }
  }
  return { ...snapshot, save };
}
