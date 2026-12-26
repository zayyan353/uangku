import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { useOwnPage } from '../hooks/useFold';
import { useNewLook } from '../hooks/useNewLook';

/**
 * MW-393: how a figure is made, for whoever wants to know. On a page of its own, and in a dialog of the new look, it is folded under one line, after
 * `note`, the one sentence nobody should miss. Among the cards of the old Ringkasan it is the text it always was, `children`.
 */
export default function HowCounted({ note, label = 'Cara menghitungnya', children }: { note?: ReactNode; label?: string; children: ReactNode }) {
  const own = useOwnPage(), newLook = useNewLook();
  if (!own && !newLook) return children;
  return <>{note && <p className="stat-foot">{note}</p>}
    <details className="how-counted" data-testid="how-counted"><summary>{label}<ChevronDown size={18} aria-hidden="true" /></summary><div>{children}</div></details></>;
}
