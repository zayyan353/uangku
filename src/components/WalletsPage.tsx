import { ArrowRight, CircleHelp, History, Landmark, Plus, Settings2, Wallet as WalletIcon } from 'lucide-react';
import { formatDate, type Currency, type Wallet } from '../lib/finance';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import type { WalletFreshness } from '../lib/walletFreshness';
import { sectionSubtotal, walletSections } from '../lib/walletGroups';
import { useWalletGroups } from '../hooks/useWalletGroups';
import WalletGroupsEditor from './WalletGroupsEditor';
import { dateLocale } from '../lib/language';

export const kindLabel = (kind: Wallet['kind']) => kind === 'cash' ? 'Uang tunai' : kind === 'ewallet' ? 'E-wallet' : 'Rekening bank';

export function WalletSymbol({ wallet, small = false }: { wallet: Wallet; small?: boolean }) {
  return <span className={`wallet-icon ${wallet.kind} ${small ? 'small' : ''}`}>
    {wallet.kind === 'cash' ? <WalletIcon size={small ? 17 : 21} /> : wallet.kind === 'bank' ? <Landmark size={small ? 17 : 21} /> : <span>{wallet.name.slice(0, 1)}</span>}
  </span>;
}

/** A balance, or the sentence that explains why there is none; the sentence is set as plain text. */
function WalletBalance({ balance, currency }: { balance: number | string; currency: Currency }) {
  return typeof balance === 'number'
    ? <strong className="wallet-card-balance"><PrivateAmount value={balance} currency={currency} /></strong>
    : <strong className="wallet-card-balance wallet-card-balance-note">{balance}</strong>;
}

const shortDay = new Intl.DateTimeFormat(dateLocale(), { day: 'numeric', month: 'short', timeZone: 'UTC' });

/**
 * How far a wallet's records reach, in one line: "Catatan terakhir 12 Nov · mutasi bank sampai 19 Okt".
 * The year is left out while it is this year's. A wallet without stored statements says nothing about them.
 */
export function freshnessText(freshness: WalletFreshness | undefined, today: string): string {
  const day = (date: string) => date.slice(0, 4) === today.slice(0, 4)
    ? shortDay.format(new Date(`${date}T12:00:00Z`))
    : formatDate(date);
  let record = 'Belum ada catatan';
  if (freshness?.lastRecordOn) record = `Catatan terakhir ${day(freshness.lastRecordOn)}`;
  else if (freshness?.hasRecords) record = 'Tanggal catatan terakhir belum tersedia';
  if (freshness?.statementThrough) return `${record} · mutasi bank sampai ${day(freshness.statementThrough)}`;
  return freshness?.lastRecordOn ? record : `${record}.`;
}

/** "Saldo dicek cocok 30 Nov": the day a balance check last found the wallet equal to its records. Same year rule as above. */
export function balanceCheckText(checkedOn: string, today: string): string {
  const day = checkedOn.slice(0, 4) === today.slice(0, 4) ? shortDay.format(new Date(`${checkedOn}T12:00:00Z`)) : formatDate(checkedOn);
  return `Saldo dicek cocok ${day}`;
}

/** Wallets page: active/archive tabs, total, and the grid of wallet cards. */
export default function WalletsPage({
  hasCashArchive, onOpenCashArchive, walletView, onWalletViewChange, activeCount, archivedCount,
  currency, currencyName, clockDay, total, wallets, actualBalance, freshness, checkedOn,
  onOpenWallet, onRecord, onCheckBalance, onShowHistory, onRestore, canGroup = false,
}: {
  hasCashArchive: boolean;
  onOpenCashArchive: () => void;
  walletView: 'active' | 'archive';
  onWalletViewChange: (view: 'active' | 'archive') => void;
  activeCount: number;
  archivedCount: number;
  currency: Currency;
  currencyName: string;
  clockDay: string;
  total: number | string;
  /** Wallets shown in the current tab. */
  wallets: Wallet[];
  actualBalance: (walletId: string) => number | string;
  /** Per wallet: its latest record and how far its stored bank statements reach. */
  freshness: ReadonlyMap<string, WalletFreshness> | null;
  /** Day of the wallet's last matching balance check, or null when none is stored. */
  checkedOn: (walletId: string) => string | null;
  onOpenWallet: (wallet: Wallet | 'new') => void;
  onRecord: (walletId: string) => void;
  onCheckBalance: (walletId: string) => void;
  onShowHistory: (wallet: Wallet) => void;
  onRestore: (wallet: Wallet) => void;
  /** MW-327a: groups are read and set only for the owner's own active wallets, not for sample data or the archive. */
  canGroup?: boolean;
}) {
  const { hidden } = usePrivacyAmounts();
  const groups = useWalletGroups();
  const sections = canGroup && walletView === 'active' && !groups.error ? walletSections(wallets, groups.groups) : null;
  const cards = (list: Wallet[]) => list.map(w => {
          const row = freshness?.get(w.id);
          const checked = freshness ? checkedOn(w.id) : null;
          return <section key={w.id} className="wallet-card" data-wallet-id={w.id}><div className="wallet-card-top"><WalletSymbol wallet={w} /><span className="wallet-info"><strong title={w.name}>{w.name}</strong><span>{kindLabel(w.kind)}{walletView === 'archive' ? ' · Arsip' : ''}</span></span>{walletView === 'active' && <button className="text-link wallet-edit" aria-label={`Atur dompet ${w.name}`} onClick={() => onOpenWallet(w)}><Settings2 size={16} /> Atur</button>}</div><span className="wallet-card-label">Saldo aktual {formatDate(clockDay)}</span><WalletBalance balance={actualBalance(w.id)} currency={w.currency} />
            <p className="wallet-card-fresh" data-testid="wallet-freshness" data-last-record={row?.lastRecordOn ?? ''} data-statement-through={row?.statementThrough ?? ''}>
              {freshness ? freshnessText(row, clockDay) : 'Tanggal catatan dan mutasi belum dapat dipastikan.'}
            </p>
            {checked && <p className="wallet-card-fresh wallet-card-checked" data-testid="wallet-balance-checked" data-checked-on={checked}>{balanceCheckText(checked, clockDay)}</p>}
            <div className="wallet-card-footer"><div className="wallet-card-actions">{walletView === 'active' ? <><button className="text-link" onClick={() => onRecord(w.id)}><Plus size={16} /> Catat</button><button className="text-link" aria-label={`Riwayat ${w.name}`} onClick={() => onShowHistory(w)}><History size={16} /> Riwayat</button><button className="text-link" onClick={() => onCheckBalance(w.id)}>Cek saldo <ArrowRight size={16} /></button></> : <><button className="text-link" aria-label={`Lihat histori ${w.name}`} onClick={() => onShowHistory(w)}>Lihat histori</button><button className="text-link" aria-label={`Pulihkan dompet ${w.name}`} onClick={() => onRestore(w)}>Pulihkan dompet</button></>}</div></div></section>;
        });
  const addCard = walletView === 'active' ? <button className="wallet-card add-wallet-card" onClick={() => onOpenWallet('new')}><span className="add-wallet-icon"><Plus size={18} /></span><strong>Tambah dompet</strong><span>Rekening bank atau e-wallet baru.</span></button> : null;
  return <>
        {hasCashArchive && <div className="notice"><span>Histori cash lama disimpan sebagai arsip baca saja dan tidak masuk total aktif.</span><button className="button secondary small" onClick={onOpenCashArchive}>Lihat arsip cash lama</button></div>}
        <div className="wallet-view-tabs tab-group" role="group" aria-label="Status dompet"><button className={walletView === 'active' ? 'active' : ''} data-testid="wallet-active-tab" aria-pressed={walletView === 'active'} onClick={() => onWalletViewChange('active')}>Aktif ({activeCount})</button><button className={walletView === 'archive' ? 'active' : ''} data-testid="wallet-archive-tab" aria-pressed={walletView === 'archive'} onClick={() => onWalletViewChange('archive')}>Arsip ({archivedCount})</button></div>
        <div className="section-heading"><div><h2 className="section-title">Dompet {currencyName} · {walletView === 'archive' ? 'Arsip' : 'Aktif'}</h2><p className="section-description">{wallets.length} dompet</p></div>{(walletView === 'active' || wallets.length > 0) && <p className="wallet-total"><span>Saldo aktual {formatDate(clockDay)}</span><strong className={typeof total === 'number' ? undefined : 'wallet-total-note'} data-testid="wallet-current-total" data-amount={typeof total === 'number' && !hidden ? total : undefined}>{typeof total === 'number' ? <PrivateAmount value={total} currency={currency} /> : total}</strong></p>}</div>
        {walletView === 'archive' && wallets.length > 0 && <div className="notice">Dompet arsip tetap masuk saldo dan laporan. Histori dapat dibaca; pulihkan dompet untuk mencatat, mengimpor, atau mengubah transaksi.</div>}
        {canGroup && walletView === 'active' && <WalletGroupsEditor wallets={wallets} store={groups} />}
        {sections
          ? sections.map((section, index) => {
            const subtotal = sectionSubtotal(section.wallets, actualBalance);
            return <section key={section.group ?? ''} className="wallet-group" aria-label={section.group ?? 'Tanpa kelompok'} data-testid="wallet-group" data-group={section.group ?? ''}>
              <div className="wallet-group-heading"><h3 className="wallet-group-title">{section.group ?? 'Tanpa kelompok'}</h3><span className="wallet-group-count">{section.wallets.length} dompet</span>
                <strong className="wallet-group-total" data-testid="wallet-group-total" data-amount={subtotal !== null && !hidden ? subtotal : undefined}>{subtotal === null ? 'Subtotal belum dapat dihitung' : <PrivateAmount value={subtotal} currency={currency} />}</strong></div>
              <div className="wallet-grid">{cards(section.wallets)}{index === sections.length - 1 && addCard}</div>
            </section>;
          })
          : <div className="wallet-grid">{cards(wallets)}{addCard}</div>}
        {walletView === 'archive' && !wallets.length && <div className="empty-state compact"><WalletIcon size={28} /><p>Belum ada dompet arsip {currency}.</p></div>}
        <div className="notice"><CircleHelp size={18} /><span>Satu dompet untuk satu mata uang. Dompet kosong dapat dihapus lewat Atur dompet; dompet dengan saldo atau histori dapat diarsipkan.</span></div>
  </>;
}
