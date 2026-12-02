import { useMemo } from 'react';
import { FI_MIN_MONTHS, financialIndependenceTarget } from '../lib/financialIndependence';
import type { Currency } from '../lib/finance';
import { monthLabel } from '../lib/historyView';
import type { SourceDocument } from '../lib/sourceModel';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';

/** MW-159a: a rough financial-independence number per currency, read-only. */
export default function FinancialIndependenceCard({ data, currency, today }: { data: SourceDocument; currency: Currency; today: string }) {
  const { hidden } = usePrivacyAmounts();
  const result = useMemo(() => {
    try { return financialIndependenceTarget(data, currency, today); } catch { return null; }
  }, [data, currency, today]);
  const months = result?.months ?? [];
  const range = months.length ? `${monthLabel(months[0])}–${monthLabel(months[months.length - 1])}` : '';

  return <section className="panel fi-target" aria-labelledby="fi-target-title" data-testid="fi-target">
    <h2 className="stat-label" id="fi-target-title">Angka kebebasan finansial</h2>
    <strong className="stat-value" data-testid="fi-target-value" data-amount={hidden || result?.target == null ? undefined : result.target}>
      {!result ? 'Belum dapat dihitung' : result.target === null ? 'Belum cukup data' : <PrivateAmount value={result.target} currency={currency} />}
    </strong>
    {result?.monthlyMedian != null
      ? <p className="stat-foot" data-testid="fi-target-basis" data-amount={hidden ? undefined : result.monthlyMedian}>Median pengeluaran bulanan <PrivateAmount value={result.monthlyMedian} currency={currency} /> dari {months.length} bulan penuh ({range}) × 12 ÷ 4%.</p>
      : result && <p className="stat-foot" data-testid="fi-target-basis">Butuh catatan minimal {FI_MIN_MONTHS} bulan penuh di rekening {currency}{months.length ? `; baru ${months.length} bulan` : ''}.</p>}
    <p className="stat-foot">Kira-kira modal yang cukup menutup pengeluaran rutinmu bila setiap tahun ditarik 4% darinya. Hanya pengeluaran terkonfirmasi di rekening dan e-wallet {currency}; kategori Investasi tidak dihitung sebagai biaya hidup. Patokan kasar, bukan saran keuangan.</p>
  </section>;
}
