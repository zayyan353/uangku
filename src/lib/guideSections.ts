/**
 * MW-230: isi halaman Panduan. Hanya teks; tidak membaca atau menyimpan data apa pun.
 *
 * Fitur baru cukup menambah satu objek di GUIDE_SECTIONS (atau satu baris `steps`/`notes` di bagian
 * yang cocok). Halaman, daftar isi, dan pencarian di Panduan mengikuti daftar ini sendiri.
 * Pakai nama tombol dan judul kartu persis seperti yang tertulis di aplikasi, supaya mudah dicari.
 */

import type { PlanId } from './planRows';

/** Halaman yang bisa dibuka dari tombol "Buka …" sebuah bagian. */
export type GuideTarget = 'today' | 'overview' | 'wallets' | 'transactions' | 'import';

export interface GuideSection {
  /** Unik, huruf kecil dan tanda hubung; dipakai sebagai id elemen. */
  id: string;
  title: string;
  /** Satu kalimat: fitur ini buat apa. */
  summary: string;
  /** Langkah berurutan, satu tindakan per baris. */
  steps: readonly string[];
  /** Catatan tambahan yang tidak berurutan. */
  notes?: readonly string[];
  /** Halaman tempat fitur ini berada. */
  open?: GuideTarget;
  /** Halamannya di “Rencana” atau “Dompet” pada tampilan baru. */
  plan?: PlanId;
  /** Hanya untuk satu tampilan. Bagian tanpa ini berlaku di keduanya, jadi kalimatnya tidak menyebut halaman lama. */
  look?: 'old' | 'new';
}

/** Empat langkah yang juga dipakai pengenalan singkat di data contoh. */
export const QUICK_START: readonly { title: string; text: string }[] = [
  { title: 'Mulai pakai data sendiri', text: 'Tampilan awal berisi data contoh fiktif. Pilih “Mulai pakai data sendiri” kalau sudah siap mencatat uangmu.' },
  { title: 'Tambah dompet dan saldo awal', text: 'Satu dompet untuk satu rekening atau e-wallet. Isi saldo yang ada sekarang.' },
  { title: 'Catat atau impor', text: 'Pakai “Catat transaksi” untuk satu-satu, atau “Impor mutasi” biar file dari bank yang mengisi.' },
  { title: 'Cadangkan', text: 'Catatan hanya ada di browser ini. Pilih “Cadangkan semuanya” secara berkala dan simpan filenya.' },
];

/** What the cards say, for the page that holds them in either look. */
const CARD_NOTES: readonly string[] = [
  'Angka bulan lalu di bawah kartu arus adalah pembanding. Selama bulan ini masih berjalan, bulan lalu dihitung sampai tanggal yang sama (tanggal 15 dibandingkan dengan tanggal 1–15 bulan lalu); setelah bulan selesai, dibandingkan dengan sebulan penuh. Barisnya juga menulis pengeluaran naik atau turun berapa persen dari pembanding itu.',
  'Di bawah pemasukan dan pengeluaran ada juga bulan yang sama tahun lalu, dengan pengeluaran naik atau turun berapa persen. Selama bulan ini masih berjalan, tahun lalu juga dihitung sampai tanggal yang sama. Baris ini muncul kalau tahun lalu ada pemasukan atau pengeluaran terkonfirmasi. Kalau pengeluarannya sepuluh kali lipat atau lebih, tertulis “sekitar … kali lipat”, bukan persen.',
  '“Aman dibelanjakan hari ini”: saldo rekening dan e-wallet dikurangi rutin dan cicilan yang belum dibayar bulan ini, dibagi sisa hari, lalu dibulatkan ke bawah ke rupiah utuh. Utang kartu kredit sudah ikut di saldo itu karena dompet kartunya minus, jadi tagihannya tidak disisihkan lagi.',
  '“Kelihatannya rutin”: tagihan dan pemasukan yang tampak berulang dari riwayat. Tiap tagihan dan langganan diberi perkiraan biaya setahun beserta totalnya, dan ditandai “Harga naik” bila tagihan terbarunya lebih mahal dari yang sebelumnya. Centang “Langganan” di tagihan yang memang langganan, nanti totalnya dipisah dari tagihan rutin lain seperti sewa atau cicilan. Tandanya ikut cadangan lengkap dan tidak mengubah catatan apa pun.',
  '“Pengeluaran gak biasa”: pengeluaran bulan ini yang setidaknya 3 kali nilai tengah kategori yang sama dalam 6 bulan sebelum bulan ini, setelah ada minimal 5 catatan di kategori itu. Kartunya selalu membaca bulan yang sedang berjalan, dan bilang kalau pengeluarannya belum bisa dibandingkan karena riwayat kategorinya masih kurang. Hanya tanda; catatannya tidak diubah.',
  '“Biaya hidup per hari”: pengeluaran terkonfirmasi bulan ini dibagi jumlah hari sampai hari ini, dibandingkan dengan rata-rata per hari tiga bulan penuh terakhir yang ada pengeluarannya. Angkanya dibulatkan ke rupiah utuh, bulan yang dilewati karena kosong tidak disebut, dan di minggu pertama ada catatan bahwa angkanya masih bisa banyak berubah.',
  '“Perkiraan saldo akhir bulan”: saldo hari ini ditambah pemasukan dan dikurangi pengeluaran yang masih ditunggu bulan ini: tagihan di “Rutin bulan ini” yang belum dicatat, cicilan di “Utang dan cicilan” yang belum ditandai dibayar (yang lewat tanggal tetap ikut), dan pola rutin yang ditebak dari riwayat. Pola dari riwayat yang nominalnya sama dengan rutin atau cicilan dihitung sekali. Proyeksi akhir tahun di bawahnya dibulatkan ke rupiah utuh.',
  '“Titik saldo terendah ke depan”, di kartu yang sama: saldo per hari untuk 3, 6, atau 12 bulan ke depan dari rutin, cicilan, setoran target tabungan per bulan, dan pola rutin dari riwayat. Tanggal saldo paling tipis ditandai, dan ada peringatan kalau saldonya diperkirakan minus. Belanja sekali jalan belum masuk, jadi saldo aslinya biasanya lebih rendah.',
  '“Perkiraan pemasukan bulan depan”: pemasukan yang tampak rutin dihitung untuk bulan depan (yang mingguan dihitung berapa kali jatuhnya), beserta rata-rata pemasukan tiga bulan penuh terakhir sebagai pembanding. Pemasukan sekali-sekali seperti bonus tidak masuk perkiraan. Kalau belum ada yang rutin, perkiraannya memakai rata-rata itu.',
  '“Tren” dan “Kalender pengeluaran”: naik turunnya belanja dari bulan ke bulan dan dari hari ke hari. Di “Tren”, pilih “Rentang” 1 bulan, 3 bulan, 6 bulan, 1 tahun, 2 tahun, atau semua catatan; grafiknya ada di atas tabel, dan pilihan rentang diingat di perangkat ini. Garis di bawah grafik menunjukkan selisih pemasukan dikurangi pengeluaran tiap bulan: di atas garis putus-putus berarti pemasukan lebih besar, di bawahnya berarti pengeluaran lebih besar.',
  'Di bawah “Kalender pengeluaran” ada pola belanja: rata-rata per hari dalam seminggu (hari paling boros) dan per bagian bulan (tanggal 1–10, 11–20, 21 sampai akhir).',
  '“Rasio tabungan”: berapa persen pemasukan tiap bulan yang tidak terpakai, untuk 6 atau 12 bulan, dengan rata-rata bulan yang sudah selesai. Pilihan rentangnya diingat di perangkat ini. Persennya tetap tampil saat nominal disembunyikan, rupiahnya tidak. Bulan tanpa pemasukan menulis berapa yang keluar.',
  '“Umur uang”: rata-rata waktu dari uang diterima sampai dipakai, dari sepuluh pengeluaran terakhir yang bisa ditelusuri. Pengeluaran yang masih memakai saldo awal belum bisa ditelusuri karena tanggal masuk uangnya tidak diketahui; selama kurang dari sepuluh, kartunya menyebut sudah berapa.',
  '“Angka kebebasan finansial”: perkiraan kasar, dan nilai investasimu bisa diisi di kartu itu. Pilih “Lihat kontribusi per bulan” untuk melihat berapa yang kamu sisihkan tiap bulan ke arah angka itu: pemasukan dikurangi biaya hidup, dan uang yang masuk kategori Investasi ikut dihitung sebagai disisihkan.',
  'Pada Desember dan Januari muncul rekap tahunan.',
];

export const GUIDE_SECTIONS: readonly GuideSection[] = [
  {
    id: 'hari-ini',
    look: 'new',
    title: 'Layar Hari ini',
    summary: 'Berapa yang masih aman dipakai hari ini, dan bagaimana bulan ini berjalan.',
    open: 'today',
    steps: [
      'Baca angka besar di atas: itu yang masih aman dipakai hari ini. “Lihat hitungan” menunjukkan asalnya.',
      'Lihat kalendernya. Hari yang belanjanya di bawah jatah distabilo. Tekan satu hari untuk melihat pengeluarannya.',
      'Centang tagihan di “Tagihan berikutnya” untuk mencatatnya. Formulirnya terbuka sudah terisi.',
    ],
    notes: [
      'Jatah sehari adalah batas seluruh pengeluaran bulan itu dibagi jumlah harinya. Tanpa batas itu dipakai jumlah batas per kategori, lalu rata-rata belanja tiga bulan penuh sebelumnya. Tagihan rutin dan pindah uang tidak dihitung.',
      'Tiga hari pertama tiap minggu muncul tombol besar untuk rekap minggu lalu. Sesudahnya rekap itu dibuka lewat “Lihat rekap minggu lalu”.',
      'Peringatan, misalnya anggaran yang lewat atau saldo di bawah minimum, hanya muncul kalau memang terjadi.',
    ],
  },
  {
    id: 'lembar-catat',
    look: 'new',
    title: 'Catat dengan tombol +',
    summary: 'Di HP, satu pengeluaran cukup tiga langkah.',
    open: 'today',
    steps: [
      'Tekan tombol + di tengah navigasi bawah, lalu ketik nominalnya.',
      'Pilih satu dari empat kategori yang paling sering kamu pakai.',
      'Tekan “Simpan”. Salah ketik? Pilih “Urungkan” di bawah angka besar.',
    ],
    notes: [
      '“Lengkapi” membuka formulir penuh, misalnya untuk pemasukan, tanggal lain, kategori lain, atau foto bukti.',
      '“Pindah uang”, “Impor mutasi”, dan template-mu ada di baris paling bawah lembar itu.',
    ],
  },
  {
    id: 'daftar-transaksi',
    look: 'new',
    title: 'Cari dan saring transaksi',
    summary: 'Catatan dikelompokkan per hari, dengan jumlah yang keluar hari itu.',
    open: 'transactions',
    steps: [
      'Ketik di kolom “Cari”, atau pilih Semua, Keluar, atau Masuk.',
      'Pakai “Saring” untuk dompet, kategori, tanggal, dan nominal. Yang sedang dipakai tampil sebagai label. Tekan labelnya untuk membuangnya.',
      'Tekan “Lainnya” (titik tiga) untuk “Pilih beberapa”, “Unduh CSV”, “Kelola kategori”, “Ikon kategori”, “Isi kategori otomatis”, dan “Cek kerapian data”.',
    ],
  },
  {
    id: 'layar-dompet',
    look: 'new',
    title: 'Layar Dompet',
    summary: 'Total dan garis saldo enam bulan untuk tiap mata uang, lalu dompetnya satu per satu.',
    open: 'wallets',
    steps: [
      'Tekan satu dompet untuk “Riwayat”, “Catat di dompet ini”, “Cek saldo”, dan “Atur dompet”.',
      'Buka “Semua mata uang” untuk perkiraan total dengan kurs yang kamu isi sendiri.',
      'Kelompok, mata uang, dan dompet arsip ada di paling bawah.',
    ],
    notes: [
      'Total di layar ini tidak menghitung dompet arsip.',
    ],
  },
  {
    id: 'rencana',
    look: 'new',
    title: 'Layar Rencana',
    summary: 'Satu baris untuk tiap anggaran, target, dan laporan.',
    open: 'overview',
    steps: [
      'Tekan satu baris untuk membuka isinya. Tombol di atas judulnya membawamu kembali ke tempat semula.',
      'Pilih mata uang di atas daftar. Angka tiap baris mengikutinya.',
      'Fitur yang belum pernah kamu atur ada di “Fitur lain” paling bawah, dikelompokkan menurut gunanya. Begitu diisi, barisnya pindah ke daftar ini.',
    ],
    notes: CARD_NOTES,
  },
  {
    id: 'dompet',
    title: 'Dompet dan saldo awal',
    summary: 'Dompet adalah tempat uangmu: rekening bank atau e-wallet, masing-masing satu mata uang.',
    open: 'wallets',
    steps: [
      'Buka Dompet, pilih “Tambah dompet”.',
      'Isi nama, jenis (rekening atau e-wallet), mata uang, dan saldo awal.',
      'Saldo awal adalah saldo sebelum transaksi pertama yang mau dicatat. Kalau mulai dari hari ini, pakai saldo hari ini.',
    ],
    notes: [
      'Dompet yang sudah punya riwayat bisa diarsipkan lalu diaktifkan lagi. Hapus permanen hanya untuk dompet kosong.',
      'Cash tidak dibukukan. Catatan cash lama tetap bisa dibaca lewat “Arsip cash lama”.',
      'Mata uang yang belum terlihat bisa ditambah lewat “Kelola mata uang”.',
    ],
  },
  {
    id: 'kelompok-dompet',
    title: 'Kelompok dompet',
    summary: 'Dompet dikelompokkan, misalnya Indonesia, Turki, dan Tabungan, dengan subtotal per kelompok.',
    open: 'wallets',
    steps: [
      'Di halaman Dompet, pilih “Kelompokkan dompet”.',
      'Ketik nama kelompok di samping tiap dompet. Nama yang sudah dipakai muncul sebagai saran.',
      'Pilih “Simpan kelompok”. Dompet tampil per kelompok, masing-masing dengan subtotal saldo hari ini.',
    ],
    notes: [
      'Dompet tanpa kelompok tampil paling bawah di “Tanpa kelompok”. Kosongkan nama untuk mengeluarkan dompet dari kelompoknya.',
      'Kelompok hanya label tampilan. Saldo, transaksi, dan laporan tidak berubah.',
      'Kelompok dompet ikut “Cadangkan semuanya”.',
    ],
  },
  {
    id: 'catat',
    title: 'Catat transaksi dan pindah uang',
    summary: 'Pemasukan, pengeluaran, dan perpindahan uang antar dompetmu sendiri.',
    open: 'overview',
    steps: [
      'Pilih “Catat transaksi” (di HP: tombol + di tengah navigasi bawah).',
      'Pilih jenis, dompet, nominal, tanggal, kategori, dan keterangan, lalu simpan.',
      'Untuk uang yang pindah antar dompetmu, pakai “Pindah uang”. Biaya transfer dan kurs bisa diisi di sana.',
    ],
    notes: [
      'Pindah uang tidak dihitung sebagai pemasukan atau pengeluaran.',
      'Nominal panjang dibaca ulang di bawah kolomnya (mis. Rp 2.400.000) supaya gampang dicek.',
      'Buka rincian sebuah transaksi lalu pilih “Catat lagi seperti ini” untuk mengulang transaksi yang sama hari ini.',
      'Transaksi bertanggal masa depan boleh, tapi ditampilkan terpisah dari saldo hari ini.',
    ],
  },
  {
    id: 'catat-cepat',
    title: 'Catat cepat dari iPhone',
    summary: 'Buka formulir yang sudah terisi langsung dari app Pintasan, jadi mencatat jajan cukup dua ketukan.',
    open: 'overview',
    steps: [
      'Di app Pintasan iPhone, buat pintasan baru dengan aksi Buka URL.',
      'Pilih “Salin alamat pengeluaran” atau “Salin alamat pemasukan” di bawah lalu tempel, atau tulis alamat Uangku ditambah #/catat, mis. https://zayyan353.github.io/uangku/#/catat?jenis=keluar&nominal=25000&kategori=Makan&catatan=Kopi.',
      'Jalankan pintasannya. Formulir terbuka dengan isian itu; periksa lalu pilih “Simpan transaksi”.',
    ],
    notes: [
      'Yang bisa diisi: jenis (keluar atau masuk), nominal, kategori, catatan, dan dompet (nama dompetnya). Semuanya boleh dikosongkan; spasi ditulis %20.',
      'Kalau ada yang tidak cocok, misalnya nama kategori salah ketik, formulir tetap terbuka dan menyebut bagian yang perlu kamu pilih.',
      'Tidak ada yang tersimpan sebelum kamu menekan Simpan, dan alamatnya tidak membuka formulir lagi saat halaman dimuat ulang.',
      'Pintasan membuka alamat di Safari. Di iPhone, Uangku yang dipasang di layar utama menyimpan datanya terpisah dari Safari, jadi pakai alamat ini di tempat kamu biasa mencatat.',
      'Di Android dan komputer, tekan lama (atau klik kanan) ikon Uangku yang terpasang untuk memilih Catat pengeluaran atau Catat pemasukan.',
    ],
  },
  {
    id: 'template-rutin',
    plan: 'rutin',
    title: 'Template dan “Rutin bulan ini”',
    summary: 'Simpan transaksi yang sering berulang supaya tinggal sekali klik.',
    open: 'overview',
    steps: [
      'Di formulir Catat transaksi, pilih “Simpan sebagai template”.',
      'Beri tanggal jatuh tempo tiap bulan kalau perlu (mis. kos tanggal 5).',
      'Rutin yang ada akhirnya, misalnya langganan promo tiga bulan? Di Kelola template, pilih sampai bulan apa. Sesudah bulan itu rutinnya tidak tampil lagi di daftar rutin, di tagihan yang akan datang, maupun di perkiraan saldo.',
      'Template bertanggal muncul di “Rutin bulan ini”. Pilih Catat untuk membuka formulirnya yang sudah terisi.',
      'Sudah mencatat tagihannya dengan cara lain, misalnya dari mutasi bank? Pilih “Sudah dicatat”. Tidak ada transaksi baru yang dibuat, dan “Urungkan” membatalkan tandanya.',
    ],
    notes: ['Tidak ada yang dicatat otomatis. Transaksi baru tersimpan setelah kamu menekan Simpan.'],
  },
  {
    id: 'cek-saldo',
    title: 'Cek saldo',
    summary: 'Samakan saldo di Uangku dengan saldo asli di aplikasi bank atau e-wallet.',
    open: 'wallets',
    steps: [
      'Di halaman Dompet, pilih “Cek saldo” pada dompet yang mau dicek.',
      'Ketik saldo yang terlihat sekarang di aplikasi bank atau e-wallet.',
      'Pilih bagaimana selisihnya dicatat, lalu simpan.',
    ],
    notes: [
      'Untuk e-wallet tanpa mutasi, selisihnya bisa langsung jadi satu baris pengeluaran atau pemasukan dengan kategori pilihanmu.',
      'Untuk rekening, bawaannya “Penyesuaian saldo”, yang tidak dihitung sebagai belanja.',
      'Tanggal cek terakhir tiap dompet terlihat di halaman Dompet.',
      'Kalau saldo akhir satu bulan sudah sama dengan rekening koran, kunci bulannya di kartu “Kunci bulan”. Nominal, tanggal, dan dompet transaksi bulan itu lalu tidak bisa diubah sampai kuncinya dibuka, tapi kategori dan catatan tetap bisa. Kuncinya ikut “Cadangkan semuanya”.',
    ],
  },
  {
    id: 'grafik-saldo',
    plan: 'grafik-saldo',
    title: 'Grafik saldo per dompet',
    summary: 'Lihat naik turunnya saldo satu dompet dari bulan ke bulan.',
    open: 'wallets',
    steps: [
      'Di halaman Dompet, cari “Grafik saldo per dompet”.',
      'Pilih dompetnya, lalu pilih rentang 3, 6, atau 12 bulan.',
      'Garisnya menunjukkan saldo di akhir tiap bulan dan hari ini, dengan saldo terendah dan tertinggi di bawahnya.',
    ],
    notes: [
      'Grafik hanya untuk dompet aktif di mata uang yang sedang dibuka. Pilihan dompet dan rentang diingat di perangkat ini.',
      'Saat nominal disembunyikan, garis dan angka tidak tampil; yang tersisa hanya naik atau turun.',
      'Dompet yang saldonya nol sepanjang rentang belum punya garis; grafiknya muncul setelah ada catatan yang mengubah saldo.',
    ],
  },
  {
    id: 'impor',
    title: 'Impor mutasi bank',
    summary: 'Biar file mutasi dari bank yang mengisi catatan, tanpa ketik satu-satu.',
    open: 'import',
    steps: [
      'Buka Impor mutasi dan pilih dompet tujuan dengan mata uang yang sama.',
      'Pilih format: Ziraat (XLSX), Bank Jago (PDF riwayat transaksi), atau CSV/Excel umum.',
      'Untuk CSV/Excel umum, petakan kolom tanggal, keterangan, nominal, dan saldo.',
      'Periksa pratinjau: jenis, kategori, dan baris yang mungkin dobel.',
      'Tekan Simpan. Memilih file saja belum menyimpan apa-apa.',
    ],
    notes: [
      'File maksimal 8 MiB, satu rekening dan satu mata uang per file.',
      'Di CSV/Excel umum, format tanggal, pemisah desimal, dan urutan file diberi “Pakai saran” bila isi filenya cukup jelas. Tetap cocokkan dengan tabel contoh.',
      'File tanpa kolom saldo bisa diimpor dengan mencentang “File ini tidak punya kolom saldo”; saldonya dicek sendiri sesudahnya.',
      'Dompet yang tidak punya file mutasi bisa diisi lewat “Atau tempel tabel sebagai teks” di impor CSV / Excel umum: tempel tabel dari spreadsheet, catatan, chat, atau tabel Markdown, lalu pilih kolomnya seperti file. Teksnya hanya dibaca di browser.',
      'Mengimpor file yang sama atau periode yang tumpang tindih menandai baris lama sebagai duplikat.',
      'Baris yang belum jelas jenisnya ditandai “Perlu dicek”. Pilih “Rapikan … catatan” untuk meninjaunya.',
    ],
  },
  {
    id: 'kategori',
    title: 'Kategori otomatis',
    summary: 'Uangku mengisi kategori dari aturan kata kunci dan dari kebiasaanmu sendiri.',
    open: 'transactions',
    steps: [
      'Saat file impor dibaca, kategori diisi dari aturan kata kunci dan pola bank.',
      'Kalau 5 dari 5 transaksi terakhir di tempat yang sama berkategori sama, kategorinya langsung terisi (“Riwayat saat dibaca”).',
      'Yang belum sekuat itu muncul sebagai “Saran dari riwayat”. Tekan tombolnya untuk memakai saran itu.',
      'Sesudah impor, “Isi kategori otomatis” merapikan catatan yang kategorinya masih kosong.',
      'Kalau kamu terus mengganti tebakan aturan kata kunci di satu tempat, riwayatmu yang dipakai: 5 dari 5 langsung terisi, 3 dari 5 jadi saran dulu.',
    ],
    notes: [
      'Semua kategori di pratinjau tetap bisa diubah sebelum Simpan.',
      'Pilih “Jadikan aturan” supaya keterangan yang sama selalu masuk kategori itu.',
      '“Kelola kategori” punya tab Kategori, Anggaran, Aturan, dan Berkas (ekspor dan impor pengaturan kategori).',
      'Baru mulai? Di tab Kategori, pilih paket Pelajar, Pekerja, atau Perantau lalu “Tambahkan paket” dan “Simpan pengaturan”.',
    ],
  },
  {
    id: 'transfer-antar-dompet',
    title: 'Transfer antar dompet',
    summary: 'Uang yang cuma numpang lewat antar dompetmu jangan dihitung pemasukan atau pengeluaran.',
    open: 'wallets',
    steps: [
      'Kalau ada pasangan uang keluar dan masuk yang nominalnya sama, halaman Dompet menampilkan pemberitahuan.',
      'Pilih “Periksa” untuk melihat daftar pasangannya.',
      'Pilih “Gabung jadi transfer” kalau memang cuma pindah dompet, atau “Bukan transfer” kalau bukan.',
    ],
    notes: ['Pasangan yang punya calon lain diberi tanda “Pastikan pasangannya benar”.', 'Salah gabung? Pilih “Urungkan” di pesan yang muncul, selama belum ada perubahan lain. “Bukan transfer” menyembunyikan pasangan sampai Uangku dibuka lagi.'],
  },
  {
    id: 'riwayat',
    title: 'Halaman Transaksi',
    summary: 'Semua catatan, lengkap dengan pencarian dan filter.',
    open: 'transactions',
    steps: [
      'Pilih periode di atas: satu bulan atau “Seluruh catatan”.',
      'Cari keterangan, kategori, atau nominal di kolom pencarian.',
      'Saring per dompet, jenis, atau kategori. Kategori yang sudah dihapus dari pengaturan tapi masih dipakai catatan lama ada di bagian “Tidak ada lagi di pengaturan” pada filter kategori. Pilih beberapa baris untuk memberi kategori sekaligus.',
      'Buka “Filter lanjutan” untuk menyaring nominal dari dan sampai, atau tanggal dari dan sampai. Rentang tanggal boleh melewati beberapa bulan.',
      'Ketuk atau klik judul transaksi untuk melihat rincian, mengubah, atau mencatatnya lagi.',
      'Salah hapus, salah ubah, atau salah kategori? Tekan “Urungkan” di pesan yang muncul sesudahnya. Pesannya tidak hilang selama ditunjuk atau dipilih dengan keyboard. Transaksi dari mutasi bank tidak bisa diurungkan dengan cara ini.',
    ],
  },
  {
    id: 'pecah-struk',
    title: 'Pecah struk',
    summary: 'Satu struk belanja dibagi ke beberapa kategori, misalnya makanan dan alat mandi.',
    open: 'transactions',
    steps: [
      'Di Transaksi, ketuk nominal sebuah pengeluaran untuk membuka “Rincian transaksi”, lalu pilih “Pecah struk”.',
      'Isi kategori dan nominal tiap baris. Selama nominal baris pertama belum diketik, baris itu menyimpan sisanya sendiri, jadi cukup isi baris lain. “Tambah baris” mengisi sisa yang belum dibagi. Jumlah semua baris harus sama dengan nominal transaksi.',
      'Pilih “Simpan pecahan”. Baris transaksinya lalu menulis “Dipecah” dengan kategori-kategorinya.',
    ],
    notes: [
      'Catatan transaksinya sendiri tidak berubah. Semua kartu yang memakai kategori menghitung tiap baris di kategorinya, dari laporan dan anggaran sampai refleksi bulanan, rekap mingguan, hari tanpa jajan, aturan nabung, dan acara.',
      'Pengeluaran gak biasa dan inflasi pribadi tetap melihat struknya utuh, karena keduanya membandingkan harga satu belanja.',
      'Kalau nominal transaksinya diubah, pecahannya tidak dihitung lagi sampai diubah lewat “Ubah pecahan”. “Hapus pecahan” mengembalikan transaksi ke kategorinya.',
      'Pecahan struk ikut tersimpan di “Cadangkan semuanya” dan pulih bersama isi lainnya.',
    ],
  },
  {
    id: 'foto-bukti',
    title: 'Foto bukti',
    summary: 'Tempel foto struk atau bukti transfer ke transaksi yang sudah tercatat.',
    open: 'transactions',
    steps: [
      'Di Transaksi, ketuk judul transaksi yang ingin diberi foto, lalu pilih “Tambah foto” di bagian “Foto bukti”.',
      'Ambil foto atau pilih dari galeri. Fotonya langsung tersimpan, tanpa menunggu “Simpan transaksi”.',
      'Ketuk foto kecilnya untuk melihat ukuran besar, atau tombol tempat sampah di sebelahnya untuk menghapusnya.',
    ],
    notes: [
      'Paling banyak 3 foto per transaksi. Tiap foto dikecilkan di browser ini sampai paling besar 200 KB, jadi tulisan di struk tetap terbaca tetapi ruangnya hemat. Lokasi dan data kamera di dalam foto ikut terbuang.',
      'Semua foto bersama paling besar 24 MiB, cukup untuk paling sedikit sekitar 90 foto. Foto struk biasa lebih kecil, jadi biasanya muat lebih banyak. Bagian “Foto bukti” menulis berapa yang sudah terpakai.',
      'Foto disimpan di browser ini, terpisah dari catatan, dan ikut file “Cadangkan semuanya”. Memulihkan file yang berisi foto mengganti semua foto di browser ini dengan foto dari file.',
      'Saat mode privasi menyala, fotonya tidak ditampilkan, hanya jumlahnya.',
      'Kalau sebuah foto ditolak karena formatnya, misalnya HEIC, simpan ulang sebagai JPEG lalu pilih lagi.',
    ],
  },
  {
    id: 'lokasi-transaksi',
    title: 'Lokasi transaksi',
    summary: 'Simpan tempat kamu mencatat, lalu lihat tempat yang paling sering kamu datangi.',
    open: 'transactions',
    steps: [
      'Saat mencatat pengeluaran atau pemasukan, tekan “Simpan lokasi sekarang” di bagian “Lokasi”. Browser minta izin dulu; lokasinya ikut tersimpan saat kamu menekan “Simpan transaksi”.',
      'Buka “Tempat yang sering didatangi”. Transaksi yang dicatat dalam jarak 100 m dihitung satu tempat, dan tempat muncul setelah ada 3 transaksi.',
      'Kalau tempat itu sudah punya minimal 3 transaksi dengan kategori sama, form menampilkan “Saran dari tempat ini”. Ketuk kategorinya untuk memakainya.',
    ],
    notes: [
      'Lokasi hanya dibaca saat kamu menekan tombolnya, tidak pernah di latar belakang. Titiknya disimpan persis seperti yang diberi browser, tanpa peta dan tanpa dikirim ke mana pun.',
      'Lokasi ikut file “Cadangkan semuanya”. Siapa pun yang membuka file itu bisa melihat titiknya, jadi simpan filenya di tempat yang aman.',
      'Hapus lokasi sebuah transaksi lewat tombol “Hapus lokasi” di formnya. Kalau izin lokasi ditolak, izinkan lagi di pengaturan situs browser.',
      'Saat mode privasi menyala, nama tempat dan akurasinya tidak ditampilkan.',
    ],
  },
  {
    id: 'kecualikan-laporan',
    title: 'Kecualikan dari laporan',
    summary: 'Transaksi yang jarang terjadi, misalnya beli laptop, tiket pulang, atau uang titipan, tidak mengacaukan kategori, anggaran, dan tren.',
    open: 'transactions',
    steps: [
      'Di Transaksi, ketuk nominal sebuah pengeluaran atau pemasukan untuk membuka “Rincian transaksi”, lalu pilih “Kecualikan dari laporan”.',
      'Baris transaksinya lalu menulis “Tidak masuk laporan”. “Hitung lagi di laporan” di rincian yang sama mengembalikannya.',
    ],
    notes: [
      'Uang masuk, uang keluar, dan semua saldo tetap menghitungnya, karena uangnya memang keluar atau masuk rekening.',
      'Total kategori, pemasukan dan pengeluaran terkonfirmasi, anggaran, saran anggaran, tren bulanan, dan rasio tabungan tidak menghitungnya. Rincian arus uang menulis berapa yang dikecualikan pada periode itu.',
      'Kartu analisis lain juga tidak menghitungnya: “Kalender pengeluaran”, “Anggaran mingguan”, “Hari tanpa jajan”, rekap mingguan dan tahunan, “Refleksi bulanan”, “Inflasi pribadi”, perkiraan akhir tahun, dana darurat, angka bebas finansial, dan “Ringkasan untuk AI”, yang juga menulis berapa yang dikecualikan.',
      'Catatan transaksinya sendiri tidak berubah. Daftar yang dikecualikan ikut tersimpan di “Cadangkan semuanya” dan pulih bersama isi lainnya.',
    ],
  },
  {
    id: 'sub-kategori',
    title: 'Sub-kategori',
    summary: 'Rincian di bawah satu kategori, misalnya Makan › Kopi.',
    open: 'transactions',
    steps: [
      'Saat mencatat atau mengubah pengeluaran atau pemasukan, pilih kategorinya dulu, lalu isi “Sub-kategori”. Yang pernah dipakai di kategori itu muncul sebagai pilihan.',
      'Di Transaksi, sub-kategori tampil di samping kategorinya.',
      'Saring satu kategori, lalu pilih di “Filter sub-kategori”: satu sub-kategori, atau “Tanpa sub-kategori”.',
      'Di “Kategori pengeluaran terkonfirmasi”, kategori yang punya sub-kategori menampilkan total tiap sub-kategori di bawahnya. File CSV dari Transaksi punya kolom Sub-kategori sendiri.',
    ],
    notes: [
      'Sub-kategori boleh kosong. Kalau kategorinya diganti di formulir, sub-kategorinya dilepas dan formulir memberi tahu. Pilih “Pakai juga di …” untuk membawanya ke kategori baru, atau kembali ke kategori lama untuk mengembalikannya.',
      'Sub-kategori ikut tersimpan di “Cadangkan semuanya” dan pulih bersama transaksinya. File cadangan lama tetap bisa dipulihkan.',
    ],
  },
  {
    id: 'tag',
    title: 'Tag',
    summary: 'Kelompokkan catatan dari kategori yang berbeda, misalnya semua pengeluaran #bali.',
    open: 'transactions',
    steps: [
      'Tulis tag di keterangan dengan tanda pagar, misalnya Makan malam #bali. Satu catatan boleh punya beberapa tag.',
      'Saat mengetik “#”, tag yang pernah dipakai muncul di bawah keterangan. Ketuk salah satunya untuk melengkapinya.',
      'Di Transaksi, pilih tag di “Filter tag”, atau ketik #bali di pencarian. Daftar menampilkan semua periode, lengkap dengan total masuk dan keluar.',
    ],
    notes: [
      'Tag diambil dari keterangan, jadi tidak ada yang perlu diatur dan tag ikut tersimpan di cadangan bersama catatannya.',
      'Tag harus punya huruf: #2 dibaca sebagai nomor, bukan tag. Huruf besar dan kecil dianggap sama.',
      'Saat mode privasi menyala, daftar tag disembunyikan bersama keterangan.',
    ],
  },
  {
    id: 'tempat-belanja-teratas',
    plan: 'tempat-teratas',
    title: 'Tempat belanja teratas',
    summary: 'Tempat yang paling banyak menghabiskan uangmu, bulan ini, 3 atau 12 bulan terakhir, atau sepanjang catatan.',
    open: 'overview',
    steps: [
      'Buka “Tempat belanja teratas”.',
      'Pilih rentangnya: “Bulan ini”, “3 bulan”, “12 bulan”, atau “Semua”. Pilihan ini tidak disimpan; tiap kali dibuka mulai dari “Semua”.',
      'Baca daftarnya: total, berapa kali, rata-rata sekali belanja (dibulatkan ke rupiah utuh), dan tanggal terakhir di tiap tempat.',
      'Kalau tempatnya lebih dari sepuluh, pilih tombol di bawah daftar untuk melihat sepuluh tempat berikutnya.',
    ],
    notes: [
      'Nama tempat dibaca dari keterangan bank, atau dari catatanmu kalau transaksinya dicatat sendiri. Pengeluaran yang namanya tidak dikenali dijumlah terpisah.',
      'Semua dompet di mata uang yang sedang dibuka ikut, termasuk uang tunai. Biaya transfer tidak dihitung.',
      'Saat nominal disembunyikan, nama tempat diganti nomor urutnya saja.',
      'Buka “Cek kerapian data” di Transaksi untuk melihat catatan yang mungkin dobel, bertanggal nanti, bernilai nol, atau dompet yang saldonya minus. Tekan Ubah di barisnya untuk membetulkan.',
    ],
  },
  {
    id: 'anggaran',
    plan: 'anggaran',
    title: 'Anggaran bulanan',
    summary: 'Batas belanja per kategori, per tag atau dompet, atau satu batas untuk seluruh pengeluaran.',
    open: 'overview',
    steps: [
      'Buka “Kelola kategori”, lalu tab Anggaran.',
      'Isi batas per bulan untuk kategori yang mau dijaga, atau batas seluruh pengeluaran.',
      'Pemakaiannya terlihat di kartu “Kategori pengeluaran terkonfirmasi”.',
    ],
    notes: [
      'Saat pemakaian mencapai 80% atau lebih, muncul peringatan, dan baris kategorinya menulis “hampir habis” di samping sisanya. Di pilihan “Tambah anggaran”, kategori yang selama ini hanya dipakai untuk pemasukan, seperti Gaji, ada di bagian bawah.',
      'Belum tahu angkanya? Buka “Isi batas anggaran dari riwayat” di bawah daftar kategori, pilih rata-rata 3 bulan atau bulan lalu, lalu “Pakai batas ini”. Di tab Anggaran pada Kelola kategori ada tombol yang sama di “Isi dari riwayat”; kolomnya terisi, tapi baru tersimpan setelah “Simpan pengaturan”.',
      'Kalau batas seluruh pengeluaran diisi, di bawahnya ada grafik laju belanja: garis putus-putus adalah laju ideal sampai akhir bulan, garis penuh adalah belanja yang sudah terjadi. Kalimat di bawahnya bilang lebih cepat, sesuai, atau di bawah laju. Kategori yang punya anggaran sendiri juga dapat grafik laju yang lebih kecil di bawah barisnya.',
      'Centang “Sisa anggaran bulan lalu ikut ke bulan ini” di bawah daftar kategori kalau sisa bulan lalu mau menambah batas bulan ini. Yang lewat bulan lalu ikut mengurangi. Hanya satu bulan yang ikut, dan batas yang kamu atur tidak berubah. Sisa anggaran di formulir pengeluaran dan Salin ringkasan untuk AI memakai batas yang sama.',
      'Kartu “Anggaran mingguan” memasang satu batas belanja per minggu, biasanya Senin sampai Minggu. Kartu itu menunjukkan yang sudah terpakai, sisa minggu ini, dan kira-kira berapa per hari sampai akhir minggu, dibulatkan ke bawah ke rupiah utuh. Di hari terakhir minggu, sisanya ditulis untuk hari itu saja.',
      'Kalau jadwal shift-mu mulai di hari lain, pilih Senin, Sabtu, atau Minggu di “Minggu mulai hari” pada kartu yang sama. Pilihan itu juga dipakai “Rekap mingguan” dan ikut file “Cadangkan semuanya”. Kalender tanpa jajan dan tantangan 52 minggu tetap mulai Senin.',
      'Kartu “Anggaran per tag atau dompet” memasang batas belanja per bulan untuk satu tag di keterangan (misalnya #liburan) atau satu dompet. Batas tag membaca semua dompet bermata uang itu, tunai juga; batas dompet hanya dompet itu. Transaksi yang dikecualikan dari laporan tidak ikut. Menyimpan batas untuk tag atau dompet yang sudah punya batas akan menggantinya. Batasnya ikut “Cadangkan semuanya”.',
    ],
  },
  {
    id: 'ikon-kategori',
    plan: 'ikon-kategori',
    title: 'Ikon kategori',
    summary: 'Kasih emoji sendiri buat tiap kategori supaya daftar transaksi lebih gampang dibaca sekilas.',
    open: 'overview',
    steps: [
      'Buka “Ikon kategori”.',
      'Pilih kategorinya, lalu ketik satu emoji atau tekan salah satu pilihan di bawahnya.',
      'Pilih “Simpan ikon”. Emojinya muncul di laporan kategori dan di baris transaksi pengeluaran, dan batas yang kamu atur tidak berubah.',
    ],
    notes: [
      'Kosongkan isian lalu simpan untuk kembali ke ikon bawaan.',
      'Kalau nama kategori diganti, ikonnya ikut pindah ke nama baru.',
      'Tekan salah satu ikon di daftar atas kartu untuk langsung mengubahnya.',
      'Ikon kategori ikut “Cadangkan semuanya”.',
    ],
  },
  {
    id: 'ringkasan',
    look: 'old',
    title: 'Kartu di Ringkasan',
    summary: 'Gambaran uangmu bulan ini. Semua kartu hanya membaca; tidak ada yang dicatat sendiri.',
    open: 'overview',
    steps: [
      'Pilih mata uang dan bulan di bagian atas. Tiap mata uang punya laporan sendiri.',
      'Baca kartu saldo, lalu rincian arus rekening: pemasukan dan pengeluaran yang sudah terkonfirmasi.',
      'Buka kartu lain yang kamu butuhkan; kartu yang bisa dilipat cukup diklik judulnya.',
    ],
    notes: [
      '“Akan datang”: tagihan rutin, cicilan, dan tagihan kartu kredit yang jatuh tempo dalam 14 hari ke depan, plus yang sudah terlambat. Geser ke samping kalau daftarnya panjang. Rutin bulan ini punya tombol “Catat” yang membuka formulir terisi, dan cicilan berikutnya punya “Sudah bayar” yang menghitungnya di “Utang dan cicilan” (transaksinya tetap dicatat sendiri). Tagihan kartu kredit dibayar lewat transfer dari dompet yang dipilih sendiri.',
      'Di iPad mendatar dan layar komputer, kartu di Ringkasan berjajar dua kolom; grafik, tren, dan kalender tetap selebar halaman. Di iPad tegak dan HP, kartu tersusun satu kolom.',
      ...CARD_NOTES,
    ],
  },
  {
    id: 'kalender-pengeluaran',
    plan: 'kalender',
    title: 'Kalender pengeluaran setahun',
    summary: 'Tiap kotak satu hari; makin gelap warnanya, makin besar belanja hari itu.',
    open: 'overview',
    steps: [
      'Buka “Kalender pengeluaran”.',
      'Di “Rentang kalender”, pilih 53 minggu terakhir atau satu tahun penuh, dari Januari sampai Desember.',
      'Baca baris di atas kalender: total, jumlah hari ada dan tanpa pengeluaran, dan hari dengan belanja terbesar. Pilih satu hari untuk melihat transaksinya.',
    ],
    notes: [
      'Yang dihitung hanya pengeluaran dan biaya transfer dari rekening dan e-wallet di mata uang yang sedang dibuka; uang tunai tidak ikut.',
      'Warna dibagi empat tingkat menurut hari-hari yang ada pengeluarannya di rentang itu. Pilihan rentang tidak disimpan.',
      'Saat nominal disembunyikan, warna dan angka tidak tampil.',
    ],
  },
  {
    id: 'rekap-mingguan',
    plan: 'rekap-mingguan',
    title: 'Rekap mingguan',
    summary: 'Ke mana uangmu pergi minggu ini, dibandingkan dengan minggu lalu.',
    open: 'overview',
    steps: [
      'Buka kartu “Rekap mingguan”. Bilah paling kanan adalah minggu ini, mulai dari hari yang dipilih di “Minggu mulai hari” pada kartu “Anggaran mingguan” (biasanya Senin).',
      'Pilih bilah minggu lain untuk melihat rekap minggu itu; ada 12 minggu terakhir.',
      'Baca pengeluaran per hari, tiga kategori teratas, belanja paling besar, dan tempat yang paling sering kamu datangi.',
    ],
    notes: [
      'Selama minggu ini masih berjalan, pembandingnya minggu lalu sampai hari yang sama.',
      'Yang dihitung sama dengan kalender pengeluaran: belanja dan biaya transfer dari rekening dan e-wallet, tanpa dompet tunai.',
      'Kartu ini hanya membaca catatanmu, jadi tidak ada yang disimpan dan cadangan tidak berubah.',
      'Uangku tidak mengirim rekap ke notifikasi tiap Senin. Notifikasi terjadwal butuh server pengirim, sedangkan Uangku tidak punya server dan semua catatanmu tetap di browser ini. Buka kartunya saja saat mau melihat rekap.',
    ],
  },
  {
    id: 'rekap-bulanan',
    plan: 'rekap-bulanan',
    title: 'Rekap bulanan',
    summary: 'Bulan yang sudah lewat dalam satu kartu: masuk dibanding keluar, kategori paling boros, dan yang paling berubah.',
    open: 'overview',
    steps: [
      'Buka kartu “Rekap bulanan”, di bawah “Rekap mingguan”. Yang tampil pertama adalah bulan terakhir yang sudah selesai.',
      'Pilih bulan lain di “Bulan”; ada sampai 12 bulan, mulai dari bulan pertama yang ada catatannya.',
      'Baca pemasukan, pengeluaran, dan selisihnya dibanding bulan sebelumnya, lalu tiga kategori paling boros dan kategori yang paling naik dan paling turun.',
    ],
    notes: [
      'Bulan yang masih berjalan belum ikut. Untuk bulan ini, lihat ringkasan bulanan di atas.',
      'Hitungannya sama dengan tren bulanan: pemasukan dan pengeluaran terkonfirmasi di rekening dan e-wallet, tanpa pindah uang antar dompetmu. Transaksi yang dikecualikan dari laporan tetap tidak ikut.',
      'Kartu ini hanya membaca catatanmu, jadi tidak ada yang disimpan dan cadangan tidak berubah.',
    ],
  },
  {
    id: 'skenario-kebebasan',
    plan: 'kebebasan',
    title: 'Skenario kebebasan finansial',
    summary: 'Geser setoran, imbal hasil, pengeluaran, dan persen yang ditarik untuk melihat kapan angka kebebasan finansial tercapai.',
    open: 'overview',
    steps: [
      'Buka kartu “Angka kebebasan finansial” dan cari bagian “Coba skenario”.',
      'Geser “Setoran per bulan”, “Imbal hasil per tahun setelah inflasi”, “Pengeluaran bulanan nanti”, dan “Ditarik per tahun”.',
      'Baca angka di skenario itu dan perkiraan kapan tercapai. Pilih “Kembalikan” untuk mulai lagi.',
    ],
    notes: [
      'Skenario mulai dari nilai investasi yang kamu catat di kartu yang sama, atau dari nol kalau belum ada.',
      'Setoran dan pengeluaran digeser dalam persen dari median pengeluaran bulananmu. Geseranmu diingat di perangkat ini, tidak ikut ke file cadangan, sampai kamu pilih “Kembalikan”.',
      'Perkiraan kasar, bukan saran keuangan atau janji hasil investasi.',
    ],
  },
  {
    id: 'utang',
    plan: 'utang',
    title: 'Utang dan cicilan',
    summary: 'Paylater, pinjaman, dan cicilan kartu, lengkap dengan sisa dan perkiraan lunas.',
    open: 'overview',
    steps: [
      'Di kartu “Utang dan cicilan”, pilih “Tambah utang”.',
      'Isi nama, mata uang, cicilan per bulan, jumlah cicilan, yang sudah dibayar, dan tanggal jatuh tempo.',
      'Tiap kali membayar, pilih “Sudah bayar”. Salah tandai? Pilih “Batalkan satu bayar”.',
    ],
    notes: [
      'Menandai “Sudah bayar” hanya menghitung cicilan. Transaksi pembayarannya tetap dicatat sendiri.',
      'Cicilan yang lewat tanggal ditandai “Terlambat”.',
      'Coba “Kalau bayar lebih tiap bulan, lunas kapan?” untuk melihat efek bayar lebih.',
    ],
  },
  {
    id: 'patungan',
    plan: 'patungan',
    title: 'Patungan dan utang teman',
    summary: 'Catat makan bareng atau tiket yang dibagi dengan teman, lalu lihat siapa masih utang ke siapa.',
    open: 'overview',
    steps: [
      'Di kartu “Patungan dan utang teman”, pilih “Tambah patungan”.',
      'Isi untuk apa, totalnya, dan nama teman yang ikut, dipisah koma. Pilih siapa yang bayar duluan.',
      'Biarkan “Bagi rata” tercentang, atau hapus centangnya untuk mengisi bagian tiap orang. Lalu pilih “Simpan patungan”.',
      'Kalau teman sudah bayar bagiannya, atau kamu sudah bayar ke dia, pilih “Tandai lunas”.',
      'Mau uangnya tercatat juga? Pilih “Catat” di bagian yang lunas. Formulir transaksi terbuka dengan nominal dan keterangannya; pilih dompet dan kategori, lalu simpan.',
    ],
    notes: [
      'Uangku hanya menghitung siapa utang ke siapa. Uang yang kamu bayar atau terima baru jadi transaksi kalau kamu menyimpannya dari “Catat” atau mencatatnya sendiri.',
      'Saldo tiap teman sudah diselisihkan: kalau kamu utang ke dia dan dia juga utang ke kamu, yang tampil sisanya saja.',
      'Patungan ikut “Cadangkan semuanya”.',
    ],
  },
  {
    id: 'target-tabungan',
    plan: 'tabungan',
    title: 'Target tabungan',
    summary: 'Sisihkan uang untuk tujuan bertanggal, misalnya tiket pulang, dan lihat apakah masih sesuai jadwal.',
    open: 'overview',
    steps: [
      'Di kartu “Target tabungan”, pilih “Tambah target”.',
      'Isi nama, mata uang, jumlah target, yang sudah disisihkan, dan tanggal target, lalu “Simpan target”.',
      'Tiap kali menyisihkan uang, pilih “Tambah setoran”, isi jumlahnya, lalu “Tandai setoran”.',
      'Untuk tagihan tahunan, misalnya langganan setahun: setelah tanggal targetnya lewat, pilih “Ulangi tahun depan”. Tanggalnya maju setahun dan setorannya mulai dari 0 lagi.',
    ],
    notes: [
      'Kartu menghitung berapa yang perlu disisihkan tiap bulan dan menandai statusnya, misalnya “Sesuai jadwal”, “Lebih cepat”, atau “Telat”.',
      'Uangnya tidak dipindah dan tidak ada transaksi yang dibuat. Target hanya menandai sebagian saldo rekening dan e-wallet.',
    ],
  },
  {
    id: 'aturan-nabung',
    plan: 'aturan-nabung',
    title: 'Aturan nabung kecil',
    summary: 'Buat aturan kecil yang menghitung berapa yang bisa kamu sisihkan ke target tabungan.',
    open: 'overview',
    steps: [
      'Buat dulu target di kartu “Target tabungan”.',
      'Di kartu “Aturan nabung kecil”, pilih “Tambah aturan”.',
      'Pilih jenisnya: “Tiap belanja, sisihkan nominal tetap” (dari kategori atau nama tempat di catatan) atau “Kalau seminggu lebih hemat dari biasanya, tabung selisihnya”.',
      'Pilih targetnya, isi kategori atau tempat dan nominalnya, lalu “Simpan aturan”.',
      'Kalau sudah ada yang terkumpul, pilih “Tandai ke …” untuk menambahkannya ke target.',
    ],
    notes: [
      'Hitungan mulai hari aturan dibuat. “Biasanya” adalah rata-rata 8 minggu sebelumnya, dan minggu baru dihitung setelah selesai.',
      'Uangnya tidak dipindah dan tidak ada transaksi yang dibuat. Menandai hanya menambah angka yang ditandai di target.',
    ],
  },
  {
    id: 'target-hemat',
    plan: 'target-hemat',
    title: 'Target hemat',
    summary: 'Kurangi pengeluaran satu kategori beberapa persen dari biasanya, lalu lihat kemajuannya bulan ini.',
    open: 'overview',
    steps: [
      'Di kartu “Target hemat”, pilih “Tambah target hemat”.',
      'Pilih kategorinya, misalnya Makan, dan isi berapa persen mau dikurangi, misalnya 20.',
      'Pilih “Simpan target”. Kartu menunjukkan batas bulan ini, yang sudah terpakai, dan sisanya.',
    ],
    notes: [
      '“Biasanya” adalah rata-rata pengeluaran kategori itu di 3 bulan sebelumnya, dibulatkan ke atas. Batasnya angka itu dikurangi persen yang dipilih, dibulatkan ke bawah, jadi batasnya tidak pernah lebih longgar dari potongannya.',
      '“Lebih cepat dari jadwal” muncul kalau pemakaian sudah melewati bagian batas untuk hari-hari yang sudah lewat di bulan ini.',
      'Anggaran tidak diubah dan tidak ada transaksi yang dibuat.',
    ],
  },
  {
    id: 'tantangan-nabung',
    plan: 'tantangan-52',
    title: 'Tantangan 52 minggu',
    summary: 'Nabung sedikit demi sedikit: minggu pertama satu bagian, minggu kedua dua bagian, sampai 52 bagian.',
    open: 'overview',
    steps: [
      'Di kartu “Tantangan 52 minggu”, pilih “Mulai tantangan”.',
      'Isi nominal satu bagian, misalnya 10.000, dan tanggal mulai, lalu “Mulai”.',
      'Tiap minggu, sisihkan jumlah yang ditunjukkan, lalu pilih “Sudah nabung minggu ini”.',
    ],
    notes: [
      'Minggu yang kelewat jumlahnya ikut ke minggu berikutnya, jadi sekali centang menutup semuanya.',
      'Salah centang? Pilih “Batalkan centang terakhir”. Uangnya tidak dipindah dan tidak ada transaksi yang dibuat.',
    ],
  },
  {
    id: 'pembulatan',
    plan: 'pembulatan',
    title: 'Hitungan pembulatan',
    summary: 'Lihat berapa yang bisa disisihkan kalau tiap belanja bulan ini dibulatkan ke atas.',
    open: 'overview',
    steps: [
      'Lihat kartu “Hitungan pembulatan”.',
      'Pilih kelipatannya di “Bulatkan tiap belanja ke”, misalnya Rp5.000. Belanja Rp23.500 dibulatkan jadi Rp25.000, jadi Rp1.500 bisa disisihkan.',
      'Mau benar-benar menyisihkannya? Pilih “Catat ke tabungan”: formulir transfer terbuka dengan jumlah itu. Pilih rekening tabungannya, cek dompet asalnya, lalu simpan.',
    ],
    notes: [
      'Yang dihitung hanya pengeluaran terkonfirmasi bulan ini dalam mata uang yang sedang ditampilkan.',
      'Kartunya sendiri tidak memindah uang. Transfer baru tercatat setelah kamu menyimpan formulirnya, dan uang sungguhannya tetap kamu pindahkan sendiri di bank.',
    ],
  },
  {
    id: 'jam-kerja',
    plan: 'jam-kerja',
    title: 'Harga dalam jam kerja',
    summary: 'Isi upah per jam dan jam kerja bulan ini, lalu lihat perkiraan gaji dan belanja sebagai jam kerja.',
    open: 'overview',
    steps: [
      'Di kartu “Harga dalam jam kerja”, pilih “Isi upah per jam”, isi mata uang dan upahnya, lalu “Simpan upah”.',
      'Pilih “Isi jam bulan ini”, ketik jam kerjamu, misalnya 86,5, lalu “Simpan jam”. “Perkiraan gaji” muncul dari upah kali jam.',
      'Lihat belanja bulan ini dan tiga belanja terbesar dalam jam kerja. Ketik harga di “Harga barang” untuk melihat berapa jam kerja yang dibutuhkan.',
      'Buka “Perkiraan saldo akhir bulan” dan centang “Hitung perkiraan gaji …” bila gajinya mau ikut dihitung sebagai pemasukan rencana. Jangan dicentang bila gajinya sudah tampil di daftar pola rutin.',
      'Di Transaksi, buka “Rincian transaksi” sebuah pengeluaran untuk melihat “Setara jam kerja” pengeluaran itu.',
    ],
    notes: [
      'Perkiraan gaji hanya hitungan, bukan transaksi. Gaji yang benar-benar masuk tetap dicatat seperti biasa.',
      'Yang dihitung hanya pengeluaran terkonfirmasi dalam mata uang upah. Mengganti mata uang upah mengosongkan jam yang sudah dicatat.',
      'Upah dan jam kerja tersimpan di browser ini dan ikut “Cadangkan semuanya”.',
    ],
  },
  {
    id: 'dana-darurat',
    plan: 'dana-darurat',
    title: 'Dana darurat',
    summary: 'Tentukan dana darurat berapa bulan pengeluaran, pilih rekening yang menyimpannya, lalu lihat kemajuannya.',
    open: 'overview',
    steps: [
      'Di kartu “Dana darurat”, pilih “Atur dana darurat”.',
      'Pilih “Target berapa bulan pengeluaran”, misalnya 6 bulan, centang rekening tempat dana darurat disimpan, lalu “Simpan target”.',
      'Kartu menunjukkan persentase, berapa bulan yang sudah tertutup, yang terkumpul, targetnya, dan kekurangannya.',
      'Selama target belum tercapai, pilih “Catat setoran” untuk membuka formulir transfer ke rekening dana darurat dengan tanggal hari ini. Isi jumlahnya, cek dompet asalnya, lalu simpan.',
    ],
    notes: [
      'Target dihitung dari median pengeluaran bulanan, sama seperti kartu “Angka kebebasan finansial”, jadi butuh catatan minimal 3 bulan penuh.',
      'Yang terkumpul adalah saldo rekening yang dicentang saat ini. Tidak ada uang yang dipindah.',
      'Pengaturannya tersimpan di browser ini dan ikut “Cadangkan semuanya”.',
    ],
  },
  {
    id: 'kartu-kredit',
    plan: 'kartu-kredit',
    title: 'Kartu kredit',
    summary: 'Pisahkan tagihan yang harus dibayar dari belanja kartu yang masuk tagihan berikutnya.',
    open: 'overview',
    steps: [
      'Buat satu dompet untuk kartunya. Catat belanja kartu sebagai pengeluaran dari dompet itu, dan pembayaran tagihan sebagai transfer ke dompet itu.',
      'Di kartu “Kartu kredit”, pilih “Tambah kartu kredit”.',
      'Pilih dompet kartunya, isi tanggal cetak tagihan dan tanggal jatuh tempo, lalu “Simpan kartu”.',
      'Belanja yang dicicil: di kartunya pilih “Jadikan cicilan”, pilih belanjanya, isi lama cicilan (2 sampai 36 bulan), lalu “Simpan cicilan”.',
      'Limit dan poin: pilih “Atur limit dan poin”, isi limit kartu, jumlah poin, nilai satu poin, atau cashback yang terkumpul (boleh sebagian), lalu “Simpan limit dan poin”.',
    ],
    notes: [
      'Kartu menampilkan tagihan yang dicetak, yang sudah dibayar, sisa tagihan dengan jatuh temponya, dan belanja berjalan yang masuk tagihan berikutnya.',
      'Status tagihan: “Belum dibayar”, “Lunas”, atau “Terlambat” kalau sudah lewat jatuh tempo.',
      'Belanja yang dicicil tetap satu pengeluaran di catatan. Tagihannya dibagi rata mulai dari tagihan yang mencakup tanggal beli, dan sisanya terlihat di “Sisa cicilan sesudah tagihan itu”. Bunga cicilan dicatat sebagai pengeluaran sendiri.',
      'Sisa limit adalah limit dikurangi utang kartu hari ini, beserta persen yang terpakai. Nilai poin dan cashback adalah jumlah poin dikali nilai satu poin, ditambah cashback. Cashback yang cair tetap dicatat sebagai pemasukan, lalu angkanya di kartu dikurangi.',
      'Uangku tidak membayar apa pun. Pengaturan kartu, cicilan, limit, dan poinnya ikut “Cadangkan semuanya”.',
    ],
  },
  {
    id: 'bunga-deposito',
    plan: 'bunga',
    title: 'Bunga dan deposito',
    summary: 'Lihat perkiraan bunga tabungan bulan ini dan hasil deposito sampai tanggal cair.',
    open: 'overview',
    steps: [
      'Di kartu “Bunga dan deposito”, pilih “Tambah bunga dompet”.',
      'Pilih dompetnya, isi bunga per tahun dan potongan pajaknya (boleh kosong), lalu “Simpan bunga”.',
      'Untuk deposito, isi juga tanggal cairnya. Kosongkan untuk tabungan biasa.',
      'Saat bunganya masuk, catat sebagai pemasukan di dompet itu dengan kategori atau catatan “Bunga”.',
    ],
    notes: [
      'Perkiraan bulan ini memakai saldo akhir hari ini dikali bunga per tahun untuk jumlah hari di bulan ini, dikurangi pajak. Bunga yang dihitung harian dari saldo yang naik-turun bisa sedikit berbeda.',
      'Pemasukan yang kategori, subkategori, atau catatannya memuat bunga, bagi hasil, interest, faiz, atau getiri dihitung sebagai bunga yang sudah masuk.',
      'Deposito menampilkan perkiraan bunga bersih dari hari ini sampai tanggal cair dan totalnya. Setelah lewat tanggal cair, ubah tanggalnya kalau depositonya diperpanjang.',
      'Uangku tidak mencatat atau memindahkan uang di sini. Bunga dompet ikut “Cadangkan semuanya”.',
    ],
  },
  {
    id: 'biaya-semester',
    plan: 'semester',
    title: 'Biaya awal semester',
    summary: 'Kumpulkan biaya yang datang tiap awal semester dan bandingkan dengan semester lalu.',
    open: 'overview',
    steps: [
      'Di kartu “Biaya awal semester”, pilih “Tambah biaya semester”.',
      'Isi nama biaya, perkiraan jumlah, dan tanggal jatuh tempo berikutnya, lalu “Simpan biaya”.',
      'Supaya ada patokan, isi juga tanggal semester lalu dan kategori pengeluarannya.',
      'Setelah semester lewat, pilih “Ubah” lalu geser kedua tanggalnya ke semester berikutnya.',
      'Pilih “Jadikan target tabungan” supaya totalnya bisa dicicil dari sekarang di kartu “Target tabungan”.',
    ],
    notes: [
      'Angka semester lalu adalah pengeluaran di kategori itu, di dompet dengan mata uang yang sama, dari 30 hari sebelum sampai 30 hari sesudah tanggal semester lalu.',
      'Totalnya hanya menghitung biaya yang tanggalnya belum lewat, per mata uang.',
      'Uangku tidak mencatat atau memindahkan uang di sini. Biaya awal semester ikut “Cadangkan semuanya”.',
    ],
  },
  {
    id: 'pemasukan-per-sumber',
    plan: 'pemasukan',
    title: 'Pemasukan per sumber',
    summary: 'Lihat dari mana saja pemasukanmu datang dan mana yang stabil.',
    open: 'overview',
    steps: [
      'Beri pemasukan kategori menurut sumbernya, misalnya Gaji, Tip, Beasiswa, atau Kiriman keluarga.',
      'Buka kartu “Pemasukan per sumber”.',
      'Tiap sumber menunjukkan porsinya dari semua pemasukan, rata-ratanya per bulan, dan seberapa stabil.',
    ],
    notes: [
      'Yang dihitung hanya pemasukan terkonfirmasi di dompet dengan mata uang yang dipilih, dari paling banyak 6 bulan penuh terakhir.',
      'Stabil berarti ada tiap bulan dan selisih bulan tertinggi dan terendahnya paling banyak 20% dari rata-ratanya.',
      'Kartu ini hanya membaca. Tidak ada yang disimpan.',
    ],
  },
  {
    id: 'laporan-buatan-sendiri',
    plan: 'laporan-sendiri',
    title: 'Laporan buatan sendiri',
    summary: 'Susun laporan sendiri: apa yang dihitung, dikelompokkan per apa, dan rentang tanggalnya, lalu simpan untuk dibuka lagi.',
    open: 'overview',
    steps: [
      'Buka kartu “Laporan buatan sendiri”.',
      'Pilih yang dihitung (pengeluaran, pemasukan, atau pemasukan dikurangi pengeluaran), pengelompokannya (kategori, dompet, tag, atau bulan), rentangnya, dan bentuknya (batang atau tabel).',
      'Beri nama, lalu “Simpan laporan”. Laporan yang tersimpan bisa dipilih lagi di “Laporan tersimpan”.',
      'Untuk mengubah laporan tersimpan, buka laporannya, ubah pilihannya, lalu “Simpan perubahan”.',
    ],
    notes: [
      'Yang dihitung hanya pemasukan dan pengeluaran terkonfirmasi di dompet dengan mata uang yang dipilih. Transfer, koreksi saldo, dan transaksi yang dikecualikan dari laporan tidak ikut.',
      'Struk yang dipecah dihitung per barisnya kalau laporannya per kategori.',
      'Tag dibaca dari keterangan, misalnya #liburan. Transaksi dengan dua tag masuk ke dua baris, tetapi dihitung sekali di total.',
      'Laporan yang tersimpan hanya menyimpan pilihannya, bukan angkanya, jadi angkanya selalu mengikuti catatan terbaru. Laporan ikut “Cadangkan semuanya”.',
    ],
  },
  {
    id: 'kekayaan-bersih',
    plan: 'kekayaan',
    title: 'Kekayaan bersih',
    summary: 'Semua yang kamu punya dikurangi semua utang, per mata uang, dalam satu angka.',
    open: 'overview',
    steps: [
      'Lihat kartu “Kekayaan bersih”: saldo semua dompet (termasuk tunai), nilai investasi, dan aset lain, dikurangi sisa utang.',
      'Punya emas, kripto, atau barang berharga lain di luar dompet? Pilih “Tambah aset lain”, isi nama dan perkiraan nilainya sekarang, lalu “Simpan aset”.',
      'Kalau nilainya berubah, pilih “Ubah” di aset itu dan isi nilai barunya.',
    ],
    notes: [
      'Nilai investasi diambil dari kartu “Angka kebebasan finansial”, sisa utang dari “Utang dan cicilan”.',
      'Nilai aset lain adalah perkiraanmu sendiri; Uangku tidak mengambil harga dari mana pun.',
      'Mata uang yang berbeda tidak dijumlahkan.',
      'Di bawah kartu ada “Per bulan”: kekayaan bersih tiap akhir bulan. Riwayatnya mulai dicatat sejak kamu punya investasi, aset, portofolio, atau utang tercatat, dan ikut “Cadangkan semuanya”.',
    ],
  },
  {
    id: 'portofolio',
    plan: 'portofolio',
    title: 'Portofolio',
    summary: 'Catat beli dan jual kripto, reksa dana, atau saham, lalu lihat harga beli rata-rata dan untung ruginya.',
    open: 'overview',
    steps: [
      'Di kartu “Portofolio”, pilih “Tambah aset portofolio”, isi namanya (misalnya Bitcoin), lalu “Simpan aset portofolio”.',
      'Pilih “Catat beli atau jual”, pilih Beli atau Jual, isi tanggal, jumlah unit, dan total uangnya, lalu “Simpan transaksi”.',
      'Pilih “Ubah harga” dan isi harga sekarang per unit untuk melihat nilainya dan untung ruginya kalau dijual sekarang.',
      'Pilih “Riwayat” untuk melihat atau menghapus transaksi yang salah ketik.',
    ],
    notes: [
      'Unit boleh pecahan sampai 8 angka di belakang koma, misalnya 0,0125.',
      'Total beli termasuk biayanya, total jual sesudah dipotong biaya. Harga beli rata-rata dan modal dihitung dari situ.',
      'Untung atau rugi yang sudah dijual dihitung dari harga beli rata-rata saat dijual.',
      'Harga diketik sendiri; Uangku tidak mengambil harga dari mana pun. Tanpa harga, kekayaan bersih memakai modalnya.',
      'Ini catatan terpisah: saldo dompet tidak berubah. Nilainya ikut di “Kekayaan bersih”, jadi jangan dihitung lagi di “Aset lain”.',
      '“Nilai per bulan” menunjukkan nilai portofolio dan modalnya tiap akhir bulan, memakai harga yang kamu ketik saat itu. Bulan sebelum riwayatnya mulai dicatat tidak muncul.',
    ],
  },
  {
    id: 'harga-per-pakai',
    plan: 'harga-per-pakai',
    title: 'Harga per pakai',
    summary: 'Lihat berapa harga sekali pakai barang mahal yang kamu beli.',
    open: 'overview',
    steps: [
      'Di kartu “Harga per pakai”, pilih “Tambah barang”, isi nama, harga beli, tanggal beli, dan sudah berapa kali dipakai, lalu “Simpan barang”.',
      'Tiap kali memakainya, pilih “+1 pakai” di barang itu. Harga per pakainya turun sendiri.',
      'Salah isi? Pilih “Ubah” untuk membetulkan atau menghapus barangnya.',
      'Barangnya sudah tercatat sebagai pengeluaran? Di formulir, pilih transaksinya di “Isi dari transaksi pembelian”: harga, tanggal, dan nama yang masih kosong langsung terisi.',
    ],
    notes: [
      'Harga per pakai adalah harga beli dibagi jumlah pakai. Di bawahnya ada harga per hari sejak tanggal beli.',
      'Tidak mencatat transaksi apa pun; pembeliannya tetap kamu catat seperti biasa.',
    ],
  },
  {
    id: 'hari-tanpa-jajan',
    plan: 'tanpa-jajan',
    title: 'Hari tanpa jajan',
    summary: 'Hitung berapa hari bulan ini kamu tidak jajan sama sekali.',
    open: 'overview',
    steps: [
      'Lihat kartu “Hari tanpa jajan”: jumlah hari bulan ini tanpa jajan, berapa hari berturut-turut sampai hari ini, dan rekor terpanjang bulan ini.',
      'Kotak hijau berarti hari itu tanpa jajan, kotak biasa berarti ada jajan, kotak bergaris putus-putus belum lewat. Kotak tanpa garis ada sebelum catatan pertamamu dan tidak ikut dihitung. Tiap kolom satu hari dalam minggu, mulai Senin, dan keterangan warnanya ada di bawah kotak.',
      'Pilih “Pilih yang dihitung jajan”, centang kategorinya (misalnya Makan & minum atau Belanja), lalu “Simpan pilihan jajan”.',
      'Mau lihat bulan lalu? Pilih di “Bulan”. Pilihan ini muncul kalau catatanmu sudah ada sejak bulan sebelumnya, sampai 12 bulan ke belakang.',
    ],
    notes: [
      'Kalau tidak ada yang dicentang, semua pengeluaran dihitung jajan. Pilihan bulan tidak disimpan dan kembali ke bulan ini saat halaman dibuka lagi.',
      'Hanya pengeluaran dari bank dan e-wallet yang dihitung. Kalau kategori diganti namanya, centangnya ikut pindah ke nama baru.',
    ],
  },
  {
    id: 'kalender-jatuh-tempo',
    plan: 'jatuh-tempo',
    title: 'Jatuh tempo ke Kalender iPhone',
    summary: 'Masukkan semua tanggal cicilan dan tagihan kartu kredit ke Kalender iPhone sekaligus.',
    open: 'overview',
    steps: [
      'Isi dulu cicilan di “Utang dan cicilan” dan tanggal jatuh tempo di “Kartu kredit”.',
      'Di kartu “Jatuh tempo ke kalender”, pilih “Unduh untuk Kalender iPhone”.',
      'Buka file .ics yang terunduh di iPhone, lalu pilih “Tambahkan semua”.',
    ],
    notes: [
      'Tiap tanggal jadi acara seharian dengan pengingat jam 09.00 sehari sebelumnya.',
      'Yang ikut: sisa cicilan mulai hari ini dan tagihan kartu kredit 12 bulan ke depan. Nominal tidak ikut selama nominal disembunyikan.',
      'Kalau cicilan berubah, unduh lagi. Acara lama di kalender tidak terhapus sendiri.',
      'Belum ada langganan kalender yang memperbarui sendiri. Langganan seperti itu butuh alamat di server yang selalu menyala, sedangkan Uangku tidak punya server dan datamu tidak dikirim ke mana pun.',
    ],
  },
  {
    id: 'acara',
    plan: 'acara',
    title: 'Acara dan trip',
    summary: 'Kumpulkan pengeluaran satu acara, misalnya trip Bali, dan lihat totalnya per kategori dan per mata uang.',
    open: 'overview',
    steps: [
      'Di kartu “Acara dan trip”, pilih “Tambah acara”.',
      'Isi nama acara, tanggal mulai, dan tanggal selesai, lalu “Simpan acara”.',
      'Kalau ada pengeluaran di tanggal itu yang bukan untuk acara, buka “Lihat transaksi” lalu hapus centangnya.',
      'Tiket yang dibeli lebih awal atau uang yang dikembalikan sesudah acara? Di “Lihat transaksi”, bagian “Di luar tanggal acara”, centang transaksinya.',
    ],
    notes: [
      'Semua pengeluaran di rentang tanggal acara ikut dihitung, dari dompet dan kategori mana pun, termasuk cash.',
      'Pemasukan berkategori “Pengembalian dana” di tanggal acara mengurangi totalnya, sebagai baris sendiri.',
      'Total dipisah per mata uang dan tidak dikonversi. Transaksinya sendiri tidak berubah, dan acara ikut “Cadangkan semuanya”.',
    ],
  },
  {
    id: 'periode-gajian',
    plan: 'gajian',
    title: 'Periode gajian',
    summary: 'Hitung bulan anggaran dari tanggal gajian sampai sehari sebelum gajian berikutnya.',
    open: 'overview',
    steps: [
      'Di kartu “Periode gajian”, pilih “Atur tanggal gajian”.',
      'Isi tanggal gajianmu, misalnya 25, lalu “Simpan tanggal gajian”.',
    ],
    notes: [
      'Kartu menampilkan rentang periode sekarang, berapa hari lagi gajian berikutnya, pengeluaran terkonfirmasi di periode itu, dan sisa anggaran bulanan yang dihitung untuk periode itu.',
      'Daftar kategori dan anggarannya, grafik laju belanja, peringatan anggaran, sisa anggaran bulan lalu, usulan “Isi batas anggaran dari riwayat”, dan sisa anggaran di formulir pengeluaran ikut periode gajian juga. Judul daftar kategori menyebut rentangnya. Kartu arus uang dan halaman Transaksi tetap memakai bulan kalender.',
      'Isi 1 untuk kembali ke bulan biasa. Tanggal gajian ikut “Cadangkan semuanya”.',
    ],
  },
  {
    id: 'pembagi-gaji',
    plan: 'pembagi-gaji',
    title: 'Pembagi gaji',
    summary: 'Begitu gaji tercatat, Uangku mengusulkan berapa untuk tagihan, cicilan, dan target, dan berapa yang bebas dipakai.',
    open: 'overview',
    steps: [
      'Catat gajimu sebagai pemasukan dengan kategori Gaji.',
      'Lihat kartu “Pembagi gaji”: gaji dikurangi tagihan dan rutin yang belum dicatat, cicilan sampai akhir bulan, dan setoran target bulan ini.',
      'Kalau yang mau dibagi pemasukan lain, pilih di “Pemasukan yang dibagi”.',
    ],
    notes: [
      'Cuma rencana: tidak ada uang yang dipindahkan dan tidak ada yang dicatat.',
      'Kalau tidak ada pemasukan berkategori Gaji bulan ini, Uangku memakai pemasukan terbesar bulan ini.',
      'Tagihan yang sudah dicatat lewat “Rutin bulan ini” dan cicilan yang sudah ditandai dibayar tidak ikut lagi.',
      'Kalau tanggal gajian diatur di “Periode gajian”, pemasukan yang bisa dibagi adalah yang masuk sejak hari gajian terakhir, walau itu bulan lalu.',
    ],
  },
  {
    id: 'pantau-tempat-belanja',
    plan: 'pantau-tempat',
    title: 'Pantau tempat belanja',
    summary: 'Batas sendiri buat satu tempat atau layanan, misalnya GoFood atau kantin, di luar anggaran kategori.',
    open: 'overview',
    steps: [
      'Di kartu “Pantau tempat belanja”, pilih “Tambah pantauan”.',
      'Isi nama tempatnya dan batas per bulan. Kalau di catatan transaksinya tertulis lain, misalnya hanya kata gofood di mutasi GoPay, isi “Kata yang dicari”.',
      'Pilih “Simpan pantauan”. Kartunya menunjukkan berapa yang sudah keluar di tempat itu bulan ini dan sisanya.',
    ],
    notes: [
      'Yang dihitung hanya pengeluaran terkonfirmasi yang catatan atau keterangan banknya memuat kata itu, tanpa membedakan huruf besar kecil.',
      'Transaksinya tidak dipindah kategori, jadi anggaran kategori tetap seperti biasa.',
      'Saat mencatat pengeluaran yang keterangannya memuat kata itu, formulirnya bilang kalau tempat itu bakal lewat batas begitu transaksinya disimpan.',
      'Pantauan ikut “Cadangkan semuanya”.',
    ],
  },
  {
    id: 'inflasi-pribadi',
    plan: 'inflasi',
    title: 'Inflasi pribadi',
    summary: 'Lihat seberapa naik harga yang kamu bayar sendiri, dibanding inflasi resmi.',
    open: 'overview',
    steps: [
      'Buka kartu “Inflasi pribadi”. Angkanya muncul sendiri setelah ada belanja di paling sedikit 3 tempat yang sama di dua periode.',
      'Kalau mau membandingkan, pilih “Isi inflasi resmi”, ketik persennya per tahun (misalnya dari TÜİK atau BPS), lalu “Simpan inflasi resmi”.',
      'Untuk kartu kebebasan finansial: pilih “Catat nilai investasi” atau “Ubah nilai investasi”, ketik imbal hasil sebelum inflasi (misalnya bunga deposito), lalu pilih “Kurangi inflasi pribadi”. Isian imbal hasil setelah inflasi terisi sendiri; periksa, lalu “Simpan nilai”.',
    ],
    notes: [
      'Tiga bulan penuh terakhir dibandingkan dengan tiga bulan yang sama tahun lalu. Kalau belum ada data setahun lalu, dibandingkan dengan tiga bulan sebelumnya lalu dihitung untuk setahun.',
      'Harga tiap tempat memakai nilai tengah belanjanya, dan kategori ditimbang menurut porsi belanjamu. Hanya rekening dan e-wallet yang dihitung. Inflasi resmi ikut “Cadangkan semuanya”.',
    ],
  },
  {
    id: 'refleksi-bulanan',
    plan: 'refleksi',
    title: 'Refleksi bulanan',
    summary: 'Empat pertanyaan tiap bulan: berapa masuk, mau nabung berapa, berapa keluar, dan apa yang mau diperbaiki.',
    open: 'overview',
    steps: [
      'Pilih bulan di bagian atas, lalu buka kartu “Refleksi bulanan”.',
      'Pilih “Isi refleksi”, tulis target menabung bulan itu, dan pilih kelompok tiap kategori: Kebutuhan, Keinginan, Budaya dan belajar, atau Tak terduga.',
      'Tulis apa yang mau kamu perbaiki bulan depan, lalu “Simpan refleksi”.',
    ],
    notes: [
      'Uang masuk dan keluar dihitung dari catatanmu bulan itu, dari semua rekening dan dompet mata uang yang dipilih, termasuk biaya transfer.',
      'Jawabanmu muncul lagi di atas kartu bulan berikutnya sebagai pengingat.',
      'Kalau uang keluar lebih besar dari uang masuk, kartu menulis selisihnya. Saat mode privasi, angka dan jawabanmu disembunyikan.',
      'Kelompok kategori berlaku untuk semua bulan. Kalau kategori diganti namanya, kelompoknya ikut pindah ke nama baru.',
      'Isiannya tersimpan terpisah dari transaksi dan ikut “Cadangkan semuanya”.',
    ],
  },
  {
    id: 'pembagian-lima-puluh',
    plan: 'kebutuhan',
    title: 'Pembagian 50/30/20',
    summary: 'Bandingkan pengeluaran bulan ini dengan aturan 50% kebutuhan, 30% keinginan, dan 20% ditabung.',
    open: 'overview',
    steps: [
      'Di kartu “Pembagian 50/30/20”, buka “Pilih kebutuhan dan keinginan”.',
      'Untuk tiap kategori pengeluaran, pilih Kebutuhan (misalnya makan, sewa, transport) atau Keinginan (misalnya hiburan, jajan).',
      'Kartu langsung menghitung berapa persen pemasukan bulan ini yang terpakai untuk kebutuhan dan keinginan, dan berapa yang tersisa untuk ditabung.',
    ],
    notes: [
      'Kartu tampil saat periode bulanan dan semua rekening dipilih. Yang dihitung hanya pemasukan dan pengeluaran terkonfirmasi.',
      'Pengeluaran di kategori yang belum dipilih ditulis terpisah, jadi belum masuk kebutuhan atau keinginan, tapi tetap mengurangi yang ditabung.',
      'Target 50% dan 30% dibulatkan ke rupiah utuh, dan sisanya jadi target ditabung, jadi ketiganya selalu pas dengan pemasukan.',
      'Pilihan berlaku di semua bulan dan mata uang, dan ikut “Cadangkan semuanya”. Kalau kategori diganti namanya, pilihannya ikut pindah ke nama baru.',
      'Kalau tanggal gajian diatur di “Periode gajian”, kartu menghitung satu periode gajian, bukan bulan kalender, dan menyebut rentang tanggalnya.',
    ],
  },
  {
    id: 'saldo-minimum-dompet',
    plan: 'saldo-minimum',
    title: 'Saldo minimum dompet',
    summary: 'Tanda kalau saldo satu dompet turun di bawah angka yang gak boleh dilewati, misalnya saldo minimum rekening bank.',
    open: 'overview',
    steps: [
      'Di kartu “Saldo minimum dompet”, pilih “Tambah saldo minimum”.',
      'Pilih dompetnya, isi saldo minimumnya, lalu “Simpan saldo minimum”.',
      'Kartunya menunjukkan saldo hari ini, minimumnya, dan selisihnya.',
    ],
    notes: [
      'Merah artinya saldonya sudah di bawah minimum. Kuning artinya tinggal 10% atau kurang di atas minimum.',
      'Hanya pengingat. Tidak ada transaksi yang dibuat atau uang yang dipindah.',
      'Saldo minimum ikut “Cadangkan semuanya”.',
    ],
  },
  {
    id: 'mata-uang',
    plan: 'semua-mata-uang',
    title: 'Beberapa mata uang',
    summary: 'Rupiah, Lira, dan mata uang lain dicatat terpisah, tidak dijumlahkan langsung.',
    open: 'overview',
    steps: [
      'Pilih “Kelola mata uang” untuk menampilkan atau menyembunyikan mata uang.',
      'Pindah antar mata uang lewat tab di bagian atas.',
      'Kalau mau perkiraan total semua mata uang, pilih “Atur kurs acuan” di kartu “Semua mata uang” dan ketik kursnya sendiri.',
    ],
    notes: ['Impor tidak menukar mata uang. Perkiraan total selalu diberi label perkiraan.'],
  },
  {
    id: 'privasi',
    title: 'Privasi',
    summary: 'Catatanmu hanya ada di browser ini. Tidak ada akun dan tidak ada server.',
    steps: [
      'Tekan ikon mata di bagian atas untuk menyamarkan semua nominal, mis. saat layar dilihat orang lain.',
      'Ketuk nominal yang disamarkan untuk mengintipnya sebentar.',
      'Pilih “Lokal & pribadi” untuk melihat tempat catatan disimpan dan berapa ruang yang terpakai.',
    ],
    notes: [
      'Browser, perangkat, mode privat, dan alamat yang berbeda punya penyimpanan sendiri-sendiri.',
      'Mode privasi tetap menyala sampai kamu mematikannya, juga setelah halaman dibuka lagi. Pilihan ini hanya tersimpan di browser ini dan tidak ikut cadangan.',
    ],
  },
  {
    id: 'profil',
    title: 'Beberapa profil',
    summary: 'Pisahkan catatan, misalnya Pribadi dan Usaha, di browser yang sama. Tiap profil punya dompet, transaksi, kategori, dan cadangannya sendiri.',
    steps: [
      'Buka menu akun (lingkaran berhuruf di kanan atas), lalu pilih “Profil”.',
      'Isi “Profil baru”, misalnya Usaha, lalu “Tambah profil”. Profil baru masih kosong.',
      'Pilih “Buka” di samping nama profil. Halaman dimuat ulang dan menampilkan isi profil itu. Profil yang tadi terbuka disimpan persis seperti adanya.',
      'Nama profil yang terbuka bisa diganti di kotak yang sama. Menu akun menulis profil mana yang sedang terbuka.',
    ],
    notes: [
      '“Cadangkan semuanya” hanya berisi profil yang terbuka. Cadangkan tiap profil sendiri-sendiri.',
      'Memulihkan cadangan hanya mengganti isi profil yang terbuka; profil lain tidak berubah. Cadangan lama juga pulih ke profil yang terbuka.',
      'Tema, ukuran huruf, privasi, dan bahasa sama untuk semua profil di browser ini. “Cadangan otomatis ke file” dipilih per profil.',
      'Semua profil tetap di browser ini saja. Paling banyak 8 profil.',
    ],
  },
  {
    id: 'cadangan',
    title: 'Cadangan dan pindah perangkat',
    summary: 'Satu-satunya cara supaya catatanmu tidak hilang dan bisa dibawa ke perangkat lain.',
    steps: [
      'Pilih “Cadangkan semuanya” (di sidebar, atau di menu akun pada HP) dan simpan file JSON-nya.',
      'Di perangkat atau browser lain, pilih “Pulihkan cadangan”, pilih file tadi, periksa jumlahnya, lalu “Pulihkan semuanya”.',
      '“Uji file cadangan” membaca file tanpa mengubah apa pun, untuk memastikan filenya bisa dipakai.',
    ],
    notes: [
      'Dari iPhone ke iPad atau Mac, cara paling cepat: buka menu akun, pilih “Bagikan / simpan ke Files”, lalu AirDrop. Dekatkan kedua perangkat sampai filenya selesai terkirim. Foto bukti ikut.',
      'Cadangan lengkap berisi dompet, transaksi, kategori, aturan, anggaran, template, kurs acuan, nilai investasi, daftar utang, target tabungan, kartu kredit, aset lain, ikon kategori, acara, tanggal gajian, pengaturan anggaran berlanjut, pantauan tempat belanja, patungan, jam kerja, dana darurat, inflasi resmi, portofolio, refleksi bulanan, aturan nabung, tantangan 52 minggu, target hemat, anggaran mingguan, mode tampilan, harga per pakai, pecahan struk, pilihan hari tanpa jajan, pilihan kebutuhan/keinginan pembagian 50/30/20, saldo minimum dompet, tanggal cek saldo, tanda langganan, dan foto bukti transaksi.',
      'Sebelum memulihkan, kotaknya menyebut beberapa isian lain dari file dan menghitung sisanya. Daftar lengkapnya bisa dibuka di bawah kalimat itu.',
      '“Cadangkan dengan frasa sandi” mengunci file. Frasa sandi yang terlupa tidak bisa dipulihkan.',
      'Di browser yang mendukung, “Cadangan otomatis ke file” menulis ulang file cadangan setiap ada perubahan. Aturnya lewat “Lokal & pribadi”.',
      '“Cadangkan transaksi saja” hanya untuk keperluan khusus; untuk cadangan rutin pakai “Cadangkan semuanya”.',
    ],
  },
  {
    id: 'balikin',
    title: 'Balikin pemulihan atau impor',
    summary: 'Salah pilih file cadangan atau mutasi? Isi sebelumnya disimpan dulu dan bisa dibalikin.',
    steps: [
      'Sebelum “Pulihkan semuanya” mengganti isi browser, dan sebelum impor mutasi disimpan, Uangku menyimpan salinan isi yang sekarang.',
      'Buka menu akun, lalu pilih “Balikin ke sebelum pemulihan” atau “Balikin ke sebelum impor”. Di bawahnya tertulis kapan salinannya dibuat.',
      'Periksa jumlah dan bedanya di kotak yang muncul, lalu pilih “Pulihkan semuanya”.',
    ],
    notes: [
      'Hanya salinan terakhir yang disimpan. Pemulihan atau impor berikutnya menggantinya.',
      'Membalikin juga menyimpan salinan isi sebelumnya, jadi langkahnya bisa dibalikin lagi.',
      'Salinan ini disimpan di browser ini saja dan ikut hilang kalau data browser dihapus. Untuk cadangan rutin tetap pakai “Cadangkan semuanya”.',
      'Membalikin impor juga membuang catatan yang dibuat sesudah impor itu. Bedanya terlihat di kotak pemulihan sebelum kamu memilih.',
      'Kalau salinan belum bisa disimpan, pemulihan atau impor baru jalan setelah kamu memilih “Cadangkan semuanya”.',
    ],
  },
  {
    id: 'layar-utama',
    title: 'Pasang di HP',
    summary: 'Uangku bisa dibuka seperti aplikasi, bahkan tanpa internet setelah pernah dibuka.',
    steps: [
      'iPhone: buka di Safari, pilih Bagikan, lalu “Tambah ke Layar Utama”.',
      'Android: buka di Chrome, pilih menu ⋮, lalu “Instal aplikasi”.',
      'Di iPhone, aplikasi dari Layar Utama punya penyimpanan terpisah dari Safari. Pindahkan catatan dengan “Cadangkan semuanya” di Safari lalu “Pulihkan cadangan” di aplikasinya.',
    ],
    notes: ['Setelah itu, catat di satu tempat saja supaya catatan tidak terpecah.'],
  },
  {
    id: 'ekspor',
    plan: 'arus',
    title: 'Ringkasan untuk AI dan diagram arus',
    summary: 'Bawa angka bulananmu ke alat lain tanpa mengirim file mutasi.',
    open: 'overview',
    steps: [
      'Pilih “Salin ringkasan untuk AI”, periksa isinya, lalu “Salin teks” dan tempel di chat AI.',
      'Mau tanya sesuatu? Tulis di “Pertanyaanmu (boleh kosong)” atau pilih salah satu contoh pertanyaan. Pertanyaannya ikut di baris pertama teks yang disalin.',
      'Pilih “Salin untuk SankeyMATIC” untuk membuat diagram aliran uang di situs SankeyMATIC.',
    ],
    notes: [
      'Teks yang disalin hanya berisi angka ringkasan yang terlihat di pratinjaunya.',
      'Ringkasan untuk AI menyebut berapa catatan bulan itu yang masih “Perlu dicek”, supaya AI tahu angkanya bisa bertambah. Teksnya juga menyebut pemasukan dan pengeluaran bulan lalu, dan meminta AI menjelaskan dari angka Uangku saja, tanpa menghitung ulang atau menebak. Kalau bulan itu belum ada pemasukan atau pengeluaran terkonfirmasi, pratinjau SankeyMATIC bilang diagramnya masih kosong.',
    ],
  },
  {
    id: 'mode-sederhana',
    look: 'old',
    title: 'Mode sederhana',
    summary: 'Ringkasan yang lebih pendek kalau kartu tambahannya terasa terlalu banyak.',
    open: 'overview',
    steps: [
      'Buka menu akun (huruf bulat di kanan atas), lalu di “Tampilan Ringkasan” pilih “Sederhana”.',
      'Ringkasan tinggal menampilkan saldo, arus uang, angka aman dibelanjakan, tagihan yang akan datang dan “Rutin bulan ini”, kategori dengan anggarannya, dan transaksi terbaru.',
      'Mau lihat semuanya lagi? Pilih “Tampilkan semua kartu” di bawah Ringkasan, atau “Lengkap” di menu akun.',
    ],
    notes: [
      'Kartu yang disembunyikan tidak dihapus. Datanya tetap ada dan tetap ikut “Cadangkan semuanya”, begitu juga pilihan modenya.',
      'Peringatan “Saldo minimum dompet” tetap tampil di mode sederhana kalau ada dompet di bawah atau mendekati minimumnya. Mengatur angkanya tetap di tampilan lengkap.',
      'Ringkasan terasa berat di HP lama? Pilih “Sederhana” di “Tampilan Ringkasan” pada menu akun supaya kartu tambahannya tidak dihitung dulu.',
    ],
  },
  {
    id: 'data-banyak',
    title: 'Tetap cepat dengan data banyak',
    summary: 'Uangku tetap ringan walau catatannya sudah ribuan.',
    steps: [
      'Simpan transaksi seperti biasa. Waktu satu transaksi diubah, Uangku hanya menghitung ulang yang berubah, bukan seluruh riwayat dari awal.',
      'Di Transaksi, pakai “Cari transaksi” atau pilih periode supaya daftar yang tampil lebih pendek. Daftarnya dibagi per halaman.',
    ],
    notes: ['Semua catatan tetap disimpan dan dihitung utuh. Yang dipercepat hanya cara menghitungnya.'],
  },
  {
    id: 'tampilan',
    title: 'Tampilan dan sapaan',
    summary: 'Atur Uangku supaya nyaman dipakai.',
    steps: [
      'Pilih tema Sistem, Terang, atau Gelap lewat tombol tema di bagian atas.',
      'Isi nama panggilan di menu akun (kotak berhuruf di kanan atas).',
      'Butuh bantuan di halaman mana saja? Pilih tombol kaca pembesar di bagian atas, ketik topiknya, lalu pilih hasilnya untuk langsung membuka bagian Panduan itu.',
      'Di menu akun yang sama, pilih Ukuran huruf Biasa, Besar, atau Lebih besar, dan centang Kontras tinggi kalau teks abu-abu atau garis terasa samar.',
      'Untuk layar berbahasa Inggris atau Turki, pilih Bahasa di menu akun yang sama. Halaman dimuat ulang, lalu tanggal ikut bahasa itu. Angka dan nominal tetap berformat Indonesia.',
    ],
    notes: [
      'Di menu akun, “Tampilan aplikasi” memilih antara tampilan “Baru” dan “Lama”. Yang baru masih dikerjakan bertahap. Catatanmu sama di keduanya.',
      'Tema, bahasa, nama panggilan, ukuran huruf, dan kontras hanya tersimpan di browser ini dan tidak ikut cadangan.',
      'Di HP dan iPad, status simpan tampil sebagai titik kecil di pojok tombol akun: hijau berarti tersimpan di browser ini, oranye berarti ada yang belum tersimpan. Di HP, logo Uangku di kiri atas membuka halaman pertama.',
    ],
  },
];

/** Bagian yang judul, ringkasan, langkah, atau catatannya memuat semua kata dalam `query`. */
/** Bagian yang berlaku di tampilan yang sedang dipakai. */
export function guideSectionsFor(newLook: boolean): readonly GuideSection[] {
  return GUIDE_SECTIONS.filter(section => section.look !== (newLook ? 'old' : 'new'));
}

export function filterGuideSections(query: string, sections: readonly GuideSection[] = GUIDE_SECTIONS): readonly GuideSection[] {
  const words = query.toLocaleLowerCase('id-ID').split(/\s+/).filter(Boolean);
  if (!words.length) return sections;
  return sections.filter(section => {
    const text = [section.title, section.summary, ...section.steps, ...(section.notes ?? [])].join(' ').toLocaleLowerCase('id-ID');
    return words.every(word => text.includes(word));
  });
}

/** MW-349c: the quick search shows only its first few hits, so a section whose title holds every word comes before one that only mentions it, else adding a section can push the obvious match out of view. */
export function rankGuideSections(query: string, sections: readonly GuideSection[] = GUIDE_SECTIONS): readonly GuideSection[] {
  const words = query.toLocaleLowerCase('id-ID').split(/\s+/).filter(Boolean);
  const found = filterGuideSections(query, sections);
  const inTitle = (section: GuideSection) => words.every(word => section.title.toLocaleLowerCase('id-ID').includes(word));
  return [...found.filter(inTitle), ...found.filter(section => !inTitle(section))];
}
