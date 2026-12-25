import { useMemo } from 'react';
import { createBankEntryPresentationLookup } from '../lib/bankEntryHints';
import { categoryIconMap } from '../lib/categoryIcons';
import { typeLabels } from '../lib/entryTypeLabels';
import { formatMoney, type Entry } from '../lib/finance';
import { entryReviewStatus } from '../lib/reviewStatus';
import type { StoredData } from '../lib/storage';
import { longDay } from '../lib/todayFigure';
import { addDays } from '../lib/upcoming';
import { useCategoryIcons } from '../hooks/useCategoryIcons';
import { entryIcon, movesMoneyIn } from './entryIcon';
import { PrivateValue, usePrivacyAmounts } from './PrivacyAmounts';

const ROWS = 5;

/**
 * MW-367: the records of today, newest first. On a day without any, the last day that has some is shown under its own
 * date, so the screen does not go empty every morning. A row opens the record; the rest is on Transaksi.
 */
export default function TodayEntries({ entries, data, today, onDetail, onAll }: {
  /** Records of the chosen currency, newest first. */
  entries: readonly Entry[]; data: StoredData; today: string; onDetail: (entry: Entry) => void; onAll: () => void;
}) {
  const { hidden } = usePrivacyAmounts();
  const icons = useCategoryIcons().icons;
  const emojis = useMemo(() => categoryIconMap(icons), [icons]);
  const { metadata } = data;
  const present = useMemo(() => createBankEntryPresentationLookup({ metadata }), [metadata]);
  const day = entries.find(entry => entry.date <= today)?.date;
  if (!day) return <section className="today-section" aria-labelledby="today-entries-title" data-testid="today-entries">
    <h2 id="today-entries-title">Belum ada transaksi di sini</h2><p className="today-empty">Mulai dari satu catatan kecil, atau impor mutasi rekeningmu.</p>
  </section>;
  const rows = entries.filter(entry => entry.date === day);
  return <section className="today-section" aria-labelledby="today-entries-title" data-testid="today-entries" data-day={day}>
    <h2 id="today-entries-title">{day === today ? 'Hari ini' : day === addDays(today, -1) ? 'Kemarin' : longDay(day)}</h2>
    <ul className="today-rows">{rows.slice(0, ROWS).map(entry => {
      const wallet = data.state.wallets.find(item => item.id === entry.walletId)!;
      const { title, bank } = present(entry), incoming = movesMoneyIn(entry), Icon = entryIcon(entry);
      const emoji = entry.type === 'transfer' || entry.type === 'adjustment' || incoming ? undefined : emojis.get(entry.category);
      const review = entryReviewStatus(entry);
      return <li key={entry.id}><button type="button" className="today-row" data-entry-id={entry.id} onClick={() => onDetail(entry)}>
        <span className="today-row-icon" aria-hidden="true">{emoji ? <span className="transaction-emoji">{emoji}</span> : <Icon size={18} />}</span>
        <span className="today-row-name"><strong>{hidden ? bank.kind === 'none' ? typeLabels[entry.type] : bank.label : !entry.note && entry.category ? entry.category : title}</strong>
          {(review.type || review.category) && <span>Perlu dicek</span>}</span>
        <span className="today-row-amount"><PrivateValue text={`${incoming ? '+' : ''}${formatMoney(Math.abs(entry.amount), wallet.currency)}`} currency={wallet.currency} /></span>
      </button></li>;
    })}</ul>
    <button type="button" className="text-link" onClick={onAll}>{rows.length > ROWS ? `Lihat ${rows.length - ROWS} lagi` : 'Semua transaksi'}</button>
  </section>;
}
