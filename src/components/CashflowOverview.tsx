import { ArrowDownLeft, ArrowUpRight, ChevronDown, Wallet as WalletIcon } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useOwnPage } from '../hooks/useFold';
import { formatDate, formatMoney, type Currency, type Wallet } from '../lib/finance';
import { monthLabel, spendingChangeText } from '../lib/historyView';
import type { CashflowReport } from '../lib/cashflowReport';
import { maskedMoney, PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import SankeyExport from './SankeyExport';
import CashflowPage from './CashflowPage';

interface Props {
  report?: CashflowReport;
  error?: string;
  currency: Currency;
  month: string;
  period: 'month' | 'all';
  walletId: string;
  wallets: Wallet[];
  archivedWalletIds?: ReadonlySet<string>;
  onWalletChange: (walletId: string) => void;
  balanceCard: ReactNode;
  /** Shown in place of the two calculation panels while the ledger has no entries at all. */
  startGuide?: ReactNode;
  /** Last month's full totals for the same scope; absent when that month has no flow. */
  previous?: { label: string; partial?: boolean; inflow: number; outflow: number; income: number; expense: number };
  /** MW-223a: confirmed income and spending in the same month a year earlier. */
  lastYear?: { label: string; partial: boolean; income: number; expense: number };
  /** Phone layout: the month field sits with scope and period, and banners follow the cards. */
  monthControl?: ReactNode;
  afterCards?: ReactNode;
  /** More monthly export actions, shown beside the SankeyMATIC button. */
  exportActions?: ReactNode;
}

const phoneLayout = '(max-width: 760px)';
export function useMobileOverview() {
  return useMediaQuery(phoneLayout);
}

type Folds = { reconciliation?: boolean; breakdown?: boolean };
/** The last open/closed choice, kept while the app stays open so it survives a visit to another page. */
let rememberedFolds: Folds = {};

/** Panel header that folds its body; on phones the body starts folded. */
export function FoldHeader({ title, description, summary, open, controls, onToggle, mark = 'cashflow' }: { title: string; description: string; summary?: string; open: boolean; controls: string; onToggle: () => void;
  /** Which group of folding panels this header belongs to; the cashflow pair is addressed together by tests. */
  mark?: 'cashflow' | 'category' | 'calendar' | 'trend' | 'recurring' | 'forecast' | 'merchants' | 'icons' }) {
  // MW-391: on a page of its own the card is what the page is about, so its title would be there twice and there is nothing to fold.
  const ownPage = useOwnPage();
  if (ownPage) return null;
  return <h2 className="fold-header"><button type="button" className="fold-toggle" aria-expanded={open} aria-controls={controls} {...({ [`data-${mark}-fold`]: true })} onClick={onToggle}><span className="fold-text"><span className="fold-title">{title}</span><span className="fold-desc">{open || !summary ? description : summary}</span></span><ChevronDown className="fold-chevron" size={18} aria-hidden="true" /></button></h2>;
}

function periodCaption(report: CashflowReport | undefined, month: string, period: Props['period']) {
  if (!report) return 'Laporan belum dapat dihitung';
  if (report.notStarted) return `${monthLabel(month)} · periode belum dimulai`;
  return period === 'all' ? `Seluruh catatan hingga ${formatDate(report.periodEnd)}` : `${formatDate(report.periodStart!)} – ${formatDate(report.periodEnd)}`;
}

export function CashflowBalance({ report, currency, month, period, scope, mobile, demo }: Pick<Props, 'report' | 'currency' | 'month' | 'period'> & {
  scope: string; mobile: boolean; demo: boolean;
}) {
  const { hidden } = usePrivacyAmounts();
  const closing = report?.closingBalance;
  return <section className={`balance-card${mobile ? ' balance-card-compact' : ''}`}>
    <div className="balance-card-top">
      <span className="balance-label">{closing == null ? 'Saldo akhir periode' : `Saldo per ${formatDate(report!.periodEnd)}`}</span>
      {mobile && demo && <span className="balance-demo">Data contoh</span>}
      {!mobile && <span className="balance-currency">{currency === 'TRY' ? 'TL' : currency}</span>}
    </div>
    <div className="balance-number"><span data-testid="cashflow-closing" data-amount={hidden ? undefined : closing ?? undefined}>{closing == null ? mobile ? 'Belum tersedia' : '—' : <PrivateAmount value={closing} currency={currency} />}</span></div>
    <div className="balance-meta"><WalletIcon size={16} /><span>{scope}</span></div>
    {mobile && <p className="balance-period">{periodCaption(report, month, period)}</p>}
    {report && report.allRecordsBalance !== closing && <div className="balance-bottom"><span>Seluruh catatan: {<PrivateAmount value={report.allRecordsBalance} currency={currency} />} · termasuk tanggal masa depan</span></div>}
  </section>;
}

export default function CashflowOverview({ report, error, currency, month, period, walletId, wallets, archivedWalletIds, onWalletChange, balanceCard, startGuide, monthControl, afterCards, previous, lastYear, exportActions }: Props) {
  'use memo';
  const { hidden } = usePrivacyAmounts();
  const displayMoney = (value: number) => hidden ? maskedMoney(currency) : formatMoney(value, currency);
  const warning = error || report?.balanceWarning || (report?.notStarted ? 'Periode belum dimulai. Transaksi bertanggal masa depan tidak masuk arus rekening aktual.' : '');
  const amount = (value: number | null | undefined, id?: string) => <span data-testid={id ? `cashflow-${id}` : undefined} data-amount={hidden ? undefined : value ?? undefined}>{value == null ? '—' : <PrivateAmount value={value} currency={currency} />}</span>;
  /** A breakdown cell; an empty side reads as a dash so the filled amounts stand out. */
  const flow = (value: number) => !hidden && value === 0 ? <span className="cashflow-none" data-amount={0}><span aria-hidden="true">—</span><span className="screen-reader-only">{formatMoney(0, currency)}</span></span> : amount(value);
  const caption = periodCaption(report, month, period);
  // The note follows the chosen scope: one active wallet's report holds no archived wallet.
  const archivedCount = archivedWalletIds?.size ?? 0;
  const archiveNote = walletId === 'all'
    ? archivedCount ? `Laporan tetap mencakup ${archivedCount} dompet arsip. Pengarsipan tidak menghapus saldo atau histori.` : ''
    : archivedWalletIds?.has(walletId) ? 'Dompet ini diarsipkan. Saldo dan historinya tetap dihitung.' : '';
  const mobile = useMobileOverview();
  const [folds, setFoldState] = useState<Folds>(rememberedFolds);
  const setFolds = (update: (current: Folds) => Folds) => setFoldState(current => rememberedFolds = update(current));
  const ownPage = useOwnPage();
  const reconciliationOpen = folds.reconciliation ?? !mobile, breakdownOpen = folds.breakdown ?? !mobile;
  const reconciliationId = useId(), breakdownId = useId();
  const matched = !!report?.isComplete && report.difference === 0;
  const breakdownCount = report?.breakdown.length ?? 0;
  // By purpose, not by account flow: confirmed income against confirmed spending (transfer fees included).
  const purposeNet = report ? report.incomeTotal - report.categoryExpenseTotal : 0;
  const signed = (value: number) => hidden ? maskedMoney(currency) : `${value > 0 ? '+' : value < 0 ? '−' : ''}${formatMoney(Math.abs(value), currency)}`;
  // When the sum does not close, name the cause instead of a general "not certain".
  const verdict = matched ? 'Perhitungan saldo periode cocok. Ini mencocokkan catatan aplikasi, belum membuktikan mutasi bank sudah lengkap.'
    : !report ? 'Laporan belum dapat dihitung, jadi saldo periode belum tersedia.'
    : report.notStarted ? 'Periode belum dimulai, jadi belum ada saldo periode yang dihitung.'
    : report.unknownDatePostings ? `Saldo periode belum dapat dipastikan: ${report.unknownDatePostings} posting belum memiliki tanggal. Angka arus hanya mencakup posting dengan tanggal yang diketahui.`
    : report.difference ? `Perhitungan belum cocok: selisih ${displayMoney(report.difference)} antara saldo akhir dan hasil hitungan.`
    : 'Saldo periode belum dapat dipastikan. Angka arus hanya mencakup posting dengan tanggal yang diketahui.';
  const walletPick = <label><span className="field-label">Dompet</span><select className="select-input" aria-label="Dompet" value={walletId} onChange={event => onWalletChange(event.target.value)}><option value="all">Semua dompet {currency}</option>{wallets.map(wallet => <option key={wallet.id} value={wallet.id}>{wallet.name}{archivedWalletIds?.has(wallet.id) ? ' (arsip)' : ''}</option>)}</select></label>;
  const archived = archiveNote && <p className="cashflow-explanation" data-testid="cashflow-archive-note">{archiveNote}</p>;
  const warned = warning && <div className="notice warning" data-testid="cashflow-warning" role="status">{warning}</div>;
  const excluded = report && (report.excludedExpense > 0 || report.excludedIncome > 0) && <span className="purpose-note" data-testid="purpose-excluded" data-expense={hidden ? undefined : report.excludedExpense} data-income={hidden ? undefined : report.excludedIncome}>
        Dikecualikan dari laporan: {[report.excludedExpense > 0 ? `pengeluaran ${displayMoney(report.excludedExpense)}` : '', report.excludedIncome > 0 ? `pemasukan ${displayMoney(report.excludedIncome)}` : ''].filter(Boolean).join(' · ')}. Uang masuk, uang keluar, dan saldo tetap menghitungnya.
      </span>;
  const notes = <ul>
          <li>Uang masuk belum tentu penghasilan baru; uang keluar belum tentu belanja.</li>
          <li>Transfer yang sudah dipasangkan antara dua dompet dalam cakupan ini dipisahkan dari arus utama; biaya tetap dihitung. Selisih tanggal debit dan kredit masuk pada dampak transfer antardompet.</li>
          {report && (report.internalInflow !== 0 || report.internalOutflow !== 0) && <li>Transfer antardompet: masuk {amount(report.internalInflow)}, keluar {amount(report.internalOutflow)}.</li>}
          <li>Penyesuaian saldo bukan transaksi bank.</li>
        </ul>;
  const exports = report && period === 'month' && !report.notStarted && <section className="panel export-strip cashflow-export" data-testid="cashflow-export" aria-label="Salin data bulan ini">
      <p className="export-strip-text"><strong>Salin data bulan ini</strong>Untuk diagram SankeyMATIC atau ditanyakan ke AI.</p>
      <div className="export-strip-actions"><SankeyExport report={report} currency={currency} month={month} />{exportActions}</div>
    </section>;
  if (ownPage) return <CashflowPage {...{ report, currency, period, caption, previous, lastYear, startGuide, matched, verdict, archived, warned, excluded, notes, exports }} walletPick={wallets.length > 1 ? walletPick : undefined} />;
  return <div className="cashflow-overview">
    <div className="cashflow-controls">
      {walletPick}
      <div className="cashflow-period-row">{/* MW-275: on phones the balance card already names the dates. */}{!mobile && <p className="cashflow-period" data-testid="cashflow-period">{caption}</p>}{monthControl}</div>
    </div>
    {archived}
    {warned}
    <div className="overview-grid">
      {balanceCard}
      <div className="stats-stack"><section className="stat-card"><span className="stat-icon income"><ArrowDownLeft size={18} /></span><div><span className="stat-label">Uang masuk rekening</span><strong className="stat-value">{amount(report?.inflow, 'inflow')}</strong><span className="stat-foot">Termasuk transfer masuk dan catatan belum dikategorikan</span>{previous && <span className="stat-compare" data-testid="cashflow-previous-inflow" data-amount={hidden ? undefined : previous.inflow}>{previous.label}: {displayMoney(previous.inflow)}</span>}</div></section><section className="stat-card"><span className="stat-icon expense"><ArrowUpRight size={18} /></span><div><span className="stat-label">Uang keluar rekening</span><strong className="stat-value">{amount(report?.outflow, 'outflow')}</strong><span className="stat-foot">Termasuk transfer keluar, tarik tunai, dan biaya</span>{previous && <span className="stat-compare" data-testid="cashflow-previous-outflow" data-amount={hidden ? undefined : previous.outflow}>{previous.label}: {displayMoney(previous.outflow)}</span>}</div></section></div>
    </div>
    {report && !startGuide && <div className="purpose-summary" data-testid="purpose-summary" role="group" aria-label="Pemasukan dan pengeluaran terkonfirmasi">
      <span>Pemasukan <strong>{amount(report.incomeTotal, 'income-total')}</strong></span>
      <span>Pengeluaran <strong>{amount(report.categoryExpenseTotal, 'expense-total')}</strong></span>
      <span>Selisih <strong data-testid="cashflow-purpose-net" data-amount={hidden ? undefined : purposeNet}>{signed(purposeNet)}</strong></span>
      {previous && (previous.income !== 0 || previous.expense !== 0) && (
        <span className="purpose-previous" data-testid="purpose-previous" data-income={hidden ? undefined : previous.income} data-expense={hidden ? undefined : previous.expense}>
          {previous.partial ? `Bulan lalu sampai tanggal yang sama, ${previous.label}` : `${previous.label}, sebulan penuh`}: pemasukan {displayMoney(previous.income)} · pengeluaran {displayMoney(previous.expense)} · selisih {signed(previous.income - previous.expense)}{hidden ? '' : spendingChangeText(report.categoryExpenseTotal, previous.expense, 'bulan lalu')}
        </span>
      )}
      {lastYear && (
        <span className="purpose-previous" data-testid="purpose-last-year" data-income={hidden ? undefined : lastYear.income} data-expense={hidden ? undefined : lastYear.expense}>
          {`${lastYear.partial ? `Tahun lalu sampai tanggal yang sama, ${lastYear.label}` : `${lastYear.label}, sebulan penuh`}: pemasukan ${displayMoney(lastYear.income)} · pengeluaran ${displayMoney(lastYear.expense)} · selisih ${signed(lastYear.income - lastYear.expense)}${hidden ? '' : spendingChangeText(report.categoryExpenseTotal, lastYear.expense)}`}
        </span>
      )}
      <span className="purpose-note">Hanya yang terkonfirmasi, tanpa pindah uang antar dompetmu. Catatan “Perlu dicek” belum ikut sampai ditinjau.</span>
      {excluded}
    </div>}
    {afterCards}
    {startGuide ?? <>
    <section className="panel cashflow-reconciliation" data-testid="cashflow-reconciliation" data-complete={report?.isComplete ? 'true' : 'false'} aria-label="Perhitungan saldo periode">
      <FoldHeader title="Perhitungan saldo periode" description={period === 'all' ? 'Saldo awal catatan, bukan bukti kelengkapan seluruh histori bank.' : 'Saldo awal sebelum periode dipilih, hingga batas tanggal laporan.'} summary={matched ? 'Cocok · ketuk untuk melihat hitungan' : 'Belum dapat dipastikan · ketuk untuk detail'} open={reconciliationOpen} controls={reconciliationId} onToggle={() => setFolds(f => ({ ...f, reconciliation: !reconciliationOpen }))} />
      <div className="fold-body" id={reconciliationId} hidden={!reconciliationOpen}>
      <dl className="cashflow-equation"><div><dt>Saldo awal{period === 'all' ? ' catatan' : ' periode'}</dt><dd>{amount(report?.openingBalance, 'opening')}</dd></div><div><dt>+ Uang masuk</dt><dd>{amount(report?.inflow)}</dd></div><div><dt>− Uang keluar</dt><dd>{amount(report?.outflow)}</dd></div><div className={!hidden && report?.internalNet === 0 ? 'equation-zero' : undefined}><dt>± Transfer antardompet</dt><dd>{amount(report?.internalNet, 'internal-net')}</dd></div><div className={!hidden && report?.adjustment === 0 ? 'equation-zero' : undefined}><dt>± Penyesuaian saldo</dt><dd>{amount(report?.adjustment, 'adjustment')}</dd></div><div className="equation-result"><dt>= Saldo akhir</dt><dd>{amount(report?.closingBalance)}</dd></div></dl>
      <p className="cashflow-explanation" data-testid="cashflow-verdict">{verdict}</p>
      <details className="cashflow-notes"><summary>Cara membaca angka ini</summary>
        {notes}
      </details>
      </div>
    </section>
    <section className="panel cashflow-breakdown-panel"><FoldHeader title="Rincian arus rekening" description="Jenis operasi mengikuti keterangan mutasi; tujuan belanjanya bisa tetap belum diketahui." summary={!report ? 'Rincian arus belum dapat dihitung · ketuk untuk melihat' : breakdownCount ? `${breakdownCount} jenis operasi · ketuk untuk melihat` : 'Belum ada arus · ketuk untuk melihat'} open={breakdownOpen} controls={breakdownId} onToggle={() => setFolds(f => ({ ...f, breakdown: !breakdownOpen }))} /><div className="cashflow-table-wrap fold-body" id={breakdownId} hidden={!breakdownOpen}><table className="cashflow-table" data-testid="cashflow-breakdown"><thead><tr><th>Jenis operasi</th><th>Uang masuk</th><th>Uang keluar</th></tr></thead><tbody>{report?.breakdown.map(row => <tr key={row.id}><th scope="row">{row.label}</th><td>{flow(row.inflow)}</td><td>{flow(row.outflow)}</td></tr>)}{!breakdownCount && <tr className="cashflow-empty"><td colSpan={3}>{report ? 'Belum ada arus pada periode ini.' : 'Rincian arus belum dapat dihitung.'}</td></tr>}</tbody>{breakdownCount > 0 && <tfoot><tr data-testid="cashflow-breakdown-total"><th scope="row">Jumlah</th><td>{amount(report?.inflow)}</td><td>{amount(report?.outflow)}</td></tr></tfoot>}</table></div></section>
    </>}
    {exports}
  </div>;
}
