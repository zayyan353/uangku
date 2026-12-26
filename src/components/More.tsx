import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';

/** What is seldom needed in a form or sheet of the new look, under one line. */
export default function More({ label, open, children }: { label: string; open?: boolean; children: ReactNode }) {
  return <details className="tx-more" open={open || undefined}><summary>{label}<ChevronDown size={18} aria-hidden="true" /></summary><div>{children}</div></details>;
}
