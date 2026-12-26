import type { ReactNode } from 'react';
import type { BankEntryPresentation } from '../lib/bankEntryHints';
import { typeLabels } from '../lib/entryTypeLabels';
import { formatMoney, type Entry, type Wallet } from '../lib/finance';
import { entryIcon, movesMoneyIn } from './entryIcon';
import { PrivateValue, usePrivacyAmounts } from './PrivacyAmounts';

/** One record in the new look: what it was, at most one line of detail, and the amount. Pressing it opens the record. */
export default function EntryRow({ entry, wallet, shown, emojis, detail, onDetail, children }: {
  entry: Entry; wallet: Wallet; shown: BankEntryPresentation; emojis: ReadonlyMap<string, string>; detail?: ReactNode; onDetail: (entry: Entry) => void;
  /** What can be done with the record from its row, under it. */
  children?: ReactNode;
}) {
  const { hidden } = usePrivacyAmounts();
  const incoming = movesMoneyIn(entry), Icon = entryIcon(entry);
  const emoji = entry.type === 'transfer' || entry.type === 'adjustment' || incoming ? undefined : emojis.get(entry.category);
  return <li><button type="button" className="today-row" data-entry-id={entry.id} onClick={() => onDetail(entry)}>
    <span className="today-row-icon" aria-hidden="true">{emoji ? <span className="transaction-emoji">{emoji}</span> : <Icon size={18} />}</span>
    <span className="today-row-name"><strong>{hidden ? shown.bank.kind === 'none' ? typeLabels[entry.type] : shown.bank.label : !entry.note && entry.category ? entry.category : shown.title}</strong>
      {detail && <span>{detail}</span>}</span>
    <span className="today-row-amount"><PrivateValue text={`${incoming ? '+' : ''}${formatMoney(Math.abs(entry.amount), wallet.currency)}`} currency={wallet.currency} /></span>
  </button>{children}</li>;
}
