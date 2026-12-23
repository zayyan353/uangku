import { useEffect, useState } from 'react';
import { BACKUP_EXTRAS_SAVED, browserLocks, finishInterruptedRestore, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { saveWalletGroups } from '../lib/walletGroupsStore';
import { WALLET_GROUPS_KEY, parseStoredWalletGroups, type WalletGroup } from '../lib/walletGroups';

/** Same-tab signal: every view that reads the groups reloads them after a save. */
const GROUPS_SAVED = 'uangku:wallet-groups-saved';
const unreadable = 'Kelompok dompet tidak dapat dibaca. Dompet tampil tanpa kelompok, dan kelompoknya dikunci agar isi lama tidak tertimpa.';

function load(): { raw: string | null; groups: WalletGroup[]; error: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(WALLET_GROUPS_KEY);
    return { raw, groups: parseStoredWalletGroups(raw), error: '' };
  } catch { return { raw, groups: [], error: unreadable }; }
}

/** MW-327a: wallet groups, under their own key outside the ledger. Saving is refused while the stored text is unreadable. */
export function useWalletGroups() {
  const [snapshot, setSnapshot] = useState(load);
  useEffect(() => {
    const refresh = () => setSnapshot(load());
    const changed = (event: StorageEvent) => { if (event.key === WALLET_GROUPS_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    window.addEventListener(GROUPS_SAVED, refresh);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      window.removeEventListener(GROUPS_SAVED, refresh);
    };
  }, []);
  /** Resolves once the groups are stored; rejects with a message for the form, leaving storage as it was. */
  async function save(next: readonly WalletGroup[]): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    try {
      const locks = browserLocks();
      await finishInterruptedRestore(localStorage, locks);
      const saved = await saveWalletGroups(localStorage, locks, next, snapshot.raw);
      setSnapshot({ raw: saved.raw, groups: saved.groups, error: '' });
      window.dispatchEvent(new Event(GROUPS_SAVED));
      // The automatic backup file rewrites itself, as it does after the other values in the full backup.
      window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
    } catch (error) {
      setSnapshot(load());
      throw error;
    }
  }
  return { ...snapshot, save };
}
