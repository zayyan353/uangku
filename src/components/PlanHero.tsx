import { isValidElement, type CSSProperties, type ReactNode } from 'react';
import { formatMoney, type Currency } from '../lib/finance';
import { maskedMoney, PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';

/** How many characters the figure has: a long amount gets smaller letters instead of breaking in the middle. */
function figureLength(value: ReactNode, hidden: boolean): number {
  if (typeof value === 'string') return value.length;
  if (!isValidElement<{ value: number; currency: Currency; text?: string }>(value)) return 12;
  if (typeof value.props.text === 'string') return (hidden ? maskedMoney(value.props.currency) : value.props.text).length;
  if (value.type !== PrivateAmount) return 12;
  return (hidden ? maskedMoney(value.props.currency) : formatMoney(value.props.value, value.props.currency)).length;
}

/** A bar for how much of a limit is used. With hidden amounts there is none, since it would say the share. */
export function PlanBar({ spent, limit, label }: { spent: number; limit: number; label: string }) {
  const { hidden } = usePrivacyAmounts();
  if (hidden) return null;
  return <progress className={spent > limit ? 'plan-bar is-over' : 'plan-bar'} value={Math.min(1, spent / limit)} max={1} aria-label={label} />;
}

/** MW-396: the one figure a page is about, with what it is above it and one line below. `amount` is what tests read. */
export default function PlanHero({ label, amount, testId, note, children, value }: {
  label: string; amount?: number; testId: string; note?: ReactNode; /** The bar or a chart, under the figure. */ children?: ReactNode; value: ReactNode;
}) {
  const { hidden } = usePrivacyAmounts();
  return <div className="plan-hero">
    <p className="plan-hero-label">{label}</p>
    <p className="plan-hero-figure" style={{ '--figure-length': figureLength(value, hidden) } as CSSProperties} data-testid={testId} data-amount={hidden ? undefined : amount}>{value}</p>
    {children}
    {note && <p className="plan-hero-note">{note}</p>}
  </div>;
}
