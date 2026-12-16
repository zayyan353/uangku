import { useMemo } from 'react';
import type { Currency } from '../lib/finance';
import type { SourceDocument } from '../lib/sourceModel';
import type { TransactionTemplate } from '../lib/transactionTemplates';
import type { PostingContext } from '../lib/transferPostings';
import { dueLabel, UPCOMING_DAYS, upcomingItems } from '../lib/upcoming';
import { useCreditCards } from '../hooks/useCreditCards';
import { useDebts } from '../hooks/useDebts';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';

interface Props { demo: boolean; data: SourceDocument; currency: Currency; today: string; templates: readonly TransactionTemplate[]; postings?: PostingContext }

const KIND_LABEL = { routine: 'Rutin', installment: 'Cicilan', card: 'Kartu kredit' } as const;

/** MW-194a "Akan datang": a strip of bills and installments due in the next two weeks. Read-only. */
export default function UpcomingStrip(props: Props) {
  if (props.demo) return null;
  return <UpcomingBody {...props} />;
}

function UpcomingBody({ data, currency, today, templates, postings }: Props) {
  const { hidden } = usePrivacyAmounts();
  const debts = useDebts();
  const cards = useCreditCards();
  const result = useMemo(() => {
    try { return { items: upcomingItems({ today, currency, state: data.state, templates, debts: debts.debts, cards: cards.cards, postings }) }; }
    catch (error) { return { error: error instanceof Error ? error.message : 'Daftar yang akan datang belum dapat dibuat.' }; }
  }, [today, currency, data.state, templates, debts.debts, cards.cards, postings]);
  const items = result.items ?? [];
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
      </li>)}</ul>}
    {(debts.error || cards.error) && <p className="field-help">{debts.error ? 'Daftar utang tersimpan tidak dapat dibaca, jadi cicilannya tidak ikut.' : 'Pengaturan kartu kredit tersimpan tidak dapat dibaca, jadi tagihannya tidak ikut.'}</p>}
  </section>;
}
