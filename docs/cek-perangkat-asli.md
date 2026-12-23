# Cek di perangkat asli (siap jual T11)

Hal-hal di bawah tidak bisa dibuktikan oleh tes di CI, karena CI hanya
meniru layar dan browser. Cukup dicentang satu per satu di perangkat
sendiri. Kalau ada yang aneh, kirim tangkapan layarnya dan tulis langkah
yang sedang dilakukan.

Sebelum mulai: buat “Cadangkan semuanya” dulu. Hampir semua langkah di
sini hanya melihat; yang mengubah data cukup dibuka lalu ditutup tanpa
disimpan, kecuali pulihkan cadangan, yang memakai file yang baru dibuat.

## iPhone, Safari

- [ ] Halaman terbuka tanpa geser ke samping di Ringkasan, Transaksi,
  Dompet, dan Panduan.
- [ ] Bilah alamat Safari yang mengecil dan membesar saat menggulir tidak
  menutupi menu bawah atau tombol simpan di formulir.
- [ ] Mengetik nominal memunculkan papan angka, bukan papan huruf.
- [ ] Pemilih tanggal di formulir transaksi terbuka dan tanggal yang dipilih
  masuk ke kolomnya.
- [ ] Formulir muncul sebagai lembar dari bawah; papan ketik tidak menutupi
  kolom yang sedang diisi.
- [ ] “Cari di panduan” (kaca pembesar di atas): saat mengetik, lembar naik
  di atas papan ketik, kolom dan hasil cari terlihat, dan tombol tutup ada.
  Coba beberapa kali buka-tutup, karena masalah ini dulu hanya kadang muncul.
- [ ] Judul Ringkasan tanpa simbol hijau di belakangnya.
- [ ] Tema gelap: semua tulisan terbaca, termasuk di menu bawah.
- [ ] “Tambahkan ke Layar Utama”: ikon Uangku muncul, dan saat dibuka dari
  ikon tidak ada bilah alamat dan menu bawah tidak tertutup garis bawah
  layar.
- [ ] Catat cepat: alamat `#/catat?...` dari README terbuka langsung ke
  formulir yang sudah terisi.
- [ ] Unduh cadangan: file tersimpan di aplikasi File, dan bisa dipulihkan
  lagi dari sana.
- [ ] Pindah pakai kode QR: “Terima dari perangkat lain” meminta izin kamera,
  memakai kamera belakang, lalu membaca kode dari layar komputer atau HP lain
  sampai kotak pemulihan muncul. Coba juga dari aplikasi di Layar Utama.
- [ ] Gerak: formulir, isi kartu lipat, dan menu akun muncul halus dan cepat,
  tidak terasa lambat atau patah. Dengan Pengaturan > Aksesibilitas > Gerak >
  Kurangi Gerakan, semuanya muncul tanpa gerak.

## iPad, Safari

- [ ] Tegak: menu samping berupa deret ikon kecil, dan filter Transaksi serta
  judul halaman tidak terpotong.
- [ ] Ikon di menu samping bisa ditekan dengan jari dan namanya terbaca dari
  VoiceOver.
- [ ] Mendatar: kartu Ringkasan dua kolom, dan kartu pendek tidak
  meninggalkan celah kosong di bawahnya, juga setelah kartu dilipat, dibuka
  atau disembunyikan.
- [ ] Mendatar, di app terpasang dan di Safari: menu samping kiri muat tanpa
  digeser, dan tidak ada area kosong yang tertarik di atas logo atau di bawah
  "Ruang pribadi".
- [ ] Dengan Apple Pencil atau jari, membuka dan menutup kartu lipat tidak
  menggeser halaman ke tempat lain.
- [ ] Papan ketik luar (kalau ada): Tab berpindah antar kolom sesuai urutan
  yang terlihat.

## Komputer, Chrome

- [ ] Lebar penuh dan jendela kecil (setengah layar): tidak ada yang
  terpotong.
- [ ] Cadangan otomatis ke file: Chrome menanyakan tempat file, dan cadangan
  berikutnya tersimpan ke file yang sama.
- [ ] Semua bisa dipakai hanya dengan papan ketik: Tab, Enter, dan Esc untuk
  menutup formulir.
- [ ] Perbesaran 200% (Ctrl dan +): tulisan tidak saling menimpa.

## Komputer, Safari (kalau ada Mac)

- [ ] Sama dengan daftar Chrome, kecuali cadangan otomatis ke file: Safari
  belum mendukungnya, jadi bagian “Cadangan otomatis” memang tidak muncul,
  sedangkan “Cadangkan semuanya” tetap bisa.
