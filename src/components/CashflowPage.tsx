import type { ReactNode } from 'react';
import type { CashflowReport } from '../lib/cashflowReport';
import type { Currency } from '../lib/finance';
import HowCounted from './HowCounted';
import PlanHero, { PlanBar } from './PlanHero';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';

interface Before { label: string; partial?: boolean; income: number; expense: number }
interface Props {
  report?: CashflowReport; currency: Currency; period: 'month' | 'all'; caption: string;
  previous?: Before; lastYear?: Before;
  /** Shown in place of everything while the ledger has no entries at all. */
  startGuide?: ReactNode;
  matched: boolean; verdict: string;
  walletPick?: ReactNode; archived: ReactNode; warned: ReactNode; excluded: ReactNode; notes: ReactNode; exports: ReactNode;
}

/** MW-399: “Uang masuk dan keluar” in the new look: what is left, in and out as two bars, then the months before, the balance and the kinds. */
export default function CashflowPage({ report, currency, period, caption, previous, lastYear, startGuide, matched, verdict, walletPick, archived, warned, excluded, notes, exports }: Props) {
  const { hidden } = usePrivacyAmounts();
  const money = (value: number) => <PrivateAmount value={value} currency={currency} />;
  const shown = (value: number | null) => hidden || value === null ? undefined : value;
  const top = <>{walletPick && <div className="cashflow-controls">{walletPick}</div>}{archived}{warned}</>;
  if (startGuide || !report) return <div className="cashflow-page" data-testid="cashflow-page">{top}{startGuide}</div>;
  const { incomeTotal: income, categoryExpenseTotal: expense } = report, net = income - expense, most = Math.max(income, expense, 1);
  const flow = (label: string, value: number, id: string) => <li className={id === 'expense-total' ? 'is-out' : undefined}><span>{label}</span><strong data-testid={`cashflow-${id}`} data-amount={shown(value)}>{money(value)}</strong><PlanBar spent={value} limit={most} label={label} /></li>;
  const before = (title: string, row: Before, id: string) => <li className="today-row" data-testid={id} data-income={shown(row.income)} data-expense={shown(row.expense)}>
    <span className="today-row-name"><strong>{title}</strong><span>{row.label}</span></span>
    <span className="cashflow-before"><span>Masuk {money(row.income)}</span><span>Keluar {money(row.expense)}</span></span></li>;
  const step = (label: string, value: number | null, id: string, total = false) => <div className={total ? 'is-total' : undefined}><dt>{label}</dt><dd data-testid={`cashflow-${id}`} data-amount={shown(value)}>{value === null ? 'Belum tersedia' : money(value)}</dd></div>;
  const compared = previous && (previous.income !== 0 || previous.expense !== 0) ? previous : undefined;
  return <div className="cashflow-page" data-testid="cashflow-page">
    {top}
    <PlanHero label={net < 0 ? 'Kurang' : 'Sisa'} testId="cashflow-purpose-net" amount={net} value={money(Math.abs(net))} note={caption} />
    <ul className="flow-bars">{flow('Masuk', income, 'income-total')}{flow('Keluar', expense, 'expense-total')}</ul>
    {excluded && <p className="stat-foot">{excluded}</p>}
    <HowCounted><p>Hanya yang terkonfirmasi, tanpa pindah uang antar dompetmu. Catatan “Perlu dicek” belum ikut sampai ditinjau.</p></HowCounted>
    {(compared || lastYear) && <section className="today-section" aria-label="Dibandingkan"><h2>Dibandingkan</h2><ul className="today-rows">
      {compared && before('Bulan lalu', compared, 'purpose-previous')}
      {lastYear && before('Tahun lalu', lastYear, 'purpose-last-year')}
    </ul></section>}
    <section className="today-section" aria-label="Saldo" data-testid="cashflow-reconciliation" data-complete={report.isComplete}><h2>Saldo</h2>
      {!matched && <p className="notice warning" role="status" data-testid="cashflow-verdict">{verdict}</p>}
      <dl className="forecast-steps">
        {step(period === 'all' ? 'Saldo awal catatan' : 'Saldo awal bulan', report.openingBalance, 'opening')}
        {step('+ Uang masuk', report.inflow, 'inflow')}
        {step('− Uang keluar', report.outflow, 'outflow')}
        {(hidden || report.internalNet !== 0) && step('± Transfer antardompet', report.internalNet, 'internal-net')}
        {(hidden || report.adjustment !== 0) && step('± Penyesuaian saldo', report.adjustment, 'adjustment')}
        {step('Saldo akhir', report.closingBalance, 'closing', true)}
        {report.allRecordsBalance !== report.closingBalance && step('Saldo seluruh catatan', report.allRecordsBalance, 'all')}
      </dl>
      <HowCounted label="Cara membaca angka ini">{matched && <p data-testid="cashflow-verdict">{verdict}</p>}{notes}</HowCounted>
    </section>
    {report.breakdown.length > 0 && <section className="today-section" aria-label="Per jenis"><h2>Per jenis</h2><ul className="today-rows" data-testid="cashflow-breakdown">
      {report.breakdown.map(row => <li key={row.id} className="today-row"><span className="today-row-name"><strong>{row.label}</strong></span>
        <span className="cashflow-before">{(row.inflow !== 0 || !row.outflow) && <span>+ {money(row.inflow)}</span>}{row.outflow !== 0 && <span>− {money(row.outflow)}</span>}</span></li>)}
    </ul></section>}
    {exports}
  </div>;
}
