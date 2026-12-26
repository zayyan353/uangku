import { useDeferredValue, useMemo, useState, type ReactNode } from 'react';
import { ChevronRight, History, Plus, Scale, Settings2, type LucideIcon } from 'lucide-react';
import { currencyName } from '../lib/currencyCatalog';
import { formatMoney, type Currency, type State, type Wallet } from '../lib/finance';
import type { PostingContext } from '../lib/transferPostings';
import { walletBalancePoints } from '../lib/walletBalanceHistory';
import type { WalletFreshness } from '../lib/walletFreshness';
import { sectionSubtotal, walletSections } from '../lib/walletGroups';
import { useWalletGroups } from '../hooks/useWalletGroups';
import Modal from './Modal';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import WalletGroupsEditor from './WalletGroupsEditor';
import { balanceCheckText, freshnessText, kindLabel } from './WalletsPage';

const LINE_W = 342, LINE_H = 64, LINE_EDGE = 8;

interface Props {
  state: State; today: string; postings?: PostingContext;
  /** The currencies in the order of the currency tabs elsewhere. */
  order: readonly Currency[];
  /** Active bank and e-wallet accounts. */
  wallets: readonly Wallet[];
  /** The balance today, or the sentence that says why there is none. */
  balance: (walletId: string) => number | string;
  freshness: ReadonlyMap<string, WalletFreshness> | null; checkedOn: (walletId: string) => string | null;
  /** Groups are the owner's own, so sample data has none. */
  canGroup: boolean;
  archived: number; hasCashArchive: boolean;
  onHistory: (wallet: Wallet) => void; onRecord: (wallet: Wallet) => void; onCheck: (wallet: Wallet) => void; onEdit: (wallet: Wallet) => void;
  onAdd: () => void; onArchive: () => void; onCashArchive: () => void; onCurrencies: () => void;
  /** The rows for net worth, portfolio and the rest. */
  children?: ReactNode;
}

/**
 * MW-377 “Dompet” in the new look: per currency one total with its line over the last six months, then one row per
 * wallet. Everything that can be done with a wallet is on the sheet its row opens. Read-only here.
 */
export default function MoneyPage({ children, ...props }: Props) {
  const { wallets, order, canGroup, archived, hasCashArchive, onAdd, onArchive, onCashArchive, onCurrencies } = props;
  const [opened, setOpened] = useState<string | null>(null);
  const groups = useWalletGroups();
  const currencies = useMemo(() => {
    const held = new Set(wallets.map(wallet => wallet.currency));
    return [...new Set([...order.filter(currency => held.has(currency)), ...held])];
  }, [wallets, order]);
  const wallet = wallets.find(item => item.id === opened);
  return <div className="money-page" data-testid="money-page"><div>
    {currencies.map(currency => <CurrencyBlock key={currency} currency={currency} {...props} grouped={canGroup && !groups.error ? groups.groups : []} onOpen={setOpened} />)}
    {!wallets.length && <p className="today-empty">Belum ada dompet aktif.</p>}
    <button type="button" className="text-link money-add" onClick={onAdd}><Plus size={18} aria-hidden="true" /> Tambah dompet</button>
    </div><div>
    {children}
    <div className="money-more">
      {canGroup && wallets.length > 1 && <WalletGroupsEditor wallets={[...wallets]} store={groups} />}
      <button type="button" className="text-link" onClick={onCurrencies}>Kelola mata uang</button>
      {archived > 0 && <button type="button" className="text-link" data-testid="money-archive" onClick={onArchive}>{`Dompet arsip (${archived})`}</button>}
      {hasCashArchive && <button type="button" className="text-link" onClick={onCashArchive}>Lihat arsip cash lama</button>}
    </div>
    {wallet && <WalletSheet wallet={wallet} {...props} onClose={() => setOpened(null)} />}
  </div></div>;
}

function CurrencyBlock({ currency, wallets, balance, grouped, state, today, postings, onOpen }: Pick<Props, 'wallets' | 'balance' | 'state' | 'today' | 'postings'> & {
  currency: Currency; grouped: Parameters<typeof walletSections>[1]; onOpen: (walletId: string) => void;
}) {
  const { hidden } = usePrivacyAmounts();
  const own = useMemo(() => wallets.filter(wallet => wallet.currency === currency), [wallets, currency]);
  const total = sectionSubtotal(own, balance), sections = walletSections(own, grouped) ?? [{ group: null, wallets: own }];
  return <section className="money-block" aria-label={currencyName(currency)} data-testid="money-block" data-currency={currency}>
    <h2 className="today-hero-label">{currencyName(currency)}</h2>
    <p className="money-total" data-testid="money-total" data-amount={hidden || total === null ? undefined : total}>{total === null ? 'Belum dapat dihitung' : <PrivateAmount value={total} currency={currency} />}</p>
    {!hidden && <BalanceLine wallets={own} state={state} today={today} postings={postings} currency={currency} />}
    {sections.map(section => {
      const subtotal = section.group ? sectionSubtotal(section.wallets, balance) : null;
      return <div key={section.group ?? ''} data-testid={sections.length > 1 ? 'money-group' : undefined}>
        {sections.length > 1 && <h3 className="money-group"><span>{section.group ?? 'Tanpa kelompok'}</span>{subtotal !== null && <PrivateAmount value={subtotal} currency={currency} />}</h3>}
        <ul className="today-rows">{section.wallets.map(wallet => {
          const value = balance(wallet.id);
          return <li key={wallet.id}><button type="button" className="today-row money-row" data-testid="money-row" data-wallet-id={wallet.id} onClick={() => onOpen(wallet.id)}>
            <span className="today-row-name"><strong>{wallet.name}</strong></span>
            <span className={typeof value === 'number' ? 'today-row-amount' : 'today-row-amount is-note'}>{typeof value === 'number' ? <PrivateAmount value={value} currency={currency} /> : value}</span>
          </button></li>;
        })}</ul>
      </div>;
    })}
  </section>;
}

/** The sum of the wallets at each month end and today. Drawn after the totals, since it reads the ledger once per point. */
function BalanceLine({ wallets, state, today, postings, currency }: { wallets: readonly Wallet[]; state: State; today: string; postings?: PostingContext; currency: Currency }) {
  const wanted = useMemo(() => ({ wallets, state, today, postings }), [wallets, state, today, postings]);
  const source = useDeferredValue(wanted, null);
  const points = useMemo(() => {
    if (!source) return [];
    try {
      const each = source.wallets.map(wallet => walletBalancePoints(source.state, wallet.id, source.today, 6, source.postings));
      return (each[0] ?? []).flatMap((_, index) => {
        const at = each.map(line => line[index].balance);
        return at.some(value => value === null) ? [] : [at.reduce<number>((sum, value) => sum + value!, 0)];
      });
    } catch { return []; }
  }, [source]);
  const top = Math.max(...points), bottom = Math.min(...points);
  // A flat line says nothing; the space stays, so the rows do not move when the line arrives.
  if (points.length < 2 || top === bottom) return <div className="money-line" aria-hidden="true" />;
  const x = (index: number) => LINE_EDGE + index / (points.length - 1) * (LINE_W - 2 * LINE_EDGE);
  const y = (value: number) => LINE_EDGE + (top - value) / (top - bottom) * (LINE_H - 2 * LINE_EDGE);
  const last = points.length - 1;
  return <svg className="money-line" viewBox={`0 0 ${LINE_W} ${LINE_H}`} role="img" data-testid="money-line"
    aria-label={`Saldo enam bulan terakhir: dari ${formatMoney(points[0], currency)} ke ${formatMoney(points[last], currency)}`}>
    <polyline points={points.map((value, index) => `${x(index).toFixed(1)},${y(value).toFixed(1)}`).join(' ')} />
    <circle cx={x(last)} cy={y(points[last])} r={6} />
  </svg>;
}

function WalletSheet({ wallet, balance, freshness, checkedOn, today, onHistory, onRecord, onCheck, onEdit, onClose }: Props & { wallet: Wallet; onClose: () => void }) {
  const value = balance(wallet.id), checked = freshness ? checkedOn(wallet.id) : null;
  const actions: { label: string; icon: LucideIcon; run: (wallet: Wallet) => void }[] = [
    { label: 'Riwayat', icon: History, run: onHistory }, { label: 'Catat di dompet ini', icon: Plus, run: onRecord },
    { label: 'Cek saldo', icon: Scale, run: onCheck }, { label: 'Atur dompet', icon: Settings2, run: onEdit },
  ];
  return <Modal title={wallet.name} subtitle={kindLabel(wallet.kind)} onClose={onClose}>
    <div className="modal-body money-sheet" data-testid="money-sheet">
      <p className={typeof value === 'number' ? 'money-total' : 'today-empty'}>{typeof value === 'number' ? <PrivateAmount value={value} currency={wallet.currency} /> : value}</p>
      <p className="field-help">{freshness ? freshnessText(freshness.get(wallet.id), today) : 'Tanggal catatan dan mutasi belum dapat dipastikan.'}{checked && <> · {balanceCheckText(checked, today)}</>}</p>
      <ul className="today-rows">{actions.map(({ label, icon: Icon, run }) => <li key={label}><button type="button" className="today-row" onClick={() => { onClose(); run(wallet); }}>
        <span className="today-row-icon" aria-hidden="true"><Icon size={18} /></span><span className="today-row-name"><strong>{label}</strong></span><ChevronRight size={18} aria-hidden="true" />
      </button></li>)}</ul>
    </div>
  </Modal>;
}
