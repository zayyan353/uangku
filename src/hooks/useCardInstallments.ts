import { useEffect, useState } from 'react';
import { BACKUP_EXTRAS_SAVED, browserLocks, finishInterruptedRestore, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { saveCardInstallments } from '../lib/cardInstallmentStore';
import { CARD_INSTALLMENTS_KEY, parseStoredCardInstallments, type CardInstallment } from '../lib/cardInstallments';

/** Same-tab signal: every view that reads the plans reloads them after a save. */
const PLANS_SAVED = 'uangku:card-installments-saved';
const unreadable = 'Cicilan kartu tersimpan tidak dapat dibaca. Tagihan dihitung tanpa cicilan, dan daftarnya dikunci agar isi lama tidak tertimpa.';

function load(): { raw: string | null; plans: CardInstallment[]; error: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(CARD_INSTALLMENTS_KEY);
    return { raw, plans: parseStoredCardInstallments(raw), error: '' };
  } catch { return { raw, plans: [], error: unreadable }; }
}

/** MW-332a: the card installment plans under their own key, outside the ledger. Saving is refused while the stored text is unreadable. */
export function useCardInstallments() {
  const [snapshot, setSnapshot] = useState(load);
  useEffect(() => {
    const refresh = () => setSnapshot(load());
    const changed = (event: StorageEvent) => { if (event.key === CARD_INSTALLMENTS_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    window.addEventListener(PLANS_SAVED, refresh);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      window.removeEventListener(PLANS_SAVED, refresh);
    };
  }, []);
  /** Resolves once the list is stored; rejects with a message for the form, leaving storage as it was. */
  async function save(next: readonly CardInstallment[]): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    try {
      const locks = browserLocks();
      await finishInterruptedRestore(localStorage, locks);
      const saved = await saveCardInstallments(localStorage, locks, next, snapshot.raw);
      setSnapshot({ raw: saved.raw, plans: saved.plans, error: '' });
      window.dispatchEvent(new Event(PLANS_SAVED));
      // The automatic backup file rewrites itself, as it does after the other values in the full backup.
      window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
    } catch (error) {
      setSnapshot(load());
      throw error;
    }
  }
  return { ...snapshot, save };
}
