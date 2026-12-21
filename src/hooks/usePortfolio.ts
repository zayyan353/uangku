import { useEffect, useState } from 'react';
import { BACKUP_EXTRAS_SAVED, browserLocks, finishInterruptedRestore, PROFILE_CHANGED } from '../lib/fullRestoreStorage';
import { savePortfolio } from '../lib/portfolioStore';
import { PORTFOLIO_KEY, parseStoredPortfolio, type PortfolioHolding } from '../lib/portfolio';

/** Same-tab signal: every card that reads the portfolio reloads it after a save. */
const PORTFOLIO_SAVED = 'uangku:portfolio-saved';
const unreadablePortfolio = 'Portofolio tersimpan tidak dapat dibaca. Isinya dikunci agar isi lama tidak tertimpa.';

function load(): { raw: string | null; holdings: PortfolioHolding[]; error: string } {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(PORTFOLIO_KEY);
    return { raw, holdings: parseStoredPortfolio(raw), error: '' };
  } catch { return { raw, holdings: [], error: unreadablePortfolio }; }
}

/** MW-203a: the portfolio under its own key, outside the ledger. Saving is refused while the stored text is unreadable. */
export function usePortfolio() {
  const [snapshot, setSnapshot] = useState(load);
  useEffect(() => {
    const refresh = () => setSnapshot(load());
    const changed = (event: StorageEvent) => { if (event.key === PORTFOLIO_KEY || event.key === null) refresh(); };
    window.addEventListener('storage', changed);
    window.addEventListener(PROFILE_CHANGED, refresh);
    window.addEventListener(PORTFOLIO_SAVED, refresh);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener(PROFILE_CHANGED, refresh);
      window.removeEventListener(PORTFOLIO_SAVED, refresh);
    };
  }, []);
  /** Resolves once the portfolio is stored; rejects with a message for the card, leaving storage as it was. */
  async function save(next: readonly PortfolioHolding[]): Promise<void> {
    if (snapshot.error) throw new Error(snapshot.error);
    try {
      const locks = browserLocks();
      await finishInterruptedRestore(localStorage, locks);
      const saved = await savePortfolio(localStorage, locks, next, snapshot.raw);
      setSnapshot({ ...saved, error: '' });
      window.dispatchEvent(new Event(PORTFOLIO_SAVED));
      // The automatic backup file rewrites itself, as it does after the other values in the full backup.
      window.dispatchEvent(new Event(BACKUP_EXTRAS_SAVED));
    } catch (error) {
      setSnapshot(load());
      throw error;
    }
  }
  return { ...snapshot, save };
}
