# Status Uangku

File ini sengaja tidak memuat tanggal, commit, atau jumlah tes: angka seperti itu
cepat usang. Kondisi sekarang selalu dibaca dari GitHub Actions.

## Versi live

- Situs: <https://zayyan353.github.io/uangku/>, diterbitkan otomatis dari `main`
  oleh workflow [Publikasikan Uangku](https://github.com/zayyan353/uangku/actions/workflows/pages.yml).
  Workflow itu menjalankan gate **Periksa Uangku** lebih dulu; bila gate merah,
  tidak ada yang terbit.
- Versi yang sedang live adalah commit pada run **Publikasikan Uangku** terakhir
  yang sukses.

## Tes

- Hasil terkini: [Periksa Uangku](https://github.com/zayyan353/uangku/actions/workflows/ci.yml),
  berjalan pada setiap PR dan sebelum setiap publikasi.
- Gate itu menjalankan `npm test` (tes unit), `npm run build` (cek TypeScript +
  build satu `index.html`), dan tes browser Playwright (skrip Python di `tests/`)
  di Chromium, Firefox, dan WebKit. Daftar suite yang berlaku ada di
  `tests/daftar-suite.json`, yang dibaca `.github/workflows/ci.yml`: tidak semua
  `tests/*_browser.py` dijalankan di sana, dan tes performa hanya di Chromium.
- Tes browser tidak ikut `npm test`. `tests/full_backup_browser.py` adalah modul
  yang dijalankan lewat `tests/category_browser.py` (kasus `full-backup-desktop`
  dan `full-backup-mobile`), jadi sudah tercakup di CI.

## Batasan utama

- Data hanya di browser (`localStorage`); tidak ada akun, server, atau sinkronisasi.
  Cadangkan lewat tombol **Cadangkan semuanya**.
- Impor: XLSX Ziraat TRY/TL, PDF riwayat transaksi Bank Jago (IDR), dan
  CSV/TSV/XLSX umum dengan kolom saldo berjalan. PDF bank lain, XLS lama, dan
  file tanpa saldo belum didukung. Impor tidak menukar mata uang.
- Batas: file impor 8 MiB, data keuangan 8 MiB, pengaturan kategori 128 KiB.
  Kuota browser lebih dulu tercapai: 5.242.880 karakter per situs di Chrome/Edge.
- Fakta sumber, tanggal, dan asosiasi legacy yang hilang tidak ditebak.
- CI menguji mesin browser (termasuk WebKit) di runner, bukan perangkat. Belum
  diuji di Safari/iOS/Android fisik maupun screen reader manual.

Catatan pemulihan lama: [docs/archive/RECOVERY_STATUS.json](docs/archive/RECOVERY_STATUS.json)
(historis, mencatat branch `local-rebuild`; bukan bukti kondisi sekarang).
