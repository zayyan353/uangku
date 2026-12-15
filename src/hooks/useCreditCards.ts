import { useEffect, useState } from 'react';
import { BACKUP_EXTRAS_SAVED, browserLocks, finishInterruptedRestore, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { saveCreditCards } from '../lib/creditCardStore';
import { CREDIT_CARDS_KEY, parseStoredCreditCards, type CreditCardSetting } from '../lib/creditCards';

/** Same-tab signal: every card that reads the cards reloads it after a save. */
const CARDS_SAVED = 'uangku:credit-cards-saved';
const unreadableCards = 'Kartu kredit tersimpan tidak dapat dibaca. Daftarnya dikunci agar isi lama tidak tertimpa.';

function load(): { raw: string | null; cards: CreditCardSetting[]; error: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(CREDIT_CARDS_KEY);
    return { raw, cards: parseStoredCreditCards(raw), error: '' };
  } catch { return { raw, cards: [], error: unreadableCards }; }
}

/** MW-183a: the credit card settings under their own key, outside the ledger. Saving is refused while the stored text is unreadable. */
export function useCreditCards() {
  const [snapshot, setSnapshot] = useState(load);
  useEffect(() => {
    const refresh = () => setSnapshot(load());
    const changed = (event: StorageEvent) => { if (event.key === CREDIT_CARDS_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    window.addEventListener(CARDS_SAVED, refresh);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      window.removeEventListener(CARDS_SAVED, refresh);
    };
  }, []);
  /** Resolves once the list is stored; rejects with a message for the card, leaving storage as it was. */
  async function save(next: readonly CreditCardSetting[]): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    try {
      const locks = browserLocks();
      await finishInterruptedRestore(localStorage, locks);
      const saved = await saveCreditCards(localStorage, locks, next, snapshot.raw);
      setSnapshot({ ...saved, error: '' });
      window.dispatchEvent(new Event(CARDS_SAVED));
      // The automatic backup file rewrites itself, as it does after the other values in the full backup.
      window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
    } catch (error) {
      setSnapshot(load());
      throw error;
    }
  }
  return { ...snapshot, save };
}
