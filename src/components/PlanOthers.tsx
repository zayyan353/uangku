import { useDeferredValue } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { PLAN_FIGURES, type PlanSource } from '../hooks/usePlanFigures';
import { useUsedPlans } from '../hooks/useUsedPlans';
import { othersOf, planRow, type PlanId, type PlanRow } from '../lib/planRows';
import { NEEDS } from './planNeeds';
import { PrivateAmount } from './PrivacyAmounts';

/** A part that already works says its figure, which tells more than a sentence about it. */
function OwnFigure({ read, source, text }: { read: (typeof PLAN_FIGURES)[PlanId]; source: PlanSource; text: string }) {
  const figure = read!(source);
  if (!figure) return <>{text}</>;
  return <>{figure.text}{figure.amount !== undefined && <>{figure.text && ' '}<PrivateAmount value={figure.amount} currency={figure.currency ?? source.currency} /></>}</>;
}

/** The page behind “Fitur lain”: every part of `all` that is not in a list yet, in the rows of “Hari ini”. */
export default function PlanOthers({ rows: all, source: wanted, onOpen }: { rows: readonly PlanRow[]; source: PlanSource; onOpen: (id: PlanId) => void }) {
  const used = useUsedPlans(), source = useDeferredValue(wanted, null);
  const others = new Set(othersOf(all, used).map(row => row.id));
  if (!others.size) return <p className="today-empty">Semua fitur di sini sudah kamu pakai.</p>;
  return <div className="plan-needs" data-testid="plan-needs" data-ready={source ? 'true' : undefined}>{NEEDS.map(need => {
    const rows = need.rows.filter(row => others.has(row.id));
    return rows.length > 0 && <section key={need.label} className="today-section" aria-label={need.label} data-testid="plan-need"><h2>{need.label}</h2>
      <ul className="today-rows">{rows.map(({ id, icon: Icon, text }) => {
        const read = PLAN_FIGURES[id];
        return <li key={id}><button type="button" className="today-row" data-testid="plan-other" data-plan={id} onClick={() => onOpen(id)}>
          <span className="today-row-icon" aria-hidden="true"><Icon size={18} /></span>
          {/* Until the figure is known the line keeps its place, unseen, so its words do not change under the eye. */}
          <span className="today-row-name"><strong>{planRow(id)!.label}</strong><span>{!read ? text : source ? <OwnFigure read={read} source={source} text={text} /> : <span className="is-waiting">{text}</span>}</span></span>
          <ChevronRight size={18} aria-hidden="true" /></button></li>;
      })}</ul></section>;
  })}</div>;
}

/** The link above the title: back to “Fitur lain” for a part that is still there, otherwise to the list that has it. */
export function PlanBack({ row, home, onBack }: { row: PlanRow; home: string; onBack: (others: PlanId | null) => void }) {
  const others = othersOf([row], useUsedPlans()).length ? row.group === 'dompet' ? 'lain-dompet' : 'lain' : null;
  return <button type="button" className="text-link plan-back" data-testid="plan-back" onClick={() => onBack(others)}><ChevronLeft size={18} aria-hidden="true" /> {others ? 'Fitur lain' : home}</button>;
}
