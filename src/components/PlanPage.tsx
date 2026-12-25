import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { OwnPageContext } from '../hooks/useFold';
import { PLAN_GROUPS, type PlanId, type PlanRow } from '../lib/planRows';

/** MW-372 “Rencana”: one row per part instead of a scroll of cards. Pressing a row opens that part on its own page. */
export function PlanList({ rows, onOpen, children }: { rows: readonly PlanRow[]; onOpen: (id: PlanId) => void; children?: ReactNode }) {
  return <div className="plan-list" data-testid="plan-list">
    {PLAN_GROUPS.map(group => {
      const own = rows.filter(row => row.group === group.id);
      return own.length > 0 && <section key={group.id} className="today-section" aria-labelledby={`plan-${group.id}`} data-testid="plan-group" data-group={group.id}>
        <h2 id={`plan-${group.id}`}>{group.label}</h2>
        <ul className="today-rows">{own.map(row => <li key={row.id}>
          <button type="button" className="today-row plan-row" data-testid="plan-row" data-plan={row.id} onClick={() => onOpen(row.id)}>
            <span className="today-row-name"><strong>{row.label}</strong></span><ChevronRight size={18} aria-hidden="true" />
          </button></li>)}</ul>
      </section>;
    })}
    {children}
  </div>;
}

/** The page of one row: the card as it always was, already unfolded. */
export function PlanDetail({ row, children }: { row: PlanRow; children: ReactNode }) {
  return <div className="plan-detail" data-testid="plan-detail" data-plan={row.id}>
    <OwnPageContext.Provider value={true}>{children}</OwnPageContext.Provider>
  </div>;
}
