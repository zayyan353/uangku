import { useMemo, useState } from 'react';
import { currencyScale } from '../lib/currencyCatalog';
import { formatMoney, type Currency } from '../lib/finance';
import { roundUpSavings, roundUpSteps, type RoundUpResult } from '../lib/roundUp';
import type { CardTransfer } from '../lib/cardTransfer';
import type { SourceDocument } from '../lib/sourceModel';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';

interface Props { data: SourceDocument; currency: Currency; today: string; onRecord?: (fill: CardTransfer) => void }

/** MW-197b: the rounded-up sum as a transfer to an account the user picks; they check it and save it themselves. */
export function roundUpTransfer(currency: Currency, amount: number, step: string): CardTransfer {
  return { currency, amount, name: 'Sisihkan hasil pembulatan', note: `Sisihkan hasil pembulatan ke ${step}`,
    notice: 'Formulir transfer diisi dari Hitungan pembulatan dengan jumlah bulan ini dan tanggal hari ini. Pilih rekening tabungannya, cek dompet asalnya, lalu simpan.' };
}

/**
 * MW-197a “Hitungan pembulatan”: how much this month's purchases would set aside if each were rounded up.
 * Only a sum; the chosen step is not stored and nothing is recorded or moved.
 */
export default function RoundUpCard({ data, currency, today, onRecord }: Props) {
  const { hidden } = usePrivacyAmounts();
  const steps = roundUpSteps(currency);
  const [picked, setPicked] = useState<{ currency: Currency; step: number } | null>(null);
  const step = picked?.currency === currency ? picked.step : steps[Math.min(1, steps.length - 1)];
  const month = today.slice(0, 7);
  const result = useMemo((): RoundUpResult | null => {
    try { return roundUpSavings(data, currency, month, step); } catch { return null; }
  }, [data, currency, month, step]);
  // The rounding steps are fixed choices, not the user's money, but privacy mode still keeps every currency amount out of view.
  const stepLabel = (value: number) => hidden ? `${(value / currencyScale(currency)).toLocaleString('id-ID')} ${currency}` : formatMoney(value, currency);
  const stepText = stepLabel(step);
  return <section className="panel round-up-card" aria-labelledby="round-up-title" data-testid="round-up">
    <h2 className="stat-label" id="round-up-title">Hitungan pembulatan</h2>
    <div className="field round-up-pick">
      <label htmlFor="round-up-step">Bulatkan tiap belanja ke</label>
      <select id="round-up-step" className="field-input" value={step} onChange={event => setPicked({ currency, step: Number(event.target.value) })}>
        {steps.map(value => <option key={value} value={value}>{stepLabel(value)}</option>)}
      </select>
    </div>
    {!result ? <p className="notice warning" role="alert">Hitungan pembulatan belum dapat dibuat.</p>
      : result.count === 0
        ? <p className="stat-foot" data-testid="round-up-result">Belum ada belanja {currency} bulan ini yang perlu dibulatkan ke {stepText}.</p>
        : <p className="round-up-result" data-testid="round-up-result" data-amount={hidden ? undefined : result.saved} data-count={result.count}>
          Kalau tiap belanja bulan ini dibulatkan ke {stepText}, kamu bisa menyisihkan <strong><PrivateAmount value={result.saved} currency={currency} /></strong> dari {result.count} transaksi.
        </p>}
    {onRecord && result && result.saved > 0 && <button type="button" className="button secondary small round-up-record" data-testid="round-up-record"
      onClick={() => onRecord(roundUpTransfer(currency, result.saved, stepText))}>Catat ke tabungan</button>}
    <p className="field-help">{onRecord
      ? 'Hanya hitungan dari pengeluaran terkonfirmasi; tidak ada uang yang dipindah. “Catat ke tabungan” membuka formulir transfer terisi yang kamu cek dan simpan sendiri.'
      : 'Hanya hitungan dari pengeluaran terkonfirmasi; tidak ada uang yang dipindah. Kalau mau, sisihkan jumlah itu sendiri ke tabungan.'}</p>
  </section>;
}
