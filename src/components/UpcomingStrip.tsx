import { useMemo, useState } from 'react';
import type { Currency } from '../lib/finance';
import type { SourceDocument } from '../lib/sourceModel';
import type { TransactionTemplate } from '../lib/transactionTemplates';
import type { PostingContext } from '../lib/transferPostings';
import { markInstallment } from '../lib/debts';
import { dueLabel, UPCOMING_DAYS, upcomingItems } from '../lib/upcoming';
import { useCreditCards } from '../hooks/useCreditCards';
import { useCardInstallments } from '../hooks/useCardInstallments';
import { useDebts } from '../hooks/useDebts';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';

interface Props {
  demo: boolean; data: SourceDocument; currency: Currency; today: string; templates: readonly TransactionTemplate[]; postings?: PostingContext;
  /** MW-194b: opens the filled form for a routine; nothing is recorded until it is saved. */
  onRecord?: (template: TransactionTemplate) => void;
}

const KIND_LABEL = { routine: 'Rutin', installment: 'Cicilan', card: 'Kartu kredit' } as const;

/**
 * MW-194a "Akan datang": a strip of bills and installments due in the next two weeks. MW-194b: a routine of this month
 * has "Catat", which opens the filled form, and the next installment has "Sudah bayar", which only counts it in the
 * debt list, as on the debt card.
 */
export default function UpcomingStrip(props: Props) {
  if (props.demo) return null;
  return <UpcomingBody {...props} />;
}

function UpcomingBody({ data, currency, today, templates, postings, onRecord }: Props) {
  const { hidden } = usePrivacyAmounts();
  const debts = useDebts();
  const cards = useCreditCards();
  const installments = useCardInstallments();
  const result = useMemo(() => {
    try { return { items: upcomingItems({ today, currency, state: data.state, templates, debts: debts.debts, cards: cards.cards, plans: installments.plans, postings }) }; }
    catch (error) { return { error: error instanceof Error ? error.message : 'Daftar yang akan datang belum dapat dibuat.' }; }
  }, [today, currency, data.state, templates, debts.debts, cards.cards, installments.plans, postings]);
  const items = result.items ?? [];
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  async function markPaid(debtId: string, done: string) {
    if (pending) return;
    setPending(true);
    try {
      await debts.save(markInstallment(debts.debts, debtId, 1));
      setMessage({ text: done, ok: true });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Daftar utang belum tersimpan.', ok: false });
    } finally { setPending(false); }
  }
  return <section className="panel upcoming-strip" aria-labelledby="upcoming-title" data-testid="upcoming">
    <h2 className="stat-label" id="upcoming-title">Akan datang · {UPCOMING_DAYS} hari ke depan</h2>
    {result.error && <p className="notice warning" role="alert">{result.error}</p>}
    {!result.error && !items.length && <p className="stat-foot" data-testid="upcoming-empty">Tidak ada tagihan, cicilan, atau rutin {currency} yang jatuh tempo dalam {UPCOMING_DAYS} hari ke depan.</p>}
    {items.length > 0 && <ul className="upcoming-list" aria-label={`${items.length} tagihan dan cicilan`}>{items.map((item, index) =>
      <li key={item.key} className={item.overdue ? 'upcoming-item overdue' : 'upcoming-item'} data-testid="upcoming-item" data-kind={item.kind} data-due={item.dueOn}>
        <span className="upcoming-when">{item.overdue ? `Terlambat · ${dueLabel(item.dueOn, today)}` : dueLabel(item.dueOn, today)}</span>
        <strong className="upcoming-name">{hidden ? `${KIND_LABEL[item.kind]} ${index + 1}` : item.name}</strong>
        <span className="upcoming-amount" data-amount={hidden || item.amount === null ? undefined : item.amount}>{item.amount === null ? 'Nominal berubah' : <PrivateAmount value={item.amount} currency={currency} />}</span>
        <span className="upcoming-kind">{KIND_LABEL[item.kind]}</span>
        {(() => {
          const label = hidden ? `${KIND_LABEL[item.kind]} ${index + 1}` : item.name;
          const template = item.templateId && onRecord ? templates.find(row => row.id === item.templateId) : undefined;
          if (template) return <button type="button" className="button secondary small upcoming-action" aria-label={`Catat ${label}`} onClick={() => onRecord?.(template)}>Catat</button>;
          if (item.debtId) return <button type="button" className="button secondary small upcoming-action" disabled={pending || !!debts.error} aria-label={`Sudah bayar ${label}`}
            onClick={() => void markPaid(item.debtId!, `${label} ditandai sudah dibayar. Transaksinya tetap dicatat sendiri.`)}>Sudah bayar</button>;
          return null;
        })()}
      </li>)}</ul>}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="upcoming-message">{message.text}</p>}
    {(debts.error || cards.error) && <p className="field-help">{debts.error ? 'Daftar utang tersimpan tidak dapat dibaca, jadi cicilannya tidak ikut.' : 'Pengaturan kartu kredit tersimpan tidak dapat dibaca, jadi tagihannya tidak ikut.'}</p>}
  </section>;
}
