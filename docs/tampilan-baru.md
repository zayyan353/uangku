# Tampilan baru: daftar kerja

Dibuat 25 Desember 2026 (MW-362) atas permintaan pemilik: Uangku dibuat terasa seperti
aplikasi keuangan yang simpel tapi lengkap, sedikit tulisan, dan enak dibuka tiap hari.
Pekerjaannya dicicil. File ini tempat melanjutkan kalau sesi terputus.

## Cara melanjutkan

1. Baca file ini sampai habis, lalu `AGENTS.md`.
2. Ambil tugas pertama yang belum dicentang di bawah. Satu tugas satu PR.
3. Selesai satu tugas: centang di sini dan catat hasilnya di `MICRO_TASKS.md`, dalam
   commit yang sama. Isi "Catatan terakhir" di paling bawah kalau ada yang menggantung.
4. Urutan boleh ditukar hanya kalau tugasnya tidak bergantung pada yang di atasnya.

## Keputusan pemilik (25 Desember 2026)

- Arah tampilan di bagian "Rancangan" disetujui sesudah pemilik mencoba contohnya.
- Tidak ada fitur yang dibuang. Pembagian tempatnya ada di "Peta fitur".
- Tampilan lama tetap bisa dipilih sampai pemilik bilang yang baru sudah pas. Menghapus
  tampilan lama menunggu jawaban pemilik.
- Aturan jatah harian di bagian "Jatah harian" disetujui.
- Dikerjakan dicicil, dengan daftar ini sebagai pegangan.

Kalau rancangan ini berbeda dengan `docs/panduan-desain.md` (misalnya isi menu bawah),
rancangan ini yang berlaku untuk tampilan baru. Aturan lain di panduan itu tetap dipakai.

## Daftar tugas

### Tahap 1: fondasi

- [x] **MW-362** Daftar kerja ini.
- [x] **MW-363** Hitungan jatah harian: hari mana yang dapat stabilo. Hanya hitungan dan
  tes, belum ada tampilan.
- [x] **MW-364** Pilihan "Tampilan baru" di menu akun, mati secara bawaan, dan menu bawah
  baru: Hari ini, Dompet, +, Transaksi, Rencana. Selama belum selesai, Rencana berisi
  semua kartu Ringkasan lama, jadi tidak ada yang hilang sejak awal.

### Tahap 2: layar Hari ini

- [x] **MW-365** Tanggal dan satu angka besar "Aman dipakai hari ini".
- [x] **MW-366** Kalender stabilo.
- [x] **MW-367** Tagihan berikutnya dan transaksi hari ini.
- [x] **MW-368** Rekap mingguan yang dibuka seperti story.
- [x] **MW-369** Peringatan (saldo minimum, pengeluaran gak biasa, anggaran hampir habis)
  yang muncul hanya kalau terjadi.

### Tahap 3: mencatat

- [x] **MW-370** Lembar catat cepat: angka, kategori, simpan.
- [x] **MW-371** "Lengkapi" untuk isian lain, serta pindah uang, template, dan impor
  mutasi dari tombol +.

### Tahap 4: Rencana

- [x] **MW-372** Daftar satu baris per bagian, dan halaman isi untuk tiap baris. Angka dan bilahnya
  menyusul di MW-373 sampai MW-375.
- [x] **MW-373** Angka dan bilah untuk "Bulan ini".
- [x] **MW-374** Angka dan bilah untuk "Jangka panjang".
- [x] **MW-375** Angka untuk "Laporan" dan "Dompet dan kategori".
- [x] **MW-376** Tombol "fitur lain" untuk yang belum dipakai.

### Tahap 5: halaman lain

- [x] **MW-377** Dompet.
- [x] **MW-378** Transaksi.
- [x] **MW-379** iPad dan laptop.

### Tahap 6: merapikan

- [x] **MW-380** Tema gelap, kontras tinggi, huruf besar, layar 320px, dan mode privasi.
- [x] **MW-381** Panduan mengikuti tampilan baru dan tidak lagi terbuka semua sekaligus
  (dulu sekitar 58 layar di iPhone, sekarang sekitar 5).
- [x] **MW-382** Perbaikan kartu yang ikut dipakai: batang Rekap mingguan tidak sejajar
  (batang dengan nama bulan naik 14px) dan angka Rekap bulanan tidak rata kanan.
- [x] **MW-383** Klik yang hilang di layar lebar kalau kartu disusun ulang selagi tombol ditekan.
- [x] **MW-386** Klik yang salah sasaran di WebKit layar lebar sesudah kartu disusun ulang, yang
  membuat tes kadang gagal dan menahan publikasi. MW-383 tidak menutupnya.
- [x] **MW-387** Sesudah klik mouse, kartu disusun tanpa menunggu 60 milidetik; jeda itu hanya
  perlu untuk sentuhan.
- [x] **MW-388** Tes pilihan bahasa tidak lagi menunggu jaringan sepi, yang kadang tidak terdeteksi di
  Firefox.
- [x] **MW-390** "Fitur lain" jadi halaman sendiri, dikelompokkan menurut gunanya. Pilihan pemilik dari tiga
  contoh, 26 Desember 2026.

### Tahap 8: bagian dalam

Masukan pemilik, 26 Desember 2026: halaman depannya sudah pas, tapi isinya masih gaya lama. Satu tugas satu PR,
seperti sebelumnya. Kerjakan sebelum tahap 7. Tampilan lama tidak berubah: gayanya dibatasi ke `.plan-detail`, atau
ke komponen yang tahu sedang di tampilan baru.

- [x] **MW-391** Kulit halaman dalam: tanpa kotak, judul tidak dobel, huruf paling kecil 13px, baris dan tombol seragam.
- [x] **MW-392** Halaman yang belum diisi: ikon, satu kalimat, dan satu tombol utama selebar layar.
- [x] **MW-393** "Cara menghitungnya": penjelasan panjang dilipat, yang tampil satu kalimat.
- [x] **MW-394** Kepala halaman dalam: pilihan mata uang dan bulan tidak memakan dua baris.
- [x] **MW-395** Anggaran.
- [x] **MW-396** Aman dibelanjakan, Tagihan rutin, dan Perkiraan saldo: angka utama di atas, lalu barisnya.
- [x] **MW-397a** Fitur yang sudah diisi: daftar, tombol, dan batangnya satu gaya di 20 fitur.
- [x] **MW-397b** Fitur yang sudah diisi: angka utama di atas, untuk target, utang, dana darurat, anggaran mingguan, dan lainnya.
- [x] **MW-398a** Laporan pendek: Rasio, Tempat teratas, Biaya harian, Perkiraan pemasukan, dan Inflasi.
- [x] **MW-398b** Laporan bergrafik: Tren, Kalender, Rekap, Kebutuhan dan keinginan, dan Laporan buatan sendiri.
- [x] **MW-399** Uang masuk dan keluar.
- [x] **MW-400** Halaman dari Dompet: Kekayaan bersih, Semua mata uang, Grafik saldo, Portofolio, Bunga.
- [x] **MW-401** Formulir di dalam fitur, misalnya tambah target atau utang.
- [x] **MW-402** Formulir transaksi lengkap dan pindah uang.
- [x] **MW-403** Rincian transaksi, pecah struk, dan atur dompet.
- [x] **MW-404a** Kelola kategori.
- [x] **MW-404b** Kategori otomatis, mata uang, cek kerapian, dan dialog lain.
- [x] **MW-405a** Halaman impor mutasi sebelum file dipilih.
- [x] **MW-405b** Hasil bacaan file, yang diperiksa sebelum disimpan.
- [x] **MW-405c** Antrean "Perlu dirapikan".
- [x] **MW-406** Menu akun, cadangan, dan profil.

### Tahap 7: ganti

- [ ] **MW-384** Tampilan baru jadi bawaan. **Tunggu pemilik** mencobanya di iPhone.
- [ ] **MW-385** Tampilan lama dihapus. **Tunggu pemilik.**

## Rancangan

Satu gagasan: stabilo di atas kalender. Hari yang belanjanya di bawah jatah dicoret
stabilo, dan hari yang berurutan menyambung jadi satu garis. Hari yang lewat jatah dibiarkan
kosong: tidak merah, tidak ada hitungan yang kembali ke nol, tidak ada kalimat yang
menyalahkan.

- **Warna:** latar `#f7f8f3`, hijau tua `#173b31`, stabilo `#d5ee96`, teks `#1b2b23`, teks
  pendamping `#52634f`, garis `#e3e7dc`. Pakai token yang sudah ada kalau nilainya sama.
- **Huruf:** font sistem. Angka utama 68px berat 600; judul halaman 28px; judul bagian
  19px; isi 16px; keterangan 14px; label menu bawah 12px. Angka memakai `tabular-nums`.
- **Hari ini**, dari atas: tanggal dan foto profil; "Aman dipakai hari ini" dengan angka
  besar yang distabilo; kalender bulan ini (kotak 44px, hari ini bergaris tepi, hari yang
  ditekan menampilkan pengeluarannya dalam satu baris); tombol rekap mingguan; tagihan
  berikutnya dengan kotak centang; transaksi hari ini.
- **Lembar catat:** angka besar, empat kategori yang paling sering dipakai, papan angka,
  Simpan. Sesudah tersimpan, angka besar turun dan muncul satu kalimat, misalnya
  "Tercatat. Masih ada ₺335".
- **Rekap mingguan:** layar hijau tua, tiga halaman, satu angka per halaman.
- **Rencana:** tiap baris berisi nama, satu angka, dan bilah kemajuan kalau ada targetnya.
- **Tulisan:** satu keterangan paling banyak satu kalimat. Penjelasan cara menghitung
  pindah ke halaman isi atau Panduan.
- **Gerak:** hanya sapuan stabilo, angka yang berubah, dan lembar yang muncul. Semuanya
  mati di `prefers-reduced-motion`.

## Jatah harian

- Jatah sehari = batas seluruh pengeluaran bulan itu dibagi jumlah hari dalam bulan.
- Tanpa batas seluruh pengeluaran, dipakai jumlah batas per kategori. Tanpa keduanya,
  dipakai rata-rata belanja harian tiga bulan penuh sebelumnya.
- Tagihan rutin tidak dihitung, baik di belanja maupun di jatah, supaya tanggal bayar
  sewa tidak otomatis lewat jatah.
- Pindah uang antar dompet sendiri dan transaksi yang dikecualikan dari laporan tidak
  dihitung.
- Tiap mata uang dihitung sendiri. Hari ini baru dinilai sesudah harinya selesai.
- Tanpa anggaran dan tanpa cukup riwayat, tidak ada hari yang dinilai.
- Rincian dari MW-363 (`src/lib/dailyAllowance.ts`), keputusan agen yang mudah diubah: tagihan
  rutin adalah pola bulanan yang sudah berulang tiga kali; kalau jatahnya dari batas per
  kategori, hanya belanja di kategori itu yang dihitung; riwayat kurang dari 14 hari tidak
  dipakai; bulan pertama dihitung sejak catatan pertama.

Angka besar "Aman dipakai hari ini" memakai hitungan "Aman dibelanjakan" yang sudah ada
(saldo dikurangi yang sudah disisihkan, dibagi sisa hari), tapi dilihat dari keadaan tadi pagi
lalu dikurangi yang keluar hari ini. Jadi mencatat ₺85 menurunkannya ₺85, seperti di contoh.
Tagihan rutin yang dicatat hari ini tidak mengurangi jatah, karena uangnya sudah disisihkan.

## Peta fitur

| Tempat | Isi |
| --- | --- |
| Hari ini | Aman dibelanjakan, kalender stabilo, hari tanpa jajan, tagihan berikutnya dan rutin, transaksi hari ini, rekap mingguan, peringatan |
| Tombol + | Catat transaksi, pindah uang, template, impor mutasi, foto bukti, tag, sub-kategori, lokasi |
| Dompet | Saldo, kelompok dompet, cek saldo, grafik saldo, saldo minimum, kekayaan bersih, portofolio, bunga dan deposito, mata uang, kunci bulan |
| Transaksi | Riwayat, cari dan saring, kategori otomatis, kelola dan ikon kategori, transfer antar dompet, pecah struk, kecualikan dari laporan, cek kerapian, unduh CSV |
| Rencana: bulan ini | Anggaran bulanan, mingguan, per tag atau dompet, 50/30/20, target hemat, pantau tempat belanja, kartu kredit, tagihan rutin, jatuh tempo ke kalender, periode gajian, pembagi gaji |
| Rencana: jangka panjang | Target tabungan, dana darurat, utang dan cicilan, patungan, biaya semester, acara dan trip, kebebasan finansial, aturan nabung, tantangan 52 minggu, pembulatan |
| Rencana: laporan | Rekap bulanan dan tahunan, tren, kalender setahun, rasio tabungan, tempat teratas dan tempat yang sering didatangi, pemasukan per sumber, perkiraan saldo dan pemasukan, umur uang, biaya hidup per hari, pengeluaran gak biasa, inflasi pribadi, refleksi bulanan, harga per pakai, harga dalam jam kerja, laporan buatan sendiri, ringkasan untuk AI dan diagram arus |
| Foto profil | Profil, cadangan dan pemulihan, balikin, privasi, bahasa, tema dan ukuran huruf, Panduan, pasang di HP |

Pilihan "Sederhana" dan "Lengkap" tidak dipakai di tampilan baru. Di tampilan lama tetap ada.

## Catatan terakhir

- Kartu dua kolom memakai `overflow-anchor: none` (MW-386). Halaman baru yang menyusun ulang kartu
  di layar lebar perlu aturan yang sama; `run_press_target` di `kerangka_browser.py` mengujinya.
- WebKit bisa dijalankan di mesin kerja dari image `mcr.microsoft.com/playwright/python` versi yang
  sama dengan CI, dengan `UANGKU_BROWSER=webkit`. Skenario `cashflow_browser.py` yang gagal
  mencetak `events`: klik dan perpindahan kartu terakhir.
- MW-365: gaya khusus tampilan baru ada di `src/styles/tampilan-baru.css`, dan warna stabilo di
  token `--stabilo` (lime di tema terang, hijau redup di tema gelap).
- MW-364: pilihannya disimpan per perangkat di `uangku:new-look:v1` (`src/lib/newLook.ts`). Di
  kode, layar Hari ini adalah halaman `today`, sedangkan Rencana adalah halaman lama `overview`
  dengan nama dan alamat baru (`#/rencana`), jadi semua hitungan Ringkasan tetap jalan. Impor
  mutasi sementara ada di menu akun dan sidebar.
- MW-381: isi Panduan tetap satu daftar di `guideSections.ts`. Bagian dengan `look: 'old'` atau `'new'`
  hanya tampil di tampilan itu; yang lain berlaku di keduanya, jadi kalimatnya jangan menyebut Ringkasan.
  `plan` menunjuk halaman yang dibuka tombolnya. Fitur baru di Rencana perlu bagian di sini, dan
  `GuidePage.test.tsx` mengingatkannya. Di MW-385: hapus `GuidePage` lama dan bagian `look: 'old'`.
- MW-380: `run_readable` di `kerangka_browser.py` membuka keempat layar dan lembar catat dalam enam
  keadaan (gelap, 375px, huruf besar, 320px, kontras tinggi, warna sistem) dan memeriksa kontras, lebar,
  dan kata yang terpotong. Layar baru cukup ditambahkan ke daftar alamatnya. Mode warna paksa menghapus
  latar, jadi tanda yang hanya berupa latar perlu aturan di `@media (forced-colors: active)`.
- MW-379: dua kolom mulai 1001px (`tampilan-baru.css`), termasuk iPad mendatar. Urutan di kode sama
  dengan di HP: kolom kiri dulu, lalu kanan. Di layar lebar saringan Transaksi ada di samping daftarnya,
  bukan di lembar, jadi `HistoryList` membaca lebar layar lewat `useMediaQuery`.
- MW-378: daftar di Transaksi adalah `HistoryList.tsx`, memakai `useHistoryView` yang sama dengan halaman
  lama. Antrean "Perlu dirapikan" dan "Pilih beberapa" masih memakai `TransactionTable` lama, jadi
  keduanya jangan ikut terhapus di MW-385. Barisnya (`EntryRow.tsx`) dipakai bersama Hari ini.
- MW-377: layar Dompet adalah `MoneyPage.tsx`, semua mata uang sekaligus. `WalletsPage` lama masih
  dipakai untuk dompet arsip, jadi jangan ikut terhapus di MW-385 sebelum arsipnya punya tempat lain.
  Baris kelompok `dompet` di `planRows.ts` tampil di sana, tapi alamat isinya tetap `#/rencana/<id>`.
- MW-406: menu akun di tampilan baru adalah dialog (`AccountSheet`), dirender lewat portal ke `body` supaya gaya bilah
  atas tidak mengenainya. Mengganti tampilan menutup menunya. `.app-shell` punya `data-look`.
- MW-405c: antrean "Perlu dirapikan" punya `ReviewList` sendiri dan judul halaman sendiri. Pilihan kategorinya
  (`QuickCategory`) sama dengan yang di tabel lama.
- MW-405b: bagian-bagian hasil bacaan dibuat sekali (`parts` di `RecoveryImportView`) lalu disusun sebagai tabel di
  tampilan lama dan sebagai `.import-row` di tampilan baru. Baris yang butuh keputusan terbuka sendiri.
- MW-405a: `RecoveryImportView` dibungkus `.import-new` di tampilan baru; judul dan keterangannya hilang, "Cara
  kerjanya" dilipat.
- MW-404b: `Modal` memberi `data-look="new"`, dan `tampilan-baru.css` memberi semua dialog dasar yang sama lewat
  `:where(.modal[data-look="new"])`, jadi aturan khusus satu dialog tetap menang.
- MW-404a: `useNewLook()` (dari `NewLookContext` di `App`) memberi tahu dialog tampilan mana yang aktif, dan `HowCounted`
  ikut melipat di sana. `More` adalah lipatan untuk isian yang jarang dipakai.
- MW-403: rincian transaksi memakai `EntrySheet` (nominal lewat `PlanHero`, fakta, lalu tindakan sebagai baris). Data
  bank ada di lipatan "Asal dan data bank". `ReceiptSplitDialog` dan `WalletEditor` memakai kelas `tx-form` yang sama.
- MW-402: `TransactionModal` menerima `newLook`. Isiannya dibuat sekali (`amountField`, `categoryFields`,
  `templateField`, `placeField`) dan hanya letaknya yang beda antara dua tampilan; pemeriksaan dan penyimpanannya sama.
- MW-401: penjelasan di atas tombol simpan dilipat `HowCounted` berlabel "Yang perlu kamu tahu". `run_forms` membuka
  tiap formulir; fitur baru yang punya formulir ditambahkan ke `FORMS`.
- MW-400: ukuran angka utama dihitung dari jumlah hurufnya (`--figure-length` di `PlanHero`), jadi angka panjang tidak
  patah di layar sempit.
- MW-399: Uang masuk dan keluar di tampilan baru adalah `CashflowPage`. `CashflowOverview` tetap menghitung dan memakai
  tampilan lama di Ringkasan lama; potongan bersamanya (pilihan dompet, peringatan, catatan) dibuat sekali di sana.
- MW-397a: gaya fitur yang sudah diisi ada di satu blok di `tampilan-baru.css`. `run_filled` mengisi ke-20 fitur dengan
  data sintetis; fitur baru yang punya isian ditambahkan ke `FILLED` dan `FILLED_PLANS`.
- MW-396: `PlanHero` dan `PlanBar` adalah angka utama satu halaman. Baris yang isinya nol tidak tampil di halaman
  sendiri. `RecurringRows` menggantikan `RecurringList` di tampilan baru; `.open-row` adalah baris yang bisa dibuka.
- MW-395: Anggaran di tampilan baru adalah `BudgetOverview`, terpisah dari panel lama di `App.tsx`. `.plan-hero`
  (label, angka 44px, batang, satu keterangan) dan `.open-row` (baris yang bisa dibuka) dipakai lagi di MW-396 dan
  seterusnya.
- MW-394: pilihan mata uang ada di kepala halaman, di HP sebaris dengan tombol kembali, dan `everyCurrency` di
  `planRows.ts` menandai halaman yang tidak mengikuti mata uang sehingga pilihannya tidak tampil. Bulan jadi satu
  kendali selebar layar. Transaksi memakai kepala yang sama.
- MW-393: `HowCounted` melipat penjelasan panjang di halaman sendiri; di Ringkasan lama teksnya tampil seperti biasa.
  `note` untuk satu kalimat yang tidak boleh terlewat, misalnya "Perkiraan kasar". `run_plan` menolak paragraf di atas
  160 huruf di luar lipatan. Satu kalimat di Kebutuhan dan keinginan dikecualikan, yang tampil saat
  belum ada pemasukan.
- MW-392: `PartStart` membungkus teks lama tiap kartu. Di halaman sendiri yang tampil ikon dan `hint` dari
  `planNeeds.ts`; di Ringkasan lama tetap teks lamanya. Tombol sesudahnya melebar lewat CSS. Kartu yang butuh bagian
  lain dulu memakai `go`, misalnya Aturan nabung ke Target tabungan.
- MW-391: `.plan-detail` menaikkan token `--text-*`, jadi kartu lama ikut membesar tanpa diubah satu per satu.
  Judul kartu (`.stat-label`) disembunyikan dan `FoldHeader` tidak tampil di halaman sendiri, kecuali yang di
  Uang masuk dan keluar. `run_plan` memeriksa tiap halaman: tanpa kotak, judul sekali, huruf paling kecil 13px.
- MW-390: halaman "Fitur lain" (`#/rencana/lain`, dan `#/rencana/lain-dompet` dari Dompet) ada di
  `PlanOthers.tsx`. Kelompok, ikon, dan kalimatnya di `NEEDS`; fitur baru yang tidak `always` wajib ada di
  sana, dan `PlanOthers.test.tsx` mengingatkannya. Kalimatnya paling panjang 36 huruf supaya satu baris:
  baris kedua membuat halaman bergeser waktu kembali. Yang sudah punya angka menampilkan angkanya.
- MW-376: baris bertanda `always` di `planRows.ts` selalu tampil. Sisanya tampil kalau penyimpanannya
  berisi (`useUsedPlans.ts`), atau menunggu di halaman "Fitur lain" (dulu tombol). Tidak ada catatan pemakaian
  yang disimpan, jadi laporan yang jalan sendiri tapi tidak bertanda (misalnya Umur uang) tetap di sana
  walaupun sering dibuka.
- MW-373: angka tiap baris dari `PLAN_FIGURES` di `src/hooks/usePlanFigures.ts`, satu fungsi per baris,
  memakai hitungan yang sama dengan kartunya. Angkanya mengisi tombol yang sudah ada, bukan mengganti
  tombolnya, supaya tekanan tidak hilang. Baris tanpa angka: Jatuh tempo ke kalender, Pembagi gaji,
  Nabung dari pembulatan, Rekap tahunan, Tren, Kalender setahun, Tempat teratas, Tempat yang sering
  didatangi, Pemasukan per sumber, Refleksi. Dengan 10.000 catatan di mesin kerja: nama baris tampil
  sekitar 0,3 detik, semua angka 0,8 sampai 1 detik, tugas terlama 0,2 detik.
- MW-372: daftar barisnya di `src/lib/planRows.ts`, alamatnya `#/rencana/<id>`. Isi tiap baris adalah
  kartu lama dari `planCards` di `App.tsx`, yang juga dipakai Ringkasan lama. Nama barisnya di properti `label`, karena teks di
  `name` tidak dibaca `scripts/teks-layar.mjs`. `cashflowResult` dan kawan-kawan masih dihitung juga
  saat yang tampil hanya daftarnya.
- MW-370: tombol + di HP membuka `QuickSheet`; "Lengkapi" membuka `TransactionModal` lewat
  `QuickEntry`. Tombol "Catat transaksi" di layar lebar tetap membuka formulir lengkap. Kalau browser
  menolak menyimpan, catatannya sudah ada di pekerjaan yang belum tersimpan (`ledger.dirty`), jadi
  lembarnya memanggil `ledger.retry`, bukan menyimpan catatan baru.
- MW-369: peringatan anggaran di Hari ini dihitung sendiri oleh `currentBudget.ts` untuk bulan (atau
  periode gajian) yang berjalan, karena laporan di `App.tsx` hanya dihitung di halaman `overview` dan
  mengikuti bulan yang dipilih di sana.
- MW-368: story memakai `Modal` biasa; warnanya dari `.modal:has(> .week-story)`. Tidak ada tanda "sudah
  dibuka" yang disimpan: tombol besarnya tampil tiga hari pertama tiap minggu, sesudahnya satu baris.
- MW-367: `useUpcoming.ts` dan `entryIcon.ts` dipakai bersama tampilan lama; jangan ikut terhapus di
  MW-385.
- MW-363: menghitung satu bulan dari 10.000 catatan makan sekitar 0,2 detik di mesin kerja,
  hampir semuanya untuk mencari tagihan rutin (`detectRecurring`). Kalender (MW-366) menggambar
  tanggalnya dulu, lalu stabilonya menyusul (`useDeferredValue`).
- MW-366: kalender memakai batas anggaran asli, bukan batas yang sudah ditambah sisa bulan lalu.
  "Jatah rata-rata sehari" di bawah kalender beda dengan "Jatah hari ini" di hitungan angka besar:
  yang pertama dari anggaran sebulan, yang kedua dari uang bebas tadi pagi.
