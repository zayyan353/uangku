import { useDeferredValue, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { OwnPageContext } from '../hooks/useFold';
import { PLAN_FIGURES, type PlanFigure, type PlanSource } from '../hooks/usePlanFigures';
import { useUsedPlans } from '../hooks/useUsedPlans';
import { PLAN_GROUPS, type PlanId, type PlanRow } from '../lib/planRows';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';

/**
 * The figure and the bar of one row, inside its button, so the button itself stays when they arrive. `read` belongs to
 * the row's id, which is the key of the row, so it is the same function for as long as the row lives.
 */
function RowFigure({ read, source }: { read: (source: PlanSource) => PlanFigure | null; source: PlanSource }) {
  const { hidden } = usePrivacyAmounts();
  const figure = read(source);
  if (!figure) return null;
  const { text, amount, used, currency = source.currency } = figure;
  return <>
    <span className="plan-row-figure" data-testid="plan-figure" data-amount={hidden ? undefined : amount}>{text}{amount !== undefined && <>{text && ' '}<PrivateAmount value={amount} currency={currency} /></>}</span>
    {used !== undefined && !hidden && <progress className={used > 1 ? 'plan-bar is-over' : 'plan-bar'} value={Math.min(1, used)} max={1} aria-hidden="true" />}
  </>;
}

/**
 * MW-372 “Rencana”: one row per part instead of a scroll of cards. Pressing a row opens that part on its own page.
 * MW-373: a row says its one figure. The names are painted first, since reading a long ledger takes a moment.
 * MW-376: what the owner never set up waits under one button at the end, by name. `more` lives with the caller, so the
 * button is still open on the way back from a page.
 */
export function PlanList({ rows: all, source: wanted, more, onMore, onOpen, children }: {
  rows: readonly PlanRow[]; source: PlanSource; more: boolean; onMore: (open: boolean) => void; onOpen: (id: PlanId) => void; children?: ReactNode;
}) {
  const used = useUsedPlans();
  const rows = all.filter(row => row.always || used.has(row.id)), others = all.filter(row => !row.always && !used.has(row.id));
  const source = useDeferredValue(wanted, null);
  return <div className="plan-list" data-testid="plan-list" data-ready={source ? 'true' : undefined}>
    {PLAN_GROUPS.map(group => {
      const own = rows.filter(row => row.group === group.id);
      return own.length > 0 && <section key={group.id} className="today-section" aria-labelledby={`plan-${group.id}`} data-testid="plan-group" data-group={group.id}>
        <h2 id={`plan-${group.id}`}>{group.label}</h2>
        <ul className="today-rows">{own.map(row => {
          const read = PLAN_FIGURES[row.id];
          return <li key={row.id}><button type="button" className="today-row plan-row" data-testid="plan-row" data-plan={row.id} onClick={() => onOpen(row.id)}>
            <span className="today-row-name"><strong>{row.label}</strong></span>
            {read && source && <RowFigure read={read} source={source} />}
            <ChevronRight size={18} aria-hidden="true" />
          </button></li>;
        })}</ul>
      </section>;
    })}
    {others.length > 0 && <section className="today-section" aria-label="Fitur lain">
      <button type="button" className="plan-more" data-testid="plan-more" aria-expanded={more} aria-controls="plan-others" onClick={() => onMore(!more)}>{more ? 'Tutup' : `${others.length} fitur lain`}</button>
      {more && <ul className="plan-others" id="plan-others">{others.map(row => <li key={row.id}>
        <button type="button" data-testid="plan-other" data-plan={row.id} onClick={() => onOpen(row.id)}>{row.label}</button></li>)}</ul>}
    </section>}
    {children}
  </div>;
}

/** The page of one row: the card as it always was, already unfolded. */
export function PlanDetail({ row, children }: { row: PlanRow; children: ReactNode }) {
  return <div className="plan-detail" data-testid="plan-detail" data-plan={row.id}>
    <OwnPageContext.Provider value={true}>{children}</OwnPageContext.Provider>
  </div>;
}
