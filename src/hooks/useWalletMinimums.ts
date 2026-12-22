import { useEffect, useState } from 'react';
import { BACKUP_EXTRAS_SAVED, browserLocks, finishInterruptedRestore, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { saveWalletMinimums } from '../lib/walletMinimumStore';
import { WALLET_MINIMUM_KEY, parseStoredWalletMinimums, type WalletMinimum } from '../lib/walletMinimum';

/** Same-tab signal: every card that reads the wallet minimums reloads them after a save. */
const MINIMUMS_SAVED = 'uangku:wallet-minimum-saved';
const unreadableMinimums = 'Saldo minimum dompet tersimpan tidak dapat dibaca. Daftarnya dikunci agar isi lama tidak tertimpa.';

function load(): { raw: string | null; minimums: WalletMinimum[]; error: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(WALLET_MINIMUM_KEY);
    return { raw, minimums: parseStoredWalletMinimums(raw), error: '' };
  } catch { return { raw, minimums: [], error: unreadableMinimums }; }
}

/** MW-227a: the wallet minimums under their own key, outside the ledger. Saving is refused while the stored text is unreadable. */
export function useWalletMinimums() {
  const [snapshot, setSnapshot] = useState(load);
  useEffect(() => {
    const refresh = () => setSnapshot(load());
    const changed = (event: StorageEvent) => { if (event.key === WALLET_MINIMUM_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    window.addEventListener(MINIMUMS_SAVED, refresh);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      window.removeEventListener(MINIMUMS_SAVED, refresh);
    };
  }, []);
  /** Resolves once the list is stored; rejects with a message for the card, leaving storage as it was. */
  async function save(next: readonly WalletMinimum[]): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    try {
      const locks = browserLocks();
      await finishInterruptedRestore(localStorage, locks);
      const saved = await saveWalletMinimums(localStorage, locks, next, snapshot.raw);
      setSnapshot({ ...saved, error: '' });
      window.dispatchEvent(new Event(MINIMUMS_SAVED));
      // The automatic backup file rewrites itself, as it does after the other values in the full backup.
      window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
    } catch (error) {
      setSnapshot(load());
      throw error;
    }
  }
  return { ...snapshot, save };
}
