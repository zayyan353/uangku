import { useMemo } from 'react';
import { createBankEntryPresentationLookup } from '../lib/bankEntryHints';
import { categoryIconMap } from '../lib/categoryIcons';
import type { Entry } from '../lib/finance';
import { entryReviewStatus } from '../lib/reviewStatus';
import type { StoredData } from '../lib/storage';
import { longDay } from '../lib/todayFigure';
import { addDays } from '../lib/upcoming';
import { useCategoryIcons } from '../hooks/useCategoryIcons';
import EntryRow from './EntryRow';

const ROWS = 5;

/**
 * MW-367: the records of today, newest first. On a day without any, the last day that has some is shown under its own
 * date, so the screen does not go empty every morning. A row opens the record; the rest is on Transaksi.
 */
export default function TodayEntries({ entries, data, today, onDetail, onAll }: {
  /** Records of the chosen currency, newest first. */
  entries: readonly Entry[]; data: StoredData; today: string; onDetail: (entry: Entry) => void; onAll: () => void;
}) {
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
      const review = entryReviewStatus(entry);
      return <EntryRow key={entry.id} entry={entry} wallet={data.state.wallets.find(item => item.id === entry.walletId)!} shown={present(entry)} emojis={emojis}
        detail={(review.type || review.category) && 'Perlu dicek'} onDetail={onDetail} />;
    })}</ul>
    <button type="button" className="text-link" onClick={onAll}>{rows.length > ROWS ? `Lihat ${rows.length - ROWS} lagi` : 'Semua transaksi'}</button>
  </section>;
}
