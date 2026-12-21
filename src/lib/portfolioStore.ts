/** MW-203a: the write of the portfolio (`src/lib/portfolio.ts`), apart from the pure codec like the other side values. */
import { parseStoredPortfolio, serializePortfolio, PORTFOLIO_KEY, type PortfolioHolding } from './portfolio';
import { CATEGORY_LOCK, RESTORE_JOURNAL, restorePending } from './fullRestoreStorage';
import { withMetadataClaims } from './metadataClaims';
import type { PersistenceLocks, PersistenceStorage } from './persistence';

/**
 * Stores the whole list, or removes the key when it is empty. The write holds the lock a full restore holds,
 * claims the exact text the card was built on (`expectedRaw`) and is refused when that text has changed in the
 * meantime or while a restore is being checked. Nothing is written when the text would stay the same. A
 * refusal throws and leaves storage as it was.
 */
export async function savePortfolio(storage: PersistenceStorage, locks: PersistenceLocks | undefined,
  next: readonly PortfolioHolding[], expectedRaw: string | null): Promise<{ raw: string | null; holdings: PortfolioHolding[] }> {
  const raw = serializePortfolio(next);
  const holdings = parseStoredPortfolio(raw);
  if (!locks) throw new Error('Browser ini belum mendukung koordinasi penyimpanan. Coba browser yang mendukung Web Locks.');
  const message = 'Portofolio berubah di tab lain. Muat ulang halaman sebelum menyimpan.';
  return locks.runExclusive(CATEGORY_LOCK, () => withMetadataClaims(storage, locks, [{ key: PORTFOLIO_KEY, raw: expectedRaw, message }], guarded => {
    if (guarded.getItem(RESTORE_JOURNAL) !== null) throw new Error(restorePending);
    if (raw !== expectedRaw) {
      if (raw === null) guarded.removeItem(PORTFOLIO_KEY);
      else guarded.setItem(PORTFOLIO_KEY, raw);
    }
    return { raw, holdings };
  }));
}
