import { useEffect, useState } from 'react';
import { BACKUP_EXTRAS_SAVED, browserLocks, finishInterruptedRestore, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { saveWalletInterest } from '../lib/walletInterestStore';
import { WALLET_INTEREST_KEY, parseStoredWalletInterest, type WalletInterest } from '../lib/walletInterest';

/** Same-tab signal: every view that reads the wallet interest rates reloads them after a save. */
const EXTRAS_SAVED = 'uangku:wallet-interest-saved';
const unreadable = 'Bunga dompet tersimpan tidak dapat dibaca. Perkiraan bunga tidak ditampilkan, dan isiannya dikunci agar isi lama tidak tertimpa.';

function load(): { raw: string | null; rows: WalletInterest[]; error: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(WALLET_INTEREST_KEY);
    return { raw, rows: parseStoredWalletInterest(raw), error: '' };
  } catch { return { raw, rows: [], error: unreadable }; }
}

/** MW-334a: the wallet interest rates under their own key, outside the ledger. Saving is refused while the stored text is unreadable. */
export function useWalletInterest() {
  const [snapshot, setSnapshot] = useState(load);
  useEffect(() => {
    const refresh = () => setSnapshot(load());
    const changed = (event: StorageEvent) => { if (event.key === WALLET_INTEREST_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    window.addEventListener(EXTRAS_SAVED, refresh);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      window.removeEventListener(EXTRAS_SAVED, refresh);
    };
  }, []);
  /** Resolves once the list is stored; rejects with a message for the form, leaving storage as it was. */
  async function save(next: readonly WalletInterest[]): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    try {
      const locks = browserLocks();
      await finishInterruptedRestore(localStorage, locks);
      const saved = await saveWalletInterest(localStorage, locks, next, snapshot.raw);
      setSnapshot({ raw: saved.raw, rows: saved.rows, error: '' });
      window.dispatchEvent(new Event(EXTRAS_SAVED));
      // The automatic backup file rewrites itself, as it does after the other values in the full backup.
      window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
    } catch (error) {
      setSnapshot(load());
      throw error;
    }
  }
  return { ...snapshot, save };
}
