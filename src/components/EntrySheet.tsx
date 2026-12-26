import { ChevronDown, ChevronRight, CopyPlus, ListPlus, ListX, Pencil, Split, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { typeLabels } from '../lib/entryTypeLabels';
import { formatDate, formatMoney, type Entry, type Wallet } from '../lib/finance';
import type { ReceiptLine } from '../lib/receiptSplits';
import { categoryIconMap } from '../lib/categoryIcons';
import { useCategoryIcons } from '../hooks/useCategoryIcons';
import { entryIcon, movesMoneyIn } from './entryIcon';
import PlanHero from './PlanHero';
import { PrivateAmount, PrivateValue } from './PrivacyAmounts';

/**
 * MW-403: one transaction in the new look. The amount leads, then the facts that are not in the heading, then what can be
 * done with it. The bank's own record waits under “Asal dan data bank”.
 */
export default function EntrySheet({ entry, title, source, destination, facts, split, bank, problem, busy, excluded, onClose, onEdit, onRepeat, onSplit, onExclude, splitStored }: {
  entry: Entry; title: string; source: Wallet; destination?: Wallet;
  /** Label and value; an empty value is left out. */
  facts: readonly { label: string; value: ReactNode; testId?: string }[];
  split?: readonly ReceiptLine[] | null; splitStored: boolean; bank: ReactNode; problem: string; busy: boolean; excluded?: boolean;
  onClose: () => void; onEdit?: () => void; onRepeat?: () => void; onSplit?: () => void; onExclude?: () => void;
}) {
  const icons = useCategoryIcons().icons;
  const emoji = entry.type === 'expense' || entry.type === 'income' ? categoryIconMap(icons).get(entry.category) : undefined;
  const Icon = entryIcon(entry);
  const amount = `${movesMoneyIn(entry) ? '+' : ''}${formatMoney(Math.abs(entry.amount), source.currency)}`;
  const actions: { label: string; icon: LucideIcon; run?: () => void; testId?: string; pressed?: boolean }[] = [
    { label: 'Catat lagi seperti ini', icon: CopyPlus, run: onRepeat },
    { label: splitStored ? 'Ubah pecahan' : 'Pecah struk', icon: Split, run: onSplit, testId: 'receipt-split-open' },
    { label: excluded ? 'Hitung lagi di laporan' : 'Kecualikan dari laporan', icon: excluded ? ListPlus : ListX, run: onExclude, testId: 'report-exclude-toggle', pressed: !!excluded },
  ];
  return <>
    <div className="modal-body entry-sheet" data-testid="entry-sheet">
      <div className="entry-sheet-head"><span className="today-row-icon" aria-hidden="true">{emoji ? <span className="transaction-emoji">{emoji}</span> : <Icon size={18} />}</span><h3>{title}</h3></div>
      <PlanHero label={typeLabels[entry.type]} value={<PrivateValue text={amount} currency={source.currency} />} amount={entry.amount} testId="entry-amount"
        note={<>{formatDate(entry.date)} · {source.name}{destination && ` → ${destination.name}`}</>} />
      <dl className="entry-facts">{facts.filter(fact => fact.value).map(fact => <div key={fact.label}><dt>{fact.label}</dt><dd data-testid={fact.testId}>{fact.value}</dd></div>)}</dl>
      {split && <ul className="entry-split" data-testid="receipt-split-list">{split.map((line, index) => <li key={index}><span>{line.category}</span><PrivateAmount value={line.amount} currency={source.currency} /></li>)}</ul>}
      {problem && <p className="notice warning" role="alert">{problem}</p>}
      {actions.some(action => action.run) && <ul className="today-rows">{actions.filter(action => action.run).map(({ label, icon: ActionIcon, run, testId, pressed }) => <li key={label}>
        <button type="button" className="today-row" data-testid={testId} aria-pressed={pressed} disabled={busy} onClick={run}>
          <span className="today-row-icon" aria-hidden="true"><ActionIcon size={18} /></span><span className="today-row-name"><strong>{label}</strong></span><ChevronRight size={18} aria-hidden="true" /></button></li>)}</ul>}
      <details className="tx-more"><summary>Asal dan data bank<ChevronDown size={18} aria-hidden="true" /></summary><div>{bank}</div></details>
    </div>
    <div className="modal-footer">{onEdit ? <button type="button" className="button primary" onClick={onEdit}><Pencil size={16} /> Ubah</button>
      : <button type="button" className="button secondary" onClick={onClose}>Tutup rincian</button>}</div>
  </>;
}
