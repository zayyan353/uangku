import { useMemo } from 'react';
import { formatDate, type Currency } from '../lib/finance';
import type { SourceDocument } from '../lib/sourceModel';
import { UNUSUAL_FACTOR, UNUSUAL_MIN_SAMPLES, unusualExpenses, type UnusualResult } from '../lib/unusualSpending';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';

interface Props { data: SourceDocument; currency: Currency; today: string }

/**
 * MW-224a “Pengeluaran gak biasa”: this month's expenses far above what the same category usually costs.
 * Only a reading; nothing is stored or marked on the records.
 */
export default function UnusualSpendingCard({ data, currency, today }: Props) {
  const { hidden } = usePrivacyAmounts();
  const month = today.slice(0, 7);
  const result = useMemo((): UnusualResult | null => {
    try { return unusualExpenses(data, currency, month, today); } catch { return null; }
  }, [data, currency, month, today]);
  return <section className="panel unusual-card" aria-labelledby="unusual-title" data-testid="unusual">
    <h2 className="stat-label" id="unusual-title">Pengeluaran gak biasa</h2>
    {!result ? <p className="notice warning" role="alert">Pengeluaran gak biasa belum dapat dicek.</p>
      : result.total === 0
        ? <p className="stat-foot" data-testid="unusual-empty">Belum ada pengeluaran {currency} bulan ini yang jauh di atas biasanya.</p>
        : <>
          <ul className="unusual-list" data-testid="unusual-list" data-count={result.total}>
            {result.items.map(item => <li key={item.id} className="unusual-item" data-testid="unusual-item" data-id={item.id} data-amount={hidden ? undefined : item.amount} data-typical={hidden ? undefined : item.typical}>
              <span className="unusual-what">
                <strong>{item.category}</strong>
                <span className="unusual-when">{hidden || !item.note ? formatDate(item.date) : `${formatDate(item.date)} · ${item.note}`}</span>
              </span>
              <span className="unusual-amount">
                <strong><PrivateAmount value={item.amount} currency={currency} /></strong>
                <span className="unusual-times">{hidden ? 'jauh di atas biasanya' : <>{`sekitar ${item.times.toLocaleString('id-ID')}× biasanya (`}<PrivateAmount value={item.typical} currency={currency} />)</>}</span>
              </span>
            </li>)}
          </ul>
          {result.total > result.items.length && <p className="stat-foot" data-testid="unusual-more">{`Ada ${result.total - result.items.length} lagi yang lebih kecil bedanya.`}</p>}
        </>}
    <p className="field-help">{`Ditandai kalau satu pengeluaran setidaknya ${UNUSUAL_FACTOR} kali nilai tengah kategori yang sama dalam 6 bulan sebelum bulan ini, setelah ada minimal ${UNUSUAL_MIN_SAMPLES} catatan. Hanya tanda; catatannya tidak diubah.`}</p>
  </section>;
}
