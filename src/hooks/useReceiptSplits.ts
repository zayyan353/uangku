import { useEffect, useState } from 'react';
import { BACKUP_EXTRAS_SAVED, browserLocks, finishInterruptedRestore, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { saveReceiptSplits } from '../lib/receiptSplitsStore';
import { RECEIPT_SPLITS_KEY, parseStoredReceiptSplits, type ReceiptSplits } from '../lib/receiptSplits';

/** Same-tab signal: every view that reads the splits reloads them after a save. */
const RECEIPT_SPLITS_SAVED = 'uangku:receipt-splits-saved';
const unreadable = 'Pecahan struk tersimpan tidak dapat dibaca. Laporan memakai kategori transaksinya, dan pecahan dikunci agar isi lama tidak tertimpa.';

function load(): { raw: string | null; setting: ReceiptSplits | null; error: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(RECEIPT_SPLITS_KEY);
    return { raw, setting: parseStoredReceiptSplits(raw), error: '' };
  } catch { return { raw, setting: null, error: unreadable }; }
}

/** MW-235a: receipt splits under their own key, outside the ledger. Saving is refused while the stored text is unreadable. */
export function useReceiptSplits() {
  const [snapshot, setSnapshot] = useState(load);
  useEffect(() => {
    const refresh = () => setSnapshot(load());
    const changed = (event: StorageEvent) => { if (event.key === RECEIPT_SPLITS_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    window.addEventListener(RECEIPT_SPLITS_SAVED, refresh);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      window.removeEventListener(RECEIPT_SPLITS_SAVED, refresh);
    };
  }, []);
  /** Resolves once the splits are stored; rejects with a message for the form, leaving storage as it was. */
  async function save(next: ReceiptSplits | null): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    try {
      const locks = browserLocks();
      await finishInterruptedRestore(localStorage, locks);
      const saved = await saveReceiptSplits(localStorage, locks, next, snapshot.raw);
      setSnapshot({ ...saved, error: '' });
      window.dispatchEvent(new Event(RECEIPT_SPLITS_SAVED));
      // The automatic backup file rewrites itself, as it does after the other values in the full backup.
      window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
    } catch (error) {
      setSnapshot(load());
      throw error;
    }
  }
  return { ...snapshot, save };
}
