import { useMemo } from 'react';
import { ageOfMoneyDetail } from '../lib/ageOfMoney';
import type { Currency } from '../lib/finance';
import type { SourceDocument } from '../lib/sourceModel';
import HowCounted from './HowCounted';
import PlanHero from './PlanHero';
import { useOwnPage } from '../hooks/useFold';

export default function AgeOfMoneyCard({ data, currency, today }: { data: SourceDocument; currency: Currency; today: string }) {
  const value = useMemo(() => {
    try {
      const detail = ageOfMoneyDetail(data, currency, today);
      // MW-304: say what the number means, or what is still missing before there is one.
      if (detail.age !== null) return { text: `${detail.age} hari`, empty: false,
        short: 'Rata-rata lama uangmu di rekening sebelum dipakai.',
        note: `Uang yang kamu pakai belakangan ini rata-rata sudah ${detail.age} hari ada di rekening sebelum dipakai. Makin panjang angkanya, makin longgar jarak antara uang masuk dan uang dipakai.` };
      if (detail.undated) return { text: 'Belum cukup data', empty: true,
        short: 'Ada transfer yang tanggalnya belum diketahui.',
        note: `Ada transfer di dompet ${currency} yang tanggal postingnya belum diketahui, jadi urutan uang masuk dan keluar belum bisa disusun.` };
      return { text: 'Belum cukup data', empty: true,
        short: `Baru ${detail.traced} dari ${detail.needed} pengeluaran yang bisa ditelusuri asal uangnya.`,
        note: `Baru ${detail.traced} dari ${detail.needed} pengeluaran yang bisa ditelusuri asal uangnya. Pengeluaran yang masih memakai saldo awal belum dihitung, karena tanggal masuk uangnya tidak diketahui.` };
    } catch {
      return { text: 'Umur uang belum dapat dihitung', empty: true, short: '', note: '' };
    }
  }, [data, currency, today]);

  const own = useOwnPage();
  return <section className="panel age-of-money" aria-labelledby="age-of-money-title">
    <h2 className="stat-label" id="age-of-money-title">Umur uang</h2>
    {own && !value.empty ? <PlanHero label="Rata-rata umur uangmu" testId="age-of-money" value={value.text} /> : <strong className={`stat-value${value.empty ? ' is-empty' : ''}`}>{value.text}</strong>}
    <HowCounted note={value.short}>
      {value.note && <p className="field-help" data-testid="age-of-money-note">{value.note}</p>}
      <p className="stat-foot">Rata-rata waktu dari uang diterima sampai dipakai untuk sepuluh pengeluaran terakhir yang dapat ditelusuri di semua rekening {currency}.</p>
    </HowCounted>
  </section>;
}
