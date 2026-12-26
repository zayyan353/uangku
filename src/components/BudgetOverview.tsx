import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import type { CategoryBudgetRow } from '../lib/budgets';
import type { Currency } from '../lib/finance';
import type { SpendingPace } from '../lib/spendingPace';
import { categoryIcon } from './entryIcon';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import SpendingPaceChart from './SpendingPaceChart';
import { SubcategoryTotals } from './SubcategoryTotals';

interface Props {
  currency: Currency;
  /** Every budgeted category, and the others that are shown now. */
  rows: readonly CategoryBudgetRow[];
  spent: number;
  /** The one limit on all spending, where there is one. */
  totalLimit?: number;
  /** What last month added to a category's limit, or took from it. */
  carry?: Readonly<Record<string, number>>;
  emojis: ReadonlyMap<string, string>;
  subcategories: ReadonlyMap<string, ReadonlyArray<readonly [string, number]>>;
  /** Spending day by day against an even pace, for one category or for all of them; null where there is none to draw. */
  pace: (limit: number, category?: string) => SpendingPace | null;
  /** The pay period, where the budget follows one instead of the calendar month. */
  period?: string;
  /** The button for the categories that are left out. */
  more?: ReactNode;
  onOpen: (category: string) => void;
  onManage?: () => void;
  /** The settings under the rows. */
  children?: ReactNode;
}

function Bar({ spent, limit, label }: { spent: number; limit: number; label: string }) {
  const { hidden } = usePrivacyAmounts();
  if (hidden) return null;
  return <progress className={spent > limit ? 'plan-bar is-over' : 'plan-bar'} value={Math.min(1, spent / limit)} max={1} aria-label={label} />;
}

function Row({ row, currency, carry = 0, emoji, subcategories, pace, onOpen, onManage }: Pick<Props, 'currency' | 'pace' | 'onOpen' | 'onManage'> & {
  row: CategoryBudgetRow; carry?: number; emoji?: string; subcategories: ReadonlyArray<readonly [string, number]>;
}) {
  const { hidden } = usePrivacyAmounts();
  const { name, spent, limit, remaining = 0 } = row, Icon = categoryIcon(name);
  const chart = limit === undefined ? null : pace(limit, name);
  return <li><details className="budget-row" data-testid="budget-row" data-category={name} data-state={row.over ? 'over' : row.near ? 'near' : limit === undefined ? 'open' : 'within'}>
    <summary>
      <span className="today-row-icon" aria-hidden="true">{emoji ?? <Icon size={18} />}</span>
      <span className="today-row-name"><strong>{name}</strong>
        {limit !== undefined && <span>dari <PrivateAmount value={limit} currency={currency} />{row.near && remaining > 0 && ', hampir habis'}</span>}</span>
      <span className="budget-left" data-testid="budget-left" data-amount={hidden ? undefined : limit === undefined ? spent : Math.abs(remaining)}>
        {limit === undefined ? <PrivateAmount value={spent} currency={currency} />
          : row.over ? <>Lewat <PrivateAmount value={-remaining} currency={currency} /></>
            : remaining === 0 ? 'Habis' : <>Sisa <PrivateAmount value={remaining} currency={currency} /></>}
      </span>
      <ChevronDown size={18} aria-hidden="true" />
      {limit !== undefined && <Bar spent={spent} limit={limit} label={`Anggaran ${name}`} />}
    </summary>
    <div className="budget-row-more">
      {limit !== undefined && <p>Terpakai <PrivateAmount value={spent} currency={currency} /></p>}
      {carry > 0 && <p>Ditambah sisa bulan lalu: <PrivateAmount value={carry} currency={currency} /></p>}
      {carry < 0 && <p>Dipotong yang lewat bulan lalu: <PrivateAmount value={-carry} currency={currency} /></p>}
      {chart && <SpendingPaceChart pace={chart} currency={currency} category={name} />}
      <SubcategoryTotals category={name} rows={subcategories} spent={spent} currency={currency} />
      <div className="budget-row-actions">
        <button type="button" className="button secondary" onClick={() => onOpen(name)}>Lihat transaksi</button>
        {onManage && <button type="button" className="button secondary" onClick={onManage}>{limit === undefined ? 'Pasang batas' : 'Ubah batas'}</button>}
      </div>
    </div>
  </details></li>;
}

/** MW-395: “Anggaran” in the new look: what is left as one figure, then the categories with a limit, then the rest. */
export default function BudgetOverview({ currency, rows, spent, totalLimit, carry, emojis, subcategories, pace, period, more, onOpen, onManage, children }: Props) {
  const { hidden } = usePrivacyAmounts();
  const limited = rows.filter(row => row.limit !== undefined), open = rows.filter(row => row.limit === undefined);
  // The same figure as the row on “Rencana”: the limit on all spending, or else the category limits together.
  const limit = totalLimit ?? (limited.length ? limited.reduce((sum, row) => sum + row.limit!, 0) : undefined);
  const used = totalLimit !== undefined || !limited.length ? spent : limited.reduce((sum, row) => sum + row.spent, 0);
  const left = limit === undefined ? spent : Math.abs(limit - used), chart = totalLimit === undefined ? null : pace(totalLimit);
  const list = (title: string, items: readonly CategoryBudgetRow[], after?: ReactNode) => items.length > 0 && <section className="today-section" aria-label={title}><h2>{title}</h2>
    <ul className="today-rows">{items.map(row => <Row key={row.name} row={row} currency={currency} carry={carry && Object.hasOwn(carry, row.name) ? carry[row.name] : 0} emoji={emojis.get(row.name)}
      subcategories={subcategories.get(row.name) ?? []} pace={pace} onOpen={onOpen} onManage={onManage} />)}</ul>{after}</section>;
  return <div className="budget-page" data-testid="budget-page">
    <div className="plan-hero">
      {period && <p className="plan-hero-note">{period}</p>}
      <p className="plan-hero-label">{limit === undefined ? 'Keluar' : used > limit ? 'Lewat dari anggaran' : 'Sisa anggaran'}</p>
      <p className="plan-hero-figure" data-testid="budget-figure" data-amount={hidden ? undefined : left}><PrivateAmount value={left} currency={currency} /></p>
      {limit !== undefined && <>
        <Bar spent={used} limit={limit} label={totalLimit === undefined ? 'Semua anggaran kategori' : 'Batas seluruh pengeluaran'} />
        <p className="plan-hero-note">Terpakai <PrivateAmount value={used} currency={currency} /> dari <PrivateAmount value={limit} currency={currency} /></p>
      </>}
      {chart && <SpendingPaceChart pace={chart} currency={currency} />}
    </div>
    {!rows.length && <p className="today-empty">Belum ada pengeluaran bulan ini.</p>}
    {limit === undefined && rows.length > 0 && onManage && <div className="budget-start"><p>Pasang batas, nanti di sini kelihatan sisanya.</p>
      <button type="button" className="button primary" onClick={onManage}>Pasang batas</button></div>}
    {list('Ada batasnya', limited)}
    {list(limited.length ? 'Belum ada batas' : 'Per kategori', open, more)}
    {children}
  </div>;
}
