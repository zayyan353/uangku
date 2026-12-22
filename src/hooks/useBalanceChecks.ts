import { useEffect, useState } from 'react';
import { BALANCE_CHECKS_KEY, parseStoredBalanceChecks, type BalanceChecks } from '../lib/balanceChecks';
import { recordBalanceCheck } from '../lib/balanceCheckStore';
import { BACKUP_EXTRAS_SAVED, browserLocks, PROFILE_CHANGED } from '../lib/fullRestoreStorage';

/** An unreadable stored value shows no dates and is left as it is. */
function load(): BalanceChecks {
  try { return parseStoredBalanceChecks(localStorage.getItem(BALANCE_CHECKS_KEY)); }
  catch { return {}; }
}

/**
 * Dates of the last matching balance check per wallet, kept under their own key outside the ledger.
 * The dates are a hint: a failed write only means the date is not shown.
 */
export function useBalanceChecks() {
  const [checks, setChecks] = useState(load);
  useEffect(() => {
    const refresh = () => setChecks(load());
    const changed = (event: StorageEvent) => { if (event.key === BALANCE_CHECKS_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    return () => { window.removeEventListener('storage', changed); window.removeEventListener(PROFILE_CHANGED, refresh); };
  }, []);
  /** Resolves to whether the date is stored. Never rejects: the check itself has already succeeded. */
  async function record(walletId: string, day: string): Promise<boolean> {
    try {
      setChecks((await recordBalanceCheck(localStorage, browserLocks(), walletId, day)).checks);
      // MW-252: the dates are in the full backup now, so the automatic backup file rewrites itself.
      window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
      return true;
    } catch {
      setChecks(load());
      return false;
    }
  }
  return { checks, record };
}
