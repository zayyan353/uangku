import { useContext, type ReactNode } from 'react';
import { OwnPageContext } from '../hooks/useFold';
import type { PlanId } from '../lib/planRows';
import { needRow } from './planNeeds';

/**
 * MW-392: what stands where a part has nothing in it yet. On a page of its own that is its icon and one sentence, and the
 * button that follows is the one thing to press; `go` gives a way on where another part has to be filled in first. Among
 * the cards of the old Ringkasan it is the paragraph it always was, `children`.
 */
export default function PartStart({ go, children }: { go?: readonly { plan: PlanId; label: string }[]; children: ReactNode }) {
  const need = needRow(useContext(OwnPageContext));
  if (!need?.hint) return children;
  const Icon = need.icon;
  return <>
    <div className="part-start" data-testid="part-start"><span className="today-row-icon" aria-hidden="true"><Icon size={18} /></span><p>{need.hint}</p></div>
    {go?.map(({ plan, label }) => <a key={plan} className="button secondary" href={`#/rencana/${plan}`}>{label}</a>)}
  </>;
}
