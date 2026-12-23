import { formatDate, formatMoney, type Currency, type State } from '../lib/finance';
import { monthLabel } from '../lib/historyView';
import type { SourceDocument } from '../lib/sourceModel';
import type { PostingContext } from '../lib/transferPostings';
import { interestView, rateText, type InterestView, type WalletInterest } from '../lib/walletInterest';
import { useWalletInterest } from '../hooks/useWalletInterest';
import { maskedMoney, PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';

interface Props { data: SourceDocument; today: string; postings?: PostingContext }

/**
 * MW-334a (idea 100) "Bunga dan deposito": this month's interest estimate for each wallet with a rate, set against
 * the interest recorded this month, and a deposit's estimate to its maturity date. Read-only towards the ledger.
 * Hidden until a rate is stored.
 */
export default function InterestCard({ data, today, postings }: Props) {
  const store = useWalletInterest();
  if (!store.error && store.rows.length === 0) return null;
  return <section className="panel interest-card" aria-labelledby="interest-title" data-testid="wallet-interest">
    <h2 className="stat-label" id="interest-title">Bunga dan deposito</h2>
    {store.error && <p className="notice warning" role="alert">{store.error}</p>}
    {store.rows.length > 0 && <ul className="goal-list" data-testid="interest-list">
      {store.rows.map((row, index) => <InterestRow key={row.walletId} state={data.state} row={row} index={index} today={today} postings={postings} />)}
    </ul>}
  </section>;
}

function InterestRow({ state, row, index, today, postings }: { state: State; row: WalletInterest; index: number; today: string; postings?: PostingContext }) {
  const { hidden } = usePrivacyAmounts();
  const wallet = state.wallets.find(item => item.id === row.walletId);
  const name = hidden ? `Dompet ${index + 1}` : wallet?.name ?? 'Dompet yang sudah dihapus';
  let view: InterestView | null = null, problem = '';
  if (wallet) {
    try { view = interestView(state, row, today, postings); }
    catch (error) { problem = error instanceof Error ? error.message : 'Bunga dompet ini belum dapat dihitung.'; }
  }
  const amount = (value: number) => wallet ? <PrivateAmount value={value} currency={wallet.currency} /> : null;
  const shown = (value: number) => hidden ? undefined : value;
  const terms = row.tax ? `${rateText(row.rate)}% per tahun · pajak ${rateText(row.tax)}%` : `${rateText(row.rate)}% per tahun`;
  return <li data-testid="interest-row">
    <span className="routine-name"><strong>{name}</strong>
      <span>{row.maturesOn ? `Deposito · ${terms} · cair ${formatDate(row.maturesOn)}` : terms}</span>
      {problem && <span role="status">{problem}</span>}
    </span>
    {view && (view.deposit
      ? <dl className="forecast-steps interest-steps">
        <div><dt>Saldo hari ini</dt><dd data-testid="interest-balance" data-amount={shown(view.balance)}>{amount(view.balance)}</dd></div>
        <div><dt>{`Perkiraan bunga bersih sampai cair · ${view.deposit.days} hari`}</dt><dd data-testid="interest-deposit" data-amount={shown(view.deposit.net)}>{amount(view.deposit.net)}</dd></div>
        <div><dt>Perkiraan total saat cair</dt><dd data-testid="interest-total" data-amount={shown(view.deposit.total)}>{amount(view.deposit.total)}</dd></div>
      </dl>
      : <dl className="forecast-steps interest-steps">
        <div><dt>{`Perkiraan bunga bersih ${monthLabel(today.slice(0, 7))}`}</dt><dd data-testid="interest-month" data-amount={shown(view.monthNet)}>{amount(view.monthNet)}</dd></div>
        <div><dt>Bunga yang sudah dicatat bulan ini</dt><dd data-testid="interest-received" data-amount={shown(view.received)}>{amount(view.received)}</dd></div>
      </dl>)}
    {view && <p className="stat-foot" data-testid="interest-status">{statusText(view, row, wallet!.currency, hidden)}</p>}
  </li>;
}

function statusText(view: InterestView, row: WalletInterest, currency: Currency, hidden: boolean): string {
  if (view.deposit) return view.deposit.matured
    ? `Sudah jatuh tempo ${formatDate(view.deposit.maturesOn)}. Ubah tanggal cairnya kalau depositonya diperpanjang.`
    : 'Dihitung dari saldo hari ini sampai tanggal cair, dikurangi pajak.';
  if (view.balance <= 0 || !row.rate) return 'Saldonya kosong, jadi belum ada bunga yang diperkirakan.';
  if (view.received === 0) return 'Belum ada bunga yang dicatat bulan ini. Catat sebagai pemasukan dengan kategori atau catatan “Bunga”.';
  if (view.received >= view.monthNet) return 'Bunga yang dicatat bulan ini sudah mencapai perkiraan.';
  const short = hidden ? maskedMoney(currency) : formatMoney(view.monthNet - view.received, currency);
  return `Bunga yang dicatat bulan ini masih kurang ${short} dari perkiraan.`;
}
