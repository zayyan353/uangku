# Panduan desain Uangku

Dibuat 16 Desember 2026 (MW-240) atas permintaan pemilik: tampilan Uangku tidak
boleh terasa seperti hasil AI yang asal jadi ("AI slop"). Panduan ini dipakai
saat:

- membuat atau mengubah tampilan apa pun di Uangku, dan
- tahap merapikan per fungsi setelah antrean ide selesai.

Panduan ini **belum diterapkan** ke aplikasi. Bagian 16 mencatat bagian
tampilan sekarang yang belum sesuai. Kalau panduan ini bertentangan dengan
keputusan pemilik di `MICRO_TASKS.md` atau `AGENTS.md`, keputusan pemilik yang
berlaku. Istilah di layar tetap mengikuti `docs/ISTILAH.md`.

Sumber dan apa yang diambil dari tiap sumber ada di bagian 18.

---

## 1. Arah

Arah ini diturunkan dari Uangku sendiri, bukan dari tren. Semua bagian
berikutnya mengikutinya.

- **Produk:** buku kas pribadi untuk mencatat dan memeriksa uang sendiri di
  beberapa dompet dan mata uang. Semua data tinggal di browser pemiliknya.
- **Watak:** teliti, tenang, jujur soal angka. Kata seperti "bersih",
  "modern", "elegan", atau "premium" tidak dipakai, karena cocok untuk semua
  aplikasi.
- **Dunia:** mutasi rekening, buku kas, dompet, dan stabilo di atas kertas.
  Hijau tua dan hijau lime yang sudah ada berasal dari sini dan tetap dipakai.
- **Momen kaya:** paling banyak dua tempat per layar yang boleh "ramai":
  kartu saldo hijau tua di Ringkasan dan satu grafik utama. Sisanya tenang.
- **Ciri khas (satu saja):** lime dipakai seperti stabilo. Lime hanya menandai
  satu hal yang paling penting di layar: tombol utama di tema gelap, menu yang
  aktif, atau satu angka kunci. Lime tidak jadi latar luas, garis hiasan, atau
  warna ikon.
- **Takaran:** tenaga 1 (kalem), ritme 2 (konsisten dengan beberapa
  variasi yang disengaja), gerak 1 (hanya umpan balik saat disentuh).

**Uji tukar nama:** kalau nama "Uangku" diganti nama aplikasi lain dan layar
masih terasa cocok untuk aplikasi itu, arahnya belum cukup terasa. Perbaiki
lewat isi (angka, istilah, grafik), bukan lewat hiasan.

## 2. Prinsip

1. **Setiap keputusan punya alasan satu baris.** Kalau alasannya hanya "biasa
   begitu" atau "kelihatan rapi", ubah atau buang.
2. **Satu titik fokus per layar.** Satu hal paling penting, sisanya mengalah.
3. **Kerangka tenang, isi yang berwarna.** Navigasi, tombol, garis, dan latar
   memakai warna netral dan satu aksen. Warna yang kaya hanya di momen dari
   bagian 1.
4. **Tidak ada yang palsu.** Tidak ada angka, testimoni, klaim keamanan, atau
   fitur yang tidak benar. Data contoh diberi label data contoh.
5. **Selesai artinya semua keadaan.** Kosong, memuat, gagal, tema terang dan
   gelap, HP 320px, dan keyboard. Bukan cuma tangkapan layar keadaan ideal.
6. **Buang dulu, baru tambah.** Sebelum menambah elemen, coba hapus satu. Kalau
   tidak ada yang hilang (makna, status, aksi, atau urutan penting), elemen
   itu tidak perlu.

## 3. Warna

Token warna sudah ada di `src/styles/dasar.css` (terang) dan
`src/styles/tema.css` (gelap). Pakai token, jangan tulis hex baru di komponen.

**Peran:**

| Peran | Token | Catatan |
|---|---|---|
| Latar halaman | `--canvas` | Netral dengan sedikit hijau, saturasi sangat rendah |
| Permukaan kartu | `--surface` | |
| Permukaan naik (baris aktif, isian) | `--surface-raised` | |
| Garis | `--line` | Garis tipis 1px, tidak berwarna mencolok |
| Teks utama | `--text` | Judul, angka, isi |
| Teks pendamping | `--text-muted` | Keterangan, label kecil |
| Teks hijau tebal | `--text-accent` | Hanya nama dan label tebal (MW-74) |
| Merek gelap | `--forest` | Sidebar, kartu saldo |
| Stabilo | `--lime` | Lihat "Ciri khas" di bagian 1 |
| Status | `--success-*`, `--warning-*`, `--error-*`, `--info-*` | Hanya untuk arti, bukan hiasan |

**Aturan:**

- Hanya tiga peran teks: utama, pendamping, aksen. Tidak menambah abu-abu
  keempat yang beda tipis.
- Latar dan permukaan tetap hampir netral. Layar yang latarnya terbaca
  "hijau" sudah kebablasan. Warna hijau tinggal di merek, grafik, dan status.
- Satu aksen per layar. Kalau semuanya disorot, tidak ada yang menonjol.
- Warna status hanya membawa arti (positif, peringatan, galat) dan tidak
  pernah jadi satu-satunya penanda. Selalu ada teks, tanda +/−, atau ikon.
- Kontras teks minimal 4,5:1, teks besar (18px ke atas) dan komponen UI
  minimal 3:1, diperiksa di **kedua** tema. Pasangan yang sudah diukur:
  `--text` di `--canvas` 11,1:1; `--text-muted` di `--canvas` 6,0:1;
  `--forest` di `--lime` 9,7:1; `--text-muted` gelap di `--surface` gelap 8,2:1.
- Tema gelap dirancang, bukan dibalik. Kedalaman dari tingkat permukaan dan
  garis, bukan bayangan. Latar bukan hitam murni, teks bukan putih murni.

**Dilarang:** gradasi antarwarna (ungu ke biru, hijau ke kuning, dan
seterusnya) pada latar, tombol, teks, atau angka; teks bergradasi; cahaya
berwarna (glow) dan bayangan berwarna; bercak atau semburat warna di belakang
konten; garis neon; ungu, nila, atau violet sebagai aksen.

Gradasi hanya boleh sebagai pudar transparan untuk memberi tanda ada isi yang
bisa digeser (seperti `mask-image` di pilihan jenis transaksi), atau sebagai
pergeseran nada kecil di dalam satu warna yang sama.

## 4. Tipografi

- **Satu keluarga huruf** untuk seluruh antarmuka. Huruf monospace hanya kalau
  ada alasan tertulis (misalnya kode pengenal mutasi), bukan untuk gaya.
- **Pilihan font menunggu MW-72.** `font-family` sekarang menyebut Inter, tapi
  Inter tidak dimuat, jadi yang tampil adalah font sistem (SF Pro di iPhone,
  Segoe UI di Windows). Usulan: jadikan font sistem pilihan resmi dan hapus
  nama Inter dari daftar, karena font sistem tajam di HP, angkanya mendukung
  `tabular-nums`, dan tidak menambah ukuran build satu file. Kalau nanti ingin
  font sendiri, pilih karena cocok dengan watak di bagian 1, muat secara lokal,
  dan catat alasannya di MW-72.
- **Skala ukuran tetap:** `--text-xs` 11, `--text-sm` 12, `--text-md` 13,
  `--text-base` 14, `--text-lg` 15, `--text-xl` 16, lalu ukuran angka kartu
  (24 sampai 28) dan judul halaman (28 sampai 34). Tidak menambah ukuran di luar
  skala ini tanpa alasan.
- **Berat huruf:** 400 untuk isi, 500 untuk label dan navigasi, 600 untuk judul
  dan angka penting. 700 hanya untuk nama merek. Hierarki datang dari ukuran
  dan warna, bukan dari menebalkan semua.
- **Berat huruf tidak berubah saat hover atau terpilih,** supaya tata letak
  tidak bergeser. Yang berubah warna, latar, atau garis.
- **Huruf kapital di awal kalimat saja** (sentence case) untuk judul, label,
  tombol, dan menu. Tidak ada label HURUF BESAR dengan jarak huruf lebar.
- **Jarak huruf:** 0 untuk teks di bawah 16px. Jarak negatif hanya untuk teks
  besar (judul halaman, angka saldo), paling rapat sekitar −0,02em.
- **Tidak ada huruf miring** untuk penekanan. Pakai warna atau berat.
- **Panjang baris** teks penjelasan paling banyak sekitar 70 karakter, rata
  kiri. Tinggi baris isi 1,5 sampai 1,7.
- **Ukuran minimum:** 11px untuk keterangan padat, 14px untuk tombol dan
  tautan, 16px untuk isian di HP (supaya iPhone tidak memperbesar layar).

## 5. Spasi dan tata letak

- **Kelipatan 4px.** Margin, padding, celah, dan tinggi tetap memakai 4, 8, 12,
  16, 20, 24, 32, 40, 48, 64. Langkah 2px boleh untuk merapikan isi kontrol
  kecil. Angka acak seperti 13px, 17px, atau 27px diganti ke langkah terdekat.
- **Spasi menunjukkan kelompok.** Jarak di dalam kelompok lebih kecil daripada
  jarak antarkelompok. Judul bagian lebih dekat ke isinya sendiri daripada ke
  bagian di atasnya.
- **Yang sama berukuran sama.** Semua baris dalam satu daftar punya tinggi dan
  celah yang sama. Kartu sejajar punya padding yang sama.
- **Kepadatan:** panel padat dan sidebar sekitar 16, kartu 20 sampai 24, tepi
  halaman 24 sampai 32 di desktop dan 16 di HP.
- **Semua lurus.** Ikon di satu kolom, label mulai di satu garis, angka rata
  kanan di satu kolom.
- **Ritme, bukan keseragaman.** Deretan kartu sama lebar dengan isi sejenis
  terbaca seperti templat. Ringkasan sebaiknya punya satu elemen utama yang
  jelas paling besar (misalnya kartu saldo atau grafik arus kas), lalu
  angka-angka ringkas yang lebih kecil, lalu daftar.
- **Kurangi kotak bersarang.** Jangan menaruh kartu berbingkai di dalam kartu
  berbingkai. Di dalam kartu, pisahkan dengan jarak atau garis tipis.
- **Tata letak aplikasi tetap aplikasi:** sidebar 232px, isi lebar penuh
  dengan batas sekitar 1750px. Jangan menyempitkan isi jadi satu kolom di
  tengah.

## 6. Sudut, garis, dan bayangan

- **Sudut menurut ukuran:** tag dan tombol kecil 6 sampai 8, isian dan tombol
  8 sampai 10, kartu 12 sampai 16, modal dan panel besar 16 sampai 20. Bentuk
  pil penuh hanya untuk tag, penghitung, dan sakelar.
- **Sudut bersarang:** sudut dalam = sudut luar − padding di antaranya, minimal
  4.
- **Satu cara memberi kedalaman per elemen:** garis tipis atau bayangan lembut,
  bukan keduanya sekaligus.
- **Bayangan hanya untuk yang melayang:** modal, menu munculan, notifikasi,
  navigasi bawah HP. Kartu di halaman cukup garis tipis. Dua tingkat bayangan
  saja: kecil untuk benda kecil, besar untuk modal.
- **Tidak ada garis tebal berwarna di satu sisi kartu** sebagai hiasan. Garis
  sisi hanya boleh untuk pesan status, dan itu pun tipis.
- **Efek kaca (blur)** hanya di latar belakang modal. Tidak di sidebar,
  kartu, atau navigasi.

## 7. Ikon

- Satu set ikon: `lucide-react`, yang sudah dipakai. Satu ukuran per konteks
  (16 di dalam teks dan tombol, 18 di menu) dan satu ketebalan garis untuk
  seluruh aplikasi.
- Warna ikon mengikuti peran teksnya (biasanya pendamping). Ikon tidak diberi
  warna sendiri.
- Kotak ikon sama lebar di setiap baris, jarak ke label tetap 8 atau 10.
- Ikon harus menjelaskan sesuatu. Ikon yang hanya hiasan di depan setiap
  judul dibuang. Ikon "ajaib" (kilau, bintang, petir, robot) tidak dipakai.
- Tombol yang hanya ikon wajib punya `aria-label`, dan ikonnya
  `aria-hidden="true"`.
- **Emoji tidak dipakai sebagai ikon antarmuka.** Pengecualian: ikon kategori
  yang dipilih sendiri oleh pengguna di "Ikon kategori". Itu isi milik
  pengguna, bukan hiasan dari aplikasi.

## 8. Angka dan uang

Ini bagian terpenting untuk Uangku. Angka adalah isi utama aplikasi.

- **Satu jalan format:** semua nominal lewat `formatMoney` atau
  `formatMoneyInput` di `src/lib/`. Tidak ada format manual di komponen.
- **Angka tabular** (`font-variant-numeric: tabular-nums`) untuk setiap
  nominal, saldo, tanggal di tabel, dan persentase, supaya angka sejajar.
- **Angka rata kanan** di tabel dan daftar. Teks rata kiri.
- **Mata uang selalu jelas.** Jangan menjumlahkan atau membandingkan dua mata
  uang tanpa label yang jelas. Kalau satu layar memuat Lira dan Rupiah, setiap
  angka membawa simbol atau kodenya.
- **Arah uang tidak hanya lewat warna.** Pengeluaran dan pemasukan dibedakan
  dengan tanda (+/−), kata, atau ikon, lalu warna sebagai tambahan.
- **Perubahan selalu menyebut pembandingnya:** "naik 12% dari bulan lalu",
  bukan "+12%" saja.
- **Nilai kosong:** pakai tanda "—" yang disembunyikan dari pembaca layar
  (`aria-hidden`) dengan teks pengganti, seperti di `CashflowOverview`. Ini
  satu-satunya tempat tanda pisah panjang boleh muncul di layar.
- **Mode privasi:** setiap angka baru wajib ikut disamarkan lewat
  `PrivacyAmounts`. Tata letak tidak boleh bergeser saat angka disamarkan.
- **Tidak ada angka karangan.** Data contoh harus masuk akal dan diberi tanda
  data contoh. Tidak memakai angka seperti 123.456 atau [X].
- **Grafik:** satu grafik utama per layar, paling besar. Satu aksen untuk hal
  yang sedang dilihat (bulan ini, garis yang dipantau), sisanya warna netral.
  Banyak warna hanya kalau memang ada beberapa seri yang harus dibedakan, dan
  setiap warna diberi label. Jenis grafik mengikuti data: tren pakai garis,
  perbandingan pakai batang, bagian dari total pakai satu batang bertumpuk
  atau daftar berbatang, satu target pakai bilah kemajuan. Kisi grafik tipis
  dan pudar. Tidak ada batang pelangi atau batang bercahaya.
- **Kartu angka berisi angka:** label, angka besar, dan perubahannya. Tidak
  ditambah grafik mini, ikon, atau hiasan hanya supaya terlihat penuh.

## 9. Komponen dan keadaannya

Setiap komponen yang bisa disentuh punya keadaan: biasa, hover, ditekan, fokus
keyboard, nonaktif, dan bila perlu memuat, galat, terpilih. Bukan hanya
keadaan diam.

- **Tombol diurutkan menurut pentingnya, bukan diwarnai menurut artinya.**
  Satu tombol utama per layar (`.button.primary`), sisanya sekunder
  (`.secondary`) atau teks (`.ghost`). Merah (`.danger`) hanya untuk tombol
  konfirmasi di dialog hapus. Di tempat lain, hapus adalah aksi yang tenang.
- **Label tombol berupa kata kerja yang menyebut hasilnya:** "Simpan
  transaksi", bukan "Kirim" atau "OK". Nama aksi sama di seluruh alur: kalau
  tombolnya "Simpan aturan", pesannya "Aturan tersimpan", bukan kata lain.
- **Tidak ada panah hiasan** (→, ↗) di setiap tombol.
- **Tombol yang menyimpan** dinonaktifkan selama menyimpan dan baru
  menyatakan berhasil setelah penyimpanan benar-benar berhasil (sesuai
  `AGENTS.md`).
- **Isian formulir:** label yang terlihat (bukan placeholder sebagai label),
  `type` dan `inputmode` yang benar, pesan galat di samping isian yang salah,
  dan isi pengguna tidak dihapus saat galat. Placeholder hanya contoh singkat.
- **Daftar dan tabel:** garis pemisah tipis, bukan bingkai tebal. Kepala tabel,
  baris yang dipakai, baris terpilih, dan fokus keyboard harus bisa dibedakan.
- **Modal:** bisa ditutup dengan Escape, fokus pindah ke modal saat terbuka dan
  kembali ke tombol pembukanya saat ditutup. Tidak ada modal di atas modal. Di
  HP, modal tampil dari bawah (sudah begitu sekarang).
- **Notifikasi singkat (toast)** hanya untuk kabar. Galat yang menuntut
  tindakan tidak boleh hanya muncul di toast yang hilang sendiri.
- **Lencana** hanya untuk status nyata, misalnya "Perlu dicek". Tidak ada
  lencana "Baru", "Pro", atau "Beta" sebagai hiasan.
- **Tidak ada tombol palsu.** Setiap tombol, tautan, dan menu benar-benar
  bekerja. Pencarian yang tidak menyaring dan tombol ekspor yang hanya
  memunculkan pesan tidak boleh ada. Kalau belum bisa dibuat, jangan
  ditampilkan.

## 10. Kosong, memuat, dan gagal

Ketiganya layar sungguhan, bukan sisa.

- **Kosong** menjelaskan apa isi tempat ini dan mengajak ke langkah pertama.
  Contoh yang sudah baik: "Belum ada transaksi di sini. Mulai dari satu
  catatan kecil, atau impor mutasi rekeningmu." Kosong karena filter berbeda
  dengan kosong karena memang belum ada data, dan keduanya punya tombol keluar
  ("Kembali ke semua transaksi").
- **Memuat:** kerangka (skeleton) yang meniru bentuk isi akhirnya untuk daftar
  atau kartu, putaran kecil untuk tunggu singkat. Tata letak tidak meloncat
  saat isi datang. Proses panjang (impor file besar) menunjukkan kemajuan.
- **Gagal:** bilang apa yang gagal, kenapa kalau diketahui, dan langkah
  berikutnya. Data dan isian pengguna tetap ada. Bedakan yang bisa dicoba lagi
  dari yang tidak. Pesan galat tidak minta maaf dan tidak samar.
- **Penuh:** periksa juga keadaan banyak data (ribuan transaksi, nama
  kategori panjang, nominal sangat besar) supaya teks tidak keluar dari
  wadahnya.

## 11. Teks di layar

- **Bahasa Indonesia sehari-hari dengan "kamu",** kalimat aktif, kata kerja
  sederhana. Istilah mengikuti `docs/ISTILAH.md`: satu hal, satu nama.
- **Sebut apa yang terjadi, bukan cara kerja sistemnya.** "Kategori diisi
  otomatis", bukan "Aturan pencocokan merchant diterapkan".
- **Huruf kapital di awal saja,** tanpa titik di akhir judul, label, tombol,
  dan keterangan pendek. Titik hanya untuk paragraf.
- **Tanpa tanda seru.** Tidak di judul, tombol, maupun pesan.
- **Tanpa tanda pisah panjang (—) di kalimat.** Pakai koma, titik, titik dua,
  atau tanda kurung. Pengecualian hanya penanda nilai kosong di bagian 8.
- **Tanpa sapaan berlebihan** seperti "Selamat datang kembali! 👋". Judul
  menyebut tempat atau periode: "Ringkasan Desember 2026".
- **Tanpa kata promosi:** "canggih", "ajaib", "mulus", "pintar", "berbasis
  AI", "revolusioner", "maksimal". Sebut manfaatnya dengan konkret.
- **Setiap teks punya satu tugas.** Label, keterangan, dan petunjuk tidak
  mengulang kalimat yang sama.
- **Label pendek:** "Cari", bukan "Cari apa saja di sini...".
- **Tidak ada klaim yang tidak bisa dibuktikan,** termasuk soal keamanan.
  Kalimat privasi harus persis sesuai perilaku aplikasi.

## 12. Gerak

- **Gerak hanya untuk menjelaskan perubahan:** modal muncul, menu terbuka,
  angka berubah, sesuatu tersimpan. Tidak ada gerak hiasan.
- **Durasi:** 120 sampai 180ms untuk hover, tekan, dan sakelar; 160 sampai
  220ms untuk menu dan modal; paling lama 300ms. Satu kurva easing untuk
  semua, misalnya `cubic-bezier(0.22, 1, 0.36, 1)`, disimpan sebagai token.
- **Yang dianimasikan hanya** warna, latar, garis, `opacity`, dan `transform`.
  Tidak menganimasikan lebar, tinggi, posisi, atau margin.
- **Tidak ada** denyut berulang (`pulse`) pada hal yang tidak sedang
  berlangsung, efek mengambang, kilau, pantulan pegas, perbesar kartu saat
  hover, atau semua bagian masuk dari arah berbeda.
- **Tombol saat ditekan** boleh turun 1px atau mengecil sedikit (0,97 sampai
  0,98). Hover cukup perubahan warna atau permukaan.
- **Aksi yang sering diulang** (centang, pindah tab, mengetik) tidak diberi
  animasi.
- **`prefers-reduced-motion` dihormati** (sudah ada di
  `impor-dan-responsif.css`). Gerak baru harus ikut mati di sana.

## 13. HP

Uangku banyak dipakai di HP. Tata letak HP bagian dari desain, bukan
tambahan.

- Diuji di lebar 320, 390, 768, 1024, dan 1440px. Tidak ada gulir ke samping
  dan tidak ada teks yang keluar dari wadahnya.
- Target sentuh minimal 44 × 44px.
- Isian minimal 16px supaya iPhone tidak memperbesar layar.
- Navigasi bawah tetap empat tab dengan tombol catat di tengah. Halaman lain
  lewat menu akun.
- Tampilan padat di desktop disederhanakan di HP (lebih sedikit kolom), bukan
  diperkecil.
- Perhatikan `env(safe-area-inset-bottom)` untuk HP dengan garis bawah layar.

## 14. Aksesibilitas

- Semua bisa dipakai dengan keyboard: Tab mengikuti urutan tampilan, Enter
  dan Spasi menjalankan, Escape menutup.
- Cincin fokus terlihat jelas dan memakai `--focus` (MW-76). Tidak pernah
  `outline: none` tanpa pengganti.
- Aksi memakai `<button>`, pindah halaman memakai `<a href>`. Tidak ada `div`
  yang bisa diklik.
- Setiap isian punya label, setiap gambar punya `alt`.
- Arti tidak pernah hanya lewat warna. Layar tetap bisa dibaca dalam abu-abu.
- Mode kontras tinggi dan `forced-colors` tetap jalan (sudah didukung, jangan
  dirusak).

## 15. Daftar pola slop yang dihindari

Satu pola bukan berarti gagal kalau ada alasan tertulis. Yang jadi masalah
adalah pola muncul karena kebiasaan, apalagi beberapa sekaligus. Kolom kanan
adalah gantinya.

| Pola | Gantinya |
|---|---|
| Gradasi ungu ke biru atau gradasi antarwarna lain | Satu warna permukaan, aksen hanya di tempat yang berarti |
| Teks atau angka bergradasi | Warna teks utama yang solid |
| Cahaya berwarna (glow), bayangan berwarna | Tingkat permukaan dan garis tipis |
| Bercak, bola, atau semburat warna di belakang konten | Tidak ada, atau isi produk yang sebenarnya |
| Latar berpola kisi, titik, atau kertas grafik | Latar polos |
| Efek kaca di banyak elemen | Paling banyak di latar modal |
| Semua elemen berbentuk pil | Sudut menurut ukuran (bagian 6) |
| Bayangan besar di setiap kartu | Garis tipis, bayangan hanya untuk yang melayang |
| Garis tebal berwarna di sisi kiri kartu | Dibuang |
| Kartu di dalam kartu di dalam kartu | Jarak atau garis tipis |
| Deretan kartu sama persis (ikon di kotak, judul, satu kalimat) | Ukuran bervariasi menurut kepentingan, atau daftar biasa |
| Label HURUF BESAR berjarak lebar di atas setiap judul | Huruf kapital di awal saja, atau tidak ada label |
| Penomoran 01 / 02 / 03 untuk isi yang bukan urutan | Tanpa nomor |
| Judul tebal 700 sampai 900 di mana-mana | 600 untuk judul, hierarki dari ukuran |
| Jarak huruf negatif di teks kecil | 0 |
| Emoji sebagai ikon menu, label, atau status | Ikon lucide atau tanpa ikon |
| Ikon kilau, bintang, petir, robot untuk fitur | Ikon yang menjelaskan isinya |
| Lencana "Baru ✨", "Pro", "Beta" | Dibuang, atau teks tenang kalau benar-benar perlu |
| Panah → di setiap tombol | Tanpa panah |
| Tanda seru, sapaan heboh, kata promosi | Kalimat datar yang konkret |
| Tanda pisah panjang di kalimat | Koma, titik, titik dua, atau kurung |
| Angka tanpa pembanding ("+12%") | "naik 12% dari bulan lalu" |
| Angka atau testimoni karangan | Tidak ditampilkan, atau data contoh berlabel |
| Grafik pelangi atau grafik mini di setiap kartu | Satu grafik utama, satu aksen |
| Animasi denyut, mengambang, pegas, atau perbesar saat hover | Perubahan warna singkat, gerak hanya untuk perubahan |
| `transition: all` | Sebut properti yang dianimasikan |
| Hanya keadaan ideal (tanpa kosong, memuat, gagal) | Ketiganya dirancang (bagian 10) |
| Tombol atau menu yang tidak melakukan apa-apa | Dibuat bekerja, atau dibuang |
| Tema gelap yang hanya kebalikan tema terang | Dirancang sendiri, diperiksa kontrasnya |
| Meniru tampilan aplikasi terkenal | Arah dari bagian 1 |

**Hati-hati menukar satu tren dengan tren lain.** Merapikan tampilan bukan
berarti mengganti hiasan lama dengan hiasan baru (butiran, kaca, kisi
"bento", latar krem dengan judul serif miring, atau aksen oranye terakota).
Kalau sesudah dirapikan layar jadi abu-abu polos tanpa watak, itu kegagalan
juga: watak datang dari bagian 1, bukan dari hiasan.

## 16. Kondisi Uangku sekarang (16 Desember 2026)

Hasil pemeriksaan CSS di `main` (`0d0e86c`). Belum ada yang diubah. Ini
daftar kerja untuk tahap merapikan, satu MW per fungsi.

**Sudah sesuai dan dipertahankan:**

- Merek hijau tua `#173b31` dan lime `#d5ee96` dipilih untuk Uangku, bukan
  bawaan templat. Kontras keduanya 9,7:1.
- Teks utama dan pendamping lolos kontras di kedua tema (bagian 3).
- Satu cincin fokus untuk semua kontrol (MW-76).
- `prefers-reduced-motion`, `forced-colors`, dan target sentuh 44px di HP
  sudah ada.
- Satu set ikon (lucide), tidak ada gradasi antarwarna, tidak ada efek kaca
  selain latar modal, tidak ada tanda seru di teks layar.
- Keadaan kosong di Transaksi sudah memberi arahan dan tombol keluar.
- Angka di beberapa tempat sudah tabular.

**Belum sesuai:**

| Temuan | Tempat | Arah perbaikan |
|---|---|---|
| Sudut kartu dan panel 22px (`--radius`) | `dasar.css`, dipakai kartu, panel, modal | 16px untuk kartu dan panel, 20px untuk modal, sudut dalam dihitung ulang |
| 25 aturan memakai berat 700, termasuk judul halaman | Beberapa file CSS | 600 untuk judul, 700 hanya nama merek |
| Jarak huruf negatif pada teks 13 sampai 19px | `.section-title`, `.panel-header h2`, `.modal-header h2`, `.wallet-icon`, `.amount-input input` | 0 untuk teks di bawah 16px |
| Label HURUF BESAR berjarak lebar | `.eyebrow`, `.brand-copy small`, teks "RUANG UANGMU" di sidebar, kepala tabel transaksi dan impor, label grup tanggal | Huruf kapital di awal saja |
| `font-family` menyebut Inter tapi Inter tidak dimuat | `dasar.css` | Putuskan lewat MW-72 (bagian 4) |
| Tanda pisah panjang di kalimat | `CategoryAutomation.tsx` ("Saran — pilih sendiri"), dua kalimat di `TransactionModal.tsx` | Koma atau titik dua |
| Banyak nilai di luar kelipatan 4 (7px muncul 33 kali, 9px 47 kali, 13px 41 kali, 22px 31 kali) | Banyak file | Ke langkah terdekat saat fungsi itu dirapikan |
| Ukuran ikon tersebar dari 13 sampai 30px (15, 16, dan 18 paling sering, menu 20), ketebalan garis bawaan 2 kecuali satu tempat 1,5 | Komponen, `struktur.css` | 16 di teks dan tombol, 18 di menu, 24 sampai 30 hanya untuk ikon keadaan kosong, satu ketebalan |
| Durasi gerak tersebar (0,08 sampai 0,2 detik) dengan `ease-out` bawaan | `dasar.css`, `impor-dan-responsif.css` | Token durasi dan satu kurva easing |
| Bayangan bernada hijau dengan ukuran berbeda-beda di notifikasi, modal, menu, dan tab aktif | `dasar.css`, `kategori-dan-arus.css` | Dua tingkat bayangan netral, hanya untuk yang melayang |
| Kartu angka Ringkasan sama tinggi (192px) dan sama bentuk | `.stat-card`, `.balance-card` | Satu elemen utama, angka ringkas lebih kecil |
| Judul pendek bertitik, misalnya "Nggak harus sempurna." | `AppNavigation.tsx` | Tanpa titik |

Angka dan daftar di atas berasal dari pencarian teks di CSS dan TSX, bukan
dari melihat tampilan di browser. Tahap merapikan tetap harus melihat
tampilan aslinya di kedua tema dan di HP.

## 17. Cara memeriksa sebelum merge

Untuk setiap PR yang mengubah tampilan, centang yang relevan saja dan tulis
buktinya di deskripsi PR (bukan sekadar "lulus"):

- [ ] Arah di bagian 1 diikuti. Uji tukar nama: layar ini tidak cocok untuk
      aplikasi lain.
- [ ] Ada satu titik fokus. Lime dipakai paling banyak sekali sebagai stabilo.
- [ ] Hanya token warna, tiga peran teks, kontras dicek di tema terang dan
      gelap.
- [ ] Tidak ada pola dari bagian 15 tanpa alasan tertulis.
- [ ] Ukuran huruf dari skala, berat 400/500/600, huruf kapital di awal saja,
      jarak huruf 0 di bawah 16px.
- [ ] Spasi kelipatan 4, yang sama berukuran sama, sudut bersarang benar.
- [ ] Nominal lewat `formatMoney`, tabular, rata kanan, mata uang jelas, ikut
      mode privasi, arah uang tidak hanya lewat warna.
- [ ] Keadaan kosong, memuat, gagal, dan data banyak sudah dirancang.
- [ ] Semua tombol dan tautan bekerja. Keyboard, Escape, dan cincin fokus
      jalan.
- [ ] Teks: bahasa sesuai `ISTILAH.md`, tanpa tanda seru, tanpa tanda pisah
      panjang di kalimat, tanpa kata promosi.
- [ ] Gerak hanya untuk perubahan, memakai token, mati di
      `prefers-reduced-motion`.
- [ ] Dicek di 320 dan 390px: tidak ada gulir ke samping, target 44px.
- [ ] `npm test`, `npm run build`, dan tes browser yang relevan lulus.

## 18. Sumber

Semua sumber dibaca sebagai bahan, lalu ditulis ulang dengan kata sendiri dan
disesuaikan ke Uangku. Tidak ada skrip atau paket dari sumber ini yang
dipasang atau dijalankan.

| Sumber | Lisensi | Yang diambil | Yang tidak diambil |
|---|---|---|---|
| **unslop** oleh Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), [github.com/heydamir/unslop](https://github.com/heydamir/unslop) | CC BY 4.0 | Lima baris arah, ide "kerangka tenang, satu momen kaya", satu ciri khas, kelipatan 4px, skala sudut dan sudut bersarang, tiga peran teks, satu aksen per grafik, kartu angka tanpa grafik mini, aturan teks pendek tanpa titik, perubahan dengan pembanding, angka tabular, durasi gerak, uji tukar nama | Gambar pahlawan dari generator gambar, aturan halaman pemasaran, video cerita, palet netral abu-abu murni (Uangku sudah punya merek) |
| **antislop** oleh Miqdad Badjuber, [github.com/miqdadbadjuber/anti-slop](https://github.com/miqdadbadjuber/anti-slop) | MIT | Prinsip "teknik boleh, asal ada alasan tertulis", larangan tanda pisah panjang, larangan angka dan klaim karangan, tombol palsu, wajib keadaan kosong/memuat/gagal, kedua tema harus jalan, takaran tenaga/ritme/gerak, satu titik fokus, aturan keyboard dan aksesibilitas | Wizard pemasangan, laporan PASS/FAIL panjang untuk setiap PR, aturan FAQ, testimoni, dan bilah logo (Uangku tidak punya halaman pemasaran), larangan lucide (Uangku sudah konsisten memakainya) |
| **frontend-design-deslop** oleh Samuel Berthe, [github.com/samber/cc-skills](https://github.com/samber/cc-skills) | MIT | "Strategi dulu, tampilan kemudian", matriks keadaan komponen, tombol menurut kepentingan bukan arti, berat huruf tetap saat hover, tabel (teks kiri, angka kanan), aturan isian formulir, tema gelap yang dirancang, kepadatan dasbor, sudut kartu maksimal 16px, satu cara kedalaman per elemen | Larangan mutlak font Inter dan font sistem (diserahkan ke MW-72), warna OKLCH dan berkas DESIGN.md terpisah (panduan ini sudah jadi tempatnya), pasangan dua font |
| **frontend-design** (plugin Anthropic) | Bawaan akun | Uji "lepas satu aksesori", label HURUF BESAR dan nomor 01/02/03 sebagai tanda templat, struktur visual sebagai informasi, nama aksi yang konsisten di satu alur, pesan galat yang tidak minta maaf, daftar tampilan "default AI" terbaru (krem + terakota, hitam + hijau asam) | Saran mengambil risiko estetika besar (Uangku aplikasi sehari-hari dengan takaran tenaga 1) |
| **antislop-design / AntiSlopUI** oleh Vanszs (katalog oleh b4r7x) | MIT | Larangan aksen ungu tanpa aset merek, larangan perbesar saat hover, `prefers-reduced-motion` wajib, lebar uji 320/390/768/1024/1440 | Tabel warna per bidang usaha dan tabel font per kategori (Uangku sudah punya merek), skrip pembuat sistem desain (tidak dijalankan), sistem skor tingkat keparahan |
| **impeccable** oleh Paul Bakaus, [github.com/pbakaus/impeccable](https://github.com/pbakaus/impeccable) | Apache-2.0 | Kartu bersarang, teks abu-abu di atas latar berwarna, dan kotak ikon di atas judul sebagai tanda slop | Alat pemeriksa otomatis dan perintahnya (perlu dipasang lewat npx; tidak dipasang) |
| **taste-skill** ([github.com/leonxlnx/taste-skill](https://github.com/leonxlnx/taste-skill)) | MIT | Tidak ada yang diambil | Isinya untuk halaman pemasaran (pilihan bentuk hero, WebGL), bukan aplikasi kas |

Bagian yang berasal dari unslop adalah adaptasi karya berlisensi CC BY 4.0
oleh Damir Sokolovsky; kredit ini harus tetap ada di salinan atau adaptasi
dokumen ini.
