import { useEffect, useState } from 'react';
import { BACKUP_EXTRAS_SAVED, browserLocks, finishInterruptedRestore, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { saveEmergencyFund } from '../lib/emergencyFundStore';
import { EMERGENCY_FUND_KEY, parseStoredEmergencyFund, type EmergencyFund } from '../lib/emergencyFund';

/** Same-tab signal: every card that reads the targets reloads them after a save. */
const EMERGENCY_FUND_SAVED = 'uangku:emergency-fund-saved';
const unreadableFund = 'Dana darurat tersimpan tidak dapat dibaca. Isiannya dikunci agar isi lama tidak tertimpa.';

function load(): { raw: string | null; value: EmergencyFund; error: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(EMERGENCY_FUND_KEY);
    return { raw, value: parseStoredEmergencyFund(raw), error: '' };
  } catch { return { raw, value: {}, error: unreadableFund }; }
}

/** MW-200a: the emergency fund targets under their own key, outside the ledger. Saving is refused while the stored text is unreadable. */
export function useEmergencyFund() {
  const [snapshot, setSnapshot] = useState(load);
  useEffect(() => {
    const refresh = () => setSnapshot(load());
    const changed = (event: StorageEvent) => { if (event.key === EMERGENCY_FUND_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    window.addEventListener(EMERGENCY_FUND_SAVED, refresh);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      window.removeEventListener(EMERGENCY_FUND_SAVED, refresh);
    };
  }, []);
  /** Resolves once the record is stored; rejects with a message for the card, leaving storage as it was. */
  async function save(next: EmergencyFund): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    try {
      const locks = browserLocks();
      await finishInterruptedRestore(localStorage, locks);
      const saved = await saveEmergencyFund(localStorage, locks, next, snapshot.raw);
      setSnapshot({ ...saved, error: '' });
      window.dispatchEvent(new Event(EMERGENCY_FUND_SAVED));
      // The automatic backup file rewrites itself, as it does after the other values in the full backup.
      window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
    } catch (error) {
      setSnapshot(load());
      throw error;
    }
  }
  return { ...snapshot, save };
}
