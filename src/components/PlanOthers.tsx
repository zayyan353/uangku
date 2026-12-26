import { useDeferredValue } from 'react';
import { AlarmClock, CalendarCheck, CalendarDays, CalendarHeart, CalendarPlus, ChartPie, ChevronLeft, ChevronRight, CircleDollarSign, Clock, Coins, CreditCard, Eye, FileText, Gauge, GraduationCap, HandCoins, Hourglass, Leaf, LifeBuoy, ListChecks, Lock, MapPin, Mountain, NotebookPen, Package, Percent, Plane, Scale, ScissorsLineDashed, Split, Store, Tag, Target, TrendingUp, Trophy, Users, type LucideIcon } from 'lucide-react';
import { PLAN_FIGURES, type PlanSource } from '../hooks/usePlanFigures';
import { useUsedPlans } from '../hooks/useUsedPlans';
import { othersOf, planRow, type PlanId, type PlanRow } from '../lib/planRows';
import { PrivateAmount } from './PrivacyAmounts';

interface Need { label: string; rows: readonly { id: PlanId; icon: LucideIcon; text: string }[] }

/** MW-390: what is not in use yet, by what it is good for. `text` says what the part does, no more than it does. */
export const NEEDS: readonly Need[] = [
  { label: 'Biar gak boros', rows: [
    { id: 'anggaran-mingguan', icon: CalendarDays, text: 'Satu batas belanja per minggu' },
    { id: 'anggaran-tag', icon: Tag, text: 'Misalnya batas buat #liburan' },
    { id: 'target-hemat', icon: ScissorsLineDashed, text: 'Kurangi satu kategori sekian persen' },
    { id: 'pantau-tempat', icon: Eye, text: 'Misalnya batas khusus GoFood' },
    { id: 'tanpa-jajan', icon: Leaf, text: 'Hitung hari kamu gak jajan' },
    { id: 'kebutuhan', icon: Scale, text: 'Bandingkan dengan aturan 50/30/20' },
  ] },
  { label: 'Buat nabung', rows: [
    { id: 'tabungan', icon: Target, text: 'Kumpulkan uang buat satu tujuan' },
    { id: 'dana-darurat', icon: LifeBuoy, text: 'Simpanan buat hidup beberapa bulan' },
    { id: 'aturan-nabung', icon: ListChecks, text: 'Hitung yang bisa disisihkan' },
    { id: 'tantangan-52', icon: Trophy, text: 'Setoran naik sedikit tiap minggu' },
    { id: 'pembulatan', icon: Coins, text: 'Kalau tiap belanja dibulatkan' },
    { id: 'kebebasan', icon: Mountain, text: 'Uang yang cukup buat berhenti kerja' },
  ] },
  { label: 'Tagihan, gaji, dan utang', rows: [
    { id: 'utang', icon: HandCoins, text: 'Sisa cicilan dan kapan lunas' },
    { id: 'patungan', icon: Users, text: 'Siapa masih utang ke siapa' },
    { id: 'kartu-kredit', icon: CreditCard, text: 'Tagihan sekarang dan yang berikutnya' },
    { id: 'jatuh-tempo', icon: AlarmClock, text: 'Semua tanggalnya ke Kalender iPhone' },
    { id: 'gajian', icon: CalendarCheck, text: 'Anggaran mulai dari tanggal gajian' },
    { id: 'pembagi-gaji', icon: Split, text: 'Usulan bagi gaji begitu tercatat' },
  ] },
  { label: 'Kuliah dan jalan-jalan', rows: [
    { id: 'semester', icon: GraduationCap, text: 'Bandingkan dengan semester lalu' },
    { id: 'acara', icon: Plane, text: 'Total belanja satu acara' },
  ] },
  { label: 'Lihat lebih dalam', rows: [
    { id: 'rekap-tahunan', icon: CalendarHeart, text: 'Satu tahun dalam beberapa kartu' },
    { id: 'tempat-teratas', icon: Store, text: 'Di mana uangmu paling banyak habis' },
    { id: 'tempat-sering', icon: MapPin, text: 'Dari lokasi di catatanmu' },
    { id: 'pemasukan', icon: CircleDollarSign, text: 'Uangmu datang dari mana saja' },
    { id: 'perkiraan-pemasukan', icon: CalendarPlus, text: 'Kira-kira masuk berapa bulan depan' },
    { id: 'umur-uang', icon: Hourglass, text: 'Berapa lama uangmu bertahan' },
    { id: 'inflasi', icon: TrendingUp, text: 'Kenaikan harga yang kamu bayar' },
    { id: 'refleksi', icon: NotebookPen, text: 'Empat pertanyaan tiap bulan' },
    { id: 'harga-per-pakai', icon: Package, text: 'Barang mahal, berapa sekali pakai' },
    { id: 'jam-kerja', icon: Clock, text: 'Belanja dihitung sebagai jam kerja' },
    { id: 'laporan-sendiri', icon: FileText, text: 'Pilih sendiri apa yang dihitung' },
  ] },
  { label: 'Dompet dan aset', rows: [
    { id: 'portofolio', icon: ChartPie, text: 'Kripto, reksa dana, dan saham' },
    { id: 'bunga', icon: Percent, text: 'Perkiraan bunga dan hasil deposito' },
    { id: 'saldo-minimum', icon: Gauge, text: 'Tanda kalau saldo terlalu tipis' },
    { id: 'kunci-bulan', icon: Lock, text: 'Jaga bulan yang sudah cocok' },
  ] },
];

/** A part that already works says its figure, which tells more than a sentence about it. */
function OwnFigure({ read, source, text }: { read: (typeof PLAN_FIGURES)[PlanId]; source: PlanSource; text: string }) {
  const figure = read!(source);
  if (!figure) return <>{text}</>;
  return <>{figure.text}{figure.amount !== undefined && <>{figure.text && ' '}<PrivateAmount value={figure.amount} currency={figure.currency ?? source.currency} /></>}</>;
}

/** The page behind “Fitur lain”: every part of `all` that is not in a list yet, in the rows of “Hari ini”. */
export default function PlanOthers({ rows: all, source: wanted, onOpen }: { rows: readonly PlanRow[]; source: PlanSource; onOpen: (id: PlanId) => void }) {
  const used = useUsedPlans(), source = useDeferredValue(wanted, null);
  const others = new Set(othersOf(all, used).map(row => row.id));
  if (!others.size) return <p className="today-empty">Semua fitur di sini sudah kamu pakai.</p>;
  return <div className="plan-needs" data-testid="plan-needs" data-ready={source ? 'true' : undefined}>{NEEDS.map(need => {
    const rows = need.rows.filter(row => others.has(row.id));
    return rows.length > 0 && <section key={need.label} className="today-section" aria-label={need.label} data-testid="plan-need"><h2>{need.label}</h2>
      <ul className="today-rows">{rows.map(({ id, icon: Icon, text }) => {
        const read = PLAN_FIGURES[id];
        return <li key={id}><button type="button" className="today-row" data-testid="plan-other" data-plan={id} onClick={() => onOpen(id)}>
          <span className="today-row-icon" aria-hidden="true"><Icon size={18} /></span>
          {/* Until the figure is known the line keeps its place, unseen, so its words do not change under the eye. */}
          <span className="today-row-name"><strong>{planRow(id)!.label}</strong><span>{!read ? text : source ? <OwnFigure read={read} source={source} text={text} /> : <span className="is-waiting">{text}</span>}</span></span>
          <ChevronRight size={18} aria-hidden="true" /></button></li>;
      })}</ul></section>;
  })}</div>;
}

/** The link above the title: back to “Fitur lain” for a part that is still there, otherwise to the list that has it. */
export function PlanBack({ row, home, onBack }: { row: PlanRow; home: string; onBack: (others: PlanId | null) => void }) {
  const others = othersOf([row], useUsedPlans()).length ? row.group === 'dompet' ? 'lain-dompet' : 'lain' : null;
  return <button type="button" className="text-link plan-back" data-testid="plan-back" onClick={() => onBack(others)}><ChevronLeft size={18} aria-hidden="true" /> {others ? 'Fitur lain' : home}</button>;
}
