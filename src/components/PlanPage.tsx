import { useDeferredValue, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { OwnPageContext } from '../hooks/useFold';
import { PLAN_FIGURES, type PlanFigure, type PlanSource } from '../hooks/usePlanFigures';
import { useUsedPlans } from '../hooks/useUsedPlans';
import { othersOf, PLAN_GROUPS, type PlanId, type PlanRow } from '../lib/planRows';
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
 * MW-390: what the owner never set up is one row more, `rest`, which opens the page that has it by what it is good for.
 */
export function PlanList({ rows: all, source: wanted, rest, onOpen, children }: {
  rows: readonly PlanRow[]; source: PlanSource; rest: 'lain' | 'lain-dompet'; onOpen: (id: PlanId) => void; children?: ReactNode;
}) {
  const others = othersOf(all, useUsedPlans()), rows = all.filter(row => !others.includes(row));
  const more = others.length > 0 && <li><button type="button" className="today-row plan-row" data-testid="plan-more" data-plan={rest} onClick={() => onOpen(rest)}>
    <span className="today-row-name"><strong>Fitur lain</strong></span><span className="plan-row-figure">{`${others.length} lagi`}</span><ChevronRight size={18} aria-hidden="true" /></button></li>;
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
        })}{group.id === 'dompet' && more}</ul>
      </section>;
    })}
    {rest === 'lain' && more && <section className="today-section" aria-labelledby="plan-rest"><h2 id="plan-rest">Belum dipakai</h2><ul className="today-rows">{more}</ul></section>}
    {children}
  </div>;
}

/** The page of one row: the card as it always was, already unfolded. */
export function PlanDetail({ row, children }: { row: PlanRow; children: ReactNode }) {
  return <div className="plan-detail" data-testid="plan-detail" data-plan={row.id}>
    <OwnPageContext.Provider value={row.id}>{children}</OwnPageContext.Provider>
  </div>;
}
