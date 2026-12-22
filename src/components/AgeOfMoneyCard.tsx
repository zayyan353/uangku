import { useMemo } from 'react';
import { ageOfMoney } from '../lib/ageOfMoney';
import type { Currency } from '../lib/finance';
import type { SourceDocument } from '../lib/sourceModel';

export default function AgeOfMoneyCard({ data, currency, today }: { data: SourceDocument; currency: Currency; today: string }) {
  const value = useMemo(() => {
    try {
      const age = ageOfMoney(data, currency, today);
      return age === null ? { text: 'Belum cukup data', empty: true } : { text: `${age} hari`, empty: false };
    } catch {
      return { text: 'Umur uang belum dapat dihitung', empty: true };
    }
  }, [data, currency, today]);

  return <section className="panel age-of-money" aria-labelledby="age-of-money-title">
    <h2 className="stat-label" id="age-of-money-title">Umur uang</h2>
    <strong className={`stat-value${value.empty ? ' is-empty' : ''}`}>{value.text}</strong>
    <p className="stat-foot">Rata-rata waktu dari uang diterima sampai dipakai untuk sepuluh pengeluaran terakhir yang dapat ditelusuri di semua rekening {currency}.</p>
  </section>;
}
