import { dateLocale } from './language';
import type { CreditCardSetting } from './creditCards';
import { cardCycle, type CardInstallment } from './cardInstallments';
import { installmentDueOn, type Debt } from './debts';
import { isValidDate, type Currency, type State } from './finance';
import type { TransactionTemplate } from './transactionTemplates';
import type { PostingContext } from './transferPostings';

export const UPCOMING_DAYS = 14;

export interface UpcomingItem {
  kind: 'routine' | 'installment' | 'card';
  /** Stable key for the list. */
  key: string;
  name: string;
  dueOn: string;
  /** Minor units; null when the routine's amount varies. */
  amount: number | null;
  /** The due date has passed and it is still unpaid or unrecorded. */
  overdue: boolean;
  /** MW-194b: the template behind a routine of this month, which the strip can open as a filled form. */
  templateId?: string;
  /** MW-194b: the debt behind the next unpaid installment, which the strip can mark paid. */
  debtId?: string;
}

const dayNumber = (date: string) => Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / 86_400_000;

/** `date` plus `days` whole days, as YYYY-MM-DD. */
export function addDays(date: string, days: number): string {
  return new Date((dayNumber(date) + days) * 86_400_000).toISOString().slice(0, 10);
}

function dueInMonth(month: string, day: number): string {
  const last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  return `${month}-${String(Math.min(day, last)).padStart(2, '0')}`;
}

function nextMonth(month: string): string {
  const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7));
  return `${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, '0')}`;
}

/**
 * MW-194a "Akan datang": the bills and installments of one currency due from today up to `days` days ahead, plus
 * any that are already late, earliest first. Monthly routines that move money out (expense or transfer templates
 * with a due day) count until recorded for that month; installments count until marked paid; a credit card counts
 * while part of its printed bill is unpaid. Read-only: nothing here records or marks anything. A credit card whose
 * cycle cannot be worked out is left out.
 */
export function upcomingItems({ today, currency, state, templates, debts, cards, plans = [], postings, days = UPCOMING_DAYS }: {
  today: string; currency: Currency; state: State; templates: readonly TransactionTemplate[]; debts: readonly Debt[];
  cards: readonly CreditCardSetting[]; plans?: readonly CardInstallment[]; postings?: PostingContext; days?: number;
}): UpcomingItem[] {
  if (!isValidDate(today)) throw new Error('Tanggal hari ini tidak valid.');
  const end = addDays(today, days);
  const month = today.slice(0, 7);
  const items: UpcomingItem[] = [];
  for (const template of templates) {
    if (template.dueDay === undefined || template.type === 'income' || template.currency !== currency) continue;
    for (const target of [month, nextMonth(month)]) {
      const dueOn = dueInMonth(target, template.dueDay);
      // MW-323: nothing is due after a routine's last month.
      if (template.endMonth !== undefined && target > template.endMonth) continue;
      const recorded = template.lastRecordedOn !== undefined && template.lastRecordedOn >= `${target}-01`;
      if (recorded || dueOn > end || (target !== month && dueOn < today)) continue;
      items.push({ kind: 'routine', key: `routine:${template.id}:${target}`, name: template.name, dueOn, amount: template.amount ?? null, overdue: dueOn < today,
        // Recording now counts for this month only, so next month's routine gets no button yet.
        ...(target === month ? { templateId: template.id } : {}) });
    }
  }
  for (const debt of debts) {
    if (debt.currency !== currency) continue;
    for (let index = debt.paid; index < debt.total; index += 1) {
      const dueOn = installmentDueOn(debt, index);
      if (dueOn > end) break;
      items.push({ kind: 'installment', key: `installment:${debt.id}:${index}`, name: `${debt.name} · cicilan ke-${index + 1}`, dueOn, amount: debt.installment, overdue: dueOn < today,
        // Installments are paid in order, so only the next one can be marked.
        ...(index === debt.paid ? { debtId: debt.id } : {}) });
    }
  }
  for (const card of cards) {
    const wallet = state.wallets.find(item => item.id === card.walletId);
    if (!wallet || wallet.currency !== currency) continue;
    try {
      const cycle = cardCycle(state, card, plans, today, postings);
      if (cycle.due > 0 && cycle.dueOn <= end) {
        items.push({ kind: 'card', key: `card:${card.walletId}:${cycle.statementOn}`, name: `Tagihan ${wallet.name}`, dueOn: cycle.dueOn, amount: cycle.due, overdue: cycle.dueOn < today });
      }
    } catch { /* A cycle that cannot be worked out is shown on the credit card list itself. */ }
  }
  // `sort` is stable, so items of one day keep the order above.
  return items.sort((a, b) => a.dueOn < b.dueOn ? -1 : a.dueOn > b.dueOn ? 1 : 0);
}

/** "Hari ini", "Besok", "Lusa", how many days ago, or the weekday and date, for one chip. */
export function dueLabel(dueOn: string, today: string): string {
  const gap = dayNumber(dueOn) - dayNumber(today);
  if (gap < 0) return gap === -1 ? 'Kemarin' : `${-gap} hari lalu`;
  if (gap === 0) return 'Hari ini';
  if (gap === 1) return 'Besok';
  if (gap === 2) return 'Lusa';
  return new Intl.DateTimeFormat(dateLocale(), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${dueOn}T12:00:00Z`));
}
