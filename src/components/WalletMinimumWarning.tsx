import { useMemo } from 'react';
import type { SourceDocument } from '../lib/sourceModel';
import type { PostingContext } from '../lib/transferPostings';
import { walletMinimumRows } from '../lib/walletMinimum';
import { useWalletMinimums } from '../hooks/useWalletMinimums';
import { PrivateAmount } from './PrivacyAmounts';

/**
 * MW-255: in the simple overview the "Saldo minimum dompet" card is hidden, but its warning is not: a wallet below
 * or close to its minimum is listed here, and nothing shows while every wallet is fine. Editing stays on the card.
 */
export default function WalletMinimumWarning({ data, postings, onShowAll }: { data: SourceDocument; postings?: PostingContext; onShowAll: () => void }) {
  const store = useWalletMinimums();
  const rows = useMemo(() => {
    try { return walletMinimumRows(data, store.minimums, postings).filter(row => row.state !== 'ok'); }
    catch { return []; }
  }, [data, store.minimums, postings]);
  if (store.error || rows.length === 0) return null;
  const below = rows.some(row => row.state === 'below');
  return <section className="panel wallet-minimum-card" aria-labelledby="wallet-minimum-warning-title" data-testid="wallet-minimum-warning">
    <h2 className="stat-label" id="wallet-minimum-warning-title">Saldo minimum dompet</h2>
    <p className={`notice${below ? ' warning' : ''}`} role={below ? 'alert' : 'status'}>{below ? 'Ada dompet di bawah saldo minimum.' : 'Ada dompet yang hampir menyentuh saldo minimum.'}</p>
    <ul className="routine-list wallet-minimum-list">{rows.map(row =>
      <li key={row.walletId} className={`wallet-minimum-row is-${row.state}`} data-testid="wallet-minimum-warning-row" data-state={row.state}>
        <span className="routine-name"><strong>{row.name}</strong></span>
        <span className="wallet-minimum-state">{row.state === 'below' ? 'Kurang ' : 'Tinggal '}<PrivateAmount value={Math.abs(row.margin)} currency={row.currency} />{row.state === 'below' ? ' dari minimum' : ' di atas minimum'}</span>
      </li>)}</ul>
    <button type="button" className="text-link" onClick={onShowAll}>Atur di tampilan lengkap</button>
  </section>;
}
