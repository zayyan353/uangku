import { describe, expect, it } from 'vitest';
import type { Debt } from './debts';
import { dueCalendarText, dueEvents } from './dueCalendar';
import { formatMoney, type Wallet } from './finance';

// Sample data only.
const debt: Debt = { id: 'd1', name: 'Paylater contoh', currency: 'IDR', installment: 50_000_000, total: 6, paid: 2, dueDay: 31, firstMonth: '2026-10' };
const wallets = [{ id: 'card', name: 'Kartu contoh', currency: 'IDR', kind: 'bank', openingBalance: 0 }] as Wallet[];

describe('MW-216a due dates to the calendar', () => {
  it('lists unpaid installments from today and twelve card due dates, sorted', () => {
    const events = dueEvents([debt], [{ walletId: 'card', statementDay: 15, dueDay: 5 }], wallets, '2026-12-20', true);
    const installments = events.filter(event => event.uid.startsWith('debt-'));
    // Installments 3 and 4 fall on 31 Dec and 31 Jan; 5 on the last day of February.
    expect(installments.map(event => event.date)).toEqual(['2026-12-31', '2027-01-31', '2027-02-28', '2027-03-31']);
    expect(installments[0]).toMatchObject({ title: 'Cicilan Paylater contoh (3/6)', detail: `Bayar ${formatMoney(50_000_000, 'IDR')}. Dicatat di Uangku.` });
    const card = events.filter(event => event.uid.startsWith('card-'));
    expect(card).toHaveLength(12);
    expect(card[0]).toMatchObject({ date: '2027-01-05', title: 'Jatuh tempo Kartu contoh' });
    expect(events.map(event => event.date)).toEqual([...events.map(event => event.date)].sort());
    expect(dueEvents([debt], [], wallets, '2026-12-20', false)[0].detail).toBe('Dicatat di Uangku.');
  });

  it('writes an iCalendar file with all-day events, reminders, escaping and folded lines', () => {
    const text = dueCalendarText([{ uid: 'debt-d1-3', date: '2026-12-31', title: 'Cicilan A, B; C', detail: `Catatan ${'panjang '.repeat(12)}` }], '2026-12-20');
    expect(text.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
    expect(text.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(text).toContain('DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101\r\n');
    expect(text).toContain(String.raw`SUMMARY:Cicilan A\, B\; C` + '\r\n');
    expect(text).toContain('UID:debt-d1-3@uangku\r\nDTSTAMP:20261220T000000Z\r\n');
    expect(text).toContain('TRIGGER:-PT15H');
    for (const line of text.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(text).toMatch(/\r\n /);
  });
});
