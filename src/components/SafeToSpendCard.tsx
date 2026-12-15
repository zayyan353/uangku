import { useMemo } from 'react';
import { currentCurrencyBalances, formatDate, type Currency } from '../lib/finance';
import { safeToSpend, type SafeToSpend } from '../lib/safeToSpend';
import type { SourceDocument } from '../lib/sourceModel';
import type { MonthlyRoutine } from '../lib/transactionTemplates';
import type { PostingContext } from '../lib/transferPostings';
import { useDebts } from '../hooks/useDebts';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';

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
  const result = useMemo(() => {
    try {
      const balance = currentCurrencyBalances(data.state, today, postings).get(currency) ?? null;
      return { value: safeToSpend({ balance, currency, today, routines, debts: debts.debts }) };
    } catch (error) { return { error: error instanceof Error ? error.message : 'Angka aman dibelanjakan belum dapat dihitung.' }; }
  }, [data.state, today, postings, currency, routines, debts.debts]);
  return <section className="panel safe-spend" aria-labelledby="safe-spend-title" data-testid="safe-to-spend">
    <h2 className="stat-label" id="safe-spend-title">Aman dibelanjakan hari ini</h2>
    {result.value ? <SafeToSpendView value={result.value} currency={currency} today={today} debtsUnreadable={!!debts.error} />
      : <p className="notice warning" role="alert">{result.error}</p>}
  </section>;
}

function SafeToSpendView({ value, currency, today, debtsUnreadable }: { value: SafeToSpend; currency: Currency; today: string; debtsUnreadable: boolean }) {
  const { hidden } = usePrivacyAmounts();
  const shown = (amount: number | null) => hidden || amount === null ? undefined : amount;
  const { balance, free, perDay, days, monthEnd, items } = value;
  const counts = { routine: 0, debt: 0 };
  const short = free !== null && free < 0 ? -free : 0;
  return <div className="safe-spend-body">
    <p className="forecast-total safe-spend-total" data-testid="safe-per-day" data-amount={shown(perDay)}>
      <span className="forecast-total-label">{days === 1 ? `Hari terakhir bulan ini · ${currency}` : `Per hari sampai ${formatDate(monthEnd)} · ${days} hari termasuk hari ini · ${currency}`}</span>
      <strong>{perDay === null ? 'Belum dapat dihitung' : <PrivateAmount value={perDay} currency={currency} />}</strong>
    </p>
    <dl className="forecast-steps">
      <div><dt>Saldo rekening dan e-wallet hari ini · {formatDate(today)}</dt><dd data-testid="safe-balance" data-amount={shown(balance)}>{balance === null ? 'Belum dapat dipastikan' : <PrivateAmount value={balance} currency={currency} />}</dd></div>
      <div><dt>− Rutin bulan ini yang belum dicatat</dt><dd data-testid="safe-routines" data-amount={shown(value.routines)}><PrivateAmount value={value.routines} currency={currency} /></dd></div>
      <div><dt>− Cicilan yang belum dibayar sampai akhir bulan</dt><dd data-testid="safe-installments" data-amount={shown(value.installments)}><PrivateAmount value={value.installments} currency={currency} /></dd></div>
      <div><dt>Sisa bebas sampai {formatDate(monthEnd)}</dt><dd data-testid="safe-free" data-amount={shown(free)}>{free === null ? 'Belum dapat dihitung' : <PrivateAmount value={free} currency={currency} />}</dd></div>
    </dl>
    {balance === null && <p className="notice warning" role="status">Saldo hari ini belum dapat dipastikan, jadi angkanya belum bisa dihitung. Lihat “Saldo per mata uang” untuk penyebabnya.</p>}
    {short > 0 && <p className="notice warning" role="status" data-testid="safe-short">Saldo hari ini kurang <PrivateAmount value={short} currency={currency} /> untuk rutin dan cicilan bulan ini, jadi belum ada yang aman dibelanjakan.</p>}
    {items.length > 0 && <details className="safe-spend-details">
      <summary>Yang disisihkan · {items.length}</summary>
      <ul className="routine-list" data-testid="safe-items">{items.map(item => {
        counts[item.kind] += 1;
        const name = hidden ? `${item.kind === 'routine' ? 'Rutin' : 'Cicilan'} ${counts[item.kind]}` : item.installment ? `${item.name} · cicilan ke-${item.installment}` : item.name;
        return <li key={item.id} data-kind={item.kind} data-overdue={item.overdue}>
          <span className="routine-name"><strong>{name}</strong><span>{item.kind === 'routine' ? 'Rutin' : 'Cicilan'} · jatuh tempo {formatDate(item.dueOn)}</span></span>
          {item.overdue && <span className="badge unreviewed">Terlambat</span>}
          <span className="safe-spend-amount" data-amount={shown(item.amount)}><PrivateAmount value={item.amount} currency={currency} /></span>
        </li>;
      })}</ul>
    </details>}
    {value.withoutAmount > 0 && <p className="field-help" data-testid="safe-without-amount">{value.withoutAmount} rutin belum punya nominal tetap, jadi tidak ikut disisihkan.</p>}
    {debtsUnreadable && <p className="field-help">Daftar utang tersimpan tidak dapat dibaca, jadi cicilannya tidak ikut disisihkan.</p>}
    <p className="field-help safe-spend-caption">Perkiraan kasar: saldo rekening dan e-wallet {currency} hari ini (tanpa cash), dikurangi pengeluaran di “Rutin bulan ini” yang belum dicatat dan cicilan di “Utang dan cicilan” yang belum ditandai dibayar sampai akhir bulan, lalu dibagi sisa hari. Pemasukan yang belum masuk tidak dihitung. Tagihan yang dicatat tanpa lewat “Catat” di rutin tetap dianggap belum dibayar.</p>
  </div>;
}
