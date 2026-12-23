# Checklist siap jual Uangku

Dibuat 22 Desember 2026 (MW-241) setelah semua ide pilihan pemilik selesai.
Pemilik ingin setiap fungsi dirapikan sampai tidak ada yang setengah jadi,
karena Uangku mungkin dijual. Daftar ini urutan kerjanya. Setiap butir
dikerjakan sebagai MW sendiri di `MICRO_TASKS.md`, lalu dicentang di sini.

Yang **tidak** masuk tahap ini: ide 19 (menunggu contoh file mutasi bank),
ide 36, 39, 49, dan 50 (menunggu pilihan pemilik), dan halaman jualan (ide 64),
yang dikerjakan paling akhir setelah daftar ini selesai.

## Standar siap jual

Satu fungsi dianggap siap jual kalau delapan hal ini benar:

1. **Lengkap.** Tidak ada sub-tugas terbuka yang membuat fungsinya terasa
   setengah jadi. Sub-tugas yang memang tidak bisa dibuat (misalnya butuh
   server) disebut di Panduan sebagai batas, bukan disembunyikan.
2. **Ikut cadangan.** Semua yang disimpan fungsi itu ikut "Cadangkan
   semuanya" dan kembali saat dipulihkan (keputusan pemilik 15 Desember 2026).
   Pilihan tampilan per perangkat (tema, ukuran huruf, privasi) tetap di luar.
3. **Ada di Panduan,** dengan batasnya ditulis jujur.
4. **Ikut `docs/panduan-desain.md`,** diperiksa dengan bagian 17.
5. **Keadaan lain dirancang:** kosong, gagal, data banyak, nama panjang,
   nominal besar.
6. **Jalan di semua layar dan browser target:** Chrome dan Safari, di
   desktop, iPad (tegak dan mendatar), dan iPhone (320 dan 390px), tema
   terang dan gelap, kontras tinggi, dan huruf besar. Lihat bagian
   "Browser dan perangkat target" di bawah.
7. **Ikut mode privasi dan mode sederhana** dengan cara yang masuk akal.
8. **Ada tesnya:** tes unit untuk hitungan, tes browser untuk tampilan.

## Browser dan perangkat target

Keputusan pemilik 22 Desember 2026: "Fyi gw mau web itu itu optimal di
chrome & safari, terus buat perangkatnya itu di desktop, ipad, & iphone".
Berlaku untuk semua fungsi, termasuk yang sudah dirapikan, animasi (ide 83),
dan halaman jualan (ide 64).

Yang dicek otomatis di CI, dan batasnya:

| Target | Yang jalan di CI | Belum terbukti |
|---|---|---|
| Chrome desktop | Chromium dari Playwright, layar 900 sampai 1440px | Chrome bermerek dengan ekstensi pengguna |
| Safari desktop | WebKit dari Playwright di Linux (mesin yang sama dengan Safari, bukan Safari asli) | Safari asli di Mac |
| iPhone | Layar 360 dan 390px di Chromium, Firefox, dan WebKit; sebagian suite juga menyalakan sentuh dan mode HP | Safari asli di iPhone: bilah alamat yang menyusut, area aman, keyboard, pemilih tanggal, pasang ke Layar Utama |
| iPad | Layar 820x1180 dan 1180x820 dengan sentuh di semua halaman (`tablet_browser.py`, T10) | iPad asli |

Firefox ikut dites karena sudah ada di CI, tapi bukan target.

- [x] **T10.** Ukuran iPad tegak (820x1180) dan mendatar (1180x820), dengan
  sentuh menyala, masuk ke suite tata letak utama, supaya setiap halaman
  dicek tidak meluber dan tombolnya tetap bisa disentuh di iPad. *Beres di
  MW-260:* suite `tests/tablet_browser.py`; sasaran sentuh di bawah 24px
  dihitung di laporannya.
- [ ] **T11.** Daftar periksa di perangkat asli untuk pemilik: iPhone dan
  iPad di Safari, dan Chrome di desktop. Hal yang tidak bisa dibuktikan
  emulasi (bilah alamat, keyboard, pemilih tanggal, pasang ke Layar Utama,
  gerak animasi). *Daftarnya siap di
  [cek-perangkat-asli.md](cek-perangkat-asli.md) (MW-266);* dicentang
  setelah pemilik mencobanya.

## Tahap 1: tampilan di seluruh aplikasi

Temuan bagian 16 panduan desain. Dikerjakan dulu karena menyentuh semua
fungsi sekaligus, jadi pemeriksaan per fungsi sesudahnya tidak diulang.

- [x] **T1.** Token gerak: satu kurva easing dan dua durasi, `transition`
  yang tersebar diganti token, semua mati di `prefers-reduced-motion`.
  Ini ide 83 (animasi): gerak hanya untuk modal, menu, dan umpan balik tekan.
- [x] **T2.** Sudut: kartu dan panel 16px, modal 20px, sudut dalam dihitung
  ulang.
- [x] **T3.** Berat huruf 600 untuk judul (700 hanya nama merek) dan jarak
  huruf 0 di teks bawah 16px.
- [x] **T4.** Label huruf besar berjarak lebar diganti huruf kapital di awal
  (sidebar, kepala tabel transaksi dan impor, label grup tanggal).
- [x] **T5.** Bayangan: dua tingkat netral, hanya untuk yang melayang.
- [x] **T6.** Teks layar: tanda pisah panjang di kalimat dan titik di judul
  pendek dibuang.
- [x] **T7.** Ukuran ikon: 16 di teks dan tombol, 18 di menu, satu ketebalan.
- [x] **T8.** Ringkasan punya satu elemen utama: kartu saldo lebih menonjol,
  kartu angka ringkas tidak lagi sama tinggi dan sama bentuk.
- [x] **T9.** Spasi di luar kelipatan 4 dirapikan, file CSS per file.
- [x] **T12.** Hasil cek tampilan 22 Desember 2026 (situs terbit, Chromium di
  1440px dan 820px, terang dan gelap): di data contoh sekitar 20 kartu hanya
  berkata "bisa ... setelah kamu memakai data sendiri". *Beres di MW-261:*
  satu kartu "Terbuka setelah memakai data sendiri" menyebut semuanya.
- [x] **T13.** Di iPad tegak menu samping 205px memotong filter Transaksi dan
  judul halaman. Pilihan pemilik 22 Desember 2026: "Ikon aja di samping".
  *Beres di MW-262:* antara 761px dan 1000px menu jadi deret ikon 76px.
- [x] **T14.** Sebaiknya: kartu tinggi dan pendek berpasangan meninggalkan
  celah; judul kartu lebih kecil dari isinya dan "Belum cukup data" terlalu
  besar; judul Rekap mingguan menempel ke grafik; "Tanpa pemasukan" tebal
  berulang di Rasio tabungan. *Sebagian beres di MW-263:* judul kartu,
  ukuran isi, nilai kosong, Rekap mingguan, dan Rasio tabungan. *Sisanya
  beres di MW-264:* tidak ada lagi celah di antara kartu tinggi dan pendek, dan
  simbol “✳” di judul Ringkasan (emoji hijau di Safari iPhone dan iPad)
  dibuang.

## Tahap 2: data yang harus benar di semua fungsi

- [x] **D1.** Ganti nama kategori ikut memindahkan semua pengaturan per
  kategori: ikon (MW-198b), kelompok refleksi bulanan (MW-205b), tanda
  kebutuhan/keinginan 50/30/20, hari tanpa jajan, target hemat, dan anggaran
  mingguan. Sekarang beberapa hilang saat nama diganti. *Beres di MW-251:*
  ikon, kelompok Kakeibo, tanda 50/30/20, hari tanpa jajan, target hemat dan
  aturan nabung per kategori ikut pindah; pecahan struk ikut kalau catatan
  lama juga diganti. Anggaran mingguan ternyata per mata uang, bukan per
  kategori, jadi tidak ada yang perlu dipindah.
- [x] **D2.** Tanggal cek saldo ikut cadangan. Sekarang tidak ikut (keputusan
  agen 2 Desember 2026, sebelum keputusan pemilik "semuanya ke file
  cadangan"). *Beres di MW-252:* tanggalnya ikut "Cadangkan semuanya" dan
  pulihkan.
- [x] **D3.** Pecah struk dihitung di semua kartu yang memakai kategori.
  Sekarang baru laporan utama, anggaran, dan bulan sama tahun lalu. *Beres di
  MW-253:* periode gajian, target hemat, peringatan anggaran di formulir,
  ringkasan untuk AI, refleksi bulanan, rekap mingguan, hari tanpa jajan,
  aturan nabung per kategori, dan acara. Pengeluaran gak biasa dan inflasi
  pribadi tetap membandingkan satu struk utuh, karena yang dibandingkan
  harga per belanja, bukan jumlah per kategori.
- [x] **D4.** Pilihan yang sekarang hilang saat halaman dibuka lagi ikut
  disimpan: rentang rasio tabungan, geseran skenario kebebasan finansial,
  dompet dan rentang grafik saldo. *Beres di MW-254:* tiap pilihan punya kunci
  sendiri dan diingat di perangkat ini. Sama seperti tema dan rentang Tren,
  pilihan tampilan ini tidak ikut ke file cadangan karena bukan data uang.

## Tahap 3: per fungsi

Kolom "Sisa" berisi sub-tugas terbuka di `MICRO_TASKS.md` dan batas yang
dicatat saat fungsi dibuat. Setiap fungsi juga diperiksa dengan delapan
standar di atas, termasuk melihat tampilannya di browser.

### Dompet dan saldo

| Fungsi | Sisa |
|---|---|
| Dompet dan saldo awal | ~~Periksa standar~~ beres di MW-284 dan MW-285: pesan nominal yang terlalu besar, nama panjang dipotong rapi |
| Cek saldo | ~~D2~~ beres; ~~periksa standar~~ beres di MW-286: kata-kata formulirnya khusus cek saldo |
| Grafik saldo per dompet | ~~D4~~ beres; ~~periksa standar~~ beres di MW-286: sudah memenuhi kedelapan standar (nama panjang dan saldo besar tetap muat) |
| Saldo minimum dompet | ~~Kartunya hilang di mode sederhana~~ beres di MW-255: peringatannya tetap tampil di mode sederhana |
| Beberapa mata uang | ~~Periksa standar~~ beres di MW-287 dan MW-288: nama mata uang berbahasa Indonesia, kurs "1.000" tidak terbaca 1 |

### Catat dan impor

| Fungsi | Sisa |
|---|---|
| Catat transaksi dan pindah uang | ~~Periksa standar~~ beres di MW-289: pesan kosong memakai bahasa Uangku, bukan bahasa perangkat |
| Catat cepat dari iPhone | ~~MW-185b tombol "Salin alamat Catat cepat"~~ beres |
| Template dan "Rutin bulan ini" | ~~Periksa standar~~ beres di MW-290 dan MW-291: kolom nama template terlihat di HP, "Sudah dicatat" untuk tagihan yang dicatat dengan cara lain |
| Impor mutasi bank | ~~Periksa standar~~ beres di MW-292: saran format tanggal, nama baris pratinjau, pesan file yang sudah diimpor (ide 19 tetap menunggu contoh file) |
| Kategori otomatis | ~~Periksa standar~~ beres di MW-320: dicek di 500px, gelap, privasi menyala, huruf Lebih besar; ringkasan tidak lagi menulis “0 cocok”, saran bisa dipakai dengan satu tombol, pilihan kategori ikut jenis transaksi, kata “merchant” diganti |
| Transfer antar dompet | ~~Periksa standar~~ beres di MW-293: gabung bisa diurungkan, tombol menyebut pasangannya. "Bukan transfer" belum diingat setelah dibuka lagi (perlu keputusan pemilik soal format simpan) |

### Transaksi

| Fungsi | Sisa |
|---|---|
| Cari dan filter | ~~Filter kategori hanya memuat kategori dari pengaturan~~ beres di MW-256: kategori lama yang masih dipakai catatan punya bagian sendiri |
| Batalkan hapus atau ubah | ~~Periksa standar~~ beres di MW-293 dan MW-294: gabung transfer bisa diurungkan, pesan tidak hilang selama dipakai |
| Sub-kategori | ~~Sub-kategori terhapus diam-diam saat kategori diganti~~ beres di MW-257: formulir memberi tahu dan menawarkan membawanya |
| Pecah struk | ~~D3~~ beres; ~~periksa standar~~ beres di MW-295: baris pertama mengikuti sisa, tombol hapus 44px |
| Cek kerapian | ~~Periksa standar~~ beres di MW-296: cek impor dibuka di pilihan jenis, tanda minus sama |

### Anggaran

| Fungsi | Sisa |
|---|---|
| Anggaran bulanan | ~~Periksa standar~~ beres di MW-297: kategori pemasukan di bawah pilihan, baris 80% bilang hampir habis, selisih laju dibulatkan |
| Isi anggaran dari riwayat | ~~MW-193b tombol yang sama di tab Anggaran~~ beres |
| Anggaran berlanjut | ~~MW-192b sisa anggaran di formulir pengeluaran~~ beres |
| Anggaran mingguan | ~~D1~~ beres; ~~periksa standar~~ beres di MW-307: per hari dibulatkan ke rupiah utuh; kalimat untuk pas di batas dan untuk hari Minggu |
| Target hemat | ~~Pembulatan ke bawah dijelaskan di kartu~~ beres di MW-258 |
| Periode gajian | ~~MW-189b anggaran di Ringkasan ikut periode gajian; MW-189c sisa anggaran di formulir pengeluaran~~ beres |
| Pembagi gaji | ~~MW-191b ikut periode gajian~~ beres |
| Pembagian 50/30/20 | ~~MW-220b ikut periode gajian; D1~~ beres; ~~periksa standar~~ beres di MW-308: target dibulatkan ke rupiah utuh; kalimat pemasukan ikut periode gajian; baris kategori belum dipilih mulai dengan "Pengeluaran" supaya terbaca saat mode privasi |

### Kartu Ringkasan

| Fungsi | Sisa |
|---|---|
| Aman dibelanjakan hari ini | ~~MW-183b sisa tagihan kartu kredit ikut disisihkan~~ beres (utang kartu sudah di saldo; kartunya menyebut itu); MW-303 angka per hari dibulatkan ke bawah ke rupiah utuh |
| Tren | ~~MW-201b garis selisih pemasukan dan pengeluaran~~ beres |
| Garis laju belanja | ~~MW-186b per kategori yang punya anggaran~~ beres |
| Perkiraan saldo akhir bulan | ~~Periksa standar~~ beres di MW-298: rutin dan cicilan ikut dihitung (sekali saja), proyeksi akhir tahun dibulatkan |
| Kalender pengeluaran dan pola hari boros | Pola hanya per hari (jam tidak tercatat di data); ikut rentang tahun kalender |
| Rekap mingguan | ~~MW-204b notifikasi Senin butuh server; tulis sebagai batas di Panduan~~ batas ditulis (MW-267) |
| Refleksi bulanan | ~~D1~~ beres; ~~periksa standar~~ beres di MW-309: kalimat, label isian, dan tombol hapus menyebut bulan yang dibuka; uang keluar lebih besar ditulis sebagai selisih, bukan angka minus |
| Tempat belanja teratas | ~~Periksa standar~~ beres di MW-299: pilihan rentang bulan ini, 3 bulan, 12 bulan, semua; rata-rata dibulatkan |
| Pantau tempat belanja | ~~MW-195b peringatan saat mencatat~~ beres |
| Langganan | ~~MW-187b tandai sendiri mana yang langganan~~ beres |
| Akan datang | ~~MW-194b tombol "Sudah bayar" dari strip~~ beres |
| Bandingkan bulan lalu | ~~MW-190b selisih dalam persen~~ beres |
| Bulan sama tahun lalu | ~~Periksa standar~~ beres di MW-300: kenaikan sepuluh kali lipat atau lebih ditulis dengan kata, bukan persen empat digit |
| Pengeluaran gak biasa | ~~Periksa standar~~ beres di MW-301: bulan yang dibaca tertulis, kosong karena riwayat kurang dibedakan dari kosong karena aman, sisa daftar bisa dibuka |
| Biaya hidup per hari | ~~Periksa standar~~ beres di MW-302: rupiah utuh, bulan yang dilewati tidak disebut, kenaikan 10× dengan kata, catatan di minggu pertama |
| Perkiraan pemasukan | ~~Baru dari pemasukan rutin; sebut di kartu~~ beres di MW-259 |
| Rasio tabungan | ~~D4~~ beres; ~~periksa standar~~ beres di MW-310: bulan tanpa pemasukan tapi ada pengeluaran kini menulis berapa yang keluar |
| Skenario kebebasan finansial | ~~D4~~ beres; MW-159c simulasi Monte Carlo tidak dikerjakan |
| Inflasi pribadi | ~~MW-202b isi otomatis imbal hasil setelah inflasi~~ beres |
| Umur uang | ~~Periksa standar~~ beres di MW-304: angkanya dijelaskan; “Belum cukup data” kini bilang sudah berapa dari sepuluh, atau transfer mana yang tanggalnya belum ada |

### Tabungan, utang, dan aset

| Fungsi | Sisa |
|---|---|
| Utang dan cicilan | ~~Periksa standar~~ beres di MW-282: sudah memenuhi kedelapan standar |
| Kartu kredit | ~~MW-183b~~ beres (lihat Aman dibelanjakan) |
| Patungan dan utang teman | ~~MW-196b catat pelunasan langsung dari kartu~~ beres |
| Target tabungan | ~~MW-182b tagihan tahunan sebagai target~~ beres: tombol “Ulangi tahun depan” |
| Aturan nabung kecil | ~~Periksa standar~~ beres di MW-281: contohnya kini menyebut mata uang target |
| Tantangan 52 minggu | ~~Periksa standar~~ beres di MW-277 dan MW-281: contohnya menyebut mata uang |
| Hitungan pembulatan | ~~MW-197b catat sebagai transfer~~ beres: tombol “Catat ke tabungan” |
| Harga dalam jam kerja | ~~MW-199b perkiraan gaji sebagai pemasukan~~ beres: centang di “Perkiraan saldo akhir bulan” |
| Dana darurat | ~~MW-200b catat setoran langsung~~ beres: tombol “Catat setoran” |
| Kekayaan bersih | ~~MW-184b grafik per bulan~~ beres: “Per bulan” dari riwayat nilai |
| Portofolio | ~~MW-203b grafik nilai dari waktu ke waktu~~ beres: “Nilai per bulan” |
| Harga per pakai | ~~MW-214b isi dari transaksi pembelian~~ beres |
| Hari tanpa jajan | ~~MW-215b pilih bulan lain; D1~~ beres; ~~buku kosong tampil 22 hari tanpa jajan~~ beres di MW-268; ~~periksa standar~~ beres di MW-311: kotak hari berjajar di bawah nama hari Senin sampai Minggu; keterangan warna di bawah kotak |
| Jatuh tempo ke Kalender iPhone | ~~MW-216b langganan kalender butuh server; tulis sebagai batas~~ batas ditulis (MW-267) |
| Acara dan trip | ~~MW-188b refund mengurangi total acara~~ beres: refund dan transaksi di luar tanggal |
| Ikon kategori | ~~D1~~ beres; ~~periksa standar~~ beres di MW-312: ikon di daftar bisa ditekan untuk diubah; label Kategori memakai id unik; Panduan dibetulkan (ikon ikut ganti nama) |

### Tampilan, cadangan, dan lain-lain

| Fungsi | Sisa |
|---|---|
| Mode sederhana | ~~Periksa apa saja yang disembunyikan~~ beres di MW-255 dan MW-272: Pembagi gaji, 50/30/20 dan Rekap tahunan ikut disembunyikan |
| Ukuran huruf dan kontras | ~~Periksa standar di semua halaman~~ beres di MW-316: Ringkasan, Dompet, Transaksi, Impor dan Catat transaksi dicek di 500px dengan Lebih besar dan Kontras tinggi; bulan laporan tidak lagi terpotong jadi “Desember 202”, dan nama dompet tidak lagi dipendekkan jadi “BCA D…” |
| Tampilan iPad | iPad tegak tetap satu kolom; periksa di iPad asli |
| Tema, sapaan, privasi | ~~Periksa standar~~ beres di MW-305: dicek di 500px dan 1440px, terang dan gelap, nama panggilan 24 huruf tanpa spasi tetap terbungkus, semua nominal tersamar di mode privasi; tombol tema di HP kini kotak 44px seperti tombol cari dan privasi di sebelahnya |
| Cadangan dan pindah perangkat | ~~D2, D4~~ beres; ~~periksa standar~~ beres di MW-313: kotak “Pulihkan cadangan lengkap?” tidak lagi memuat daftar 31 isian dalam satu kalimat; tiga disebut, sisanya dihitung, daftar lengkap dilipat |
| Pasang di HP | Periksa di iPhone asli |
| Ringkasan untuk AI dan diagram arus | ~~Periksa standar~~ beres di MW-306: teks AI dicek di 500px dan mode privasi (teks disembunyikan sampai dipilih “Tampilkan”); kini menyebut berapa catatan “Perlu dicek” yang belum ikut; ekspor SankeyMATIC bilang kalau diagramnya masih kosong |
| Tetap cepat dengan data banyak | ~~MW-236b validasi saat simpan~~ beres: diukur, tidak perlu diubah |
| Kapasitas jangka panjang | MW-109b butuh keputusan pemilik karena mengubah tempat penyimpanan |

## Tahap 4: halaman jualan

Ide 64, sesudah tahap 1 sampai 3 selesai.

~~Ide 64~~ beres di MW-321: `public/tentang.html` dan `tentang.css`, halaman terpisah
tanpa skrip dengan CSP ketat, ditautkan dari footer aplikasi (“Tentang Uangku”).
Isinya hanya fitur yang ada di Panduan: impor mutasi, pindah uang, kategori,
laporan, rencana, privasi, cara mulai, dan yang belum bisa (sinkron antar
perangkat, sambungan langsung ke bank). Tanpa harga, testimoni, atau angka
karangan. Halaman tidak ikut tersimpan untuk dibuka tanpa internet, karena
halaman ini untuk pengunjung baru.
