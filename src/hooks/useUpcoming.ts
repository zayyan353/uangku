import { useMemo, useState } from 'react';
import type { Currency } from '../lib/finance';
import type { SourceDocument } from '../lib/sourceModel';
import type { TransactionTemplate } from '../lib/transactionTemplates';
import type { PostingContext } from '../lib/transferPostings';
import { markInstallment } from '../lib/debts';
import { upcomingItems } from '../lib/upcoming';
import { useCreditCards } from './useCreditCards';
import { useCardInstallments } from './useCardInstallments';
import { useDebts } from './useDebts';

export interface UpcomingSource { data: SourceDocument; currency: Currency; today: string; templates: readonly TransactionTemplate[]; postings?: PostingContext }

/** The bills and installments due in the next two weeks, and counting an installment as paid (MW-194, MW-367). */
export function useUpcoming({ data, currency, today, templates, postings }: UpcomingSource) {
  const debts = useDebts();
  const cards = useCreditCards();
  const installments = useCardInstallments();
  const result = useMemo(() => {
    try { return { items: upcomingItems({ today, currency, state: data.state, templates, debts: debts.debts, cards: cards.cards, plans: installments.plans, postings }) }; }
    catch (error) { return { error: error instanceof Error ? error.message : 'Daftar yang akan datang belum dapat dibuat.' }; }
  }, [today, currency, data.state, templates, debts.debts, cards.cards, installments.plans, postings]);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean; debtId?: string } | null>(null);
  async function count(debtId: string, change: 1 | -1, after: typeof message) {
    if (pending) return;
    setPending(true);
    try {
      await debts.save(markInstallment(debts.debts, debtId, change));
      setMessage(after);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Daftar utang belum tersimpan.', ok: false });
    } finally { setPending(false); }
  }
  const markPaid = (debtId: string, done: string) => count(debtId, 1, { text: done, ok: true, debtId });
  /** Takes back the installment that `message` is about. */
  const undoPaid = (debtId: string) => count(debtId, -1, null);
  const missing = debts.error ? 'Daftar utang tersimpan tidak dapat dibaca, jadi cicilannya tidak ikut.'
    : cards.error ? 'Pengaturan kartu kredit tersimpan tidak dapat dibaca, jadi tagihannya tidak ikut.' : '';
  return { items: result.items ?? [], error: result.error, missing, message, markPaid, undoPaid, locked: pending || !!debts.error };
}
