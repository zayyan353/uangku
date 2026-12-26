import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// MW-69: tampilan tetap ditulis di styles.css. Atribut style hanya untuk nilai yang dihitung dari data
// (panjang bilah dan warna kategori), yang tidak bisa ditulis sebagai kelas.
const ALLOWED: Record<string, number> = {
  'App.tsx': 3, // bilah anggaran total, titik warna kategori, bilah anggaran per kategori
  'components/MerchantWatchCard.tsx': 1, // panjang bilah batas per tempat belanja
  'components/MonthlyTrendPanel.tsx': 2, // panjang bilah tren bulanan, tinggi batang grafik tren (MW-201a)
  'components/PaySplitCard.tsx': 1, // lebar bagian di bilah pembagi gaji
  'components/PlanHero.tsx': 1, // jumlah huruf angka utama, untuk ukuran hurufnya (MW-396)
  'components/WeeklyRecapCard.tsx': 1, // tinggi bilah rekap mingguan
  'components/SpendingCalendar.tsx': 1, // panjang bilah pola hari boros
  'components/CustomReportsCard.tsx': 1, // panjang bilah laporan buatan sendiri
  'components/ScopeBudgetsCard.tsx': 1, // panjang bilah batas per tag atau dompet
  'components/WeeklyBudgetCard.tsx': 1, // panjang bilah anggaran mingguan
  'components/ValueHistoryList.tsx': 1, // panjang batang riwayat kekayaan bersih dan portofolio (MW-184b)
};

function sources(dir: URL, prefix = ''): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory()
    ? sources(new URL(`${entry.name}/`, dir), `${prefix}${entry.name}/`)
    : entry.name.endsWith('.tsx') && !entry.name.endsWith('.test.tsx') ? [`${prefix}${entry.name}`] : []);
}

describe('inline styles', () => {
  it('appear only where the value comes from data', () => {
    const root = new URL('./', import.meta.url);
    const counts = Object.fromEntries(sources(root)
      .map(file => [file, (readFileSync(new URL(file, root), 'utf8').match(/\bstyle=\{/g) ?? []).length] as const)
      .filter(([, count]) => count > 0));
    expect(counts).toEqual(ALLOWED);
  });
});
