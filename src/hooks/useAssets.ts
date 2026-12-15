import { useEffect, useState } from 'react';
import { BACKUP_EXTRAS_SAVED, browserLocks, finishInterruptedRestore, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { saveAssets } from '../lib/assetStore';
import { ASSETS_KEY, parseStoredAssets, type ManualAsset } from '../lib/assets';

/** Same-tab signal: every card that reads the assets reloads it after a save. */
const ASSETS_SAVED = 'uangku:assets-saved';
const unreadableAssets = 'Aset lain tersimpan tidak dapat dibaca. Daftarnya dikunci agar isi lama tidak tertimpa.';

function load(): { raw: string | null; assets: ManualAsset[]; error: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(ASSETS_KEY);
    return { raw, assets: parseStoredAssets(raw), error: '' };
  } catch { return { raw, assets: [], error: unreadableAssets }; }
}

/** MW-184a: the other assets under their own key, outside the ledger. Saving is refused while the stored text is unreadable. */
export function useAssets() {
  const [snapshot, setSnapshot] = useState(load);
  useEffect(() => {
    const refresh = () => setSnapshot(load());
    const changed = (event: StorageEvent) => { if (event.key === ASSETS_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    window.addEventListener(ASSETS_SAVED, refresh);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      window.removeEventListener(ASSETS_SAVED, refresh);
    };
  }, []);
  /** Resolves once the list is stored; rejects with a message for the card, leaving storage as it was. */
  async function save(next: readonly ManualAsset[]): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    try {
      const locks = browserLocks();
      await finishInterruptedRestore(localStorage, locks);
      const saved = await saveAssets(localStorage, locks, next, snapshot.raw);
      setSnapshot({ ...saved, error: '' });
      window.dispatchEvent(new Event(ASSETS_SAVED));
      // The automatic backup file rewrites itself, as it does after the other values in the full backup.
      window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
    } catch (error) {
      setSnapshot(load());
      throw error;
    }
  }
  return { ...snapshot, save };
}
