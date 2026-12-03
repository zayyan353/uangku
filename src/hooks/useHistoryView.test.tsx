import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Entry } from '../lib/finance';
import type { StoredData } from '../lib/storage';
import { createPostingDateIndex } from '../lib/transferPostings';
import { useHistoryView } from './useHistoryView';

let serial = 0;
function entry(date: string, amount: number, walletId: string, extra: Partial<Entry> = {}): Entry {
  return { id: `e${String(++serial).padStart(3, '0')}`, date, amount, type: 'expense', walletId, note: 'Contoh', category: 'Makan', ...extra };
}
const sample = (): StoredData => ({ app: 'uangku', version: 1, demo: false, state: { version: 1, wallets: [
  { id: 'a', name: 'Bank A', kind: 'bank', currency: 'IDR', openingBalance: 0 },
  { id: 'b', name: 'Dompet B', kind: 'ewallet', currency: 'IDR', openingBalance: 0 },
  { id: 'u', name: 'Bank U', kind: 'bank', currency: 'USD', openingBalance: 0 },
], entries: [
  entry('2026-06-03', 30_000, 'a'),
  entry('2026-06-10', 500_000, 'a', { type: 'income', category: 'Gaji' }),
  entry('2026-06-12', 12_000, 'b'),
  entry('2026-05-20', 7_000, 'a'),
  entry('2026-06-05', 15, 'u'),
] } });

type View = ReturnType<typeof useHistoryView>;
/** Renders the hook once on the server: state starts fresh, the memos run, effects do not. */
function viewOf(page: 'overview' | 'transactions', dashboardWalletId?: string, data = sample()): View {
  let view: View | undefined;
  function Probe() {
    view = useHistoryView({
      page, data, activeState: data.state, postingContext: createPostingDateIndex(data.metadata), currency: 'IDR', month: '2026-06',
      historyCurrency: 'IDR', historyMonth: '2026-06', readOnlyEntryIds: new Set(), dashboardWalletId, cashflowPeriod: 'month',
    });
    return null;
  }
  renderToStaticMarkup(<Probe />);
  if (!view) throw Error('hook did not run');
  return view;
}

describe('useHistoryView (MW-144a)', () => {
  it('starts Transaksi on the month and currency on screen, newest first, page 1', () => {
    const view = viewOf('transactions');
    expect(view.query).toBe('');
    expect(view.filter).toBe('all');
    expect(view.historyPeriod).toBe('month');
    expect(view.historySort).toBe('newest');
    expect(view.isReviewQueue).toBe(false);
    expect(view.allTransactions.map(row => row.date)).toEqual(['2026-06-12', '2026-06-10', '2026-06-03']);
    expect(view.historySlice.page).toBe(1);
    expect(view.historyFiltered).toBe(true);
    expect(view.historyTotals).toEqual({ inflow: 500_000n, outflow: 42_000n });
    expect(view.selectableIds).toHaveLength(3);
    expect(view.selection.ids.size).toBe(0);
  });

  it('gives Ringkasan the rows of its own wallet and no Transaksi totals', () => {
    const view = viewOf('overview', 'a');
    expect(view.activityWalletId).toBe('a');
    expect(view.allTransactions.map(row => row.walletId)).toEqual(['a', 'a']);
    expect(view.historyTotals).toBeUndefined();
    expect(view.selectableIds).toEqual([]);
  });
});

describe('App.tsx after MW-144a', () => {
  const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  it('reads the list state from useHistoryView instead of keeping its own', () => {
    expect(app).toContain('useHistoryView({');
    for (const name of ['setQuery', 'setFilter', 'setHistoryWallet', 'setHistoryPeriod', 'setHistoryCategory', 'setHistorySort', 'setHistoryPage', 'setSelectedEntryIds', 'setEntryToShow']) {
      expect(app, name).not.toMatch(new RegExp(`\\b${name}\\] = useState`));
    }
    expect(app).not.toContain('queryHistory(');
  });
});
