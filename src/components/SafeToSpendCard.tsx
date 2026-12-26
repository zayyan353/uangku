import { useMemo } from 'react';
import { currentCurrencyBalances, formatDate, type Currency } from '../lib/finance';
import { safeToSpend, type SafeToSpend } from '../lib/safeToSpend';
import type { SourceDocument } from '../lib/sourceModel';
import type { MonthlyRoutine } from '../lib/transactionTemplates';
import type { PostingContext } from '../lib/transferPostings';
import { useDebts } from '../hooks/useDebts';
import { useSavingsGoals } from '../hooks/useSavingsGoals';
import { useCreditCards } from '../hooks/useCreditCards';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import HowCounted from './HowCounted';
import PlanHero from './PlanHero';
import { useOwnPage } from '../hooks/useFold';

interface Props { demo: boolean; data: SourceDocument; currency: Currency; today: string; routines: readonly MonthlyRoutine[]; postings?: PostingContext }

/**
 * MW-179a "Aman dibelanjakan hari ini": one number for today, from money that is already there. Read-only;
 * nothing here records, marks or changes anything.
 */
export default function SafeToSpendCard(props: Props) {
  if (props.demo) return null;
  return <SafeToSpendBody {...props} />;
}

function SafeToSpendBody({ data, currency, today, routines, postings }: Props) {
  const debts = useDebts();
  const goals = useSavingsGoals();
  // MW-183b: a credit card is an ordinary wallet, so what it owes is already below zero in today's balance.
  const cards = useCreditCards().cards;
  const cardCount = cards.filter(card => data.state.wallets.some(wallet => wallet.id === card.walletId && wallet.currency === currency)).length;
  const result = useMemo(() => {
    try {
      const balance = currentCurrencyBalances(data.state, today, postings).get(currency) ?? null;
      return { value: safeToSpend({ balance, currency, today, routines, debts: debts.debts, goals: goals.goals }) };
    } catch (error) { return { error: error instanceof Error ? error.message : 'Angka aman dibelanjakan belum dapat dihitung.' }; }
  }, [data.state, today, postings, currency, routines, debts.debts, goals.goals]);
  return <section className="panel safe-spend" aria-labelledby="safe-spend-title" data-testid="safe-to-spend">
    <h2 className="stat-label" id="safe-spend-title">Aman dibelanjakan hari ini</h2>
    {result.value ? <SafeToSpendView value={result.value} currency={currency} today={today} debtsUnreadable={!!debts.error} goalsUnreadable={!!goals.error} cardCount={cardCount} />
      : <p className="notice warning" role="alert">{result.error}</p>}
  </section>;
}

function SafeToSpendView({ value, currency, today, debtsUnreadable, goalsUnreadable, cardCount = 0 }: { value: SafeToSpend; currency: Currency; today: string; debtsUnreadable: boolean; goalsUnreadable: boolean; cardCount?: number }) {
  const { hidden } = usePrivacyAmounts();
  const shown = (amount: number | null) => hidden || amount === null ? undefined : amount;
  const { balance, free, perDay, days, monthEnd, items } = value;
  const counts = { routine: 0, debt: 0, goal: 0 };
  const kindLabel = { routine: 'Rutin', debt: 'Cicilan', goal: 'Target' } as const;
  const short = free !== null && free < 0 ? -free : 0;
  // MW-396: on a page of its own the figure leads, the lines are short, and a line with nothing in it is left out.
  const own = useOwnPage();
  const line = (amount: number) => !own || amount > 0;
  return <div className="safe-spend-body">
    {own ? <PlanHero label={days === 1 ? 'Buat hari ini' : 'Per hari'} testId="safe-per-day" amount={perDay ?? undefined} note={days === 1 ? 'Hari terakhir bulan ini' : `${days} hari sampai ${formatDate(monthEnd)}, termasuk hari ini`}
      value={perDay === null ? 'Belum dapat dihitung' : <PrivateAmount value={perDay} currency={currency} />} />
    : <p className="forecast-total safe-spend-total" data-testid="safe-per-day" data-amount={shown(perDay)}>
      <span className="forecast-total-label">{days === 1 ? `Hari terakhir bulan ini · ${currency}` : `Per hari sampai ${formatDate(monthEnd)} · ${days} hari termasuk hari ini · ${currency}`}</span>
      <strong>{perDay === null ? 'Belum dapat dihitung' : <PrivateAmount value={perDay} currency={currency} />}</strong>
    </p>}
    <dl className="forecast-steps">
      <div><dt>{own ? 'Saldo hari ini' : `Saldo rekening dan e-wallet hari ini · ${formatDate(today)}`}</dt><dd data-testid="safe-balance" data-amount={shown(balance)}>{balance === null ? 'Belum dapat dipastikan' : <PrivateAmount value={balance} currency={currency} />}</dd></div>
      {line(value.routines) && <div><dt>{own ? '− Rutin belum dicatat' : '− Rutin bulan ini yang belum dicatat'}</dt><dd data-testid="safe-routines" data-amount={shown(value.routines)}><PrivateAmount value={value.routines} currency={currency} /></dd></div>}
      {line(value.installments) && <div><dt>{own ? '− Cicilan belum dibayar' : '− Cicilan yang belum dibayar sampai akhir bulan'}</dt><dd data-testid="safe-installments" data-amount={shown(value.installments)}><PrivateAmount value={value.installments} currency={currency} /></dd></div>}
      {value.marked > 0 && <div><dt>{own ? '− Punya target tabungan' : '− Sudah ditandai untuk target tabungan'}</dt><dd data-testid="safe-marked" data-amount={shown(value.marked)}><PrivateAmount value={value.marked} currency={currency} /></dd></div>}
      {value.goals > 0 && <div><dt>{own ? '− Setoran target bulan ini' : '− Setoran target bulan ini yang belum ditandai'}</dt><dd data-testid="safe-goals" data-amount={shown(value.goals)}><PrivateAmount value={value.goals} currency={currency} /></dd></div>}
      <div className={own ? 'is-total' : undefined}><dt>{own ? 'Sisa bebas' : `Sisa bebas sampai ${formatDate(monthEnd)}`}</dt><dd data-testid="safe-free" data-amount={shown(free)}>{free === null ? 'Belum dapat dihitung' : <PrivateAmount value={free} currency={currency} />}</dd></div>
    </dl>
    {balance === null && <p className="notice warning" role="status">Saldo hari ini belum dapat dipastikan, jadi angkanya belum bisa dihitung. Lihat “Saldo per mata uang” untuk penyebabnya.</p>}
    {short > 0 && <p className="notice warning" role="status" data-testid="safe-short">Saldo hari ini kurang <PrivateAmount value={short} currency={currency} /> untuk yang disisihkan bulan ini, jadi belum ada yang aman dibelanjakan.</p>}
    {items.length > 0 && <details className="safe-spend-details">
      <summary>Yang disisihkan · {items.length}</summary>
      <ul className="routine-list" data-testid="safe-items">{items.map(item => {
        counts[item.kind] += 1;
        const name = hidden ? `${kindLabel[item.kind]} ${counts[item.kind]}` : item.installment ? `${item.name} · cicilan ke-${item.installment}` : item.name;
        return <li key={item.id} data-kind={item.kind} data-overdue={item.overdue}>
          <span className="routine-name"><strong>{name}</strong><span>{item.kind === 'goal' ? `Setoran target · sampai ${formatDate(item.dueOn)}` : `${kindLabel[item.kind]} · jatuh tempo ${formatDate(item.dueOn)}`}</span></span>
          {item.overdue && <span className="badge unreviewed">Terlambat</span>}
          <span className="safe-spend-amount" data-amount={shown(item.amount)}><PrivateAmount value={item.amount} currency={currency} /></span>
        </li>;
      })}</ul>
    </details>}
    {value.withoutAmount > 0 && <p className="field-help" data-testid="safe-without-amount">{value.withoutAmount} rutin belum punya nominal tetap, jadi tidak ikut disisihkan.</p>}
    {debtsUnreadable && <p className="field-help">Daftar utang tersimpan tidak dapat dibaca, jadi cicilannya tidak ikut disisihkan.</p>}
    {goalsUnreadable && <p className="field-help">Target tabungan tersimpan tidak dapat dibaca, jadi setorannya tidak ikut disisihkan.</p>}
    {cardCount > 0 && <p className="field-help" data-testid="safe-credit-cards">Utang {cardCount === 1 ? 'kartu kredit' : `${cardCount} kartu kredit`} {currency} sudah mengurangi saldo di atas, jadi tagihannya tidak disisihkan lagi. Jatuh temponya ada di “Akan datang”.</p>}
    <HowCounted note="Perkiraan kasar. Pemasukan yang belum masuk tidak dihitung."><p className="field-help safe-spend-caption">Perkiraan kasar: saldo rekening dan e-wallet {currency} hari ini (tanpa cash), dikurangi pengeluaran di “Rutin bulan ini” yang belum dicatat dan cicilan di “Utang dan cicilan” yang belum ditandai dibayar sampai akhir bulan, juga uang yang sudah ditandai untuk “Target tabungan” dan setoran target bulan ini yang belum ditandai, lalu dibagi sisa hari. Pemasukan yang belum masuk tidak dihitung. Tagihan yang dicatat tanpa lewat “Catat” di rutin dianggap belum dibayar sampai ditandai “Sudah dicatat”.</p></HowCounted>
  </div>;
}
