import { AlarmClock, CalendarCheck, CalendarDays, CalendarHeart, CalendarPlus, ChartPie, CircleDollarSign, Clock, Coins, CreditCard, Eye, FileText, Gauge, GraduationCap, HandCoins, Hourglass, Leaf, LifeBuoy, ListChecks, Lock, MapPin, Mountain, NotebookPen, Package, Percent, Plane, Scale, ScissorsLineDashed, Split, Store, Tag, Target, TrendingUp, Trophy, Users, type LucideIcon } from 'lucide-react';
import type { PlanId } from '../lib/planRows';

interface NeedRow { id: PlanId; icon: LucideIcon; text: string; hint?: string }
interface Need { label: string; rows: readonly NeedRow[] }

/** MW-390: what is not in use yet, by what it is good for. `text` says what the part does, no more than it does.
 *  MW-392: `hint` is the one sentence on the page of a part nobody has filled in yet. */
export const NEEDS: readonly Need[] = [
  { label: 'Biar gak boros', rows: [
    { id: 'anggaran-mingguan', icon: CalendarDays, text: 'Satu batas belanja per minggu',
      hint: 'Pasang batas belanja per minggu, kalau sebulan terasa kejauhan.' },
    { id: 'anggaran-tag', icon: Tag, text: 'Misalnya batas buat #liburan' },
    { id: 'target-hemat', icon: ScissorsLineDashed, text: 'Kurangi satu kategori sekian persen',
      hint: 'Pilih satu kategori yang mau dikurangi, lalu lihat kemajuannya bulan ini.' },
    { id: 'pantau-tempat', icon: Eye, text: 'Misalnya batas khusus GoFood',
      hint: 'Pasang batas buat satu tempat, misalnya GoFood atau kantin.' },
    { id: 'tanpa-jajan', icon: Leaf, text: 'Hitung hari kamu gak jajan' },
    { id: 'kebutuhan', icon: Scale, text: 'Bandingkan dengan aturan 50/30/20' },
  ] },
  { label: 'Buat nabung', rows: [
    { id: 'tabungan', icon: Target, text: 'Kumpulkan uang buat satu tujuan',
      hint: 'Pilih tujuan dan tanggalnya, nanti ketahuan perlu nabung berapa.' },
    { id: 'dana-darurat', icon: LifeBuoy, text: 'Simpanan buat hidup beberapa bulan',
      hint: 'Pilih mau aman berapa bulan dan rekening mana yang menyimpannya.' },
    { id: 'aturan-nabung', icon: ListChecks, text: 'Hitung yang bisa disisihkan',
      hint: 'Aturan nabung butuh satu target tabungan dulu.' },
    { id: 'tantangan-52', icon: Trophy, text: 'Setoran naik sedikit tiap minggu',
      hint: 'Mulai kecil, lalu naik sedikit tiap minggu sampai setahun.' },
    { id: 'pembulatan', icon: Coins, text: 'Kalau tiap belanja dibulatkan' },
    { id: 'kebebasan', icon: Mountain, text: 'Uang yang cukup buat berhenti kerja' },
  ] },
  { label: 'Tagihan, gaji, dan utang', rows: [
    { id: 'utang', icon: HandCoins, text: 'Sisa cicilan dan kapan lunas',
      hint: 'Catat cicilanmu, nanti kelihatan sisanya dan kapan lunas.' },
    { id: 'patungan', icon: Users, text: 'Siapa masih utang ke siapa',
      hint: 'Catat yang dibagi bareng teman, nanti ketahuan siapa utang ke siapa.' },
    { id: 'kartu-kredit', icon: CreditCard, text: 'Tagihan sekarang dan yang berikutnya',
      hint: 'Catat belanjanya dari satu dompet, dan pembayaran tagihannya sebagai transfer ke dompet itu.' },
    { id: 'jatuh-tempo', icon: AlarmClock, text: 'Semua tanggalnya ke Kalender iPhone',
      hint: 'Belum ada tanggal jatuh tempo. Tanggalnya diambil dari cicilan dan kartu kredit.' },
    { id: 'gajian', icon: CalendarCheck, text: 'Anggaran mulai dari tanggal gajian',
      hint: 'Isi tanggal gajianmu, nanti anggaran dihitung dari gajian ke gajian.' },
    { id: 'pembagi-gaji', icon: Split, text: 'Usulan bagi gaji begitu tercatat' },
  ] },
  { label: 'Kuliah dan jalan-jalan', rows: [
    { id: 'semester', icon: GraduationCap, text: 'Bandingkan dengan semester lalu',
      hint: 'Catat biaya tiap awal semester, lalu bandingkan dengan semester lalu.' },
    { id: 'acara', icon: Plane, text: 'Total belanja satu acara',
      hint: 'Isi tanggal acaranya, semua belanja di hari itu dijumlahkan jadi satu.' },
  ] },
  { label: 'Lihat lebih dalam', rows: [
    { id: 'rekap-tahunan', icon: CalendarHeart, text: 'Satu tahun dalam beberapa kartu' },
    { id: 'tempat-teratas', icon: Store, text: 'Di mana uangmu paling banyak habis' },
    { id: 'tempat-sering', icon: MapPin, text: 'Dari lokasi di catatanmu',
      hint: 'Belum ada tempat yang tercatat cukup sering. Simpan lokasi waktu mencatat transaksi.' },
    { id: 'pemasukan', icon: CircleDollarSign, text: 'Uangmu datang dari mana saja' },
    { id: 'perkiraan-pemasukan', icon: CalendarPlus, text: 'Kira-kira masuk berapa bulan depan' },
    { id: 'umur-uang', icon: Hourglass, text: 'Berapa lama uangmu bertahan' },
    { id: 'inflasi', icon: TrendingUp, text: 'Kenaikan harga yang kamu bayar' },
    { id: 'refleksi', icon: NotebookPen, text: 'Empat pertanyaan tiap bulan' },
    { id: 'harga-per-pakai', icon: Package, text: 'Barang mahal, berapa sekali pakai',
      hint: 'Catat barangnya, lalu tekan “+1 pakai” tiap kali kamu pakai.' },
    { id: 'jam-kerja', icon: Clock, text: 'Belanja dihitung sebagai jam kerja',
      hint: 'Isi upah per jam, nanti belanjamu terbaca sebagai jam kerja.' },
    { id: 'laporan-sendiri', icon: FileText, text: 'Pilih sendiri apa yang dihitung' },
  ] },
  { label: 'Dompet dan aset', rows: [
    { id: 'portofolio', icon: ChartPie, text: 'Kripto, reksa dana, dan saham',
      hint: 'Catat tiap beli dan jual, nanti kelihatan untung ruginya.' },
    { id: 'bunga', icon: Percent, text: 'Perkiraan bunga dan hasil deposito',
      hint: 'Isi bunga per tahun dan pajaknya, nanti bunga bulan ini diperkirakan.' },
    { id: 'saldo-minimum', icon: Gauge, text: 'Tanda kalau saldo terlalu tipis',
      hint: 'Pilih dompet dan batas bawahnya, nanti ada tanda kalau saldonya mendekati.' },
    { id: 'kunci-bulan', icon: Lock, text: 'Jaga bulan yang sudah cocok' },
  ] },
];

const ROWS = new Map(NEEDS.flatMap(need => need.rows.map(row => [row.id, row] as const)));
export const needRow = (id: PlanId | null): NeedRow | undefined => id ? ROWS.get(id) : undefined;
