# Uangku

Pencatat keuangan pribadi untuk rekening dan e-wallet, dengan saldo, pemasukan,
pengeluaran, transfer, impor mutasi, serta kategori yang bisa disesuaikan.

- **Alamat publik:** <https://zayyan353.github.io/uangku/>
- **Alamat pengembangan lokal:** <http://127.0.0.1:4180>
- **Status versi, tes, dan batasan:** [STATUS.md](STATUS.md)

Catatan keuangan disimpan di browser masing-masing. Alamat lokal dan alamat
publik mempunyai penyimpanan terpisah; publikasi kode tidak memindahkan data.
Gunakan cadangan JSON untuk memindahkan catatan secara sengaja.

## Fitur

Cara pakai setiap fitur, langkah demi langkah, ada di halaman **Panduan** di
dalam aplikasi (sidebar, atau menu akun di HP).

- **Tema:** Sistem, Terang, atau Gelap; pilihan diingat per browser.
- **Bahasa:** Bahasa Indonesia, English, atau Türkçe di menu akun. Tanggal ikut bahasa itu; angka dan nominal tetap berformat Indonesia. Pilihan diingat per browser dan tidak ikut cadangan.
- **Dompet:** tambah rekening atau e-wallet dengan satu mata uang. Dompet yang
  sudah mempunyai histori dapat diarsipkan dan diaktifkan kembali. Penghapusan
  permanen hanya tersedia bila saldo awal nol dan tidak ada catatan atau fakta sumber.
  Dompet cash tidak digunakan dalam pembukuan aktif.
  Dompet dapat dikelompokkan (misalnya Indonesia, Turki, Tabungan) dengan subtotal
  per kelompok; kelompok hanya label tampilan dan ikut cadangan lengkap.
- **Mata uang:** Kelola mata uang menyediakan 165 kode dari katalog ISO 4217
  yang didukung. Tambah atau sembunyikan pilihan tanpa menghapus histori;
  laporan mata uang tersembunyi yang sudah dipakai tetap dapat dibuka.
  Nominal mengikuti jumlah digit pecahan mata uang, termasuk 0, 2, 3, atau 4 digit.
- **Ringkasan:** saldo aktual memakai batas tanggal hari ini. Transaksi masa
  depan diizinkan dengan peringatan dan ditampilkan terpisah. Setiap mata uang
  mempunyai laporan sendiri; nominal berbeda mata uang tidak dijumlahkan langsung.
  Bila ada lebih dari satu mata uang, perkiraan total opsional memakai kurs acuan
  yang diketik sendiri, berlabel perkiraan, dan disimpan di browser ini saja.
  Mode sederhana di menu akun menyembunyikan kartu tambahan; datanya tetap ada.
- **Transaksi dan transfer:** catat pemasukan, pengeluaran, perpindahan antar
  dompet, biaya transfer, dan kurs manual. Tanggal debit dan kredit transfer
  dipertahankan. Pencarian seluruh periode, filter, kategori massal, dan rincian
  nominal membantu memeriksa histori.
- **Kategori:** tambah atau kurangi pilihan dan kelola aturan kata kunci sendiri.
  Kecocokan yang jelas dapat diisi otomatis, sedangkan yang ambigu menjadi saran.
  Kategori dan aturan pribadi tidak ditimpa oleh pembaruan aturan bawaan.
- **Sub-kategori:** pemasukan dan pengeluaran boleh diberi rincian di bawah
  kategorinya, misalnya Makan › Kopi, lalu disaring di Transaksi. Ringkasan
  menjumlahkan tiap sub-kategori, dan CSV riwayat punya kolomnya sendiri. Ikut ke
  cadangan; file cadangan lama tetap bisa dipulihkan.
- **Pecah struk:** satu pengeluaran bisa dibagi ke beberapa kategori dari
  Rincian transaksi. Catatan transaksinya tidak berubah; laporan kategori dan
  anggaran menghitung tiap baris.
- **Kecualikan dari laporan:** transaksi yang jarang terjadi, misalnya beli
  laptop, bisa dikeluarkan dari kategori, anggaran, dan tren lewat Rincian
  transaksi. Saldo tetap menghitungnya.
- **Impor:** pembaca otomatis XLSX Ziraat TRY/TL, pembaca otomatis PDF riwayat
  transaksi Bank Jago (IDR), dan pemetaan kolom CSV, TSV, atau XLSX umum untuk
  dompet aktif dalam mata uang yang didukung.
- **Fakta sumber:** keterangan, tanggal, nominal, dan saldo bank disimpan
  terpisah dari anotasi pengguna. Pratinjau memeriksa saldo antarbaris, impor
  berulang, dan kemungkinan tumpang tindih dengan catatan yang sudah ada.
  Pelengkapan histori dan backfill memerlukan peninjauan bukti serta saldo awal.
- **Penyimpanan:** tab usang ditolak agar tidak menimpa data terbaru. Kegagalan
  menyimpan menyediakan pemulihan draft dan percobaan ulang. Cadangkan dan
  pulihkan catatan melalui JSON.

Aplikasi belum terhubung ke API bank dan tidak menyinkronkan rekening otomatis.
PDF bank lain dan XLS lama belum didukung. Pembacaan format umum memakai pilihan kolom
yang dikonfirmasi pengguna, bukan janji mendukung seluruh format ekspor bank.

## Mulai memakai

1. Tampilan awal memakai data contoh fiktif. Pilih **Mulai pakai data sendiri**
   lalu **Bawa transaksi saya** untuk menyimpan transaksi yang kamu tambahkan beserta
   rekeningnya. Kamu juga bisa meninjau transaksi contoh yang ingin dibawa atau
   memilih **Mulai dari kosong**.
2. Buka **Kelola mata uang** bila mata uang yang dibutuhkan belum terlihat.
   Buka **Dompet** untuk menambah atau menyesuaikan rekening dan e-wallet.
3. Isi saldo awal sebelum transaksi pertama yang ingin dicatat. Jika mulai
   mencatat dari hari ini, gunakan saldo hari ini dan catat transaksi berikutnya.
4. Gunakan **Catat transaksi**, **Pindah uang**, atau **Impor mutasi**.
5. Pilih **Cadangkan semuanya** sebelum mengganti browser, perangkat, atau alamat
   aplikasi, serta sebelum mengganti catatan lewat **Pulihkan cadangan**.

### Impor mutasi

Pilih dompet aktif dengan mata uang yang sesuai. File maksimal 8 MiB dan harus
mewakili satu rekening dalam satu mata uang; impor tidak menukar mata uang.

**Ziraat otomatis:** pilih mode Ziraat untuk XLSX rekening TRY/TL dengan kolom
`Tarih`, `Fiş No`, `Açıklama`, `İşlem Tutarı`, dan `Bakiye`.

**Bank Jago otomatis:** pilih mode Bank Jago untuk PDF "Riwayat Transaksi"
(*Pocket Transactions History*) yang diunduh dari aplikasi Jago, satu Kantong
per file, ke dompet IDR. PDF dibaca di browser; teksnya harus asli dari aplikasi
(bukan hasil pindai atau foto) dan tidak terkunci kata sandi. Unduh tanpa filter:
saldo setiap baris harus sama dengan saldo baris sebelumnya ditambah jumlahnya,
jadi PDF yang hanya berisi uang masuk, atau yang halamannya hilang, ditolak.
- Uang dari dan ke **orang lain** dicatat sebagai pemasukan dan pengeluaran.
- Pindah Kantong, transfer dari atau ke **rekening atau e-wallet milikmu**, dan
  isi saldo e-wallet hanya mengubah saldo; keduanya **tidak** dihitung sebagai
  pemasukan atau pengeluaran (jenis perpindahan).
- Rekening milikmu dikenali dari **nama pemilik di bagian atas PDF** yang tercetak
  di rekening lawan (termasuk yang disamarkan, mis. `DANATOPUP ZAY…SYA`). Nomor
  rekening saja tidak dianggap bukti, karena virtual account bisa dibuat atas nomor
  HP kamu untuk bayar pihak lain.
- **Shopee dan ShopeePay** tidak bisa diekspor mutasinya, jadi uang ke sana
  dicatat pengeluaran dan uang dari sana dicatat pemasukan, tanpa melihat nama.
- Kategori diisi bila bank menyebutnya: GO-FOOD → Makan & minum, transaksi kartu
  yang kembali dengan ID dan nominal sama → Pengembalian dana, bonus → Cashback.
  Sisanya mengikuti aturan kategori. Bila tidak ada aturan yang cocok, baris
  diberi kategori umum dari arah uangnya: uang masuk → Pemasukan, uang keluar ke
  Shopee → Belanja, pembelian reksa dana (Bibit) → Investasi, uang keluar lain →
  Lainnya. Jenis dan kategori setiap baris tetap bisa diubah di pratinjau.

Baris Jago disimpan sebagai fakta bank format umum, jadi format cadangan tidak
berubah. Mengimpor PDF yang sama atau periode yang tumpang tindih menandai baris
yang sudah ada sebagai duplikat.

**CSV / Excel umum:**

1. Pilih file CSV, TSV, atau XLSX. Sesuaikan pemisah CSV, worksheet, dan baris
   judul kolom bila diperlukan.
2. Petakan tanggal, keterangan, nominal bertanda positif/negatif **atau** kolom
   debit dan kredit terpisah, serta **saldo setelah setiap mutasi**. Saldo bank
   yang sebenarnya wajib tersedia; aplikasi tidak mengarangnya.
3. Pilih format tanggal, pemisah desimal, dan urutan transaksi. Referensi dan
   kolom mata uang dapat dipetakan bila tersedia. Konfirmasi bahwa mata uang
   file sama dengan dompet tujuan.
4. Buat pratinjau. Tanggal atau nominal tidak valid, mata uang berbeda,
   pecahan berlebih, formula, atau rangkaian saldo yang tidak konsisten ditolak.
5. Tinjau pilihan transaksi, kategori, kemungkinan duplikasi, saldo awal, dan
   proyeksi saldo sebelum menekan **Simpan**. Mengubah pemetaan membatalkan
   pratinjau lama. Memilih file saja belum menyimpan transaksi.

**File tanpa kolom saldo.** Setelah memilih file, centang **File ini tidak punya
kolom saldo**. Barisnya disimpan sebagai catatan biasa, bukan data bank: saldo
awal dompet tidak diubah, tidak ada saldo yang dihitung dari file, dan
kelengkapan mutasi tidak bisa diperiksa. Baris dengan tanggal, nominal, dan
keterangan yang sama dengan catatan dompet itu tidak ikut disimpan kecuali kamu
mencentangnya. Bandingkan saldo dompet dengan aplikasi bank sesudah menyimpan.

Pada impor umum, debit dan kredit langsung masuk ke saldo. Keterangan yang
belum memastikan jenis transaksi ditandai **Perlu dicek**. Misalnya, kamu
bisa menandai `FAST FOOD RESTAURANT` sebagai pengeluaran jika itu memang
pembelian makanan. Keterangan operasi yang dikenali secara utuh, seperti
`GIDEN HAVALE` pada debit, tetap bisa dikenali otomatis.

Pada pembaca Ziraat otomatis, penanda bank yang dikenali mengikuti pemetaan
yang ditetapkan. Setor ATM menjadi pemasukan, tarik ATM menjadi pengeluaran,
PREPAID masuk menjadi Cashback, dan pokok transfer menjadi perpindahan dana.
Pembayaran kartu yang tujuannya belum diketahui memakai kategori Belanja.
Tarik tunai di ATM bank lain (`YURTİÇİ ATM P.Ç.`) dan tanpa kartu lewat QR
(`ATM QR ILE PARA ÇEKME`) ikut dikenali. Komisi dan BSMV ATM bank lain, yang
dicatat bank sebagai baris terpisah, menjadi pengeluaran Biaya bank.
Refund pembelian kartu (`SATIŞ IADE` bersama nomor kartu) yang masuk menjadi
pemasukan Pengembalian dana; refund lain tetap perlu dicek. Pokok transfer
yang keterangannya terpotong bank dikenali dari baris biaya transfer bernomor
fiş dan bertanggal sama, lalu dicatat sebagai perpindahan dana.

Filter dan kategori massal pada pratinjau berlaku untuk baris yang terlihat.
Tombol **Simpan** menyertakan semua baris yang masih dipilih, termasuk yang
tersembunyi oleh filter atau halaman lain. Kesamaan saldo akhir saja belum
membuktikan bahwa seluruh histori rekening sudah lengkap.

Jika impor Excel lama menyimpan `Caf&#233;` dan file asli menampilkan `Café`,
bandingkan tanggal, nominal, saldo setelah mutasi, dan referensinya. Saat Uangku
meminta keputusan untuk baris yang sama, pilih **Pertahankan catatan** agar
mutasi tersebut hanya dihitung sekali.

### Merapikan kategori

Buka **Transaksi → Isi kategori otomatis** untuk meninjau kategori kosong
lintas periode dan mata uang. Kecocokan jelas dipilih otomatis; saran ambigu
menunggu pilihan. Kategori manual, nominal, tanggal, dan fakta bank dipertahankan.
Konfirmasi jenis transaksi tetap merupakan keputusan tersendiri.

Gunakan **Kelola kategori** untuk mengubah pilihan dan aturan kata kunci.
Menghapus kategori dari pilihan tidak menghapus nama kategori pada histori.
**Cadangkan semuanya** menyertakan kategori yang belum dipakai dan aturan dalam
urutan tersimpan. **Kelola kategori** juga menyediakan ekspor dan impor khusus
pengaturan kategori.

## Penyimpanan dan cadangan

Catatan tersimpan di `localStorage` browser dan perangkat yang sedang dipakai.
Aplikasi tidak memiliki akun pengguna, penyimpanan server, atau sinkronisasi
antarperangkat. File mutasi dibaca di browser, tanpa dikirim ke server aplikasi.

Di situs terbitnya (alamat https), setelah pernah dibuka dengan internet, Uangku
bisa dibuka lagi tanpa internet: browser menyimpan salinan halaman aplikasi,
manifest, dan ikon (bukan catatan), memakai salinan halaman itu hanya saat
jaringan tidak terjangkau, dan footer lalu menulis "Offline · versi `<commit>`".

- Browser, perangkat, mode privat, protokol, domain, dan port yang berbeda
  mempunyai penyimpanan terpisah.
- **Cadangkan semuanya** mengunduh satu file JSON berisi dompet, transaksi,
  fakta sumber, pengaturan mata uang, daftar kategori, dan aturan kategori,
  serta (bila diisi) anggaran, template, batas seluruh pengeluaran, kurs acuan,
  nilai investasi, daftar utang, target tabungan, pengaturan kartu kredit, aset
  lain, ikon kategori, acara, tanggal gajian, pengaturan anggaran berlanjut, pantauan tempat belanja, patungan dengan teman, jam kerja, dana darurat, inflasi resmi, portofolio, refleksi bulanan, aturan nabung, tantangan 52 minggu, target hemat, anggaran mingguan, mode tampilan Ringkasan, harga per pakai, pecahan struk, pilihan hari tanpa jajan, pilihan kebutuhan/keinginan pembagian 50/30/20, saldo minimum dompet, tanggal cek saldo, tanda langganan, riwayat nilai kekayaan bersih dan portofolio, daftar transaksi yang dikecualikan dari laporan, kelompok dompet, cicilan kartu kredit, limit, poin, dan cashback kartu, bunga dompet dan deposito, biaya awal semester, laporan buatan sendiri, anggaran per tag atau dompet, kunci bulan, hari awal minggu, serta foto bukti transaksi. Tampilan dan pilihan perangkat tidak ikut.
- Untuk memulihkannya, pilih **Pulihkan cadangan**, periksa jumlah tiap jenis
  data, lalu pilih **Pulihkan semuanya**. Catatan dan pengaturan kategori di
  browser tujuan akan diganti bersama; isian lain yang ada di file ikut
  mengganti isian di browser tujuan, sedangkan isian yang tidak ada di file
  (misalnya pada cadangan lama) dibiarkan.
- **Kirim ke perangkat lain** di menu akun menampilkan cadangan lengkap yang
  sama sebagai rangkaian kode QR. Di perangkat lain, **Terima dari perangkat
  lain** membacanya dengan kamera lalu menampilkan kotak pemulihan yang sama.
  Kodenya dibaca kamera langsung, tanpa internet atau server. Siapa pun yang
  bisa memotret layar pengirim bisa membaca isinya.
- **Profil** di menu akun memisahkan catatan, misalnya Pribadi dan Usaha, di
  browser yang sama. Membuka profil lain memuat ulang halaman; profil yang tadi
  terbuka disimpan persis seperti adanya. **Cadangkan semuanya** hanya berisi
  profil yang terbuka, dan memulihkan cadangan hanya mengganti profil yang
  terbuka. Tema, ukuran huruf, privasi, dan bahasa sama untuk semua profil.
- Sebelum **Pulihkan semuanya** mengganti isi browser, dan sebelum impor mutasi
  disimpan, Uangku menyimpan salinan isi yang sekarang di IndexedDB browser ini
  (satu salinan terakhir, tidak ikut cadangan). Menu akun lalu menawarkan
  **Balikin ke sebelum pemulihan** atau **Balikin ke sebelum impor**, lewat
  kotak pemulihan yang sama. Kalau salinan gagal disimpan, langkahnya baru jalan
  setelah ada cadangan dari isi yang sama persis.
- **Cadangkan transaksi saja** memakai format keuangan sebelumnya. Memulihkan
  file lama ini mengganti catatan keuangan dan mempertahankan pengaturan
  kategori di browser tujuan.
- Aplikasi membatasi data keuangan sampai **8 MiB** dan pengaturan kategori
  sampai **128 KiB**, tetapi yang lebih dulu tercapai adalah kuota penyimpanan
  browser. Di Chrome dan Edge kuotanya 5.242.880 karakter untuk semua data di
  satu alamat situs; pada pengukuran sintetis 10.000 baris impor memakai ±3,4
  sampai 3,6 juta karakter dan impor yang membuat catatan menjadi 15.000 baris
  ditolak. Batas browser lain belum diukur. Pemakaiannya terlihat di **Privasi
  dan cadangan**. Bila penuh, simpan atau impor berikutnya ditolak dan catatan
  yang sudah tersimpan tetap utuh; ruang untuk pemulihan mengikuti kuota yang
  sama.
- Pembaruan situs tidak memindahkan catatan dari alamat lokal ke alamat publik.
  ZIP source aplikasi juga tidak otomatis menyertakan data browser.

### Tambah ke Layar Utama

Uangku bisa dipasang seperti aplikasi. Di iPhone, buka situsnya di Safari, pilih
**Bagikan → Tambah ke Layar Utama**. Di Android, buka di Chrome, pilih menu
**⋮ → Instal aplikasi** (atau **Tambahkan ke layar utama**).

**Penting untuk iPhone:** aplikasi yang dibuka dari Layar Utama punya
penyimpanan **terpisah dari Safari**. Catatan yang sudah ada di Safari tidak ikut
pindah, jadi aplikasinya akan tampak kosong; datamu tidak hilang. Untuk
memindahkannya:

1. Di Safari, pilih **Cadangkan semuanya** dan simpan file JSON-nya.
2. Buka Uangku dari ikon di Layar Utama.
3. Pilih **Pulihkan cadangan**, pilih file tadi, periksa jumlahnya, lalu
   **Pulihkan semuanya**.

Setelah itu, catat di salah satu tempat saja (Safari atau Layar Utama) supaya
catatan tidak terpecah di dua penyimpanan.

### Catat cepat lewat alamat

Alamat `#/catat` membuka formulir pengeluaran atau pemasukan baru yang sudah
terisi, misalnya dari aksi **Buka URL** di app Pintasan iPhone:

```
https://zayyan353.github.io/uangku/#/catat?jenis=keluar&nominal=25000&kategori=Makan&catatan=Kopi&dompet=Jago
```

Isian yang dikenali: `jenis` (`keluar` atau `masuk`), `nominal`, `kategori`,
`catatan`, dan `dompet` (nama dompet). Semuanya boleh dikosongkan. Yang tidak
cocok disebutkan di atas formulir dan tidak ditebak. Tidak ada yang tersimpan
sebelum **Simpan transaksi** ditekan, dan alamatnya dikembalikan ke halaman
biasa supaya muat ulang tidak membuka formulir lagi. Pintasan membuka alamat di
Safari, jadi di iPhone pakai alamat ini di tempat kamu biasa mencatat (lihat
catatan penyimpanan di atas). Aplikasi yang terpasang di Android atau komputer
juga punya pintasan **Catat pengeluaran** dan **Catat pemasukan** saat ikonnya
ditekan lama atau diklik kanan.

Jangan masukkan mutasi bank asli, cadangan pribadi, kredensial, atau data
keuangan nyata ke repository publik. Pengujian menggunakan fixture sintetis.

## Pengembangan lokal

Prasyarat: **Node.js 22.12 atau lebih baru** dan npm. Workflow memakai Node.js 24.
Jalankan dari direktori proyek:

```sh
npm ci
npm run dev
```

Buka <http://127.0.0.1:4180>. Pada PC yang menyertakan launcher lokal,
`Jalankan-Uangku.cmd` menyediakan cara lain untuk menjalankan aplikasi.
Catatan prosedur lokal ada di [LOCAL_WORKFLOW.md](LOCAL_WORKFLOW.md).

```sh
npm test
npm run build
npm run preview
```

`npm test` menjalankan tes unit. Build mencakup pemeriksaan TypeScript dan
menghasilkan situs statis di `dist/`; preview juga memakai port 4180.
Gunakan server HTTP untuk perilaku penyimpanan browser yang konsisten.

Pengujian browser di `tests/` memerlukan Python, Playwright, dan Chromium.
Setiap skrip menerima direktori bukti, misalnya:

```sh
python tests/browser_smoke.py --output ../work/browser-smoke
```

Gunakan `UANGKU_TEST_URL` untuk server pengujian selain alamat lokal bawaan.
Fixture pengujian tidak memakai data keuangan pengguna.

## Publikasi dengan GitHub Pages

Workflow **Periksa Uangku** menjalankan tes unit, build, regresi browser,
pemeriksaan sumber/backfill, UX, dan performa. Workflow **Publikasikan Uangku**
memakai gate tersebut, lalu menerbitkan `dist/` yang sama dengan yang diuji:
situs dibangun sekali per run dan sidik jarinya dicocokkan sebelum terbit.
Publikasi dipicu oleh push ke `main` atau pemicu manual dengan konfirmasi
rilis. Job deployment hanya berjalan setelah pemeriksaan berhasil.
Pull request yang hanya mengubah file `.md` (di luar `src/` dan `public/`)
melewati tes browser; tes unit dan build tetap jalan, dan pemeriksaan
**Tes browser (gerbang)** mencatat alasannya. Gate publikasi tidak pernah
melewati tes browser.

Situs memakai base relatif agar dapat dihosting pada subpath `/uangku/`.
Lihat hasil workflow pada GitHub Actions untuk status pemeriksaan dan
deployment yang sebenarnya; hasil lokal saja tidak membuktikan CI eksternal
atau publikasi sudah berhasil. Data pribadi tetap berada di browser pengguna.

## Pustaka pihak ketiga

Berkas aplikasi memuat React, React DOM, lucide-react, fflate, fast-xml-parser,
qrcode-generator (MIT, untuk membuat kode QR), dan jsQR (Apache-2.0, untuk
membaca kode QR dari kamera). Lisensi aslinya ada di
`public/lisensi-pihak-ketiga.txt`, yang ikut terbit sebagai
`lisensi-pihak-ketiga.txt`.
