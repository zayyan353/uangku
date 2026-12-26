import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { RecurringOverviewRow } from '../lib/recurringOverview';
import type { State } from '../lib/finance';
import RecurringRows from './RecurringRows';

vi.mock('./PrivacyAmounts', () => ({
  usePrivacyAmounts: () => ({ hidden: false }),
  PrivateAmount: ({ value }: { value: number }) => <span>{value}</span>,
}));

const row = (merchant: string, amount: number, more: Partial<RecurringOverviewRow> = {}, type: 'income' | 'expense' = 'expense'): RecurringOverviewRow => ({
  pattern: { walletId: 'w', type, merchant, cadence: 'monthly', amount, amountExact: true, dateExact: true, nextDate: '2026-12-09', lastDate: '2026-11-09', occurrences: 4, entryIds: [`${merchant}-1`] },
  walletName: 'Rekening', status: 'awaited', late: false, ...(type === 'expense' ? { yearly: amount * 12 } : {}), ...more,
});
const page = (rows: RecurringOverviewRow[], marks: { walletId: string; merchant: string }[] = []) => renderToStaticMarkup(<RecurringRows currency="TRY" rows={rows}
  marking={{ marks, onMark: () => {} }} entries={[{ id: 'internet-1', category: 'Internet & pulsa' }] as unknown as State['entries']} />);

describe('MW-396 Tagihan rutin in the new look', () => {
  it('adds the bills of a year up in one figure and leaves income out of it', () => {
    const html = page([row('internet', 330_00), row('musik', 60_00), row('gaji', 26_500_00, {}, 'income')]);
    expect(html).toContain(`data-testid="recurring-yearly-total" data-amount="${(330_00 + 60_00) * 12}"`);
    expect(html).toContain('2 tagihan');
    expect(html.indexOf('>Pengeluaran<')).toBeLessThan(html.indexOf('>Pemasukan<'));
    // Only a bill can be a subscription.
    expect(html.match(/type="checkbox"/g)).toHaveLength(2);
  });

  it('says in one line whether a bill has come, is late or got dearer', () => {
    const html = page([row('internet', 330_00, { late: true }), row('musik', 60_00, { status: 'arrived', rise: { from: 50_00, to: 60_00, date: '2026-11-09' } })]);
    expect(html).toMatch(/Telat, biasanya 9 Des 2026/);
    expect(html).toMatch(/Tercatat 9 Nov 2026(<!-- -->)?, harga naik/);
  });

  it('says what the subscriptions cost once one is marked', () => {
    expect(page([row('internet', 330_00), row('musik', 60_00)], [{ walletId: 'w', merchant: 'musik' }])).toContain(`data-testid="recurring-subscriptions" data-amount="${60_00 * 12}"`);
  });

  it('says when patterns appear while there are none', () => {
    expect(page([])).toContain('Muncul sendiri sesudah tiga kali');
  });
});
