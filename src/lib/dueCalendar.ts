import type { CreditCardSetting } from './creditCards';
import { installmentDueOn, type Debt } from './debts';
import { formatMoney, isValidDate, type Wallet } from './finance';

/**
 * MW-216a: the coming due dates of the installments and the credit cards as one iCalendar file (RFC 5545), so the
 * owner can open it on an iPhone and add every date to the Calendar app at once. Nothing is stored or sent: the
 * file is built on the device when asked for and downloaded like a backup.
 */
export interface DueEvent { uid: string; date: string; title: string; detail: string }

const CARD_MONTHS = 12;

/**
 * Every unpaid installment due today or later, and each card's due date for the next 12 months, sorted by date.
 * Amounts are left out when `withAmounts` is false, for example while the amounts are hidden on screen.
 */
export function dueEvents(debts: readonly Debt[], cards: readonly CreditCardSetting[], wallets: readonly Wallet[], today: string, withAmounts: boolean): DueEvent[] {
  if (!isValidDate(today)) throw new RangeError('Tanggal hari ini tidak valid.');
  const events: DueEvent[] = [];
  for (const debt of debts) {
    for (let index = debt.paid; index < debt.total; index++) {
      const date = installmentDueOn(debt, index);
      if (date < today) continue;
      events.push({
        uid: `debt-${debt.id}-${index + 1}`,
        date,
        title: `Cicilan ${debt.name} (${index + 1}/${debt.total})`,
        detail: withAmounts ? `Bayar ${formatMoney(debt.installment, debt.currency)}. Dicatat di Uangku.` : 'Dicatat di Uangku.',
      });
    }
  }
  const month = today.slice(0, 7);
  for (const card of cards) {
    const name = wallets.find(wallet => wallet.id === card.walletId)?.name ?? 'kartu kredit';
    const dates = Array.from({ length: CARD_MONTHS + 1 }, (_, index) => installmentDueOn({ dueDay: card.dueDay, firstMonth: month }, index))
      .filter(date => date >= today).slice(0, CARD_MONTHS);
    for (const date of dates) {
      events.push({ uid: `card-${card.walletId}-${date}`, date, title: `Jatuh tempo ${name}`, detail: 'Tagihan kartu kredit. Lihat jumlahnya di Uangku.' });
    }
  }
  return events.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, 'id-ID'));
}

/** Text value escaping of RFC 5545 section 3.3.11. */
const escapeText = (text: string) => text.replace(/[\;,]/g, match => `\\${match}`).replace(/\r?\n/g, '\\n');

/** Folds a content line to 75 octets, continuing with a space, without splitting a character. */
function fold(line: string): string[] {
  const encoder = new TextEncoder();
  const lines: string[] = [];
  let current = '', size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    const limit = lines.length ? 74 : 75;
    if (size + bytes > limit) { lines.push(current); current = ''; size = 0; }
    current += char; size += bytes;
  }
  lines.push(current);
  return lines.map((part, index) => index ? ` ${part}` : part);
}

const compact = (date: string) => date.replaceAll('-', '');
const nextDay = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/**
 * One all-day event per date, each with a reminder at 09.00 the day before. The UIDs stay the same between
 * downloads, so a calendar that matches them can update an event instead of adding it twice.
 */
export function dueCalendarText(events: readonly DueEvent[], today: string): string {
  const stamp = `${compact(today)}T000000Z`;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Uangku//Jatuh tempo//ID', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Jatuh tempo Uangku'];
  for (const event of events) {
    lines.push('BEGIN:VEVENT', `UID:${event.uid}@uangku`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(event.date)}`, `DTEND;VALUE=DATE:${compact(nextDay(event.date))}`,
      `SUMMARY:${escapeText(event.title)}`, `DESCRIPTION:${escapeText(event.detail)}`, 'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escapeText(event.title)}`, 'TRIGGER:-PT15H', 'END:VALARM', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return `${lines.flatMap(fold).join('\r\n')}\r\n`;
}
