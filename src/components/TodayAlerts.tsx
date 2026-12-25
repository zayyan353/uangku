import { useMemo } from 'react';
import { AlertTriangle } from 'lucide-react';
import { currentBudgetAlert, type CurrentBudgetQuery } from '../lib/currentBudget';
import type { Currency, Entry } from '../lib/finance';
import type { SourceDocument } from '../lib/sourceModel';
import type { PostingContext } from '../lib/transferPostings';
import { unusualExpenses } from '../lib/unusualSpending';
import { addDays } from '../lib/upcoming';
import { walletMinimumRows } from '../lib/walletMinimum';
import { useWalletMinimums } from '../hooks/useWalletMinimums';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';

interface Props extends CurrentBudgetQuery {
  data: SourceDocument; postings?: PostingContext;
  onWallets: () => void; onBudgets: () => void; onEntry: (entry: Entry) => void;
}
interface Alert { key: string; name: string; about: string; amount: number; currency: Currency; open: () => void }

const WALLET_ROWS = 2;
/** An expense far above usual is news for this many days, its own day included; after that it stays on Rencana. */
const UNUSUAL_DAYS = 3;

/**
 * MW-369: what needs a look, one row each, and nothing at all when nothing does: a wallet under or close to its minimum
 * balance (any currency), the one budget warning of the month, and an expense of the last days far above its category's
 * usual cost. The figures are those of the cards on Rencana. A row opens the place where something can be done about it.
 */
export default function TodayAlerts({ data, currency, today, postings, limits, totalLimit, payDay, rollover, splits, excluded, onWallets, onBudgets, onEntry }: Props) {
  const { hidden } = usePrivacyAmounts();
  const { minimums, error } = useWalletMinimums();
  const wallets = useMemo(() => {
    if (error) return [];
    try { return walletMinimumRows(data, minimums, postings).filter(row => row.state !== 'ok').slice(0, WALLET_ROWS); }
    catch { return []; }
  }, [data, minimums, error, postings]);
  const budget = useMemo(() => {
    try { return currentBudgetAlert(data, { currency, today, limits, totalLimit, payDay, rollover, splits, excluded }); }
    catch { return null; }
  }, [data, currency, today, limits, totalLimit, payDay, rollover, splits, excluded]);
  const unusual = useMemo(() => {
    const from = addDays(today, 1 - UNUSUAL_DAYS);
    try {
      // The first days of a month still look back into the month before.
      return [...new Set([today.slice(0, 7), from.slice(0, 7)])].flatMap(month => unusualExpenses(data, currency, month, today).items)
        .filter(item => item.date >= from).sort((a, b) => b.amount - b.typical - (a.amount - a.typical))[0];
    } catch { return undefined; }
  }, [data, currency, today]);
  const alerts: Alert[] = wallets.map(row => ({
    key: `wallet:${row.walletId}`, name: row.name, about: row.state === 'below' ? 'Kurang dari saldo minimum' : 'Sisa di atas saldo minimum',
    amount: Math.abs(row.margin), currency: row.currency, open: onWallets,
  }));
  if (budget) alerts.push({
    key: 'budget', name: budget.name === undefined ? 'Batas seluruh pengeluaran' : `Anggaran ${budget.name}`,
    about: budget.status === 'over' ? 'Lewat dari anggaran' : 'Sisa anggaran', amount: Math.abs(budget.limit - budget.spent), currency, open: onBudgets,
  });
  const entry = unusual && data.state.entries.find(item => item.id === unusual.id);
  if (unusual && entry) alerts.push({
    key: 'unusual', name: hidden || !unusual.note ? unusual.category : unusual.note,
    about: `Sekitar ${unusual.times.toLocaleString('id-ID')}× biasanya`, amount: unusual.amount, currency, open: () => onEntry(entry),
  });
  if (!alerts.length) return null;
  return <section className="today-section today-alerts" aria-label="Perlu dilihat" data-testid="today-alerts">
    <ul className="today-rows">{alerts.map(alert => <li key={alert.key}>
      <button type="button" className="today-row" data-testid="today-alert" data-kind={alert.key.split(':')[0]} data-amount={hidden ? undefined : alert.amount} onClick={alert.open}>
        <span className="today-row-icon" aria-hidden="true"><AlertTriangle size={18} /></span>
        <span className="today-row-name"><strong>{alert.name}</strong><span>{alert.about}</span></span>
        <span className="today-row-amount"><PrivateAmount value={alert.amount} currency={alert.currency} /></span>
      </button>
    </li>)}</ul>
  </section>;
}
