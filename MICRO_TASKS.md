# Uangku — Daftar Micro-Work

Dicek: 9 November 2026, commit `b0ddda1` (main). Revisi 2: keputusan alur, lingkup MW-03, dan urutan sudah diambil.

**Kondisi sekarang:** sehat menurut catatan terakhir (48 file tes / 1.533 tes unit,
build lulus, situs publik melayani `b0ddda1`). Angka tes belum dijalankan ulang
sejak revisi ini; jalankan `npm test` sebagai baseline sebelum MW pertama.

**Tinjauan 18 November 2026** (commit `67efddf`; 65 file tes / 1.807 tes unit
lulus, build lulus): temuan dan MW baru (MW-87 sampai MW-144) ada di bagian F.

## Keputusan (9 November 2026)

1. **Alur rilis:** satu PR per MW. Tidak ada push langsung ke `main`.
2. **Lingkup MW-03:** versi diperluas (hapus run CI ganda, plus MW-03b).
3. **Urutan:** refactor dulu. MW-16 sebelum MW-07/08, MW-17 sebelum MW-11.

## Keputusan (18 November 2026)

1. **Merge oleh agen:** agen me-merge PR-nya sendiri setelah CI hijau, lalu
   melapor. Pemilik meninjau dari laporan, bukan dari PR.
2. **Keputusan kecil oleh agen:** entri **butuh keputusan** yang pilihannya mudah
   dibatalkan boleh diputuskan agen dan dicatat di entrinya. Batasnya ada di
   `AGENTS.md`, bagian "Wewenang agen".

## Cara pakai daftar ini

- Kerjakan **satu MW per sesi AI**. Jangan gabung.
- Setiap MW: branch baru → ubah → `npm test` → `npm run build` → commit → PR ke
  `main` → CI hijau → merge → laporan ke pemilik.
- **Masuk ke `main` lewat PR**, bukan push langsung. Alasannya: push ke
  `main` = auto-deploy, dan CI menjalankan 18 skrip browser Playwright di Chromium (17 di Firefox dan WebKit) yang tidak
  ikut di `npm test`. Varian HP skrip sumber menambah satu eksekusi di setiap mesin. `ci.yml` jalan di `pull_request`, jadi kegagalan ketahuan
  sebelum masuk `main`. Merge hanya kalau CI hijau.
- MW yang mengubah UI (07, 08, 11, 12b, 12c, 13a, 13b) bisa lolos tes lokal tapi
  gagal di tes browser. Kalau bisa, jalankan juga tes browser yang relevan di
  `tests/*_browser.py` terhadap `npm run preview`.
- Kalau tes merah dan nggak beres dalam 1–2 percobaan: `git checkout .` dan
  pecah MW itu jadi lebih kecil, jangan dipaksa.
- Centang `[x]` di file ini di commit yang sama.

Template prompt (salin, ganti ID):

```
Repo: zayyan353/uangku. Kerjakan HANYA MW-XX dari MICRO_TASKS.md.
Jangan ubah file lain di luar yang disebut kecuali wajib.
Jalankan npm test dan npm run build. Kalau lulus, commit dengan pesan
"MW-XX: <judul>", centang MW-XX di MICRO_TASKS.md, lalu buka PR ke main.
Merge setelah CI hijau, pastikan publikasi selesai, lalu laporkan hasilnya.
```

---

## A. Rapikan repo & CI (murah, mulai dari sini)

- [x] **MW-00 — Longgarkan batas median performa CI** (ditambahkan belakangan, zayyan353/uangku#2)
  Di runner GitHub, median batch tes performa konsisten ~5,05 detik, jadi batas
  5000 ms membuat CI gagal acak tanpa perubahan kode. `ci.yml` sekarang memberi
  `--median-budget-ms 6000`; default lokal, p95 (8000 ms), dan frame budget tetap.
  Menyelidiki kenapa batch-nya ~5 detik bisa jadi MW terpisah.
  *11 Nov 2026:* atas permintaan pemilik batasnya dilonggarkan lagi di `ci.yml`:
  median 7000 ms dan jeda frame 350 ms (`--frame-budget-ms 350`); p95 tetap 8000 ms.
  Di luar runner GitHub, jeda frame terukur 271–298 ms pada kode yang sama, jadi
  batas 250 ms gagal tanpa perubahan kode. Default lokal skrip tidak diubah.

- [x] **MW-01 — Perbarui aturan kerja (prasyarat semua MW lain)**
  `AGENTS.md` masih bilang branch `local-rebuild` dan "tidak boleh push, merge,
  atau deploy". Selama belum diganti, agen AI yang membaca repo akan menolak push.
  `LOCAL_WORKFLOW.md` (baris 27–29) dan `README_LOCAL.txt` (baris 10) juga masih
  bilang push dinonaktifkan. Tulis ulang aturannya: kerja per micro-work, masuk
  ke `main` hanya setelah `npm test` + `npm run build` lulus (dan CI hijau kalau
  lewat PR). Pertahankan aturan lain di `AGENTS.md` yang masih berlaku (data
  sintetis, Web Locks, format v1, laporan jujur).
  *File:* `AGENTS.md`, `LOCAL_WORKFLOW.md`, `README_LOCAL.txt`.
  *Selesai kalau:* tidak ada lagi instruksi yang bertentangan dengan alur di atas.
  *Catatan:* butuh izin eksplisit pemilik repo, karena MW ini mengubah aturan publikasi.

- [x] **MW-02 — Ganti status lama dengan STATUS.md singkat**
  `RECOVERY_STATUS.json` (19 KB) masih mencatat `branch: local-rebuild` dan
  `deployment_performed: false`. Buat `STATUS.md` ≤ 30 baris (versi live, jumlah
  tes, batasan utama), lalu pindahkan `RECOVERY_STATUS.json` ke `docs/archive/`.
  Pastikan tidak ada skrip/tes yang membaca path lama.
  *Selesai kalau:* README menautkan STATUS.md, tidak ada file yang dihapus.

- [x] **MW-03 — Rapikan duplikasi CI**
  Kondisi sekarang, setiap push ke `main`:
  - `ci.yml` jalan **dua kali**: sekali dari trigger `push`, sekali lagi sebagai
    job `verify` di `pages.yml`. Keduanya menjalankan semua tes browser.
  - Job `build` di `pages.yml` menjalankan `npm test` sekali lagi.

  Langkah:
  1. Hapus langkah "Jalankan tes" di job `build` (`pages.yml`).
  2. Hapus trigger `push` di `ci.yml` (sisakan `pull_request`, `workflow_dispatch`,
     `workflow_call`). Push ke `main` tetap diperiksa lewat `verify`.

  *File:* `.github/workflows/pages.yml`, `.github/workflows/ci.yml`.
  *Selesai kalau:* push ke `main` hanya menjalankan satu set tes browser, run hijau.

- [x] **MW-03b — Masukkan `full_backup_browser.py` ke CI**
  `tests/full_backup_browser.py` ada di repo tapi tidak dipanggil di `ci.yml`,
  padahal ini tes untuk fitur cadangan yang akan disentuh MW-06/07/08/12a.
  Jalankan dulu secara lokal terhadap `npm run preview`. Kalau lulus, tambahkan ke
  langkah tes browser dan daftar `upload-artifact`. Kalau gagal, laporkan dan
  jangan dipaksa; perbaikannya jadi MW terpisah.
  *File:* `.github/workflows/ci.yml`.
  *Hasil (9 November 2026):* premisnya keliru, `ci.yml` tidak diubah. File ini
  modul tanpa `main`/`--output`; `tests/category_browser.py` mengimpornya
  (`category_suite_case`) dan menjalankannya sebagai kasus `full-backup-desktop`
  dan `full-backup-mobile`, dan `category_browser.py` sudah ada di CI. Kedua kasus
  lulus di CI (run PR zayyan353/uangku#5) dan lokal terhadap `npm run preview`
  (`category_browser.py --only full-backup`: 2 lulus, 0 gagal). Menambah
  `python tests/full_backup_browser.py` ke CI tidak akan menjalankan tes apa pun.

- [x] **MW-04 — Betulkan deskripsi meta**
  `index.html` baris 24 menyebut "Dompet, cash, dan mata uangmu", padahal dompet
  cash tidak dipakai di pembukuan aktif. Ubah kalimatnya jadi rekening & e-wallet.
  *File:* `index.html`.

## B. Keamanan data (paling penting — data cuma ada di browser)

- [x] **MW-05 — Minta penyimpanan persisten**
  Panggil `navigator.storage.persist()` sekali setelah pengguna mulai pakai data
  sendiri (bukan demo). Aman kalau API tidak ada. Tampilkan hasilnya (ya/tidak)
  di jendela Privasi. Di Safari hasilnya ditentukan heuristik browser, jadi
  "tidak" bukan error.
  *File:* modul baru `src/lib/storagePersistence.ts` + test, `PrivacyNotice.tsx`.

- [x] **MW-06 — Catat cadangan terakhir**
  Setelah "Cadangkan semuanya" dipicu (`backupAll` di `App.tsx`), simpan catatan
  di key terpisah (`uangku:last-backup:v1`). Jangan masuk ke format ledger.

  Isi catatan: `{ at: <ISO timestamp>, fingerprint: <string> }`.
  - `fingerprint` dibutuhkan MW-08, karena **transaksi tidak punya `createdAt`**,
    jadi "ada transaksi baru setelah backup" tidak bisa dicek dari tanggal.
    Pakai sidik jari ledger yang murah (misalnya jumlah entri + hash isi entri,
    atau `revisionToken` dari `persistence.ts` kalau stabil antar sesi).
  - Batasan yang harus diterima: browser tidak bisa memastikan file benar-benar
    tersimpan di perangkat. "Berhasil" di sini berarti unduhan sudah dipicu
    tanpa error.

  *File:* modul baru `src/lib/backupReminder.ts` + test, `App.tsx` (fungsi `backupAll`).

- [x] **MW-07 — Tampilkan "Cadangan terakhir: …"**
  Teks kecil di sidebar & footer HP, di dekat tombol cadangan.
  Butuh MW-06 dan MW-16 (sidebar sudah di komponen sendiri).
  *File:* `src/components/AppNavigation.tsx`, plus `App.tsx` kalau footer HP
  (`bottom-note`) tidak ikut dipindah di MW-16.

- [x] **MW-08 — Banner pengingat cadangan**
  Muncul kalau belum pernah backup, atau backup > 7 hari **dan** `fingerprint`
  ledger sekarang beda dengan yang dicatat MW-06. Bisa ditutup sampai besok.
  Butuh MW-06. Logika di `backupReminder.ts` (dites), UI di `App.tsx`.

- [x] **MW-09 — Manifest PWA + ikon**
  Tambah `public/manifest.webmanifest`, ikon 192/512 PNG, `apple-touch-icon`,
  dan `<link rel="manifest">` di `index.html` (ingat `base: './'`, path relatif).
  File di `public/` dikopi apa adanya ke `dist/`, jadi aman dengan `viteSingleFile`.
  *Selesai kalau:* build tetap satu `index.html` + aset di `dist/`, dan bisa "Tambah ke Layar Utama".

- [x] **MW-10 — Petunjuk "Tambah ke Layar Utama" + pindah data**
  Satu paragraf di `PrivacyNotice.tsx` dan README (iPhone: Bagikan → Tambah ke
  Layar Utama; Android: menu ⋮ → Instal aplikasi). Butuh MW-09.

  **Wajib ada:** di iPhone, aplikasi dari Layar Utama punya **penyimpanan terpisah
  dari Safari**. Data yang sudah ada di Safari tidak ikut pindah. Langkahnya:
  cadangkan semuanya di Safari → buka dari Layar Utama → pulihkan cadangan.
  Tanpa petunjuk ini pengguna akan mengira datanya hilang.

## C. Fitur kecil yang berguna

- [x] **MW-11 — Ekspor CSV riwayat yang sedang terfilter**
  Tombol "Unduh CSV" di halaman Transaksi; isi = baris yang cocok dengan filter
  sekarang (tanggal, dompet, jenis, kategori, nominal, keterangan).
  Butuh MW-17, supaya tombolnya masuk ke `HistoryFilters.tsx`.
  *File:* modul baru `src/lib/csvExport.ts` + test (escape koma/kutip/baris baru,
  digit pecahan per mata uang), tombol di `HistoryFilters.tsx`
  (pakai `downloadText` yang sudah ada, dengan type `text/csv`).

- [x] **MW-12a — Anggaran: model & penyimpanan**
  Peta `{ mataUang → { kategori → batasBulanan } }`, disimpan di key sendiri,
  divalidasi, ikut "Cadangkan semuanya". Cek kompatibilitas dua arah di `fullBackup`:
  - cadangan lama (tanpa anggaran) tetap bisa dipulihkan;
  - cadangan baru tidak membuat format v1 rusak (field baru opsional).
  Hanya logika + test, belum ada UI.

- [x] **MW-12b — Anggaran: atur batas di Kelola kategori**
  Input nominal per kategori pengeluaran di `CategoryManager.tsx`. Butuh MW-12a.

- [x] **MW-12c — Anggaran: progress di Ringkasan**
  Di panel "Kategori pengeluaran terkonfirmasi", tampilkan terpakai / batas dan warna
  kalau lewat. Butuh MW-12b.

- [x] **MW-13a — Template transaksi: simpan**
  "Simpan sebagai template" di `TransactionModal.tsx` (jenis, dompet, kategori,
  nominal, catatan). Hanya template, **tidak** otomatis membuat transaksi.
  Tentukan juga apakah template ikut "Cadangkan semuanya" (sebaiknya ya, dengan
  aturan kompatibilitas yang sama seperti MW-12a).
  *Keputusan:* ya, field opsional `templates` di cadangan lengkap, hanya ditulis
  bila ada template (aturan sama dengan `budgets`).

- [x] **MW-13b — Template transaksi: isi cepat**
  Daftar template di atas form transaksi baru; klik = form terisi, tanggal = hari ini. Butuh MW-13a.

## D. Pemeliharaan (pecah App.tsx 597 baris, satu potong per MW)

Aturan: hanya memindahkan kode, perilaku tidak berubah, semua tes tetap hijau
(termasuk tes browser di CI).

- [x] **MW-14 — Pindahkan `TransactionTable`** ke `src/components/TransactionTable.tsx`.
- [x] **MW-15 — Pindahkan `AmountDetailModal`** ke `src/components/AmountDetailModal.tsx`.
- [x] **MW-16 — Pindahkan sidebar + navigasi HP** ke `src/components/AppNavigation.tsx`.
  Kerjakan sebelum MW-07/08.
- [x] **MW-17 — Pindahkan filter bar riwayat** ke `src/components/HistoryFilters.tsx`.
  Kerjakan sebelum MW-11.
- [x] **MW-18 — Pindahkan halaman Dompet** (grid kartu) ke `src/components/WalletsPage.tsx`.

## D2. Tampilan

- [x] **MW-21 — Keterbacaan: skala teks & tata letak angka di HP**
  Banyak teks memakai 7–11px sehingga sulit dibaca. Skala dinaikkan merata di
  `styles.css` (≤9px→11, 10→12, 11→13, 12→14, 13→14, 14→15); judul dan angka
  besar (`clamp`, ≥15px) tidak berubah. Di HP ≤420px, kartu "Uang masuk/keluar"
  jadi satu kolom supaya nominal tidak terpotong di tengah angka; input bulan
  di toolbar mata uang dilebarkan; tombol cadangan di sidebar dirapatkan agar
  tetap satu baris. Hanya CSS, perilaku tidak berubah.
  *File:* `src/styles.css`.

Audit UI (9 November 2026, build `f243309`, 1440px & 390px, terang & gelap).
Fokus tampilan dulu; perilaku/alur (UX) menyusul. Kerjakan berurutan, satu MW
per PR, perilaku tidak berubah kecuali disebut.

- [x] **MW-22 — Rapikan tumpukan banner di atas halaman**
  Tiap halaman diawali tiga kotak: "Versi pengembangan lokal", "Belum
  tersimpan", dan "Kenalan dulu pakai data contoh" (±200px). Di HP layar
  pertama halaman Dompet tidak menampilkan dompet sama sekali. Gabungkan jadi
  satu banner ringkas; status simpan jadi label kecil di topbar, bukan kotak.
  Teks status dan tombol "Mulai pakai data sendiri" tetap ada (dipakai tes).
- [x] **MW-23 — Pilihan jenis di modal transaksi tidak pecah baris**
  Lima pilihan (Pengeluaran … Cek saldo) pecah dua baris: "Perpindahan dana"
  terlipat, "Cek saldo" sendirian di baris kedua, di desktop maupun HP.
  Jadikan satu baris yang bisa digeser, atau grid rata.
- [x] **MW-24 — Satu gaya tab**
  Tab mata uang (pill putih), Aktif/Arsip (pill hijau gelap), dan
  Ziraat/CSV (blok) berbeda-beda. Samakan jadi satu komponen gaya.
- [x] **MW-25 — Filter halaman Transaksi**
  Placeholder pencarian terpotong ("Cari keterangan atau d…"), tombol Kelola
  kategori bercampur dengan filter, "6 transaksi" + "Rapikan 1 catatan"
  mengambang di kanan. Susun ulang jadi dua baris yang jelas.
- [x] **MW-26 — Tabel transaksi lebih bersih**
  Kolom Dompet mengulang "IDR" di setiap baris; "Rincian nominal" di setiap
  baris; jarak ⋯ dan 🗑 terlalu jauh; di HP judul transaksi terlipat dua baris.
- [x] **MW-27 — Halaman Impor mutasi**
  "Kelola mata uang" mengambang sendiri, toolbar kategori tampil padahal tidak
  relevan, tombol header "Pindah uang/Catat transaksi" tidak nyambung.
- [x] **MW-28 — Ringkasan desktop**
  Kolom tabel "Rincian arus rekening" terlalu lebar, panel Dompetmu kosong di
  bawah, penjelasan "Perhitungan saldo" berupa tiga paragraf panjang.
- [x] **MW-29 — Topbar**
  Pemilih tema masih `<select>` bawaan, "Lokal & pribadi" terlalu kecil,
  breadcrumb di HP tanpa pemisah ("Ruang pribadi Dompet").
- [x] **MW-30 — Eyebrow halaman** "SEDIKIT DICATAT, BANYAK TERBANTU" sama di
  semua halaman; ganti per halaman atau hapus.
- [x] **MW-31 — Modal Pindah uang** "Tanggal kredit" sendirian di satu baris.
- [x] **MW-32 — Footer** teks "Nggak harus rapi sekaligus…" kecil dan pudar.

Dicatat untuk tahap UX (belum dikerjakan): format tanggal form mengikuti bahasa
browser. (Pesan "Pilih dompet tujuan yang berbeda" sudah dibereskan di MW-34.)

## D3. Tindak lanjut (10 November 2026)

Sisa catatan dari MW-26, MW-27, dan tahap UX. Satu MW per commit.

- [x] **MW-33 — Tes kapasitas 8 MiB tidak timeout saat CPU penuh**
  Dua tes "near8MiB" (`currencySettings.test.ts`, `walletArchiveCodec.test.ts`)
  butuh ~3 detik tanpa beban dan 7–8 detik saat CPU penuh, sehingga melewati
  batas bawaan 5 detik. Diberi batas 20 detik seperti tes berat lain
  (`bankDecisions`, `categoryCommands`). Isi tes tidak berubah.

- [x] **MW-34 — Pesan modal Pindah uang saat nominal kosong**
  Bug logika, bukan pesan: kotak info memakai satu syarat (`nominal valid &&
  tujuan ada`), jadi nominal kosong jatuh ke "Pilih dompet tujuan yang
  berbeda" walau BCA → Bank Jago sudah berbeda. Sekarang tujuan sama/kosong →
  "Pilih dompet tujuan yang berbeda"; nominal kosong/nol → "Isi nominal untuk
  melihat jumlah yang masuk ke …"; selain itu "Rp … masuk ke …". Tes di
  `browser_smoke.py` (gagal di kode lama, lulus sekarang).

- [x] **MW-35 — Judul transaksi di HP mendapat sisa lebar baris**
  Lanjutan MW-26. Kolom tabel HP sebelumnya persentase tetap (judul 47%,
  nominal 39%), jadi judul hanya ±100px di layar 360px walau nominalnya pendek.
  Sekarang kolom nominal dan aksi selebar isinya (nominal tetap utuh, tanpa
  pemotongan) dan judul mengambil sisanya: 100→116px di 360px, 115→146px di
  390px (data contoh). Judul tetap satu baris dengan "…"; judul lengkap tetap di
  atribut `title` dan modal ubah. Hanya CSS.

- [x] **MW-36 — Halaman Impor tanpa toolbar kategori**
  Lanjutan MW-27. Keputusan alur: kategori per baris diatur langsung di tabel
  pratinjau impor (sudah ada). "Kelola kategori" (tambah kategori/aturan saat
  meninjau) pindah ke header halaman Impor, di samping "Kelola mata uang" dan
  "Catat transaksi". "Isi kategori otomatis" bekerja pada catatan yang sudah
  tersimpan di semua periode, jadi hanya di halaman Transaksi. Pesan galat
  pengaturan kategori tetap tampil di halaman Impor.

- [x] **MW-37 — Ikon app lebih bersih**
  Di ikon PWA (MW-09), titik "koin" ditempel tepat di ujung kaki kanan huruf u,
  jadi terlihat seperti benjolan di layar utama HP. Dari tiga alternatif,
  pemilik memilih opsi C: latar hijau tua, huruf u hijau muda lebih tebal,
  tanpa titik, tetap di dalam zona aman maskable. `icon-192/512.png`,
  `apple-touch-icon.png`, `favicon.svg`, dan favicon tab di `index.html`
  diperbarui. Logo sidebar tidak diubah.

## D4. Polesan UI (10 November 2026)

Dari tinjauan tampilan build produksi (desktop 1440px, HP 390px, data contoh).
Pemilik minta semua dikerjakan dalam satu sesi; tiap MW tetap satu commit.

- [x] **MW-38 — Titik nyasar di kartu Kategori pengeluaran**
  Catatan kaki kartu "Kategori pengeluaran terkonfirmasi" menampilkan "•" kosong di atasnya (desktop dan HP). Buang penanda kosong itu.

- [x] **MW-39 — Angka tabel Rincian arus tidak pecah baris di HP**
  Di 390px "Rp 8.000.000" terbelah jadi "Rp 8.000.00 / 0". Nominal harus utuh satu baris.

- [x] **MW-40 — Tab jenis di modal transaksi terlihat bisa digeser di HP**
  "Transfer" dan "Cek saldo" terpotong tanpa tanda. Beri tanda geser/fade dan pastikan tab aktif terlihat.

- [x] **MW-41 — Paginasi Transaksi lebih ringkas**
  Tombol halaman disembunyikan bila hanya 1 halaman; label tidak pecah dua baris di HP.

- [x] **MW-42 — Ringkasan HP lebih pendek**
  Uang masuk/keluar sebelahan di HP; Perhitungan saldo dan Rincian arus bisa dilipat (tertutup bawaan di HP).

- [x] **MW-43 — Panel Ringkasan desktop tanpa ruang kosong**
  Isi Perhitungan saldo & Rincian arus memakai lebar penuh; kartu Dompetmu dan Kategori sama tinggi.

- [x] **MW-44 — Filter Transaksi di HP lebih padat**
  Rencana awal (melipat filter di balik tombol "Filter") batal: banyak tes browser HP memilih filter langsung dan `ux_browser.py` menuntut tiap filter utuh di layar. Gantinya grid dua kolom: cari selebar penuh, periode + dompet sebaris, jenis (dan alasan) di bawahnya, label "Periode" hanya untuk pembaca layar.

- [x] **MW-45 — Hapus transaksi lewat form ubah**
  Ikon hapus per baris dibuang; tombol baris (ikon pensil) membuka form ubah yang sudah punya tombol "Hapus" dengan konfirmasi. Menu "…" tidak dibuat karena "Ubah …" dipakai banyak alur dan tes sebagai pembuka form langsung.

- [x] **MW-46 — Nominal tanpa garis putus-putus**
  Garis bawah putus-putus di nominal diganti tanda yang lebih halus; nominal tetap bisa diklik.

- [x] **MW-47 — Banner data contoh ringkas**
  Teks "Versi pengembangan lokal…" dibuang, banner jadi satu baris. Di Impor tidak dobel dengan banner "Mode contoh masih aktif".

- [x] **MW-48 — Status simpan cukup di topbar**
  Status simpan di bawah sidebar dan footer dihapus; topbar tetap.

- [x] **MW-49 — Menu akun: cadangan, privasi, tema**
  Avatar jadi tombol "Menu akun" berisi Cadangkan semuanya, Cadangkan transaksi saja, Pulihkan cadangan, Privasi, dan catatan cadangan terakhir. Link cadangan di footer HP dibuang. Pemilih tema tetap di topbar (tes browser menuntut "Tema tampilan" terlihat); sidebar desktop tetap punya tombol cadangan.

- [x] **MW-50 — Tombol header Impor punya hierarki**
  "Catat transaksi" jadi tombol utama; Kelola mata uang & Kelola kategori sekunder kecil.

- [x] **MW-51 — Dropdown bergaya seragam**
  `select` memakai panah, tinggi, dan radius yang sama dengan input lain.

- [x] **MW-52 — Chip mata uang ganda di kartu dompet**
  Chip "IDR" di kaki kartu dompet dibuang karena tab mata uang sudah menyebutnya.

## D5. Polesan UI lanjutan (10 November 2026)

Dari tinjauan modal, antrean rapikan, pratinjau impor, dan tampilan data kosong
(desktop 1440px, HP 390px). Tiap MW satu commit.

- [x] **MW-53 — Transaksi terbaru lebih atas di Ringkasan HP**
  Di HP "Transaksi terbaru" ada di paling bawah, setelah Dompetmu dan Kategori. Naikkan tepat setelah kartu arus dan panel lipat; urutan desktop tetap.

- [x] **MW-54 — Tab aktif tidak tertutup panah geser**
  Di modal Pindah uang (HP) tab aktif "Transfer" tertutup tombol panah MW-40. Gulir tab aktif ke dalam area yang tidak tertutup panah.

- [x] **MW-55 — Tombol footer modal tidak terpotong di HP**
  Di Kelola kategori, "Simpan pengaturan" mepet sampai tepi tombol pada 390px. Tombol footer modal boleh membungkus/menyesuaikan lebar.

- [x] **MW-56 — Modal Privasi selaras tipografi**
  Isi modal Privasi 16px dan padat, beda dari modal lain. Samakan ukuran, warna, dan jarak paragraf.

- [x] **MW-57 — Tombol modal "Mulai dengan uangmu sendiri" rapi di HP**
  Tiga tombol pecah dua baris tidak rata. Di HP susun penuh-lebar dengan aksi utama di atas.

- [x] **MW-58 — Impor CSV umum: jarak paragraf ke field**
  Label "Pemisah CSV" menempel pada paragraf di atasnya. Beri jarak.

- [x] **MW-59 — Rincian arus kosong punya pesan**
  Tanpa arus, tabel hanya menampilkan header. Tampilkan baris "Belum ada arus pada periode ini".

- [x] **MW-60 — Paginasi disembunyikan saat 0 transaksi**
  "0–0 dari 0 · Halaman 1 dari 1" tampil di riwayat kosong. Sembunyikan baris paginasi bila total 0.

## D6. Penyempurnaan CSS (10 November 2026) — daftar saja, belum dikerjakan

Dari audit `src/styles.css` (1.371 baris, commit `b0ddda1` + D5). Angka di bawah
hasil hitung langsung di file: 243 warna hex unik (430 pemakaian; `#52634f`
ditulis literal 120 kali), 97 aturan `html[data-theme="dark"]`, 30 blok `@media`
(760px muncul 9 kali), 18 nilai radius, 17 nilai `font-weight`, 7 `!important`,
16 `style={}` inline di TSX.

Kerjakan satu MW per PR. Jalankan `tests/theme_browser.py` dan
`tests/ux_browser.py` terhadap build produksi kandidat untuk memeriksa kontras.

Untuk perbandingan visual, pakai mesin, browser, font, dan skala yang sama.
Pada checkout bersih `main` yang menjadi basis PR, jalankan `npm run build`
dan `npm run preview`. Di terminal lain pada checkout itu, jalankan
`python tests/visual_browser.py --output /tmp/uangku-acuan`. Hentikan preview.
Ulangi build dan preview pada branch kandidat, lalu jalankan
`python tests/visual_browser.py --baseline /tmp/uangku-acuan --output /tmp/uangku-kandidat`.
Gunakan folder gambar terpisah di luar repo. Jalur di atas contoh untuk Linux.
Skrip memeriksa hash HTML sebelum mengambil gambar. Catat jumlah piksel berbeda
di laporan untuk 16 tangkapan area layar pertama (1440 dan 390, terang dan
gelap, empat halaman). MW fondasi mensyaratkan 0 piksel per gambar. Untuk
perubahan tampilan yang disengaja, periksa gambar beda dan catat hasilnya.

### Fondasi (tampilan tidak berubah)

- [x] **MW-61 — Warna literal → token yang sudah ada**
  Ganti hex yang nilainya sama persis dengan token yang ada (`#52634f` →
  `var(--text-muted)`, `#fff` → `var(--surface)`, `#173b31` → `var(--forest)`,
  `#d5ee96` → `var(--lime)`, dst.). Murni cari-ganti nilai identik.
  *Selesai kalau:* nilai terhitung (computed) tidak berubah di kedua tema.
  *Selesai:* 142 pemakaian literal di `src/styles.css` kini merujuk token
  yang sudah ada. Nilai dengan alpha, fallback, serta warna yang harus
  tetap sama di gelap (misalnya teks putih penghitung navigasi HP) dipertahankan.
  *Tes:* pemeriksaan literal sasaran gagal pada basis lalu lulus. Perbandingan
  Chromium dengan pendahulu memberi 0 piksel berbeda pada 16/16 tangkapan
  viewport. Tema 22/22, UX 21/21, 2.051 tes unit di 88 file dan build lulus.
  *Belum terbukti:* semua kombinasi status/halaman di luar cakupan suite,
  serta hasil pada perangkat dan font lain.

- [x] **MW-62 — Token status untuk tema terang**
  `--success-*`, `--warning-*`, `--error-*`, `--info-*`, `--purple-*`, dan
  `--surface-hover` hanya didefinisikan di tema gelap; tema terang menulis
  hex langsung di tiap komponen (notice, badge, save-pill, banner). Definisikan
  token yang sama di `:root` dengan nilai terang yang sekarang dipakai.
  Prasyarat MW-63.
  *Selesai:* 14 token status dan hover yang dipakai tema gelap sekarang
  memiliki nilai dasar terang. Warna isian invalid dan badge positif
  mempertahankan nilai fallback sebelumnya.
  *Tes:* pada basis, 14 nilai dasar belum lengkap. Semua kini tersedia.
  Perbandingan Chromium terhadap pendahulu: 16/16 gambar viewport dengan
  0 piksel beda; 1.028 sampel komponen/tema/ukuran dengan 0 perbedaan
  nilai terhitung. Tema 22/22, UX 21/21, 2.051 tes unit di 88 file dan
  build produksi lulus.
  *Belum terbukti:* perangkat fisik, font lain, dan kondisi di luar sampel.

- [x] **MW-63 — Tema gelap lewat token, bukan daftar override**
  Setelah MW-61 dan MW-62, pindahkan warna komponen ke token agar tema
  gelap cukup mengganti nilai variabel. Satu kelompok per PR.
  - [x] **a.** Permukaan dan garis.
    *Keputusan agen:* F7 menunda butir ini sampai ada cacat tema gelap. Pemilik
    pada 2 Desember 2026 meminta semua MW dikerjakan tanpa menunggu, jadi butir
    ini dikerjakan sekarang. Perubahannya hanya CSS, tidak menyentuh data, dan
    batal dengan me-revert satu commit.
    *Selesai:* garis pemisah, sorotan baris, baris terpilih, kotak pucat
    (ringkasan impor, kurs, saran transfer, rapikan massal), kotak bergaris
    putus, latar dan bayangan modal, menu akun, navigasi HP, track kategori
    dan scrollbar tabel kini membaca 19 token yang diisi tema gelap
    (`src/styles.css`, blok `html[data-theme="dark"]`). Warna terang tiap
    komponen tetap sebagai nilai cadangan `var(--token, ...)`. Dihapus 17
    aturan gelap; tiga lainnya (`.add-wallet-card`, kelompok kotak pucat,
    `.import-dropzone`) tinggal mengatur warna teks, yang termasuk (b).
    Dipertahankan: garis kanan sidebar, karena tema terang tidak punya garis
    itu, serta tab, segmented control dan tombol navigasi HP, yang termasuk (c).
    Garis kotak unggah saat file diseret di tema gelap tetap seperti semula
    (`--drop-active-border`), walau tema terang memakai warna hijau.
    *Tes:* `src/lib/themeSurfaces.test.ts` gagal pada basis (19 selektor gelap
    masih mewarnai permukaan, token belum ada) lalu lulus. Di Chrome lokal,
    nilai terhitung basis dan kandidat dibandingkan pada 114 keadaan (2 tema,
    lebar 320/390/1440; empat halaman, menu akun, 10 modal dan pratinjau
    impor): 112.304 sampel elemen, 1.457.552 nilai, 0 berbeda. Sampel mencakup
    hover dan tekan yang dipaksa, kelas `.dragging`, dan 27 elemen buatan untuk
    kelas yang tidak muncul di data uji. Percobaan pertama menemukan satu beda
    (hover baris tabel impor di tema gelap kalah oleh aturan kartu HP); aturan
    itu ikut dijadikan token. `visual_browser.py` 16/16 tangkapan 0 piksel
    berbeda. Tema 23/23, UX 25/25, kerangka 6/6, dompet 24/24, kategori 42/42,
    arus 41/41, 2.117 tes unit di 93 berkas dan build produksi lulus.
    *Tinjauan:* pembanding terpisah (halaman buatan berisi semua kombinasi kelas
    dari kode, 3 keadaan tema, lebar 320/390/700/1440, diam/hover/tekan; 36
    keadaan, 22.896 sampel) menemukan dua beda yang tidak tergambar di tema
    gelap: warna sisi garis yang lebarnya 0 (dulu `--line`, kini ikut warna
    teks), serta latar dan bayangan `.mobile-nav` di lebar desktop, tempat
    navigasi itu `display: none`. Selain itu 0 berbeda.
    *Belum terbukti:* Firefox dan WebKit (hanya CI), perangkat fisik, serta
    kelas yang hanya diperiksa lewat elemen buatan: `.review-scope`,
    `.bulk-review-confirm`, `.transfer-suggestion`, `.statement-card`,
    `.statement-review`, `.start-guide`, `.import-result`, dan footer modal
    `.demo-transition-actions` serta `.recap-controls`.
  - [x] **b.** Teks. Ditunda sampai ada cacat tema gelap terkait.
    *Keputusan agen:* F7 menunda butir ini sampai ada cacat tema gelap. Pemilik
    pada 2 Desember 2026 meminta semua MW dikerjakan tanpa menunggu, jadi butir
    ini dikerjakan sekarang. Perubahannya hanya CSS, tidak menyentuh data, dan
    batal dengan me-revert satu commit.
    *Selesai:* dua token baru di blok `html[data-theme="dark"]`
    (`src/styles.css`): `--text-emphasis` (judul dan angka, = `--text`) dan
    `--text-quiet` (teks pendamping di kotak pucat, = `--text-muted`). Judul
    halaman, angka ringkasan, nama dan saldo dompet, judul transaksi, judul
    modal, judul kotak impor, nilai kategori, dan teks tebal di kotak impor
    membaca `--text-emphasis`; warna terang tiap komponen tetap sebagai nilai
    cadangan `var(--token, ...)`. Nilai kategori lewat anggaran memakai
    `--error-text` di kedua tema. Dihapus dua daftar besar override teks gelap
    (judul ke `--text`, teks pendamping ke `--text-muted`) beserta 11 aturan
    gelap teks lain (sel tabel, meta baris HP, catatan dan nilai anggaran,
    kartu tambah dompet, kotak pucat, kotak unggah, `.account-hint`, catatan
    bawah). Teks pendamping tidak
    butuh token: komponennya sudah memakai `--text-muted` di tema terang.
    Dipertahankan: warna tab mata uang (kontrol, termasuk c) dan ikon hijau
    catatan bawah (ikon, bukan teks).
    *Perubahan yang disengaja:* tombol tanggal cepat yang aktif ("Hari ini"/
    "Kemarin" di modal transaksi) kini terang (`--text`) di tema gelap, sama
    dengan maksud aturan `[aria-pressed="true"]` di tema terang. Dulu daftar
    gelap mengalahkannya sehingga tombol aktif sama redupnya dengan yang tidak.
    Daftar gelap lama berspesifisitas tinggi (`:is()` mengambil anggota
    terberat, `.currency-tab.active .currency-label`), jadi ia juga
    mengalahkan aturan terang lain; kini tema gelap ikut maksud tema terang di
    tiga tempat lagi (ditemukan peninjau, dicek di Chrome lokal dengan elemen
    buatan): baris centang konfirmasi yang belum dicentang (`.checkbox-row.invalid`)
    kini merah muda `#f0a394` dari aturan gelapnya sendiri yang dulu tidak
    pernah menang (dulu redup, peringatannya tak terbedakan); tautan "Pulihkan
    cadangan" di banner contoh mengikuti warna teks banner (`color: inherit`);
    kalimat pengganti saldo dompet (`.wallet-card-balance-note`) kini redup
    seperti catatan total di sebelahnya. Di perangkat ber-hover, `.text-link`
    yang disorot kini terang (`--text`) seperti di tema terang.
    *Tes:* `src/lib/themeText.test.ts` gagal pada basis (token belum ada,
    97 subjek teks masih diwarnai aturan gelap) lalu lulus.
    `tests/theme_browser.py` kini memeriksa warna tombol tanggal cepat aktif
    di 320/390/1440 kedua tema: gagal pada build basis di tiga kasus gelap,
    lulus pada kandidat. Di Chrome lokal, nilai terhitung basis dan kandidat
    dibandingkan pada DOM yang sama (CSS ditukar, transisi dimatikan) di
    162 keadaan (2 tema, lebar 320/390/1440, empat halaman, modal rincian dan
    pindah uang, plus elemen buatan untuk semua kelas teks di halaman, modal,
    dan sidebar; diam/hover/tekan dipaksa): 66.726 sampel, 1.000.890 nilai.
    Beda hanya pada tombol tanggal cepat di atas dan pada `.import-main >
    .privacy-note` buatan yang ditaruh di dalam sidebar, susunan yang tidak
    ada di aplikasi; tiga beda lain di atas ada pada keadaan yang tidak
    tercakup perbandingan itu (mode contoh, konfirmasi belum dicentang, dompet
    tanpa saldo) dan pada kombinasi kelas yang tidak dibuat elemen buatan. Tema 23/23, UX 31/31, kerangka 6/6, 2.280 tes unit di
    111 berkas dan build produksi lulus.
    *Belum terbukti:* Firefox dan WebKit (hanya CI), perangkat fisik, serta
    kelas yang hanya diperiksa lewat elemen buatan (antara lain
    `.review-scope`, `.bulk-review-confirm`, `.transfer-suggestion`,
    `.import-summary`, `.fx-section`, `.opening-checkbox`).
  - [x] **c.** Kontrol formulir. Ditunda sampai ada cacat tema gelap terkait.
    *Keputusan agen:* F7 menunda butir ini sampai ada cacat tema gelap. Pemilik
    pada 2 Desember 2026 meminta semua MW dikerjakan tanpa menunggu, jadi butir
    ini dikerjakan sekarang. Perubahannya hanya CSS, tidak menyentuh data, dan
    batal dengan me-revert satu commit.
    *Selesai:* 18 token baru di blok `html[data-theme="dark"]`
    (`src/styles.css`): `--control-*` (teks, garis, permukaan, placeholder,
    hover, track, pilihan aktif), `--select-chevron`, `--primary-*`,
    `--danger-*`, `--nav-active-surface`, dan `--nav-record-text`. Tombol
    (primer, sekunder, ghost, bahaya, ikon, tutup modal), kolom isian, pilihan,
    pencarian, date pill, placeholder, panah dropdown, segmented control, tab
    (termasuk tab mata uang), dan tombol navigasi HP membaca token itu; warna
    terang tiap komponen tetap sebagai nilai cadangan `var(--token, ...)`.
    Dihapus 31 aturan gelap kontrol, termasuk empat aturan panah dropdown yang
    hanya ada untuk mengulang ukuran dan posisinya. Dipertahankan: option
    `select`, `accent-color` input, dan tombol file (tema terang memakai
    tampilan bawaan peramban), aturan nonaktif gelap (sengaja berspesifisitas
    tinggi agar mengalahkan semua warna kontrol), tombol di banner (d), avatar
    kecil, dan garis sidebar.
    *Perubahan yang disengaja (tema gelap kini ikut maksud tema terang):* tab
    mata uang yang aktif kini hijau muda (`--lime`) seperti tab Aktif/Arsip dan
    format impor; dulu daftar gelap `:is(.currency-tab, ...)` berbobot (0,4,1)
    membuatnya sama redup dengan tab lain. Tombol saran transfer yang dipilih
    (`.transfer-suggestion .button.chosen`) kini bergaris hijau
    `--readable-positive` seperti di tema terang. Tombol ikon nonaktif di baris
    tabel dan kartu dompet kini memakai latar nonaktif seperti di tema terang
    (dulu transparan). Di perangkat sentuh, tombol sekunder dan ikon tidak lagi
    menyimpan latar hover setelah diketuk; aturan hover gelap dulu berada di
    luar `@media (hover: hover)`, kini satu aturan untuk kedua tema.
    *Tes:* `src/lib/themeControls.test.ts` gagal pada basis (token belum ada,
    subjek kontrol masih diwarnai aturan gelap) lalu lulus; penjaga jumlah
    aturan di `themeSurfaces.test.ts` diturunkan dari 20 ke 8.
    `tests/theme_browser.py` kini memeriksa bahwa tab mata uang aktif berbeda
    warna dari tab lain di 320/390/1440 kedua tema: gagal pada build basis di
    tiga kasus gelap, lulus pada kandidat (tema 23/23 di Chrome lokal). Di Chrome
    lokal, nilai terhitung basis dan kandidat dibandingkan pada DOM yang sama
    (CSS ditukar, transisi dimatikan) di 126 keadaan (2 tema, lebar 320/390/1440,
    empat halaman, modal catat dan pindah uang dengan kurs salah, plus elemen
    buatan untuk semua kelas kontrol di 51 konteks; diam/hover/tekan dipaksa):
    125.208 sampel, 2.519.910 nilai. Tema terang: 0 beda selain penulisan
    `background-position` (`0% 0%` vs `0px 0px`, posisi sama). Tema gelap: beda
    hanya pada empat perubahan di atas, warna sisi garis yang lebarnya 0,
    navigasi HP di lebar desktop (`display: none`), dan kombinasi buatan yang
    tidak ada di aplikasi (tombol `.button`/`.icon-button` di dalam menu akun,
    tombol primer di dalam banner). UX 31/31, kerangka 6/6, 2.285 tes unit di
    112 berkas dan build produksi lulus.
    *Belum terbukti:* Firefox dan WebKit (hanya CI), perangkat fisik, serta
    kontrol yang hanya diperiksa lewat elemen buatan (antara lain tombol di
    `.bulk-review-controls`, `.import-bulk-category`, `.category-manager-rules`,
    `.routine-list`, dan `.template-manage-list`).
  - [x] **d.** Status, badge, banner, dan ikon. F7 menjadwalkannya setelah MW-62.
    *Selesai:* ikon transaksi dan badge kini memakai warna sesuai peran
    (`src/styles.css:170`). Notice, hasil impor, status simpan, banner dan
    toast memakai token tema. Warna latar pucat tiap komponen dipertahankan.
    Selektor gelap pada tombol dalam banner menjaga urutan warna terhadap
    tombol aktif, hover, dan nonaktif. Kontrol formulir tetap tercakup di (c).
    *Tes:* pemeriksaan struktur pada basis menemukan 32 selektor gelap
    komponen sasaran. Sesudah perubahan, pemeriksaan itu lulus dan 1.028
    sampel komponen/tema/lebar memiliki nilai terhitung yang sama. Perbandingan
    16 tangkapan dengan MW-62 mencatat 0 piksel berbeda. Tema 22/22, UX 21/21,
    2.051 tes unit di 88 berkas dan build produksi lulus.
    *Belum terbukti:* perangkat fisik, peramban selain Chromium dan kombinasi
    kelas di luar sampel.
  *Selesai per kelompok kalau* warna terhitung dan kontras tetap terjaga di
  kedua tema. Pertahankan override bila strukturnya memang berbeda.

- [x] **MW-64 — Satu definisi per selektor**
  Blok "Application-specific structure", "Local F", dan blok MW lama menimpa
  aturan di atasnya (`.breadcrumb`, `.button`, `.stat-label`, `.category-row`,
  `.wallet-row`, `.search-input input`, `.notice`, `.bottom-note`,
  `.theme-picker`, `.transactions-table:not(.import-table) …`). Gabungkan jadi
  satu definisi akhir per selektor dan satu blok per breakpoint. Pecah per area
  (topbar, ringkasan, tabel, impor) bila diff terlalu besar.
  *Keputusan agen (3 Desember 2026, keputusan pemilik 2 Desember: kerjakan
  tanpa menunggu):* dipecah menurut risiko, bukan per area. Yang digabung hanya
  aturan yang urutan cascade-nya terbukti tidak berubah; sisanya dicatat di
  bawah. Satu PR, karena diff tetap kecil (±130 baris) dan mudah di-revert.
  - [x] **a.** Gabungkan selektor tunggal yang aman.
    *Selesai:* 69 selektor (51 di luar media query, 18 di dalamnya) kini punya
    satu aturan per konteks, termasuk semua contoh di atas: `.breadcrumb`,
    `.button` (`src/styles.css:310`), `.stat-label`, `.category-row`,
    `.wallet-row` (`:337`), `.search-input input`, `.notice` (`:420`),
    `.bottom-note` (`:709` versi HP), `.theme-picker`, dan lima aturan HP
    `.transactions-table:not(.import-table) …`. Isi aturan digabung sesuai urutan
    sumber; deklarasi yang selalu tertimpa dibuang (mis. `padding-left: 35px`
    di bawah `padding` pada `.search-input input`). Biasanya digabung ke posisi
    terakhir, atau ke posisi pertama bila arah itu yang aman (`.sidebar`,
    `.page-title`, `.field-help`, `.theme-picker`, `.theme-picker select`, dll.).
    Satu komentar yatim ("6: sidebar bisa digulir") ikut dihapus.
    Cara memilih: sebuah gabungan dianggap aman hanya bila deklarasi yang
    dipindah tidak melewati aturan lain berbobot (specificity) sama yang
    mengatur properti sekeluarga dan bisa mengenai elemen yang sama (dicek
    dari kombinasi kelas di TSX). Empat kasus dicek manual: `.button` tidak
    pernah dipasang bersama `.icon-button` atau `.text-link` (hanya alternatif
    dalam satu ekspresi), input
    `.search-input` bukan `.amount-input` atau checkbox, dan select tema tidak
    pernah nonaktif.
    *Tes:* tes baru di `src/styles.test.ts:79` gagal pada basis (69 selektor
    ganda di luar daftar pengecualian) dan lulus sesudahnya; tes ini juga
    menolak selektor ganda baru. Pembanding gaya terhitung di Chrome headless
    lokal (build produksi basis vs kandidat): 4 halaman + modal tambah transaksi,
    lebar 320/390/600/760/761/1000/1440, tema terang dan gelap = 70 keadaan,
    33.732 elemen; semua properti terhitung termasuk `::before`, `::after`,
    `::placeholder` sama persis (0 beda). Kontrol negatif (satu deklarasi
    diubah) terdeteksi. 2.432 tes unit di 124 berkas dan build lulus.
    Tinjauan independen: pembanding statis (postcss) basis vs kandidat — nilai
    akhir tiap (konteks, selektor, properti) sama kecuali `padding-left` yang
    memang tertimpa; 52 pasangan berbobot sama yang urutannya berbalik semuanya
    ternyata tidak pernah mengenai elemen yang sama (kelas di TSX hanya
    alternatif atau elemen berbeda) atau propertinya tidak saling menimpa.
    *Belum terbukti:* keadaan hover/fokus, dialog lain, halaman impor saat
    meninjau file, dan perangkat fisik tidak ada di sampel pembanding (cek
    statis cascade tetap mencakupnya). Tes browser Python hanya jalan di CI.
  - [x] **b.** 16 selektor sisa (14 di luar media query, 2 versi HP): `:root`, `body`, `.topbar-tools`,
    `.button.small`, `.demo-banner-copy strong`,
    `:is(.demo-banner, .backup-reminder) .button`, `.dashboard-columns`,
    `.panel-header p`, `.filter-fields > .select-input`, `.review-scope strong`,
    `.rate-preview strong`, `.breadcrumb strong`, `.currency-toolbar`,
    `.bulk-review-summary strong`, serta `.currency-toolbar .date-pill` dan
    `… input` versi HP. Daftarnya ada di `ALLOWED_DUPLICATE_SELECTORS`
    (`src/styles.test.ts:59`). Menggabungkannya memindah deklarasi melewati
    aturan berbobot sama yang bisa mengenai elemen yang sama (contoh:
    `.review-scope strong` versi HP di 760px, `.button.small` di dalam banner),
    jadi aturan lain itu harus dipindah dulu. `:root` dan `body` sengaja
    dibiarkan: token dikelompokkan per tema/area dan beberapa tes membaca blok
    token itu.
    *Selesai (8 Desember 2026).* 14 selektor kini satu aturan per konteks;
    `ALLOWED_DUPLICATE_SELECTORS` tinggal `:root` dan `body`. Ternyata tidak ada
    aturan lain yang perlu dipindah dulu: untuk tiap selektor dipilih arah
    gabung yang tidak melewati aturan berbobot sama yang mengenai elemen yang
    sama dan mengatur properti yang sama.
    Rinciannya: `.button.small`, `:is(.demo-banner, .backup-reminder) .button`,
    `.panel-header p` dan `.rate-preview strong` mendapat ukuran huruf akhirnya
    di aturan pertama (aturan antara yang mengenai elemen sama bernilai sama,
    13px, atau tidak mengenai elemen itu: semua `.panel-header` anak langsung
    `.panel`). `.topbar-tools`, `.demo-banner-copy strong`, `.breadcrumb strong`,
    `.review-scope strong`, `.bulk-review-summary strong` dan
    `.currency-toolbar .date-pill input` (HP) menerima deklarasi aturan kedua
    yang tidak diatur aturan lain di antaranya. Tiga gabungan menyingkap
    deklarasi mati di media query, yang ikut dibuang supaya nilainya tetap:
    `.dashboard-columns` (`gap` 17px di 1190px dan `margin-bottom` 21px di 760px
    selalu tertimpa `var(--block-gap)`), `.filter-fields > .select-input`
    (`flex: 1` di 760px tertimpa `1 1 118px`), dan `.currency-toolbar`
    (`flex-wrap: wrap` di 760px, nilainya sama). `.currency-toolbar .date-pill`
    versi HP menjadi `padding: 0 8px; min-height: 44px`, dan aturan 370px-nya
    hanya mengatur `padding-left/right: 6px`, karena atas/bawah 7px-nya selalu
    tertimpa 0.
    *Tes:* `src/styles.test.ts` gagal pada basis (14 selektor ganda di luar
    daftar) dan lulus sesudahnya. `npm test` 133 berkas / 2600 tes, `npm run
    build`, `npx knip`, `npm run arsitektur` lulus. Pembanding gaya terhitung
    (Chromium lokal, build produksi `main` vs kandidat, alat sementara di luar
    repo): 4 halaman, dialog tambah transaksi, Pindah uang dan menu akun di Ringkasan,
    25 lebar di setiap sisi breakpoint (320–1550), tema terang dan gelap = 350
    keadaan, 209.014 elemen; semua properti terhitung termasuk `::before` dan
    `::after` berisi, serta posisi dan ukuran kotak, sama persis (0 beda).
    Kontrol negatif (`.panel-header p` 13 → 14px) terdeteksi.
    *Belum terbukti:* keadaan hover/fokus, dialog selain tambah transaksi dan
    pindah uang, Kelola kategori, halaman impor saat meninjau file, dan
    perangkat fisik tidak ada di sampel pembanding.
  - [x] **c.** Satu blok per breakpoint. Belum dikerjakan: masih ada 17 blok
    `@media (max-width: 760px)` dan beberapa blok ganda lain. Menyatukannya
    memindah banyak aturan sekaligus melewati aturan dasar di antaranya; lebih
    aman bersama MW-71 (pecah file) atau per area.
    *Selesai (8 Desember 2026), per berkas sesudah MW-71.* Di tiap berkas
    `src/styles/`, blok `@media` berkondisi sama disatukan: 13 kelompok (dari
    2–4 blok) menjadi satu blok, termasuk `(hover: hover)` dan semua blok ganda
    di `bersama.css`, `impor.css`, dan `struktur.css`. Blok gabungan ditulis
    satu aturan per baris. Komentar tepat di atas blok yang pindah ikut pindah,
    kecuali judul bagian ("Bab 3").
    Cara memilih: alat sementara (postcss, di luar repo) mencoba setiap blok
    kelompok sebagai tujuan dan menolak tujuan bila ada aturan yang pindah
    melewati aturan lain (di luar atau di dalam media query mana pun) yang
    berbobot sama, mengatur keluarga properti yang sama, dan bisa mengenai
    elemen yang sama (kelas terakhir beririsan, atau salah satunya tanpa
    kelas). Penilaiannya sengaja konservatif.
    *Keputusan agen (mudah dibatalkan: revert PR).* Lima kelompok tetap
    terpisah, karena setiap tujuan memindah aturan melewati aturan berbobot sama:
    `impor-dan-responsif.css` 2× 760px (mis. `.stat-value` di 420px),
    `kategori-dan-arus.css` 8× 600px (mis. `.currency-manager-add`),
    `penyempurnaan.css` 2× 760px (sel angka), `tema.css` 2× 420px
    (`.topbar .breadcrumb strong`), dan `transaksi.css` 2× 640px (tombol rutin
    vs saran transfer). Daftarnya ada di tes. Breakpoint yang sama di berkas
    berbeda tidak disatukan; itu akan membatalkan pemecahan per area MW-71.
    *Tes:* tes baru di `src/styles.test.ts` (tidak ada blok `@media` berkondisi
    sama kedua di satu berkas di luar lima pengecualian) gagal pada basis dan
    lulus sesudahnya; ambang jumlah `@media` di tes breakpoint MW-67 turun dari
    50 ke 35. `npm test` 134 berkas / 2608 tes dan build lulus. Pembanding gaya
    terhitung (Chromium lokal, build MW-71 — CSS-nya identik dengan `main` —
    vs kandidat): 25 lebar 320–1550px di setiap sisi breakpoint, kedua tema,
    empat halaman serta dialog Catat transaksi, Pindah uang, ubah transaksi,
    tambah dompet, dan menu akun = 420 keadaan, 246.572 elemen; semua properti
    terhitung, `::before`/`::after`, serta posisi dan ukuran kotak sama persis
    (0 beda).
    *Belum terbukti:* keadaan hover (blok `(hover: hover)` ikut digabung; urutan
    aturannya dicek statis saja), dialog lain, Kelola kategori, dan halaman
    impor saat meninjau file.

- [x] **MW-65 — Buang CSS mati**
  Kandidat yang hanya ditemukan di CSS pada `f847251`; periksa lagi
  pemakaian class dinamis sebelum menghapus:
  `.balance-separator`, `.description-cell`, `.fee-row`, `.nav-icon`,
  `.toast-icon`, `.selected-row`, `.quick-wallet-action`,
  `.wallet-icon.blue/.green/.orange`, `.form-grid .full-width`. Dua token yang
  hanya ditemukan di deklarasi ialah `--forest-light` dan `--readable-muted`.
  Pertahankan `.wallet-row-wrap` pada Ringkasan (`src/App.tsx:1055`), serta
  `--readable-negative` dan `--readable-positive` yang dipakai di
  `src/styles.css:1605` dan `src/styles.css:1608`.
  *Selesai:* pencarian di TSX dan pemeriksaan `WalletKind` memastikan nama
  kandidat tidak dibentuk saat render. Dihapus 12 aturan penuh, anggota
  dari 7 kelompok selektor, dan 3 deklarasi untuk 2 token tak terpakai.
  *Tes:* pemeriksaan nama usang gagal pada basis lalu lulus. Pada Chromium
  16/16 tangkapan viewport cocok (0 piksel); tes tema 23/23, UX 21/21,
  2.051 tes unit di 88 file dan build lulus.
  *Belum terbukti:* seluruh kombinasi keadaan halaman pada perangkat asli.

- [x] **MW-66 — Skala radius, ukuran teks, dan z-index**
  18 nilai radius (3–23px), ukuran teks 11–35px tersebar, z-index 30/40/60/100/150
  ditulis langsung. Jadikan token (`--radius-sm/md/lg`, `--text-xs…`, `--z-nav`,
  `--z-modal`, `--z-toast`) dan bulatkan nilai yang selisih 1px. Lebar sidebar
  (232/205px) juga jadi `--sidebar-width` supaya posisi toast
  (`left: calc(50% + 116px)`) tidak lagi angka ajaib.
  *Selesai (8 Desember 2026).* Token baru di blok `:root` pertama
  `src/styles.css`:
  - **Radius:** `--radius-2xs` 4, `-xs` 6, `-sm` 8, `-md` 10, `-lg` 12, `-xl` 14,
    `-2xl` 18px, `--radius-pill` 999px, dan `--radius` 22px yang sudah ada untuk
    kartu. Semua 103 deklarasi radius berpiksel memakai token. Yang tetap literal:
    `50%` (lingkaran) dan satu `2px`. Nilai yang selisih 1px dari skala
    dibulatkan: 3/5 → 4, 7/9 → 8, 11/13 → 12, 15 → 14, 19 → 18, 21/23 → 22
    (34 deklarasi, termasuk lembar bawah HP 21 → 22px).
  - **Ukuran teks:** `--text-xs` 11, `-sm` 12, `-md` 13, `-base` 14, `-lg` 15,
    `-xl` 16px untuk 318 deklarasi. Satu-satunya 10px (lencana jumlah di
    navigasi bawah HP) naik ke 11px. Ukuran judul dan angka besar (17–35px,
    `clamp()`) tetap literal karena diatur per komponen dan per breakpoint.
  - **z-index:** `--z-sidebar` 30, `--z-nav` 40, `--z-popover` 60 (menu akun),
    `--z-modal` 100, `--z-toast-over-modal` 120, `--z-toast` 150. `0` dan `1`
    hanya mengurutkan elemen di dalam satu komponen dan tetap literal.
  - **Sidebar:** `--sidebar-width` 232px, 205px di 1190px. Kolom grid, lebar
    sidebar dan posisi toast (`calc(50% + var(--sidebar-width) / 2)`) memakai
    token yang sama, jadi aturan toast 1190px dihapus.
  *Keputusan agen (mudah dibatalkan):* skala radius 8 langkah, bukan 3, supaya
  hanya nilai yang selisih 1px yang bergeser; 10px (14 kali) dan 6px tetap
  punya langkah sendiri. Ukuran teks dan z-index tidak berubah nilai kecuali
  lencana 10px.
  *Tes:* tes baru di `src/styles.test.ts` menolak z-index di atas 1, radius
  berpiksel selain 2px, dan ukuran teks 10–16px yang ditulis langsung; gagal
  pada basis dan lulus sesudahnya. `src/lib/modalSheet.test.ts` tetap lulus
  (radius lembar bawah `var(--radius) var(--radius) 0 0`). `npm test` 133
  berkas / 2601 tes dan `npm run build` lulus. Pembanding gaya terhitung
  (Chromium lokal, build `main` vs kandidat; 98 keadaan pada 7 lebar 320–1440px
  dan 28 keadaan dengan rekap per properti): yang berubah hanya properti radius
  dan lencana `.nav-count` (huruf 10 → 11px, tinggi 17 → 18,5px); tidak ada kotak
  elemen lain yang bergeser. Tangkapan CI (Bandingkan tampilan): 613–1.336
  piksel beda per gambar; gambar beda hanya berisi sudut membulat dan angka
  lencana.
  *Belum terbukti:* perangkat fisik; z-index dan posisi toast hanya dicek
  lewat nilai terhitung (nilainya tidak berubah), bukan lewat toast yang
  sedang tampil.

- [x] **MW-67 — Breakpoint konsisten**
  Dipakai 370/420/540/600/760/1000/1190/1550px. Tetapkan set resmi (usul:
  420, 600, 760, 1000, 1190), lebur 540 → 600, dan tulis di komentar atas file.
  *Selesai (8 Desember 2026).* Pada `main` ternyata ada 11 lebar: 360, 370,
  420, 540, 600, 640, 760, 1000, 1190, 1320 (`max-width`) serta 641, 761, 1550
  (`min-width`). Dua dilebur: 540 → 600 (dua blok Kelola kategori dan
  otomatisasi kategori) dan 360 → 370 (eyebrow disembunyikan, kontrol Rincian
  arus). Set resmi beserta gunanya ditulis di komentar atas `src/styles.css`.
  *Keputusan agen (mudah dibatalkan: kembalikan dua angka itu).* (1) 540 → 600
  sesuai usul entri. Pada 541–600px dialog sudah menjadi lembar bawah selebar
  layar (aturan 600px), jadi tata letak satu kolom Kelola kategori kini ikut
  berlaku di lebar yang sama dengan lembar bawahnya. (2) 360 → 370, ke arah
  tata letak yang lebih sempit: blok 370px sudah ada untuk Ringkasan, dan
  layar 361–370px kini mendapat penyesuaian yang sama dengan 360px.
  (3) 640 dan 1320 tetap. 640 dipakai 8 blok (kartu impor, navigasi bawah
  dengan tombol catat, Kelola kategori); meleburnya ke 600 atau 760 menggeser
  tata letak di rentang yang lebar. 1320 khusus topbar (penanda penyimpanan
  persisten) dan dicatat sebagai pengecualian.
  *Tes:* `src/styles.test.ts` mendapat tes yang menolak lebar di luar set
  resmi dan lebar resmi yang tidak lagi dipakai; gagal pada basis (540px,
  360px) dan lulus sesudahnya. `npm test` 133 berkas / 2601 tes dan `npm run
  build` lulus. Pembanding gaya terhitung (Chromium lokal, build `main` vs
  kandidat, 350 keadaan, 25 lebar 320–1550px, kedua tema; teks versi build
  disamakan): beda hanya di lebar 361 dan 370px (Ringkasan beserta dua dialog
  dan menu akun, Impor: eyebrow tersembunyi dan kontrol Rincian arus) serta 541
  dan 600px (Transaksi: dua tombol toolbar kategori menjadi sama lebar dan
  setinggi 44px). Lebar lain 0 beda. Tangkapan Kelola kategori di 570px: daftar
  nama kategori menjadi satu kolom dan tombol bawah selebar layar.
  *Belum terbukti:* perangkat fisik di 361–370px dan 541–600px; Kelola kategori
  hanya diperiksa lewat satu tangkapan.

- [x] **MW-68 — Selektor rapuh → class**
  `.segmented-control[aria-label="Jenis transaksi"]` (gaya ikut teks label),
  `.pending-banner > span:nth-child(2)`, dan penyembunyian kolom tabel HP lewat
  `th/td:nth-child(2|3|4|5)`. Beri class sendiri di TSX. Menyentuh
  `TransactionModal.tsx`, `TransactionTable.tsx`, `App.tsx`.
  *Selesai:* pilihan jenis memiliki kelas sendiri di
  `src/components/TransactionModal.tsx:451`, teks banner di
  `src/App.tsx:818`, serta header dan sel Dompet/Tanggal/Nominal/Aksi di
  `src/components/TransactionTable.tsx:41` dan `:61`.
  *Tes:* tiga percobaan Chromium gagal pada basis dan lulus pada kandidat:
  ganti nama aksesibel pilihan jenis, sisipkan saudara sebelum isi banner,
  pindahkan kolom dompet ke akhir. Gaya tiap sasaran bertahan. Pada 16/16
  tangkapan viewport, selisih 0 piksel. Tema 23/23, UX 21/21,
  2.051 tes unit di 88 file dan build lulus.
  *Belum terbukti:* kombinasi keadaan lain di perangkat fisik.

- [x] **MW-69 — Inline style → class**
  Pada `f847251` ada 11 atribut `style` di TSX: dua di `GenericImportMapper`,
  satu di `StatementReview`, dua di `SourceDetails`, satu di `WalletEditor`,
  tiga di `TransactionModal` dan dua di `App`. Dua di `src/App.tsx:879`
  mengatur warna dan panjang bilah per kategori secara dinamis.
  `WalletsPage` sudah memakai class jenis dompet; `--wallet-color` sudah hilang.
  F7 mengusulkan butir ini dibuang.
  *Selesai (8 Desember 2026).* Pada `main` ada 13 atribut `style`. Sembilan
  yang tetap nilainya pindah ke `src/styles.css` (blok MW-69 di akhir file):
  - Sel tabel contoh `GenericImportMapper`: dibuang saja, karena
    `.generic-sample-table td` sudah memberi nilai yang sama persis.
  - Pesan galat `GenericImportMapper` → `.notice.generic-import-error`;
    dua kotak `SourceDetails` → `.notice.source-fact` dan
    `.notice.source-override`; fieldset `StatementReview` →
    `fieldset.fieldset-plain`; fieldset `TransactionModal` dan `WalletEditor` →
    `fieldset.fieldset-contents`; tombol Hapus di dialog transaksi →
    `.modal-footer .button.footer-start`.
  - Form transaksi yang disembunyikan saat "Buang isian transaksi?" sudah
    memakai atribut `hidden`; `.modal > form[hidden] { display: none; }`
    menggantikan `style` yang dulu dibutuhkan karena `.modal > form` memberi
    `display: flex`.
  Empat sisanya dihitung dari data dan tetap: bilah anggaran total, titik
  warna kategori dan bilah anggaran per kategori (`src/App.tsx`), serta bilah
  tren bulanan (`MonthlyTrendPanel`).
  *Keputusan agen:* selektor baru majemuk (bobot ≥ 0,2,0 atau 0,1,1) supaya
  tetap mengalahkan aturan dasar seperti `.notice` dan `.modal-footer
  .button`, seperti atribut `style` dulu; tidak ada aturan lain berbobot lebih
  tinggi yang mengatur properti yang sama pada elemen itu.
  *Tes:* `src/inlineStyles.test.ts` (baru) menghitung atribut `style` per
  berkas TSX dan hanya mengizinkan empat yang dinamis; gagal pada basis dan
  lulus sesudahnya. `npm test` 134 berkas / 2601 tes, `npm run build`,
  `npx knip` lulus. Pembanding gaya terhitung (Chromium lokal, build `main` vs
  kandidat, kunci elemen tanpa nama kelas): 98 keadaan (7 lebar 320–1440px,
  kedua tema, empat halaman serta dialog Catat transaksi, ubah transaksi, dan
  tambah dompet) hanya berbeda pada nama kelas baru; pengulangan 30 keadaan
  dialog itu (6 lebar, 19.374 elemen) 0 beda gaya dan posisi.
  *Belum terbukti:* dialog Impor kolom generik dan rincian sumber tidak dibuka
  oleh pembanding (perlu berkas impor); kesetaraannya bertumpu pada aturan CSS
  yang menyalin nilai `style` lama dan tes unit.

- [x] **MW-70 — Hilangkan `!important` pada nominal**
  `.amount-positive/.amount-negative` memakai `!important` (terang & gelap)
  untuk mengalahkan `.amount-cell strong`. Perbaiki lewat urutan/spesifisitas.
  Sisakan hanya di `prefers-reduced-motion`.
  *Keputusan agen (2 Desember 2026):* pemilik meminta butir yang menunggu
  dirinya dikerjakan langsung, jadi MW ini dijadwalkan sekarang. Dipilih
  menaikkan bobot selektor nominal, bukan mengubah aturan tema gelap yang
  dipakai banyak elemen lain: hanya dua aturan yang berubah dan mudah dibatalkan.
  *Selesai:* warna nominal bertanda memakai selektor tabel berbobot (0,3,3) di
  `src/styles.css:807`, di atas `.amount-cell strong` dan `td` versi tema
  gelap (0,3,2). Dua aturan warna lama di `src/styles.css:196` selalu tertimpa
  dan dihapus; berat huruf dan `nowrap` tetap. `!important` kini hanya ada di
  blok `prefers-reduced-motion`.
  *Tes:* `src/styles.test.ts` gagal pada basis (empat baris `!important`) dan
  lulus sesudahnya. Halaman uji sintetis di Chrome headless lokal, tema terang
  dan gelap pada lebar 390 dan 1440: warna, berat huruf dan `white-space`
  sepuluh elemen nominal (tabel riwayat dan tabel impor) sama persis sebelum
  dan sesudah. `tests/theme_browser.py` kini memeriksa warna nominal positif,
  negatif dan transfer di kedua tema. 2.092 tes unit di 90 berkas dan build lulus.
  *Belum terbukti:* tes browser hanya berjalan di CI, belum di mesin lokal.
  Halaman uji lokal meniru markup, bukan aplikasi utuh. Keadaan hover dan
  perangkat fisik tidak diperiksa.

- [x] **MW-71 — Pecah `styles.css` per area**
  Setelah MW-64/65: `base.css`, `layout.css`, `components.css`, halaman
  (ringkasan, transaksi, impor, dompet), `theme.css`; aturan panjang satu baris
  diformat multi-baris. Urutan impor menjaga cascade. Kerjakan paling akhir di
  kelompok fondasi.
  *Selesai (8 Desember 2026).* `src/styles.css` kini hanya komentar kepala
  (breakpoint resmi) dan 11 `@import` ke `src/styles/`: `dasar`, `struktur`,
  `impor-dan-responsif`, `nominal-dan-riwayat`, `tema`, `kategori-dan-arus`,
  `penyempurnaan`, `dompet`, `transaksi`, `impor`, `bersama`. Tiap berkas adalah
  potongan berurutan dari berkas lama, dipotong di komentar bagian yang sudah
  ada, dengan satu baris keterangan di atasnya. Vite menyatukannya kembali saat
  build. Tes yang memeriksa aturan CSS (`styles.test.ts`, `focusRing`,
  `modalSheet`, `themeControls`, `themeSurfaces`, `themeText`) membaca gabungan
  lewat `src/lib/testing/stylesheet.ts`. `docs/PETA_KODE.md` dibuat ulang (sudah
  tidak cocok sejak MW-69).
  *Keputusan agen (mudah dibatalkan: kembalikan satu berkas).* (1) Potongan
  mengikuti urutan sumber, bukan pengelompokan ideal `base/layout/components/
  theme`. Memindah aturan antarbagian mengubah urutan cascade, dan buktinya
  harus dicari per aturan; dengan potongan berurutan, stylesheet hasil build
  identik byte demi byte. Penataan ulang per area bisa menyusul per berkas.
  (2) Aturan satu baris tidak diformat ulang menjadi multi-baris: diff-nya akan
  menyentuh hampir setiap baris dan menghapus riwayat `git blame`; formatnya
  bisa diubah per berkas ketika berkas itu disentuh.
  *Tes:* tes baru di `src/styles.test.ts` (berkas masuk hanya berisi daftar
  impor; setiap berkas di `src/styles/` diimpor tepat sekali; tidak ada impor
  bertingkat) gagal pada basis dan lulus sesudahnya. `npm test` 134 berkas /
  2607 tes, `tsc -b`, `npx knip`, `npm run arsitektur`, `npm run peta-kode --
  --periksa` lulus. CSS dalam `dist/index.html` (dua blok `<style>`, 222 dan
  128.729 karakter) identik dengan build `main` sebelum pemecahan.
  `npm run dev` juga memuat semua aturan (1.057 aturan; warna sidebar dan sudut
  kartu saldo sesuai) di Chromium.
  *Belum terbukti:* dev server di Firefox/WebKit; untuk build, stylesheet yang
  identik tidak bisa menghasilkan tampilan berbeda.

### Polesan yang terlihat

- [x] **MW-72 — Putuskan font: muat Inter atau rapikan berat**
  `font-family: Inter` dideklarasikan tapi font tidak pernah dimuat, jadi yang
  tampil font sistem; berat seperti 550/560/590/620/630/670 dibulatkan beda-beda
  per OS. Pilih: (a) self-host Inter variable (woff2, tetap offline) atau
  (b) pakai 400/500/600/700 saja. *Keputusan agen saat butir ini dijadwalkan.*
  *Keputusan agen:* opsi (b) (keputusan pemilik 2 Desember 2026: dikerjakan
  tanpa menunggu). Alasannya: tanpa berkas font baru, tanpa tambahan ukuran
  `dist/index.html` dan tanpa urusan cache offline, tidak menyentuh data, dan
  mudah dibatalkan dengan me-revert satu commit. `Inter` tetap di urutan
  pertama `font-family` (tanpa `@font-face`): aplikasi tidak memuatnya, tapi
  perangkat yang sudah memasang Inter (termasuk browser CI, banyak Linux)
  memakainya. Versi awal PR membuang `Inter`; di CI seluruh teks pindah ke
  DejaVu Sans yang lebih lebar, halaman 320px memanjang ±139px dan angka
  saldo turun ke bawah navigasi HP (`first-fold-320x568` gagal di Firefox
  dan WebKit). Jadi `Inter` dikembalikan saat tinjauan.
  *Selesai:* semua `font-weight` di `src/styles.css` dibulatkan ke ratusan
  terdekat (tengah ke atas) lalu dibatasi 400–700: 450→500;
  550/560/570/590→600; 620/630/640→600; 650/670/680→700; 720/740/800→700.
  Berat 400/500/600/700 tetap. Tidak ada berat di komponen TSX.
  *Tes:* dua kasus baru di `src/styles.test.ts`: hanya 400/500/600/700 (gagal
  sebelum perubahan, lulus sesudahnya) dan urutan font tetap diawali `Inter`
  tanpa `@font-face`. Tes browser CI `first-fold-320x568` menangkap regresi
  saat `Inter` dibuang.
  2.287 tes unit di 112 berkas dan build produksi lulus. Tes browser tidak
  dijalankan lokal (Playwright tidak terpasang); CI yang menjalankannya.
  *Belum terbukti:* tampilan di perangkat fisik. Di Windows (Segoe UI tanpa
  berat 500) teks yang dulu 620–640 bisa tampak lebih tipis karena sebelumnya
  dibulatkan ke tebal; di Mac/HP pergeserannya kecil. Perangkat yang memasang
  Inter (font variabel) sekarang menampilkan berat bulat, jadi sedikit lebih
  tebal/tipis dari sebelumnya. Tangkapan
  `tests/visual_browser.py` tidak dibandingkan.

- [x] **MW-73 — Warna semantik badge & ikon di tema terang**
  Sebelum MW-73, lima jenis transaksi memakai warna teks `#52634f` yang sama
  pada badge dan ikon di tema terang. Warna semantik di tema terang perlu
  mencapai rasio kontras minimal 4,5:1 terhadap latar masing-masing.
  *Selesai:* lima jenis transaksi memakai warna teks tersendiri pada badge,
  ikon riwayat dan ikon Ringkasan (`src/styles.css:850`). Warna ikon rekening
  tetap mengikuti jenis dompet. Latar dan warna pada tema gelap dipertahankan.
  *Tes:* kasus tema terang di `tests/theme_browser.py` awalnya gagal karena
  kelima warna teks sama. Sesudah perubahan, rasio kontras terendah dari
  badge dan ikon terhadap latarnya 6,62:1. Dari 16 tangkapan produksi,
  8/8 gelap identik. Pada 3/8 tangkapan terang, 710 piksel berubah di dalam
  batas ikon dan badge transaksi. Semua piksel di luarnya identik. Tema
  23/23, UX 21/21, 2.051 tes unit di 88 berkas dan build produksi lulus.
  *Belum terbukti:* keterbedaan warna pada perangkat fisik dan dengan gangguan
  penglihatan warna. Label jenis transaksi tetap tersedia.

- [x] **MW-74 — Satukan warna teks tema terang**
  ±20 hijau tua yang hampir sama untuk judul/nilai (`#203c2f`, `#2e4534`,
  `#334b38`, `#3a5138`, `#41543f`, `#43563f`, `#48613c`, `#4a5d43`, `#4c6540`…).
  Ringkas jadi `--text` dan `--text-strong`. Ada pergeseran warna kecil.
  *Selesai (8 Desember 2026).* Ke-17 cadangan warna `var(--text-emphasis, #…)`
  kini memakai dua token. Tema gelap tidak berubah karena di sana
  `--text-emphasis` sudah diisi `--text`.
  - `--text` (#263c33, sudah ada) untuk lima yang paling gelap (kontras ≥ 8,7:1
    di putih): judul halaman, angka kartu statistik, judul bagian, saldo kartu
    dompet, tombol rincian nominal.
  - `--text-accent` (#4c6540, baru) untuk dua belas hijau zaitun 5,4–8,2:1: judul
    dialog, nama dan nominal dompet, judul transaksi, nilai kategori, `strong` di
    breadcrumb/cakupan tinjauan/ringkasan massal, judul impor dan keadaan
    kosong.
  *Keputusan agen (mudah dibatalkan: ganti nilai token):* nama token kedua
  `--text-accent`, bukan `--text-strong`, karena warnanya lebih terang dari
  `--text`; "strong" akan menyiratkan sebaliknya. Kontras #4c6540: 6,48:1 di
  putih, 6,07:1 di kanvas #f7f8f3, 5,74:1 di #eef3e8. Lima warna yang tadinya
  lebih gelap (#35572b, #41543f, #43563f, #4a5d43, #48613c; 6,9–8,2:1) jadi
  sedikit lebih terang; lima yang lebih terang (#4f6b3d, #526b3b, #536448,
  #566449, #5c7051; 5,4–6,4:1) jadi sedikit lebih gelap. Semuanya di atas
  4,5:1.
  *Tes:* tes baru di `src/styles.test.ts` menolak cadangan heksadesimal untuk
  `--text-emphasis`; gagal pada basis (17 warna) dan lulus sesudahnya. `npm
  test` dan `npm run build` lulus. Pembanding gaya terhitung (Chromium lokal,
  build `main` vs kandidat, 4 halaman + dua dialog + menu akun di 390 dan
  1440px, kedua tema): yang berubah hanya warna teks (dan warna turunan
  `currentColor`) pada 260 elemen, semuanya di tema terang: judul halaman,
  angka statistik, saldo kartu dompet, tombol rincian nominal → #263c33;
  judul dialog, nama dan nominal dompet, judul transaksi, nilai kategori,
  `strong` breadcrumb dan judul keadaan kosong → #4c6540. Tema gelap 0 beda.
  *Belum terbukti:* elemen di halaman impor saat meninjau file dan Kelola
  kategori tidak ada di sampel; perangkat fisik.

- [x] **MW-75 — State hover/aktif tombol**
  *Selesai:* aturan tombol, ikon, tautan dan navigasi dari `00f1931` ada di
  `src/styles.css:1468–1474,1481–1484` pada `f847251`.
  *Tes:* Chromium 154, profil baru, situs publik `f847251`, tema terang
  1440×900. Keenam kontrol merespons hover: secondary, ghost, danger, ikon,
  tautan dan navigasi. Empat tombol meredup saat ditekan; transisi warna
  navigasi berlangsung 0,16 detik.
  *Belum terbukti:* sentuhan fisik dan pemeriksaan hover khusus Firefox/Safari.

- [x] **MW-76 — Cincin fokus seragam**
  Campuran 3px/offset 3px, 2px/offset 2px, 2px/offset −2px, dan
  `:focus-within` di pemilih tema. Satu gaya lewat token `--focus`.
  *Selesai:* satu aturan dasar di `src/styles.css` untuk tombol, isian,
  pilihan, tautan, `summary` dan baris status riwayat: garis
  `--focus-width` (2px) berwarna `--focus` dengan jarak `--focus-offset`
  (2px). Sepuluh aturan per komponen yang mengulang lebar dan jaraknya
  dihapus, begitu juga tiga aturan warna per tema. Permukaan gelap mengganti warnanya lewat token yang sama:
  `.sidebar` dan `.balance-card` memakai `--lime`, pemberitahuan galat
  memakai `#ffd0c2`. Pemilih tema memakai `:has(select:focus-visible)`,
  jadi cincinnya muncul saat dicapai dengan papan ketik dan tidak lagi saat
  diklik.
  *Keputusan agen:* 2px/2px, bukan 3px/3px. Ukuran ini sudah dipakai kontrol
  di tempat rapat (baris riwayat, nominal, kartu dompet), dan cincin yang
  lebih kecil tidak menimpa tetangganya. Dua pengecualian tetap, keduanya
  lewat `--focus-offset-inset`: tombol menu akun (cincin di dalam supaya
  tidak terpotong tepi panel) dan kotak hari kalender pengeluaran (warna
  `--text`, sama dengan tanda hari terpilih, karena hijau `--focus` tidak
  terbaca di atas kotak hijau).
  *Tes:* `src/lib/focusRing.test.ts` gagal 4/4 sebelum perubahan dan lulus
  sesudahnya: aturan fokus tidak boleh berisi lebar, jarak atau warna tetap,
  dan `:focus-within` tidak boleh menggambar garis. Kasus papan ketik di
  `tests/theme_browser.py` kini memeriksa cincin 2px/2px pada pemilih tema;
  skrip itu hanya jalan di CI. 2.097 tes unit di 91 berkas dan build produksi
  lulus.
  *Belum terbukti:* tampilan cincin belum dilihat di browser mana pun pada
  mesin ini. Warna cincin tidak diubah kecuali satu: di tema gelap kotak hari
  kalender pengeluaran dulu ikut aturan warna tema (`--focus`, hijau muda) dan
  kini memakai `--text` seperti di tema terang (temuan tinjauan; terbacanya di
  atas kotak hijau tema gelap belum dilihat). Cincin tombol dan isian umum
  menyusut dari 3px/3px ke 2px/2px; keterlihatannya belum dicek pada
  perangkat fisik atau dengan pembesaran layar. Di browser tanpa `:has()`
  cincin pemilih tema jatuh ke `select`-nya (lewat `@supports`); jalur itu
  tidak diuji, dan di HP `select` itu tembus pandang.

- [x] **MW-77 — Target sentuh ≥ 44px di HP**
  `.button.small` 32px, `.icon-button` 34px, `.modal-close` 30px, tombol baris
  27px (desktop) / 40×35px (HP), tab 36px, pemilih tema 38–40px, checkbox 15px.
  Naikkan area sentuh di ≤760px tanpa membesarkan ikon.

- [x] **MW-78 — Angka tabular di semua nominal**
  `tabular-nums` baru ada di `.stat-value`, `.cashflow-table td`,
  `.amount-detail dd`. Tambahkan ke `.wallet-amount`, `.amount-cell`,
  `.balance-number`, `.wallet-card-balance`, `.category-value`,
  `.cashflow-equation dd` supaya digit sejajar antarbaris.

- [x] **MW-79 — Sidebar di layar pendek + `100dvh`**
  `.sidebar` `position: fixed` tanpa `overflow-y`: di jendela pendek tombol
  cadangan di bawah terpotong dan tidak bisa digulir. `.app-shell` memakai
  `100vh` (melompat di browser HP); ganti `100dvh` dengan fallback.

- [x] **MW-80 — Irama jarak**
  Padding/gap ganjil (17, 19, 21, 23, 27px) antar kartu dan panel. Rapikan ke
  kelipatan 4px lewat token jarak. Mengubah tata letak beberapa piksel; kerjakan
  per halaman dan cek tangkapan layar.
  *Selesai (8 Desember 2026).* 59 nilai `padding`/`margin`/`gap` ganjil ≥ 17px
  dibulatkan ke kelipatan 4 terdekat: 17 → 16, 19/21 → 20, 23/25 → 24,
  27/29 → 28, 31 → 32, 37 → 36, 49 → 48px. Ruang bawah konten HP untuk
  navigasi bawah 105 → 104px. Nilai di bawah 16px dan nilai negatif tidak
  disentuh.
  *Keputusan agen (mudah dibatalkan):* (1) Tanpa token jarak baru. Skalanya
  cukup "kelipatan 4" dan dijaga tes; menulis setiap jarak lewat token akan
  mengganti ratusan deklarasi tanpa mengubah tampilan. `--block-gap` yang
  sudah ada tetap untuk jarak antarblok. (2) 18px (44 kali), 22px (17), 26, 30,
  38 dan 42px dibiarkan: genap, dan membulatkannya menggeser 2px ke salah satu
  arah, jadi lebih baik diputuskan per komponen bila ada cacat yang terlihat.
  *Tes:* tes baru di `src/styles.test.ts` menolak jarak ganjil ≥ 16px; gagal
  pada basis (11 nilai) dan lulus sesudahnya. Pembanding gaya terhitung
  (Chromium lokal, build `main` vs kandidat): 88 keadaan (8 lebar 320–1440px,
  kedua tema, empat halaman serta dialog Catat transaksi dan tambah dompet),
  44.380 elemen. Properti yang berubah hanya padding, margin, gap, dan turunan
  geometrinya (lebar, tinggi, posisi, `transform-origin`, kolom grid); tidak ada
  warna, huruf, atau garis tepi. Nilai yang bergeser persis pemetaan di atas
  (19→20, 27→28, 21→20, 25→24, 17→16, 49→48, 37→36, 31→32, 105→104px);
  satu-satunya nilai lain adalah `margin-top: auto` `.sidebar-bottom` yang
  bertambah 4px karena mengisi ruang sisa.
  *Belum terbukti:* tidak ada tangkapan layar per halaman yang ditinjau mata di
  luar laporan visual CI; perangkat fisik.

- [x] **MW-81 — Modal di HP** *(opsional, menunggu pemilik)*
  Animasi buka 0,08–0,1 detik nyaris tak terasa; di ≤600px modal tetap kotak
  tengah. Opsi: lembar bawah (bottom sheet) dengan footer menempel, animasi
  ±0,18 detik, tetap hormati `prefers-reduced-motion`.
  *Selesai:* satu blok `@media (max-width: 600px)` di `src/styles.css`.
  Modal menempel di tepi bawah selebar layar, sudut atas membulat 21px dan
  sudut bawah siku, tinggi maksimal `100dvh − 12px` (dengan cadangan `100vh`).
  Lembar naik dari bawah dalam 0,18 detik (`sheet-in`) dan latar meredup
  dalam 0,18 detik. Footer tetap terlihat karena hanya `.modal-body` yang
  menggulir. Di bawah footer ada `padding-bottom: env(safe-area-inset-bottom)`
  untuk garis gestur iPhone; karena `index.html` belum memakai
  `viewport-fit=cover`, nilainya kini 0 dan peramban sendiri yang menjaga
  tepi bawah (sama seperti `.mobile-nav`). Aturan `prefers-reduced-motion` yang sudah ada tetap
  mematikan kedua animasi. Lebar 601px ke atas tidak berubah.
  *Keputusan agen:* keputusan pemilik 2 Desember 2026 meminta MW yang menunggu
  pemilik dikerjakan langsung. Saya memilih lembar bawah, satu-satunya opsi di
  entri ini. Perubahannya hanya CSS, tidak menyentuh data, dan bisa dibatalkan
  dengan menghapus satu blok.
  *Tes:* `src/lib/modalSheet.test.ts` gagal 3/4 sebelum perubahan dan lulus
  4/4 sesudahnya. Tes ini memeriksa posisi bawah selebar layar, sudut bawah
  siku, footer menempel dengan ruang aman, durasi 0,16–0,22 detik dengan
  `translateY(100%)`, dan mati-animasi untuk gerak dikurangi.
  `check_mobile` di `tests/browser_smoke.py` (390×844) kini memeriksa bahwa
  dialog Catat transaksi selebar layar, menempel di tepi bawah, dan tombol
  Simpan transaksi masih di dalam layar. Skrip itu hanya jalan di CI. Kasus
  320/390 terang dan gelap di `tests/theme_browser.py` tetap memeriksa
  kontras dan luapan horizontal di dalam modal. 2.291 tes unit di 113 berkas
  dan build produksi lulus. Tinjauan independen menjalankan ulang `npm test`
  (2.291 tes, 113 berkas) dan `npm run build`, keduanya lulus.
  *Belum terbukti:* tampilan dan rasa animasi belum dilihat di browser mana
  pun pada mesin ini atau di HP fisik. Ruang aman iPhone dan perilaku saat
  papan ketik layar terbuka belum dicoba. Modal yang menaruh tombol di luar
  `.modal-footer` atau di dalam `.modal-body` ikut menggulir bersama isinya.

- [x] **MW-82 — Cetak & kontras tinggi** *(opsional)*
  Belum ada `@media print` (sidebar/nav ikut tercetak, tabel terpotong) dan
  belum ada penyesuaian `forced-colors`/`prefers-contrast` (badge dan cincin
  fokus bergantung warna latar).
  *Selesai (8 Desember 2026).* Tiga blok baru di akhir `src/styles.css`.
  (1) `@media print`: sidebar, navigasi bawah, alat topbar, toast, tombol aksi
  halaman/baris, paginasi, pengingat cadangan, catatan bawah, bilah filter, dan
  geser jenis disembunyikan; konten utama selebar kertas tanpa padding; tabel
  tidak lagi digulung (`overflow: visible`, `min-width: 0`) dan baris/kartu tidak
  terbelah antarhalaman; kartu saldo dicetak tanpa latar dengan garis tepi.
  `useTheme` memasang tema terang saat `beforeprint` dan mengembalikan pilihan
  pengguna saat `afterprint`, karena latar gelap tidak tercetak dan teks terang
  hilang di kertas. (2) `@media (forced-colors: active)`: badge, penanda simpan,
  hitungan navigasi, dan titik status mendapat garis tepi; item navigasi, tab,
  segmen, pintasan tanggal, dan hari pengeluaran yang aktif mendapat
  `outline: 2px solid Highlight` (sebelumnya hanya dibedakan warna latar, yang
  dihapus mode warna paksa); titik/batang kategori dan batang tren memakai
  `forced-color-adjust: none` agar warna datanya tetap terbaca. (3)
  `@media (prefers-contrast: more)`: `--text-muted` disamakan dengan `--text`
  pada kedua tema.
  *Keputusan agen (mudah dibatalkan: hapus tiga blok dan efek `beforeprint`).*
  Cetak selalu memakai tema terang, apa pun pilihan tema pengguna.
  *Tes:* `tests/theme_browser.py` mendapat kasus
  `print-forced-colors-and-more-contrast` (tema gelap, 1440px): `beforeprint`
  mengganti ke terang, media cetak menyembunyikan sidebar dan alat lain serta
  konten utama selebar halaman, `afterprint` kembali gelap, lalu warna paksa
  (garis tepi item aktif) dan kontras lebih (teks redup = teks) diperiksa bila
  peramban mendukung emulasinya; data tersimpan tidak berubah. Suite tema lokal
  (Chromium, build produksi) 24/24 lulus. Bukti manual: PDF dari `main` memuat
  sidebar, teks terang, dan tabel terpotong; PDF kandidat bersih dan terang.
  Tangkapan `forced-colors` Chromium memperlihatkan garis tepi pada item navigasi
  dan tab aktif.
  *Belum terbukti:* cetak dan warna paksa di Firefox/WebKit dan di Windows High
  Contrast sungguhan (hanya emulasi Chromium); hasil cetak di printer fisik.

Prioritas D6 mengikuti bagian F7 dan gelombang 3 di akhir berkas.

## D7. Pembaca Ziraat (10 November 2026)

Dari uji baca mutasi Ziraat satu tahun milik pemilik (dibaca di memori dan di
profil browser sementara; file, nama, nomor rekening, dan nominalnya tidak
disalin ke repo). File terbaca tanpa galat dan saldo akhirnya cocok dengan
statement. Yang belum otomatis mengelompok pada beberapa pola keterangan bank.

- [x] **MW-83 — Kenali tarik tunai ATM bank lain/QR dan biaya ATM**
  Tiga pola belum dikenali, jadi barisnya masuk "Perlu dirapikan" dan salah
  kelompok di Rincian arus rekening:
  - `YURTİÇİ ATM P.Ç.` (tarik tunai di ATM bank lain; pasangan `P.Y.` yang
    sudah dikenali) dan `ATM QR ILE PARA ÇEKME` (tarik tunai tanpa kartu).
    Sekarang mengikuti kebijakan ATM yang sudah disetujui: debit → pengeluaran
    **Tarik tunai**; arah berlawanan atau keterangan pembatalan tetap ditinjau.
  - Baris komisi dan BSMV ATM bank lain yang dicatat bank terpisah
    (`… P.Ç. BSMV`, `… P.Y. BSMV`, dan baris `KOMİSYON: x,xx`). Baris komisi
    memakai keterangan yang sama dengan pokoknya, jadi dibedakan dari nominal:
    angka `KOMİSYON:` adalah total komisi **termasuk** BSMV, sehingga debit
    yang tidak melebihi angka itu adalah biayanya. Sekarang → pengeluaran
    **Biaya bank** (jenis operasi baru `atm-fee`, label "Biaya ATM").
  - `İşlem Toplam Masrafı` → **Biaya bank**.

  Enam aturan bawaan baru (`bank-v6-…`) dan penanda paket kata kunci naik 5 → 6.
  Upgrade tetap aditif: aturan pribadi, aturan yang dihapus, dan kategori
  nonaktif tidak disentuh; profil v5 hanya menerima enam aturan baru. Catatan
  lama tidak diubah saat aplikasi dibuka; pakai **Transaksi → Isi kategori
  otomatis**. Impor CSV/Excel umum tidak berubah.
  *Konsekuensi:* cadangan lengkap yang dibuat versi ini memuat penanda paket 6
  dan ditolak versi aplikasi yang lebih lama (sama seperti kenaikan sebelumnya).
  *File:* `src/lib/bankDescription.ts`, `categoryBankMappings.ts`,
  `bankAutoMappings.ts`, `categorization.ts`, `categorySettings.ts`,
  `categorySettingsUpgrade.ts`, `cashflowReport.ts`, `useCategorySettings.tsx`,
  `CategoryManager.tsx`, tes unit terkait, `tests/*_browser.py`, `README.md`.
  *Hasil pada file uji (952 baris):* kategori terisi otomatis 918 → 941, jenis
  perlu dicek 9 → 4, perlu dirapikan 34 → 11.

Sisa dari uji yang sama. Pemilik menyerahkan keputusannya ke pelaksana
(10 November 2026); tiap MW satu commit.

- [x] **MW-84 — Tagihan utilitas masuk kategori Tagihan**
  Pembayaran tagihan gas dan listrik lewat bank (`ESGAZ/Abone No …`,
  `OSMANGAZİ Sözleşme No …`) tercatat sebagai pengeluaran tanpa kategori.
  Keputusan: kategori **Tagihan** (sudah ada di bawaan). Dua aturan literal
  bawaan, nama publik saja: `ESGAZ` dan `OSMANGAZİ SÖZLEŞME NO` (frasa lengkap,
  karena "Osmangazi" sendiri juga nama kampus dan daerah). Penanda paket kata
  kunci naik 6 → 7; upgrade tetap aditif seperti MW-83.
  *File:* `categoryBankMappings.ts`, `bankAutoMappings.ts`,
  `categorySettings.ts`, `categorySettingsUpgrade.ts`, tes unit terkait,
  `tests/*_browser.py`.

- [x] **MW-85 — Refund pembelian kartu menjadi Pengembalian dana**
  Kredit `SATIŞ IADE` / `SATIŞ YD IADE` (merchant mengembalikan pembelian
  kartu; YD = merchant luar negeri) tetap "Perlu dicek". Keputusan: ikuti
  preseden refund ATM, yaitu pemasukan kategori **Pengembalian dana**, bukan
  penghasilan baru. Hanya berlaku bila frasa itu muncul bersama nomor kartu
  (`KARTNO`) dan nominalnya kredit; debit, pembatalan (`IPTAL`, `REVERSAL`),
  atau keterangan pembelian tetap ditinjau, dan `IADE` lain tetap belum
  dipastikan. Nama merchant boleh memuat kata apa pun. Aturan merchant bawaan
  (mis. tiket kereta → Transportasi) mengalah pada kategori refund; aturan
  pribadi tetap berlaku dan menjadi saran bila berbeda. Dua aturan bawaan
  ditambahkan ke paket v7 dari MW-84 (dirilis bersamaan, jadi penanda tidak
  naik lagi). Catatan lama: **Transaksi → Isi kategori otomatis**.
  *File:* `bankDescription.ts`, `categorization.ts`, `categoryBankMappings.ts`,
  `CategoryAutomation.tsx`, tes unit terkait, `tests/*_browser.py`, `README.md`.

- [x] **MW-86 — Pokok transfer yang keterangannya terpotong bank**
  Bila nama pengirim/penerima panjang, bank memotong keterangan sebelum
  `Ziraat Mobil Havale`, sehingga pokok transfer terbaca sebagai debit tak
  dikenal dan dihitung sebagai pengeluaran. Panjang potongannya tidak tetap,
  jadi sisa teks tidak bisa diandalkan. Keputusan: pakai bukti dari bank
  sendiri. Baris biaya transfer (`… Havale Komisyonu/BSMV Tahsilatı`) memakai
  nomor fiş dan tanggal yang sama dengan pokoknya; bila pada fiş dan tanggal
  itu tepat satu baris lain, baris itu debit, dan keterangannya tidak dikenali,
  ia dicatat sebagai **perpindahan dana**. Pratinjau impor menampilkan
  alasannya dan jenisnya tetap bisa diubah. Tanpa baris biaya, lebih dari satu
  kandidat, kredit, atau baris yang sudah "Perlu dicek" tidak disentuh.
  Batasan: hanya berlaku saat impor; di Rincian arus baris ini masuk "Mutasi
  lain" (sama seperti perpindahan dana lain yang keterangannya tak dikenali)
  dan kategorinya dibiarkan kosong karena perpindahan dana tidak wajib
  berkategori.
  *File:* `importer.ts`, `RecoveryImportView.tsx`, tes unit baru,
  `tests/bank_auto_browser.py`, `README.md`.
  *Hasil pada file uji (952 baris) setelah MW-84–86:* kategori terisi otomatis
  941 → 951 dan tidak ada lagi yang perlu dirapikan (11 → 0).

Dicatat dari uji yang sama, **belum dikerjakan**:

- Pembayaran tagihan lewat `Havale` tercatat sebagai perpindahan dana, sesuai
  kebijakan transfer sekarang; mengubahnya menjadi pengeluaran tetap manual.

## E. Butuh bahan dari kamu dulu (jangan dimulai tanpa ini)

- [ ] **MW-19 — Pembaca mutasi bank lain** (satu bank = satu MW).
  Butuh contoh file mutasi asli yang angkanya sudah disamarkan.

- [x] **MW-19a — Bank Jago (PDF riwayat transaksi)** (12 November 2026)
  Pemilik memberi PDF "Pocket Transactions History" satu Kantong (98 transaksi,
  2022–2026) dan meminta pembacaannya otomatis seperti Ziraat. File asli hanya
  dibaca di memori dan profil sementara; isinya tidak disalin ke repo, tes
  memakai PDF sintetis dengan tata letak yang sama.
  - Pembaca teks PDF kecil tanpa dependency baru (`pdfText.ts`, memakai `fflate`
    yang sudah ada): objek dicari tanpa xref, object stream dibuka, FlateDecode
    dibatasi 48 MiB hasil buka, teks dipetakan lewat ToUnicode. PDF terenkripsi,
    kompresi lain, atau huruf tanpa peta teks ditolak. Producer Jago tidak
    memetakan glyph ligatur `ft`/`fh` huruf TT Commons; dua glyph itu dipetakan
    khusus untuk keluarga huruf tersebut (dicek terhadap halaman cetak), glyph
    lain tetap terlihat sebagai karakter tak dikenal.
  - Pembaca tabel Jago (`jagoStatement.ts`): kolom dicari dari judulnya per
    halaman, baris dikelompokkan dari tanggal, nama/ID yang terbungkus disambung,
    jumlah dan saldo dibedakan dari tandanya, mata uang dicocokkan dengan dompet.
    Rantai saldo antarbaris wajib cocok (urutan lama→baru atau sebaliknya).
  - Fakta disimpan sebagai `generic-v1` (`generic:` + 16 hex) sehingga format
    cadangan dan codec tidak berubah.
  - Jenis (keputusan pemilik, 13 Nov 2026): uang dari dan ke orang lain →
    pemasukan dan pengeluaran. Pindah Kantong, transfer dari atau ke rekening
    milik sendiri, dan isi saldo e-wallet → perpindahan (hanya saldo, tidak
    dihitung). Rekening milik sendiri dikenali dari nama pemilik di bagian atas
    PDF yang tercetak di rekening lawan, termasuk nama yang disamarkan (3 huruf
    terlihat berurutan cocok dengan nama pemilik). Nomor rekening saja tidak
    cukup. Shopee dan ShopeePay selalu mengikuti arah uang (keluar =
    pengeluaran, masuk = pemasukan), karena mutasinya tidak bisa diekspor
    (keputusan 13 Nov 2026). Kategori dari kata bank: GO-FOOD → Makan & minum;
    POS masuk dengan ID+nominal sama → Pengembalian dana; Bonus → Cashback.
  - Tab **Bank Jago PDF · otomatis** di halaman Impor (dompet IDR; dompet bernama
    "jago" dipilih lebih dulu).
  *Hasil pada file pemilik:* 98 dari 98 baris terbaca, saldo akhir sama dengan
  PDF; 17 pemasukan (Rp19,97 juta) dan 31 pengeluaran (Rp19,09 juta); 50
  perpindahan (hanya saldo); impor ulang → 98 duplikat. Termasuk di pemasukan:
  Rp4,49 juta dari ShopeePay pemilik (2026) dan Rp0,73 juta dari ShopeePay-Seabank
  (2022), karena ShopeePay tidak bisa diekspor. Termasuk di pengeluaran: Rp14,69
  juta ke Shopee (Jun dan Agt 2022, termasuk Rp13,80 juta untuk laptop) dan
  Rp0,70 juta ke Mandiri dengan nama `ZXXXXXXXXXXX3`. Tokopedia Rp0,69 juta
  menjadi pemasukan.
  *Batasan:* hanya tata letak PDF Jago ini (bahasa Indonesia, IDR). Kantong
  lain diimpor per file. Rekening milik sendiri dikenali dari PDF itu saja; dua
  file dari dua rekening sendiri mencatat perpindahannya sebagai perpindahan di
  kedua dompet, bukan pemasukan atau pengeluaran.
  Pembelian reksa dana lewat Bibit tetap pengeluaran tanpa kategori.
  - **Kategori umum untuk baris tanpa kata kunci** (keputusan pemilik, 14 Nov
    2026, setelah pratinjau file pemilik menyisakan 36 baris perlu dirapikan):
    uang masuk dari pihak lain (termasuk ShopeePay dan Tokopedia) → **Pemasukan**;
    uang keluar ke Shopee/ShopeePay → **Belanja**; pembelian reksa dana (Bibit)
    → **Investasi**; uang keluar lain → **Lainnya**. Ini cadangan saja: aturan
    kata kunci (bawaan dan pribadi) didahulukan, alasannya tampil di baris
    pratinjau, dan kategorinya tetap bisa diubah. Hanya berlaku saat impor PDF
    Jago; catatan yang sudah tersimpan tidak diubah. "Investasi" tidak ditambahkan
    ke daftar kategori bawaan (penanda paket kata kunci tetap 7); ia muncul di
    pilihan begitu dipakai. Menggantikan batasan Bibit di atas.
    *Belum dibuktikan pada file pemilik* (file asli tidak ada di sesi ini); pada
    PDF sintetis pratinjau menunjukkan 0 perlu dirapikan.
    *File:* `jagoStatement.ts`, `importer.ts` (field pratinjau
    `fallbackCategory`), `RecoveryImportView.tsx`, `jagoStatement.test.ts`,
    `tests/jago_browser.py`, `README.md`.
  *File:* `src/lib/pdfText.ts`, `src/lib/jagoStatement.ts`,
  `src/lib/testing/syntheticPdf.ts`, tes unit, `genericImport.ts` (ekspor
  fungsi fingerprint), `RecoveryImportView.tsx`, `tests/jago_browser.py`,
  `.github/workflows/ci.yml`, `README.md`, `STATUS.md`.
- [ ] **MW-20 — Impor PDF/XLS lama.** Ini makro; pecah dulu setelah ada contoh file.

## F. Tinjauan menyeluruh (18 November 2026) — daftar saja, belum dikerjakan

Dicek pada commit `67efddf` (main). Baseline yang dijalankan saat tinjauan:
`npm test` 65 file / 1.807 tes lulus; `npm run build` lulus (satu `index.html`;
vite melaporkan 893,64 kB, gzip 259,05 kB).

**Cara tinjauan:** empat peninjau (keamanan data, pemakaian langsung di browser,
produk, kode/CI). Setiap temuan lalu diperiksa ulang oleh peninjau kedua yang
berusaha membantahnya dengan membaca kode dan mengulang reproduksi. Di bawah,
"pemeriksa" berarti peninjau kedua itu dan "peninjau pertama" berarti peninjau
asal temuan. Dari 51
temuan: 41 terkonfirmasi, 10 benar sebagian, 0 terbantah. Yang benar sebagian
ditandai *(sebagian)* dan disebut bagian mana yang belum terbukti.

Peninjau kedua juga menambahkan 10 temuan sendiri yang tidak diperiksa ulang
oleh pihak lain. Yang hanya bersumber dari situ: MW-90, MW-92, MW-98, MW-125,
bagian nama kolom di MW-121, angka codec di MW-109, dan proteksi branch di F2.

**Batas tinjauan** (berlaku untuk semua angka di bagian ini):

- Hanya Chromium headless (Playwright Node) terhadap `npm run preview`, dengan
  data sintetis. Firefox, WebKit, Safari, iPhone/Android fisik, aplikasi Layar
  Utama, dan pembaca layar tidak diuji.
- `tests/*_browser.py` tidak dijalankan di sesi tinjauan (Python Playwright
  tidak terpasang di sana); angka CI diambil dari riwayat GitHub Actions.
- "CPU 4×" berarti perlambatan CPU di Chrome, bukan HP sungguhan.
- Baris impor dibuat dari file CSV lewat **CSV / Excel umum** (file Excel umum
  tidak diuji), bukan pembaca Jago atau Ziraat; biaya per baris pada file asli
  bisa berbeda.
- Sebagian angka diukur di Node terhadap pustaka aplikasi, bukan di tab
  browser: pemeriksaan MW-90, waktu pembaca file di MW-106, dan biaya pustaka di
  MW-111. Semua waktu berasal dari CPU kontainer tinjauan.
- Situs terbit (GitHub Pages) tidak dibuka: header cache dan `BUILD_INFO.json`
  yang terbit tidak diperiksa (berlaku untuk MW-103 dan MW-114).
- Audit tema gelap hanya mencakup 4 halaman dan 5 dialog dengan data contoh.
- Tidak diuji: apakah menghapus baris bank melegakan ruang saat kuota penuh.
- Usul perbaikan belum dibuat, kecuali disebut "prototipe".

**Aturan bagian ini:** satu MW per PR; sub-huruf (a, b, c) juga PR terpisah,
kecuali entrinya menyebut lain. Tiap sub-huruf punya kotak centang sendiri;
kotak MW induk dicentang setelah semua sub-hurufnya selesai atau dibatalkan
pemilik. Ukuran: **S** kurang dari ±1 jam, **M** satu sesi, **L** beberapa
sesi. **Butuh keputusan** berarti ada pilihan yang harus diambil dulu. Sejak 18
November 2026 agen boleh mengambilnya sendiri bila mudah dibatalkan, dan
mencatatnya di entri; selain itu menunggu pemilik. Kolom "Siapa" di tabel
keputusan menyebut yang mana.

Banner dan pengingat baru (MW-96, MW-103, MW-129c, MW-130b, dan teks tambahan
MW-100a) mengikuti MW-22 dan MW-47: tidak menumpuk kotak di atas halaman. Bila
lebih dari satu berlaku, hanya satu yang tampil dan sisanya menunggu.

### F1. Bug dan pesan yang salah

- [x] **MW-87 — Transaksi manual dan "Cek saldo" bisa dihapus lagi** (S)
  Transaksi manual (pengeluaran maupun penyesuaian "Cek saldo") yang dibuat
  **setelah** catatan mempunyai metadata sumber tidak bisa dihapus: toast merah
  "Metadata sumber tidak valid: Entry creation origin tidak ditemukan.", baris
  tetap ada, penyimpanan tidak berubah, sama setelah muat ulang (desktop dan
  HP). Transaksi manual yang dibuat sebelum ada metadata masih bisa dihapus, dan
  mengubah transaksi tetap bisa. Pemicu yang direproduksi: satu transfer manual
  lebih dulu. Impor mutasi dan arsip dompet melewati jalur kode yang sama tetapi
  tidak diulang.
  *Penyebab:* `deleteSourcedEntry` (`src/lib/sourceCommands.ts:139-148`)
  membuang baris `creationOrigins` dan `overrides` hanya di dalam cabang
  `if (link && metadata)`. Untuk entri tanpa tautan bank baris asalnya
  tertinggal, lalu ditolak validator (`src/lib/sourceModel.ts:427`).
  *Perbaikan:* buang baris `creationOrigins` dan `overrides` milik entri yang
  dihapus walau tanpa tautan bank. Fakta bank, tautan, dan disposisi tidak
  disentuh.
  *File:* `src/lib/sourceCommands.ts`, tes unit (pengeluaran manual dan
  penyesuaian pada dokumen yang sudah punya metadata), `tests/source_browser.py`
  atau `tests/browser_smoke.py` (transfer → pengeluaran manual → hapus → baris
  hilang dan tetap hilang setelah muat ulang).
  *Selesai 18 Nov 2026:* baris `creationOrigins` dan `overrides` milik entri
  dibuang di luar cabang tautan bank. Tes unit baru `src/lib/manualDelete.test.ts`
  (3 tes) dan skenario `manual-delete-after-metadata` di `tests/source_browser.py`
  (transfer → pengeluaran → Cek saldo → hapus keduanya, dengan muat ulang);
  keduanya gagal tanpa perbaikan dengan pesan yang dilaporkan. Tes browser hanya
  dijalankan di Chromium (desktop dan emulasi HP). Belum terbukti: pemicu lewat
  impor mutasi dan arsip dompet tidak diulang di browser.

- [x] **MW-88 — Pesan berbahasa Indonesia untuk file cadangan yang salah atau rusak** (S)
  Memilih file yang bukan cadangan di **Pulihkan cadangan** menampilkan pesan
  parser mentah berbahasa Inggris; cadangan yang terpotong menampilkan
  "Unterminated string in JSON at position 900 (line 1 column 901)"; JSON lain
  menampilkan teks validator internal. Tidak ada yang ditimpa.
  `src/App.tsx:630` meneruskan `err.message` apa adanya.
  - [x] **a.** Tangkap `SyntaxError` (`JSON.parse` di `parseRestoreFile`,
    `src/lib/fullBackup.ts:35`) dan JSON sah yang bukan cadangan Uangku, lalu
    tampilkan "File ini bukan cadangan Uangku yang bisa dibaca. Pilih file
    `uangku-lengkap-….json` atau `uangku-cadangan-….json`."; rincian teknis
    tetap tersedia di baris yang bisa dibuka. Petakan juga pesan parser mentah
    dari **Cadangkan semuanya** saat jurnal pemulihan rusak (lihat MW-104).
    Tambah kasusnya ke tes browser.
    *Selesai 19 Nov 2026:* file yang ditolak di **Pulihkan cadangan** kini
    menampilkan "File ini bukan cadangan Uangku yang bisa dibaca. Pilih file
    uangku-lengkap-….json atau uangku-cadangan-….json." Teks parser atau
    validator tetap ada di toast itu, tertutup, di bawah **Detail teknis**
    (label yang sama dengan jendela Privasi). Pemetaannya di lapisan tampilan
    (`restoreFailure` di `src/lib/fullBackup.ts`); `parseRestoreFile` tetap
    melempar pesan aslinya, jadi tes lama tidak berubah. Penolakan yang sudah
    jelas ditampilkan apa adanya tanpa rincian: ukuran di atas 32 MiB,
    "Selesaikan penyimpanan … sebelum memulihkan", dan semua "Versi … belum
    didukung." (cadangan lengkap, paket kata kunci, data dalam cadangan),
    supaya cadangan dari Uangku yang lebih baru tidak dijawab "pilih file
    lain". Memilih file berikutnya menutup toast penolakan sebelumnya. Jurnal
    pemulihan yang bukan JSON kini ditolak dengan pesan jurnal yang sudah ada
    ("Catatan pemulihan lengkap tidak dapat dibaca. Data tersimpan belum
    diubah."), jadi pada keadaan itu **Cadangkan semuanya** tidak lagi
    menampilkan teks parser; penguncian aplikasinya tetap urusan MW-104.
    *Keputusan agen (mudah dibatalkan):* cadangan Uangku yang isinya gagal
    divalidasi mendapat kalimat yang sama dengan file asing, karena keduanya
    "bukan cadangan yang bisa dibaca"; bedanya terlihat di detail teknis.
    *Dari tinjauan (dua peninjau):* penolakan versi paket kata kunci sempat
    berubah menjadi "bukan cadangan Uangku"; toast penolakan lama tetap tampil
    di atas dialog pemulihan dan detailnya tetap terbuka untuk file
    berikutnya; cincin fokus di toast galat nyaris tak terlihat di tema
    terang; dan dua penolakan yang dilempar di `App.tsx` tidak punya tes.
    Semuanya diperbaiki.
    *Tes:* `npm test` 68 file / 1.833 tes (2 baru: `fullBackup.test.ts`,
    `fullRestoreStorage.test.ts`), `npm run build` lulus. Chromium:
    `category_browser.py` 27/27 (kasus `full-backup-desktop` dan `-mobile`
    memeriksa empat file tak terbaca, detail yang bisa dibuka dan tertutup
    lagi untuk file berikutnya, dua penolakan versi, toast yang hilang saat
    file baik dipilih, dan **Cadangkan semuanya** pada jurnal rusak; kasus
    `financial-quota-draft-and-retry` memeriksa penolakan saat ada pekerjaan
    belum tersimpan), `recovery_browser.py` 16/16, `browser_smoke.py` 39
    skenario, `theme_browser.py` 21/21. Kasus cadangan-lengkap gagal pada kode
    lama.
    *Belum terbukti:* Firefox dan WebKit (lokal hanya Chromium). Detail teknis
    tetap berbahasa Inggris atau memakai istilah validator. Masih menampilkan
    teks parser mentah: **Cadangkan semuanya** bila pengaturan kategori yang
    tersimpan bukan JSON (di luar butir a dan b; belum ada MW-nya). Cadangan
    transaksi-saja dari codec yang lebih baru masih dijawab "bukan cadangan
    yang bisa dibaca" dengan alasannya di detail (bagian MW-102b). Pesan mentah
    di jalur lain (misalnya impor mutasi) tidak disentuh; itu butir b.
  - [x] **b.** Pesan yang bisa dipahami saat aksi pengguna gagal di validasi
    metadata (contohnya galat pada MW-87), bukan teks validator mentah.
    *Selesai 19 Nov 2026:* teks yang diawali "Metadata sumber tidak valid: "
    (awalan semua penolakan validator) kini tampil sebagai "Tindakan ini
    ditolak oleh pemeriksaan data, jadi tidak ada yang disimpan atau diubah."
    dengan alasan validatornya tertutup di bawah **Detail teknis**. Berlaku
    untuk semua toast galat di `src/App.tsx` dan untuk kotak galat di jendela
    dompet, impor mutasi, pelengkapan mutasi, kelola mata uang, dan isi
    kategori otomatis (`src/lib/failureText.ts`, komponen `FailureText`). Teks
    lain tidak diubah.
    Batas yang benar-benar dicapai catatan yang terus tumbuh adalah ukuran
    8 MB, jadi penolakan ukuran mendapat kalimatnya sendiri tanpa rincian:
    "Catatan sudah mencapai batas ukuran 8 MB, jadi perubahan ini tidak
    disimpan. Catatan yang sudah tersimpan tetap utuh." Toast sesudah ganti
    nama kategori menyelipkan penyebab di tengah kalimatnya; penyebab itu kini
    ditulis sebagai anak kalimat ("… belum ikut berganti: catatan sudah
    mencapai batas ukuran 8 MB. …"), dan titik gandanya hilang.
    *Keputusan agen (mudah dibatalkan):* batas 100 dompet juga mendapat
    kalimatnya sendiri ("Jumlah dompet sudah mencapai batas 100, jadi dompet
    baru tidak disimpan."). Kalimat untuk batas 100.000 transaksi dibiarkan
    ada, tetapi batas itu tidak bisa dicapai: catatan dengan transaksi
    terkecil sudah ditolak karena ukuran pada sekitar 84 ribu transaksi
    (diukur peninjau: 84.364 dan 84.771 menurut bentuk transaksinya).
    *Dari tinjauan (dua peninjau, tiap temuan dibuktikan di browser):*
    (1) penolakan ukuran 8 MB sebelumnya hanya mendapat kalimat umum,
    sedangkan sebelum MW ini kata "8 MB" masih terlihat; (2) di lebar desktop
    **Detail teknis** tampil sebagai kolom kedua di samping kalimat, terjepit
    58 px; (3) toast ganti nama kategori masih menampilkan teks validator
    mentah, dan satu tes unit justru mengunci perilaku itu; (4) dari delapan
    tempat yang dipasangi, hanya jendela dompet yang dijaga tes; (5) kotak
    galat di kartu file mutasi berubah ukuran huruf dan jaraknya untuk semua
    galat; (6) teks alasan di kotak galat tema terang hanya 3,98:1 karena
    `opacity: .9`. Semuanya diperbaiki. Klaim lama di catatan ini bahwa jalur
    umum "tidak bisa dipicu lewat layar" keliru: catatan di dekat batas 8 MB
    memicunya dari pemakaian biasa.
    *Tes:* `npm test` 70 file / 1.839 tes (6 baru di `failureText.test.ts` dan
    `FailureText.test.tsx`), `npm run build` lulus. Tes unit memakai
    penolakan yang sungguh dilempar validator untuk batas dompet dan batas
    ukuran; dua kalimat ukuran dari codec dicocokkan dengan teks di
    `sourceCodec.ts`. Chromium: `wallet_browser.py` 21/21 dengan kasus
    `wallet-limit-plain-message` (kalimat batas dompet; di kotak galat itu
    juga diukur letak **Detail teknis** di bawah kalimat dan `opacity` teks
    alasannya) dan kasus baru `validator-refusal-plain-everywhere` (catatan
    sintetis 40 byte di bawah batas: jendela dompet, toast transaksi, kotak
    simpan impor, dan toast ganti nama kategori semuanya menampilkan kalimat
    batas ukuran, tanpa teks validator di layar, dan byte tersimpan tidak
    berubah). Enam mutan (kalimat ukuran dicabut, toast tidak dipetakan, kotak
    impor tidak dipasangi, toast ganti nama seperti semula, tanpa elemen
    pembungkus, aturan `opacity` dicabut) masing-masing menggagalkan kasus
    yang menjaganya.
    *WebKit (run CI pertama PR #66 merah):* catatan sintetis itu, ±2,85 juta
    karakter, ditolak kuota `localStorage` WebKit (`QuotaExceededError`)
    saat Playwright mengisi `storage_state`, jadi kasusnya gagal sebelum
    halaman dibuka. Salahnya di tes. Catatan itu kini ditulis oleh skrip awal
    halaman saja. Di mesin yang menolaknya kasus melaporkan
    `size_limit_checked: false` dan nama galat mesinnya, tanpa menjalankan
    langkahnya; Chromium dan Firefox wajib menyimpan catatan itu dan
    menjalankan semua langkah. Pengukuran letak **Detail teknis** dipindah ke
    `wallet-limit-plain-message` supaya berjalan di ketiga mesin; mutan
    `opacity` dan mutan tanpa-pembungkus diulang di tempat barunya dan
    keduanya gagal. Cabang "mesin menolak" dibuktikan di Chromium dengan
    penolakan buatan: kasusnya gagal selama penjaga Chromium ada, dan melapor
    seperti di atas bila penjaga itu dicabut.
    Juga lulus: `currency_import_browser.py` 28/28, `category_browser.py`
    27/27, `bank_review_browser.py` 12/12, `source_browser.py` 5/5,
    `recovery_browser.py` 16/16, `browser_smoke.py` 39 skenario,
    `theme_browser.py` 21/21.
    *Belum terbukti:* Firefox dan WebKit hanya lewat CI (lokal hanya
    Chromium). Di WebKit empat tempat penolakan ukuran tidak diuji: kuotanya
    menolak catatan sintetis itu, jadi batas 8 MB validator tidak terjangkau
    di sana dengan catatan ini; apakah catatan berbentuk lain bisa
    menjangkaunya di WebKit tidak diperiksa. Kalimat umum
    dengan rincian tidak lagi bisa dipicu lewat layar sesudah batas ukuran
    mendapat kalimatnya sendiri, jadi letak rinciannya diuji dengan markup
    `FailureText` yang disisipkan ke kotak galat jendela dompet, bukan lewat
    penolakan sungguhan. Kotak galat di kelola mata uang, pelengkapan mutasi,
    dan isi kategori otomatis tidak dipicu di browser (yang terakhir tidak
    pernah menerima teks validator karena galatnya ditangkap menjadi toast).
    Saat sebuah dialog terbuka, **Detail teknis** di toast tidak bisa dicapai
    dengan Tab (perangkap fokus dialog sudah ada sebelumnya), dan pada lebar
    320 toast menutupi judul dialog. Bila catatan yang tersimpan sendiri
    ditolak saat dimuat, kotak status masih menampilkan teks validator mentah
    (bukan aksi pengguna; belum ada MW-nya). Kotak galat di formulir
    transaksi, kelola kategori, dan pemeta CSV tidak diubah karena galatnya
    berasal dari pemeriksaan formulir, bukan validator.

- [x] **MW-89 — Unduh CSV: transfer bertanda benar, berbiaya, dan bermata uang tujuan** (S)
  Transfer Bank Jago → Ziraat (Rp 1.000.000 → ₺2.500, biaya Rp 6.500) diekspor
  sebagai satu baris `1000000.00,IDR` bertanda positif tanpa biaya di file IDR,
  dan file TL berisi baris IDR yang sama, bukan +2500.00 TRY. Transfer dalam
  mata uang yang sama juga satu baris positif. Akibatnya jumlah kolom Nominal
  tidak sama dengan saldo dompet, dan file TL memuat angka rupiah.
  Agen memilih satu baris per dompet yang cocok dengan filter. Pilihan ini
  mempertahankan tujuh kolom MW-11 dan dapat dibalik hanya di pengekspor.
  CSV contoh di atas memuat −1.006.500,00 IDR di Bank Jago atau 2.500,00 TRY
  di Ziraat. Biaya sudah termasuk dalam debit. Pada transfer satu mata uang,
  kedua baris muncul bila dompet dan bulan posting keduanya cocok. Tanggal
  posting yang belum diketahui tetap kosong sesuai riwayat yang ditampilkan.
  *File:* `src/lib/csvExport.ts` + tes, `src/App.tsx:349-357`, satu pemeriksaan
  di tes browser. Hanya ekspor; format tersimpan tidak disentuh.

- [x] **MW-90 — Impor: catatan manual yang mirip ditawarkan sebagai kemungkinan duplikat** (M)
  Impor menandai catatan manual hanya bila tanggal **dan** nominal sama persis
  (`src/lib/importCommit.ts:33-35`, `:107`). Catatan manual sehari lebih awal,
  atau beda 0,01, tidak memberi tanda apa pun dan keduanya tersimpan. Diperiksa
  di tingkat pustaka, belum lewat layar impor.
  *Perbaikan:* tawarkan catatan manual di dompet yang sama dengan nominal
  bertanda sama dalam ±3 hari sebagai kandidat (tanggal kandidat sudah tampil di
  petunjuk, `src/components/RecoveryImportView.tsx:346`), dan pertahankan
  pilihan eksplisit yang sudah ada ("Lewati" / "Transaksi
  berbeda"). Tidak pernah melewati baris secara otomatis. Konsekuensi: lebih
  banyak baris minta keputusan bila nominal yang sama sering berulang.
  *File:* `src/lib/importCommit.ts` + tes, `tests/currency_import_browser.py`.
  *Selesai 19 Nov 2026:* catatan manual di dompet yang sama dengan nominal
  bertanda sama dalam ±3 hari (`MANUAL_MATCH_DAYS`) kini ditawarkan sebagai
  kandidat, tanggal terdekat lebih dulu. Barisnya tetap terpilih dan impor
  menunggu **Lewati** atau **Transaksi berbeda**; tidak ada yang dilewati
  otomatis. Untuk transfer manual yang dipakai dan ditampilkan adalah tanggal
  posting di dompet itu. Ringkasan di layar impor kini menyebut "tanggal yang
  sama atau berdekatan".
  *Lebih luas dari daftar file di atas, karena perlu:* layar impor memakai
  jalur bersumber (`inspectSourcedImport` di `src/lib/sourceCommands.ts`),
  bukan `importCommit.ts` saja. Jendela yang sama juga dipakai untuk baris yang
  sudah dikenal aplikasi (sesudah **Lewati**, tidak dicentang, atau "Simpan isi
  file saja") dan untuk pelengkapan mutasi (`src/lib/reconciliation.ts`), yang
  kini menolak menambah baris bila ada catatan manual bernominal sama di
  tanggal berdekatan. Tanpa itu, baris yang tidak dicentang berakhir kembar
  lewat pelengkapan tanpa tanda apa pun.
  *Keputusan agen (mudah dibatalkan):* saat menyimpan, kandidat manual
  ditentukan oleh pemeriksaan yang tampil di layar. Pemeriksaan lama di
  `importCommit.ts` juga menghitung yang bukan catatan manual di sana (catatan
  bank yang tanggal atau nominalnya dikoreksi); temuan seperti itu mengikuti
  pilihan baris saat ini dan tidak lagi meminta keputusan yang tombolnya tidak
  ada di layar.
  *Dari tinjauan (dua peninjau):* temuan memblokir: sesudah catatan bank
  dikoreksi, baris baru bernominal sama dalam 3 hari membuat impor menolak
  menyimpan sambil menunjuk pilihan yang tidak tampil (jalan buntu yang sudah
  ada untuk tanggal yang sama, dan melebar karena jendela ini). Juga: baris
  yang sudah dikenal dan pelengkapan mutasi masih memeriksa tanggal yang sama
  saja; petunjuk kandidat transfer menampilkan tanggal kirim, bukan tanggal
  yang dicocokkan; tes transfer tidak bisa membedakan keduanya. Semuanya
  diperbaiki dan tiap perbaikan punya tes yang gagal bila perbaikannya dicabut.
  *Tes:* `npm test` 71 file / 1.862 tes (23 baru: 10 di `importCommit.test.ts`,
  13 di `importNearbyManual.test.ts` lewat jalur yang dipakai layar; 14 dari
  20 yang pertama gagal pada kode lama, 7 di tiap file), `npm run build`
  lulus. Chromium: `currency_import_browser.py` 29/29 dengan kasus baru
  `manual-nearby-offered-not-skipped` (catatan manual dua hari sebelum mutasi;
  gagal bila jendelanya 0 hari), `bank_review_browser.py` 12/12,
  `jago_browser.py` 3/3, `backfill_browser.py` 2/2, `source_browser.py` 5/5,
  `recovery_browser.py` 16/16, `browser_smoke.py` 39 skenario. Angka ini dari
  pengulangan sesudah pekerjaan ini dipindah ke atas MW-88b, termasuk bukti
  "gagal bila jendelanya 0 hari"; bukti "gagal pada kode lama" untuk tes unit
  berasal dari sebelum pemindahan dan tidak diulang.
  *Belum terbukti:* Firefox dan WebKit (lokal hanya Chromium). Nominal tetap
  harus sama persis: beda 0,01 tidak ditawarkan (di luar perbaikan yang
  diminta). Baris yang sudah dikenal dan penolakan pelengkapan mutasi hanya
  diuji di tingkat unit, belum lewat layar. Seberapa sering jendela ±3 hari
  menambah permintaan keputusan pada data asli belum diukur.

- [x] **MW-91 — Ikon transaksi dan dompet di tema gelap mendapat warna semantiknya** (S)
  Selektor nomor langkah impor kini berdiri sendiri sehingga aturan warna dasar
  ikon tidak lagi mengalahkan varian. Ikon pengeluaran di tabel memakai pasangan
  warna yang sama dengan statistik uang keluar.
  *Tes:* `dark-semantic-icon-colors` di `tests/theme_browser.py` membandingkan
  warna depan dan latar lima jenis ikon transaksi dengan ikon netral, serta
  memeriksa pasangannya pada kartu arus kas, rekening bank, dan e-wallet.

- [x] **MW-92 — Contoh "Perpindahan dana" di form mengikuti keputusan 13 November** (S)
  Petunjuk di `src/components/TransactionModal.tsx:30` memberi contoh "kiriman
  ke rekening orang lain". Keputusan 13 Nov 2026 (MW-19a) untuk pembaca Bank
  Jago: uang dari dan ke orang lain adalah pemasukan/pengeluaran, dan
  perpindahan hanya untuk rekening sendiri dan isi saldo e-wallet. Keputusan itu
  tercatat untuk impor Jago saja; pembaca Ziraat masih mencatat pokok transfer
  (Havale, termasuk ke orang lain) sebagai perpindahan dana (`README.md:123`,
  catatan penutup D7), jadi contoh di form sekarang cocok dengan Ziraat.
  *Keputusan:* apakah aturan 13 Nov berlaku umum. Bila ya, ganti contohnya
  dengan kasus rekening sendiri dan perbarui tes yang memeriksa teks petunjuk;
  penyesuaian pembaca Ziraat menjadi MW tersendiri.
  *Selesai 2 Des 2026:* petunjuk di bawah tab **Perpindahan dana** kini berbunyi
  "Uang masuk atau keluar rekening yang bukan belanja maupun penghasilan, mis.
  isi saldo e-wallet atau pindah ke rekeningmu sendiri yang tidak dicatat di
  sini." Kelima kalimat petunjuk pindah ke `src/lib/entryTypeLabels.ts`
  (`typeHints`) supaya bisa diuji; empat kalimat lain tidak berubah. Hanya
  teks: tidak ada data tersimpan, jenis transaksi, atau pembaca bank yang
  berubah.
  *Keputusan agen (atas arahan pemilik 2 Des 2026 agar tidak menunggu):* aturan
  13 Nov dianggap berlaku umum untuk petunjuk form, sesuai arah "bila ya" di
  entri ini. Alasannya: hanya satu kalimat, mudah dibatalkan, dan tidak
  menyentuh catatan. Contoh "rekening sendiri yang tidak dicatat di sini"
  dipilih agar tidak tertukar dengan **Transfer** (dua dompet yang dicatat).
  Petunjuk **Pengeluaran** tidak ditambah contoh "kiriman ke orang lain"; itu
  di luar butir ini. Pembaca Ziraat tidak diubah: pokok Havale ke orang lain
  masih menjadi perpindahan dana, dan penyesuaiannya tetap MW tersendiri yang
  belum diberi nomor. Daftar "Antrean per 26 November" dibiarkan sebagai
  catatan bertanggal.
  *Tes:* `npm test` 90 file / 2.093 tes (2 baru di
  `src/lib/entryTypeLabels.test.ts`; tes contoh gagal bila kalimat lama
  dikembalikan), `npm run build` lulus. `tests/ux_browser.py` memeriksa teks
  petunjuk saat tab Perpindahan dana dipilih, di desktop dan HP.
  *Belum terbukti:* tes browser tidak dijalankan lokal (Playwright tidak
  terpasang); hanya CI yang membuktikannya. Apakah pemilik memang mencatat
  kiriman ke orang lain sebagai pengeluaran di form manual belum ditanyakan.

### F2. Keamanan data

- [x] **MW-93 — Dialog Pulihkan membandingkan file dengan catatan di browser** (S)
  Pemulihan mengganti semuanya, dan teks konfirmasi dibangun dari file saja
  (`src/App.tsx:602-611`): jumlah dompet, transaksi, kategori, aturan. Tidak ada
  jumlah di browser, tanggal transaksi terbaru di kedua sisi, atau berapa
  catatan yang hanya ada di browser. Direproduksi: browser 10 transaksi, file 10
  transaksi, satu catatan yang hanya ada di browser hilang. Dialog menyebut
  "akan menggantikan" dan sudah punya tombol **Cadangkan dulu**, tetapi tidak
  menunjukkan bahwa ada catatan yang tidak ada di file.
  *Perbaikan:* tambahkan "Di browser ini: N transaksi, terbaru `<tanggal>`. Di
  file: M transaksi, terbaru `<tanggal>`. K catatan di browser ini tidak ada di
  file." Bila K > 0, **Cadangkan dulu** menjadi tombol utama. Bandingkan catatan
  manual lewat id entri dan baris bank lewat sidik jari sumbernya: id baris
  impor memuat UUID per impor, jadi perbandingan id saja melebih-lebihkan bila
  mutasi yang sama diimpor terpisah di dua perangkat. Format file tidak berubah.
  *File:* `src/App.tsx`, pembantu murni baru + tes, `tests/full_backup_browser.py`.
  *Selesai 19 Nov 2026:* dialog pulihkan (cadangan lengkap dan transaksi saja)
  memuat kotak "Di browser ini: N transaksi, terbaru … Di file: M transaksi,
  terbaru …" dan "K catatan di browser ini tidak ada di file." Bila K > 0
  kotaknya kuning, kalimat K ditaruh paling depan, dan **Cadangkan dulu**
  menjadi tombol utama yang langsung terfokus. Bila K = 0 tertulis "Tidak ada
  catatan yang hanya ada di browser ini. Perubahan pada catatan yang sama tidak
  dibandingkan." dan tombol tidak berubah. Pembantu murni
  `src/lib/restoreComparison.ts`, dihitung sekali saat file dipilih: catatan
  ada di file bila id-nya sama, atau (baris bank) bila sidik jarinya ada pada
  catatan di file. Format file tidak diubah.
  *Keputusan agen (mudah dibatalkan):*
  - Tombol utama **Cadangkan dulu** pindah ke urutan terakhir supaya di HP
    selebar dialog tanpa mengubah CSS.
  - Data contoh yang tidak disentuh tidak dihitung ("Di browser ini hanya ada
    data contoh.").
  - Bila data tersimpan tidak terbaca, K tidak diketahui dan pemulihan menimpa
    satu-satunya salinan; dialog memperlakukannya seperti K > 0 (kotak kuning,
    **Cadangkan dulu** utama, yang mengunduh `uangku-data-asli-…`).
  - "Terbaru" memakai tanggal posting yang tercatat; sisi transfer yang
    tanggalnya tercatat belum diketahui tidak ditebak dari tanggal entri, dan
    bila tidak ada tanggal yang diketahui tertulis "tanggal terbaru belum
    diketahui".
  - Satu baris bank di file mewakili satu catatan saja.
  *Dari tinjauan (empat lensa, lalu diperiksa ulang):* transfer yang dipasangkan
  lalu dipisah lagi di perangkat yang sama sempat terhitung "tidak ada di file"
  (diperbaiki, ada tesnya); kalimat K = 0 semula "Semua catatan … juga ada di
  file", yang menjanjikan lebih dari yang diperiksa; data tak terbaca semula
  tidak mengedepankan cadangan. Peninjau lensa tes dan pemeriksaan ulang lensa
  tampilan tidak sempat berjalan (batas pemakaian); temuan lensa tampilan
  diperiksa sendiri oleh agen.
  *Tes:* `npm test` 67 file / 1.825 tes (15 baru; tes pasang-pisah gagal bila
  perbaikannya dicabut), `npm run build` lulus. Chromium: `category_browser.py`
  27/27 (kasus `full-backup-desktop` dan `-mobile` diperluas, termasuk unduhan
  data asli pada profil tak terbaca), `browser_smoke.py` 39 skenario,
  `recovery_browser.py` 16/16. Sebelum perbaikan tinjauan juga dijalankan
  `source_browser.py` 5/5 dan 5/5 `--mobile`, `wallet_browser.py` 19/19,
  `currency_import_browser.py` 28/28. 10.000 baris bank di kedua sisi: ±20 ms
  di Node pada kontainer ini (panggilan pertama ±80 ms), diukur sebelum
  "terbaru" memakai tanggal posting.
  *Belum terbukti:* Firefox dan WebKit (hanya Chromium yang dijalankan lokal).
  Hanya keberadaan catatan yang dibandingkan: catatan yang sama tetapi diubah
  sesudah file dibuat tidak terhitung (dialog kini mengatakannya), dompet tidak
  dibandingkan, dan mutasi yang diimpor ke dompet ber-id lain tetap terhitung
  karena sidik jari memuat id dompet. Pada 320 px dengan layar sangat pendek
  sebagian kotak masih di bawah lipatan dialog. Deteksi data contoh memakai
  aturan `reviewDemo` yang sudah ada, yang di zona waktu UTC+12 ke atas bisa
  menganggap baris contoh sebagai buatan pengguna.

- [x] **MW-94 — Nama file cadangan memuat jam** (S)
  Cadangan lengkap, transaksi saja, dan salinan mentah data asli memakai nama
  `uangku-<jenis>-YYYY-MM-DD-HHmm.json`. Tanggal dan jam diambil dari satu
  pembacaan waktu lokal perangkat. Toast sukses menyebut nama yang disarankan
  aplikasi. Dua unduhan sejenis dalam menit yang sama tetap dapat diberi
  akhiran oleh browser.
  *Tes:* pada build awal dua kasus Chromium gagal karena nama masih berakhir
  pada tanggal. Sesudah perbaikan, empat kasus lulus, termasuk dua cadangan
  lengkap pada 00.04 dan 00.05 di Istanbul ketika tanggal UTC masih sehari
  sebelumnya, roundtrip transaksi, dan salinan mentah identik hingga tiap byte.

- [x] **MW-95 — `.gitignore` menutup semua nama unduhan aplikasi** (S)
  Pola sekarang (`*backup*.json`, `*cadangan*.json`) tidak mengenai
  `uangku-lengkap-<tanggal>.json`, `uangku-data-asli-<tanggal>.json`,
  `uangku-pekerjaan-belum-tersimpan.json`, dan
  `uangku-pengaturan-kategori-<tanggal>.json`. Repo ini publik. Belum ada file
  seperti itu yang terlacak, dan risikonya baru muncul bila file disalin ke
  folder repo. Tambahkan `uangku-*.json`.
  *File:* `.gitignore`. Kalimat tambahan di `AGENTS.md` hanya atas persetujuan
  pemilik.
  *Selesai 18 Nov 2026:* `uangku-*.json` ditambahkan. Diperiksa dengan
  `git check-ignore` terhadap kelima nama unduhan JSON aplikasi
  (`uangku-lengkap-…`, `uangku-data-asli-…`, `uangku-cadangan-…`,
  `uangku-pekerjaan-belum-tersimpan.json`, `uangku-pengaturan-kategori-…`);
  unduhan CSV (`uangku-riwayat-…csv`) sudah tertutup pola `*.csv`. Tidak ada
  file terlacak yang cocok dengan pola baru. `AGENTS.md` tidak diubah.

- [x] **MW-96 — Meter penyimpanan dan peringatan dini** (S)
  Batas nyata di Chromium adalah 5.242.880 karakter UTF-16 untuk **semua** kunci
  dan nama kunci di satu origin, bukan 8 MiB. Aplikasi membatasi per kunci dalam
  byte UTF-8 (`src/lib/persistence.ts:11,72-73`, `src/lib/storage.ts:7,101`).
  Terukur oleh pemeriksa: 302–354 karakter per baris impor (peninjau pertama:
  335–363; untuk catatan campuran pakai ±370); 10.000 baris = 3.380.910 karakter
  (peninjau pertama: 3.605.968); impor 5.000 baris yang ketiga (15.000 baris)
  gagal. Kegagalannya aman (data
  lama utuh, draft bisa diunduh), tetapi tidak ada tampilan pemakaian di mana
  pun. Belum terbukti: perkiraan "berapa tahun sampai penuh" dan batas Safari.
  *Perbaikan:* meter di jendela **Privasi dan cadangan** dan banner mulai ±70%,
  dihitung dari jumlah panjang kunci dan nilai di `localStorage` terhadap batas
  5.242.880 karakter (Chromium). Batas browser lain belum diukur. Opsional
  (usul peninjau): uji tulis-lalu-hapus pada kunci sementara tersendiri (bukan
  kunci data) sambil memegang Web Lock catatan, supaya sisa ruang benar di
  browser mana pun; kunci sementara itu selalu dihapus lagi, juga bila uji
  gagal.
  *File:* modul kecil baru + tes, `src/components/PrivacyNotice.tsx`, `src/App.tsx`.
  *Selesai 19 Nov 2026:* `src/lib/storageUsage.ts` menjumlahkan panjang semua
  nama kunci dan nilai di `localStorage` (hanya membaca) terhadap 5.242.880
  karakter. Jendela **Privasi dan cadangan** menampilkan "Ruang penyimpanan: N%
  terpakai", batang meter, dan angkanya ("3.145.800 dari 5.242.880 karakter"),
  dengan keterangan bahwa batas itu berlaku di Chrome dan Edge. Mulai 60%
  muncul banner "Ruang penyimpanan browser terpakai N%." dengan **Cadangkan
  sekarang** dan **Nanti saja**. Dihitung ulang sesudah tiap simpan dan tiap
  kali jendela Privasi dibuka.
  *Keputusan agen (mudah dibatalkan):*
  - Ambang 60%, bukan 70%. Catatan 10.000 baris impor terukur 64–69%, dan impor
    5.000 baris sesudahnya yang ditolak; pada 70% sisa ruang (±1,57 juta
    karakter) tidak cukup untuk satu impor 5.000 baris (1,5–1,9 juta), pada 60%
    (±2,1 juta) cukup. Satu konstanta di `storageUsage.ts`.
  - Satu kotak saja di atas halaman (MW-22): peringatan penyimpanan tampil lebih
    dulu dan pengingat cadangan menunggu. **Nanti saja** menutup keduanya sampai
    besok, memakai kunci pengingat yang sudah ada (tidak ada kunci baru).
  - **Cadangkan sekarang** memenuhi peringatan itu: banner hilang selama catatan
    yang tersimpan sama dengan yang terakhir dicadangkan, dan kembali sesudah
    simpan berikutnya.
  - Banner tidak tampil pada data contoh, saat penyimpanan perlu dipulihkan,
    atau saat ada simpan yang gagal (kotak merahnya sudah memuat unduhan yang
    bisa dipakai saat itu).
  - Persen dibulatkan ke bawah dan paling tinggi 100. Uji tulis-lalu-hapus
    (opsional) tidak dikerjakan.
  *Dari tinjauan (dua peninjau):* **Cadangkan sekarang** semula tidak menutup
  banner; ambang 70% tidak memperingatkan pada kasus yang memicu MW ini; banner
  semula menumpuk di bawah kotak "Belum tersimpan"; dan tes semula tidak
  mencakup munculnya banner sesudah simpan. Keempatnya diperbaiki.
  *Tes:* `npm test` 68 file / 1.829 tes (4 baru di
  `src/lib/storageUsage.test.ts`), `npm run build` lulus. Chromium:
  `ux_browser.py` 5/5 dengan kasus baru `storage-desktop`, `storage-mobile`,
  dan `storage-gating`: meter cocok dengan jumlah yang dihitung di halaman;
  origin diisi sampai 20 karakter di bawah ambang lewat kunci milik halaman
  lain (meter 59%, tanpa banner), lalu satu simpan lewat aplikasi memunculkan
  banner tanpa muat ulang; banner menunggu di belakang simpan yang gagal;
  **Nanti saja** bertahan sesudah muat ulang; **Cadangkan sekarang**
  menutupnya; data contoh dan data tak terbaca menampilkan meter tanpa banner.
  Empat perilaku itu dicabut satu per satu dan tiap kali kasusnya gagal.
  `theme_browser.py` 21/21 dan `browser_smoke.py` 39 skenario; sebelum
  perbaikan tinjauan juga `kerangka_browser.py`.
  *Belum terbukti:* Firefox dan WebKit (lokal hanya Chromium). Batas browser
  lain tidak diukur, jadi di sana persennya bisa terlalu rendah; WebKit
  menghitung kuota dalam byte, sehingga catatan berisi huruf di luar Latin-1
  (misalnya keterangan mutasi Ziraat) bisa penuh jauh sebelum meter mencapai
  100%. Bila mesin lain menolak pengisi ±3,1 juta karakter, kasus browser
  melaporkan `warning_checked: false` dan tidak menguji banner di mesin itu.
  Banner mencerminkan yang sudah tersimpan, bukan ukuran impor berikutnya:
  impor yang lebih besar dari sisa ruang tetap ditolak. Banner menambah ±180 px
  di layar pertama HP saat tampil.

- [x] **MW-97 — Pesan yang jelas saat penyimpanan penuh, dan angka kapasitas di dokumen** (S)
  Galat kuota dilebur menjadi satu pesan umum "Penyimpanan gagal atau penuh…"
  (`src/lib/persistence.ts:95-97`). Kenali `QuotaExceededError` dan katakan apa
  yang terjadi serta apa yang harus dilakukan (unduh cadangan lengkap). Jangan
  menyarankan menghapus baris bank untuk melegakan ruang: itu bertentangan
  dengan `AGENTS.md` (fakta bank dipertahankan) dan belum diuji apakah
  penghapusan melegakan ruang. Koreksi
  kalimat 8 MiB di `README.md:172` dan `STATUS.md:26`: batas yang lebih dulu
  tercapai adalah kuota browser (`README.md:173` sudah menyinggungnya).
  *Selesai 19 Nov 2026:* `commitPrepared` (`src/lib/persistence.ts`) mengenali
  galat kuota (`QuotaExceededError`, `NS_ERROR_DOM_QUOTA_REACHED`, kode 22 dan
  1014) dan menampilkan "Penyimpanan browser penuh, jadi perubahan ini belum
  tersimpan. Catatan yang sudah tersimpan tetap utuh. Unduh pekerjaan yang
  belum tersimpan: file itu memuat seluruh transaksi termasuk perubahan ini."
  Galat lain tetap "Penyimpanan gagal. …" tanpa kata "penuh". Tidak ada saran
  menghapus baris bank. `README.md` dan `STATUS.md` kini menyebut kuota browser
  sebagai batas yang lebih dulu tercapai, dengan angka Chromium dari MW-96.
  *Menyimpang dari usul:* pesan tidak menyuruh "unduh cadangan lengkap". Selama
  ada simpan yang gagal, **Cadangkan semuanya** ditolak aplikasi
  (`exportFullBackup` menuntut tidak ada pekerjaan yang belum tersimpan), jadi
  yang disarankan adalah satu-satunya unduhan yang berfungsi saat itu, tombol
  **Unduh pekerjaan yang belum tersimpan** di kotak yang sama. File itu memuat
  seluruh transaksi, tetapi tidak memuat pengaturan kategori.
  *Tes:* `npm test` 68 file / 1.831 tes (2 baru di
  `src/lib/persistence.test.ts`; keduanya gagal pada kode lama), `npm run
  build` lulus. Chromium: `recovery_browser.py` 16/16 (kasus
  `quota-recovery-retry` kini memeriksa kalimat barunya), `browser_smoke.py`
  39 skenario, `source_browser.py` 5/5.
  *Belum terbukti:* Firefox dan WebKit (lokal hanya Chromium); nama galat
  Firefox diambil dari dokumentasi, bukan dari uji di Firefox. Kuota sungguhan
  tidak diuji di sini (galatnya buatan; itu MW-98). Hanya jalur simpan catatan
  yang diubah: pemulihan lengkap dan penyimpanan pengaturan kategori masih
  memakai pesannya sendiri.

- [x] **MW-98 — Tes browser pada kuota penyimpanan sungguhan** (S–M)
  Kasus `native-origin-quota` di `tests/recovery_browser.py` mengisi kunci uji
  dalam profil sintetis sampai browser menolak penulisan. Tes memeriksa status
  dan pesan gagal serta membandingkan seluruh berkas unduhan draf, byte demi
  byte, dengan catatan yang ditolak browser. Di tab baru, cadangan lengkap yang
  valid tetapi melebihi sisa kuota gagal dipulihkan. Catatan, kategori, anggaran,
  dan template diperiksa persis seperti semula. Berkas yang sama berhasil
  dipulihkan sesudah ruang uji dikosongkan.

- [x] **MW-99 — Pengingat cadangan setelah impor** (S)
  *Keputusan agen:* pakai ambang setiap impor yang berhasil. Satu file dapat
  membawa banyak perubahan sekaligus. Ringkasan hasil impor menawarkan cadangan
  walau pengguna baru saja membuat cadangan sebelum impor. Ambang waktu untuk
  perubahan lain tetap tujuh hari (`src/lib/backupReminder.ts:98,119–122`).
  *Selesai:* **Cadangkan sekarang** di ringkasan impor memakai unduhan cadangan
  lengkap. Tawaran hilang setelah sidik sesuai dengan data yang tersimpan
  (`src/components/RecoveryImportView.tsx:318–320`). Penanda cadangan yang
  sudah ada cukup untuk perbandingan ini.
  *Tes:* desktop dan emulasi HP gagal pada tombol yang belum ada. Ketiga kasus
  Chromium di `tests/jago_browser.py` lulus setelah perubahan. Dua di antaranya
  memeriksa isi unduhan seusai impor pada hari yang sama dengan cadangan sebelumnya.
  Lokal: 2.009 tes unit dan build produksi lulus.
  *Belum terbukti:* penyimpanan berkas unduhan oleh pengguna pada perangkat fisik.

- [x] **MW-100 — Penyimpanan kosong menawarkan "Pulihkan cadangan"; status persisten terlihat** (S)
  Profil yang terhapus dibuka sebagai data contoh. Jawaban
  `navigator.storage.persist()` hanya tampil di jendela Privasi
  (`src/components/PrivacyNotice.tsx:11`, `src/lib/storagePersistence.ts:47–59`).
  - [x] **a.** Banner data contoh menampilkan "Punya file cadangan?" dan tombol
    **Pulihkan cadangan**. Tombol membuka pemilih JSON dan pratinjau yang sama
    dengan menu. Di Chromium desktop dan ponsel, membatalkan pratinjau
    mempertahankan isi awal pada profil kosong maupun profil yang gagal dibaca.
    Mengonfirmasi pemulihan pada profil kosong mengembalikan catatan dari
    cadangan dan menutup banner contoh. Kedua tes gagal pada build awal.
  - [x] **b.** Status "penyimpanan persisten: tidak" terlihat di dekat label simpan,
    dengan tautan ke penjelasannya. Jawaban `persist()` di perangkat pemilik
    belum diuji; di browser uji hasilnya "tidak".
    *Keputusan agen (2 Desember 2026, sebelumnya ditunda):* dikerjakan atas
    permintaan pemilik. Yang ditampilkan hanya jawaban "tidak"; "ya", "tidak
    tersedia", dan data contoh tetap hanya di jendela Privasi supaya topbar
    tidak bertambah ramai. Di layar selebar lebih dari 1320px tombol
    **Persisten: tidak** berada tepat di samping label simpan. Pada lebar
    1320px ke bawah tombol itu disembunyikan supaya topbar tidak sesak (label
    simpan sendiri baru menjadi titik pada 1190px ke bawah, jadi di antara
    1191px dan 1320px catatannya tidak bersebelahan dengan label simpan);
    baris **Penyimpanan persisten: tidak** di menu akun tampil di semua lebar. Keduanya
    membuka Privasi dan cadangan. Saat ada masalah simpan, catatan ini
    disembunyikan. Tidak ada tempat simpan baru dan tidak ada penulisan data;
    membatalkannya cukup dengan menghapus dua tombol itu.
    *Selesai:* `persistenceNotice` di `src/lib/storagePersistence.ts`, tombol
    di `src/App.tsx` dan `AccountMenu` (`src/components/AppNavigation.tsx`).
    *Tes:* tiga tes unit baru gagal sebelum `persistenceNotice` ada. Lokal:
    2.094 tes unit (89 berkas) dan build produksi lulus. Kasus
    `persistence-desktop` dan `persistence-mobile` di `tests/ux_browser.py`
    mengganti jawaban `persist()` dengan "tidak" lalu "ya"; kasus itu hanya
    dijalankan CI, tidak di mesin lokal.
    *Belum terbukti:* jawaban `persist()` di perangkat pemilik, dan tampilan
    di iPhone atau Android fisik.
  - [x] **c.** Peringatan di Privasi tentang Safari dan data lokal.
    *Selesai:* `src/components/PrivacyNotice.tsx:14` menjelaskan bahwa Safari
    dapat menghapus catatan setelah tujuh hari penggunaan Safari tanpa interaksi
    di Uangku. Batas tersebut mengikuti [penjelasan WebKit tentang ITP](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/).
    *Tes:* pemeriksaan teks awal gagal; kedua kasus Chromium penyimpanan
    desktop dan emulasi HP lulus sesudah perubahan. Lokal: 2.009 tes unit
    dan build produksi lulus.
    *Belum terbukti:* penghapusan aktual di iPhone fisik pemilik (MW-105b).
  - [x] **d.** (M, opsional) — Cadangan otomatis di Chromium
    desktop: pemilik memilih satu file sekali (File System Access API); setiap
    simpan yang berhasil menulis ulang cadangan lengkap ke file itu; kegagalan
    dilaporkan dan tidak pernah menghalangi simpan. Tidak tersedia di HP.
    *Keputusan agen (3 Desember 2026, sebelumnya butuh keputusan/menunggu
    pemilik):* dikerjakan atas keputusan pemilik 2 Desember. Fitur ini opt-in:
    tombol **Pilih file cadangan otomatis** ada di jendela Privasi dan cadangan,
    hanya bila browser punya `showSaveFilePicker`, IndexedDB, dan Web Locks
    (Chrome/Edge desktop). Tempat simpan baru hanya basis data IndexedDB
    `uangku-auto-backup` berisi pegangan file; basis data itu baru dibuat saat
    file dipilih, dan membacanya tidak pernah membuatnya. Kunci `localStorage`
    tidak bertambah, jadi versi lama aplikasi tidak melihat atau mengubah apa pun.
    Isi file diambil dari `exportFullBackup` milik controller (kunci profil +
    token), sama dengan **Cadangkan semuanya**; penulisan file memakai kunci
    `uangku:auto-backup-file` agar satu tab menulis pada satu waktu. Data contoh,
    profil kosong atau tak terbaca, dan perubahan yang belum tersimpan tidak
    pernah ditulis. File ditulis lewat salinan sementara browser dan ukurannya
    dicek ulang; gagal atau izin yang hilang dilaporkan sekali (toast + catatan
    "Cadangan otomatis: gagal/perlu izin" di topbar dan menu akun) tanpa
    menyentuh simpanan di browser. "Cadangan terakhir" dan pengingat cadangan
    tidak diubah oleh file otomatis, karena file itu selalu menimpa dirinya
    sendiri. **Hentikan cadangan otomatis** melupakan file tanpa menghapusnya;
    membatalkan fitur cukup dengan menghapus bagian ini dan basis data tadi.
    *Selesai:* `src/lib/autoBackupFile.ts`, `src/hooks/useAutoBackupFile.ts`,
    bagian di `src/components/PrivacyNotice.tsx`, catatan di `src/App.tsx` dan
    `AccountMenu` (`src/components/AppNavigation.tsx`).
    *Tes:* 19 tes unit baru (`src/lib/autoBackupFile.test.ts`,
    `src/components/PrivacyNotice.test.tsx`) gagal sebelum modulnya ada. Lokal:
    2.295 tes unit (112 berkas) dan build produksi lulus. Kasus
    `auto-backup-desktop` di `tests/ux_browser.py` mengganti jendela simpan
    dengan file di origin-private file system (hanya Chromium): sebelum memilih
    tidak ada basis data maupun file, sesudah memilih file berisi cadangan
    lengkap, simpan berikutnya menulis baris baru, pilihan bertahan setelah
    muat ulang, dan sesudah dihentikan simpan berikutnya tidak mengubah file.
    `auto-backup-mobile` dan mesin tanpa jendela simpan memastikan bagian itu
    tidak muncul dan tidak ada basis data baru. Kasus browser hanya dijalankan
    CI, tidak di mesin lokal.
    *Tinjauan (3 Desember 2026):* tulis yang sedang menunggu bisa mengaktifkan
    lagi status sesudah **Hentikan** atau **Ganti file**, dan tab lain yang
    sudah memegang pegangan file tetap menulis sesudah dihentikan. Sekarang
    tulis yang tertinggal dibuang, dan pilihan dibaca ulang di dalam kunci
    sebelum file disentuh. Peringatan "pakai nama file baru" juga tampil untuk
    **Ganti file**. 2 tes unit baru gagal sebelum perbaikan; lokal 2.297 tes
    unit (112 berkas) dan build produksi lulus.
    *Belum terbukti:* jendela simpan dan permintaan izin asli Chrome/Edge
    (termasuk "perlu izin" sesudah browser dibuka ulang), file di desktop
    pemilik, dan perilaku di Windows dengan antivirus atau folder sinkron.

- [x] **MW-101 — Sesudah memulihkan, tidak muncul "Belum ada cadangan lengkap"** (S)
  **Keputusan agen.** Pemulihan lengkap yang berhasil dihitung sebagai punya
  cadangan karena pengguna baru saja memilih file yang dapat dibaca. Waktu
  pada label adalah waktu pemulihan di browser ini. Pemulihan transaksi saja
  atau pemulihan yang gagal menyimpan suatu bagian mempertahankan penanda lama.
  **Selesai.** Controller mencatat sidik teks ledger yang disimpan saat masih
  memegang kunci profil, termasuk spasi asli saat hanya kategori yang berubah
  (`src/lib/persistence.ts:285–325`). Setelah pemulihan, UI membaca penanda
  yang tersimpan (`src/App.tsx:713`). Penolakan penulisan penanda karena kuota
  tetap membiarkan catatan dan pengaturan yang telah berhasil dipulihkan.
  **Tes.** Dua regresi unit merah sebelum perubahan. Unit 2.009/2.009 (79
  berkas) dan build lulus. Dua kasus Chromium cadangan lengkap lulus pada
  desktop dan HP, termasuk label di profil baru sebelum dan setelah muat ulang.
  **Belum terbukti.** Keberadaan file di luar browser sesudah pemulihan, serta
  Safari dan instalasi Layar Utama pada perangkat fisik.

- [x] **MW-102 — Pengaturan kategori yang tidak terbaca tidak bisa ditimpa sekali klik** (S)
  Pada versi sebelum butir b, tab lama dapat membuka bawaan lalu menimpa
  pengaturan dengan paket kata kunci lebih baru. Pengaturan yang rusak baru
  bisa diganti lewat formulir sesudah teks lamanya diunduh (butir a).
  - [x] **a.** Simpan teks lama ke kunci samping sebelum mengganti, dan sediakan
    "Unduh pengaturan lama (mentah)"; **Simpan pengaturan** dinonaktifkan sampai
    tombol unduh itu dipakai.
    **Selesai 2 Des 2026.** Bila pengaturan tersimpan tidak terbaca, pengelola
    kategori menampilkan **Unduh pengaturan lama (mentah)** dan **Simpan
    pengaturan** mati sampai tombol itu dipakai. File unduhan berisi teks lama
    persis apa adanya (`.txt`). Saat menyimpan, teks lama disalin dulu ke
    `uangku:categories:v1:unreadable` di dalam kunci Web Locks dan klaim token
    yang sama dengan penyimpanan pengaturan
    (`src/lib/categorySettingsRescue.ts`, `src/hooks/useCategorySettings.tsx`).
    **Keputusan agen** (pemilik 2 Des 2026 meminta butir yang menunggu dikerjakan
    dengan pilihan paling aman). Kunci samping hanya ditulis saat
    simpan hendak mengganti pengaturan rusak; profil yang sehat, kosong, atau
    dari versi lebih baru tidak mendapat kunci baru. Salinan ditulis sebelum
    pengaturan baru, jadi bila penulisan pengaturan baru lalu gagal, salinan
    tetap ada sementara teks lama juga masih di tempatnya (tidak ada yang
    hilang). Bila salinan ditolak browser
    (misalnya ruang penuh), penyimpanan dibatalkan dan teks lama tetap di
    tempatnya. Hanya ada satu salinan: kerusakan berikutnya menggantikannya,
    sesudah unduhan yang baru. Aplikasi tidak pernah menghapus atau membaca
    kembali salinan itu, dan salinan tidak ikut **Cadangkan semuanya**.
    Membatalkan: hapus pemanggilan `keepUnreadableCategorySettings` dan prop
    `unreadableRaw`; kunci yang sudah tertulis boleh dibiarkan.
    **Tes.** Tujuh tes unit baru (deteksi, salinan persis, penolakan salinan,
    tombol simpan mati pada render). Unit 2.116/2.116 (93 berkas) dan build
    produksi lulus. Dua kasus baru di `tests/keyword_pack_browser.py` (desktop
    dan HP) memeriksa isi unduhan, penolakan salinan, salinan sesudah simpan,
    dan muat ulang; keduanya hanya dijalankan CI.
    **Belum terbukti.** Tes browser belum dijalankan lokal (Playwright tidak
    terpasang). Aplikasi hanya tahu tombol unduh ditekan, bukan bahwa file
    benar-benar tersimpan di perangkat. Pemulihan cadangan lengkap masih bisa
    mengganti pengaturan rusak tanpa salinan samping (lewat pratinjau dan
    jurnalnya sendiri). Perangkat fisik, Safari asli dan Layar Utama.
  - [x] **b.** Kenali pengaturan dan cadangan dari versi Uangku yang lebih baru.
    **Selesai.** Ringkasan dan pengelola kategori menyarankan muat ulang dan
    melindungi pengaturan versi lebih baru dari simpan maupun pemulihan lengkap.
    Pemulihan mengenali nomor versi Uangku dan keluarga codec tabel yang lebih
    baru, termasuk ledger di dalam cadangan lengkap. Berkas rusak tetap mendapat
    pesan tidak terbaca dan detail teknis.
    **Tes.** Regresi pemulihan gagal sebelum perbaikan. Unit 2.008/2.008 (79
    berkas), build produksi, serta dua kasus Chromium cadangan lengkap (desktop
    dan HP) lulus. Pengaturan sintetis dengan penanda 8 dan field tambahan
    tetap persis sama setelah membuka pengelola dan mencoba memulihkan.
    **Belum terbukti.** Perangkat fisik, Safari asli dan instalasi Layar Utama.

  *File:* `src/lib/categorySettings.ts:68`, `src/lib/categorySettingsRescue.ts`,
  `src/hooks/useCategorySettings.tsx:58`, `src/components/CategoryManager.tsx:195`, `src/lib/fullBackup.ts:47`,
  `src/App.tsx:692`, `src/lib/fullBackup.test.ts`, `tests/full_backup_browser.py`.

- [x] **MW-103 — Pemberitahuan "versi baru tersedia"** (S)
  **Selesai.** Saat jendela kembali fokus, `src/hooks/useBuildUpdate.ts`
  mengambil `BUILD_INFO.json` dari direktori aplikasi dengan GET tanpa cache,
  cookie, referrer, data catatan, atau pengalihan. SHA publik 40 karakter
  dibandingkan dengan awalan commit build. Offline, preview tanpa manifest,
  berkas tidak valid, dan build lokal tanpa SHA diabaikan.
  **Keputusan.** Pengguna memilih “Muat ulang”. Aksi menunggu pemulihan atau
  penyimpanan, serta ditunda di halaman Impor agar pratinjau aman. Peringatan
  versi menunggu ruang/cadangan/mutasi dan mendahului anggaran. Di data contoh,
  aksi menyatu dengan kotak contoh. Privasi menjelaskan permintaan satu origin.
  **Tes.** Dua regresi Chromium gagal sebelum ada permintaan saat fokus.
  Setelah perubahan, 2.059 tes unit di 88 berkas dan build produksi lulus.
  Chromium desktop dan HP memeriksa manifest sintetis, awalan SHA, redirect,
  kegagalan, mode offline, urutan pengingat, dan isian yang masih terbuka.
  Seluruh 23 skenario UX lulus. Pada alamat berawalan `/uangku/`, dua kasus
  tambahan juga lulus dengan nol permintaan lintas origin. Isi ledger tetap
  sama setelah periksa versi maupun muat ulang.
  Pada PR #161, dua kasus WebKit gagal karena Playwright WebKit menolak
  respons 302 buatan. Tes kini menyajikan HTML produksi yang sama di server
  loopback. Server mengirim 302 sungguhan untuk dua tujuan, satu pada origin
  aplikasi dan satu pada port berbeda. Pada Chromium desktop dan HP di
  `/uangku/`, masing-masing delapan GET mencapai manifest. Kedua tujuan
  pengalihan menerima nol permintaan. Header GET bebas cookie dan referrer.
  Pada `540eb5b`, Chromium dan Firefox lulus. Di WebKit, kedua kasus
  melaporkan dua diagnostik jaringan lewat `pageerror` sesudah pengalihan
  ditolak. Untuk setiap respons 302, tes memeriksa bahwa `fetch` ditolak.
  Selama permintaan itu, tes menerima paling banyak satu diagnostik WebKit
  dengan nama dan URL manifest yang cocok persis. Galat JavaScript dan penolakan
  promise yang tidak ditangani dicatat tersendiri sampai sesudah muat ulang.
  **Belum terbukti.** Tab lama pada perangkat fisik saat publikasi berganti.
  *File:* `src/App.tsx` (`versionNotice`), `src/components/PrivacyNotice.tsx`,
  `tests/ux_browser.py:334,359` (`loopback_origin`, `build_update_case`).

- [x] **MW-104 — Jurnal pemulihan yang tidak terbaca disisihkan, bukan mengunci aplikasi** (S)
  Bila `uangku:full-restore:v1` tidak bisa dibaca, aplikasi tetap di "Data lama
  dilindungi · pemulihan diperlukan" selamanya. Muat ulang, cadangan lengkap,
  pemulihan, dan "Ganti data tersimpan dengan dompet kosong" semuanya gagal
  (dengan aman: catatan sama persis); hanya unduhan salinan mentah yang jalan.
  Kemungkinannya sangat kecil karena jurnal ditulis dalam satu langkah; bentuk
  jurnal dari versi aplikasi yang lebih baru akan terkunci dengan cara yang sama.
  *Perbaikan:* pindahkan teks jurnal ke kunci samping (tidak dihapus), lepaskan
  status terkunci aplikasi, dan tampilkan pemberitahuan bahwa data tersimpan
  tidak diubah dan pengaturan kategori mungkin berasal dari pemulihan yang
  terputus.
  *File:* `src/lib/fullRestoreStorage.ts:53-62,73-82`,
  `src/hooks/useLedgerStorage.ts`, tes terkait.
  *Selesai 2 Des 2026:* jurnal `uangku:full-restore:v1` yang tidak terbaca
  (bukan JSON, bentuk salah, bentuk dari versi lain, atau di atas 2 MiB) kini
  disalin apa adanya ke `uangku:full-restore-unreadable:v1:1` (lalu `:2`
  sampai `:8`), salinannya dibaca ulang, baru jurnalnya dilepas. Catatan dan
  pengaturan kategori tidak disentuh; tidak ada yang dibatalkan atau
  dilanjutkan atas dasar jurnal yang tidak terbaca. Pemindahan terjadi di
  `recoverProfile`, jadi hanya di bawah kedua kunci penulis dan sesudah
  pemeriksaan versi catatan: bila catatan berasal dari Uangku yang lebih
  baru, tidak ada yang ditulis. Sesudah itu simpan, **Cadangkan semuanya**,
  dan pemulihan berjalan lagi. Pemberitahuan "Catatan pemulihan yang tidak
  terbaca telah disisihkan. Data tersimpan tidak diubah. Pengaturan kategori
  mungkin berasal dari pemulihan yang terputus…" tampil di semua halaman
  sampai **Mengerti** ditekan; tab lain ikut menampilkannya.
  Bila salinan tidak bisa disimpan (ruang penuh, atau kedelapan tempat sudah
  berisi teks lain), jurnal tetap di tempatnya dan aplikasi tetap terlindung
  dengan pesan lama, persis seperti sebelum MW ini.
  *Keputusan agen (atas keputusan pemilik 2 Des 2026: kerjakan tanpa
  menunggu; ini menambah tempat simpan):* (1) kunci samping bernomor, bukan
  satu kunci, supaya jurnal kedua tidak menimpa yang pertama; aplikasi tidak
  pernah menghapus atau menulis ulang isinya. (2) Teks yang sama dengan isi
  sebuah tempat memakai tempat itu lagi, supaya percobaan yang terputus
  sesudah menyalin tidak menggandakan salinan. (3) **Mengerti** hanya
  menulis hitungan ke `uangku:full-restore-unreadable:v1:seen` di bawah
  kunci pengaturan kategori; teks yang disisihkan tetap ada. Kunci-kunci ini
  tidak ada pada profil yang tidak pernah mengalaminya dan tidak ikut dalam
  cadangan. (4) Jurnal berbentuk versi lebih baru ikut disisihkan, sesuai
  entri ini. Membatalkan: hapus `setAsideJournal` dari `recoverProfile`;
  kunci samping yang sudah ada tidak dibaca oleh bagian lain.
  *Tes:* `src/lib/fullRestoreStorage.test.ts` (9 kasus baru: teks dipindah
  utuh, simpan/cadangan/pemulihan jalan lagi, salinan ditolak, jurnal gagal
  dilepas lalu dicoba ulang, delapan tempat penuh, catatan versi lebih baru,
  jurnal sah tetap diselesaikan cara lama, hitungan pemberitahuan) dan
  `src/lib/persistence.test.ts` (2 kasus). Kasus MW-88a yang mengharapkan
  jurnal `{` tetap menolak diganti, karena itulah perilaku yang diubah.
  Tes browser: `tests/full_backup_browser.py` (muat ulang dengan jurnal `{`:
  pemberitahuan, pasangan tersimpan sama persis, **Mengerti**, cadangan
  lengkap terunduh, bertahan sesudah muat ulang) dan
  `tests/category_browser.py` (`merchant_rule_recovery` kini menolak
  salinan di kedua tab supaya keadaan "sedang diperiksa" tetap teruji).
  **Belum terbukti.** Tes browser hanya dijalankan CI, tidak di laptop.
  Jurnal rusak pada perangkat sungguhan belum pernah teramati. Tab yang
  pandangan `localStorage`-nya tertinggal bisa menyisihkan jurnal yang sama
  dua kali (hasilnya sama); kemungkinan ia melepas jurnal sah yang ditulis
  tab lain tepat sesudahnya tidak diuji. Jurnal di atas 2 MiB pada
  penyimpanan yang hampir penuh tetap mengunci.

- [x] **MW-105 — Unduhan cadangan di HP**
  Sebelum butir a, tautan blob dicabut 1 detik setelah klik. Cadangan
  dicatat berhasil saat unduhan dimulai. Apakah HP benar-benar
  gagal menyimpan file **belum terbukti**: di Chromium desktop (juga dengan
  emulasi HP dan file 3,5 MB) unduhan selalu selesai.
  - [x] **a.** Unduhan dari aplikasi dan ekspor pengaturan kategori memakai
    `downloadText` yang mencabut URL blob sesudah 60 detik. Di Chromium
    dengan lebar 390 px, kedua tautan memuat isi file yang diunduh pada
    59.999 ms dan telah dilepas pada 60.000 ms. Dua kasus itu gagal pada
    build sebelumnya. Pengujian memakai jam browser terkontrol.
  - [x] **b.** (pemilik) Jalankan cadangkan → pulihkan sekali di iPhone (Safari dan
    Layar Utama) dan Android; catat hasilnya di `STATUS.md`.
    *Hasil (dari pemilik, 3 Desember 2026):* **Cadangkan semuanya** lalu
    **Pulihkan** sudah dicoba di HP milik pemilik dan berjalan normal.
    *Belum terbukti:* perangkat dan browser yang dipakai tidak disebut. Apakah
    Safari iPhone, mode Layar Utama, dan Android semuanya dicoba tidak
    diketahui. Tidak ada bukti tangkapan layar.
  - [x] **c.** (S–M) Bila `navigator.canShare({files})` tersedia, tawarkan "Bagikan /
    simpan ke Files"; unduhan biasa tetap ada.
    **Selesai.** Menu akun (avatar di bilah atas, semua lebar layar) memuat
    tombol **Bagikan / simpan ke Files** tepat di bawah **Cadangkan semuanya**,
    hanya bila browser menjawab `canShare` benar untuk file JSON dan
    `navigator.share` ada. Tombol itu membuat cadangan lengkap yang sama lewat
    controller (`exportFullBackup`, hanya membaca) dan menyerahkannya ke menu
    Bagikan perangkat sebagai `uangku-lengkap-<tanggal>-<jam>.json`; tidak ada
    unduhan yang ikut dimulai. **Cadangkan semuanya** tidak berubah. Logika
    berbagi ada di `src/lib/shareFile.ts`.
    **Keputusan agen.** (1) Tombol terpisah di menu, bukan pengganti unduhan,
    dan tidak muncul sama sekali di browser yang tidak bisa berbagi file JSON,
    supaya tampilan dan alur lama tidak berubah di sana. (2) Menu Bagikan yang
    selesai dicatat sebagai "Cadangan terakhir" seperti unduhan yang dimulai;
    yang dibatalkan atau ditolak tidak dicatat. Ini memakai kunci
    `uangku:last-backup:v1` yang sudah ada, tanpa format atau tempat simpan
    baru. (3) Bila browser menolak karena ketukan pertama sudah terpakai saat
    file disiapkan (`NotAllowedError`), pemberitahuan menawarkan **Bagikan
    sekarang** untuk file yang sama, satu kali; penolakan berikutnya
    dilaporkan sebagai gagal dengan arahan memakai unduhan. (4) Tombol tidak
    ditambahkan ke bilah sisi desktop: MW ini tentang HP, dan menu akun
    tersedia di semua lebar.
    **Tes.** `src/lib/shareFile.test.ts` (6 tes: file yang dibangun, syarat
    penawaran, isi yang diserahkan, tiga jenis penolakan). Tes browser
    `share-backup-mobile` (390 px) dan `share-backup-desktop-dark` di
    `tests/category_browser.py` memakai menu Bagikan tiruan: tombol tidak ada
    tanpa dukungan browser; batal dan tolak tidak mencatat cadangan; ketukan
    ulang menyerahkan satu file; isinya sama byte demi byte dengan hasil
    **Cadangkan semuanya**; berbagi tidak memulai unduhan; data keuangan
    tersimpan tidak berubah.
    **Belum terbukti.** Menu Bagikan sungguhan di iPhone (Safari dan Layar
    Utama) dan Android belum pernah dicoba (MW-105b): tes hanya memakai
    tiruan. Chrome Android kemungkinan menolak file `.json` di `canShare`,
    sehingga tombolnya tidak muncul di sana dan unduhan biasa tetap satu-satunya
    jalan. Browser hanya melaporkan menu Bagikan selesai, bukan bahwa file
    benar-benar tersimpan. Apakah Safari menerima `share` sesudah cadangan
    disiapkan tanpa ketukan kedua belum diketahui. Tes browser hanya
    dijalankan CI, tidak di laptop.
  - [x] **d.** (S) — **butuh keputusan** "Uji file cadangan": pilih file yang sudah
    disimpan, validasi tanpa menulis, bandingkan dengan catatan tersimpan.
    Mengubah batasan yang diterima di MW-06.
    **Selesai.** Menu akun (avatar di bilah atas, semua lebar layar) memuat
    **Uji file cadangan** di bawah **Pulihkan cadangan**. Sesudah file
    dipilih, jendela **Hasil uji file cadangan** menyebut: apakah file terbaca
    oleh pembaca yang sama dengan pemulihan (`parseRestoreFile`); jenisnya
    (cadangan lengkap atau transaksi saja) dan jumlah dompet, transaksi,
    kategori, aturan; lalu perbandingan dengan catatan tersimpan: sama persis,
    atau jumlah dan tanggal terbaru di kedua sisi, berapa catatan yang hanya
    ada di browser, dan berapa transaksi yang hanya ada di file. File yang
    ditolak pemulihan dilaporkan "tidak lolos uji" dengan kalimat penolakan
    yang sama. Bila pengaturan kategori di browser ditulis versi aplikasi
    lebih baru (pemulihan cadangan lengkap ditolak di sana), hasil uji berkata
    file terbaca tetapi belum bisa dipulihkan di browser ini. Logika ada di
    `src/lib/backupFileCheck.ts`.
    **Keputusan agen.** (1) Dikerjakan (keputusan pemilik 2 Desember 2026:
    butir "butuh keputusan" langsung dikerjakan dengan pilihan paling aman).
    (2) Uji ini tidak menulis apa pun: tidak ada kunci penyimpanan baru, dan
    "Cadangan terakhir" (`uangku:last-backup:v1`) tidak ikut diperbarui
    walaupun file terbukti sama persis. Batasan MW-06 jadi tidak diubah di
    data, hanya dilengkapi: pengguna kini bisa memeriksa sendiri file yang
    tersimpan. Mencatat hasil uji bisa ditambahkan nanti tanpa mengubah format.
    (3) "Sama persis" berarti isi file, sesudah dibaca dan ditulis ulang
    dalam bentuk baku, sama dengan cadangan lengkap yang dibuat saat itu lewat
    controller (`exportFullBackup`, hanya membaca); untuk file transaksi saja
    yang dibandingkan hanya dompet dan transaksi. Beda spasi atau urutan
    penulisan tidak dihitung beda. (4) Bila tidak sama persis, yang dihitung
    adalah keberadaan catatan (aturan yang sama dengan dialog pemulihan,
    `compareRestore`, dibaca dua arah). Peringatan hanya muncul bila browser
    punya catatan yang tidak ada di file, atau isinya berbeda. (5) Uji ditolak
    selama ada penyimpanan berjalan atau pekerjaan belum tersimpan, karena
    pembandingnya catatan tersimpan. Dengan data contoh atau data tersimpan
    yang tidak terbaca, file tetap divalidasi tetapi tidak dibandingkan isinya.
    Begitu juga bila cadangan pembanding tidak bisa dibuat (misalnya tab lain
    baru saja menyimpan): "sama persis" tidak pernah diklaim tanpa bukti dari
    controller, termasuk untuk file transaksi saja; yang dilaporkan hanya
    keberadaan catatan.
    (6) Tombol hanya di menu akun, tidak di bilah sisi desktop, seperti butir c.
    **Tes.** `src/lib/backupFileCheck.test.ts` (12 tes: sama persis, beda
    spasi, catatan hanya di browser, hanya di file, catatan diubah, pengaturan
    berbeda, file transaksi saja, file ditolak, data contoh dan data tidak
    terbaca, browser kosong, pembanding tidak tersedia, pengaturan versi lebih
    baru). Tes browser `check-backup-file-mobile` (390 px)
    dan `check-backup-file-desktop-dark` di `tests/category_browser.py`: file
    dari **Cadangkan semuanya** dan **Cadangkan transaksi saja** dilaporkan
    sama persis; file dengan pengaturan kategori berbeda dan file terpotong
    dilaporkan sesuai; seluruh isi `localStorage` sama sebelum dan sesudah
    tiap uji; kontras dan luapan jendela hasil diperiksa, termasuk nama file
    panjang tanpa spasi.
    **Belum terbukti.** Pemilih file di iPhone (Safari dan Layar Utama) dan
    Android belum pernah dicoba (MW-105b); di sana file yang disimpan lewat
    menu Bagikan harus bisa dipilih dari aplikasi File. Uji hanya membuktikan
    file yang dipilih terbaca saat itu, bukan bahwa file itu tetap ada atau
    tersimpan di tempat yang aman. Cadangan dari versi aplikasi lama yang
    isinya sama bisa dilaporkan "tidak sama persis" bila bentuk bakunya
    berubah; itu belum diuji dengan file lama sungguhan. Catatan yang sama
    tetapi diubah tidak ditunjukkan satu per satu. Tes browser hanya
    dijalankan CI, tidak di laptop.

- [x] **MW-106 — Batas pembaca PDF dan XLSX agar file rusak tidak membekukan tab** (S)
  File impor tidak bisa menjalankan kode atau merusak data menurut peninjau
  pertama (bom zip ditolak sebelum dibuka, tidak ada jalur XSS; dua pemeriksaan
  itu tidak diulang pemeriksa), tetapi pembacaan berjalan di thread utama.
  Diukur pemeriksa di Node pada pembaca milik aplikasi, bukan di tab browser:
  PDF 1,3 KB dengan 1.600 rentang peta karakter menahan pembacaan 15,9 detik
  (`src/lib/pdfText.ts:482-502`, ±10 ms per rentang), dan XLSX 49,6 KB berisi
  28,8 MiB sel kosong diterima setelah 11,2 detik. Di browser, peninjau pertama
  mengukur 2,9 detik untuk PDF 400 rentang dan 8,6 detik untuk XLSX 53 KB
  berisi 31 MiB sel kosong. Hanya terjadi pada file yang rusak atau sengaja
  dibuat jahat.
  - [x] **a.** Pembaca PDF membatasi pemetaan hingga 65.536 kode per font
    (seluruh ruang kode Identity dua byte) dan 262.144 per dokumen.
    Pemetaan berulang tetap menghabiskan batas. Font yang dirujuk beberapa
    halaman dibaca sekali. Jika batas terlampaui, impor berhenti dengan
    "Peta karakter PDF tidak valid." sebelum rentang berikutnya diperluas.
    Tes memakai batas kecil untuk memeriksa kedua jenis rentang, kode
    tunggal, beberapa font, batas persis, dan pemakaian ulang antarhalaman.
  - [x] **b.** Impor Ziraat dan impor umum memeriksa jumlah sel di seluruh
    worksheet sebelum membentuk pohon XML lembar atau baris transaksi.
    Batas 500.000 sel per buku kerja memberi ruang untuk ekspor 50.000
    transaksi dengan beberapa kolom. Sel kosong dan sel dengan prefiks
    namespace ikut dihitung. Teks mirip tag di dalam komentar atau CDATA
    dilewati. Jika terlampaui, aplikasi meminta periode mutasi lebih singkat.
    Tes menggunakan anggaran empat sel, termasuk batas bersama dua lembar.
  - [x] **c.** (M, opsional) Pembacaan file di Web Worker.
    **Selesai.** PDF Bank Jago, Excel Ziraat, dan file impor umum (CSV, TSV,
    XLSX) kini dibaca di Web Worker, bukan di thread halaman. Selama file
    dibaca, halaman tetap bisa digulir dan tulisan "Membaca mutasi…" /
    "Membaca…" benar-benar tampil. Pembacaan yang tidak selesai dalam 60 detik
    dihentikan dengan pesan "File terlalu lama dibaca, jadi pembacaan
    dihentikan. Catatanmu tidak berubah. Coba ekspor ulang dari bank dengan
    periode yang lebih pendek." Worker juga dihentikan bila pengguna mengganti
    format atau dompet, atau meninggalkan halaman impor. Worker hanya mengubah
    isi file menjadi pratinjau: tidak membaca atau menulis penyimpanan, dan
    penyimpanan tetap lewat controller seperti sebelumnya. Pesan penolakan
    pembaca (misalnya "Peta karakter PDF tidak valid.") sampai ke layar tanpa
    berubah. Logika ada di `src/lib/fileRead.ts`; worker di
    `src/lib/fileRead.worker.ts`, dimulai dari `src/lib/fileReadThread.ts`.
    **Keputusan agen.** (1) Dikerjakan walau bertanda opsional (keputusan
    pemilik 2 Desember 2026). (2) Worker disisipkan ke dalam `index.html`
    (`?worker&inline`), bukan file terpisah: aplikasi tetap satu file, dan mode
    offline (yang hanya menyimpan halaman) tetap bisa mengimpor. Akibatnya kode
    pembaca ada dua kali di halaman: `dist/index.html` naik dari 977,78 kB ke
    1.106,27 kB (gzip 285,28 kB ke 323,35 kB). (3) Bila worker tidak bisa
    dimulai atau tidak bisa bertukar pesan (browser lama, worker diblokir),
    file dibaca di thread halaman seperti sebelum MW ini, tanpa batas waktu.
    (4) Batas 60 detik dipilih jauh di atas waktu baca file yang masih dalam
    batas ukuran 8 MB dan 500.000 sel; angkanya satu konstanta dan mudah
    diubah. (5) Isi file disalin ke worker, tidak dipindahkan, supaya jalur
    cadangan di butir (3) dan pembacaan ulang CSV saat pemisah diganti tetap
    punya datanya. (6) Pratinjau tetap diperiksa terhadap catatan terbaru
    sesudah worker menjawab (`acceptPreview`), jadi perubahan dari tab lain
    selama file dibaca tidak terlewat. (7) Yang dipindahkan hanya pembacaan
    file. Menyusun pratinjau impor umum dari tabel yang sudah terbaca,
    membaca ulang CSV saat pemisah diganti, dan pembacaan cadangan JSON tetap
    di thread halaman; semuanya sudah dibatasi 50.000 baris atau ukuran file.
    **Tes.** `src/lib/fileRead.test.ts` (7 tes dengan worker tiruan yang
    menyalin pesan seperti `postMessage`: hasil sama dengan pembacaan langsung
    untuk CSV, XLSX, dan PDF Jago sintetis; isi file tetap ada pada pemanggil;
    pesan penolakan pembaca; jalur cadangan bila worker tidak ada, gagal
    dimuat, atau menolak pesan; batas waktu; pembatalan). Tes browser
    `tests/jago_browser.py`: impor PDF di desktop dan HP kini memastikan
    jawaban datang dari worker (dihitung lewat pembungkus `Worker`), dan kasus
    baru `jago-pdf-reads-without-worker` memblokir `Worker` lalu memastikan
    impor dan pesan penolakan tetap jalan. Di luar CI, build produksi dicoba
    sekali di Chrome laptop dengan data sintetis (desktop dan 390 px): PDF
    Jago, PDF bukan Jago, dan CSV umum dijawab worker; dengan `Worker`
    diblokir ketiganya tetap terbaca; tanpa galat halaman.
    **Belum terbukti.** Tidak ada file sintetis yang masih lambat sesudah
    butir a dan b, jadi "halaman tetap bisa dipakai selama file dibaca lama"
    dan batas 60 detik hanya diuji dengan worker tiruan, bukan diukur di
    browser. Firefox dan WebKit hanya dijalankan CI. iPhone dan Android
    sungguhan belum dicoba. HP yang sangat lambat dengan file besar yang sah
    bisa terkena batas 60 detik; itu belum diukur. Bila MW-107 (CSP) dipakai,
    kebijakannya harus mengizinkan worker dari `blob:`; tanpa itu impor jatuh
    ke jalur cadangan di thread halaman.

- [x] **MW-107 — Content-Security-Policy** (S, opsional)
  Halaman tidak punya CSP. CSP meta berbasis hash terbukti jalan dengan build
  sekarang tanpa pelanggaran (disuntikkan di browser uji). Perlindungannya lebih
  kecil dari kesan pertama: tidak menahan skrip di path lain pada origin yang
  sama (`zayyan353.github.io`), dan tidak menahan navigasi yang membawa data di
  URL. Hanya origin terpisah (domain sendiri atau akun lain) yang menghapus
  risiko origin bersama; itu butuh pindah data lewat cadangan dan pemulihan,
  dan keputusan pemilik. Hash harus dihitung setelah `vite-plugin-singlefile`
  menyisipkan skrip. Bila MW-103 atau MW-114 dipakai, `connect-src` menjadi
  `'self'`.
  *File:* langkah pasca-build di `vite.config.ts`, tes browser (tidak ada
  pelanggaran selama alur dasar; `fetch` ke host lain diblokir).
  *Selesai (8 Desember 2026).* `scripts/csp.ts` (plugin Vite, dipasang sesudah
  `viteSingleFile()` dengan `generateBundle` urutan `post`) menyisipkan
  `<meta http-equiv="Content-Security-Policy">` tepat sesudah `<meta charset>`
  di `dist/index.html`. Kebijakannya: `default-src 'none'`; `script-src` dan
  `style-src` hanya hash SHA-256 dari dua skrip sebaris (bootstrap tema dan
  aplikasi) dan dua gaya sebaris; `img-src 'self' data: blob:`;
  `connect-src 'self'` (BUILD_INFO.json); `manifest-src 'self'`;
  `worker-src 'self' blob:` (sw.js dan worker baca berkas, yang dibuat Vite dari
  `blob:`); `base-uri`, `form-action`, `object-src` `'none'`. Tanpa
  `'unsafe-inline'`/`'unsafe-eval'`. Gaya dari React (`style={}`) dipasang
  lewat CSSOM, jadi tidak diblokir. Plugin menolak build bila masih ada skrip
  atau stylesheet eksternal (berarti hash dihitung sebelum singlefile) atau CSP
  sudah ada. `pages.yml` tidak mengubah `index.html` sesudah build, jadi hash
  tetap cocok di situs.
  *Keputusan agen (mudah dibatalkan: lepas `cspPlugin()` dari
  `vite.config.ts`).* Tidak ada pindah origin; itu tetap keputusan pemilik dan
  tidak diperlukan untuk CSP ini. `frame-ancestors` tidak bisa lewat meta.
  *Tes:* `scripts/csp.test.mjs` (hash tepat isi sebaris, posisi meta, menolak
  build sebelum singlefile, urutan plugin). `tests/browser_support.py`: setiap
  halaman uji melaporkan `securitypolicyviolation` lewat konsol ke
  `CSP_VIOLATIONS`. `tests/browser_smoke.py` grup baru `csp`: meta ada tanpa
  `unsafe-*`, `fetch` ke host lain ditolak dan tercatat sebagai pelanggaran
  `connect-src`, dan grup sebelumnya (desktop, HP, regresi, pemakaian harian,
  impor) tanpa pelanggaran. Enam pemanggilan `wait_for_function` di tes memakai
  ekspresi string yang dievaluasi Playwright lewat `eval` (diblokir CSP); kini
  berupa fungsi panah, maknanya sama. CI WebKit menemukan satu dampak nyata:
  WebKit memberi gaya sebaris pada bagian dalam `<select>` (elipsis teks yang
  terpotong) dan CSP memblokirnya, jadi "Oktober 2..." tampil "Oktober 202".
  Karena itu `style-src-attr 'unsafe-inline'` diizinkan (hanya atribut style;
  skrip dan elemen `<style>` tetap lewat hash, `url()` tetap dibatasi
  `img-src`); tangkapan layar WebKit dengan dan tanpa CSP kini identik.
  Tangkapan layar di smoke memakai `caret="initial"`, dan grup `csp`
  mengabaikan `style-src-elem` tanpa berkas sumber: keduanya `<style>` sisipan
  Playwright di WebKit, bukan dari halaman. `connect-src` mendapat `blob:` karena tes
  tautan unduh membaca ulang `blob:` buatan halaman lewat `fetch`; blob hanya
  berisi data yang dibuat halaman itu sendiri, jadi tidak membuka jalan ke host
  lain. `scripts/csp.test.mjs` 4 tes; `npm test`, `npm run build`, `npx knip`
  lulus. Semua suite browser di tiga kelompok CI dijalankan lokal di Chromium
  terhadap build ber-CSP dengan log pelanggaran sementara: putaran pertama
  menemukan dua `connect-src blob` dan satu `script-src eval` (keduanya dari
  kode tes, bukan aplikasi; `dist` tidak berisi `eval`/`Function(`) dan tiga
  kasus gagal; sesudah perbaikan kelompok 1 (smoke 42 skenario + grup `csp`,
  recovery 30, ux 33, tema 23), kelompok 2 (57, 15, 10, 9, 18) dan kelompok 3
  lulus semua, dengan satu-satunya pelanggaran adalah `fetch` ke host lain yang
  sengaja diuji.
  Di WebKit lokal (build ber-CSP, log pelanggaran sementara) ketiga kelompok
  suite CI lulus; pelanggaran yang tercatat hanya `fetch` ke host lain yang
  disengaja dan 193 `style-src-elem` yang semuanya tanpa berkas sumber
  (sisipan Playwright).
  *Belum terbukti:* Firefox (hanya CI); Safari sungguhan; situs terbit dan PWA yang
  sudah terpasang (service worker lama menyajikan `index.html` lama sampai
  pembaruan berikutnya); pelanggaran di dalam worker tidak tertangkap pencatat
  (hanya dokumen).

- [x] **MW-108 — Cadangan berfrasa sandi** (M, opsional) — **butuh keputusan**
  Cadangan lengkap adalah JSON yang bisa dibaca siapa pun yang memegang filenya
  (sudah disebut di Privasi). Enkripsi dengan WebCrypto murah (PBKDF2 600.000
  putaran 119–176 ms; AES-GCM 17–24 ms pada catatan ±3,5 juta karakter, dua
  pengukuran) dan tanpa
  dependensi baru. Risikonya: frasa sandi yang terlupa membuat cadangan tidak
  bisa dibuka. Ekspor polos tetap bawaan; versi aplikasi lama menolak amplop
  terenkripsi.
  *Selesai (3 Desember 2026).* Menu akun punya tombol baru **Cadangkan dengan
  frasa sandi**. Dialognya meminta frasa sandi dua kali (minimal 8 karakter,
  tanpa spasi di awal/akhir) dan memperingatkan bahwa frasa sandi yang
  terlupa tidak bisa dipulihkan. Isinya cadangan lengkap yang sama dengan
  “Cadangkan semuanya”, dibungkus amplop JSON
  `{"app":"uangku-cadangan-terenkripsi","version":1,"kdf":"PBKDF2-SHA-256","iterations":600000,"salt","iv","data"}`
  (`src/lib/backupPassphrase.ts`): PBKDF2-SHA-256 600.000 putaran ke kunci
  AES-GCM 256 bit, salt 16 byte dan IV 12 byte baru per file. Filenya
  `uangku-lengkap-berfrasa-sandi-….json` dan dihitung sebagai “Cadangan
  terakhir” seperti unduhan polos. **Pulihkan cadangan** dan **Uji file
  cadangan** mengenali amplop ini, menanyakan frasa sandinya, lalu meneruskan
  teks yang terbuka ke jalur yang sama dengan file polos (pratinjau,
  perbandingan, `persistCandidate` lewat controller dengan Web Locks dan
  token). Frasa sandi salah: dialog tetap terbuka dengan pesan, tidak ada yang
  ditulis. Batas ukuran file amplop ±42,7 MiB (base64 dari 32 MiB); isi yang
  terbuka tetap dibatasi 32 MiB oleh parser lama.
  *Keputusan agen (keputusan pemilik 2 Desember 2026: kerjakan tanpa
  menunggu).* Opsi yang diambil sesuai entri: ekspor polos tetap bawaan dan
  tidak berubah satu byte pun; enkripsi hanya bila dipilih per cadangan.
  Tidak ada tempat simpan baru dan frasa sandi tidak disimpan di mana pun.
  Cadangan otomatis ke file (MW-100d) tetap polos karena menulis tanpa
  interaksi. Versi lama aplikasi membaca amplop sebagai file tak dikenal dan
  menolaknya (`readLedgerEnvelope` melempar), jadi tidak bisa menerapkannya;
  parser versi ini juga menolak amplop yang belum dibuka dengan kalimatnya
  sendiri. Header yang diubah (putaran di luar 100.000–10.000.000, salt/IV
  bukan 16/12 byte, kolom asing) ditolak sebelum menurunkan kunci. Amplop
  versi lebih baru mendapat pesan “versi lebih baru”. Privasi menyebut tombol
  ini.
  *Tes.* `src/lib/backupPassphrase.test.ts` (9 tes): roundtrip byte-identik
  dan hasil `parseRestoreFile` sama dengan file polos; 600.000 putaran serta
  salt/IV berbeda per file; frasa salah, ciphertext/header diubah, kolom
  asing, putaran di luar batas, base64 rusak ditolak; versi lebih baru;
  parser sekarang dan pembaca ledger lama menolak amplop; aturan frasa sandi.
  `npm test` 113 file / 2306 tes lulus, `npm run build` lulus.
  `tests/full_backup_browser.py` (lewat `category_suite_case`) menambah:
  frasa tidak sama ditolak, unduhan amplop tanpa teks catatan yang terbaca,
  frasa salah tidak membuka dan tidak menulis, frasa benar membuka pratinjau
  “Pulihkan cadangan lengkap?” dengan perbandingan yang sama, Batal tidak
  menulis. Tes browser hanya dijalankan CI.
  *Belum terbukti.* Waktu PBKDF2 di HP lambat dan Safari iPhone sungguhan.
  “Uji file cadangan” untuk file berfrasa sandi hanya diuji lewat kode
  bersama, belum lewat tes browser. Kekuatan perlindungan bergantung pada
  frasa sandi yang dipilih pengguna; tidak ada pengukur kekuatan.

- [ ] **MW-109 — Kapasitas jangka panjang** — **butuh keputusan**
  30,7% karakter catatan 10.000 baris adalah id entri dan fakta yang membawa
  UUID impor (±111 karakter per baris); deflate mengecilkannya 4,08× menurut
  peninjau pertama dan 5,33× pada pengulangan pemeriksa. Codec juga
  membuang nilai bawaan kolom begitu satu baris berbeda
  (`src/lib/sourceCodec.ts:60,147`): satu transaksi manual pada catatan 10.000
  baris satu dompet menambah 150.057 karakter.
  - [x] **a.** (M) Id lebih pendek untuk impor **baru**; id lama tidak disentuh.
    *Selesai 3 Des 2026:* impor bank baru memakai id kelompok 12 karakter
    `0-9a-z` (±62 bit acak dari `crypto.getRandomValues`) menggantikan UUID 36
    karakter (`src/lib/importBatchId.ts`, dipakai `RecoveryImportView`). Id ini
    ikut di id fakta `sf:<id>:<n>`, id entri `entry:<sourceKey>:<id>`,
    `importBatch`, `stmt:<id>` dan `base:<id>`. Sebelum dipakai, id dicek
    terhadap semua id kelompok yang sudah tersimpan (pernyataan, fakta,
    baseline, entri, anotasi); 16 kali bentrok berturut-turut menolak impor
    dengan pesan, bukan menulis. Id lama tidak ditulis ulang. Bentuk data,
    codec, kunci `localStorage`, dan validasi tidak berubah (validasi sudah
    menerima teks id apa pun ≤200 karakter), jadi versi lama aplikasi tetap
    membaca catatan baru.
    *Keputusan agen (mudah dibatalkan, keputusan pemilik 2 Des 2026):* panjang
    12 karakter base-36; struktur id fakta/entri tetap supaya tidak ada pembaca
    yang berubah. Kembali ke UUID cukup dengan mengganti satu baris di
    `RecoveryImportView`. Revisi codec (nilai terbanyak sebagai bawaan) tidak
    disentuh.
    *Tes:* `src/lib/importBatchId.test.ts` (6 kasus: bentuk id, rejection
    sampling, menghindari id tersimpan, mengenali UUID lama, impor pendek di
    samping impor UUID lama dengan id lama utuh dan roundtrip cadangan + codec,
    ukuran). Ukuran 1.000 baris sintetis lewat `serializeSourceWire`: 280.377 →
    232.278 karakter (−48.099, −17,2%). `npm test` 114 file / 2.312 tes lulus;
    `npm run build` lulus. `tests/source_browser.py` kini memeriksa id
    kelompok 12 karakter pada impor lewat layar (hanya dijalankan CI).
    *Tinjauan 3 Des 2026:* id kelompok kini dibuat sebelum pratinjau tampil;
    sebelumnya, bila pembuatan id gagal, pratinjau sudah tampil dengan id lama
    atau kosong. Kini gagal berarti tidak ada pratinjau, jadi tidak ada yang
    bisa disimpan. `npm test` 114 / 2.312 lulus; `npm run build` lulus.
    *Belum terbukti:* penghematan pada catatan 10.000 baris asli (pengukuran
    di atas sintetis); tes browser belum dijalankan lokal.
  - [ ] **b.** (L) Pindah ke IndexedDB atau simpan terkompresi, dengan migrasi dan
    aturan Web Locks serta token yang sama.
    - [x] **b1.** Kerangka migrasi ke IndexedDB, **mati secara bawaan**.
      *Selesai 3 Des 2026:* `src/lib/ledgerCopyMigration.ts` (belum dipakai
      aplikasi; tidak ada kode produksi yang mengimpornya). `copyLedger`
      menyalin teks `uangku:v1` apa adanya ke IndexedDB (`uangku-ledger`),
      membaca ulang salinannya, dan baru menyatakan berhasil bila sama byte demi
      byte dan sama sebagai catatan tervalidasi. `localStorage` hanya dibaca:
      `uangku:v1` tidak ditulis, diubah, atau dihapus, jadi tetap jadi salinan
      yang bisa dibaca versi lama. Penyalinan dan saklar berjalan di dalam
      `LEDGER_LOCK` dengan klaim teks dasar MW-162; klaim yang ditolak, jurnal
      pemulihan lengkap yang tertunda, data yang tidak terbaca atau dari versi
      lebih baru, dan browser tanpa klaim Web Locks semuanya menolak tanpa
      menulis. Salinan menyimpan SHA-256 teks sumbernya:
      `chooseLedgerSource` melapor `diverged` (bukan memilih diam-diam) bila
      `uangku:v1` berubah sesudah dipindah, misalnya oleh tab versi lama.
      Saklar `uangku:ledger-source:v1` hanya dinyalakan `switchToCopy` bila
      salinan cocok dengan teks sekarang; tanpa saklar aplikasi selalu membaca
      `localStorage`. Jalan balik: `switchToLocalStorage` menghapus saklar,
      tetapi menolak (`needs-write-back`) bila salinan berisi perubahan yang
      belum ada di `uangku:v1`.
      *Keputusan agen (keputusan pemilik 2 Des 2026; opsi paling aman dan
      mudah dibatalkan):* IndexedDB, bukan kompresi di `localStorage`, karena
      kompresi di kunci yang sama membuat versi lama tidak bisa membaca catatan.
      Seluruh penyimpanan sekarang membaca `localStorage` secara sinkron
      (`readStored`, `checkRemote`, `recoverProfile`, ekspor cadangan), jadi
      menyalakan IndexedDB menyentuh semua jalur itu; itu tidak dikerjakan
      dalam PR ini supaya data asli tidak dipertaruhkan. Membatalkan PR ini
      cukup menghapus dua file baru.
      *Tes:* `src/lib/ledgerCopyMigration.test.ts` (16 kasus: salinan byte
      demi byte tanpa satu pun tulisan ke `localStorage`, format v1 lama yang
      diberi spasi tetap persis, browser kosong, data rusak/versi lebih baru
      tidak disalin, salinan yang berbeda saat dibaca ulang, gagal tulis,
      klaim MW-162 dipegang tab lain, jurnal pemulihan (saat menyalin dan
      saat menyalakan saklar), tanpa klaim, saklar
      mati mengabaikan salinan, nyala lalu kembali, tab versi lama menyimpan
      lewat `commitCandidate` sesudah dipindah → `diverged`, salinan basi
      ditolak, jalan balik ditolak bila salinan lebih baru, validasi rekaman).
      `npm test` 127 file / 2.458 tes lulus; `npm run build` lulus.
      *Belum terbukti:* adaptor IndexedDB (`indexedDbLedgerCopyStore`) belum
      diuji di browser sungguhan (Node tidak punya IndexedDB; belum ada tes
      browser karena modul belum masuk bundle); belum ada penghematan ruang
      apa pun bagi pemilik sampai b2.
    - [ ] **b2.** Menyalakan: aplikasi membaca dan menulis lewat salinan saat
      saklar menyala (cache di memori + tulisan IndexedDB di dalam kunci dan
      klaim yang sama), menulis balik ke `uangku:v1` sebelum mematikan saklar,
      tombol/menu untuk memindah dan kembali, dan tes browser dua tab dengan
      versi lama.

  Keduanya menyentuh aturan "pertahankan format v1 dan roundtrip metadata".
  *Keputusan:* cukup `localStorage` dengan meter (MW-96), atau investasi
  sekarang. Kerjakan MW-96 sebelum MW-19/MW-20 menambah baris secara massal, dan
  MW-109a sebelum impor tahun-tahun lama dalam jumlah besar. Bila codec
  direvisi: nilai terbanyak menjadi bawaan dengan pengecualian per baris di
  versi codec baru, pembaca versi lama tetap ada.

- [x] **MW-162 — Dua tab yang menyimpan hampir bersamaan tidak lagi saling menimpa** (M) (ditambahkan 25 November 2026, dari kegagalan CI PR #80)
  Job Firefox PR #80 gagal di `two-tabs-sync-and-concurrent`
  (`tests/recovery_browser.py`), kasus yang sama dengan PR #65 (MW-146). Di
  bukti CI kedua tab menutup formulir dan berstatus "Tersimpan di browser",
  tetapi hanya satu dari dua transaksi yang tersimpan. Penyebabnya di
  aplikasi, bukan di tes. `commitPrepared` (`src/lib/persistence.ts`)
  membandingkan isi `localStorage` dengan token di dalam Web Lock lalu
  menulis. Pandangan sebuah tab atas `localStorage` bisa tertinggal dari
  tulisan tab lain, dan serah-terima kunci tidak menunggunya. Tab kedua masuk
  kunci sesudah tab pertama keluar, masih membaca isi lama, lolos
  pemeriksaan, dan menimpa simpanan yang sudah dilaporkan berhasil.
  *Penyelidikan 24–25 Nov 2026 (ukuran penyelidikan, bukan tes MW ini):*
  build `main` 3c986f9 di Firefox 157 lokal gagal 2 dari 40 putaran kasus
  itu. Probe tanpa aplikasi, dua tab serentak: Firefox 157 kehilangan 130
  dari 300 putaran, Chromium 158 13 dari 300, WebKit 27.2 13 dari 100. Dengan
  nilai 1 MB, Chromium kehilangan 300 dari 300. Di aplikasi, dua simpanan
  yang antre di belakang kunci lalu jalan beruntun kehilangan satu tulisan
  pada 20 dari 60 putaran di Chromium dan 58 dari 60 di Firefox. Di Chromium
  jendelanya melebar menurut ukuran catatan: pada nilai 1,5 juta karakter
  tulisan masih hilang 23 dari 30 kali pada selisih 30 ms dan 0 dari 30 pada
  100 ms. Jeda tidak menutupnya: menahan kunci satu langkah sesudah menulis
  masih kehilangan di Chromium dan WebKit.
  *Selesai 25 Nov 2026:* tiap penulisan catatan kini lebih dulu mengklaim
  teks yang digantinya di pengelola Web Locks, lewat nama kunci
  `uangku:v1:coordinated-write:base:<SHA-256 teks>`, dan memegang klaim itu
  sampai 30 detik sesudah penulisan. Pengelola kunci adalah satu-satunya keadaan lintas tab yang
  urutannya sama dengan serah-terima kunci. Selama klaim dipegang, tidak ada
  simpanan kedua yang bisa berangkat dari teks yang sama, apa pun yang dibaca
  tabnya. Tab yang tertinggal mendapat status konflik yang sudah ada,
  formulirnya tetap terbuka, dan tidak ada yang ditulis. Pemulihan lengkap
  (`restoreProfile`) memeriksa klaim itu juga ketika hanya pengaturan yang berubah.
  Klaim dikembalikan bila tidak ada yang tertulis (pembanding gagal,
  penyimpanan penuh, jurnal tak terbaca). Format dan tempat penyimpanan tidak
  berubah: tidak ada kunci `localStorage` baru dan tidak ada field baru.
  Klaim hanya nama kunci yang hilang sendiri.
  *Keputusan agen (mudah dibatalkan):* masa pegang klaim 30 detik
  (`BASE_CLAIM_MS`). Bila isi tersimpan kembali sama dengan teks yang pernah
  diklaim (A ke B lalu kembali ke A), klaim lama atas teks itu dicabut supaya
  simpanan berikutnya tidak ditolak. Klaim hanya untuk kunci catatan.
  Rancangan dipilih dari tiga laporan independen. Yang ditimbang dan tidak
  dipakai: jeda (tetap kehilangan di Chromium), saksi "revisi terbaru"
  (terbukti menolak simpanan sah saat tab pemegangnya macet), dan IndexedDB
  sebagai penentu (mengubah tempat penyimpanan; butuh keputusan pemilik).
  *Dari tinjauan 25 Nov 2026:* saat penulis tertahan di kunci kategori,
  penghitung 30 detik dulu bisa habis sebelum catatan ditulis. Penghitung kini
  dimulai sesudah penulisan. Pemulihan yang mempertahankan catatan memeriksa
  klaim sebelum mengubah pengaturan. Kegagalan pemeriksaan token melepas klaim
  supaya percobaan berikutnya bisa menyimpan. Nama klaim juga membedakan
  surrogate UTF-16 tunggal dalam teks lama dari karakter pengganti U+FFFD.
  Tes regresi mencakup penulis yang menunggu 45 detik dan pemulihan dari
  pratinjau basi yang hanya mengubah pengaturan. Ketiga regresi perilaku gagal
  pada b7647e2. Sesudah perbaikan, 1.949 tes unit dan build produksi lulus.
  *Pengukuran sesudah tinjauan:* di Chromium 154, Firefox 157 dan WebKit 27.2,
  tiap mesin menyelesaikan 40 putaran dengan catatan awal kosong dan 20 dengan
  1.500 entri awal. Pada seluruh 180 putaran, satu tab berhasil menyimpan,
  tab lainnya mendapat konflik dan semua simpanan yang berhasil tetap ada.
  *Tes sebelum tinjauan (`b7647e2`):* `npm test` 76 file / 1.946 tes dan build produksi lulus (36 tes unit
  baru). `recovery_browser.py` 19/19 di Chromium 158, Firefox 157, dan WebKit
  27.2 lokal; smoke 39 skenario di Chromium. Pada kode sebelum MW: 31 dari 36
  tes unit baru gagal. Kasus `stale-view-save-conflicts` (pandangan tab kedua
  dipaksa tertinggal, tidak bergantung waktu) gagal 2 dari 2 jalan di ketiga
  mesin. Kasus `queued-saves-one-winner` (dua simpanan antre di belakang
  kunci, 5 putaran, 1.500 entri) gagal 2 dari 2 di Chromium dan Firefox,
  tetapi lulus 2 dari 2 di WebKit, jadi di WebKit perbaikan ini dibuktikan
  oleh kasus pertama saja. Tambalan kunci di kasus
  `pending-writer-modal-guard` dipersempit ke nama kunci catatan.
  *Belum terbukti:* sisa risiko yang diketahui: (1) tab penyimpan ditutup
  atau mati dalam jendela basi sementara tab lain menyimpan, karena klaimnya
  ikut hilang; (2) pandangan yang tertinggal lebih dari 30 detik; (3) tab
  yang masih menjalankan versi lama sesudah rilis tidak mengklaim, jadi
  antara tab lama dan baru perilakunya seperti sebelum MW ini. HP fisik, tab
  latar yang dibekukan, dan jendela privat belum diuji. Firefox dan WebKit
  yang dipakai adalah build Playwright, bukan Safari. Temuan lain dari
  penyelidikan ini dicatat sebagai MW-163 dan MW-164.
  *File:* `src/lib/persistence.ts`, `src/lib/fullRestoreStorage.ts` + tes,
  `tests/recovery_browser.py`.

- [x] **MW-163 — Pemulihan lengkap tidak boleh dibatalkan sebagian oleh tab lain yang sedang terbuka** (M) (ditambahkan 25 November 2026, temuan penyelidikan MW-162)
  Di Chromium, tulisan tab lain tiba kunci demi kunci, dan teks catatan yang
  besar tiba paling akhir. Saat tab A menjalankan pemulihan lengkap, tab B
  yang hanya terbuka menerima peristiwa jurnal (`finishInterruptedRestore`
  di `src/hooks/useLedgerStorage.ts`), masuk kunci sesudah A keluar, dan
  melihat jurnal serta kategori baru tetapi catatan lama. `recoverProfile`
  (`src/lib/fullRestoreStorage.ts`) lalu menganggap pemulihan itu terputus
  dan mengembalikan kategori lama. Hasilnya catatan dari cadangan dengan
  kategori dan aturan dari sebelum pemulihan, padahal tab A sudah melapor
  "Cadangan lengkap dipulihkan". Tidak butuh dua aksi serentak.
  *Terukur 25 Nov 2026 pada build `main` 3c986f9, data sintetis:* Chromium
  158: 23 dari 30 putaran pada 8.004 entri (1,05 juta karakter), 1 dari 30
  pada 2.004 entri, 0 dari 20 tanpa tab kedua; pengukuran terpisah 11 dari 13
  pada 3.000 entri. Firefox 157: 0 dari 45. WebKit 27.2: 0 dari 6. MW-162
  tidak mengubah jalur ini.
  *Selesai 25 November 2026.* Saat jurnal terlihat, pemulihan dari tab
  penonton dan ekspor cadangan lengkap kini memeriksa klaim atas teks
  catatan yang dibaca. Jika klaim ditolak, keduanya membiarkan jurnal dan
  kategori utuh. Ekspor meminta pengguna mencoba kembali. Penonton mencoba
  lagi setelah menerima perubahan. Pengelola kategori yang menunggu juga
  memeriksa ulang saat catatan tiba atau tab mendapat fokus.
  *Dari tinjauan.* Sesudah menghitung hash, pembaca memeriksa lagi teks jurnal
  dan catatan agar pembaruan yang tiba selama perhitungan tidak tertimpa.
  Penulis yang sudah memegang klaim tetap memakai jalur pemulihannya sendiri.
  Port tanpa dukungan klaim tetap bisa menangani pemulihan terputus.
  *Tes.* Tiga regresi unit gagal pada `eed2360`, termasuk ekspor dari tab
  tertinggal dan jurnal yang berubah saat hash dihitung. Dua kasus pemulihan
  yang benar-benar terputus lulus dengan dan tanpa klaim. Dalam kasus browser
  `stale-restore-observer`, tab ketiga memeriksa isi yang tersimpan, lalu
  pengelola kategori di tab penonton harus bisa dibuka lagi. Hasil pengukuran
  balapan alami dan tes lintas mesin tercatat pada PR MW-163.
  *Batas.* Perlindungan tab yang tertinggal mengikuti masa klaim MW-162.
  Klaim dilepas sistem bila tab penulis ditutup.

- [x] **MW-164 — Jalur lain yang membaca di dalam kunci lalu menulis** (S–M) (ditambahkan 25 November 2026, temuan penyelidikan MW-162)
  - [x] **a.** Pembersihan dompet cash kosong berjalan otomatis pada setiap
    tab yang memuat profil tersebut. Jika tab lain lebih dulu menyimpan,
    buang hanya draf pembersihan yang kalah dan tampilkan catatan terbaru.
    Draf pengguna yang sedang disimpan atau menunggu pemulihan tetap harus
    tersedia. Pada build sebelum MW-162, satu tab penonton menampilkan
    konflik dalam 10/20 putaran Chromium dan 8/20 Firefox. Setelah MW-162,
    itu terjadi pada 20/20 putaran di masing-masing Chromium, Firefox, dan
    WebKit. Semua transaksi dan dompet yang harus dipertahankan tetap utuh.
    Pada perbaikan ini, controller menandai asal draf saat pembersihan
    dimulai. Jika kalah, tab kembali ke tampilan bersih dan memuat simpanan
    terbaru ketika tersedia. Galat kuota tetap menawarkan pemulihan.
    Tes mencakup konflik saat mencoba ulang dan draf pengguna yang masih
    menunggu atau gagal. Pada uji tiga tab, kedua tab penonton harus dapat
    melihat transaksi baru dan dompet cash yang masih berisi saldo.
  - [x] **b.** Ekspor cadangan lengkap memeriksa klaim catatan sesudah
    pemeriksaan jurnal MW-163. Jika tab lain sudah menyimpan di atas token
    yang masih dilihat tab ini, aplikasi menunda unduhan. Klaim pemeriksaan
    langsung dilepas selama kedua kunci profil masih dipegang.
    Pada baseline `63e93a6`, tes browser mendapati pemberitahuan sukses
    pada tab yang melihat catatan lama. Tes memeriksa penolakan ekspor
    sebelum tab menyusul, lalu membaca isi file yang diunduh sesudahnya.
    Jalur koordinasi kategori, anggaran, dan template diteliti di butir c.
  - [x] **c.** Dua penyimpanan dari tab berbeda antre di `CATEGORY_LOCK`.
    Di Chromium 154 pada `7c10d1e`, kedua tab melaporkan sukses tetapi
    halaman baru kehilangan satu kategori dalam 3/24 putaran (pengaturan
    630 byte) dan 10/24 putaran (124.551 byte). Satu anggaran hilang dalam
    3/30 putaran dan satu template dalam 2/24 putaran. Pengukur menggunakan
    formulir aplikasi dan pembacaan asli dari penyimpanan browser.
    Setiap penulis kini mengklaim isi lama pada kunci yang bersangkutan.
    Saat tab tertinggal, formulir mempertahankan draf. Ekspor, pemulihan
    lengkap, dan pengembalian kategori dari jurnal memeriksa kunci yang
    digunakannya. Ketika penulisan gagal, klaim mengikuti isi yang benar-benar
    tersimpan, termasuk bila pengembalian ke nilai awal berhasil.
    Batas 30 detik dan pelepasan klaim saat tab penulis ditutup mengikuti
    MW-162. Hasil per mesin dan pengukuran ulang ada di PR MW-164c.

**Tindakan pemilik (bukan kode):**

- `main` belum dilindungi di GitHub (`protected: false`, tanpa ruleset), jadi
  aturan "merge hanya setelah CI hijau" tidak dipaksakan. Job verifikasi di
  `pages.yml` tetap menahan deploy commit yang merah, tetapi `main` yang merah
  menahan semua deploy berikutnya. Dari 40 run PR
  terakhir, 5 gagal dan 2 dibatalkan. Usul: ruleset yang mewajibkan pull request
  dan tiga pemeriksaan (`Tes dan build`, `Tes browser firefox`,
  `Tes browser webkit`). Lakukan sebelum MW-139.
- Periksa apakah ada repo lain di akun yang menerbitkan Pages di host yang sama
  (`zayyan353.github.io`), karena semua path di origin itu berbagi penyimpanan.

### F3. Kecepatan

- [x] **MW-110 — Tes performa mengukur catatan yang berisi baris impor** (S)
  Menyimpan satu transaksi manual pada catatan berisi baris impor (dokumen
  versi 2):

  | Baris impor | Tanpa perlambatan | CPU 4× |
  |---|---|---|
  | 1.000 | 0,32–0,52 dtk | 1,1–1,3 dtk |
  | 2.500 | 0,65–0,67 dtk | 2,2–2,6 dtk |
  | 5.000 | 1,23–1,61 dtk | 6,4–7,3 dtk |
  | 10.000 | 2,6–3,0 dtk | 10,9–11,8 dtk |

  Baris 1.000–5.000 diukur dari klik **Simpan transaksi** sampai dialog
  tertutup; baris 10.000 diukur pemeriksa lain sampai `localStorage` berubah,
  pada catatan satu dompet, jadi keduanya bukan satu seri. Catatan versi 1
  berisi 5.000 baris: 0,49 dtk / 1,15 dtk. Gate performa CI
  hanya memakai fixture versi 1 (`make_fixture` di `tests/performance_browser.py`), jadi
  perlambatan ini tidak terlihat oleh CI. Tambah sampel versi 2 (impor CSV
  sintetis 2.000 baris, lalu ukur satu simpan) dan laporkan milidetiknya.
  *Selesai 19 Nov 2026:* sesudah lima sampel versi 1 yang beranggaran,
  `tests/performance_browser.py` menjalankan satu sampel versi 2: catatan kosong
  → impor CSV sintetis 2.000 baris lewat **CSV / Excel umum** → **Transaksi**
  → **Catat transaksi** → satu simpan. `summary.json` (kunci `version2`) dan
  baris terakhir keluaran, yang terbaca di log CI, memuat `save_ms` (klik
  **Simpan transaksi** sampai dialog hilang, seperti baris 1.000–5.000 di
  tabel) dan `stored_ms` (sampai `localStorage` berisi dokumen baru); keduanya
  memakai jam halaman. Tanpa anggaran waktu: pemeriksaan baru
  `version2_samples_passed` hanya menuntut sampelnya selesai dan datanya benar.
  Gate versi 1, anggarannya, perintah CI, dan kode aplikasi tidak diubah. Opsi
  baru: `--import-rows` (bawaan 2000, paling banyak 15.000 karena kuota
  `localStorage` Chromium tercapai di antara 16.500 dan 17.000 baris CSV ini),
  `--import-samples` (bawaan 1; 0 melewati).
  *Dijalankan* (hanya Chromium, kontainer 4 CPU yang dipakai bersama pekerjaan
  lain; bukan angka CI): `npm test` 66 file / 1.810 tes lulus; `npm run build`
  lulus; `performance_browser.py` dengan flag CI dua kali, 6/6 pemeriksaan
  lulus (versi 1: median 5.174 dan 5.649 ms, jeda frame 236 dan 310 ms). Sampel
  versi 2: `save_ms` 422,5 dan 470,2; `stored_ms` 287,3 dan 302,8; menambah
  ±4,3 detik. Sembilan sampel lokal pada 2.000 baris: 416,5–473,7 ms; dengan
  `--import-rows` 1.000 / 2.500 / 5.000 (tiga sampel masing-masing): 272–352 /
  468–512 / 854–886 ms.
  *Uji kepekaan* (kode aplikasi tidak berubah, jadi tidak ada "gagal di kode
  lama"): dengan jeda buatan 300 ms di `prepareBackup` hanya untuk dokumen
  bermetadata, gate versi 1 tetap lulus sedangkan `save_ms` naik ke
  1.033–1.035 ms dan `stored_ms` ke 596–616 ms; jeda itu sudah dibuang. Jeda
  terhitung dua kali sebelum dialog tertutup karena `saveEntry` (`src/App.tsx`)
  mengemas ulang seluruh catatan lewat `serializeBackup` sesudah penyimpanan:
  bahan MW-111, belum diubah.
  *Keputusan:* satu sampel saja supaya waktu CI kecil; sampel yang tidak bisa
  dijalankan menggagalkan tes supaya angkanya tidak hilang diam-diam.
  *Belum terbukti:* angka di runner CI (baru ada setelah run CI pertama);
  Firefox dan WebKit (tes ini hanya ada di job Chromium); CPU 4× dan HP
  sungguhan. Satu sampel tidak cukup untuk membandingkan dua run: sembilan
  sampel di atas berada dalam ±7% dari mediannya, tetapi saat pekerjaan browser
  lain berjalan di kontainer yang sama peninjau mengukur 457–580 ms pada 2.000
  baris dan 902–1.169 ms pada 5.000 baris (sampai ±30% lebih tinggi). Angka
  tunggal di log CI hanya indikatif; untuk MW-111 bandingkan median atau
  minimum beberapa sampel (`--import-samples N`) di host yang sama. Angka
  sampel ini juga tidak sebanding dengan tabel di atas (host, isi CSV, dan sesi
  ukur berbeda): pada 2.500 dan 5.000 baris hasilnya ±20–47% lebih rendah dan
  sebabnya belum diketahui, jadi baseline dan target MW-111 harus diukur dengan
  sampel ini.

- [x] **MW-111 — Percepat jalur simpan** (M–L) *(sebagian)*
  Setiap simpan memvalidasi dan mengemas ulang seluruh catatan
  (`src/lib/persistence.ts:82–88`). MW-162 menghitung sidik untuk Web Locks
  (`src/lib/persistence.ts:107–110`). Audit awal di Node pada 10.000 baris
  mencatat 569–592 ms untuk simpan dan 1.140–1.149 ms untuk muat.
  - [x] **a.** (S–M) Kurangi biaya pengemasan codec.
    *Selesai:* pengemasan membandingkan nilai primitif secara langsung.
    Kamus melewati string yang muncul sekali dan menghitung ukuran string
    lain sekali per nilai (`src/lib/sourceCodec.ts:60–66,90–94`).
    *Tes:* pada 5.000 fakta dan 5.001 transaksi sintetis, pemeriksaan awal
    mendapati ID dompet diserialisasi 20.012 kali. Kini hanya 2 kali. Dokumen
    v2 tersimpan, hasil encoder dan hasil persiapan cadangan sama byte demi
    byte pada kedua revisi. Di Node 24, median sembilan pengukuran encode
    turun dari 182,2 menjadi 149,9 ms. Sebanyak 53 tes codec, kapasitas dan
    roundtrip pada tiga berkas, 2.053 tes unit pada 88 berkas, dan build lulus.
    *Browser:* garis dasar sesudah MW-162 pada Chromium 154 produksi, kuota
    4 CPU, lima profil dengan 5.000 baris impor per revisi. Median klik sampai
    tersimpan / dialog tertutup adalah 667,7 / 969,5 ms pada induk,
    558,9 / 867,9 ms pada kandidat, dan 522,1 / 756,3 ms pada
    pengulangan. Seluruh 30 sampel v1/v2 selesai. Jeda frame v1 pada sampel
    pertama sebesar 347,3 ms di induk serta 378,1 dan 350,4 ms pada kandidat,
    sehingga dua rangkaian kandidat melampaui anggaran 350 ms. Perintah CI
    lokal (5 batch v1 dan satu impor 2.000 baris v2) lulus, dengan jeda
    maksimum 310,8 ms.
    *Belum terbukti:* perbaikan pada HP fisik dan besar peningkatan yang
    konsisten pada mesin lain.
  - [x] **b.** (M) Lewati validasi dan pengemasan ulang bagian yang identik dengan
    snapshot yang sudah tervalidasi. Hitungan ukuran dan penolakan overflow
    wajib tetap; tes kapasitas harus hijau.
    *Selesai 2 Des 2026 (tingkat dokumen utuh):* dokumen yang sudah divalidasi,
    dikemas, lalu dibekukan oleh `prepareCandidate` diingat bersama teksnya
    (`src/lib/persistence.ts:99,113–125`). Bila objek yang sama datang lagi,
    validasi dan pengemasan dilewati; batas 8 MiB tetap dihitung. Tiga pemakai:
    (1) sesudah simpan atau hapus transaksi, `src/App.tsx:718,780` memakai teks
    yang baru saja ditulis (opsi baru `onSaved`, `persistence.ts:50,297`) dan
    tidak lagi mengemas ulang seluruh catatan lewat `serializeBackup`;
    (2) **Urungkan** menulis kembali snapshot sebelumnya tanpa validasi ulang;
    (3) unduhan pemulihan dan pembanding pemulihan lengkap memakai teks yang
    diingat (`ledgerText`, `persistence.ts:108`). Format tersimpan, kunci Web
    Locks, pemeriksaan token, dan tempat simpan tidak berubah.
    *Keputusan agen:* hanya objek yang dibekukan modul ini sendiri yang diingat
    (objek milik pemanggil masih bisa berubah, jadi selalu divalidasi penuh),
    dan hanya `prepareCandidate` yang mengisi ingatan itu. Jalan pintas per
    tabel di dalam dokumen yang berubah tidak dibuat: setiap perintah
    menyalin seluruh catatan (`structuredClone`) dan validator mengembalikan
    salinan baru, jadi tidak ada bagian yang identitasnya sama dengan snapshot,
    dan membandingkan isi sama mahalnya dengan memvalidasi. Mudah dibatalkan:
    kembalikan dua berkas itu, tanpa migrasi data.
    *Tes:* tujuh tes baru di `src/lib/persistence.test.ts` gagal pada induk dan
    lulus sesudahnya (v1, v3 perpindahan, v2 metadata: byte sama dengan jalur
    penuh pada salinan dokumen, tanpa satu pun `JSON.stringify`; `onSaved` hanya
    saat simpan berhasil dan tetap benar bila tab lain menulis tepat sesudahnya;
    Urungkan; unduhan pemulihan). Dua tes penjaga lulus pada keduanya: objek
    pemanggil yang diubah dan objek beku buatan luar tetap divalidasi, dan
    kandidat di atas 8 MiB tetap ditolak tanpa menyentuh data tersimpan.
    2.285 tes unit di 110 berkas dan build lulus. Di Node 24 (laptop Windows,
    bukan kontainer 4 CPU), 5.000 fakta + 5.001 transaksi sintetis (816 KB
    tersimpan), median sembilan pengukuran: siapkan kandidat + kemas ulang
    sesudah simpan 240,0 ms menjadi 114,1 ms; menyiapkan Urungkan 138,3 ms
    menjadi 0,9 ms.
    *Belum terbukti:* tes browser hanya berjalan di CI; `save_ms` di
    `tests/performance_browser.py` belum dibandingkan antar-revisi di host yang
    sama, dan HP fisik belum diukur. Yang masih berulang pada satu simpan:
    perintah memvalidasi dokumen dua kali sebelum kandidat disiapkan
    (`src/lib/sourceCommands.ts:37–41`, `src/lib/transferCommands.ts:22–25`),
    dan validasi ulang itu ±55 ms pada profil yang sama; menghapusnya menuntut
    bukti bahwa validator idempoten, jadi belum disentuh.
  - [x] **c.** (S–M) Jalan pintas yang sama saat memuat.
    *Selesai 3 Des 2026 (tingkat dokumen utuh):* pembacaan data tersimpan kini
    juga melaporkan apakah teks tersimpan persis teks yang akan ditulis simpan
    untuk dokumen itu (`exact`, `src/lib/storage.ts:30,114–121,165`). Untuk v2
    jawabannya gratis: dekoder memang sudah mengemas dokumen untuk membuktikan
    input kanonis, kini teks itu dibandingkan dengan teks tersimpan dan codec-nya
    dengan codec pilihan simpan (`src/lib/sourceCodec.ts:113–116,225–247`). Untuk
    v1/v3 polos cukup satu `JSON.stringify`. Dokumen yang dimuat dengan tanda itu
    diingat bersama teksnya, sama seperti hasil `prepareCandidate` di 111b
    (`src/lib/persistence.ts:103–108,249,545`), jadi unduhan pemulihan,
    **Urungkan** tepat sesudah membuka aplikasi, dan pembanding pemulihan lengkap
    tidak mengemas ulang catatan yang baru dimuat. Selain itu `checkRemote`
    memakai bacaan yang baru dibuatnya (`persistence.ts:538,580`); sebelumnya
    perubahan dari tab lain diurai dan divalidasi dua kali karena
    `reloadLatest` membaca ulang. Format tersimpan, kunci Web Locks, token,
    dan tempat simpan tidak berubah; tidak ada penulisan baru.
    *Keputusan agen:* teks yang tidak persis (format lama, spasi, urutan kunci,
    codec lebih baru dari pilihan simpan) tidak diingat, supaya byte lama tidak
    pernah dipakai sebagai teks kemasan dan pemulihan pengaturan saja tetap
    mempertahankan format lama. Bacaan yang diblokir tidak pernah dipasangkan
    dengan tokennya, karena datanya hanya pengganti (hook menimpa data saat
    jurnal pemulihan tertunda tetapi menyalin tanda lain). Unduhan cadangan
    lengkap (`serializeFullBackup`) dan pemeriksa file cadangan masih
    mengemas sendiri; tidak diubah agar lingkup tetap sempit. Mudah dibatalkan:
    kembalikan tiga berkas itu, tanpa migrasi data.
    *Tes:* tiga tes baru di `src/lib/persistence.test.ts` gagal pada induk
    (#213) dan lulus sesudahnya: unduhan pemulihan sesudah muat tanpa satu pun
    `JSON.stringify`; Urungkan sesudah muat menulis kembali byte yang dimuat
    tanpa validasi ulang; perubahan tab lain dibaca sekali (2 bacaan menjadi 1).
    Tes penjaga lulus pada keduanya: teks format lama tetap dikemas penuh, data
    pengganti bacaan yang diblokir tidak memakai token. Tes `readLedgerText`
    (v1, v3, v2; spasi, urutan kunci, codec lebih baru → tidak persis) dan satu
    tes properti fast-check di `src/lib/sourceCodec.property.test.ts`: teks hasil
    simpan selalu terbaca persis dan dikemas ulang ke byte yang sama. Tes
    `readStored` di `src/lib/storage.test.ts` diperbarui untuk tanda baru.
    2.296 tes unit di 110 berkas dan build lulus. Di Node 24 (laptop Windows),
    5.000 transaksi + asal pembuatan sintetis, median sembilan pengukuran
    induk → kandidat: unduhan pemulihan sesudah muat 47,2 → 0,0 ms; Urungkan
    sesudah muat 53,4 → 2,3 ms; menerima perubahan tab lain 264,9 → 141,9 ms.
    Biaya baca saat membuka aplikasi tidak naik (v2 146,2 / 129,1 ms, v1
    20,6 / 20,6 ms; selisih v2 dalam derau).
    *Belum terbukti:* tes browser hanya berjalan di CI dan tidak ada sampel
    browser untuk muat; HP fisik belum diukur. Kesamaan byte bergantung pada
    validator yang idempoten seperti di 111b; hanya dibuktikan lewat tes
    contoh dan tes properti, bukan secara umum.

  *Keputusan agen:* sasaran 111a ialah menurunkan median biaya encode pada
  profil sintetis 5.000 baris di kontainer 4 CPU dan mempertahankan byte
  dokumen. Anggaran CI untuk durasi simpan di HP menunggu pengukuran perangkat.

- [x] **MW-112 — Kotak cari tidak me-render ulang seluruh aplikasi per ketikan** (M)
  Pada audit awal, satu ketikan di "Cari transaksi" memakan median 32 ms (maks 72) tanpa
  perlambatan dan median 160 ms (maks 448) pada CPU 4×. Median pada CPU 4× sama
  pada 1.000 dan 5.000 baris (maksimum 208 ms lawan 448 ms): biayanya render
  ulang penuh `App` dua kali per ketikan
  (state pencarian dan efek seleksi kini di `src/App.tsx:119,187–188`).
  - [x] **a.** Lewati reset seleksi yang sudah kosong ketika filter berubah.
    *Selesai:* efek di `src/App.tsx:187–188` juga melewati reset pagination bila
    sudah di halaman pertama. Kedua efek sebelumnya menjadwalkan pembaruan
    ketika mengetik; memperbaiki efek seleksi saja masih menghasilkan dua
    commit React per ketikan pada build produksi.
    *Tes:* dua ketikan dengan seleksi kosong menghasilkan empat commit React
    pada induk dan dua sesudah perbaikan. Seleksi yang terisi tetap kosong
    setelah pencarian diganti dan byte ledger identik. Pada 40 ketikan di
    10.000 baris, median 34,1 ms, maksimum 73,9 ms. Kelima batch edit dan satu
    impor v2 lulus; 2.052 tes unit di 88 berkas dan build produksi lulus.
    *Belum terbukti:* peningkatan latensi yang konsisten di HP fisik.
  - [x] **b.** Simpan judul huruf kecil di dalam indeks.
    *Selesai:* `src/lib/historyView.ts:74–88,108` menyimpan judul yang sudah
    dibaca selama indeks dan sumber nama bank masih berlaku. Membaca judul
    pertama kali hanya saat teks dan nominal belum cocok.
    *Tes:* sebelum perubahan, tiga awalan pencarian membaca judul tiga kali.
    Sesudahnya, sekali. Pergantian sumber nama tetap menampilkan nama baru.
    Sebanyak 27 tes riwayat dan 2.053 tes unit di 88 berkas lulus. Pada build
    produksi, 5 batch edit dan 1 impor v2 lulus. Dari 40 ketikan di 10.000
    baris, median 29,65 ms dan maksimum 77,9 ms.
    *Belum terbukti:* latensi pada HP fisik.
  - [x] **c.** Sampel ketikan di `tests/performance_browser.py:92,178,339–344`.
    *Selesai:* pada profil sintetis yang sudah menyelesaikan uji simpan, ketik
    delapan karakter satu per satu. Ukur dari peristiwa input sampai callback
    frame kedua, periksa hasil pencarian dan bandingkan byte ledger.
    *Tes:* pemeriksaan laporan gagal di induk karena sampel ketikan belum ada.
    Pada build produksi Chromium, 5 sampel × 8 ketikan pada 10.000 baris memberi
    median 34,25 ms dan maksimum 93,4 ms. Kelima batch edit dan satu impor v2
    lulus; 2.052 tes unit di 88 berkas dan build produksi lulus.
    *Belum terbukti:* kecepatan pada HP fisik. Metrik ketikan hanya dilaporkan.

### F4. Pemakaian di HP dan alur

- [x] **MW-113 — Halaman ada di URL; Back dan muat ulang berperilaku wajar**
  Navigasi dan dialog tidak membuat entri riwayat dan URL tidak pernah berubah
  (`src/App.tsx:101`; tidak ada `pushState`, `popstate`, `hashchange`, atau
  `location.hash` di `src`). Muat ulang
  selalu kembali ke Ringkasan, Back dari halaman mana pun keluar dari aplikasi,
  dan form yang sedang diisi hilang tanpa peringatan. Back diuji lewat History
  API, bukan gestur di HP sungguhan.
  - [x] **a.** (S–M) Rute hash per halaman (`#/dompet`, `#/transaksi`, `#/impor`),
    dibaca saat mulai dan mengikuti `popstate`.
    *Selesai 19 Nov 2026:* halaman kini ada di alamat: Ringkasan tanpa hash,
    lalu `#/dompet`, `#/transaksi`, `#/impor` (`src/lib/pageRoute.ts`). Alamat
    dibaca saat mulai, jadi muat ulang tetap di halaman yang sama. Berpindah
    halaman menambah satu entri riwayat; Back dan Forward berpindah antarhalaman
    dan tidak lagi langsung keluar dari aplikasi. Hash yang diketik di tab yang
    sama juga diikuti. Hash kosong atau tidak dikenal membuka Ringkasan.
    Alamat baru dibangun dari alamat utuh (`addressForPage`), bukan dari path.
    Bila browser menolak tulisan ke riwayat, halamannya tetap berganti dan
    hanya alamatnya yang tertinggal; tidak ada galat.
    *Keputusan agen (mudah dibatalkan):* saat ada penyimpanan yang sedang
    berjalan, Back tidak memindahkan halaman dan alamatnya dikembalikan, sama
    seperti tombol navigasi yang sudah menolak pindah pada keadaan itu. Posisi
    gulir diatur aplikasi sendiri (`history.scrollRestoration = 'manual'`).
    Periode, dompet, dan pencarian tidak ikut masuk alamat.
    *Dari tinjauan (dua lensa, satu peninjau per lensa, tanpa pemeriksaan
    ulang oleh pihak kedua; tiap temuan dibuktikan di browser):* lensa
    benar/aman: path yang diawali `//` dibaca sebagai host lain, `pushState`
    melempar `SecurityError`, dan halaman menjadi kosong; penjaga Back saat
    simpan berjalan tidak punya tes. Lensa tes/tampilan: tidak ada tes yang
    menjaga bahwa Back dan Forward mengembalikan bulan dan posisi gulir
    Transaksi seperti tombol navigasi, dan penolakan tulisan riwayat tidak
    diuji. Keempatnya diperbaiki. Lima mutan masing-masing menggagalkan
    `routes-desktop` dan `routes-mobile`: alamat dari path dan tanpa penjaga
    (sesi sebelumnya), lalu Back/Forward tanpa `showPage`, tanpa
    `scrollRestoration = 'manual'`, dan tanpa `try/catch` (sesi ini).
    *Tes:* `npm test` 72 file / 1.866 tes (4 di `pageRoute.test.ts`),
    `npm run build` lulus. Chromium: `ux_browser.py` 7/7 dengan kasus baru
    `routes-desktop` dan `routes-mobile`: muat ulang, Back, Forward, hash yang
    diketik, alamat langsung, alamat tak dikenal sebagai muat pertama, path
    `//`, tulisan riwayat yang ditolak, bulan dan posisi gulir Transaksi
    sesudah Back dan Forward, serta Back dan alamat yang diketik saat simpan
    berjalan (tab kedua memegang kunci catatan). Karena perilaku muat ulang
    berubah, ke-18 suite browser yang dipakai CI dijalankan dan lulus
    (`performance_browser.py`: median 4.769 ms, celah frame 182,7 ms; batas
    7.000 dan 350). Itu sebelum dua tes terakhir ditambahkan; kode aplikasi
    tidak berubah sesudahnya dan hanya `ux_browser.py` yang diulang.
    `performance_browser.py` semula mengharapkan Ringkasan sesudah muat ulang
    dari Transaksi dan disesuaikan di dua tempat.
    *WebKit (run CI pertama PR #69 merah):* `routes-desktop` dan
    `routes-mobile` gagal saat membuka tab kedua, karena pembantu tes memasang
    jam tetap sekali lagi pada konteks yang sama; WebKit menolaknya bila
    catatan diisi lewat skrip awal. Salahnya di tes: tab tambahan kini dibuka
    tanpa memasang jam lagi (jam milik konteks dan berlaku untuk semua tab),
    seperti di `recovery_browser.py`.
    *WebKit (run CI kedua PR #69, `44635843848` pada `fee9293`):* bulan
    dan alamat Transaksi sudah benar sesudah Back, tetapi dua kasus rute
    kehabisan waktu saat menunggu posisi 600 piksel. Mode gulir berlaku per
    entri. Mengetik hash dapat membuat entri WebKit dengan mode otomatis,
    lalu entri berikutnya mewarisi mode itu. Aplikasi kini memilih `manual`
    juga saat menerima `popstate` atau `hashchange`, sebelum mengikuti alamat.
    *Dari pengujian 23 Nov 2026:* pada Chromium, memberi entri hash Impor
    mode `auto` mereproduksi kegagalan 600 piksel di desktop pada kode lama.
    Dengan perbaikan, kasus yang sama lulus. Tes tambahan kembali ke entri
    Dompet yang sebelumnya diberi mode otomatis. Tanpa perbaikan, tes itu
    gagal di desktop dan HP karena modenya tetap `auto`. Pemeriksaan Back
    dan Forward tetap menuntut 600 ±2 piksel. Bila gagal, laporan kini berisi
    posisi aktual, mode, tinggi dokumen dan tinggi viewport.
    *Tes lokal pada perbaikan:* `npm test` 72 file / 1.866 tes, build produksi
    dan 18/18 suite Chromium 154 lulus, termasuk `ux_browser.py` 7/7.
    Performa: median 4.864,4 ms, celah frame terbesar 207,8 ms.
    *Belum terbukti:* posisi aktual dan mode pada kegagalan WebKit di CI
    lama tidak terekam. Unduhan WebKit dan Firefox lokal ditolak HTTP 403.
    Back diuji lewat History API, bukan gestur di HP sungguhan. Dialog yang terbuka tidak
    ditutup oleh Back dan tetap tampil di atas halaman yang berganti; itu butir
    b. Aplikasi Layar Utama (tanpa tombol Back browser) tidak diuji.
    *Diketahui dari tinjauan, tidak dikerjakan di sini (belum ada MW-nya):*
    alamat yang ditolak saat simpan berjalan tertinggal sebagai entri
    riwayat; hash tak dikenal tetap tampil di address bar; keempat halaman
    berjudul dokumen sama, jadi entri riwayatnya tidak terbedakan di daftar
    Back; sesudah Back atau Forward fokus papan ketik jatuh ke `body` atau
    tertinggal di tombol halaman sebelumnya (aplikasi belum memindahkan fokus
    pada pergantian halaman mana pun).
  - [x] **b.** (M) Membuka dialog menambah satu entri riwayat; Back menutupnya lewat
    penjaga buang-isian yang sudah ada (`src/hooks/useDiscardGuard.tsx`).
    *Selesai 19 Nov 2026:* dialog pertama yang dibuka di sebuah halaman
    menambah satu entri riwayat beralamat sama; dialog berikutnya di halaman
    itu memakai entri yang sama (`src/lib/dialogHistory.ts`, dipasang di
    `Modal`, jadi berlaku untuk semua dialog). Back saat dialog terbuka
    meminta dialog paling atas menutup seperti Esc: form yang belum diisi
    langsung tertutup, form berisi menampilkan pertanyaan buang-isian dan
    isinya utuh. Dialog yang tetap terbuka kembali ke entrinya lewat
    Forward. Bila browser melaporkan Forward dibatalkan, dialog mendapat
    entri pengganti. Back saat tidak ada dialog terbuka
    tetap meninggalkan halaman dengan satu tekanan. Pindah halaman mengubah
    entri dialog menjadi entri halaman baru. Muat ulang saat dialog terbuka:
    halaman tetap dan dialog hilang.
    *Keputusan agen (mudah dibatalkan):* (1) membuka atau menutup dialog lewat
    tombolnya sendiri tidak pernah bergerak di riwayat. Rancangan pertama
    melepas entri dengan `history.back()` begitu dialog ditutup; langkah itu
    selesai belakangan, sehingga muat ulang yang datang tepat sesudahnya
    dibatalkan (`wallet_browser.py` gagal dengan `ERR_ABORTED`). Sekarang entri
    dialog dibiarkan dan baru dilewati saat Back ditekan. (2) Saat pertanyaan
    buang-isian tampil, Back berarti "lanjut mengisi", sama seperti Esc.
    (3) Bila browser menolak tulisan ke riwayat (Safari membatasi 100 per 30
    detik), dialog itu tidak punya entri dan Back berperilaku seperti sebelum
    MW ini; tidak ada galat.
    (4) Bila dua Back sudah mendarat di dalam aplikasi sebelum dialog sempat
    kembali ke entrinya, halaman mengikuti tujuan kedua. Pertanyaan hanya
    diajukan sekali dan isian tetap utuh. Entri dialog di halaman tujuan
    dapat menggantikan riwayat Forward ke halaman asal.
    *Dari tinjauan 23 Nov 2026 (dua lensa, diuji dengan mutan dan Chromium):*
    klik halaman saat Back tambahan masih berjalan bisa hilang. Mesin kini
    membedakan Back yang buntu di awal tab dari Back yang belum mendarat.
    Saat dua Back berlomba dengan Forward, alamat bisa tertinggal sesudah
    form dibuang atau selesai disimpan. Mesin kini melepas pengembalian yang
    tertunda ketika semua dialog ditutup. Bila tersedia, `navigation.forward()`
    memberi tahu bila gerakan dibatalkan selagi form masih terbuka. Pada
    Chromium, Back berikutnya kembali ke isian meski ada dokumen lain sebelum
    aplikasi. Dalam percobaan simpan yang ditahan kunci, hanya satu catatan
    tersimpan setelah kunci dilepas. Back juga menutup dialog saat toast
    sukses tampil, dan toast tetap terlihat.
    *Tes:* `npm test` 73 file / 1.886 tes lulus, termasuk 20 tes
    `dialogHistory.test.ts`. Build produksi lulus. Pada kode sebelum MW,
    kedua kasus dialog gagal karena entri tambahan tidak ada. Pada kode
    parkir, dua Back lalu pindah ke Dompet menyisakan hash Transaksi di
    desktop dan HP. Delapan mutan unit gagal pada penjagaan alamat, urutan
    Back, awal tab dan pengembalian yang dibatalkan. Empat mutan browser
    masing-masing menggagalkan kedua ukuran layar. Tes membedakan
    `pushState` baru dari Forward, menguji fokus pembuka dan form dompet,
    pilihan saat pertanyaan tampil, dan pindah halaman sesudah Back buntu.
    Chromium 154 lulus 18/18 suite CI, termasuk UX 9/9. Performa lima
    sampel: median 4.873,5 ms dan celah frame terbesar 264,1 ms.
    *Belum terbukti:* Firefox dan WebKit (lokal hanya Chromium). Back diuji
    lewat History API (`history.back()`), bukan tombol atau gestur browser.
    Chrome melewati entri yang dibuat tanpa interaksi pengguna saat tombol
    Back ditekan; entri dialog dibuat sesudah klik dan dialog yang tetap
    terbuka tidak membuat entri baru, tetapi tombol Back sungguhan di Chrome,
    Android, dan iOS tidak diuji. Bila tab langsung dibuka di aplikasi (tidak
    ada halaman sebelumnya) dan sebuah dialog pernah dibuka lalu ditutup,
    Back kembali ke entri pertama. Tombol navigasi tetap dapat mengganti
    halaman beserta alamatnya. Forward ke
    entri dialog tidak membuka dialog lagi. Pada mesin tanpa Navigation API,
    Forward yang dibatalkan diam-diam masih bisa membiarkan form terbuka
    tanpa entri pelindung. Aplikasi Layar Utama tidak diuji.
  - [x] **c.** (S) Peringatan `beforeunload` saat form terbuka berisi isian. Penjaga
    untuk perubahan belum tersimpan sudah ada
    (`src/hooks/useLedgerStorage.ts:45-54`).
    *Selesai 24 Nov 2026:* saat tab ditutup atau dimuat ulang, aplikasi
    meminta browser memperingatkan pengguna bila form masih berisi perubahan.
    Form transaksi dan penjaga bersama untuk dompet, mata uang dan kategori
    memakai `src/hooks/useUnloadWarning.ts`. Peringatan mengikuti isian
    terbaru dan pendengarnya dilepas saat form ditutup. Tombol untuk tetap
    di halaman pada pertanyaan browser mempertahankan isian.
    Browser memilih teks peringatannya. Aplikasi tidak menulis draf ke
    penyimpanan saat tab hendak ditutup.
    *Keputusan agen (mudah dibatalkan):* nama template baru dibandingkan dengan usulan saat panel dibuka. Nama
    template yang diedit dibandingkan dengan nama tersimpan. Pada dompet
    baru, form dianggap mulai diisi setelah ada nama atau saldo selain nilai
    awal, mengikuti penjaga form yang sudah ada.
    *Dari tinjauan 24 Nov 2026:* pada kode parkir, mengetik nama kategori,
    nama pengganti atau kata kunci sebelum menekan Tambah/Terapkan tidak
    memicu peringatan. Begitu pula dengan nama template pada transaksi
    yang belum diubah. Kini teks tersebut ikut dijaga. Pencarian aturan
    dan mata uang serta usulan nama template yang belum diubah tetap hening.
    *Tes:* `npm test` 73 file / 1.886 tes, build produksi dan 18/18 suite
    Chromium 154 lulus. Smoke 39 skenario, recovery 16/16, UX 11/11, dompet
    21/21, kategori 28/28, impor mata uang 29/29. Median performa 4.838,7 ms,
    celah frame terbesar 195,3 ms. Pada kode sebelum MW, kedua kasus unload
    gagal saat form berisi. Dua mutan yang mencabut masing-masing pemasangan
    hook juga menggagalkan kedua kasus. Dua mutan nama template masing-masing
    menggagalkan kedua ukuran layar. Tiga mutan kategori gagal pada kolomnya
    sendiri. Di Chromium, membatalkan penutupan tab menjaga isian transaksi.
    *Belum terbukti:* prompt asli hanya diuji di Chromium. Firefox dan WebKit
    di CI memeriksa peristiwa yang dibatalkan. HP fisik, penutupan paksa oleh
    sistem operasi dan aplikasi Layar Utama tidak diuji.

  Tes ikut di PR masing-masing butir, di `tests/ux_browser.py`: butir a menambah
  kasus muat ulang dan Back antarhalaman, butir b kasus Back dengan dialog
  berisi, dan butir c kasus peringatan saat form berisi.

- [x] **MW-114 — Aplikasi bisa dibuka tanpa internet** (M) — **butuh keputusan**
  Tidak ada service worker dan tidak ada cache: muat ulang, atau membuka lagi
  aplikasi yang sudah ditutup, tanpa jaringan gagal
  (`ERR_INTERNET_DISCONNECTED`), walau manifestnya membuat aplikasi bisa
  dipasang dan datanya ada di perangkat. Prototipe 25 baris
  (network-first) di browser uji: muat ulang offline berhasil, catatan utuh,
  transaksi yang disimpan saat offline bertahan. Prototipe ini tidak diulang
  oleh pemeriksa kedua. Kegagalan offline diuji terhadap `npm run preview`
  saja; belum terbukti berapa lama cache HTTP browser di GitHub Pages atau
  aplikasi terpasang di iOS/Android menjembatani jeda singkat.
  - [x] **a.** `public/sw.js`: halaman network-first dengan cadangan salinan
    terakhir; manifest dan ikon dari cache. Daftarkan hanya di alamat publik;
    untuk tes butir b sediakan cara eksplisit mendaftarkannya di
    `npm run preview`, sementara tes lain tetap memblokir service worker. Saat
    halaman dilayani dari cache, tampilkan "Offline · versi `<commit>`" di
    footer.
    *Selesai 2 Des 2026, dengan saklar publik masih mati:* `public/sw.js`
    menyimpan lima hal saja di cache `uangku-offline-v1`: halaman aplikasi,
    manifest, dan tiga ikon. Halaman selalu diminta ke jaringan dulu; salinan
    terakhir hanya dipakai bila permintaan jaringan gagal. Halaman baru yang
    berhasil dimuat menggantikan salinan. Manifest dan ikon dijawab dari
    salinan lalu diperbarui di latar belakang. Permintaan lain, termasuk
    `BUILD_INFO.json`, tidak disentuh, jadi pemeriksaan versi baru tetap
    seperti semula. Service worker tidak membaca atau menulis catatan; ia tidak
    punya akses ke `localStorage`. Halaman yang dijawab dari salinan diberi
    tanda `<meta name="uangku-served" content="cache">`, dan footer lalu
    menulis "Offline · versi `<commit>`" (`src/lib/offlineMode.ts`,
    `src/components/AppNavigation.tsx`). Pendaftaran ada di `src/main.tsx`.
    *Cara mendaftarkan di preview (untuk butir b):* buka
    `http://127.0.0.1:<port>/?uangku-offline=uji`. Parameter ini hanya berlaku
    di `127.0.0.1`, `localhost`, dan `[::1]`. Tanpa parameter itu preview dan
    semua tes lain tidak pernah mendaftarkan service worker, jadi tes yang ada
    tidak perlu diubah.
    *Keputusan agen (2 Des 2026, mudah dibatalkan):* pemilik meminta MW ini
    dikerjakan tanpa menunggu, dan pekerjaannya dibagi per sub-huruf. Entri
    ini melarang service worker terbit sebelum tes butir b lulus di CI. Maka
    pendaftaran di alamat publik (https, bukan loopback) sudah ditulis dan
    diuji, tetapi dimatikan oleh satu konstanta, `PUBLIC_OFFLINE_ENABLED =
    false` di `src/lib/offlineMode.ts`. **Butir b menyalakannya** di PR yang
    sama dengan tesnya. Sampai saat itu situs terbit hanya mendapat file
    `sw.js` yang tidak dipakai siapa pun, dan perilaku untuk pengguna tidak
    berubah. Tanda halaman-dari-salinan disisipkan ke HTML oleh service
    worker, bukan lewat pesan, supaya tidak bergantung pada service worker
    yang masih hidup. Halaman galat (404, 5xx) dan pengalihan diteruskan apa
    adanya dan tidak disimpan. `skipWaiting` dipakai supaya perbaikan
    `sw.js` cepat berlaku; `clients.claim` tidak dipakai. Cara membatalkan
    setelah menyala: matikan konstanta dan tambahkan `unregister()`; cache
    hanya berisi salinan file statis.
    *Tes:* `npm test` 90 file / 2.107 tes (sebelumnya 89 / 2.091), termasuk
    16 tes baru di `src/lib/offlineMode.test.ts`; 10 di antaranya menjalankan
    `public/sw.js` terhadap Cache Storage dan jaringan tiruan. Build
    produksi lulus dan `dist/sw.js` ikut tersalin. Enam mutan masing-masing
    menggagalkan tes: tanpa tanda, menyimpan halaman galat, menangani semua
    navigasi, saklar publik menyala, parameter uji longgar, dan halaman
    cache-first. Satu mutan lolos: membuang `waitUntil` pada penyegaran aset
    (tiruan tidak mematikan service worker). Pemeriksaan sekali jalan dengan
    Chrome headless (Playwright Node, bukan bagian dari repo) terhadap
    `npm run preview`: alamat biasa 0 pendaftaran; dengan parameter uji cache
    berisi 5 alamat; muat ulang online tetap "build `<commit>`"; muat ulang
    offline menampilkan "Offline · versi `<commit>`" dan kunci
    `localStorage` tidak berubah; tab baru sesudah tab pertama ditutup
    terbuka offline; kembali online labelnya kembali "build".
    *Belum terbukti:* `tests/*_browser.py` tidak dijalankan lokal (hanya CI),
    dan belum ada tes browser di repo untuk jalur ini sampai butir b. Firefox,
    WebKit, Safari, HP fisik, dan aplikasi Layar Utama tidak diuji. Situs
    terbit tidak diuji karena saklarnya mati. Jaringan yang menggantung
    (tersambung tetapi tidak menjawab) menunggu batas waktu browser; tidak
    ada batas waktu sendiri. Di jalur offline belum ada data sintetis yang
    disimpan lewat aplikasi; itu bagian butir b.
  - [x] **b.** Tes browser baru (muat, offline, muat ulang, simpan, buka lagi
    setelah ditutup).
    Tes yang ada memblokir service worker (`tests/full_backup_browser.py:33`).
    Daftarkan lewat `?uangku-offline=uji` (lihat butir a) dan, bila tesnya
    lulus di CI, nyalakan `PUBLIC_OFFLINE_ENABLED` di PR yang sama.
    *Selesai 2 Des 2026:* `tests/offline_browser.py` menjalankan service
    worker yang sebenarnya dengan data sintetis, di layar desktop dan HP.
    Kasus-kasusnya dijalankan CI sebagai bagian dari `tests/ux_browser.py`
    (yang sudah ada di `ci.yml` untuk Chromium, Firefox, dan WebKit); skrip itu
    juga bisa dijalankan sendiri. Urutannya: alamat biasa tidak
    mendaftarkan apa pun; dengan `?uangku-offline=uji` service worker aktif dan
    cache berisi tepat lima alamat; muat ulang online tetap "build `<commit>`";
    jaringan diputus; muat ulang menampilkan "Offline · versi `<commit>`"
    dengan isi `uangku:v1` dan daftar kunci `localStorage` yang sama persis;
    satu pengeluaran disimpan saat offline; muat ulang offline masih
    menampilkannya; tab ditutup lalu aplikasi dibuka lagi di alamat biasa,
    masih offline; jaringan kembali dan labelnya kembali "build". Jaringan
    diputus dengan dua cara. *preview* (hanya Chromium): `npm run preview`
    dengan mode offline browser. *server* (semua mesin): tes melayani `dist`
    sendiri di port loopback lalu berhenti menjawab, jadi browser mengalami
    sambungan yang benar-benar gagal. Cara kedua juga menerbitkan halaman
    kedua: muat ulang berikutnya wajib meminta jaringan dan menampilkan
    halaman baru, salinan di cache ikut berganti, dan sesi offline sesudahnya
    membuka halaman baru itu (syarat "tidak pernah menerima halaman lama").
    `PUBLIC_OFFLINE_ENABLED` sekarang `true`: alamat publik https mendaftarkan
    `sw.js`. Alamat loopback tanpa parameter tetap tidak mendaftarkan apa pun,
    jadi tes browser lain tidak berubah.
    *Keputusan agen (2 Des 2026, mudah dibatalkan):* mode offline bawaan
    browser hanya dipakai di Chromium, karena hanya di sana terbukti (butir a)
    bahwa mode itu juga memutus permintaan milik service worker; Firefox dan
    WebKit memakai cara *server* saja. Saklar dinyalakan di commit yang sama
    dengan tesnya, sesuai entri; PR ini hanya boleh digabung bila ketiga job
    browser hijau. `ci.yml` tidak diubah: token yang tersedia untuk agen tidak
    punya izin `workflow`, jadi push yang menyentuh file workflow ditolak
    GitHub. Karena itu kasus offline dititipkan ke `ux_browser.py`, yang juga
    memuat tes jalur pembaruan MW-103, dan buktinya ikut di folder bukti UX.
    Memberinya baris sendiri di `ci.yml` bisa dilakukan kapan saja oleh yang
    punya izin itu. Kalimat di Privasi dan README tetap butir c dan belum
    ditulis. Cara membatalkan: lihat butir a.
    *Tes:* `npm test` 91 file / 2.109 tes dan build produksi lulus. Tes unit
    saklar diubah: alamat publik https sekarang mendaftar, dan tidak mendaftar
    bila saklar dimatikan. `tests/offline_browser.py` dijalankan lokal dengan
    Chrome 158 terhadap `vite preview`: keempat kasus lulus (desktop dan HP,
    *preview* dan *server*), sendiri maupun lewat `tests/ux_browser.py` (29
    kasus lulus, termasuk 25 kasus lama). Tiga mutan `sw.js` masing-masing menggagalkan
    keempat kasus: halaman cache-first, tanpa cadangan salinan, dan tanpa
    tanda halaman-dari-salinan.
    CI PR #182, run pertama: job Chromium dan Firefox lulus termasuk kasus
    offline. Job WebKit gagal di langkah "buka lagi setelah ditutup", sesudah
    muat ulang offline dan simpan offline lulus: tes memasang ulang jam tiruan
    Playwright di tab kedua dan WebKit menolaknya. Itu kesalahan tes, bukan
    service worker. Tab kedua sekarang memakai jam milik konteks, dan tes
    memeriksa tanggalnya.
    *Belum terbukti:* Firefox dan WebKit tidak dijalankan lokal; buktinya
    hanya job CI PR ini (run kedua, Periksa 46819431304: Chromium, Firefox,
    dan WebKit lulus sesudah perbaikan jam). WebKit Playwright bukan Safari, dan mode offline
    browser tidak diuji di Firefox/WebKit. Situs terbit (GitHub Pages, https,
    subpath `/uangku/`) tidak dibuka: pendaftaran jalur publik hanya dibuktikan
    tes unit. HP fisik dan aplikasi Layar Utama tidak diuji. "Buka lagi
    setelah ditutup" menutup tab di profil browser yang sama, bukan mematikan
    browser. Jaringan yang menggantung tetap tanpa batas waktu sendiri.
  - [x] **c.** Satu kalimat di Privasi dan README.
    *Selesai 2 Des 2026:* **Privasi dan cadangan** mendapat satu kalimat di
    bawah "Di mana catatanmu disimpan": di situs terbit (https), setelah pernah
    dibuka dengan internet, Uangku bisa dibuka lagi tanpa internet; yang
    disimpan browser adalah salinan halaman aplikasi, bukan catatan; salinan
    hanya dipakai saat jaringan tidak terjangkau; yang terbuka adalah versi
    terakhir yang pernah dimuat perangkat itu
    (`src/components/PrivacyNotice.tsx`). README bagian "Penyimpanan dan
    cadangan" mendapat kalimat yang sama isinya, ditambah manifest, ikon, dan
    tulisan footer "Offline · versi `<commit>`". Tidak ada kode penyimpanan,
    `sw.js`, atau saklar yang diubah.
    *Keputusan agen (2 Des 2026, mudah dibatalkan):* kalimatnya menyebut
    "situs terbitnya (alamat https)" karena alamat lokal (`127.0.0.1`,
    `Jalankan-Uangku.cmd`) memang tidak mendaftarkan service worker; tanpa
    batasan itu kalimatnya keliru bagi pemakai lokal. Kalimat Privasi tidak
    menyebut footer, karena dialog itu dibaca orang awam dan footer hanya
    tampil di tata letak tertentu; README menyebutnya. `STATUS.md` dan baris
    MW-114 di tabel keputusan tidak disentuh (di luar entri ini; tabel masih
    menulis "114c belum").
    *Tes:* `npm test` 111 file / 2.278 tes (sebelumnya 110 / 2.276) dan build
    produksi lulus. Dua tes baru di `src/components/PrivacyNotice.test.tsx`
    gagal sebelum perubahan dan lulus sesudahnya: kalimatnya muncul tepat
    sekali di antara "Di mana catatanmu disimpan" dan "Supaya tidak hilang",
    dan bagian penyimpanan README memuatnya. `tests/ux_browser.py`
    (`storage_case`, desktop dan HP) sekarang memeriksa kalimat itu terlihat
    di dialog.
    *Belum terbukti:* `tests/ux_browser.py` tidak dijalankan lokal (Playwright
    Python tidak terpasang); buktinya hanya CI PR ini. Tampilan kalimat di
    tema gelap dan di HP tidak diperiksa dengan mata; ia memakai gaya paragraf
    yang sama dengan kalimat di sebelahnya. Kebenaran kalimat di situs terbit
    bersandar pada bukti butir a dan b, yang juga belum membuka situs terbit,
    Safari, HP fisik, atau aplikasi Layar Utama.

  Butir a–c dikerjakan dalam satu PR (pengecualian dari aturan sub-huruf):
  service worker tidak boleh terbit ke situs sebelum tes butir b lulus di CI.
  *2 Des 2026:* butir a masuk lewat PR sendiri dengan pendaftaran publik
  dimatikan (lihat keputusan di butir a), jadi syarat di atas tetap dipegang:
  service worker baru aktif di situs lewat PR butir b.

  *Keputusan:* terima satu file statis tambahan di samping `index.html`, dan
  bahwa sesi offline menjalankan build terakhir yang pernah dimuat perangkat itu.
  Jalur pembaruan harus benar supaya tes browser tidak pernah menerima halaman
  lama (aturan hash build di `AGENTS.md`).

- [x] **MW-115 — Transaksi yang tersimpan di luar periode yang tampil tidak "hilang"** (S)
  Menyimpan transaksi bertanggal di luar bulan yang tampil hanya memunculkan
  "Transaksi tersimpan." dan barisnya tidak terlihat sampai periode diganti.
  Mengubah tanggal baris ke luar bulan menghapusnya dari tampilan dan fokus
  jatuh ke `body`.
  *Perbaikan:* toast menyebut bulannya ("Tersimpan di Oktober 2026") dan
  menawarkan **Lihat**; sesudah ubah tanggal yang mengeluarkan baris dari
  tampilan, fokus dipindahkan ke baris status daftar.
  *File:* `src/App.tsx:558` dan toast di `src/App.tsx:156-159,744` (sekarang
  hanya teks dan tombol tutup, belum punya tombol aksi; MW-126b butuh hal yang
  sama), tes browser.
  *Selesai 24 Nov 2026:* setelah transaksi berhasil disimpan di luar bulan
  yang sedang tampil, toast menyebut bulan tujuannya. Tombol **Lihat**
  membuka halaman Transaksi di bulan itu. Bila tanggal yang diedit membuat
  baris keluar dari daftar, fokus beralih ke status daftar. Bulan dihitung
  dari tanggal posting tersimpan (`src/lib/savedPeriod.ts` dan `src/App.tsx`).
  *Keputusan agen (mudah dibatalkan):* toast bertombol bertahan 10 detik.
  **Lihat** membersihkan filter agar transaksi dapat ditemukan. **Simpan &
  catat lagi** menyebut bulan di toast dan mempertahankan form untuk isian
  berikutnya. Pada daftar semua periode tidak ada bulan yang perlu dituju.
  *Dari tinjauan (benar/aman dan tes/tampilan):* pada kode parkir, transfer
  IDR yang didebit 31 Oktober dan dikredit 1 November tidak menawarkan
  **Lihat** di daftar Oktober dompet penerima. Bulan kini mengikuti tanggal
  posting pada dompet yang dipilih. Bila kedua dompet terlihat, kedua sisi
  diperiksa. Tanggal yang tidak diketahui tidak ditebak. Mutan yang tidak
  menghapus filter masih lulus tes parkir. Tes kini memasang filter
  Pemasukan sebelum menyimpan pengeluaran dan memastikan **Lihat**
  menampilkan pengeluaran itu. Pada simpan yang ditolak karena kuota,
  form tetap terbuka dan tombol **Lihat** tidak muncul.
  *Tes:* `npm test` 74 file / 1.891 tes, termasuk 5 tes bulan tujuan. Build
  produksi dan 18/18 suite Chromium 154 lulus: UX 13/13, smoke 39 skenario,
  kerangka 4/4, recovery 16/16, cashflow 19/19. Median performa 4.894,5 ms,
  celah frame terbesar 219 ms. Sebelum MW, kedua kasus baru gagal karena
  toast hanya menyebut bahwa transaksi tersimpan. Empat mutan browser
  menggagalkan kedua kasus: salah bulan, tanpa fokus, tanpa aksi atau tanpa
  reset filter. Satu mutan unit gagal saat filter dompet diabaikan. **Lihat**
  dapat diklik pada 1440 terang, 390 gelap, serta 320 terang dan gelap.
  *Belum terbukti:* HP fisik dan pembaca layar. **Lihat** membuka halaman
  pertama bulan tujuan. Pada bulan dengan 68 baris, transaksi tertua baru
  terlihat pada halaman kedua. Ditindaklanjuti di MW-165: **Lihat** kini
  membuka halaman yang memuat barisnya.

- [x] **MW-165 — Lihat membuka halaman yang memuat transaksinya** (S) (ditambahkan 24 November 2026, tindak lanjut MW-115)
  Tombol **Lihat** di toast "Tersimpan di <bulan>" membuka halaman pertama
  bulan tujuan, padahal daftar memuat 50 baris per halaman. Pada bulan dengan
  68 baris, transaksi tertua yang baru disimpan ada di halaman kedua: pengguna
  menekan **Lihat** dan tetap tidak melihat barisnya. Direproduksi pada build
  produksi sebelum MW: sesudah **Lihat**, paginasi menampilkan "1–50 dari 68 ·
  Halaman 1 dari 2" dan barisnya tidak ada di halaman itu.
  *Perbaikan:* sesudah **Lihat**, daftar membuka halaman yang memuat baris
  itu, dan barisnya dibawa ke layar.
  *File:* `src/lib/historyView.ts`, `src/App.tsx`,
  `src/components/TransactionTable.tsx`, tes unit dan `tests/ux_browser.py`.
  *Selesai 24 Nov 2026:* **Lihat** kini membawa id transaksi yang baru
  disimpan. Sesudah filter dibersihkan dan bulan tujuan terbuka, daftar
  membuka halaman yang memuat baris itu pada urutan yang sedang berlaku
  (`pageOfEntry` di `src/lib/historyView.ts`). Barisnya lalu digulir ke
  layar. Efek ini diletakkan di bawah efek yang mengembalikan daftar ke
  halaman 1 saat bulan atau filter berubah, supaya halaman tujuan tidak
  tertimpa. Transfer dengan dua tanggal posting dicari lewat id yang sama di
  bulan yang dibuka. Id yang tidak ada di daftar tujuan tidak ditebak: daftar
  tetap di halaman 1 dan tidak digulir. **Simpan & catat lagi** tetap tanpa
  **Lihat**. Format dan isi data tersimpan tidak berubah.
  *Keputusan agen (mudah dibatalkan):* baris digulir ke tengah layar, bukan
  ke tepi terdekat, supaya tidak tertutup navigasi bawah di HP. Fokus tidak
  dipindahkan dan baris tidak diberi sorotan. Baris tabel mendapat atribut
  `data-entry-id` supaya bisa ditemukan.
  *Tes:* `npm test` 76 file / 1.916 tes, termasuk 6 tes halaman baris. Build
  produksi dan 18/18 suite Chromium lulus: UX 18/18, smoke 39 skenario,
  kerangka 4/4, recovery 17/17, cashflow 21/21. Median performa 5.931,2 ms,
  celah frame terbesar 264,9 ms. Sesudah itu dua baris tes ditukar, lalu
  `npm test`, build, UX 18/18, kerangka 4/4 dan smoke 39 skenario diulang dan
  lulus. Pada kode sebelum MW, kedua kasus baru gagal dengan "1–50 dari 68 ·
  Halaman 1 dari 2", dan 6 tes unit gagal karena fungsinya belum ada. Kasus
  browser baru (1440 dan 390) memeriksa baris tertua di halaman 2, baris
  terbaru di halaman 1 sesudah urutan "Terlama dulu", **Lihat** dari
  Ringkasan, transfer yang didebit 30 September dan dikredit 1 Oktober, baris
  yang dihapus tab lain sebelum **Lihat**, serta **Simpan & catat lagi**.
  Tiap baris harus berada di layar dan tidak tertutup navigasi. Delapan
  mutan gagal: tanpa gulir, gulir ke tepi terdekat, urutan efek dibalik,
  selalu halaman terakhir, id yang hilang ditebak ke halaman 2, urutan tidak
  dikembalikan ke terbaru, permintaan **Lihat** tidak dibersihkan, dan batas
  halaman bergeser satu baris. Mutan terakhir hanya tertangkap tes unit.
  Di luar suite, di Chromium: baris TRY di halaman 2 terlihat pada 1440
  terang dan 320 gelap, dan simpan yang ditolak kuota tidak memunculkan
  **Lihat**.
  *Dari tinjauan 25 Nov:* salah satu cadangan v1 yang sah dapat memuat id
  dengan karakter NUL. Saat transaksi itu diedit, **Lihat** membuka halaman
  yang tepat tetapi gagal menggulir ke barisnya karena `CSS.escape` mengganti
  NUL dengan karakter lain. Kini pencarian membandingkan id pada baris yang
  sudah muncul di tabel secara langsung. Kasus desktop Chromium gagal sebelum
  perbaikan. Sesudah perbaikan, tes halaman tersimpan lulus pada lebar 1440
  dan 390. Tes penghapusan dari tab kedua kini memakai tombol **Hapus
  transaksi**. Saat dicoba bersama PR #82, penggantian langsung isi penyimpanan
  di tes lama melewati kunci tulis aplikasi dan simpan berikutnya tertahan.
  Pada CI pertama PR #80, Firefox berhenti di suite pemulihan. Pada
  `0f59443`, kedua kasus **Lihat** (desktop dan ponsel) sudah dijalankan
  dan lulus di Firefox dan WebKit. Ketiga job CI lulus.
  *Tindak lanjut publikasi 25 Nov:* sesudah **Simpan & catat lagi**, tes
  kini menunggu kolom Nominal kosong dan mendapat fokus sebelum menekan
  Escape. Pada run publikasi 45551701535, formulir ponsel Chromium masih
  terbuka sesudah tes mengirim Escape.
  *Belum terbukti:* HP fisik dan pembaca layar belum diuji. Sesudah **Lihat**, fokus keyboard tidak berada
  di baris itu. Baris tidak disorot, jadi pengguna mengenalinya dari
  keterangannya. Pengaruh pada performa tidak terukur bersih: mesin sedang
  dipakai agen lain. Dalam 9 putaran sebelum/sesudah, median sebelum
  6.394–8.633 ms dan sesudah 6.619–9.116 ms. Sesudah lebih lambat di 6
  putaran dan lebih cepat di 3, rata-rata selisih +190 ms. Beberapa putaran
  melewati batas lokal pada kedua kode.

- [x] **MW-116 — "Cek saldo" yang cocok berakhir sebagai keberhasilan** (S)
  Bila saldo sama dengan catatan, petunjuk sudah berkata "Sama dengan catatan,
  jadi tidak ada selisih untuk dicatat.", tetapi **Simpan transaksi** memunculkan
  galat merah "Saldo sudah cocok; tidak perlu penyesuaian."
  (`src/lib/finance.ts:223-225`) dan Esc membuka "Buang isian transaksi?".
  - [x] **a.** Saat selisih 0, tombol utama menjadi "Saldo cocok · tutup", menutup
    tanpa pertanyaan buang-isian, dengan toast sukses.
    *Selesai 24 Nov 2026:* pada cek saldo baru, bila nominal yang diisi
    sama dengan saldo dompet hari ini, tombol utama berubah menjadi **Saldo
    cocok · tutup** (`TransactionModal.tsx`). Tombol itu dan Enter menutup
    form. Toast menyebut nama dompet dan menjelaskan tidak ada yang perlu
    dicatat. Esc dan Batal menutup tanpa toast bila hanya angka cocok yang
    diisi. Bila ada keterangan, Esc dan Batal meminta keputusan.
    *Keputusan agen (mudah dibatalkan):* cek saldo lama yang diedit sampai
    selisih nol tetap menampilkan galat lama karena catatan itu mungkin perlu
    dihapus secara sengaja. **Simpan & catat lagi** tetap tersedia seperti
    sebelumnya pada pemasukan dan pengeluaran. Butir b menunggu pemilik.
    *Dari tinjauan (benar/aman dan tes/tampilan):* pada kode parkir,
    cek baru bisa memberi toast cocok memakai saldo dari draf gagal simpan,
    dari dompet yang sudah hilang, atau dari catatan lama ketika dokumen
    terbaru tak terbaca. Cek yang melewati tengah malam juga memakai
    perbandingan kemarin. Keempatnya direproduksi di Chromium. Aplikasi
    kini memeriksa sumber saldo dan tanggal sebelum menutup form. Dalam
    profil sehat, saldo nol dan saldo TRY −12,34 sama-sama dapat dikonfirmasi.
    Dua mutan semula masih lulus: menulis ulang byte yang sama dan meminta
    peringatan tab untuk angka cocok saja. Tes kini menghitung operasi tulis
    dan memeriksa peristiwa `beforeunload` pada tiga keadaan isian.
    *Tes:* `npm test` 74 file / 1.891 tes dan build produksi lulus. Chromium
    lulus 18/18 suite termasuk recovery 17/17 dan UX 13/13. Median performa
    5.061,4 ms, celah frame terbesar 209,2 ms. Kasus cek saldo gagal pada
    kode sebelum MW. Tujuh mutan gagal pada kandidat dengan tes diperkuat:
    cek lama diperlakukan seperti cek baru, pengecualian buang-isian
    dicabut, keterangan diabaikan, byte yang sama ditulis lagi, dan tiga
    pemicu peringatan tab diubah. Tombol dapat diklik di 320, 390 dan 1440.
    *Belum terbukti:* HP fisik dan pembaca layar belum diuji. Tanggal
    terakhir diperiksa tidak disimpan.
  - [x] **b.** Simpan tanggal "terakhir dicek" per dompet.
    Usul ini memerlukan kunci penyimpanan tambahan.
    *Keputusan agen 2 Des 2026 (atas keputusan pemilik hari itu agar MW yang
    menunggu dikerjakan):* ya, dengan kunci tersendiri
    `uangku:balance-checks:v1` berisi `{ idDompet: "YYYY-MM-DD" }`. Kunci ini
    di luar format buku `uangku:v1` dan di luar file cadangan, jadi format
    lama dan cadangan lama tidak berubah. Kunci baru dibuat saat pengguna
    menekan **Saldo cocok · tutup** untuk pertama kali; sebelum itu tidak ada
    yang disimpan dan tidak ada yang tampil. Membatalkannya cukup dengan
    menghapus kunci itu: yang hilang hanya tanggalnya. Data contoh tidak
    dicatat dan tidak menampilkan tanggal.
    *Selesai 2 Des 2026:* kartu dompet menampilkan "Saldo dicek cocok 30 Nov"
    di bawah baris catatan terakhir (`WalletsPage.tsx`). Tanggal ditulis
    lewat `recordBalanceCheck` (`src/lib/balanceChecks.ts`): memegang kunci
    Web Locks yang sama dengan pemulihan lengkap, mengklaim teks persis yang
    digantinya, dan menolak selama pemulihan lengkap masih diperiksa. Tanggal
    yang sama tidak ditulis dua kali. Bila penulisan ditolak atau gagal,
    toast cocok tetap muncul dan tanggal lama tidak berubah. Isi kunci yang
    tak terbaca tidak ditimpa dan tidak ditampilkan. Tanggal sesudah hari ini
    (jam perangkat dimundurkan) tidak ditampilkan. Buku `uangku:v1` tidak
    disentuh. Toast tidak diubah.
    *Tes:* `npm test` 94 file / 2.133 tes (sebelumnya 93 / 2.121) dan build
    produksi lulus di Windows. 12 tes baru memeriksa validasi, baca-ulang
    teks yang ditulis, id dompet bernama `__proto__`, penolakan tanpa Web
    Locks, saat pemulihan, saat diklaim tab lain, dan saat kuota penuh.
    `tests/recovery_browser.py` (`test_adjust_today`) kini menuntut tepat
    satu `setItem` pada kunci baru, tanpa penulisan buku, dan tanggal yang
    bertahan sesudah muat ulang.
    *Belum terbukti:* tes browser belum dijalankan di mesin ini (Playwright
    tidak terpasang); buktinya dari CI pada PR. Tampilan baris baru belum
    dilihat di browser atau HP fisik. Tanggal tidak ikut **Cadangkan
    semuanya** dan tidak pindah perangkat. Tanggal menyatakan kapan cek
    dilakukan, bukan bahwa catatan tidak berubah sesudahnya: sesudah
    memulihkan cadangan lama, tanggal dompet ber-id sama tetap tampil.
    Tanggal dompet yang sudah dihapus tetap tersimpan (batas 500 dompet).
    Cek yang berakhir dengan penyesuaian tersimpan tidak memperbarui tanggal.

- [x] **MW-117 — Kurs: contoh mengikuti arah pasangan mata uang**
  Isian dan pratinjau transfer lintas mata uang ada di
  `src/components/TransactionModal.tsx:402–420`. Pengguna mengonfirmasi
  kurs sebelum menyimpan transaksi.
  - [x] **a.** (S) Contoh mengikuti pasangan mata uang.
    *Selesai:* isian menunjukkan jumlah mata uang tujuan untuk satu unit mata
    uang asal. Petunjuk angka menjelaskan cara mengetik desimal tanpa
    menyarankan harga tukar.
    *Tes:* sebelum perbaikan placeholder masih “Contoh: 400,5”. Sesudahnya
    Chromium desktop dan emulasi HP memeriksa IDR → TRY dan TRY → IDR. Keempat
    kasus FX di `tests/currency_import_browser.py`, 2.008 tes unit dan build
    produksi lulus.
    *Belum terbukti:* belum diperiksa pada HP fisik.
  - [x] **b.** (M) Balik arah isian kurs dan bandingkan dengan riwayat.
    *Keputusan agen:* tombol membalik satuan kutipan tanpa menukar dompet.
    Mengetik ulang dalam arah sebaliknya tetap menyimpan kurs dalam satuan
    tujuan per unit asal. Hanya membalik tampilan mempertahankan nilai
    asal, termasuk nominal tujuan pada catatan lama.
    *Selesai:* peringatan muncul bila kurs baru lebih dari 100 kali atau
    kurang dari 1/100 kurs transfer terakhir pada pasangan tersebut. Ini
    peringatan karena nilai transaksi sebenarnya tetap ditentukan pengguna.
    Pembanding dari `src/lib/transferRate.ts:5` memakai tanggal catatan
    terbaru, termasuk arah terbalik, dan mengabaikan entri yang sedang
    disunting. Pada tanggal sama dipakai entri terakhir dalam urutan ledger.
    *Tes:* kasus baru pada HP sintetis gagal di build awal karena tombol
    belum ada. Kelima kasus FX di `tests/currency_import_browser.py` lulus
    di Chromium, termasuk kedua ambang, arah terbalik, konfirmasi, overflow
    dan sunting keterangan pada nominal legacy maksimum. 2.052 tes unit di
    88 berkas serta build produksi lulus.
    *Belum terbukti:* pengoperasian pada HP fisik dan pembaca layar.

- [x] **MW-118 — Esc selalu menutup dialog** (S)
  *Selesai:* di `src/App.tsx:778`, Esc yang sampai di `document` meminta
  dialog teratas untuk menutup lewat urutan yang juga dipakai tombol Kembali
  (`src/lib/dialogHistory.ts:139`). Bila fokus di luar dialog, panel mengambil
  fokus sebelum menanyakan pembuangan isian (`src/components/Modal.tsx:15`).
  Membatalkan ganti-nama atau pertanyaan buang-isian tetap mempertahankan form.
  *Tes:* klik judul lalu Esc meninggalkan 1 dialog pada build awal. Sesudah
  perbaikan, 5 kasus Chromium lulus, termasuk dialog bertumpuk, fokus setelah
  Esc, ganti-nama kategori/template dan simpan yang masih berjalan
  (`tests/recovery_browser.py:629`). Unit 2.008/2.008, build lulus.
  *Belum terbukti:* Safari pada perangkat Apple dan pembaca layar belum diuji.

- [x] **MW-119 — Catatan transfer lama tidak melebarkan kolom tanggal** (S)
  *Selesai:* pada transfer v1 tanpa tanggal per sisi, kalimat tentang tanggal
  bank muncul di baris tersendiri dan membungkus di kolom tanggal
  (`src/components/TransactionTable.tsx:53`, `src/styles.css:413,415,566`).
  Saat kolom tanggal terlihat, pasangan nama dompet pada baris transfer lama
  juga dapat membungkus sehingga nominal dan tombol Ubah tetap terjangkau.
  *Tes:* awalnya kalimat sejajar dengan tanggal di lebar 900 px. Sesudah
  perubahan, penanda terletak di bawah tanggal dan tabel yang difilter ke
  transfer sintetis muat tanpa gulir mendatar pada 900, 1100, dan 1440 px.
  Pada 900 px CI awal, tabel masih selebar 620 px di Firefox dan 621 px di
  WebKit pada ruang 599 px. Sesudah nama dompet dapat membungkus, keenam
  pengukuran di Chromium dan Firefox ESR lulus. Pada ESR lebar tabel di 900 px
  turun dari 605 menjadi 587 px pada ruang 587 px. Nominal tampil utuh dan
  tombol rincian maupun Ubah bisa difokuskan pada 390, 900, 1100 dan
  1440 px di kedua mesin. Dua kasus UX Chromium, 2.051 tes unit dan build lulus.
  *Belum terbukti:* isi catatan pemilik dan tampilan pada tablet fisik.

- [x] **MW-120 — Konflik dua tab saat form terbuka**
  Form yang dibuka di tab B sebelum tab A menyimpan selalu gagal disimpan; kotak
  pemulihan dulu berada di bawah latar dialog (diperbaiki pada a); setelah dialog
  ditutup, tombol **Coba simpan lagi** dulu tidak menindaklanjuti konflik
  (diperbaiki pada b). Unduhan pemulihan tersedia.
  - [x] **a.** (S) Tampilkan pemberitahuan konflik dan aksinya di dalam dialog.
    *Selesai:* panel konflik mengikuti form transaksi, dompet, mata uang atau
    pratinjau kategori yang terbuka (`src/App.tsx:864–885`). Unduh draf atau
    minta muat ulang dari sana. Membatalkan konfirmasi mempertahankan isian.
    *Tes:* kasus dua tab gagal menemukan panel dalam form sebelum perbaikan.
    Sesudahnya tiga kasus pemulihan dan dua kasus kategori lulus di Chromium,
    termasuk pemeriksaan draf unduhan dan data tab yang sudah tersimpan.
    Lokal: 2.008 tes unit dan build produksi lulus.
    *Belum terbukti:* HP fisik dan pembaca layar.
  - [x] **b.** (S) Pada status konflik, ganti **Coba simpan lagi** dengan penjelasan.
    *Selesai:* panel mengarahkan pengguna membuka kembali form dari catatan
    terbaru (`src/App.tsx:878–887`). Gagal tulis karena kuota masih bisa dicoba ulang.
    *Tes:* kasus konflik kategori awalnya menemukan tombol yang seharusnya
    hilang. Kedua kasus Chromium (konflik dua tab dan coba ulang kuota) lulus
    sesudah perubahan. Lokal: 2.008 tes unit dan build produksi lulus.
    *Belum terbukti:* pembaca layar dan HP fisik.
  - [x] **c.** (M) — **butuh keputusan** Untuk entri baru, terapkan ulang perintah
    tambah ke data terbaru lewat Web Lock dan validasi yang sama. Perilaku sekarang
    (berhenti dan simpan draft) mengikuti aturan token di `AGENTS.md`.
    *Keputusan agen (3 Des 2026, atas keputusan pemilik 2 Des 2026):* ya, hanya
    untuk pengeluaran, pemasukan dan transfer baru tanpa baris bank dan tanpa
    pencocokan. Ubah transaksi, pencocokan yang mengganti baris, baris bersumber
    bank dan penyesuaian saldo (dihitung dari saldo yang terlihat) tetap berhenti
    di konflik dengan draft seperti sebelumnya. Menambah entri tidak menimpa
    perubahan tab lain, format data tidak berubah, dan cukup di-revert bila ingin
    kembali ke perilaku lama.
    *Selesai:* `CandidateOptions.reapply` di `src/lib/persistence.ts:51–58`.
    Bila form dibuat dari catatan lama, perintahnya dijalankan ulang pada catatan
    yang tampil (`:304–315`). Bila tab lain menang di dalam kunci, catatan terbaru
    dibaca lalu perintahnya dijalankan ulang, paling banyak dua kali
    (`:501–513`). Setiap tulisan ulang tetap lewat Web Lock, klaim dasar dan
    perbandingan token yang sama. Pembacaan yang masih tertinggal (token sama),
    tidak terbaca, atau dari versi lebih baru berhenti di konflik dan draft tetap
    tersimpan. `src/App.tsx:709–728` memberi perintah itu hanya untuk entri baru dan
    menolak bila ID sudah ada atau dompetnya diarsipkan di tab lain.
    *Tes:* enam kasus baru di `src/lib/persistence.test.ts:1661`. Sebelum
    perubahan tiga gagal (form usang, dua simpanan antre, tampilan tertinggal
    lalu menyusul). Tiga lainnya menjaga perilaku lama: tanpa perintah tetap
    konflik, perintah yang tidak cocok tetap draft, catatan tak terbaca tidak
    disentuh. Sesudahnya 2.302 tes unit dalam 110 berkas dan build produksi lulus.
    Tinjauan menambah dua kasus: catatan dari versi lebih baru tidak disentuh dan
    perintahnya tidak dijalankan, dan batas dua kali terbukti (tab lain terus
    menyimpan: tidak ada tulisan, draft tetap ada). Lokal: 2.304 tes unit lulus.
    `tests/recovery_browser.py` diperbarui: kasus baru `stale-new-entry-reapplied`.
    `stale-form-conflict` dan `newer-ledger-preserves-draft` kini memakai form
    ubah agar tetap menguji panel konflik. `queued-saves-one-winner` menerima
    satu atau dua simpanan sukses asalkan semuanya tersimpan.
    *Belum terbukti:* tes browser hanya jalan di CI (Playwright tidak terpasang
    lokal). Varian HP dan tema gelap tidak ditambah karena tidak ada tampilan
    baru. HP fisik dan pembaca layar juga belum dicoba.

- [x] **MW-121 — Pilihan jenis dan nama kolom terbaca oleh pembaca layar** (S)
  *Selesai:* lima jenis transaksi dan dua cara mengisi kurs menggunakan grup
  tombol dengan status terpilih (`src/components/TransactionModal.tsx:391`,
  `:451`). Nama dompet, nominal, kurs dan tanggal mengikuti label yang
  terlihat untuk tiap mode (`:386–402`). Kode mata uang menjadi deskripsi
  nominal. Tanggal debit dan kredit tetap dibedakan ketika tanggalnya dipisah.
  *Tes:* pada build MW-68, uji Chromium menemukan 0 dari 5 tombol dalam grup
  jenis. Pada kandidat, uji desktop dan HP di `tests/ux_browser.py:196`
  memeriksa kelima mode dan kedua arah pasangan mata uang. Di Ringkasan,
  pemilih Dompet pada form dan filter halaman bernama sama. Pemeriksaan
  dompet form yang sempat gagal kini lulus dengan cakupan dialog.
  Sebanyak 2.051 tes unit dalam 88 berkas dan build produksi lulus.
  *Belum terbukti:* ucapan pembaca layar dan interaksi di perangkat fisik.

- [x] **MW-122 — Di antrean "Perlu dirapikan", filter jenis berlaku di dalam antrean** (S)
  *Selesai:* pilihan jenis disaring bersama alasan rapikan di
  `src/lib/historyView.ts:94–95`. Status antrean tersendiri di
  `src/App.tsx:121,356` mempertahankan cakupan semua mata uang dan periode.
  Keluar lewat **Semua transaksi** atau **Reset filter**. Ini memperbarui
  perilaku dropdown yang dicatat di `docs/archive/KERANGKA_HALAMAN.md` 3.3.4 dan 3.6.1.
  *Tes:* sebelum perubahan, satu tes unit menampilkan pengeluaran yang sudah rapi
  dan tes Chromium kehilangan judul antrean saat memilih Pengeluaran. Setelah
  perbaikan, 2.051 tes unit dalam 88 berkas dan build produksi lulus. Chromium
  lulus tiga kasus antrean (desktop serta lebar 320 terang dan gelap) dan
  kelima kasus mutasi sumber, termasuk keluar sesudah mencocokkan transfer.
  *Belum terbukti:* interaksi pada HP fisik dan pembaca layar manual.

- [x] **MW-123 — Toast lama tidak menutupi dialog berikutnya** (S)
  Hanya terjadi bila dialognya tinggi: di 1440×900 pada dialog Pindah uang
  lintas mata uang toast menutupi bagian atas tombol X (bagian tengahnya tetap
  bisa diklik); di 390×844 toast menutupi judul dialog. Dialog Catat transaksi
  biasa tidak tertutup oleh toast lama. Pada alur **Simpan & catat lagi**,
  struk sukses yang baru juga menghalangi klik **Tutup** pada lebar 320 dan
  390 px saat pesan masih tampil.
  *Selesai 26 Nov 2026 (PR #98, `5294ac4`):* membuka dialog menutup pesan sukses sebelumnya. Struk pencatatan
  berulang muncul di bawah judul dalam form. Nominal kembali mendapat fokus
  ketika tombol penutup struk yang sedang difokuskan menghilang. Pesan galat
  tetap bisa diperiksa, dan **Lihat** tetap membuka transaksi yang baru
  disimpan dari form yang telah ditutup. Bila catatan atau transfer memerlukan
  dompet tambahan, alasannya tampil langsung pada form **Tambah dompet**.
  *Tes (historis, PR #98):* pada `2f39735` klik Tutup gagal di lebar 320 dan
  390 px. Pada kandidat, 2.008 tes unit dan build produksi lulus. Tujuh kasus
  Chromium lulus, termasuk fokus setelah struk hilang dan aksi **Lihat**.
  *Belum terbukti:* jangkauan tombol di HP fisik dan peramban selain Chromium.

- [x] **MW-124 — Halaman Transaksi di HP: baris pertama lebih dekat ke atas** (M)
  Sebelum rangkaian ini, pengukuran awal pada 390×844 menempatkan baris
  pertama di y=1112 dengan pengingat cadangan dan dua kontrol periode ("Bulan laporan" dan
  "Periode transaksi"). Melipat filter di balik tombol sudah direncanakan dan
  dibatalkan di MW-44, jadi **tidak** diusulkan lagi.
  - [x] **a.** *Selesai:* di HP kedua tombol berbagi satu baris dengan tinggi
    sentuh minimal 44 px. Cakupan semua periode disebut dalam deskripsi aksesibel
    tombol dan judul pendamping di dialog pratinjau
    (`src/styles.css:1550`, `src/components/CategoryAutomation.tsx:47`).
    *Tes:* regresi awal menemukan bilah setinggi 101 px pada lebar 360 px.
    Sesudah perbaikan tingginya 59 px pada 320, 360 dan 390 px. Pada fixture
    yang sama di 390 px, baris transaksi pertama naik
    dari y=1093 ke y=1068. Lulus 2.052 tes unit (88 berkas), build produksi,
    2 kasus UX dan 5 kasus visual kategori Chromium.
    *Belum terbukti:* ukuran aktual pada HP fisik dan pembacaan deskripsi oleh
    pembaca layar fisik.
  - [x] **b.** *Selesai:* baris antrean menampilkan lencana “Cek jenis”,
    “Isi kategori”, atau keduanya. Baris tetap menyebut kategori atau jenis yang
    sudah diketahui. Lencana memakai alasan dari `entryReviewStatus`
    (`src/components/TransactionTable.tsx:52,70`, `src/styles.css:1288`).
    *Tes:* sebelum perbaikan, tes Chromium gagal karena ketiga kombinasi tidak
    menampilkan lencana. Sesudahnya lulus 2.052 tes unit (88 berkas), build
    produksi, dan 12/12 kasus Chromium (`tests/bank_review_browser.py:317,388`),
    termasuk antrean di desktop dan HP 320 px, nominal serta rincian bank asli.
    Pada 390 px, baris yang hanya perlu kategori turun dari 246 ke 160 px;
    untuk dua alasan, dari 137 ke 129 px.
    *Belum terbukti:* ukuran pada HP fisik, Safari dan Firefox.
  - [x] **c.** *Keputusan agen dan hasil:* Transaksi memakai satu pemilih berlabel
    “Periode transaksi” di sebelah mata uang. Kontrol ini dapat berpindah bulan
    dengan panah, memilih bulan tertentu dan menampilkan seluruh catatan
    (`src/App.tsx:835–841`). Pemilih kedua di bilah filter dihapus.
    *Tes:* regresi awal menghitung dua pemilih pada halaman Transaksi. Pada
    390×844 di fixture kerangka, baris pertama kini di y=1016 (124a: y=1068).
    Lulus 2.052 tes unit (88 berkas), build produksi, serta 64 kasus Chromium
    (21 UX, 6 kerangka dan 37 arus rekening), termasuk pilihan semua periode,
    perpindahan bulan, pencarian, kalender dan navigasi kembali.
    *Belum terbukti:* posisi baris di HP fisik serta pengalaman pembaca layar.

- [x] **MW-125 — Kontrol form 16px di HP** (S)
  *Selesai:* pada lebar ≤760 px kolom teks, pemilih dan textarea memakai
  huruf 16 px; nominal mempertahankan huruf yang lebih besar
  (`src/styles.css:815–817`).
  *Tes:* sebelum perubahan delapan pemilih/isian yang terlihat di Transaksi
  berukuran 13–14 px pada lebar 360 px. Sesudah perubahan ukuran kontrol
  di Transaksi dan dialog transfer minimal 16 px. Grid filter tetap dua
  kolom tanpa luapan pada 360 dan 390 px (`tests/ux_browser.py:119–122,232`).
  Dua kasus UX Chromium, 2.051 tes unit dan build produksi lulus.
  *Belum terbukti:* perilaku zoom ketika fokus di Safari pada iPhone asli.

- [x] **MW-126 — Hapus transaksi: pesan yang benar dan "Urungkan"**
  Menghapus transaksi manual bersifat permanen, dan toastnya menyebut data bank
  yang tidak ada (diperbaiki pada `src/App.tsx:658–665`). Penghapusan butuh tiga langkah sengaja
  (ubah, Hapus, konfirmasi).
  - [x] **a.** (S) Toast "Transaksi dihapus." bila entri tidak punya data bank.
    *Selesai:* toast sesudah simpan memakai tautan entri yang juga menentukan
    apakah konfirmasi memerlukan alasan.
    *Tes:* sebelum perbaikan, penghapusan manual gagal pada teks toast. Sesudah
    perbaikan kelima kasus Chromium di `tests/source_browser.py` lulus, termasuk
    hapus manual di dokumen bermetadata dan hapus transfer bertaut mutasi.
    Lokal: 2.008 tes unit dan build produksi lulus.
    *Belum terbukti:* interaksi pada HP fisik.
  - [x] **b.** (M) Aksi **Urungkan** di toast untuk entri tanpa tautan bank: tulis
    kembali lewat controller hanya bila token tersimpan masih token
    setelah-hapus; selain itu katakan catatan sudah berubah.
    *Selesai 2 Des 2026:* toast "Transaksi dihapus." kini punya tombol
    **Urungkan** selama 10 detik, untuk transaksi dan transfer manual yang
    tidak bertaut mutasi bank. Menekannya menulis kembali dokumen sebelum
    hapus dan memunculkan "Transaksi dikembalikan." Penulisan lewat perintah
    baru `restorePrevious` di controller (`src/lib/persistence.ts`): token
    setelah-hapus dibandingkan di tab ini, lalu sekali lagi di dalam Web Lock
    bersama klaim teks dasar (MW-162). Bila token sudah lain, tidak ada yang
    ditulis dan toast galat berkata catatan sudah berubah.
    *Keputusan agen (mudah dibatalkan):* dikerjakan walau berstatus ditunda,
    sesuai keputusan pemilik 2 Desember 2026. Yang ditulis kembali adalah
    dokumen utuh sebelum hapus, bukan entri yang disisipkan ulang, sehingga
    baris metadata (asal entri, tanggal transfer) ikut kembali tanpa ditebak;
    ini aman justru karena token menjamin isi tersimpan masih hasil hapus itu.
    Urungkan yang ditolak tidak meninggalkan draf "belum tersimpan": draf itu
    kelak bisa menimpa perubahan yang lebih baru. Hapus yang menyisakan data
    bank tidak ditawari Urungkan, dan teks konfirmasi hapus tidak diubah.
    Format dan tempat penyimpanan tidak berubah.
    *Tes:* `npm test` 96 berkas / 2.167 tes (sebelumnya 2.157) dan build
    produksi lulus. Tujuh tes controller (`src/lib/persistence.test.ts`):
    kembali byte demi byte, ditolak sesudah simpan lain di tab ini, ditolak
    atas simpan tab lain yang belum terlihat maupun yang sudah sampai, kuota
    penuh tidak mengubah apa pun, draf sesudah hapus tidak disentuh, tanpa Web
    Locks tidak menulis. Mutan yang mengabaikan token setelah-hapus gagal di
    dua tes. Tiga tes roundtrip (`src/lib/manualDelete.test.ts`) memakai
    perintah hapus asli untuk pengeluaran, cek saldo dan transfer manual pada
    dokumen bermetadata. Kasus `manual-delete-after-metadata` di
    `tests/source_browser.py` (desktop dan HP) kini menekan Urungkan,
    membandingkan teks tersimpan, dan menguji penolakan sesudah teks diganti.
    *Belum terbukti:* tes browser hanya berjalan di CI, belum dijalankan
    lokal. Penolakan di browser disimulasikan dengan mengganti teks tersimpan
    dari halaman yang sama, bukan dari tab kedua sungguhan (jalur dua tab
    diuji di tes controller). HP fisik dan pembaca layar belum diuji; sesudah
    Urungkan ditekan fokus tidak dipindahkan secara khusus.

- [x] **MW-127 — Pencarian memberi tahu hasil di mata uang lain** (S)
  **Selesai.** Saat pencarian di mata uang aktif kosong, tombol menunjukkan jumlah
  hasil per mata uang lain. Memilih tombol mempertahankan kata cari, periode,
  jenis, dan kategori. Filter dompet kembali ke semua dompet di mata uang tujuan.
  *File:* `src/lib/historyView.ts:102`, `src/lib/historyView.test.ts`,
  `src/App.tsx:375` (jumlah), `:1115` (periode) dan `:1172` (tombol),
  `tests/kerangka_browser.py:82`.
  **Tes.** Sebelum perbaikan, 1 dari 26 tes pustaka gagal dan Chromium gagal
  menemukan tombol USD. Sesudahnya, `npm test` 2.052/2.052 (88 berkas),
  `npm run build` berhasil, dan 6/6 kasus Chromium pada build produksi lulus
  (desktop dan HP, termasuk pencarian dari IDR ke TL dan hasil di USD).
  **Belum terbukti.** Safari, Firefox, dan perangkat HP fisik.

### F5. Fitur

- [x] **MW-128 — Ringkasan menyebut total pemasukan, pengeluaran, dan selisih**
  Kartu "Uang masuk/keluar" adalah arus rekening (termasuk transfer keluar,
  tarik tunai, dan biaya) sesuai keputusan pemilik, jadi bukan angka "berapa
  pengeluaranku bulan ini". Total pengeluaran berkategori hanya tampil di judul
  panel saat panel dilipat, dan pemasukan tidak pernah dijumlahkan. Kedua kartu
  dan labelnya tetap.
  - [x] **a.** (S) Total pengeluaran tampil juga saat panel kategori terbuka.
    *Selesai 24 Nov 2026:* Ringkasan menampilkan “Total pengeluaran · N
    kategori” beserta jumlahnya di atas daftar kategori yang dibuka. Saat
    panel dilipat, jumlah yang sama tetap tersedia di judul. `src/App.tsx`
    menggunakan total pengeluaran terkonfirmasi dari laporan yang sudah ada.
    *Keputusan agen (mudah dibatalkan):* N menghitung kategori yang memiliki
    pengeluaran dalam cakupan laporan. Anggaran saja tidak menambah N. Bila
    sebagian kategori diringkas, total tetap mencakup seluruh kategori.
    *Dari tinjauan:* profil sintetis yang valid dengan dua arus besar dan
    anggaran Pendidikan membuat laporan gagal karena batas nominal aman.
    Pada kode parkir, panel terbuka menampilkan ₺0, padahal ada pengeluaran
    Pendidikan ₺1. Kini tertulis “Total pengeluaran belum dapat dihitung.”
    tanpa menampilkan angka pengganti. Delapan pemeriksaan tampilan mencakup
    1440 terang, 390 gelap, serta 320 terang/gelap dengan dan tanpa anggaran.
    Dua pengeluaran ₺21 dan ₺12,90 berjumlah ₺33,90 saat dibuka dan dilipat.
    *Tes:* `npm test` 74 file / 1.891 tes dan build produksi lulus. Chromium
    154: cashflow 20/20, kategori 28/28, kerangka 4/4. Tes baris total gagal
    pada kode sebelum MW dan pada dua mutan (salah hitungan atau nominal).
    Tes profil yang melampaui batas gagal pada kode parkir.
    *Belum terbukti:* HP fisik dan pembaca layar belum diuji. Pada galat
    perhitungan, judul panel lipat masih memakai pesan kosong lama
    (ditangani di MW-166).
  - [x] **b.** (S–M) `incomeTotal` di `buildCashflowReport`
    (`src/lib/cashflowReport.ts`) dan satu baris ringkas "Pemasukan · Pengeluaran
    · Selisih (tanpa pindah uang antar dompetmu)". Baris "Perlu dicek" belum
    ikut sampai ditinjau.
    *Selesai 24 Nov 2026:* Ringkasan menampilkan Pemasukan, Pengeluaran,
    dan Selisih di bawah kartu arus rekening. Ketiganya mengikuti dompet,
    mata uang, dan periode yang dipilih. Saat panduan awal tampil atau laporan
    gagal dihitung, baris ini disembunyikan (`CashflowOverview.tsx`).
    *Keputusan agen (mudah dibatalkan):* `buildCashflowReport` menjumlahkan
    posting biasa positif yang sudah berjenis `income`. Perlu dicek,
    perpindahan dana, transfer, dan penyesuaian tidak ikut pemasukan.
    Pengeluaran memakai `categoryExpenseTotal`, termasuk biaya transfer.
    Ringkasan hanya membaca jenis dan kategori yang sudah tersimpan.
    *Dari tinjauan (benar/aman dan tes/tampilan):* transfer TRY ke USD
    menampilkan pengeluaran biaya ₺2 di sisi pengirim dan pemasukan $0 di
    penerima. Di batas nominal aman, selisih satu kuruş tampil +₺0,01 pada
    lebar 320 gelap. Byte catatan tetap identik. Tes membaca nominal dan
    tanda di layar, termasuk nol tanpa tanda.
    *Tes:* `npm test` 74 file / 1.893 tes dan build produksi lulus.
    Chromium: cashflow 20/20, kategori 28/28, kerangka 4/4. Kasus pada kode lama gagal di tiga tes unit dan tiga
    kasus browser. Mutan semua kredit gagal di dua tes unit dan ketiga kasus
    browser. Tiga mutan tampilan gagal saat label pemasukan salah, baris
    muncul bersama panduan awal, atau angka nol muncul saat laporan gagal.
    Delapan pemeriksaan tambahan mencakup 1440 terang dan 320 gelap.
    *Belum terbukti:* HP fisik dan pembaca layar belum diuji.
  - [x] **c.** (S) Angka bulan sebelumnya di baris itu. Catatan: perbandingannya
    bulan penuh lawan bulan berjalan (`docs/archive/KERANGKA_HALAMAN.md` 1.3.2).
    *Selesai 24 Nov 2026:* Ringkasan menyebut pemasukan, pengeluaran dan
    selisih untuk bulan kalender sebelumnya pada baris pembanding. Nama
    bulan, tahun, dan “sebulan penuh” tertulis di situ. `src/App.tsx` dan
    `CashflowOverview.tsx` memakai cakupan laporan yang dipilih.
    *Keputusan agen (mudah dibatalkan):* bulan berjalan hanya sampai hari
    ini. Bulan sebelumnya mencakup tanggal pertama sampai terakhir.
    Pembanding tersembunyi bila periode seluruh catatan, bulan pilihan belum
    dimulai, atau kedua total terkonfirmasi bulan sebelumnya nol.
    *Dari tinjauan (benar/aman dan tes/tampilan):* pada 15 Januari, transaksi
    31 Desember ikut pembanding, sedangkan 16 Januari belum masuk baris
    sekarang. Saat total Desember melampaui batas aman, ringkasan Januari
    tetap berfungsi. Tes awal belum membedakan arus rekening dari pengeluaran
    dan pemasukan terkonfirmasi. Kasus lintas tahun kini memeriksa keduanya
    pada tiga dompet, termasuk penerima kredit yang masih perlu dicek.
    *Tes:* `npm test` 74 file / 1.893 tes dan build produksi lulus.
    Chromium: cashflow 21/21 dan kerangka 4/4. Dua kasus gagal pada kode
    sebelum MW. Empat mutan gagal (bulan, tanda selisih, kredit tertunda
    ikut, atau pembanding nol tetap terlihat). Lebar 1440 terang dan 320
    gelap menampilkan ₺6, ₺10, dan −₺4 tanpa luapan.
    *Belum terbukti:* HP fisik dan pembaca layar belum diuji. “Sebulan penuh”
    menyebut rentang tanggal kalender. Kelengkapan mutasi bank tidak diukur.

  Tidak diusulkan: menyamakan angka "keluar" halaman Transaksi dengan total
  kategori di Ringkasan lewat penambahan biaya transfer (usul awal peninjau).
  Angka itu juga menghitung baris Perpindahan dana, jadi tetap tidak akan sama,
  dan perilakunya dicatat di `docs/archive/KERANGKA_HALAMAN.md:751-755`; mengubahnya butuh
  keputusan tersendiri.

- [x] **MW-166 — Judul panel kategori yang dilipat tidak berkata "belum ada pengeluaran" saat total gagal dihitung** (S) (ditambahkan 24 November 2026, tindak lanjut MW-128a)
  Saat laporan arus rekening gagal dihitung (total melewati batas nominal
  aman), panel "Kategori pengeluaran terkonfirmasi" yang terbuka menulis
  "Total pengeluaran belum dapat dihitung." sejak MW-128a. Judul panel yang
  dilipat masih menulis "Belum ada pengeluaran terkonfirmasi · ketuk untuk
  melihat". Itu salah: pengeluarannya ada, hanya belum bisa dijumlahkan.
  *Selesai 24 Nov 2026:* Saat laporan gagal dihitung, judul panel kategori
  yang dilipat menulis "Total pengeluaran belum dapat dihitung · ketuk untuk
  melihat", tanpa angka. Panel "Rincian arus rekening" bermasalah sama dan
  ikut diperbaiki. Judul lipatnya, yang di HP terlipat sejak awal, dan baris
  tabelnya menulis "Rincian arus belum dapat dihitung", bukan lagi "Belum
  ada arus". Laporan yang berhasil dihitung tetap memakai kalimat lama, baik
  berisi maupun kosong. Teks judul kategori kini dibuat `categoryFoldSummary`
  di `src/lib/dashboardView.ts`. Judul dan isi panel kategori membaca syarat
  yang sama, yaitu laporan tidak ada.
  Bagian Ringkasan lain pada galat yang sama diperiksa dan tidak diubah.
  Kartu uang masuk, uang keluar, dan saldo menulis "—" atau "Belum
  tersedia". Baris pemasukan, pengeluaran, selisih dan pembanding bulan lalu
  tersembunyi. Judul lipat "Perhitungan saldo periode" menulis "Belum dapat
  dipastikan". Tidak ada angka nol pengganti di layar.
  *Keputusan agen (mudah dibatalkan):* akhiran "· ketuk untuk melihat" tetap
  dipakai pada keadaan gagal supaya judul lipat seragam, walau isi panelnya
  hanya satu kalimat. Perbaikan panel rincian arus masuk MW ini karena sama
  kecilnya: dua syarat di `CashflowOverview.tsx`. Keterangan kaki panel
  kategori disembunyikan saat laporan gagal (satu syarat di `src/App.tsx`).
  *Dari tinjauan (benar/aman dan tes/tampilan):* perilakunya dinilai benar
  dan aman. Tiga mutan lolos dari tes awal: judul rincian arus menyebut
  gagal pada laporan yang berisi, mata uang tetap pada judul kategori, dan
  isi panel kategori menyebut gagal pada periode kosong. Tesnya ditambah:
  judul rincian dibaca pada laporan berisi ("2 jenis operasi", dan "1 jenis
  operasi" di USD), tanda $ dipatok, dan isi panel kosong dibaca. Keterangan
  kaki "Semua debit rekening tetap dihitung pada arus di atas." tampil juga
  saat arus di atasnya tidak terhitung; kini disembunyikan pada keadaan itu.
  Peninjau memeriksa lebar 1440, 1024, 800, 768, 761, 760, 390 dan 320 tanpa
  luapan. Byte catatan tetap identik.
  *Tinjauan ulang 25 Nov 2026:* judul kategori, isi panel, dan keterangan
  kaki memakai keberadaan laporan yang sama. Tes mencakup perpindahan dari
  TRY yang gagal dihitung ke USD yang berisi lalu kembali, serta periode
  kosong. Tidak ditemukan masalah baru pada perbaikan sesudah tinjauan.
  *Tes:* `npm test` 76 file / 1.913 tes dan build produksi lulus. Chromium:
  arus kas 23/23, kerangka 4/4, kategori 28/28, bank otomatis 18/18. Kasus
  profil yang melampaui batas berjalan di 1440 terang, 320 gelap, dan 390
  terang. Kedua panel dilipat lalu dibuka lagi, lalu mata uang diganti ke
  USD dan kembali. Pada sumber sebelum MW ketiga kasus itu gagal (arus kas
  20/23), dan satu dari tiga tes unit baru gagal pada logika lama. Sembilan
  mutan terdeteksi: tiga teks lama, angka nol pengganti, judul yang selalu
  gagal, isi panel yang kembali kosong, dan tiga keadaan kosong yang ikut
  disebut gagal. Sesudah tinjauan tujuh mutan lagi terdeteksi: tiga yang
  semula lolos, judul rincian berisi yang disebut kosong, dan tiga pada
  keterangan kaki. Sembilan mutan awal diulang dengan hasil sama.
  Tangkapan layar 1440 terang, 390 gelap, serta 320 terang
  dan gelap: teks membungkus 1–3 baris tanpa terpotong atau meluber.
  Diperiksa terpisah di 1440 terang dan 390 gelap: periode seluruh catatan,
  cakupan satu dompet, serta Enter dan Spasi pada judul.
  *Belum terbukti:* HP fisik dan pembaca layar belum diuji. Firefox dan
  WebKit belum dijalankan, hanya Chromium. Galat selain batas nominal aman
  tidak direproduksi.
  Temuan di luar lingkup yang kemudian ditangani di MW-167:
  pada profil yang sama, membuka Transaksi dari Ringkasan mengosongkan
  layar (galat "Nominal tampilan harus berupa integer yang tepat." saat
  total riwayat dijumlah di `src/App.tsx`). Muat ulang kembali ke Ringkasan
  dan byte catatan tetap sama.
  *File:* `src/lib/dashboardView.ts` + tes, `src/App.tsx`,
  `src/components/CashflowOverview.tsx`, `tests/cashflow_browser.py`.

- [x] **MW-167 — Transaksi tetap dapat dibuka ketika total riwayat melampaui batas angka aman** (S, tindak lanjut MW-166)
  *Selesai 26 Nov 2026 (PR #89, `e17a263`):* riwayat menjumlahkan uang
  masuk dan keluar dalam satuan terkecil dengan
  `BigInt`, dari seluruh baris yang lolos filter. Pemformat uang yang sudah
  mendukung `BigInt` dapat menampilkan jumlah persisnya, termasuk pecahannya.
  Pada profil uji, saldo bersih nol dan kedua total TRY masing-masing
  9.007.199.254.741.091 satuan terkecil. Sebelum perbaikan, membuka Transaksi
  dari Ringkasan pada layar 1440 dan 320 piksel mengosongkan halaman.
  Tes membuka rincian baris, mempersempit pencarian sampai satu catatan,
  berpindah ke USD, serta membandingkan byte catatan tersimpan.
  *Tes (historis, PR #89):* dua regresi gagal pada `d7bf7c8`. Pada `e17a263`,
  1.991/1.991 tes unit, build produksi, dan 25/25 kasus Chromium di
  `tests/cashflow_browser.py` lulus, termasuk kedua regresi.
  *Belum terbukti:* HP fisik dan peramban selain Chromium.

- [x] **MW-129 — Kesegaran catatan per dompet**
  Kartu dompet dan Ringkasan memberi label "Saldo aktual `<hari ini>`" tanpa
  menyebut sampai tanggal berapa catatan atau mutasi bank yang diimpor; periode
  mutasi tersimpan hanya tampil di halaman Impor. Memakai tanggal yang sudah
  tersimpan saja, tidak ada yang ditebak.
  - [x] **a.** (S) `src/lib/walletFreshness.ts` + tes: tanggal posting terakhir dan
    akhir periode mutasi terakhir per dompet.
    *Selesai 24 Nov 2026:* `walletFreshness(data, today)` menghitung tanggal
    posting terakhir sampai hari acuan dan akhir periode mutasi terbaru untuk
    tiap dompet. Keduanya bisa kosong secara terpisah. Fungsi hanya membaca
    dokumen dan mengembalikan hasil mengikuti urutan dompet.
    *Keputusan agen (mudah dibatalkan):* transfer memakai tanggal tiap sisi
    dari konteks transfer atau tautan sumber. Sisi tanpa tanggal dilewati.
    Transfer lama tanpa keduanya memakai tanggal transaksi untuk kedua
    dompet, mengikuti perhitungan saldo. Akhir periode mutasi mengikuti
    dokumen yang tersimpan meskipun melewati hari acuan.
    *Dari tinjauan (benar/aman dan tes):* pada data yang diterima validator,
    debit tanggal 18 sudah dihitung pada tanggal 19. Kredit tanggal 20 baru
    dihitung pada tanggal 20, meski periode mutasinya sudah tersimpan.
    Urutan catatan dan mutasi dalam dokumen tidak menentukan tanggal terbaru.
    *Tes:* `npm test` 75 file / 1.902 tes dan build produksi lulus.
    Sembilan tes fokus lulus. Pada kode sebelumnya, modul belum ada dan tes
    gagal dimuat. Sepuluh mutan gagal pada tanggal, urutan, atau periode.
    Profil sintetis Jago PDF, Ziraat XLSX, dan CSV umum diuji melalui jalur
    impor, serialisasi, dan buka ulang.
    *Belum terbukti:* fungsi belum dipakai halaman aplikasi pada butir ini.
    Tidak ada pengujian browser lokal untuk helper ini.
  - [x] **b.** (S) Satu baris di kartu dompet: "Catatan terakhir 12 Nov · mutasi
    bank sampai 19 Okt". *File:* `src/components/WalletsPage.tsx`, `src/App.tsx`,
    `tests/wallet_browser.py`.
    *Selesai 24 Nov 2026:* kartu Dompet menampilkan tanggal catatan terakhir
    dan akhir periode mutasi yang tersimpan di bawah saldo, termasuk pada
    tab Arsip. Tahun ditulis untuk tanggal di luar tahun berjalan.
    `src/App.tsx` menghitungnya saat berada di Dompet. `WalletsPage.tsx`
    menampilkan hasil dan ikut diperbarui ketika tanggal lokal berubah.
    *Keputusan agen (mudah dibatalkan):* dompet kosong bertuliskan “Belum
    ada catatan.” Dompet dengan histori yang hanya memuat tanggal mendatang
    atau yang tidak diketahui menyebut tanggal terakhir belum tersedia.
    Saat data belum berhasil disimpan atau sumber perlu dipulihkan,
    “Tanggal catatan dan mutasi belum dapat dipastikan.” menggantikan tanggal.
    *Dari tinjauan (benar/aman dan tes/tampilan):* transaksi 30 Oktober yang
    gagal karena kuota sempat ditampilkan sebagai catatan terakhir meski
    penyimpanan masih berakhir 3 Oktober. Tanggal juga sempat ditampilkan
    ketika tab lain membuat data tidak terbaca. Sesudah perbaikan, tanggal
    baru muncul setelah simpan ulang berhasil. Pada lebar 320 gelap, teks
    panjang membungkus di antara saldo dan tombol. Saat Istanbul berganti
    hari, transaksi yang tadinya di masa depan muncul tanpa muat ulang.
    *Tes:* `npm test` 76 file / 1.906 tes dan build produksi lulus.
    Chromium: dompet 24/24, pemulihan 17/17, kerangka 4/4. Sebelum MW,
    empat tes format dan kasus kartu gagal. Enam mutan tampilan gagal.
    Kedua regresi tanggal/penyimpanan gagal pada kode parkir.
    *Belum terbukti:* HP fisik dan pembaca layar belum diuji. Arsip uang
    tunai lama memakai tampilan tersendiri. Kelengkapan mutasi tidak diukur.
  - [x] **c.** (S–M) Pengingat di Ringkasan untuk dompet yang punya mutasi tersimpan
    tetapi belum menjangkau bulan lalu; bisa ditutup sampai besok.
    *Selesai 24 Nov 2026:* Ringkasan mengingatkan dompet aktif yang mutasi
    bank tersimpannya berhenti sebelum tanggal 1 bulan lalu. Dompet dengan
    akhir periode terlama disebut lebih dulu. **Impor mutasi** membuka Impor.
    `staleStatements` dan `statementReach` di `walletFreshness.ts` membaca
    akhir periode tersimpan. Pengingat dipasang di `src/App.tsx`.
    *Keputusan agen (mudah dibatalkan):* tanggal 1 bulan lalu sudah cukup.
    Dompet tanpa mutasi tersimpan, cash, dan arsip dikecualikan. Kotak hanya
    tampil pada Ringkasan data sendiri. Peringatan penyimpanan mendapat
    giliran pertama, lalu pengingat cadangan. **Nanti saja** memakai kunci
    lama `uangku:backup-reminder-dismissed:v1` dan menutup semua pengingat
    sampai besok menurut tanggal perangkat.
    *Dari tinjauan (benar/aman dan tes/tampilan):* pada kode parkir, kotak
    masih mengajak impor ketika transaksi gagal disimpan karena kuota.
    Kini kotak menunggu penyimpanan pulih. Nama dompet 60 huruf tanpa spasi
    dahulu membuat isi kotak selebar 786 piksel di layar 320. Sesudah teks
    membungkus, isi serta kotak sama-sama 286 piksel. Kasus beberapa dompet
    mengunci urutan, pengecualian cash/arsip, dan lebar isi kotak.
    *Tes:* `npm test` 76 file / 1.910 tes dan build produksi lulus.
    Seluruh 18 suite Chromium lulus, termasuk UX 16/16, pemulihan 17/17,
    dompet 24/24 dan arus kas 21/21. Median performa 5.016,48 ms dari
    batas 7.000 ms, jeda frame maksimum 238,3 ms dari batas 350 ms.
    Empat tes unit dan dua kasus browser gagal pada sumber sebelum MW.
    Tujuh mutan keputusan/tampilan terdeteksi. Regresi draf yang gagal
    disimpan dan nama panjang gagal pada kode parkir.
    *Belum terbukti:* HP fisik dan pembaca layar belum diuji. Tanggal akhir
    periode tersimpan tidak membuktikan kelengkapan mutasi bank.

- [x] **MW-130 — Anggaran memberi peringatan**
  Status anggaran hanya terlihat di panel kategori Ringkasan (terakhir di HP)
  dan hilang saat satu dompet dipilih. Anggaran hanya menghitung pengeluaran
  terkonfirmasi, jadi tepat setelah impor angkanya terlalu rendah sampai baris
  "Perlu dicek" ditinjau.
  - [x] **a.** (S) `budgetProgress` di `src/lib/budgets.ts` menghitung porsi
    batas yang terpakai dan porsi bulan kalender yang telah berjalan sampai
    hari ini (inklusif). Bulan lalu bernilai 1, bulan mendatang 0.
    *Keputusan:* 80% sampai tepat 100% termasuk hampir habis. Di atas 100%
    berarti lewat. Perbandingan memakai satuan terkecil sebelum pembulatan.
    *Tes:* 3 kasus regresi gagal sebelum fungsi ada; sesudahnya 2.056 tes
    unit di 88 berkas dan build produksi lulus. Kasus meliputi tahun kabisat,
    batas 80/100%, nominal mendekati batas aman dan masukan tidak valid.
    *Belum terbukti:* tampilan peringatan diuji pada subbutir b.
  - [x] **b.** (S–M) Ringkasan menampilkan satu peringatan dari angka kategori
    terkonfirmasi untuk semua rekening mata uang pilihan, juga saat satu dompet
    dipilih. Lihat `budgetWarning` di `src/App.tsx`.
    *Keputusan:* dahulukan kategori yang lewat, sebut jumlah kategori lain.
    Pada seluruh catatan, bandingkan anggaran dengan bulan berjalan. Peringatan
    menunggu pengingat ruang, cadangan, dan mutasi. “Nanti saja” memakai
    penundaan pengingat hari itu yang sudah ada.
    *Tes:* regresi Chromium gagal ketika banner belum ada. Sesudah perubahan,
    2.056 tes unit di 88 berkas, build produksi dan enam skenario anggaran
    Chromium lulus, termasuk batas 80/100%, satu dompet, seluruh catatan,
    prioritas cadangan, serta desktop terang dan HP gelap.
    *Belum terbukti:* perangkat fisik dan mesin browser selain Chromium.
  - [x] **c.** (M) Di form pengeluaran: "Sisa anggaran Makan & minum bulan ini: Rp
    40.000".
    *Selesai 2 Des 2026:* di bawah pilihan Kategori pada form pengeluaran
    tampil sisa batas bulanan kategori itu. Setelah nominal diisi, baris yang
    sama menyebut sisa atau kelebihan sesudah transaksi ini. `budgetRemaining`
    di `src/lib/budgets.ts` menghitungnya; barisnya dipasang di
    `src/components/TransactionModal.tsx`. Baris ini hanya membaca: tidak ada
    kunci simpan baru dan anggaran maupun catatan tidak ditulis.
    *Keputusan agen (mudah dibatalkan):* angka memakai sumber yang sama dengan
    peringatan 130b, yaitu pengeluaran terkonfirmasi semua rekening pada mata
    uang dompet yang dipilih, dan kalimatnya menyebut hal itu. Bulan mengikuti
    tanggal transaksi: “bulan ini” atau nama bulannya. Bulan yang belum mulai,
    kategori tanpa batas, pemasukan, perpindahan dana, data contoh, dan
    keadaan pemulihan tidak menampilkan apa pun. Saat mengubah pengeluaran
    tersimpan pada kategori dan bulan yang sama, baris menyebut “Sudah
    termasuk transaksi ini” tanpa perkiraan. Dalam mode privasi nominal
    ditutup dan perkiraan disembunyikan.
    *Tes:* empat kasus unit baru gagal sebelum fungsi ada; sesudahnya 2.097
    tes unit di 90 berkas dan build produksi lulus. Kasus Chromium
    `budget-form` (desktop terang dan HP gelap 390 px) ditambahkan di
    `tests/category_browser.py` dan hanya dijalankan CI.
    *Tinjauan 2 Des 2026:* total yang dibaca hanya mencakup rekening (bukan
    dompet tunai) dan berhenti di hari ini. Karena itu baris tidak tampil
    bila dompet yang dipilih dompet tunai, dan “Sudah termasuk transaksi ini”
    hanya ditulis bila catatan tersimpan memang ada di total itu: bukan dari
    dompet tunai dan tanggalnya tidak sesudah hari ini (`countedInBudget`,
    dua kasus unit; 2.121 tes unit di 93 berkas lulus sesudah `main` digabung).
    *Belum terbukti:* perangkat fisik dan pembaca layar. Kasus `budget-form`
    hanya ada di Chromium, Firefox, dan WebKit milik CI. Tampilan mode privasi,
    nama kategori sangat panjang, dompet tunai, dan catatan bertanggal sesudah
    hari ini belum punya kasus browser. Baris “Perlu dicek” tetap belum
    dihitung, jadi sisa bisa terlalu besar tepat setelah impor. Pengeluaran
    baru bertanggal sesudah hari ini (masih di bulan yang sama) tetap diberi
    perkiraan, walau baru masuk total ketika tanggalnya tiba.
  - [x] **d.** (M, opsional) — **butuh keputusan** Batas bulanan keseluruhan atau
    sisa yang dibawa ke bulan berikutnya; butuh entri baru di format anggaran
    yang ditolak versi aplikasi lama.
    *Selesai 2 Des 2026:* yang dibuat adalah batas bulanan keseluruhan. Di
    Kelola kategori → Anggaran ada kolom opsional “Batas seluruh pengeluaran”
    per mata uang. Bila diisi, panel kategori Ringkasan (periode bulanan,
    semua rekening) menampilkan baris “Batas seluruh pengeluaran” dengan
    batang, sisa atau kelebihannya, dan peringatan 130b ikut memeriksanya
    mulai 80%. Angkanya adalah total pengeluaran terkonfirmasi bulan itu,
    sama dengan “Total pengeluaran” di panel, termasuk kategori tanpa
    anggaran sendiri. Logikanya di `src/lib/budgets.ts`
    (`validateTotalBudgets`, `budgetAlert`); penyimpanannya di
    `src/hooks/useCategorySettings.tsx`.
    *Keputusan agen (mudah dibatalkan), atas keputusan pemilik 2 Des 2026
    agar butir yang menunggu dikerjakan dengan opsi paling aman:* dipilih
    batas keseluruhan, bukan sisa yang dibawa. Batas keseluruhan cukup satu
    angka dan tidak bergantung pada riwayat; sisa yang dibawa harus
    menghitung ulang bulan-bulan lalu dan hasilnya berubah setiap kali
    catatan lama dikoreksi. Format `uangku:budgets:v1` tidak diubah sama
    sekali, justru karena entri baru di sana akan ditolak versi lama dan
    mengunci bagian anggaran. Batas ini disimpan di kunci tersendiri
    `uangku:budget-total:v1` (pola MW-116b): kuncinya baru ada setelah batas
    pertama disimpan dan dihapus lagi saat batas terakhir dikosongkan, versi
    lama aplikasi tidak membaca maupun menulisnya, dan file cadangan tidak
    berubah. Penulisan lewat simpan pengaturan kategori yang sudah ada: Web
    Locks, klaim teks lama per kunci, ditolak saat pemulihan berjalan, dan
    dikembalikan bila penulisan pengaturan sesudahnya gagal. Nilai tersimpan
    yang tidak terbaca mengunci kolomnya dan tidak ditimpa. Urutan
    peringatan: yang lewat lebih dulu; pada tingkat yang sama batas
    keseluruhan mendahului kategori. Membatalkan: kosongkan kolomnya.
    *Tes:* 9 kasus unit baru di `src/lib/budgets.test.ts` (6 gagal sebelum
    kode ada) dan 3 kasus `CategoryManager.test.tsx`; `npm test` 110 berkas /
    2.288 tes (sebelumnya 2.276) dan build produksi lulus. Format anggaran
    kategori lama diuji tetap terbaca dan tertulis sama persis, dan kedua
    format saling menolak. Tiga mutan gagal (batas keseluruhan diabaikan,
    urutan “lewat dulu” dilepas, peta kosong tetap ditulis). Kasus Chromium
    `budget-total` (desktop terang dan HP gelap 390 px) ditambahkan di
    `tests/category_browser.py` dan hanya dijalankan CI.
    *Belum terbukti:* kasus `budget-total` belum pernah dijalankan di mesin
    ini; perangkat fisik dan pembaca layar belum diuji. Penyimpanan di hook
    tidak punya tes unit, hanya kasus browser (tab usang, nilai rusak, kunci
    dihapus). Batas ini tidak ikut “Cadangkan semuanya” dan tidak berubah
    saat cadangan dipulihkan; kalimat di kolomnya menyebut hal itu. Form
    pengeluaran (130c) belum menyebut sisa batas keseluruhan. Sisa yang
    dibawa ke bulan berikutnya tidak dibuat. Baris “Perlu dicek” dan dompet
    tunai tetap tidak dihitung, sama seperti anggaran kategori. Baris tabel
    “Keputusan yang perlu diambil” untuk MW-130d sengaja tidak disentuh di PR
    ini.

- [x] **MW-131 — Tren 6 bulan**
  Tidak ada grafik atau tampilan multi-bulan; satu-satunya pembanding adalah
  bulan sebelumnya di bawah dua kartu.
  - [x] **a.** (M) `src/lib/monthlyTrend.ts` + tes: per bulan dan mata uang,
    pemasukan dan pengeluaran terkonfirmasi (termasuk biaya) serta pengeluaran
    per kategori.
    *Selesai 2 Des 2026:* `buildMonthlyTrend` menghitung enam bulan kalender
    yang berakhir di bulan berjalan, urut dari yang terlama, untuk satu mata
    uang. Tiap bulan memuat pemasukan, pengeluaran, dan pengeluaran per
    kategori dari terbesar. Hasilnya juga memuat daftar kategori sepanjang
    enam bulan itu (bahan MW-131c). Modul ini hanya membaca catatan dan belum
    dipakai tampilan mana pun, jadi tidak ada yang berubah di layar atau di
    data tersimpan.
    *Keputusan agen (mudah dibatalkan):* aturan hitungnya sama dengan baris
    “Pemasukan · Pengeluaran” dan daftar kategori di Ringkasan (MW-128b):
    hanya rekening dan e-wallet, menurut tanggal posting, tanpa baris Perlu
    dicek, perpindahan dana, transfer, dan penyesuaian. Biaya masuk kategori
    “Biaya transfer”. Bulan berjalan dihitung sampai hari ini dan ditandai
    belum penuh. Bulan yang totalnya melampaui batas nominal aman
    dikosongkan (`null`), bulan lain tetap terhitung. Posting tanpa tanggal
    tidak masuk bulan mana pun dan jumlahnya dilaporkan. Cakupan satu dompet
    dan jumlah bulan (1–24) tersedia sebagai pilihan.
    *Tes:* suite baru gagal sebelum modul ada. Lima kasus dengan data
    sintetis memeriksa batas bulan lintas tahun dan tahun kabisat, tanggal
    posting transfer, dua mata uang, dompet tunai, urutan seri, batas nominal
    aman, dan cakupan tidak sah. Setiap bulan dibandingkan dengan
    `buildCashflowReport` bulan yang sama, per mata uang dan per dompet. Enam
    mutan gagal (tanggal mendatang ikut, semua kredit jadi pemasukan, tunai
    ikut, biaya masuk kategori transaksi, batas aman dilepas, bulan berjalan
    tidak ditandai). `npm test` 94 berkas / 2.126 tes dan build produksi
    lulus.
    *Belum terbukti:* belum ada tampilan (MW-131b), jadi tidak ada tes
    browser. Waktu hitung pada catatan yang sangat banyak belum diukur. Bila
    catatan tidak sah (misalnya nominal negatif), `buildCashflowReport`
    menolak seluruh laporan sedangkan modul ini melewatkan baris itu.
  - [x] **b.** (M) Panel lipat "Tren 6 bulan" di Ringkasan dengan tabel kecil dan
    batang CSS (tanpa pustaka grafik), dihitung hanya saat dibuka supaya
    anggaran performa tidak terganggu.
    *Selesai 2 Des 2026:* panel “Tren 6 bulan” ada di Ringkasan, di atas
    “Kalender pengeluaran”, dan selalu mulai terlipat. Saat dibuka tampil
    tabel enam bulan (terlama di atas) berisi pemasukan dan pengeluaran
    terkonfirmasi, masing-masing dengan batang CSS di bawah angkanya
    (`src/components/MonthlyTrendPanel.tsx`). Hitungannya memakai
    `buildMonthlyTrend` (MW-131a) dan baru dijalankan ketika panel dibuka.
    Panel hanya membaca catatan; tidak ada data tersimpan atau format yang
    berubah.
    *Keputusan agen (mudah dibatalkan):* cakupannya semua rekening dan
    e-wallet pada mata uang yang sedang dipilih, sama seperti Kalender
    pengeluaran, dan selalu berakhir di bulan berjalan; pilihan dompet dan
    bulan laporan di atas tidak mengubahnya. Semua batang diukur terhadap
    satu angka terbesar di tabel, supaya pemasukan dan pengeluaran bisa
    dibandingkan langsung; angka kecil tetap diberi batang minimal 2%. Sisi
    yang nol ditulis “—”. Bulan berjalan yang belum habis diberi keterangan
    “sampai <tanggal>”. Bulan yang jumlahnya melampaui batas hitung ditulis
    “Terlalu besar” tanpa batang. Dalam mode privasi angka disamarkan dan
    batang tidak digambar. Kolom selisih tidak dibuat supaya tabel muat di
    layar 320 px. Pilihan buka/tutup tidak diingat saat pindah halaman.
    *Tes:* empat tes unit baru (`MonthlyTrendPanel.test.tsx`) gagal sebelum
    komponen ada; empat mutan gagal (dihitung walau terlipat, skala batang
    salah, batang tetap digambar saat mode privasi, bulan terlalu besar
    tidak ditandai). `npm test` 97 berkas / 2.161 tes dan build produksi
    lulus. Lima kasus baru di `tests/cashflow_browser.py` (1440 px terang
    dan gelap, 390 px terang, 320 px gelap, mata uang tanpa catatan) memakai
    data sintetis: isi tiap sel, lebar batang, warna, tidak ada geser
    mendatar, dan data tersimpan tidak berubah. Dijalankan di Chrome 158
    lokal terhadap build produksi: `cashflow_browser.py` 46 dari 46,
    `theme_browser.py` 23, `ux_browser.py` 27, `kerangka_browser.py` 6, dan
    `performance_browser.py` lulus dengan anggaran CI (median 5.500 ms).
    *Belum terbukti:* Firefox dan WebKit baru diuji di CI. Tampilan di HP
    fisik dan pembacaan oleh pembaca layar belum diperiksa. Keterangan
    “sampai <tanggal>” hanya diuji di tes unit, karena jam tes browser jatuh
    pada hari terakhir bulan. Waktu hitung saat panel dibuka pada catatan
    yang sangat banyak belum diukur.
  - [x] **c.** (S) Pilih satu kategori untuk melihat barisnya selama 6 bulan.
    *Selesai 2 Des 2026:* di dalam panel “Tren 6 bulan” ada pilihan
    “Kategori”. Isinya semua kategori yang punya pengeluaran dalam enam bulan
    itu, dari yang terbesar. Saat satu kategori dipilih, tabel berganti
    menjadi satu kolom “Pengeluaran” berisi pengeluaran kategori itu per
    bulan, dengan batang CSS yang sama. “Semua pemasukan dan pengeluaran”
    mengembalikan tabel MW-131b. Angkanya diambil dari hasil
    `buildMonthlyTrend` yang sudah ada (MW-131a), jadi tidak ada hitungan
    baru. Panel tetap hanya membaca catatan; tidak ada data tersimpan atau
    format yang berubah.
    *Keputusan agen (mudah dibatalkan):* kolom pemasukan disembunyikan saat
    kategori dipilih, karena kategori di sini hanya untuk pengeluaran dan
    tabel harus muat di layar 320 px. Batang diukur terhadap bulan terbesar
    kategori itu sendiri, bukan terhadap angka terbesar seluruh tabel, supaya
    kategori kecil tetap terbaca naik-turunnya. Bulan tanpa pengeluaran di
    kategori itu ditulis “—”. Bulan yang total pengeluarannya “Terlalu besar”
    juga ditulis begitu di baris kategori. Pilihan tidak muncul bila enam
    bulan itu tidak punya pengeluaran. Pilihan tidak diingat: kembali ke
    “Semua” saat panel dilipat atau halaman dibuka lagi, dan juga bila
    kategori itu tidak punya pengeluaran pada mata uang yang baru dipilih.
    Nama kategori tetap terlihat dalam mode privasi; angkanya disamarkan dan
    batang tidak digambar.
    *Tes:* empat tes unit baru di `MonthlyTrendPanel.test.tsx` gagal sebelum
    perubahan komponen; lima mutan gagal (skala batang memakai seluruh tabel,
    bulan terlalu besar ditulis nol, kategori yang tidak ada tetap dipakai,
    pilihan muncul tanpa pengeluaran, kategori lain yang terbaca). `npm test`
    97 berkas / 2.165 tes dan build produksi lulus. Empat kasus tren di
    `tests/cashflow_browser.py` (1440 px terang dan gelap, 390 px terang,
    320 px gelap) ditambah langkah memilih “Makan” dan “Biaya transfer” lalu
    kembali ke “Semua”: isi dan urutan pilihan, angka tiap bulan, lebar
    batang, tidak ada geser mendatar, dan data tersimpan tidak berubah.
    *Belum terbukti:* langkah browser baru belum pernah dijalankan di mesin
    ini (Playwright tidak terpasang); buktinya baru dari CI. Tampilan di HP
    fisik dan pembacaan oleh pembaca layar belum diperiksa. Nama kategori
    yang sangat panjang di dalam pilihan belum punya kasus browser.

- [x] **MW-132 — Saldo semua mata uang berdampingan**
  Laporan per mata uang tetap dapat dipilih lewat tab.
  - [x] **a.** *Selesai:* strip “Semua mata uang” di Ringkasan dan Dompet
    menunjukkan saldo rekening dan e-wallet per tanggal perangkat, termasuk
    dompet arsip. Setiap mata uang yang memiliki rekening atau e-wallet
    ditampilkan tersendiri. Kalender posting menentukan sisi transfer dan
    biayanya. Jika tanggal posting belum diketahui, batas saldo awal belum
    tercapai, atau angka terlampau besar, saldo mata uang itu ditandai
    “Belum dapat dipastikan” (`src/lib/finance.ts:290`,
    `src/components/CurrencyBalances.tsx:4`).
    *Tes:* sebelum perbaikan, tiga unit dan dua kasus Chromium gagal.
    Lulus 2.059 tes unit (88 berkas), build produksi, 39 kasus arus rekening,
    24 kasus Dompet serta 1 pemeriksaan tambahan pada lebar 320 px dalam
    tema gelap (Chromium). Data sintetis memeriksa batas angka, saldo arsip,
    dua tanggal transfer, dan saldo hari ini setelah memilih bulan lampau
    (`src/lib/finance.test.ts:40`, `tests/cashflow_browser.py:595`).
    *Belum terbukti:* tata letak pada HP fisik dan pembacaan oleh pembaca layar.
  - [x] **b.** (L) — **butuh keputusan** Perkiraan total memakai kurs acuan yang
    diketik pemilik, berlabel jelas "perkiraan". `README.md:27` menyatakan
    nominal berbeda mata uang tidak dijumlahkan langsung, jadi aturan itu harus
    dilonggarkan dulu. Bagian opsional baru di cadangan lengkap ditolak versi
    aplikasi lama.
    *Selesai 3 Des 2026:* bila ada lebih dari satu mata uang, strip “Semua mata
    uang” (Ringkasan dan Dompet) punya bagian lipat “Perkiraan total dengan kurs
    acuan”: pilih mata uang dasar, ketik “1 TRY = … IDR” per mata uang lain,
    **Simpan kurs**. Sesudah tersimpan tampil “Perkiraan total dalam IDR ≈ …”
    dengan kalimat “Hanya perkiraan dengan kurs acuan yang Anda isi, bukan
    saldo.” Kurs yang belum diisi, saldo yang belum dapat dipastikan, atau
    hasil di luar batas angka tepat tidak menghasilkan total sebagian;
    yang tampil hanya alasannya. Hitungan BigInt tepat, dibulatkan sekali
    di akhir ke satuan terkecil mata uang dasar
    (`src/lib/referenceRates.ts`, `src/components/CurrencyBalances.tsx`,
    `src/hooks/useReferenceRates.ts`). README ikut menyebut perkiraan ini.
    *Keputusan agen (mudah dibatalkan), atas keputusan pemilik 2 Des 2026
    agar butir yang menunggu dikerjakan dengan opsi paling aman:* dikerjakan
    dengan kurs yang diketik sendiri, tanpa kurs dari internet. Kurs disimpan
    di kunci tersendiri `uangku:reference-rates:v1` (pola MW-116b/130d), bukan
    di buku atau cadangan lengkap, karena bagian baru di cadangan ditolak
    versi lama. Kuncinya baru ada setelah kurs pertama disimpan dan dihapus
    lagi oleh **Hapus semua kurs** atau saat semua kurs dikosongkan; versi
    lama aplikasi tidak membacanya, dan buku serta file cadangan tidak
    berubah. Penulisan lewat Web Locks (kunci pemulihan), klaim teks lama,
    ditolak saat pemulihan berjalan, dan ditolak bila tab lain sudah
    mengubah kurs sejak form dibaca (form lalu diisi kurs terbaru). Nilai
    tersimpan yang tidak terbaca mengunci form dan tidak ditimpa. Ganti mata
    uang dasar mengosongkan isian karena kurs lama tidak berlaku untuk dasar
    baru. Mode contoh tidak menampilkan bagian ini supaya tidak menulis kurs.
    Membatalkan: hapus bagian ini dan kuncinya; tidak ada data lain yang
    bergantung padanya.
    *Tes:* 7 tes unit baru di `src/lib/referenceRates.test.ts` (gagal tanpa
    modul; mutan pembulatan tanpa setengah juga gagal): pembacaan kurs,
    validasi, pembulatan sekali dan tanda negatif, total tidak lengkap,
    buat/ganti/hapus kunci, penolakan form usang, pemulihan berjalan, tanpa
    Web Locks, dan nilai tidak valid tanpa penulisan. `npm test` 111 berkas /
    2.301 tes (sebelumnya 110 / 2.294) dan build produksi lulus. Kasus
    Chromium `reference-total-desktop` dan `reference-total-phone-320-dark`
    di `tests/cashflow_browser.py` memeriksa total
    (Rp934 + 128,71 TRY × 470,5 + 21,25 USD × 16.000 = Rp401.492,06), teks
    tersimpan persis, byte buku tetap, muat ulang, halaman Dompet, kurs
    kosong, kurs tidak valid, tab lain, hapus kunci, nilai rusak, lebar 320
    px tanpa geser mendatar, dan kontras. Data sintetis saja.
    *Belum terbukti:* kasus browser baru belum pernah dijalankan di mesin ini
    (Playwright tidak terpasang); buktinya baru dari CI. Hook penyimpanan
    tidak punya tes unit, hanya kasus browser. Kurs tidak ikut “Cadangkan
    semuanya” dan tidak berubah saat cadangan dipulihkan; kalimat di form
    menyebutnya. HP fisik dan pembaca layar belum diperiksa. Baris tabel
    “Keputusan yang perlu diambil” untuk MW-132b sengaja tidak disentuh.
    *Perbaikan tinjauan:* mata uang yang muncul sesudah form terisi (misalnya
    dompet baru) tampil kosong padahal kursnya tersimpan, lalu **Simpan kurs**
    menghapus kurs itu diam-diam. Sekarang isian yang belum disentuh
    menampilkan dan mempertahankan kurs tersimpan; hitungan form dipindah ke
    `ratesFromForm` dengan tes unit ke-8 (mutan perilaku lama gagal).
    `npm test` 111 berkas / 2.302 tes dan build lulus.
    CI pertama gagal di ketiga browser: pilihan “Mata uang dasar” tidak
    ditemukan lewat labelnya karena nama aksesibelnya ikut memuat opsi
    terpilih; pilihan itu kini punya `aria-label` sendiri.

- [x] **MW-133 — Rutin bulanan** (L) — **butuh keputusan**
  Template tidak punya tanggal jatuh tempo, hanya untuk pengeluaran/pemasukan,
  dan tidak ada daftar "belum dicatat bulan ini".
  - [x] **a.** `dueDay` opsional dan `lastRecordedOn` pada template
    (`src/lib/transactionTemplates.ts`).
    *Selesai:* template boleh membawa `dueDay` (tanggal jatuh tempo, bilangan
    bulat 1–31) dan `lastRecordedOn` (tanggal `YYYY-MM-DD` catatan terakhir
    yang dibuat dari template itu). Keduanya opsional dan ikut cadangan
    lengkap lewat validator yang sama. `setTemplateDueDay` memasang atau
    menghapus tanggal jatuh tempo; `markTemplateRecorded` menandai tanggal
    catatan dan hanya memajukannya. Belum ada layar yang memanggil keduanya
    (itu butir b), jadi PR ini tidak menulis apa pun ke data tersimpan.
    *Keputusan agen (2 Desember 2026, atas keputusan pemilik mengerjakan semua
    MW tanpa menunggu):* (1) field hanya ditulis bila diisi, sehingga daftar
    tanpa keduanya tetap sama byte demi byte dengan yang ditulis dan dibaca
    versi lama; menghapus `dueDay` mengembalikan bentuk lama. (2) `dueDay`
    29–31 diterima; bulan yang lebih pendek memakai hari terakhirnya, dan
    hitungan itu diserahkan ke butir b. (3) `lastRecordedOn` tidak mundur
    saat catatan bertanggal lampau dibuat, dan tidak pernah diturunkan dari
    buku. (4) Nilai tidak valid ditolak, bukan dibuang diam-diam, seperti
    field template lain.
    *Tes:* 6 tes baru di `src/lib/transactionTemplates.test.ts` dan 1
    pemeriksaan roundtrip cadangan lengkap di `src/lib/fullBackup.test.ts`;
    6 tes gagal sebelum perubahan dan lulus sesudahnya. 2.163 tes unit di 96
    berkas dan build produksi lulus. Data sintetis saja.
    *Belum terbukti:* tidak ada tes browser karena belum ada tampilan yang
    berubah. Kelemahan yang sudah dicatat di bawah tetap berlaku begitu butir
    b mulai menulis field ini: versi aplikasi lama menolak daftar template
    yang memuatnya (daftar terbaca "tidak dapat dibaca" dan tidak ditimpa)
    dan menolak cadangan lengkap yang memuatnya.
  - [x] **b.** Panel "Rutin bulan ini" dengan tombol **Catat**; tidak ada yang dibuat
    otomatis (keputusan MW-13a tetap).
    *Selesai:* di **Kelola template** (form transaksi baru) tiap template punya
    pilihan "Bukan rutin / Tiap tgl 1–31". Template yang diberi tanggal tampil
    di panel **Rutin bulan ini** pada Ringkasan untuk bulan kalender berjalan:
    nama, tanggal jatuh tempo, jenis, nominal, tanda "Terlambat" bila
    tanggalnya sudah lewat, dan tombol **Catat** atau tanda "Sudah dicatat".
    Yang belum dicatat tampil lebih dulu, urut tanggal jatuh tempo. **Catat**
    hanya membuka form yang sudah terisi dari template dengan tanggal hari
    ini; rutin baru ditandai sesudah transaksi itu benar-benar tersimpan
    (`src/components/MonthlyRoutines.tsx`, `monthlyRoutines` dan
    `markRoutineRecorded` di `src/lib/transactionTemplates.ts`). Isi cepat dari
    template yang sama di form biasa menandainya juga.
    *Keputusan agen (2 Desember 2026, atas keputusan pemilik mengerjakan semua
    MW tanpa menunggu):* (1) dikerjakan dengan kelemahan yang sudah dicatat di
    bawah; fitur ini opt-in, tidak ada field baru yang ditulis sebelum
    pengguna sendiri memberi tanggal jatuh tempo, dan menghapus tanggal itu
    menghilangkan panel. (2) `lastRecordedOn` hanya ditulis pada template yang
    punya tanggal jatuh tempo, supaya daftar tanpa rutin tetap sama byte demi
    byte dengan format lama. (3) "Sudah dicatat" hanya membaca
    `lastRecordedOn` (tanggal catatan di bulan ini atau sesudahnya), tidak
    pernah menebak dari buku. (4) Penulisan lewat jalur template yang sudah
    ada: kunci Web Locks kategori dan klaim atas isi persis yang digantikan.
    (5) Bila transaksi tersimpan tetapi tanda rutin gagal ditulis, transaksi
    tidak dibatalkan; pengguna diberi tahu dan rutin tetap tampil belum
    dicatat. (6) Data contoh tidak menampilkan panel dan tidak menandai apa
    pun. (7) Panel selalu tentang bulan kalender hari ini, tidak ikut bulan
    laporan atau mata uang yang dipilih. (8) Tanggal jatuh tempo diatur di
    Kelola template saja, belum di "Simpan sebagai template". (9) Hasil
    tinjauan: memilih "Bukan rutin" menghapus `dueDay` **dan**
    `lastRecordedOn` template itu (`setTemplateDueDay`). Tanpa itu daftar
    tidak pernah kembali ke bentuk lama sesudah satu rutin dicatat, dan tanda
    "Sudah dicatat" yang berasal dari catatan salah tanggal (misalnya tahun
    depan) tidak bisa dibatalkan selain dengan menghapus templatenya.
    Mengganti tanggal jatuh tempo ke tanggal lain tetap menyimpan tandanya.
    *Tes:* 5 tes baru di `src/lib/transactionTemplates.test.ts` (urutan, akhir
    bulan pendek dan kabisat, batas bulan, template tanpa tanggal tidak
    ditulis); kelimanya gagal sebelum perubahan dan lulus sesudahnya, ditambah
    1 tes untuk keputusan (9) yang juga gagal sebelum perbaikannya. 2.169
    tes unit di 96 berkas dan build produksi lulus. Kasus browser baru
    `monthly_routines` di `tests/category_browser.py` (desktop terang dan HP
    390 px gelap) memeriksa alur atur tanggal → panel → Catat → batal →
    simpan → tanda, serta byte data keuangan yang tidak berubah. Data sintetis
    saja.
    *Belum terbukti:* kasus browser itu belum pernah dijalankan saat commit
    ini dibuat (Playwright tidak terpasang lokal; hanya CI yang
    menjalankannya), jadi tampilan panel dan pilihan tanggal belum dilihat di
    browser mana pun, termasuk HP fisik dan pembaca layar. Kontras panel tidak
    diukur. Catatan bertanggal bulan depan membuat rutin terhitung sudah
    dicatat untuk bulan ini juga. Membatalkan atau menghapus transaksi tidak
    menurunkan tanda "Sudah dicatat"; jalan keluarnya hanya memilih "Bukan
    rutin" lalu memasang tanggalnya lagi. Versi aplikasi lama menolak daftar
    template begitu satu template diberi tanggal jatuh tempo (terbaca "tidak
    dapat dibaca", tidak ditimpa).
  - [x] **c.** Template untuk transfer.
    *Selesai:* form **Pindah uang** (dan transfer baru dari **Catat
    transaksi**) kini punya **Simpan sebagai template**. Template transfer
    menyimpan dompet asal, dompet tujuan, nominal yang keluar, biaya tambahan,
    dan keterangan; tidak punya kategori. Daftar **Isi cepat dari template**
    juga tampil di form Pindah uang; mengisi dari template transfer membuka
    jenis Transfer dengan kedua dompet, nominal, biaya, dan tanggal hari ini.
    Di Kelola template dan judul tombol tertulis "Transfer ke (dompet
    tujuan)". Template transfer bisa diberi tanggal jatuh tempo dan tampil di
    **Rutin bulan ini** sebagai "Transfer"; **Catat** lalu simpan menandainya
    sudah dicatat seperti rutin lain (`toWalletId` dan `fee` opsional di
    `src/lib/transactionTemplates.ts`, `src/components/TransactionModal.tsx`,
    `src/components/MonthlyRoutines.tsx`).
    *Keputusan agen (3 Desember 2026, atas keputusan pemilik mengerjakan semua
    MW tanpa menunggu):* (1) disimpan di daftar template yang sama
    (`uangku:templates:v1`) dengan `type: "transfer"`, bukan tempat simpan
    baru, supaya cadangan lengkap, kunci Web Locks, dan klaim isi yang sudah
    ada langsung berlaku. Opt-in: tidak ada yang ditulis sebelum pengguna
    sendiri menyimpan template transfer, dan template pengeluaran/pemasukan
    tetap sama byte demi byte (diuji). (2) `toWalletId` wajib dan hanya ada
    pada transfer, harus beda dari dompet asal; `fee` hanya pada transfer dan
    hanya ditulis bila di atas nol; `category` transfer selalu kosong. Nilai
    tidak valid ditolak, tidak dibuang diam-diam. (3) Kurs dan nominal
    diterima tidak pernah disimpan, sama seperti MW-133d: kurs milik satu
    transaksi. Untuk dompet beda mata uang form meminta kurs dan
    konfirmasinya seperti biasa, dengan peringatan. (4) Dompet tujuan yang
    sudah tidak aktif, atau kini sama dengan dompet asal, tidak ditebak:
    pilihan dompet tujuan dikosongkan ("Pilih dompet tujuan") dan form tidak
    bisa disimpan sebelum pengguna memilih. Biaya ikut aturan nominal:
    dikosongkan bila dompet asal tidak aktif atau mata uangnya berubah. (5)
    Tidak ada tombol **Simpan & catat lagi** untuk transfer (tetap seperti
    sebelumnya).
    *Tes:* 6 tes baru di `src/lib/transactionTemplates.test.ts` (validasi
    dan urutan byte, penolakan field yang salah, byte template lama tetap,
    isi form, dompet tujuan hilang/beda mata uang/dompet asal hilang, rutin
    transfer); 5 di antaranya gagal sebelum perubahan dan lulus sesudahnya
    (tes penolakan sudah lulus karena kode lama menolak semua transfer). 1
    pemeriksaan roundtrip cadangan lengkap untuk template transfer di
    `src/lib/fullBackup.test.ts`. 2.294 tes unit di 110 berkas dan build
    produksi lulus. Kasus browser baru `transfer_template` di
    `tests/category_browser.py` (desktop terang dan HP 390 px gelap):
    simpan template dari form transfer → byte data keuangan tetap → isi cepat
    → simpan transfer → atur jatuh tempo → panel Rutin → Catat → tanda sudah
    dicatat → dompet tujuan hilang tidak ditebak. Kasus
    `transaction_templates` diperbarui: transfer baru kini menawarkan tombol
    template. Dijalankan lokal terhadap `vite preview` build produksi
    (Chromium, Playwright dari `.venv-browser` klon lain): seluruh
    `category_browser.py` 56 lulus, 0 gagal; `ux_browser.py` 31 lulus.
    Data sintetis saja.
    *Belum terbukti:* Firefox dan WebKit belum dijalankan lokal (hanya CI).
    Belum dilihat di HP fisik dan pembaca layar. Transfer beda mata uang dari
    template hanya diuji di tingkat unit. Versi aplikasi lama menolak daftar
    template begitu ada satu template transfer (terbaca "tidak dapat dibaca",
    tidak ditimpa) dan menolak cadangan lengkap yang memuatnya; menghapus
    template transfer mengembalikan daftar ke bentuk lama.
  - [x] **d.** "Catat lagi seperti ini" di rincian transaksi.
    *Selesai:* **Rincian transaksi** punya tombol **Catat lagi seperti ini**
    di antara **Tutup rincian** dan **Ubah**. Tombol itu menutup rincian dan
    membuka form transaksi baru yang sudah terisi dari transaksi tersebut:
    jenis, dompet, nominal, kategori, dan keterangan; untuk transfer juga
    dompet tujuan dan biaya tambahan. Tanggalnya selalu hari ini. Form
    menampilkan catatan "Formulir diisi dari transaksi (tanggal asal) dengan
    tanggal hari ini. Belum ada yang dicatat; periksa lalu simpan."
    (`repeatEntryFill` dan `canRepeatEntry` di `src/lib/repeatEntry.ts`,
    `src/components/AmountDetailModal.tsx`, `initialRepeat` di
    `src/components/TransactionModal.tsx`).
    *Keputusan agen (2 Desember 2026, atas keputusan pemilik mengerjakan semua
    MW tanpa menunggu):* (1) tidak ada format atau tempat simpan baru:
    transaksi yang dibuat adalah catatan ketikan biasa dengan id baru dan
    disimpan lewat jalur yang sama dengan **Catat transaksi** (controller, Web
    Locks, token); membuka form tidak menulis apa pun. (2) Transaksi asal
    tidak disentuh dan tidak ditautkan ke salinannya; id, tanggal, serta
    sumber bank (`sourceKey`, `importBatch`) tidak pernah ikut. (3) Hanya
    pengeluaran, pemasukan, dan transfer yang ditawari. Cek saldo, perpindahan
    dana satu sisi, dan baris bank yang belum dicek menggambarkan satu
    kejadian di bank, jadi tombolnya tidak muncul. (4) Tombol juga tidak
    muncul bila salah satu dompetnya sudah diarsipkan, dihapus, atau cash
    lama, daripada membuka form dengan dompet kosong. (5) Transfer beda mata
    uang hanya membawa dompet, nominal keluar, dan biaya; kurs dan nominal
    diterima tidak disalin karena kurs milik satu transaksi, dan form meminta
    kurs serta konfirmasinya seperti biasa. (6) Kategori yang sudah tidak
    aktif dikosongkan dengan peringatan, sama seperti isi cepat dari template.
    (7) Menyimpan salinan tidak menandai rutin mana pun "sudah dicatat",
    karena tidak ada template yang terlibat. (8) Keterangan disalin apa
    adanya, termasuk kata-kata bank pada transaksi hasil impor; pengguna bisa
    menggantinya di form. (9) Tombol hanya ada di rincian, bukan di baris
    tabel, sesuai bunyi butir ini. (10) Data contoh boleh memakainya; hasilnya
    tetap data contoh.
    *Tes:* 8 tes baru di `src/lib/repeatEntry.test.ts` (salin
    pengeluaran/pemasukan/transfer, tanpa id/tanggal/sumber bank, kategori
    tidak aktif, transfer beda mata uang, jenis dan dompet yang ditolak);
    berkas itu gagal sebelum `repeatEntry.ts` ada dan lulus sesudahnya. 2.177
    tes unit di 97 berkas dan build produksi lulus. Kasus browser baru
    `repeat_entry` di `tests/category_browser.py` (desktop terang dan HP 390
    px gelap) memeriksa tombol di rincian → form terisi bertanggal hari ini →
    batal tanpa perubahan byte → simpan menambah satu catatan baru sementara
    transaksi asal tetap → hal yang sama untuk transfer berbiaya → tombol
    tidak ada pada cek saldo dan baris bank yang belum dicek. Data sintetis
    saja.
    *Belum terbukti:* kasus browser itu belum pernah dijalankan saat commit
    ini dibuat (Playwright tidak terpasang lokal; hanya CI yang
    menjalankannya), jadi tiga tombol di kaki rincian belum dilihat di browser
    mana pun, termasuk HP fisik dan pembaca layar. Transfer beda mata uang dan
    transaksi hasil impor hanya diuji di tingkat unit, bukan di browser.
    Sesudah form ditutup, fokus tidak kembali ke baris asal karena rinciannya
    sudah tertutup. Menyalin transaksi yang sama dua kali menghasilkan dua
    catatan; tidak ada peringatan duplikat.
    *Tinjauan (2 Desember 2026):* catatan "Belum ada yang dicatat" tadinya
    tetap tampil sesudah **Simpan & catat lagi** menyimpan salinannya, padahal
    saat itu sudah ada yang dicatat. Kini catatan itu hilang begitu salinan
    tersimpan; kasus browser `repeat_entry` memeriksanya.

  Kelemahan yang diketahui: tagihan yang masuk lewat impor bank tetap terdaftar
  "belum dicatat", karena tautannya hanya dibuat saat isi cepat dari template.
  Field template baru ditolak versi aplikasi lama saat pemulihan.

- [x] **MW-134 — Gabungkan catatan manual dari file cadangan** (L) *(sebagian)* — **butuh keputusan**
  Pemulihan selalu mengganti seluruh catatan; catatan yang hanya ada di
  perangkat lain hilang. Dialognya memang menyebut "akan menggantikan" dan
  menawarkan **Cadangkan dulu**, dan `README.md:193-194` menyarankan mencatat di
  satu tempat. Belum terbukti bahwa pemilik mencatat di dua perangkat secara
  bersamaan. MW-93 adalah langkah yang jauh lebih kecil untuk risiko yang sama.
  *Usul:* aksi ketiga "Gabungkan catatan manual…" yang hanya mengambil
  pemasukan/pengeluaran/perpindahan ketikan tangan yang id-nya belum ada, dengan
  daftar centang; data bank dan metadata di file tidak pernah digabung; satu
  penulisan lewat controller.
  *Selesai 3 Desember 2026* (keputusan pemilik 2 Desember: MW dikerjakan tanpa
  menunggu; diambil usul di atas). Dialog **Pulihkan cadangan?** dan **Pulihkan
  cadangan lengkap?** kini memuat, di bawah kotak perbandingan MW-93, kalimat
  "Mencatat di dua perangkat? …" dengan tombol **Gabungkan catatan manual…**.
  Tombol itu membuka daftar centang berisi pemasukan, pengeluaran, dan transfer
  dari file yang id-nya belum ada di browser ini (terbaru di atas), dengan
  tanggal, jenis, dompet, nominal (disamarkan bila mode privasi aktif), dan
  catatan. **Tambahkan N catatan** menulis sekali lewat controller (Web Locks +
  token), dijaga terhadap data yang sama yang dibandingkan saat file dipilih;
  catatan ditambahkan lewat perintah yang sama dengan form transaksi
  (`applySourcedEntryEdit` / `saveTransferEntry`), semua-atau-tidak-sama-sekali.
  Di bawah daftar tertulis berapa catatan file yang tidak ditawarkan dan
  alasannya. Pembantu murni `src/lib/manualMerge.ts`, dialog
  `src/components/ManualMergeModal.tsx`. Format file dan format simpan tidak
  berubah; pulihkan biasa tidak berubah.
  *Keputusan agen (mudah dibatalkan):*
  - Tidak ada yang dicentang di awal (ada "Pilih semua"): catatan manual yang
    dihapus di browser tidak meninggalkan jejak, dan catatan yang sama yang
    diketik di dua perangkat punya id berbeda, jadi keduanya bisa muncul di
    daftar. Dialog mengatakan itu.
  - Tidak ditawarkan: id yang sudah ada; transfer yang di browser ini sudah
    dihapus/dipisah dan meninggalkan jejak; apa pun yang terkait data bank
    (sourceKey/toSourceKey/importBatch, tautan, asal `bank`, pasangan sisi
    bank); jenis lain (cek saldo, perlu dicek, perpindahan dana); dompet yang
    tidak ada, diarsipkan, cash, atau mata uangnya beda di browser; transfer
    dengan tanggal sisi yang belum diketahui; catatan yang ditolak
    `validateEntry`; seluruh isi file data contoh.
  - Tanggal posting kedua sisi transfer diambil dari file apa adanya.
  - Tombolnya ada di badan dialog, bukan di kaki, supaya kaki tetap tiga tombol
    di HP. Tidak muncul bila browser hanya berisi data contoh atau data
    tersimpannya tidak terbaca.
  - Kategori disalin apa adanya, walau belum ada di pengaturan kategori browser
    (sama seperti pulihkan transaksi saja).
  *Tes:* 6 tes baru di `src/lib/manualMerge.test.ts` (yang ditawarkan dan
  ditambahkan, data bank/cek saldo tidak pernah ikut, dompet hilang/arsip/cash/
  mata uang lain, tanggal dua sisi transfer, jejak hapus dan file contoh, kedua
  jenis file + roundtrip cadangan sesudah digabung); berkas itu gagal sebelum
  `manualMerge.ts` ada dan lulus sesudahnya. 2.284 tes unit di 112 berkas dan
  build produksi lulus. `tests/full_backup_browser.py` (kasus `full-backup-desktop`
  terang dan `full-backup-mobile` 390 px gelap di `category_browser.py`)
  memeriksa: tombol di dialog pulihkan → daftar satu baris belum dicentang,
  alasan "9 sudah ada … 1 bukan pemasukan …", tombol tambah nonaktif → Batal
  tanpa perubahan byte → centang dan tambah: satu catatan baru, catatan lama,
  dompet, dan pengaturan kategori tetap → file yang sama lagi: daftar kosong
  tanpa penulisan. Data sintetis saja.
  *Belum terbukti:* kasus browser itu belum pernah dijalankan saat commit ini
  dibuat (Playwright tidak terpasang lokal; hanya CI yang menjalankannya), jadi
  dialognya belum dilihat di browser mana pun, termasuk HP fisik dan pembaca
  layar. Bahwa pemilik memang mencatat di dua perangkat tetap belum terbukti.
  Penggabungan transfer dan penolakan token basi hanya diuji di tingkat unit /
  lewat jalur penyimpanan yang sudah ada, bukan di browser. Waktu proses untuk
  ratusan catatan terpilih di data besar belum diukur (tiap catatan divalidasi
  ulang satu per satu). Versi aplikasi lama tidak terpengaruh: yang ditulis
  hanya catatan biasa dalam format yang sama.
  *Tinjauan 3 Desember 2026:* pemasukan/pengeluaran ketikan yang di browser ini
  sudah dipasangkan menjadi satu transfer masih ditawarkan (id sisi kredit
  hilang dari daftar catatan dan hanya tersimpan di konteks pasangan), sehingga
  bisa dicentang dan uangnya terhitung dua kali atau satu simpanan gagal utuh.
  Kini id pasangan dari transfer aktif, tautan, transfer terhapus, dan
  pemisahan ikut dianggap "sudah dihapus, dipisah, atau dipasangkan menjadi
  transfer". Tes ke-7 di `manualMerge.test.ts` gagal sebelum perbaikan dan
  lulus sesudahnya; 2.285 tes di 112 berkas dan build lulus. Jarak baris daftar
  centang dirapatkan (`.checkbox-row` di dalam daftar tanpa margin 14 px).
  CI pertama merah di `full-backup-desktop`/`-mobile` ("Opening the merge list
  wrote data"): kesalahan tes, bukan aplikasi — pembukaan ketiga (sesudah
  penggabungan) masih dibandingkan dengan isi sebelum digabung. `open_merge`
  kini menerima isi yang diharapkan. Kedua kasus itu lulus di Chromium lokal
  (Playwright Python di venv sementara); Firefox/WebKit hanya di CI.

- [x] **MW-135 — Impor file tanpa kolom saldo** (L) *(sebagian)* — **butuh keputusan**
  Impor umum mewajibkan kolom saldo berjalan (`README.md:104-105`); ini batasan
  yang didokumentasikan, bukan kelalaian. Belum terbukti bahwa ekspor yang
  dipakai pemilik tidak punya kolom saldo. Mode tanpa saldo hanya aman bila
  barisnya disimpan sebagai catatan biasa, **bukan** fakta bank, dan tidak ada
  saldo awal yang diturunkan. Tunggu contoh file (MW-19) sebelum membangunnya.
  **Keputusan agen (3 Desember 2026, mengikuti keputusan pemilik 2 Desember
  untuk tidak menunggu).** Dibangun tanpa contoh file, dengan syarat aman entri
  ini: mode tanpa saldo adalah centang opt-in per file di impor umum, dan
  barisnya menjadi catatan biasa. Jalur bank tidak berubah: tanpa centang, kolom
  saldo tetap wajib. Mudah dibatalkan: catatan biasa bisa dihapus seperti
  catatan ketikan, dan tidak ada format simpanan baru.
  **Selesai.** `parseGenericWithoutBalance` (`genericImport.ts`) memakai
  pembacaan baris yang sama dengan jalur bank (`readGenericRows`, kini dipakai
  bersama), tetapi tidak membaca saldo, tidak menurunkan saldo awal atau akhir,
  dan tidak membuat `sourceKey`. `appendPlainEntries` menambah catatan
  pemasukan/pengeluaran/Perlu dicek berkategori kosong tanpa `sourceKey`,
  `toSourceKey`, atau `importBatch`; saldo awal dompet dan catatan lama tidak
  disentuh. Simpan lewat `onImport` → `update` di `App.tsx` (controller + token
  yang sama). Baris dengan tanggal, efek uang, dan keterangan yang sama dengan
  catatan dompet itu ditandai "tampak sudah tercatat" (sekali per catatan) dan
  tidak ikut disimpan kecuali dicentang. Referensi ikut ke keterangan
  (`… · Ref X`). Pratinjau ringkas di dalam panel impor umum memberi peringatan
  "bukan data bank", jumlah baris, periode, total masuk/keluar (disamarkan di
  mode privasi), dan 50 baris pertama; kolom saldo dan urutan mutasi
  disembunyikan. `README.md` menjelaskan mode ini.
  **Tes.** `genericImportWithoutBalance.test.ts` (8 tes; 7 gagal sebelum
  perubahan karena fungsinya belum ada): pembacaan tanpa saldo, jalur bank tetap
  menolak tanpa saldo, debit/kredit + referensi, penolakan baris dengan nomor
  baris, penanda sudah tercatat, simpan tanpa identitas bank dan saldo awal
  tetap, roundtrip cadangan, penolakan dompet berubah/ID dipakai. 2.293 tes di
  113 berkas dan build lulus. Kasus browser baru di
  `currency_import_browser.py` (desktop terang dan 320 px gelap, dengan cek
  kontras dan tanpa geser horizontal).
  **Tinjauan (3 Desember 2026).** Penanda "tampak sudah tercatat" dihitung saat
  pratinjau, tetapi penyimpanan tidak memeriksanya lagi: catatan yang disimpan
  dari tab lain atau lewat catat cepat sesudah pratinjau bisa membuat baris
  ganda tersimpan tanpa peringatan (jalur bank memeriksa ulang saat simpan).
  Kini `plainPreviewStillCurrent` menghitung ulang penanda terhadap catatan
  terbaru saat simpan; bila berbeda, penyimpanan ditolak dan pengguna diminta
  membuat pratinjau lagi. Tes unit baru untuk catatan yang ditambah atau
  dihapus sesudah pratinjau (9 tes di berkas itu; 2.294 tes di 113 berkas dan
  build lulus). Dua kasus browser baru gagal di CI pertama (ketiga browser):
  cek kontras kontrol hanya mengambil select/isian yang terlihat, sedangkan
  layar sudah digulir ke pratinjau yang tidak punya select. Cek kontrol kini
  dijalankan setelah "Pemisah desimal" digulir ke tengah.
  **Belum terbukti.** Kasus browser baru hanya jalan di CI (Playwright tidak
  terpasang lokal). Belum ada ekspor asli pemilik tanpa kolom saldo (MW-19),
  jadi nama kolom dan format tanggalnya belum dicoba. Penolakan karena catatan
  berubah sesudah pratinjau hanya diuji di tingkat fungsi, belum di browser.

### F6. CI, alat, dan dokumen

Angka CI (dari GitHub Actions): 40 run PR terakhir (#66–#105) = 33 sukses, 5
gagal, 2 dibatalkan; job pada run #105 memakan 9:14, 9:45, dan 11:39; run
Publikasikan #66 memakan 13:52, dengan build 25 detik dan deploy 13 detik; 12
run tersusul push yang lebih baru di branch yang sama.

- [x] **MW-136 — CI: batalkan run PR yang tersusul** (S)
  **Selesai.** Push berikutnya ke PR yang sama membatalkan pemeriksaan lama.
  `ci.yml:17–19` mengelompokkan run PR menurut nomor PR dan run lain menurut
  ID run. Publikasi memakai grup `pages` sendiri dan memanggil CI lewat
  `pages.yml:27`.
  **Tes.** Sebelum perubahan, pemeriksaan gagal karena blok concurrency belum
  ada. Sesudahnya, evaluator ekspresi GitHub Actions lulus enam kasus lokal
  untuk PR yang sama, PR berbeda, pemicu manual, dan push publikasi. Unit
  2.008/2.008 lulus dan build produksi berhasil.
  **Belum terbukti.** Pembatalan dua run yang bertumpang tindih pada runner
  GitHub. Publikasi kandidat diperiksa setelah merge.

- [x] **MW-137 — CI: batas waktu pada langkah yang bisa macet** (S)
  Di run Publikasikan #60 semua tes lulus, lalu langkah unggah bukti macet ±11
  menit dan job dibatalkan oleh batas 20 menit; build dan deploy dilewati dan
  deploy berikutnya baru jalan 12 jam 26 menit kemudian (sekali dalam 30 run
  terakhir). Di run PR #82 langkah pasang browser macet 19 menit 40 detik.
  Beri batas waktu per langkah pada "Simpan bukti pengujian browser"
  (`ci.yml:83` dan `:184`) dan "Pasang browser pengujian" di job
  `other-browsers` (`ci.yml:136-144`, dengan satu kali coba ulang; di job
  `test-and-build` `install-deps` sudah dibatasi `timeout 240`). Bila unggah
  bukti gagal, tampilkan anotasi peringatan yang terlihat supaya tidak ada
  kandidat yang diam-diam tanpa bukti (`AGENTS.md`: hasil per kandidat dicatat
  jujur).
  *Dikerjakan 18 November 2026, dengan perbaikan yang berbeda dari usul di atas
  untuk langkah pasang browser.* Hari itu masalahnya muncul tiga kali: di run PR
  #56 langkah pasang browser WebKit memakan 26 menit 41 detik dan Firefox ±14
  menit; di run Publikasikan #67 WebKit 22 menit 56 detik, sehingga job
  dibatalkan batas 30 menit dan publikasi untuk PR #55 dilewati. Tidak ada tes
  yang gagal. Log run PR #56 menunjukkan penyebabnya: mirror Ubuntu milik runner
  (`us-east-2.ec2.archive.ubuntu.com`) hanya memberi ±100 kB/detik ("Fetched 139
  MB in 24min 1s"). Jadi ini unduhan lambat, bukan macet, dan coba ulang di job
  yang sama akan memakai mirror lambat yang sama.
  - Job `other-browsers`: percobaan pertama dibatasi 5 menit. Bila lewat atau
    gagal, sumber apt dialihkan ke `archive.ubuntu.com` dan dicoba sekali lagi
    (batas 7 menit); paket yang sudah terunduh dipakai ulang. Langkahnya
    dibatasi 17 menit dan job 35 menit (sebelumnya 30). Runner menyimpan daftar
    mirrornya di `/etc/apt/apt-mirrors.txt` (mirror regional prioritas 1, arsip
    utama prioritas 2), dan apt hanya pindah bila mirror pertama gagal, bukan
    bila lambat; karena itu file itulah yang ditulis ulang.
  - Kedua job: "Simpan bukti pengujian browser" dibatasi 5 menit dan tidak
    menggagalkan job; langkah berikutnya menulis anotasi peringatan bila bukti
    tidak terunggah. Job `test-and-build`: langkah pasang browser dibatasi 10
    menit.
  - Pemicu manual `uji_mirror_cadangan` di **Periksa Uangku** menjalankan jalur
    cadangan dengan sengaja, supaya jalur itu bisa diuji tanpa menunggu mirror
    lambat.
  *Diuji:* alur langkahnya dengan perintah tiruan di luar CI (normal, mirror
  lambat, mirror gagal, font gagal, kedua percobaan gagal, dan pemicu manual),
  lalu di runner pada commit `662db8a`, job WebKit:
  - jalur normal (run PR): 139 MB dalam 9 detik dari mirror runner, tanpa
    peringatan;
  - jalur cadangan (run manual `uji_mirror_cadangan`): daftar mirror diganti,
    139 MB dalam 28 detik dari `archive.ubuntu.com`, font Inter terpasang, semua
    tes lulus.
  Uji manual pertama (commit `29d29a5`) gagal dan menemukan kesalahan di versi
  awal: alamat mirror diganti di daftar sumber apt, padahal runner memakai
  `apt-mirrors.txt`, sehingga percobaan kedua tetap memakai mirror lambat dan
  berhenti di batas 7 menit.
  *Belum terbukti:* bahwa `archive.ubuntu.com` selalu lebih cepat dari mirror
  runner (satu pengukuran: ±4,9 MB/detik); bila keduanya lambat, langkah ini
  gagal dalam ±17 menit dengan pesan yang jelas, bukan dibatalkan diam-diam.
  Jalur "percobaan pertama lewat batas waktu lalu pindah" belum terjadi di
  runner; yang diuji di sana adalah pindah mirror lewat pemicu manual.
  *File:* `.github/workflows/ci.yml`.

- [x] **MW-138 — CI: satu artefak `dist` diuji lalu diterbitkan; tes browser dipecah** (M)
  Situs dibangun empat kali per push ke `main`: tiga job di `ci.yml`
  masing-masing menjalankan `npm run build` untuk tesnya, lalu sekali lagi di
  `pages.yml` untuk diterbitkan, tanpa perbandingan hash.
  *Usul:* satu job build mengunggah `dist`; tes browser berjalan sebagai matriks
  terhadap artefak itu; deploy menerbitkan artefak yang sama. Ini memenuhi
  aturan "build produksi dengan hash yang sesuai" lebih baik dari sekarang.
  Perkiraan waktu (±5 menit, bukan 12) belum diukur. Nama job berubah: bila ruleset di F2 sudah mewajibkan tiga pemeriksaan
  yang sekarang, pemilik memperbarui daftar pemeriksaan wajib saat PR ini
  di-merge.
  *Selesai:*
  - `ci.yml`, job **Tes dan build**: `npm test`, lalu satu-satunya
    `npm run build`. Sidik jari isi `dist` dicatat (SHA-256 atas daftar hash
    semua file, lewat `.github/scripts/dist-digest.sh`) dan `dist` diunggah
    sebagai artefak `dist`.
  - `ci.yml`, job **Tes browser <mesin> (n/3)**: matriks 3 mesin (Chromium,
    Firefox, WebKit) x 3 kelompok suite = 9 job. Tiap job mengunduh artefak
    itu, mencocokkan sidik jarinya, lalu menyajikannya dengan `vite preview`
    seperti sebelumnya; tidak ada build di job ini. Daftar suite dan urutannya
    tidak berubah: 18 eksekusi per mesin, ditambah tes performa di Chromium
    (kasus offline MW-114b tetap berjalan di dalam `ux_browser.py`).
    Job Chromium yang lama (bagian dari "Tes dan build") menjadi tiga job
    matriks; cara pasang browsernya tetap (paket sistem Chromium boleh gagal
    dengan peringatan, Firefox/WebKit wajib dan punya jalur mirror cadangan).
  - `pages.yml`, job **Siapkan situs**: tidak lagi `npm ci`/`npm run build`.
    Artefak `dist` dari run yang sama diunduh, sidik jarinya dicocokkan dengan
    keluaran job build, baru `BUILD_INFO.json` ditambahkan dan situs diunggah.
    `BUILD_INFO.json` ditulis dengan `sha256sum`/`printf`, bukan Node, supaya
    job ini tidak butuh Node; isinya sama byte demi byte dengan versi lama.
  - Action baru `actions/download-artifact` disematkan ke SHA `9000827`
    (tag v8), sama caranya dengan MW-140b.
  *Keputusan agen (mudah dibatalkan):*
  - Tiga kelompok, bukan dua atau empat: suite WebKit (yang paling lama,
    ±21 menit di run 47035233698) terbagi jadi ±6,5–7,5 menit per job
    (asli, recovery, UX, tema | kategori sampai bank-auto | sisanya), dan satu
    run memakai 11 job;
    batas akun gratis 20 job serentak, jadi dua PR yang berjalan bersamaan
    sudah mulai antre. Mengubah jumlah kelompok = mengubah daftar `kelompok`
    dan blok `case` di langkah uji.
  - `vite preview` dipertahankan (butuh `npm ci`, ±5 detik dengan cache) supaya
    server pengujiannya sama persis dengan sebelum perubahan.
  - `BUILD_INFO.json` tetap ditambahkan sesudah pengujian, bukan ikut di artefak
    yang diuji: tes browser mengandalkan pratinjau yang tidak punya file itu
    (`ux_browser.py` menyajikan versinya sendiri).
  - Nama job "Tes dan build" dipertahankan. "Tes browser firefox" dan "Tes
    browser webkit" berganti menjadi "Tes browser <mesin> (n/3)". Saat PR ini
    dibuat `main` belum punya ruleset atau proteksi (dicek lewat API), jadi
    tidak ada daftar pemeriksaan wajib yang perlu diperbarui; ruleset di F2
    nanti memakai nama baru.
  *Diuji:*
  - `src/lib/ciWorkflow.test.ts` (10 tes) gagal pada workflow lama dan lulus
    sesudahnya: `npm run build` hanya sekali di kedua workflow; urutan
    tes -> build -> sidik jari -> unggah; job browser dan job publikasi
    mengunduh lalu mencocokkan sebelum memakai `dist`; tiap
    `tests/*browser*.py` (kecuali `browser_support.py`,
    `full_backup_browser.py`, `offline_browser.py`, `visual_browser.py`, yang
    memang tidak dijalankan sendiri di CI) ada di tepat satu kelompok; dua modul
    tanpa baris sendiri tetap diimpor oleh suite yang berjalan (`ux_browser.py`,
    `category_browser.py`); gabungan kelompok sama persis, urutan termasuk,
    dengan 19 baris `python tests/...` di `ci.yml` `main` (c39145f) sebelum
    perubahan; tes performa hanya di Chromium dengan anggaran yang sama; semua
    action disematkan ke SHA.
  - `dist-digest.sh` di Git Bash dengan build lokal: cocok untuk folder yang
    sama dan untuk build ulang (build-nya deterministik); keluar 1 bila satu
    file diubah, bila sidik jari harapan kosong, dan bila `index.html` tidak ada.
  - Blok `case` dijalankan dengan `python` tiruan untuk 9 sel matriks: 4 + 5 +
    10 eksekusi di Chromium, 4 + 5 + 9 di Firefox dan WebKit; kelompok tak
    dikenal keluar 1. Langkah "Catat identitas rilis" menghasilkan JSON yang
    sama dengan skrip Node lama untuk build yang sama.
  - zizmor 1.33.1 lokal: 7 temuan, sama dengan sebelum perubahan.
  - 2.539 tes unit (130 file) dan build produksi lulus.
  - Run CI PR ini: lihat badan PR (job yang jalan dan lamanya).
  *Belum terbukti:*
  - Jalur publikasi (`pages.yml`): artefak dari workflow yang dipanggil
    (`workflow_call`) diunduh oleh job pemanggil, dan keluaran `dist_sha256`
    sampai ke sana. Ini baru berjalan pada push ke `main`, yaitu saat PR ini
    di-merge. Bila gagal, job "Siapkan situs" berhenti sebelum mengunggah dan
    situs lama tetap terbit.
  - "Jalankan ulang job yang gagal" pada run yang job build-nya tidak diulang:
    diandaikan artefak percobaan pertama masih bisa diunduh. Bila tidak, job
    berhenti di langkah unduh atau cocokkan, bukan menguji build lain.
  - Pemicu manual `uji_mirror_cadangan` belum dijalankan ulang pada matriks
    baru (blok pasangnya tidak diubah).
  - Paket sistem Firefox/WebKit kini dipasang di 6 job, bukan 2: bila mirror
    Ubuntu lambat, lebih banyak job yang memakai jalur cadangan. Satu run PR
    belum cukup untuk menilai seberapa sering itu terjadi.
  *File:* `.github/workflows/ci.yml`, `.github/workflows/pages.yml`,
  `.github/scripts/dist-digest.sh`, `src/lib/ciWorkflow.test.ts`, `README.md`.

- [x] **MW-139 — CI: lewati tes browser untuk perubahan dokumen saja** (S) — **butuh keputusan**
  Tiga dari merge yang diperiksa hanya mengubah `.md`. Melewati job browser
  untuk perubahan seperti itu, atau gate Chromium-saja saat push ke `main`,
  mengubah arti aturan "merge hanya setelah CI hijau" di `AGENTS.md`, jadi
  pemilik perlu mengubah `AGENTS.md` lebih dulu. Lakukan proteksi branch
  (lihat F2) sebelum ini. Gate Chromium-saja di `main` baru bisa dikerjakan
  sesudah MW-138.
  *Keputusan agen (keputusan pemilik 2 Des 2026: kerjakan tanpa menunggu):*
  hanya bagian "lewati tes browser untuk PR dokumen saja" yang dikerjakan.
  Gate Chromium-saja di `main` tidak dikerjakan: push ke `main` dan
  pemanggilan dari `pages.yml` tetap menjalankan matriks browser 3×3 penuh,
  karena itulah gerbang terbit. `AGENTS.md` tidak diubah: CI tetap harus
  hijau, dan untuk PR dokumen saja hijau berarti tes unit dan build lulus
  serta **Tes browser (gerbang)** mencatat bahwa tes browser sah dilewati.
  Tidak memakai `paths-ignore`: workflow tetap jalan pada setiap PR, jadi
  tidak ada pemeriksaan yang hilang. Ruleset `main` masih kosong (3 Des), jadi
  belum ada check wajib yang terdampak.
  *Selesai:* job **Jenis perubahan** di `.github/workflows/ci.yml` membaca
  `git diff --name-only --no-renames` antara commit gabungan PR dan induk
  pertamanya (`main`). `.github/scripts/hanya-dokumen.mjs` menjawab `true`
  hanya bila setiap path berakhiran `.md`, tanpa spasi atau kutip, dan tidak
  di `src/` atau `public/`. Daftar kosong, path yang dikutip git, event selain
  `pull_request`, atau HEAD yang bukan commit gabungan menghasilkan `false`.
  Job browser memakai
  `if: github.event_name != 'pull_request' || … != 'true'`. Job baru
  **Tes browser (gerbang)** lulus hanya bila matriks browser lulus, atau bila
  dilewati pada PR dokumen saja; nama tetapnya bisa diwajibkan ruleset.
  `README.md` menjelaskan aturannya.
  *Tes:* empat pemeriksaan baru di `src/lib/ciWorkflow.test.ts` (3 gagal
  sebelum perubahan workflow, lulus sesudahnya; yang keempat menjaga
  `pages.yml` tetap tanpa `pull_request` dan `ci.yml` tanpa filter path).
  `scripts/hanya-dokumen.test.mjs` menguji klasifikasi dan keluaran CLI.
  2.548 tes unit di 131 berkas dan build produksi lulus. zizmor 1.33.1
  `--offline`: 7 temuan sebelum dan sesudah (tidak ada yang baru). actionlint
  1.7.12 bersih.
  *Belum terbukti:* jalur "dilewati" baru bisa dilihat pada PR dokumen saja
  pertama sesudah merge (PR ini mengubah workflow, jadi tes browsernya jalan
  penuh). Publikasi pertama sesudah merge perlu dicek: job **Jenis perubahan**
  mencetak `false` dan sembilan job browser jalan.
  *File:* `.github/workflows/ci.yml`, `.github/scripts/hanya-dokumen.mjs`,
  `scripts/hanya-dokumen.test.mjs`, `src/lib/ciWorkflow.test.ts`, `README.md`.

- [x] **MW-140 — Izin workflow dan pin action**
  - [x] **a.** (S) Batasi izin publikasi ke job deploy.
    *Selesai:* `.github/workflows/pages.yml:14,31–33,69–71` memberi build
    `contents: read` dan `pages: read`. Dengan nilai bawaan `enablement: false`,
    `configure-pages@v5` membaca konfigurasi lewat `repos.getPages`. Hanya
    job deploy dapat menulis ke Pages dan meminta token OIDC.
    *Tes:* pemeriksaan izin tiap job gagal pada workflow lama dan lulus
    sesudah perubahan. Dua temuan `excessive-permissions` hilang dalam
    pemindaian lokal zizmor. 2.051 tes unit dan build produksi lulus.
    *Belum terbukti:* penggunaan token sesungguhnya diperiksa pada run
    **Publikasikan Uangku** pertama sesudah merge.
  - [x] **b.** (S) Pin setiap action ke SHA commit, dengan tag di komentar.
    *Selesai:* keempat belas rujukan action eksternal di dua workflow memakai
    tujuh SHA commit resmi. Komentar di samping tiap SHA mencatat tag asalnya.
    *Tes:* pemeriksaan rujukan gagal pada tag, lalu lulus untuk 14/14 SHA yang
    dicocokkan ke tag melalui API GitHub. Temuan `unpinned-uses` zizmor turun
    dari 14 ke 0. Sebanyak 2.051 tes unit dan build produksi lulus.
    *Belum terbukti:* eksekusi action di GitHub diperiksa pada CI dan publikasi.
    Pin hanya mencakup rujukan action langsung dalam repo ini.

- [x] **MW-141 — Dependensi dan pemeriksaan kompiler**
  `npm audit` saat tinjauan: 8 temuan; 7 "high" semuanya alat build/tes lewat
  `picomatch` (tidak ikut dikirim, belum ada perbaikan tanpa perubahan besar), 1
  "low" di `fast-xml-parser` ≤5.11.2. Yang "low" itu tidak terbukti bisa dipicu
  di sini: importer tidak memakai `stopNodes` dan menolak XML tidak valid
  sebelum diurai.
  - [x] **a.** (S) Perbarui parser XML, Vite, dan Vitest dalam versi mayor yang sama.
    *Selesai:* `package.json` dan `package-lock.json` mengunci
    `fast-xml-parser@5.12.1`, `vite@8.4.0`, dan `vitest@5.1.2`.
    *Tes:* pemeriksaan versi gagal pada pin lama. Setelah `npm ci`, 2.051 tes
    unit di 88 berkas dan build produksi lulus. Pada build yang sama Chromium
    meluluskan 29 skenario mata uang/impor, 3 Jago PDF, dan 5 data sumber.
    `npm audit` melaporkan satu temuan rendah sebelum perubahan dan nol sesudahnya.
    *Belum terbukti:* tes impor memakai data sintetis. Firefox dan WebKit
    diperiksa oleh CI.
  - [x] **b.** (S) Nyalakan `noUnusedLocals` dan `noUnusedParameters`.
    *Selesai:* kedua opsi ada di `tsconfig.json`. Sepuluh impor di
    `src/App.tsx`, dua parameter fungsi privat di `src/lib/sourceCommands.ts`
    dan empat deklarasi tak terpakai dalam tes dirapikan. Pemanggilan yang
    menguji efek membuka dialog tetap dilakukan.
    *Tes:* build pertama melaporkan 16 galat TS6133. Setelah koreksi build
    produksi dan 2.051 tes unit di 88 berkas lulus.
    *Belum terbukti:* kompiler hanya memeriksa file yang dicakup tsconfig.
  - [x] **c.** (S) `.github/dependabot.yml` untuk `npm` dan `github-actions`
    (supaya SHA yang dipin di MW-140b ikut diperbarui), mingguan dan
    dikelompokkan. Setiap PR Dependabot memicu gate penuh ±12 menit.
    *Selesai:* `.github/dependabot.yml` memeriksa `npm` dan `github-actions`
    tiap Senin. Pembaruan npm masuk dua kelompok (minor dan patch dalam satu
    PR, versi mayor dalam PR lain); semua action masuk satu kelompok. Jadi
    paling banyak tiga PR pembaruan versi per minggu. Dependabot hanya
    membuka PR; tidak ada auto-merge, dan workflow tidak diubah.
    *Keputusan agen:* versi mayor dipisah dari minor dan patch supaya PR
    kecil tidak tertahan oleh perubahan besar. `cooldown` 7 hari dipasang di
    kedua ekosistem (versi yang baru terbit ditunggu seminggu); tanpa itu
    zizmor (MW-151) melaporkan `dependabot-cooldown`. Zona waktu dan jam
    dibiarkan bawaan (UTC). Paket pip yang dipasang di `ci.yml` (Playwright,
    zizmor) tidak dicakup karena repo tidak punya file manifest pip.
    *Tes:* zizmor 1.33.1 `--offline .github/` membaca file ini tanpa galat
    skema, dan jumlah temuannya tetap 7 (sama dengan sebelum file ada). Salinan
    file tanpa `cooldown` menghasilkan 2 temuan `dependabot-cooldown`. Pengurai
    YAML membaca dua entri dengan jadwal `weekly`. 2.093 tes unit di 90 berkas
    dan build produksi lulus.
    *Belum terbukti:* Dependabot sendiri baru membaca file ini sesudah merge ke
    `main`; PR pertamanya, pengelompokannya, dan apakah gate lulus pada PR
    Dependabot belum terlihat. Pembaruan keamanan Dependabot diatur di setelan
    repo, bukan oleh file ini.
  - [x] **d.** (S) Skrip `typecheck` dan `check` di `package.json`. Pemeriksaan tipe
    sudah berjalan di CI lewat `npm run build`; ini kemudahan lokal saja.
    *Selesai:* `npm run typecheck` menjalankan `tsc -b` (perintah yang sama
    dengan langkah pertama `build`; `noEmit` di `tsconfig.json` membuatnya
    tidak menulis JavaScript, hanya memperbarui `tsconfig.tsbuildinfo` yang
    diabaikan git). `npm run check` menjalankan `npm test && npm run build`,
    yaitu syarat sebelum push di `AGENTS.md`. `LOCAL_WORKFLOW.md` menyebut
    keduanya. CI dan `pages.yml` tidak diubah.
    *Keputusan agen:* `check` tidak memanggil `typecheck` karena `build` sudah
    menjalankan `tsc -b`; memanggilnya lagi hanya mengulang pekerjaan yang sama.
    `knip` dan `arsitektur` tidak dimasukkan ke `check` karena bukan syarat push.
    *Tes:* sebelum perubahan kedua skrip gagal dengan "Missing script". Sesudahnya
    `npm run typecheck` keluar 0, dan keluar 1 dengan TS2322 saat satu file
    percobaan bertipe salah ditaruh di `src/` (file itu dihapus lagi).
    `npm run check` keluar 0: 2.091 tes unit di 89 berkas dan build produksi lulus.
    *Belum terbukti:* tidak ada tes otomatis yang menjaga kedua skrip tetap ada.
    Hanya dicoba di Windows dengan Node 24.

- [x] **MW-142 — Tes: varian HP `source_browser.py` dan satu daftar suite**
  - [x] **a.** (S) Jalankan `python tests/source_browser.py --mobile` di CI.
    *Selesai:* seperti di `LOCAL_WORKFLOW.md:75`, kedua job tes browser
    menjalankan varian HP dan menyimpan buktinya di direktori tersendiri
    (`.github/workflows/ci.yml:90,122,236`).
    *Tes:* pemeriksaan struktur gagal sebelum ada pemanggilan varian HP.
    Setelah perubahan, Chromium menjadwalkan 19 eksekusi dan dua mesin lain
    masing-masing 18. Varian HP lulus 5/5 di Chromium lokal; 2.051 tes unit
    di 88 berkas serta build produksi lulus.
    *Belum terbukti:* Firefox dan WebKit diperiksa pada CI. Emulasi ukuran
    ponsel tidak menguji perangkat fisik.
  - [x] **b.** (S) Satu file daftar suite yang dibaca CI dan `LOCAL_WORKFLOW.md`
    (sekarang `LOCAL_WORKFLOW.md` mendaftar 10 dari 18 suite CI).
    *Selesai:* daftar suite, pembagian tiga kelompok matriks MW-138, argumen
    (`--mobile`, anggaran performa), dan batas "hanya Chromium" kini ada di satu
    file, `tests/daftar-suite.json`. Job browser `ci.yml` tidak lagi menyebut
    suite; ia memanggil `node scripts/suite-browser.mjs "$KELOMPOK" "$BROWSER"
    "$out"`, yang memeriksa daftar, menjalankan suite kelompok itu berurutan
    dengan `python`, dan berhenti di suite pertama yang gagal (seperti skrip bash
    sebelumnya). Kelompok yang tidak ada di daftar tetap gagal, begitu pula
    kelompok yang tidak punya satu suite pun untuk mesin job itu (ditambahkan
    saat tinjauan: tanpa itu job gerbang bisa lulus tanpa menguji apa-apa).
    `npm run tes-browser -- --kelompok <n>` (MW-142c) membaca file yang sama.
    `LOCAL_WORKFLOW.md` tidak lagi menyalin daftar, tetapi merujuk ke file itu;
    satu kalimat di `STATUS.md` ikut dirujukkan ke sana.
    *Keputusan agen:* JSON, bukan YAML atau teks, karena Node membacanya tanpa
    dependensi. Pelaksananya Node, bukan Python atau `jq`, supaya CI dan
    `tes-browser.mjs` memakai fungsi yang sama dan bisa diuji `npm test`. Nama
    berkas, folder bukti, dan argumen dibatasi pola ketat sehingga isi daftar
    tidak bisa menyisipkan perintah; `--output` hanya dari kolom `bukti`. Urutan
    argumen performa kini sebelum `--output` (argparse tidak peduli urutan).
    Mudah dibatalkan: kembalikan blok `case` di `ci.yml`.
    *Tes:* `src/lib/ciWorkflow.test.ts` tetap memastikan setiap suite `tests/`
    jalan tepat sekali per mesin (kini juga untuk Firefox dan WebKit), urutannya
    sama dengan sebelum MW-138, kelompok matriks sama dengan id di daftar, dan
    tes performa hanya Chromium dengan anggaran CI; tes baru gagal dengan
    `ci.yml` lama karena masih ada `python tests/` di sana. 7 tes unit baru di
    `scripts/suite-browser.test.mjs` (penolakan daftar ganjil, kelompok/browser
    tak dikenal, kelompok kosong untuk satu mesin, berhenti di kegagalan pertama) dan tes `--kelompok` di
    `scripts/tes-browser.test.mjs`. Dicoba lokal: kelompok 4 dan pemanggilan
    tanpa argumen keluar dengan kode 1; rencana ketiga kelompok untuk Chromium
    dan WebKit sama dengan baris `case` lama. zizmor 1.33.1 memberi temuan yang
    sama sebelum dan sesudah perubahan. 2.557 tes unit di 132 berkas dan build
    produksi lulus.
    *Belum terbukti:* tes browser sungguhan dengan pelaksana baru hanya terbukti
    lewat run CI PR ini; `--kelompok` lewat `npm run tes-browser` belum dijalankan
    di PC karena Python Playwright tidak terpasang di sesi ini.
  - [x] **c.** (S–M) — **butuh keputusan** Tes browser bisa dijalankan di sesi agen:
    penyiapan lingkungan yang memasang Python Playwright 1.64.1, atau satu tes
    asap Node Playwright (muat, tambah, ubah, cadangkan).
    *Selesai:* `npm run tes-browser:siapkan` memasang Python Playwright 1.64.1
    dan browser ujinya ke `.venv-browser/` (diabaikan Git). `npm run tes-browser
    -- <suite> [argumen]` membuat build produksi, menyalakan preview di port
    4173, menjalankan satu suite `tests/*.py`, lalu mematikan preview
    (`scripts/tes-browser.mjs`). Cara pakainya ada di `LOCAL_WORKFLOW.md`.
    *Keputusan agen:* dipilih penyiapan lingkungan, bukan tes asap Node
    Playwright (keputusan pemilik 2 Desember 2026: dikerjakan tanpa menunggu).
    Alasannya: 19 suite yang sudah ada langsung terpakai dengan versi yang sama
    dengan CI, tanpa dependensi baru di `package.json` dan tanpa harness kedua
    yang harus dijaga selaras. Mudah dibatalkan: hapus `.venv-browser/` dan dua
    skrip npm. Bila `uv` ada, Python 3.12 diunduh sendiri seperti CI, sebab
    Python bawaan mesin bisa lebih baru daripada yang didukung paketnya; tanpa
    `uv` dipakai Python yang terpasang. Unduhan browser ditaruh di folder yang
    sama supaya tidak ada yang tertinggal di luar repo. Port 4180 ditolak agar
    tes tidak berebut dengan aplikasi sehari-hari. Preview yang dijawab server
    lain dihentikan dengan pesan jelas sebelum suite berjalan. `ci.yml` tidak
    diubah.
    *Tes:* 18 tes unit baru di `scripts/tes-browser.test.mjs`; tes skrip npm
    gagal sebelum `package.json` diubah. Salah satunya membaca `ci.yml` dan
    gagal bila versi Playwright atau Python di skrip berbeda dari CI, atau bila
    ada suite CI yang tidak dikenali. Dicoba sungguhan di Windows 11 dengan
    Node 24 dan `uv`: penyiapan selesai dengan Python 3.12.16; lewat perintah
    baru `source_browser.py --mobile` lulus 5/5, `ux_browser.py` lulus, dan
    `browser_smoke.py` lulus 39 skenario. Nama suite salah dan port yang sudah
    dipakai server lain keluar dengan kode 1. 2.175 tes unit di 97 berkas dan
    build produksi lulus.
    *Belum terbukti:* jalur tanpa `uv`, Linux/macOS, dan `--paket-sistem` hanya
    diuji sebagai daftar perintah, belum dijalankan. Di Windows harness memakai
    Chrome atau Edge yang terpasang bila ada, jadi Chromium unduhan belum
    teruji di sini. Firefox dan WebKit belum dicoba lewat perintah ini. Sesi
    agen tanpa akses internet tidak bisa menjalankan penyiapan.

- [x] **MW-143 — Dokumen status selaras dengan kode**
  - [x] **a.** (S) `STATUS.md` bertanggal 9 Nov, menyebut 48 file / 1.533 tes, dan
    berkata `full_backup_browser.py` belum masuk CI (bertentangan dengan catatan
    MW-03b). Tulis ulang tanpa angka yang cepat usang; tautkan ke Actions.
    *Selesai:* `STATUS.md` ditulis ulang tanpa tanggal, hash commit, nomor run,
    dan jumlah tes. Versi live dan hasil tes kini menunjuk ke halaman workflow
    **Publikasikan Uangku** dan **Periksa Uangku** di Actions. Kalimat
    `full_backup_browser.py` diselaraskan dengan hasil MW-03b: modul itu
    dijalankan lewat `category_browser.py`, yang ada di CI. Tes browser disebut
    berjalan di Chromium, Firefox, dan WebKit; daftar suite dirujuk ke `ci.yml`,
    tidak disalin.
    *Tinjauan:* draf awal menulis bahwa gate menjalankan `tests/*_browser.py` di
    ketiga mesin. Itu tidak tepat: `visual_browser.py` tidak ada di `ci.yml`,
    `performance_browser.py` hanya di job Chromium, dan `browser_smoke.py` tidak
    cocok dengan pola nama itu. Kalimatnya diganti agar tidak mengklaim lebih
    dari isi `ci.yml`.
    *Keputusan agen:* bagian batasan dipertahankan (angka batas 8 MiB, 128 KiB,
    dan kuota 5.242.880 karakter adalah tetapan aplikasi dan browser, sama
    dengan `README.md`). Baris perangkat fisik ditambah keterangan bahwa CI
    menguji mesin browser di runner, bukan perangkat. Hasil 42 baris, melewati
    batas ≤ 30 baris dari MW-02, karena tautan Actions dan penjelasan
    `full_backup_browser.py` menggantikan angka. Tidak ada tes dokumen baru:
    repo belum punya tes yang membaca file `.md`.
    *Tes:* pencarian tanggal, hash commit, dan jumlah tes di `STATUS.md` tidak
    menemukan apa pun. Kedua tautan workflow menjawab HTTP 200. 2.091 tes unit
    di 89 berkas dan build produksi lulus (hanya dokumen yang berubah).
    *Belum terbukti:* tes browser hanya berjalan di CI. Isi halaman Actions
    tidak diperiksa selain bahwa alamatnya terbuka.
  - [x] **b.** (S) Pindahkan `KERANGKA_HALAMAN.md` (104 KB, ditandai selesai) dan 13
    laporan JSON lama di `docs/` ke `docs/archive/`. Arsipkan, jangan hapus;
    perbarui rujukan di PR yang sama: `MICRO_TASKS.md` (MW-118, MW-122, MW-128,
    dan butir ini), `docs/ISTILAH.md:3`, `docs/BANK_ONLY_AUTOMATION.md:16`, dan
    teks di `tests/kerangka_browser.py:1,303`. `AGENTS.md`, `README.md`,
    `LOCAL_WORKFLOW.md`, dan `README_LOCAL.txt` tidak menyebut file-file ini.
    `MICRO_TASKS.md` tetap di akar.
    *Selesai:* `KERANGKA_HALAMAN.md` dan 13 laporan JSON dipindahkan dengan
    `git mv` ke `docs/archive/`; isinya tidak diubah dan tidak ada yang dihapus.
    `docs/` kini hanya berisi `BANK_ONLY_AUTOMATION.md`, `ISTILAH.md`,
    `ORIGINAL_AUDIT.md`, dan folder `archive/`. Rujukan di MW-118, MW-122,
    MW-128, `docs/ISTILAH.md`, `docs/BANK_ONLY_AUTOMATION.md`, dan dua teks di
    `tests/kerangka_browser.py` (docstring dan isi `scope` laporan, kini di
    baris 340) menunjuk ke alamat baru.
    *Keputusan agen:* isi file arsip tidak disentuh. Akibatnya
    `docs/archive/RECOVERY_STATUS.json` masih menulis alamat lama
    `docs/<NAMA>_REPORT.json` untuk laporan yang kini bersebelahan dengannya,
    dan templat prompt di dalam `KERANGKA_HALAMAN.md` masih menyebut namanya
    tanpa folder. Keduanya catatan sejarah, jadi dibiarkan apa adanya. Isi 13
    laporan JSON tidak dibuka; hanya namanya yang dipakai.
    *Tes:* pencarian nama ke-14 file di luar `docs/archive/` hanya menemukan
    rujukan yang sudah beralamat baru. Tidak ada tes, workflow, atau kode di
    `src/` yang membaca atau menulis file-file ini. 2.115 tes unit di 93
    berkas dan build produksi lulus.
    *Belum terbukti:* `tests/kerangka_browser.py` hanya berjalan di CI; yang
    berubah di sana cuma teks docstring dan teks `scope`, bukan pemeriksaan.
  - [x] **c.** (S) `LOCAL_WORKFLOW.md:11` meminta Node 24 sedangkan `README.md` dan
    `package.json` menyebut 22.12 ke atas (CI memakai 24, dan `README.md:201`
    sudah menyebut keduanya); samakan kalimat `LOCAL_WORKFLOW.md` dengan
    `README.md`, `engines` tidak diubah.
    *Selesai:* kalimat prasyarat di `LOCAL_WORKFLOW.md` kini sama dengan
    `README.md`: Node.js 22.12 atau lebih baru, dan workflow memakai Node.js 24.
    `engines` di `package.json` tidak diubah.
    *Keputusan agen:* hanya `LOCAL_WORKFLOW.md` yang diubah, sesuai butir ini.
    Pesan galat di `Jalankan-Uangku.cmd` masih menyarankan memasang Node.js 24.
    Itu saran versi untuk orang yang belum punya Node, bukan batas minimum, dan
    Node 24 memenuhi `engines`, jadi dibiarkan. Tidak ada tes dokumen baru:
    repo belum punya tes yang membaca file `.md`.
    *Tes:* pencarian `Node` di `LOCAL_WORKFLOW.md`, `README.md`, dan
    `package.json` menunjukkan batas yang sama (22.12 ke atas); `ci.yml` dan `pages.yml`
    memasang `node-version: 24`. 2.093 tes unit di 90 berkas dan build produksi
    lulus pada Node 24 (hanya dokumen yang berubah).
    *Belum terbukti:* aplikasi tidak dijalankan pada Node 22.12; batas bawah itu
    berasal dari `engines`, tidak diuji di sini maupun di CI.
  - [x] **d.** (S) `vite.config.ts:16` memasang host `0.0.0.0` port 5173 (hanya
    berlaku untuk `vite` polos; skrip npm menimpanya). Samakan dengan
    `127.0.0.1:4180` atau hapus bloknya.
    *Selesai:* blok `server` di `vite.config.ts` kini memasang host `127.0.0.1`
    port 4180 dengan `strictPort`, sama dengan skrip `npm run dev`. `vite` polos
    tidak lagi mendengarkan di semua antarmuka jaringan.
    *Keputusan agen:* dipilih menyamakan, bukan menghapus blok. Tanpa blok itu
    `vite` polos memakai bawaan Vite (`localhost:5173`), origin yang berbeda
    dari `127.0.0.1:4180`, sehingga data tersimpan tampak kosong di sana. Blok
    `preview` tidak ditambahkan: butir ini hanya menyebut `server`, dan CI
    menjalankan preview di port 4173 lewat argumen. Akibatnya `vite preview`
    polos mewarisi host dan `strictPort` dari blok `server` tetapi tetap di port
    bawaan 4173, origin yang berbeda dari `npm run preview` (4180). Skrip npm
    tidak diubah.
    *Tes:* `src/lib/devServerAddress.test.ts` (2 tes) membandingkan blok
    `server` dengan alamat di skrip `dev` dan menolak `0.0.0.0`; keduanya gagal
    sebelum perubahan dan lulus sesudahnya. 2.111 tes unit di 92
    berkas dan build produksi lulus.
    *Tinjauan:* server `vite` polos dan `vite preview` polos dinyalakan sebentar
    lewat API Vite: yang pertama mendengarkan di `127.0.0.1:4180`, yang kedua di
    `127.0.0.1:4173`, keduanya tanpa alamat jaringan.
    *Belum terbukti:* tidak dibuka di browser; tes browser hanya berjalan di CI
    dan memakai `npm run preview` dengan port 4173 lewat argumen.

- [x] **MW-144 — Pecah `App.tsx` lanjutan** (L)
  Pada `f847251`, `src/App.tsx` berisi 911 baris (597 saat pemecahan di bagian
  D). Ada 9 baris di atas 1.000 karakter; terpanjang 2.276 di baris 888. Hanya
  memindahkan kode; perilaku tidak berubah.
  - [x] **a.** (M) Hook `useHistoryView`: kata cari, filter, periode, dompet,
    kategori, urutan, halaman, dan pilihan beserta memo-nya.
    *Selesai:* pada basis `4652520` (`src/App.tsx` 1.669 baris), state daftar
    Transaksi (kata cari, jenis, antrean rapikan beserta alasannya, dompet,
    periode, kategori, urutan, halaman, baris pilihan, sasaran Lihat) dan
    turunannya (indeks, kueri, urutan, potongan halaman, total masuk/keluar,
    pilihan) pindah apa adanya ke `src/hooks/useHistoryView.ts`. Empat efeknya
    tetap berurutan sama (kosongkan pilihan, kembali ke halaman 1, dompet tidak
    sah jadi "semua", lalu Lihat). `openHistory` di App memanggil
    `resetHistoryFilters` dengan setelan yang sama. `App.tsx` kini 1.588 baris.
    *Keputusan agen:* posisi halaman, cakupan terakhir Transaksi, dan gulir
    tetap di App karena milik navigasi antarhalaman; kueri Ringkasan ("Transaksi
    terbaru") ikut di hook karena memakai kueri yang sama, dengan dompet dan
    periode Ringkasan sebagai masukan. Efek kosongkan-pilihan dan
    kembali-ke-halaman-1 kini berjalan sesudah efek lain di App, bukan sebelum;
    tidak ada di antaranya yang membaca atau mengubah state daftar.
    *Tes:* `src/hooks/useHistoryView.test.tsx` (3 tes: keadaan awal Transaksi,
    kueri Ringkasan per dompet, dan App tidak lagi memegang state itu) gagal
    sebelum perubahan (modul belum ada) dan lulus sesudahnya. 2.434 tes di 125
    file, `tsc -b`, dan build produksi lulus; `npm run arsitektur` tetap 19
    pelanggaran lama, tidak ada yang baru.
    *Belum terbukti:* tes browser hanya berjalan di CI; efek hook (reset
    halaman, Lihat) tidak diuji unit karena tes memakai render server.
  - [x] **b.** (M) Komponen `TransactionsPage` yang memiliki hook itu, sehingga
    mengetik hanya me-render ulang bagian tersebut. Ini melengkapi MW-112;
    MW-112a–c tetap dikerjakan di sana.
    *Selesai:* pada basis `ef17b04` (`src/App.tsx` 1.588 baris), isi halaman
    Transaksi (filter, kategori massal, baris status, tabel, dan nomor halaman)
    beserta unduh CSV pindah apa adanya ke `src/components/TransactionsPage.tsx`,
    yang kini memanggil `useHistoryView`. State daftar disimpan di
    `src/hooks/historyStore.ts` (`useSyncExternalStore`), bukan `useState` di
    App. App hanya membaca tiga nilai (periode, antrean rapikan, dompet), jadi
    ketikan di kotak cari me-render ulang `TransactionsPage` saja. Simpan
    kategori massal dan kategori cepat tetap lewat `saveDocument` di App.
    "Transaksi terbaru" di Ringkasan memakai `useRecentEntries` dengan indeks
    riwayat yang sama, yang kini dibangun sekali di App. `App.tsx` kini 1.500
    baris.
    *Keputusan agen (mudah dibatalkan):* state ditaruh di store di luar render,
    bukan di `useState` milik `TransactionsPage`, karena halaman itu dilepas
    saat pindah halaman; filter, kata cari, dan nomor halaman harus tetap ada
    saat kembali ke Transaksi seperti sebelumnya. Filter yang terakhir dilihat
    juga disimpan di store (`filtersChanged`), sehingga kembali ke Transaksi
    dengan filter yang sama tidak mengembalikan daftar ke halaman 1. Pilihan
    baris dikosongkan saat halaman dipasang, sama seperti dulu saat halaman
    berganti. Membatalkan: kembalikan commit ini; format data, penyimpanan,
    dan teks UI tidak berubah.
    *Tes:* `src/hooks/useHistoryView.test.tsx` (7 tes: keadaan awal, state dari
    store, Ringkasan per dompet, pemberitahuan store hanya saat berubah dan
    ketikan tidak mengubah tiga nilai yang dibaca App, reset filter, halaman
    tetap saat kembali, serta App tidak lagi memanggil `useHistoryView` dan
    hanya membaca tiga nilai itu) gagal sebelum perubahan (modul
    `historyStore` belum ada) dan lulus sesudahnya. 2.481 tes di 129 file,
    `tsc -b`, dan build produksi lulus; `npm run arsitektur` tetap 19
    pelanggaran lama, tidak ada yang menyangkut berkas baru. Tes browser yang
    sudah ada (`ux_browser.py`: halaman 2 dan filter tetap sesudah pindah ke
    Dompet/Ringkasan lalu kembali) menjaga perilaku itu; tidak ada tes browser
    baru.
    *Belum terbukti:* tes browser hanya berjalan di CI. Jumlah render per
    ketikan tidak diukur di browser, dan perubahan latensi ketikan belum
    diukur (sampel MW-112c di `performance_browser.py` hanya dilaporkan).
  - [x] **c.** (S) Pecah sembilan baris di atas 1.000 karakter menjadi satu prop per
    baris.
    *Selesai:* pada basis `ba9bd89`, sembilan baris JSX melampaui 1.000
    karakter (maksimum 2.276 di baris 933). Tag dan prop di sembilan baris itu
    dipisah. Baris terpanjang kini 953 karakter.
    *Tes:* batas 1.000 gagal sebelum perubahan dan lulus sesudahnya. Seluruh
    18.208 token sintaks JavaScript hasil transpilasi TypeScript identik,
    termasuk teks elemen JSX. 2.051 tes di 88 file dan build produksi lulus.
    *Belum terbukti:* tampilan belum diperiksa di perangkat fisik.

### F7. Backlog CSS (D6) — urutan kerja dan keputusan terbuka

Angka `src/styles.css` saat tinjauan: 1.842 baris, 276 warna hex unik (494
pemakaian; `#52634f` 122 kali), 59 blok `@media` (760px muncul 16 kali), 9
`!important`, 11 `style={}` di TSX. Hampir semua angka audit D6 bertambah sejak
10 November; hanya `style={}` yang turun (16 → 11). Satu-satunya cacat yang
terbukti adalah MW-91; selebihnya penilaian peninjau kode, bukan cacat. Tidak
ada entri D6 yang diubah atau dicentang oleh bagian ini.

- **Kerjakan setelah MW-155a dan MW-155b:** MW-61 → MW-62 → MW-63d (status,
  badge, banner, ikon) → MW-73 → MW-65 → MW-68 → MW-121. MW-91 sudah selesai.
- **Tunda:** MW-63a–c sampai ada cacat tema gelap terkait. Gabungkan aturan
  MW-64 per area ketika area itu disentuh. Status tombol ada di entri MW-75.
- **Usul dibuang:** MW-66, MW-67, MW-69, MW-71, MW-74, MW-80, MW-82. Tidak ada
  cacat yang terlihat pengguna yang ditelusuri ke sana, dan MW-71/MW-80 berisiko
  konflik atau menggeser piksel yang dijaga tes. Daftar buang ini usul peninjau
  kode saja; tiga peninjau lain mengusulkan menunda atau membiarkannya
  opsional, bukan membuang.
- **Menunggu pemilik:** pilihan tampilan modal HP di MW-81. MW-70 sudah
  selesai. **Keputusan agen:** pilihan font MW-72 saat dijadwalkan.
  MW-76 selesai.

### F8. Dipertimbangkan, tidak diusulkan

- **Dompet cash, rincian tarik tunai, bagi tagihan:** keputusan pemilik "cash
  tidak dibukukan" tetap; dua catatan manual sudah cukup untuk bagi tagihan.
- **Tag:** kolom catatan dan pencarian sudah menutup kebutuhannya.
- **Pengingat terjadwal / notifikasi:** tidak mungkin tanpa server; MW-129c
  adalah pengganti lokalnya.
- **Salinan cermin di IndexedDB/OPFS sebagai pelindung penghapusan:** berada di
  wadah origin yang sama dan ikut terhapus; hanya layak sebagai penyimpanan
  utama (MW-109b).
- **Mengecilkan bundle:** JS 773,9 kB dan CSS 117,0 kB dari satu file 893 kB;
  build satu file tidak bisa memuat malas, jadi tidak ada potongan murah.
- **`isolate: false` di vitest** (hemat ±1,9 detik, berisiko state bocor
  antar-tes), **cache browser Playwright di CI** (24–57 detik dari job 9–13
  menit), **menulis ulang tes browser Python**: tidak sepadan.
- **Penjaga hitungan CSS di vitest** (gagal bila jumlah warna hex, aturan
  gelap, `!important`, atau selektor ganda naik): akan menggagalkan PR sah yang
  menambah satu warna.
- **Pemeriksaan `BUILD_INFO.json` situs terbit di `pages.yml`:** tidak akan
  menangkap insiden run #60, karena job-nya ikut dilewati saat job verifikasi
  dibatalkan.
- **Prettier seluruh repo** (satu PR format besar) dan **ESLint dengan aturan
  react-hooks** (jumlah temuannya belum dihitung): tidak sekarang; MW-144c
  merapikan baris panjang secara manual. `noUncheckedIndexedAccess` (821 galat)
  dan `exactOptionalPropertyTypes` (52 galat) juga tidak sekarang.
- **Ditunda sampai ada kebutuhan nyata:** utang/piutang (tanyakan dulu ke
  pemilik cara mencatatnya, lihat MW-92), target tabungan, laporan bulanan yang
  bisa dicetak (menunggu MW-131).

### Keputusan yang perlu diambil

Kolom **Siapa**: *agen* berarti agen boleh memilih sendiri karena pilihannya
mudah dibatalkan, lalu mencatat pilihan dan alasannya di entri itu; *pemilik*
berarti menunggu jawaban pemilik, sesuai batas di `AGENTS.md` ("Wewenang
agen"). Baris MW-105b adalah uji di perangkat pemilik, bukan keputusan, dan
tidak menahan MW-105a. Baris MW-107 pertanyaan sampingan dan tidak menahan
MW-107. Tindakan pemilik lain ada di F2.

| MW | Siapa | Pertanyaan |
|---|---|---|
| MW-70 | pemilik | Diputuskan: dikerjakan 2 Desember 2026 atas permintaan pemilik agar butir yang menunggu dirinya langsung dikerjakan. |
| MW-72 | agen | Muat Inter lokal atau rapikan berat font sistem? |
| MW-81 | pemilik | Pakai lembar bawah untuk modal HP atau pertahankan tata letak sekarang? |
| MW-92 | agen | Diputuskan 2 Des 2026: berlaku untuk petunjuk form manual. Pembaca Ziraat belum diubah (MW tersendiri). |
| MW-99 | agen | Diputuskan: tawarkan cadangan di ringkasan setiap impor yang berhasil. |
| MW-100d | pemilik | Mau cadangan otomatis ke satu file di desktop (hanya Chromium)? |
| MW-105b | pemilik | Perangkat dan browser mana yang dipakai, dan apakah **Cadangkan semuanya** menghasilkan file di sana? (uji oleh pemilik) |
| MW-105d | agen | Mau "Uji file cadangan" (mengubah batasan MW-06)? |
| MW-107 | pemilik | Opsional: pindahkan Uangku ke origin sendiri? (tidak diperlukan untuk CSP) |
| MW-108 | pemilik | Mau cadangan berfrasa sandi? |
| MW-109 | pemilik | Tetap `localStorage` dengan meter, atau pindah/kompres sekarang? |
| MW-111 | agen | 111a mengukur biaya encode 5.000 baris di kontainer 4 CPU. Target simpan di HP menunggu pengukuran perangkat. |
| MW-114 | agen | Diputuskan 2 Des 2026: ya. 114a menambah service worker dengan saklar publik mati; 114b (selesai 2 Des 2026) menyalakannya bersama tes browsernya. 114c (kalimat Privasi dan README) belum. |
| MW-116b | agen | Diputuskan 2 Des 2026: ya. Kunci tersendiri `uangku:balance-checks:v1`, dibuat saat cek saldo pertama yang cocok, di luar buku dan cadangan. |
| MW-117b | agen | Diputuskan: arah isian dapat dibalik dan selisih lebih dari 100 kali diberi peringatan. |
| MW-120c | pemilik | Boleh menerapkan ulang entri baru otomatis saat konflik dua tab? |
| MW-124c | agen | Diputuskan: pemilih bulan berpanah dipertahankan dengan label “Periode transaksi”. Pilihan bulan tertentu dan seluruh catatan ada di satu tempat. |
| MW-130d | pemilik | Batas bulanan keseluruhan atau sisa anggaran dibawa? |
| MW-132b | pemilik | Boleh ada perkiraan total lintas mata uang dengan kurs acuan? |
| MW-133 | pemilik | Mau rutin bulanan dengan kelemahan yang disebut? |
| MW-134 | pemilik | Mencatat di dua perangkat? Mau penggabungan catatan manual? |
| MW-135 | pemilik | Setujui mode impor tanpa saldo, dan kirim contoh file? |
| MW-139 | pemilik | Ubah `AGENTS.md` supaya perubahan dokumen saja boleh melewati tes browser? Terima deploy setelah gate Chromium-saja di `main`, atau pertahankan gate penuh ±13 menit? |
| MW-142c | agen | Cara menjalankan tes browser di sesi agen? |
| F7 | agen | Urutan CSS mengikuti F7. Simpan entri yang diusulkan dibuang sebagai riwayat. |

## G. Alur kerja (18 November 2026)

- [x] **MW-145 — Agen me-merge sendiri dan melapor**
  Keputusan pemilik (18 November 2026): pemilik tidak punya waktu menunggui PR,
  jadi agen me-merge PR-nya sendiri setelah CI hijau dan melapor; pemilik
  meninjau dari laporan. Entri **butuh keputusan** yang mudah dibatalkan boleh
  diputuskan agen. Batas wewenang (apa yang tetap menunggu pemilik) adalah
  tafsiran agen atas keputusan itu dan bisa diubah pemilik.
  *File:* `AGENTS.md` (bagian Rilis dan bagian baru "Wewenang agen"),
  `LOCAL_WORKFLOW.md`, `MICRO_TASKS.md` (keputusan, cara pakai, template prompt,
  aturan dan tabel keputusan bagian F).

- [x] **MW-146 — Tes dua tab membaca hasil dari kedua tab** (ditambahkan 19 November 2026)
  Pada PR #65 job Firefox gagal sekali di `two-tabs-sync-and-concurrent`
  (`tests/recovery_browser.py`), sedangkan Chromium dan WebKit lulus dan isi PR
  itu tidak menyentuh penyimpanan. Tes membaca catatan tersimpan lewat tab A
  saja, lalu menganggap tab yang catatannya belum terlihat di sana sebagai tab
  yang kalah dan menuntut status "konflik". Di Firefox pandangan satu tab atas
  `localStorage` bisa tertinggal dari tulisan tab lain, jadi tab yang berhasil
  menyimpan bisa dituduh kalah. Di log, status tab yang dituduh adalah
  "Tersimpan di browser".
  *Perbaikan:* pemenang dibaca dari tiap tab sendiri (form tertutup hanya
  sesudah simpan berhasil), lalu kedua tab ditunggu sampai memuat persis
  catatan dari simpanan yang berhasil; tab yang kalah harus menampilkan
  "konflik" dengan form tetap terbuka. Kode aplikasi tidak diubah.
  *Tes:* `npm test` 71 file / 1.862 tes dan `npm run build` lulus. Chromium
  lokal: `recovery_browser.py` 16/16, lalu kasus itu sendiri 5/5
  berturut-turut.
  *Belum terbukti:* penyebabnya disimpulkan dari log, tidak direproduksi
  (Firefox tidak terpasang lokal); Firefox dan WebKit hanya lewat CI.
  *File:* `tests/recovery_browser.py`.

## H. Ide dari GitHub (25 November 2026)

Dipilih pemilik pada 25 November 2026 dari penelusuran GitHub bersama Claude
(sesi chat); belum ada yang dikerjakan. Sumber utamanya Actual Budget
(`actualbudget/actual`, lisensi MIT): yang diambil idenya, bukan kodenya. Bila
ada kode yang disalin, cantumkan kredit dan lisensinya di file itu. Nomor
mengikuti urutan pilihan pemilik; urutan kerja yang diusulkan ada di bagian
paling bawah file ini.

**Aturan bagian ini:** sama dengan bagian F. Satu MW per PR, sub-huruf juga PR
terpisah kecuali entrinya menyebut lain, dan kotak induk dicentang setelah
semua sub-hurufnya selesai atau dibatalkan. Tidak ada MW di sini yang membuat
aplikasi meminta jaringan, dan tidak ada yang mengisi kategori, membuat
catatan, atau mengubah data tanpa pilihan pengguna. Tes memakai data sintetis.

- [x] **MW-147 — Kategori yang belajar dari riwayat**
  Sebelum MW-147, "Isi kategori otomatis" hanya memakai aturan kata kunci
  dan pola bank. Kategori yang dulu dipilih untuk merchant yang sama sudah
  tersimpan di riwayat. Actual membuat aturan kategori dari kebiasaan pengguna:
  `getProbableCategory` di
  `packages/loot-core/src/server/transactions/transaction-rules.ts` melihat 5
  transaksi terakhir dari penerima yang sama dalam ±180 hari dan memakai
  kategori yang muncul minimal 3 kali. Di Uangku hasilnya hanya **saran**,
  tidak pernah terisi sendiri, karena nama merchant saja bukan bukti.
  *Pengecualian (keputusan pemilik 15 Desember 2026, MW-177d):* saat file
  mutasi dibaca, riwayat yang sangat kuat (5 dari 5 transaksi terakhir sama)
  mengisi kategori pratinjau; tetap bisa diubah sebelum Simpan. Dialog “Isi
  kategori otomatis” tidak berubah.
  - [x] **a.** (S) `src/lib/merchantKey.ts` + tes: kunci merchant dari keterangan
    bank (lewat `normalizeBankDescription`) tanpa bagian yang berubah tiap
    transaksi: nomor referensi (`#F-0000000001`), nomor kartu tersamar
    (`•••• 0000`), angka panjang, tanggal, dan jam. Dua transaksi sintetis dari
    merchant yang sama (Jago dan Ziraat) menghasilkan kunci yang sama;
    merchant yang berbeda tidak.
    *Selesai:* kunci perbandingan memakai nama toko pada POS Jago atau
    kolom İŞYERİ Ziraat. Untuk GoFood lewat GoPay, nama di rincian pembayaran
    membedakan warung meski perantaranya sama. Keterangan bank asli tetap utuh.
    *Tes:* modul belum tersedia pada uji awal. Sesudah implementasi 4 kasus
    sintetis lulus, berikut 2.013 tes unit di 80 berkas dan build produksi.
    *Belum terbukti:* pola penamaan lain dari bank dan riwayat pengguna nyata.
  - [x] **b.** (S–M) `src/lib/categoryLearning.ts` + tes: untuk catatan belum
    dikategorikan yang tidak cocok dengan aturan, ambil paling banyak 5 catatan
    terbaru (180 hari) berkunci merchant sama, berjenis pemasukan atau
    pengeluaran terkonfirmasi, dan sudah berkategori. Bila satu kategori muncul
    ≥3 kali, jadikan saran beserta alasannya, mis. "3 dari 5 transaksi terakhir
    'warung contoh' = Makan & minum". Pengecualiannya sama dengan
    `entryCategorySuggestions` (transfer, penyesuaian, dompet cash, catatan
    arsip).
    *Selesai:* bila aturan dan konfirmasi bank tidak cocok, pratinjau mencari
    merchant di riwayat yang memenuhi syarat. Jendela berakhir pada tanggal
    catatan, termasuk hari itu dan hari ke-180 sebelumnya. Kategori tujuan
    harus masih tersedia. Kunci merchant, alasan dan jenis `suggestions`
    hanya ada di hasil pratinjau.
    *Tes:* sebelum perubahan, 2 dari 5 kasus baru gagal karena saran kosong.
    Setelahnya 5/5 lulus, seluruh 2.018 tes unit di 81 berkas dan build lulus.
    Pada pengukuran lokal sintetis, indeks satu merchant dengan 50.000 entri
    terbentuk dalam 402 ms, dan 1.000 pencarian selesai dalam 9 ms.
    *Belum terbukti:* waktu pratinjau lengkap pada HP. Label dan pemilihan
    saran oleh pengguna diuji pada MW-147c.
  - [x] **c.** (M) Saran itu tampil di "Isi kategori otomatis" berlabel "Saran dari
    riwayat"; pilihan bawaannya tetap "Lewati", sama seperti saran aturan. Tes
    browser di `tests/category_browser.py` atau `tests/bank_auto_browser.py`.
    *Selesai:* dialog menampilkan sumber saran dan frekuensi kategori pada
    merchant tersebut (`src/components/CategoryAutomation.tsx:61`).
    *Tes:* kasus `merchant-history-suggestions` di `tests/category_browser.py`
    awalnya gagal karena label belum ada. Pada build produksi sesudah perbaikan,
    dua kasus Chromium lulus (saran riwayat dan aturan). Membuka, memilih
    tanpa menerapkan, dan membatalkan menjaga isi penyimpanan identik; setelah
    Terapkan hanya kategori yang dipilih berubah. 2.018 tes unit di 81 berkas
    dan build produksi lulus.
    *Belum terbukti:* pembaca layar serta perangkat fisik.
  - [x] **d.** (S–M) Tombol "Jadikan aturan" pada saran: menambah aturan kata kunci
    biasa bermode saran lewat jalur simpan yang dipakai Kelola kategori
    (`src/components/CategoryManager.tsx`), jadi format pengaturan tidak
    berubah. Mengubahnya ke otomatis tetap pilihan pengguna.
    *Selesai:* kata kunci yang dapat disunting harus cocok dengan keterangan
    transaksi pada pencocok literal. Untuk `GO-FOODWarung Contoh, Malang`,
    frasa awalnya `foodwarung contoh malang`. Tombol menyimpan lewat
    `useCategorySettings.save` dengan token pengaturan saat pratinjau dibuka.
    Pilihan transaksi tetap tersedia setelah aturan saran disimpan.
    *Tes:* sebelum perubahan, kasus produksi gagal menemukan "Jadikan aturan".
    Sesudahnya 7 kasus Chromium baru dan 2 kasus lama (saran riwayat dan
    konflik Kelola kategori) lulus. Pengujian mencakup frasa Jago, pilihan
    awal Lewati, fokus, duplikat, 200 aturan, kuota, dua tab, pemulihan
    dengan token kategori tetap, serta pengaturan rusak/versi baru. Byte
    transaksi dan preferensi identik. 2.048 tes unit di 85 berkas dan build
    produksi lulus.
    *Belum terbukti:* browser selain Chromium dan ragam keterangan bank lain.

- [x] **MW-148 — Ekspor diagram aliran uang ke SankeyMATIC**
  Ringkasan sudah menyebut pemasukan, pengeluaran berkategori, dan selisih
  (MW-128), tetapi tanpa gambar aliran. SankeyMATIC (`nowthis/sankeymatic`,
  lisensi ISC) menggambar diagram Sankey dari teks satu aliran per baris,
  berformat `Sumber [Angka] Tujuan`, dan memprosesnya di browser pengguna.
  Uangku cukup menyusun teksnya; pengguna menempelkannya sendiri di
  sankeymatic.com/build, jadi aplikasi tetap tanpa permintaan jaringan.
  - [x] **a.** (S) `src/lib/sankeyText.ts` + tes, dari `buildCashflowReport`
    (`src/lib/cashflowReport.ts`) untuk satu mata uang dan satu bulan. Baris
    `Pemasukan [incomeTotal] Kas bulan ini`, lalu satu baris
    `Kas bulan ini [nominal] <kategori>` per isi `categoryTotals`. Bila
    pengeluaran lebih besar, tambah `Dari saldo [kekurangan] Kas bulan ini`;
    bila ada sisa, `Kas bulan ini [sisa] Sisa`. Angka dalam satuan mayor dengan
    titik desimal sesuai digit mata uang, tanpa pemisah ribuan. Nama node
    dibersihkan dari `[` dan `]`, juga dari awalan `:` dan `//` yang berarti
    khusus di SankeyMATIC. Kategori bernilai ≤ 0 dilewati dan disebut di baris
    komentar. Baris pertama: `// Uangku · <bulan> · <mata uang>`.
    *Selesai:* nominal diekspor dalam digit mayor sesuai katalog. Hanya arus
    positif dihitung pada simpul pusat. Nama kategori tetap terpisah setelah
    karakter khusus dibersihkan, termasuk jika menyerupai nama simpul pusat.
    *Tes:* uji awal gagal karena modul belum ada. Setelah penyesuaian harapan
    tes untuk IDR (2 digit menurut katalog), sembilan kasus lulus, begitu juga
    2.048 tes unit di 85 berkas dan build produksi. Keluaran fungsi untuk
    Oktober 2026 ditampilkan di SankeyMATIC upstream `a6d8053e` yang dijalankan
    lokal di browser: 5 simpul, 4 arus, masuk dan keluar Kas bulan ini
    masing-masing USD 1.234,56 tanpa selisih.
    *Belum terbukti:* tampilan pada situs publik sankeymatic.com/build;
    akses HTTPS dari lingkungan pengujian mendapat 403 dari proxy.
  - [x] **b.** (S) Tombol "Salin untuk SankeyMATIC" di Ringkasan
    (`src/components/CashflowOverview.tsx`) dengan pratinjau teks yang bisa
    dipilih (cadangan bila clipboard ditolak) dan tautan ke
    sankeymatic.com/build di tab baru. Tes browser memeriksa isi pratinjau,
    bukan clipboard.
    *Selesai:* tombol menyalin laporan bulan, mata uang, dan cakupan dompet
    terpilih. Dialog menampilkan teks yang bisa dipilih saat clipboard
    ditolak, serta tautan yang dibuka pengguna sendiri di tab baru.
    *Tes:* sebelum perubahan, Chromium gagal menemukan tombol. Sesudahnya
    kasus `sankey-copy-monthly-scope` lulus: pratinjau TRY dan USD sesuai
    cakupan, teks terpilih bisa disalin manual, dan tidak ada permintaan
    ke SankeyMATIC saat ekspor. Lima pembandingan catatan identik. Seluruh
    2.048 tes unit di 85 berkas dan build produksi lulus.
    *Belum terbukti:* clipboard perangkat pengguna. Tes browser mensimulasikan
    penolakan dan keberhasilan. Verifikasi diagram lokal dan batas akses
    situs publik dicatat di MW-148a.
  *Selesai kalau:* teks contoh menghasilkan diagram seimbang di SankeyMATIC
  (masuk sama dengan keluar di node tengah); pengecekan manualnya dicatat di
  laporan.

- [x] **MW-149 — Kalender pengeluaran ala grafik kontribusi GitHub**
  Belum ada tampilan per hari; MW-131 merencanakan tren per bulan. Kotak 7 hari
  × 53 minggu yang makin gelap saat makin boros memperlihatkan pola yang tidak
  kelihatan di total bulanan, seperti akhir pekan atau awal bulan.
  - [x] **a.** (S–M) `src/lib/spendingCalendar.ts` + tes: per mata uang, total
    pengeluaran terkonfirmasi per hari (termasuk biaya, tanpa pindah uang antar
    dompet dan tanpa baris "Perlu dicek") untuk 53 minggu sampai `deviceDay()`
    (`src/lib/today.ts`), plus tingkat 0–4 dari kuartil hari yang ada
    pengeluarannya.
    *Selesai:* pustaka memakai definisi pengeluaran yang sama dengan laporan
    arus rekening. Biaya transfer mengikuti tanggal debit. Posting tanpa
    tanggal tidak dimasukkan ke hari mana pun. Kalender menghasilkan 371 hari
    sampai tanggal acuan, dengan ID transaksi untuk rincian harian. Fungsi
    `dailySpending` juga menerima rentang rekap sendiri.
    *Keputusan agen:* gunakan kuartil nearest-rank pada total positif. Nilai
    yang sama selalu mendapat tingkat yang sama, dan hari tanpa belanja
    mendapat tingkat 0.
    *Tes:* uji awal gagal memuat pustaka yang belum ada. Sesudahnya keenam
    kasus baru lulus, termasuk biaya, mata uang, tanggal, tahun kabisat,
    seri dan overflow. Seluruh 2.024 tes unit di 82 berkas serta build lulus.
    *Belum terbukti:* tampilan dan navigasi kalender menyusul di MW-149b/c.
  - [x] **b.** (M) Panel lipat "Kalender pengeluaran" di Ringkasan: grid CSS tanpa
    pustaka, dihitung hanya saat panel dibuka (seperti MW-131b), warna lewat
    token tema terang dan gelap, dan `aria-label` per kotak, mis.
    "12 Nov 2026: Rp45.000". Di layar 390px tampil 26 minggu terakhir atau
    bisa digeser. Tap kotak membuka daftar transaksi hari itu di panel kecil
    dengan tautan ke bulan tersebut di Transaksi; `HistoryQuery` tidak diubah.
    *Selesai:* panel menghitung pengeluaran semua rekening dalam mata uang
    terpilih ketika dibuka. Kalender bergulir ke minggu terbaru, dengan satu
    titik Tab, tombol panah untuk pindah hari atau minggu, dan rincian
    transaksi serta biaya menurut tanggal posting. Di HP kotak berukuran
    44 piksel dan gulir mendatar berada di dalam panel.
    *Tes:* pada build awal Chromium gagal menemukan panel. Sesudah perbaikan
    kasus `spending-calendar-day-history` lulus: 371 kotak saat dibuka,
    belanja dan biaya transfer di tanggal debit yang sama, serta Transaksi
    terbuka pada bulan tersebut. Dua pemeriksaan byte catatan identik.
    Seluruh 2.048 tes unit di 85 berkas dan build produksi lulus.
    *Belum terbukti:* matriks tema dan layar menyusul pada MW-149c.
  - [x] **c.** (S) Tes browser 1440 dan 390, terang dan gelap.
    *Selesai:* empat kasus `spending-calendar-controls` memeriksa urutan hari,
    lima tingkat warna, satu titik Tab, panah, Home/End, Enter, rincian
    transaksi, dan bulan tujuan. Pada 390 piksel Playwright mengetuk panel
    dan hari di browser sentuh emulasi. Kotak minimal 44 × 44 piksel dan
    gulir mendatar tetap berada di dalam panel.
    *Tes:* pada build MW-148b kasus 390 terang gagal menemukan panel. Pada
    kandidat keempat kasus Chromium lulus tanpa galat halaman, dengan empat
    tangkapan dan 12 pembandingan byte catatan. Seluruh 2.048 tes unit di
    85 berkas serta build produksi lulus.
    Pada PR #123 (Periksa 46047211400), keempat kasus Firefox gagal setelah
    Tab dari judul panel. Wadah gulir kini memakai `tabIndex={-1}` sehingga
    hari aktif menjadi titik Tab kalender. Uji keyboard tetap memeriksa satu
    tekanan Tab. Sesudah perbaikan, 2.048 tes unit di 85 berkas, build produksi
    dan lima kasus Chromium kalender lulus.
    *Belum terbukti:* HP fisik, Firefox/WebKit lokal dan pembaca layar manual.

- [x] **MW-150 — Tes properti dengan fast-check**
  Tes unit sekarang memakai contoh yang dipilih tangan. fast-check
  (`dubzzz/fast-check`, MIT) membuat ratusan input acak untuk satu aturan dan
  memperkecil input yang gagal sampai contoh terkecil; `@fast-check/vitest`
  mendukung Vitest 5. Hanya masuk `devDependencies`, jadi `index.html` tidak
  berubah. Cocok untuk aturan "format v1 dan roundtrip" di `AGENTS.md`.
  - [x] **a.** (S) Pasang `fast-check` dan `@fast-check/vitest`. Properti pertama:
    `parseMoney(formatMoneyInput(x, c), c) === x` untuk nominal aman dan mata
    uang dengan 0, 2, 3, dan 4 digit pecahan (`src/lib/finance.ts`,
    `src/lib/moneyFormatting.ts`). Bila properti gagal, catat temuannya sebagai
    MW baru dulu; jangan mengubah kode aplikasi di MW ini.
    *Selesai:* `src/lib/moneyRoundtrip.property.test.ts` menguji nominal bertanda
    dari MIN_SAFE_INTEGER hingga MAX_SAFE_INTEGER pada JPY, TRY, KWD dan CLF.
    *Tes:* impor adapter gagal sebelum paket dipasang. Sesudahnya satu properti
    lulus 100 percobaan pada empat mata uang (400 round-trip), 2.049 tes unit
    di 86 berkas dan build produksi lulus.
    *Belum terbukti:* setiap kombinasi nominal dan mata uang.
  - [x] **b.** (S–M) Generator `SourceDocument` sintetis (khusus tes) dan properti
    `decodeSourceWire(encodeSourceWire(doc))` sama dengan `doc`
    (`src/lib/sourceCodec.ts`), termasuk kolom yang nilainya seragam lalu
    berbeda di satu baris (lihat MW-109).
    *Selesai:* setiap contoh berisi 2–12 mutasi sintetis, saldo berjalan, tautan
    entri dan satu rekening koran. Tes mencocokkan hasil dekode ketika catatan
    seragam dan setelah satu baris berbeda (`src/lib/sourceCodec.property.test.ts`).
    *Tes:* tes awal gagal tanpa generator. Salinan uji codec yang selalu
    menganggap catatan seragam ditolak pada percobaan pertama (seed
    `-999252448`). Codec asli lulus 100 percobaan × 2 round-trip,
    2.050 tes unit di 87 berkas dan build lulus.
    *Belum terbukti:* semua kombinasi jenis metadata dan batas ukuran.
  - [x] **c.** (S) Properti cadangan lengkap: `parseRestoreFile` atas hasil
    `serializeFullBackup` mengembalikan ledger, pengaturan kategori, anggaran,
    dan template yang sama (`src/lib/fullBackup.ts`).
    *Selesai:* `src/lib/fullBackup.property.test.ts` menggunakan generator
    sintetis MW-150b untuk ledger v1 dan ledger bertaut sumber. Aturan,
    anggaran dan template yang hadir ikut dicocokkan, termasuk bagian opsional
    yang tidak disertakan oleh serializer.
    *Tes:* salinan dekoder yang melewatkan template gagal pada percobaan pertama
    (seed `207488001`). Kode asli lulus 100 percobaan × 2 round-trip,
    2.051 tes unit di 88 berkas dan build produksi.
    *Belum terbukti:* semua susunan data yang dimungkinkan oleh format.
  Jumlah percobaan bawaan (100) dipertahankan supaya `npm test` tidak melambat;
  seed kegagalan ditulis di laporan.

- [x] **MW-151 — zizmor: pemeriksa keamanan workflow**
  Saat tinjauan awal `ci.yml` dan `pages.yml` merujuk 13 action lewat tag (mis.
  `actions/checkout@v6`), dan MW-140 berencana mempersempit izin serta mem-pin
  SHA. zizmor (`zizmorcore/zizmor`) memeriksa workflow GitHub Actions secara
  statis; audit `unpinned-uses` dan `excessive-permissions` miliknya sama
  dengan isi MW-140, dan ia juga memeriksa konfigurasi Dependabot (MW-141c).
  - [x] **a.** (S) Job ringan baru di `ci.yml` yang menjalankan zizmor (versi
    dipin) dalam mode offline pada `.github/`, mula-mula hanya sebagai
    peringatan sampai MW-140 selesai. Temuan awal ditulis di laporan.
    *Selesai:* job **Peringatan keamanan workflow** memasang zizmor 1.33.1,
    memeriksa `.github/` dengan `--offline` dan menampilkan peringatan saat
    pemeriksaan menemukan masalah atau gagal berjalan (`ci.yml:253–272`).
    Kegagalan job tambahan ini diperbolehkan pada masa pelaporan.
    *Tes:* pemeriksaan struktur gagal sebelum job ditambahkan dan lulus
    sesudahnya. Pemindaian lokal menghasilkan 20 temuan: 14 `unpinned-uses`,
    2 `excessive-permissions`, 3 `artipacked`, 1 `self-repository`.
    Seluruh 2.051 tes unit dan build produksi lulus.
    *Belum terbukti:* anotasi GitHub pada PR dan publikasi diperiksa saat rilis.
  - [x] **b.** (S) Sesudah MW-140, jadikan pemblokir. Pengecualian yang disengaja
    ditulis di `zizmor.yml` beserta alasannya.
    *Selesai:* job **Keamanan workflow** di `ci.yml` tidak lagi memakai
    `continue-on-error`; zizmor 1.33.1 dijalankan dengan
    `--offline --config .github/zizmor.yml`, jadi temuan menggagalkan PR dan,
    karena `pages.yml` menjalankan seluruh `ci.yml` sebagai gerbang, juga
    menahan publikasi. Tiga temuan `artipacked` dibereskan dengan
    `persist-credentials: false` pada checkout job build, job browser, dan job
    "Siapkan situs" di `pages.yml` (tidak ada langkah yang memakai git ke GitHub;
    `git rev-parse` di `vite.config.ts` tetap jalan tanpa token).
    *Keputusan agen:* temuan `self-repository` (saran mengganti
    `./.github/workflows/ci.yml` dengan awalan `$/`) dikecualikan untuk
    `pages.yml` di `.github/zizmor.yml` dengan alasan tertulis: tingkatnya hanya
    "help", sintaks `./` didokumentasikan GitHub, dan `pages.yml` hanya jalan
    sesudah merge sehingga mengubah pemanggilan gerbang publikasi tidak bisa
    dibuktikan di PR. Konfigurasi ditaruh di `.github/` dan dipanggil eksplisit
    lewat `--config` supaya tidak diam-diam tidak terbaca. Tiga temuan persona
    pedantic (2 `template-injection` tingkat help, 1
    `undocumented-permissions`) di luar persona bawaan dan tidak diubah.
    *Tes:* empat tes baru di `src/lib/ciWorkflow.test.ts` (job tanpa
    `continue-on-error`, kelima checkout memakai `persist-credentials: false`,
    publikasi tetap di belakang `ci.yml`, setiap pengecualian punya "Alasan:")
    gagal 3 dari 4 sebelum perubahan dan lulus sesudahnya. zizmor 1.33.1 lokal:
    sebelum 4 temuan tampil (keluar 13), sesudah "No findings" (keluar 0);
    dengan `--no-config` temuan `self-repository` muncul lagi. Seluruh 2.561 tes
    unit (132 berkas) dan build produksi lulus.
    *Belum terbukti:* job ini lulus di run PR (dilihat di CI PR), publikasi
    sesudah merge berjalan dengan checkout tanpa token, dan apakah ruleset
    `main` mewajibkan pemeriksaan bernama "Keamanan workflow" (pengaturan
    repo, bukan file).

- [x] **MW-152 — knip: file, export, dan dependensi yang tidak terpakai**
  MW-141b menyalakan `noUnusedLocals` dan `noUnusedParameters`, yang hanya
  melihat isi satu file. knip (`webpro-nl/knip`, ISC) mencari file, export, dan
  dependensi yang tidak dipakai di seluruh proyek, dengan plugin untuk Vite dan
  Vitest; Actual juga memakainya (`knip.jsonc` di akar repo mereka).
  - [x] **a.** (S) Pasang `knip` (devDependency) dengan `knip.json` (entri
    `src/main.tsx` dan `vite.config.ts`), jalankan sekali, lalu tulis temuannya
    di laporan tanpa mengubah kode.
    *Selesai:* `npm run knip` menjalankan knip 6.48.0 secara lokal.
    *Tes:* sebelum pemasangan perintah tersebut belum ada. Laporan pertama
    menemukan 35 export nilai dan 21 export tipe yang belum punya pemakai,
    serta 2 pasang export ganda (`walletBalanceAt`/`actualWalletBalance`
    dan `Modal`/default). Tidak ada temuan file atau dependensi tak terpakai.
    Knip keluar 1 karena temuan. Seluruh 2.051 tes unit (88 berkas) dan build
    produksi lulus.
    *Belum terbukti:* keamanan menghapus tiap export. Periksa pemanggil dan
    kegunaan API satu per satu di MW-152b.
  - [x] **b.** (S per kelompok) Rapikan export dan dependensi yang mati, satu
    kelompok per PR. — **butuh keputusan** pemilik untuk file yang mau dihapus
    (`AGENTS.md`: penghapusan file menunggu pemilik); daftarnya dilaporkan dulu.
    *Kelompok 1 selesai:* 15 export nilai yang hanya dipakai di berkasnya
    sendiri kini tidak diekspor lagi. Kodenya tetap ada dan perilakunya sama.
    Daftarnya: `unreadableBudgets`, `PERSISTENCE_LABELS`, `unreadableTemplates`,
    `OTHER_PERSON`, `BACKUP_REMINDER_DAYS`, `PERSISTENCE_BYTES`,
    `REFERENCE_RATES_LIMIT`, `chronologicalSourceRows`, `SOURCE_TABLE_LIMIT`,
    `SOURCE_STATEMENT_LIMIT`, `SOURCE_STATEMENT_ROWS`, `sourceError`,
    `validateSourceMetadata`, `validateTemplate`, `statementReach`.
    *Keputusan agen:* keputusan pemilik 2 Desember 2026 meminta MW dikerjakan
    tanpa menunggu. Kelompok pertama dipilih yang paling aman dan mudah
    dibatalkan: hanya kata `export` yang dihapus, tidak ada file, fungsi, atau
    pembaca format lama yang dihapus. Sebelumnya tiap nama dicari di `src`,
    `tests`, `scripts`, dan `tools`; tidak ada pemakai di luar berkasnya,
    termasuk tes. Fungsi yang tidak dipakai sama sekali (`statementFacts` dan
    lima fungsi posting di `transferPostings.ts`), re-export ganda di
    `finance.ts`, `categorization.ts`, dan `bankAutoMappings.ts`, `BASE_CLAIM_MS`,
    serta 25 export tipe ditinggal untuk kelompok berikutnya.
    *Tes:* `src/lib/deadExports.test.ts` gagal 15 dari 15 sebelum perubahan dan
    lulus sesudahnya. Seluruh 2.446 tes unit (125 berkas) dan build produksi
    lulus. Laporan knip turun dari 37 menjadi 22 export nilai tak terpakai.
    *Belum terbukti:* tes browser di CI. Kelompok sisanya belum dikerjakan,
    jadi butir ini belum dicentang.
    *Kelompok sisa selesai:* knip tidak lagi melaporkan export nilai atau tipe
    yang mati. 22 tipe yang hanya dipakai di berkasnya kini tidak diekspor;
    isinya tetap sama. Re-export yang tidak dipakai dihapus dari
    `bankAutoMappings.ts` (3 aturan bank), `categorization.ts` (3 aturan
    bawaan), `finance.ts` (8 nama katalog mata uang; `currencyInfo` tetap),
    dan `persistence.ts` (`BASE_CLAIM_MS`). Asal nama itu tetap mengekspornya.
    Kode yang tidak dipakai di mana pun ikut dihapus: `statementFacts`, enam
    fungsi di `transferPostings.ts` (`entryPostingDates`,
    `entryMatchesPostingMonth`, `entrySortPostingDate`, `entryHasFuturePosting`,
    `entryHasUndatedPosting`, `transferPostingStatus`) beserta pembantu
    `scoped`, tipe `TransferPostingStatus` dan `WalletScope`, serta alias tipe
    `AppState`/`FinanceState`.
    *Keputusan agen:* sesuai keputusan pemilik 2 Desember 2026, semua kelompok
    sisa dikerjakan dalam satu PR. Tidak ada file yang dihapus, dan pembaca
    format lama tidak disentuh. Setiap nama dicari di `src`, `tests`,
    `scripts`, dan `tools/uangku-mcp` (yang mengimpor `src/lib`); tidak ada
    pemakai, termasuk tes. `tsc` untuk aplikasi dan `tools/uangku-mcp` lulus.
    Tiga hal sengaja dipertahankan. `indexedDbLedgerCopyStore` baru masuk
    lewat MW-109b dan akan dipakai MW-109b2, jadi diberi tag `@public` agar
    knip melewatinya. `Modal` bernama dan default sama-sama dipakai komponen.
    Alias `actualWalletBalance` dipakai `sourceIntegrityRegression.test.ts`.
    knip masih menampilkan dua pasang export ganda itu, tetapi keduanya tidak
    mati.
    *Tes:* `src/lib/deadExports.test.ts` bertambah 48 kasus. Pada kode sebelum
    perubahan ke-48 kasus itu gagal; sesudahnya 63 kasus lulus. Seluruh 2.525
    tes unit (129 berkas), 29 tes `tools/uangku-mcp`, dan build produksi lulus.
    `npx knip` tidak lagi melaporkan export nilai atau tipe yang mati, tetapi
    masih keluar dengan kode 1 karena dua export ganda di atas. MW-152c perlu
    menanganinya (atau mengecualikannya di `knip.json`) sebelum knip dijadikan
    pemblokir.
    *Belum terbukti:* tes browser di CI.
  - [x] **c.** (S) `npm run knip` di CI sebagai pemblokir sesudah bersih.
    *Selesai:* job "Tes dan build" di `ci.yml` menjalankan `npm run knip`
    sesudah tes unit dan sebelum build. Temuan apa pun menggagalkan job itu,
    jadi juga menahan publikasi karena `pages.yml` menjalankan seluruh
    `ci.yml` sebagai gerbang. Tidak ada job, checkout, atau izin baru. Dua
    export ganda dibereskan di kode, bukan dikecualikan: `Modal` kini hanya
    diekspor sebagai default (dua komponen yang mengimpor `{ Modal }` diganti
    ke impor default), dan alias `actualWalletBalance` dihapus;
    `sourceIntegrityRegression.test.ts` kini memanggil `walletBalanceAt`
    yang sama persis. `knip.json` dirampingkan sesuai configuration hints
    knip menjadi `{"project": ["src/**/*.{ts,tsx}"]}`: entri `src/main.tsx`
    dan `vite.config.ts` sudah ditemukan plugin Vite.
    *Keputusan agen:* membereskan export ganda dipilih daripada mematikan
    aturan `duplicates`, supaya aturan itu tetap menjaga kode baru. Tidak ada
    perilaku, format data, atau penyimpanan yang berubah. Langkah knip
    ditaruh di job yang sudah ada (bukan job baru) supaya tidak menambah
    checkout dan waktu pasang dependensi.
    *Tes:* `src/lib/deadExports.test.ts` (2 kasus) dan
    `src/lib/ciWorkflow.test.ts` (3 kasus: langkah knip ada sebelum build
    tanpa `continue-on-error`, skrip `knip` tanpa flag yang menyembunyikan
    temuan, isi `knip.json`) gagal 4 dari 5 sebelum perubahan dan lulus
    sesudahnya. `npx knip` keluar 0 tanpa temuan dan tanpa hints. Uji balik:
    file baru tak terpakai di `src/lib` dan export baru tak terpakai di
    `finance.ts` masing-masing membuat knip keluar 1. Seluruh 2.566 tes unit
    (132 berkas), build produksi, dan zizmor 1.33.1 (`--offline`, tanpa
    temuan) lulus.
    *Belum terbukti:* langkah knip berjalan dan lulus di run CI PR (dilihat
    di run PR), dan di gerbang publikasi sesudah merge.

- [x] **MW-153 — Mode privasi (tombol mata)**
  Sebelum MW-153, nominal selalu terlihat, termasuk saat aplikasi dibuka di
  tempat umum atau layarnya dibagikan. Actual punya filter privasi yang hanya mengubah tampilan
  (data dan ekspor tetap); sejak 2024 mereka memakai font yang tidak terbaca,
  bukan blur. Di Uangku hampir semua nominal tampil lewat `formatMoney`
  (`src/lib/finance.ts:165`, 51 pemanggilan di `src/components` dan 12 di
  `src/App.tsx` pada awal MW-153). Penyamaran berlaku pada tampilan.
  - [x] **a.** (S) Preferensi privasi per browser.
    *Selesai.* Pemilik menyetujui kunci `uangku:privacy:v1` pada 28 November
    2026. `src/lib/privacyMode.ts` membaca pilihan secara sinkron dan menyimpan
    `on` atau `off` pada kunci itu. Rekap membaca nilai sejak render pertama.
    Nominal tampil jika kunci belum ada atau bernilai `off`, `false`, atau `0`. Nilai lain dan kegagalan membaca penyimpanan menyamarkannya.
    Pembacaan ulang mengikuti perubahan di tab sendiri dan tab lain, termasuk
    penghapusan kunci. Penulisan yang ditolak mengembalikan status gagal.
    *Tes.* Sebelum notifikasi tab sendiri terpasang, Rekap yang terbuka masih
    menyamarkan nominal sesudah pilihan berubah menjadi `off`. Tes pustaka
    untuk pemberitahuan itu juga gagal. Sesudah perbaikan, 2.072 tes unit
    termasuk 13 tes pustaka dan build produksi lulus. Di Chromium, 3 skenario
    memastikan penyamaran sejak tampilan pertama serta penyegaran lintas tab.
    Pada lebar 390 dan 1.440 px, 4 unduhan CSV dan 4 cadangan JSON sama persis
    per jenis berkas ketika pilihan aktif dan nonaktif. Enam belas perbandingan
    byte ledger lulus. Pada profil kosong, ledger tetap absen sesudah clear.
    *Belum terbukti.* Pengujian perangkat fisik. Tombol mata dan cakupan
    penyamaran halaman tercatat pada MW-153b.
  - [x] **b.** (S–M) Tombol mata dan penyamaran nominal.
    *Selesai.* Tombol Mode privasi berada di sebelah tema (`src/App.tsx:1005`).
    Sejak render pertama, nominal ditampilkan sebagai kode mata uang dan
    `•••••`, juga pada label aksesibel dan tooltip. Ketuk satu nominal untuk
    mengintip hingga 3,5 detik, atau tahan hingga dilepas. Enter dan Spasi
    juga dapat mengintip. Membuka nominal lain menutup intipan sebelumnya
    (`src/components/PrivacyAmounts.tsx:79`). Jika penyimpanan menolak pilihan,
    nominal tetap disamarkan pada tab itu dan pengguna diberi tahu.
    *Keputusan agen.* Samarkan nominal, biaya, kurs hasil hitungan, narasi
    transaksi baca-saja, dan rincian bank pada dialog transaksi, kategori,
    arsip serta impor. Sampel file impor, keterangan galat yang mengutip isi
    file, dan pratinjau teks Sankey juga dapat memuat nominal. Pratinjau
    Sankey untuk salin manual hanya terbuka atas tindakan pengguna. Tanggal,
    jumlah transaksi, nama dompet dan kategori tetap memberi konteks.
    Isian yang sedang diedit tetap memperlihatkan nilai supaya pengguna dapat
    memeriksanya. CSV, cadangan dan salinan Sankey memakai data asli.
    *Tes.* Pada build awal dengan preferensi aktif, pengamat DOM menangkap
    saldo sintetis pada render pertama dan tombol mata belum ada. Uji sentuh
    juga menemukan tombol terhalang CSS HP dan intipan kedua gagal pada saldo
    yang membungkus. Pengujian mencakup kedua tema pada 390 dan 1.440 px,
    perubahan lintas tab, penolakan penyimpanan, draf, serta identitas byte
    unduhan dan ledger. Pada CI pertama, empat kasus Rekap gagal di ketiga
    mesin saat pilihan sudah tersimpan sebelum dialog dibuka tanpa peristiwa
    perubahan di tab yang sama. Rekap kini membaca pilihan lagi ketika dibuka
    dan juga menghormati perlindungan sementara tab saat penyimpanan ditolak.
    Sebanyak 2.072 tes unit pada 89 berkas dan build lulus.
    *Belum terbukti.* Pembaca layar manual dan sentuhan pada perangkat fisik.
  - [x] **c.** (S) Uji mode privasi sesudah muat ulang.
    *Selesai.* Dua kasus di `tests/ux_browser.py:320` memakai tombol mata
    pada lebar 390 dan 1.440 px. Pengamat DOM mencatat saldo pertama setelah
    muat ulang. Tes memeriksa teks layar, nama aksesibel, dan tooltip pada
    Ringkasan, Transaksi, serta Dompet. Setelah mode dimatikan, ketiga halaman
    kembali menunjukkan nominal sintetis semula.
    *Tes.* Kedua kasus gagal pada build MW-153a saat tombol belum tersedia.
    Kebocoran yang disimulasikan hanya pada tooltip saldo Dompet juga membuat
    kedua kasus gagal. Pada build MW-153b keduanya lulus, termasuk 12
    perbandingan byte ledger. Fixture disiapkan satu kali per profil.
    *Batas mode privasi saat memakai tombol Kembali, 28 November 2026.* Pada
    build produksi lokal `cbe8587`, tab pertama membuka Rekap 2026 dengan
    nominal terlihat, lalu berpindah halaman. Tab kedua mengaktifkan mode
    privasi. Saat tab pertama kembali, Chromium 154.0.8037.57 memulihkan
    halaman Rekap dari cache riwayat (`pageshow.persisted`). Dalam 3 dari
    20 pemulihan, piksel nominal lama sempat tampil sebelum masker. Piksel
    diukur langsung dari layar virtual X11 pada area nominal dan cocok persis
    dengan gambar pembanding. Jarak dari akhir pembacaan sampel angka pertama
    hingga awal pembacaan sampel angka terakhir adalah 30,1–33,4 ms. Pada
    uji DOM, callback animasi pertama sudah melihat masker. Byte ledger
    sintetis tetap identik pada seluruh 20 pemulihan.
    *Belum teratasi.* Dua percobaan lokal menyamarkan nominal saat halaman
    akan dibekukan atau lebih awal saat navigasi dimulai. Keduanya masih
    menampilkan piksel lama pada sebagian pemulihan. Uji muat ulang pada
    MW-153c tetap berlaku.
    *Percobaan Web Lock per dokumen, 29 November 2026 (MW-172, PR #169).*
    Pada kandidat `e38c985`, tiap tab menahan kunci eksklusif dengan nama
    tersendiri selama nominal terlihat dan melepasnya ketika privasi aktif.
    Dua tes unit dan satu kasus browser gagal lebih dulu di `75cf364`.
    Pada kandidat, 2.093 tes unit di 89 berkas, build produksi, dan uji
    dua tab yang mengambil, melepas, lalu mengambil kembali kunci lulus.

    Pengukuran memakai dua tab, Rekap 2026 dengan nominal sintetis
    ₺12.345,67, dan pembanding piksel nominal terbuka dan tersamar pada X11.
    Tab pertama meninggalkan Rekap, tab kedua mengaktifkan privasi, lalu tab
    pertama kembali. Tanpa kueri daftar kunci selama tab pertama berada di
    riwayat, Chromium 154 memulihkan dokumen kandidat dari cache 40/40 kali.
    Nominal lama tampil pada 9/40 percobaan (270 sampel layar). Chrome 158
    juga memulihkan 40/40 dokumen dan memperlihatkan nominal pada 19/40
    percobaan (653 sampel). Pada `75cf364`, nominal terlihat pada 3/40 dan
    17/40 percobaan di kedua browser tersebut. Kedua tab kandidat sudah
    memegang kunci masing-masing sebelum navigasi. Byte ledger tetap identik.

    Firefox ESR 153.8 memulihkan Rekap dengan nominal terbuka pada 8/8
    percobaan pembanding. Pada kandidat, Firefox memuat dokumen baru pada
    40/40 percobaan. Nominal lama terlihat pada 0/40 percobaan dalam
    6.123 sampel area Rekap dan 6.142 sampel area Ringkasan. Kontrol dengan
    nominal terbuka dan tersamar terdeteksi. Tidak ada kueri daftar kunci
    selama rangkaian pengukuran Firefox ini.

    WebKitGTK 2.54.3 memulihkan Rekap dan memperlihatkan nominal pada
    40/40 percobaan pembanding dan 40/40 percobaan kandidat. Pada kandidat,
    2.954 dari 3.927 sampel layar cocok dengan nominal terbuka, termasuk
    sampel terakhir setiap percobaan. Pilihan tersimpan sudah aktif dan
    tombol di dokumen lama masih menunjukkan privasi mati. Dua kunci sudah
    dipegang sebelum berangkat dan tidak ada kueri kunci selama tab pergi.
    Tiga profil menyumbang 19, 6, dan 15 pengamatan. Satu proses WebKit
    terhenti dan satu kalibrasi gambar gagal, keduanya sebelum Kembali.

    Memanggil `navigator.locks.query()` dari tab kedua ketika Rekap masih
    di riwayat mengubah hasil. Chromium 154 memuat dokumen baru 40/40 kali
    dan Chrome 158 sebanyak 34/34 kali pada seri diagnostik yang selesai.
    Keduanya melaporkan `weblocks-contention`. Hasil tanpa nominal lama pada
    rangkaian itu bergantung pada kueri alat ukur.

    Dengan 10.000 entri sintetis pada Chromium 154 desktop, lama Kembali
    diukur sampai piksel saldo tersamar dan tombol siap digunakan. Pada
    kandidat, median/persentil ke-95 adalah 43/77 ms saat browser memakai
    cache riwayat dan 402/500 ms saat dokumen harus dimuat ulang. Pada
    `75cf364` hasilnya 41/67 ms dan 388/452 ms. Tiap kondisi diuji 40 kali,
    dengan cache HTTP hangat di localhost. Semua 160 klik berhasil dan byte
    ledger tetap identik. Muat ulang pada kandidat memenuhi ambang yang
    dipilih sebelum pengukuran (median ≤1.000 ms, persentil ke-95 ≤2.500 ms).
    *Belum teratasi.* Kandidat MW-172 gagal memenuhi syarat nol piksel
    nominal pada Chromium. Sampel layar berkala memiliki jeda. Pengukuran
    desktop Linux ini belum mencakup Safari/iOS, perangkat fisik pemilik,
    pembaca layar, atau biaya muat ulang dengan cache HTTP dingin.

- [x] **MW-154 — Umur uang (Age of Money)**
  Ukuran dari YNAB: rata-rata berapa hari antara uang masuk dan uang itu
  dipakai; 30–50 hari berarti hidup dari uang bulan lalu, bukan dari gajian
  berikutnya. Actual menghitungnya di
  `packages/desktop-client/src/components/reports/spreadsheets/age-of-money-spreadsheet.ts`:
  pemasukan menjadi "ember" berurut tanggal, pengeluaran mengambil dari ember
  tertua, lalu umur 10 pengeluaran terakhir dirata-rata.
  - [x] **a.** (S–M) `src/lib/ageOfMoney.ts` + tes, per mata uang. Ember berasal
    dari pemasukan terkonfirmasi (termasuk pengembalian dana) dan dana yang
    masuk dari luar kolam rekening mata uang itu. Pengeluaran terkonfirmasi
    termasuk biaya mengambil dari ember tertua. Pokok transfer di dalam kolam
    mempertahankan umurnya. Perpindahan yang melintasi batas kolam mengikuti
    keputusan MW-169 di bawah.
    Saldo awal dompet tidak bertanggal, jadi uang dari saldo awal tidak diberi
    umur dan pengeluaran yang memakainya tidak ikut dirata-rata (tidak
    ditebak). Baris "Perlu dicek" belum ikut. Bila riwayatnya belum cukup,
    hasilnya "belum cukup data", bukan angka.
    *Selesai:* pustaka FIFO per mata uang menerima tanggal akhir opsional.
    Umur setiap pengeluaran ditimbang menurut nominal dari tiap pemasukan.
    Hasil akhir adalah rata-rata umur sepuluh pengeluaran layak terbaru,
    dibulatkan ke hari terdekat. Biaya pada satu pengeluaran ikut sampel itu.
    *Keputusan agen:* perlu sepuluh sampel penuh supaya satu atau dua belanja
    belum menghasilkan angka yang tampak mewakili riwayat. Pengeluaran yang
    menyentuh saldo awal atau kekurangan dana dilewati. Pemasukan berikutnya
    menutup defisit dulu. Pokok transfer lintas mata uang mengurangi dana asal;
    nominal tujuan mulai berumur pada tanggal kredit. Biaya transfer menjadi
    satu pengeluaran pada tanggal debit. Bila ada posting yang memengaruhi
    dana ini dan tanggalnya benar-benar belum diketahui, hasilnya belum cukup
    data karena posisi posting terhadap tanggal akhir juga belum diketahui.
    Untuk transaksi tanpa jam pada hari yang sama, hitung pemasukan dulu,
    lalu pengeluaran menurut ID agar urutan impor tidak menentukan hasil;
    pada satu transfer, pokok keluar mendahului biaya. Ini hanya urutan
    perhitungan ukuran tersebut.
    *Tes:* uji awal gagal memuat pustaka yang belum ada. Delapan kasus sintetis
    lulus, termasuk dua urutan penyimpanan untuk hari yang sama pada batas
    sepuluh sampel. Seluruh 2.032 tes unit di 83 berkas dan build lulus.
    *Belum terbukti:* urutan intrahari sesungguhnya saat hanya tanggal yang
    tersedia. Tampilan kartu menyusul pada MW-154b.
  - [x] **b.** (S) Satu kartu di Ringkasan, mis. "Umur uang: 23 hari", untuk mata
    uang yang dipilih, dengan penjelasan satu kalimat.
    *Selesai:* kartu Umur uang memakai semua rekening dalam mata uang
    terpilih sampai hari ini. Komponen menyimpan hasil perhitungan selama
    data, mata uang, dan hari acuan tetap. Pesan kegagalan tampil di kartu.
    *Tes:* pada build awal, Chromium gagal mencari kartu. Sesudah implementasi
    kasus `age-of-money-currency` lulus: 14 hari untuk TRY, tetap 14 setelah
    bulan dan dompet diganti, lalu “Belum cukup data” saat USD dipilih.
    Empat pembandingan isi catatan identik, 2.039 tes unit di 84 berkas dan
    build produksi lulus.
    *Belum terbukti:* perangkat fisik dan waktu hitung pada perangkat pemilik.
  Aturan transfer lintas mata uang di butir a boleh diubah agen bila hasil tes
  janggal (mudah dibatalkan); catat alasannya di entri ini.

- [x] **MW-155 — pixelmatch: bandingkan tangkapan layar otomatis**
  Aturan D6 meminta MW "fondasi" membandingkan tangkapan layar 1440px dan
  390px, terang dan gelap, sebelum dan sesudah. Belum ada alat pembandingnya,
  padahal masih ada 19 MW CSS terbuka dan `src/styles.css` sekitar 143 KB.
  pixelmatch (`mapbox/pixelmatch`, ISC) membandingkan gambar per piksel dan
  memang dibuat untuk tangkapan layar tes; versi Python-nya (paket `pixelmatch`
  dengan Pillow) cocok dengan tes browser yang ada. Jam di tes sudah dibekukan
  (`FIXED_TIME` dan `page.clock.install` di `tests/browser_support.py`), jadi
  tangkapan layarnya stabil.
  - [x] **a.** (S–M) `tests/visual_browser.py`: build produksi dengan data contoh,
    tangkapan Ringkasan, Transaksi, Dompet, dan Impor pada 1440 dan 390, terang
    dan gelap, ke `--output`. Dengan `--baseline <folder>` setiap gambar
    dibandingkan, gambar bedanya ditulis, dan skrip gagal bila jumlah piksel
    beda melebihi `--max-diff` (bawaan 0).
    *Selesai:* skrip memeriksa hash HTML produksi lalu mengambil 16 tangkapan
    area layar pertama di profil sintetis baru pada jam tes. Label hash build
    diberi teks tetap untuk perbandingan. PNG beda menandai piksel yang
    berubah, termasuk piksel antialias dan perubahan ukuran.
    *Tes:* perintah gagal sebelum skrip tersedia. Dua run Chromium pada
    build yang sama cocok di 16/16 gambar (0 piksel). Mutasi satu piksel
    ditolak pada ambang 0 dan diterima pada ambang 1. Dua gambar sintetis
    1×2 dan 3×1 menghasilkan tiga piksel beda. 2.051 tes unit di 88 file
    dan build lulus.
    *Belum terbukti:* bagian di bawah viewport, font OS lain, dan HP fisik.
    Percobaan full-page berbeda 12 piksel di tepi tombol tambah pada HP;
    pasangan viewport harus stabil dalam dua pengambilan berurutan.
  - [x] **b.** (S) Ubah aturan D6: jalankan skrip pada `main` dan pada branch di
    mesin yang sama, lalu tulis jumlah piksel beda di laporan (harus 0 untuk MW
    fondasi). Gambar acuan tidak disimpan di repo karena font dan sistem
    operasi berbeda antar-mesin.
    *Selesai:* aturan D6 menentukan cara mengambil acuan dan kandidat
    pada mesin yang sama, perintah, folder bukti, dan ambang 0 untuk fondasi.
    *Tes:* instruksi perbandingan semula belum ada. Pada Chromium, 16/16
    tangkapan viewport cocok dengan build pendahulu (0 piksel berbeda).
    2.051 tes unit di 88 file dan build lulus.
    *Belum terbukti:* area di luar viewport dan perbandingan lintas mesin.
  - [x] **c.** (M, opsional) Job CI yang membangun `main` dan branch PR lalu
    membandingkan keduanya; gambar beda menjadi artefak.
    *Selesai 3 Des 2026:* workflow baru `.github/workflows/visual.yml`
    ("Bandingkan tampilan") jalan pada setiap pull request ke `main`. Job
    membangun induk `main` dari commit gabungan PR (`HEAD^1`, di worktree
    terpisah) dan build PR, lalu memotret keduanya di mesin yang sama dengan
    `tests/visual_browser.py` milik PR (Chromium, 16 tangkapan). Jumlah piksel
    beda per gambar ditulis di ringkasan run oleh
    `.github/scripts/laporan-visual.mjs`. Gambar acuan, kandidat, dan
    `*.diff.png` diunggah sebagai artefak `perbandingan-tampilan` (14 hari).
    PR yang hanya mengubah dokumen dilewati (`hanya-dokumen.mjs`).
    *Keputusan agen (mudah dibatalkan, cukup hapus `visual.yml`):* laporan
    saja, bukan pemblokir. Perbedaan memberi `::warning::`, kegagalan pasang
    atau potret juga hanya peringatan, dan job memakai `continue-on-error`.
    Workflow terpisah dari `ci.yml`, jadi `pages.yml` tidak memanggilnya dan
    gerbang publikasi tidak berubah. Izin hanya `contents: read`, pemicu
    hanya `pull_request` (bukan `pull_request_target`), tanpa secret, dan
    token tidak ditinggal di checkout, sehingga PR dari fork tidak mendapat
    izin tulis. Satu skrip pemotret dipakai untuk kedua build supaya caranya
    sama.
    *Tes:* 10 tes baru (5 di `src/lib/ciWorkflow.test.ts` untuk pemicu, izin,
    jarak dari publikasi, sifat laporan, dan pin SHA; 5 di
    `scripts/laporan-visual.test.mjs` untuk isi laporan) semula gagal karena
    berkasnya belum ada, dan lulus sesudahnya. zizmor 1.33.1 tanpa temuan
    untuk keempat berkas `.github`. 2.580 tes unit di 133 file, knip,
    arsitektur, dan build lulus.
    Run CI 47060232215 di PR-nya sendiri: job benar-benar jalan (1 menit 18
    detik), worktree acuan di induk `main` 5ac0599, kedua `dist_sha256`
    berbeda (dua build sungguhan), kode keluar acuan dan kandidat 0, hasil
    16/16 tangkapan 0 piksel beda, artefak 3,6 MB terunggah.
    *Tinjauan:* cek "tanpa `${{ }}` di dalam `run`" semula hanya melihat
    baris `run:` itu sendiri, jadi blok `run: |` berbaris banyak lolos.
    Tes kini mendaftar setiap ekspresi `${{ }}` di berkas (tiga, semuanya di
    luar skrip shell).
    *Belum terbukti:* jalur "ada piksel beda" dan "potret gagal" belum
    pernah terjadi di CI sungguhan, baru diuji lewat tes unit laporan. Font
    runner bisa berbeda dari PC, jadi angka di CI hanya berlaku untuk
    pasangan yang dipotret di run yang sama.

- [x] **MW-156 — dependency-cruiser: aturan arsitektur dan peta kode**
  MW-144 akan memecah `src/App.tsx`, dan semua MW dikerjakan agen. Saat dicek
  pada 25 November 2026, belum ada file di `src/lib` yang mengimpor React,
  `src/components`, atau `src/hooks`. dependency-cruiser
  (`sverweij/dependency-cruiser`, MIT) memeriksa dan menggambar hubungan
  antar-file memakai aturan sendiri.
  - [x] **a.** (S) Pasang (devDependency) dengan `.dependency-cruiser.cjs`: tanpa
    impor melingkar; `src/lib` tidak mengimpor `react`, `src/components`, atau
    `src/hooks`; kode produksi tidak mengimpor file tes. Skrip
    `npm run arsitektur`. Pelanggaran yang sudah ada dilaporkan, tidak
    diperbaiki di MW ini.
    *Selesai:* `.dependency-cruiser.cjs` memeriksa siklus (termasuk impor tipe),
    batas lib terhadap komponen, hook, dan React, serta impor berkas tes oleh
    kode produksi. Jalankan `npm run arsitektur`.
    *Tes:* perintah semula belum tersedia. Pemindaian menemukan 19 siklus yang
    sudah ada di 218 modul / 939 dependensi, termasuk metadata/persistensi,
    finance/transferPostings, dan impor antar-modul kategori. Enam impor
    sintetis yang melanggar dua batas lain juga terdeteksi. 2.051 tes unit
    di 88 file dan build produksi lulus.
    *Belum terbukti:* pemeriksaan belum menjadi gerbang CI. Hasil perintah
    lokal tetap merah selama ada siklus.
  - [x] **b.** (S) Jalankan di CI sebagai pemblokir; pengecualian lama (bila ada)
    dicatat di konfigurasi beserta alasannya.
    *Selesai 3 Des 2026:* job "Tes dan build" di `ci.yml` menjalankan
    `npm run arsitektur` sesudah knip dan sebelum build, tanpa
    `continue-on-error`, jadi pelanggaran baru juga menahan publikasi.
    `npm run arsitektur` kini memakai `--ignore-known` dengan daftar
    `.dependency-cruiser-known-violations.json` (baseline bawaan
    dependency-cruiser) berisi 19 siklus lama; alasannya ada di komentar
    `.dependency-cruiser.cjs`. `npm run arsitektur:susutkan` menghapus siklus
    yang sudah diputus dari daftar dan tidak pernah menambah.
    *Keputusan agen (mudah dibatalkan):* ke-19 siklus tidak diputus di sini:
    semuanya di `src/lib` (modul kategori dan pemetaan bank,
    finance/transferPostings, persistence/metadataClaims/fullRestoreStorage),
    dan memutusnya berarti memindah kode kategorisasi dan penyimpanan. Siklus
    lama dikenali dari himpunan anggotanya, jadi siklus yang bertambah anggota
    dianggap baru dan menggagalkan CI. `npm run peta-kode -- --periksa` hanya
    menjadi peringatan di CI, bukan pemblokir: angka peta berubah setiap ada
    berkas baru, sehingga dua PR yang masing-masing benar bisa membuat `main`
    merah sesudah digabung. Saat dicek, peta di branch ini sudah usang, jadi
    peringatan itu muncul sampai peta dibuat ulang.
    *Tes:* 4 tes baru di `src/lib/ciWorkflow.test.ts`; 3 semula gagal (langkah
    CI, skrip npm, dan peringatan peta belum ada), dan tes batas daftar
    (≤ 19 entri, hanya siklus) mengunci isi baseline. Dua berkas sintetis yang
    saling impor (`src/lib` ↔ `src/components`) membuat `npm run arsitektur`
    keluar 2 dengan 2 pelanggaran baru dan 19 lama diabaikan;
    `arsitektur:susutkan` tidak menambahkannya ke daftar. Tanpa berkas itu
    keluar 0. zizmor 1.33.1 tanpa temuan. 2.570 tes unit di 132 file, knip,
    dan build lulus.
    *Belum terbukti:* langkah baru di run `pages.yml` sesudah merge (memakai
    `ci.yml` yang sama lewat `workflow_call`).
  - [x] **c.** (S) `docs/PETA_KODE.md`: peta per folder (bukan per file) dalam
    Mermaid yang langsung tampil di GitHub, dibuat ulang dengan satu perintah.
    *Selesai:* `npm run peta-kode` (skrip `scripts/peta-kode.mjs`) menulis ulang
    `docs/PETA_KODE.md` dari keluaran JSON dependency-cruiser dengan konfigurasi
    yang sama dengan `npm run arsitektur`: satu kotak per folder, panah
    berangka jumlah pasangan berkas, tabel isi folder, dan paket luar per
    folder. `npm run peta-kode -- --periksa` hanya membandingkan dan keluar 1
    bila peta usang.
    *Keputusan agen:* berkas tes dan folder `testing` tidak digambar, hanya
    dihitung di tabel, supaya peta menunjukkan bentuk kode yang terbit. Peta
    tidak memuat tanggal atau commit agar hasilnya sama untuk kode yang sama.
    Diagram dirakit skrip sendiri, bukan reporter `mermaid` bawaan, karena
    perlu angka dan tabel. `--periksa` belum dipasang di CI: angka di peta
    berubah setiap ada berkas baru, dan gerbang CI adalah lingkup MW-156b.
    *Tes:* `scripts/peta-kode.test.mjs` (7 tes) semula gagal karena skripnya
    belum ada. Pada kode saat ini petanya 4 folder dan 6 panah, tanpa panah
    dari `src/lib` ke `src/components` atau `src/hooks`; `--periksa` lulus
    setelah peta dibuat. 2.122 tes unit di 94 file dan build lulus.
    *Belum terbukti:* tampilan Mermaid di GitHub belum dilihat. Peta bisa usang
    bila tidak dibuat ulang setelah kode berubah.
    *Tinjauan:* setelah `main` (MW-130c) digabung ke branch ini, `--periksa`
    langsung melaporkan peta usang (panah `src/components` → `src/lib` 119
    menjadi 122); peta dibuat ulang di branch yang sama. Sesudah penggabungan:
    2.128 tes unit di 94 file dan build lulus.

- [x] **MW-157 — Perkiraan saldo akhir bulan (Balance Forecast)**
  Laporan Balance Forecast di Actual
  (`packages/desktop-client/src/components/reports/reports/BalanceForecast.tsx`)
  memproyeksikan saldo dari transaksi tercatat ditambah transaksi terjadwal.
  Uangku belum punya jadwal: template (MW-133) tidak bertanggal, dan tagihan
  yang masuk lewat impor tidak tertaut ke template. Jadwalnya bisa ditemukan
  dari riwayat seperti `findSchedules` di Actual
  (`packages/loot-core/src/server/schedules/find-schedules.ts`): pola mingguan,
  dua mingguan, dan bulanan, tanggal boleh meleset ±2 hari, nominal ±7,5%,
  dari 3 kemunculan. Butuh kunci merchant dari MW-147a.
  - [x] **a.** (M) `src/lib/recurringDetection.ts` + tes: per dompet dan kunci
    merchant, pola bulanan (tanggal ±2 hari) dan mingguan dengan nominal ±7,5%
    dari ≥3 kemunculan berturut-turut, hanya dari pemasukan atau pengeluaran
    terkonfirmasi. Hasilnya: merchant, nominal khas, pola, tanggal berikutnya,
    dan apakah tanggal serta nominalnya persis atau kira-kira.
    *Selesai 2 Des 2026:* `detectRecurring` mencari pola mingguan dan bulanan
    per dompet, arah (pemasukan atau pengeluaran), dan kunci merchant
    (`merchantKey`, MW-147a; dari keterangan bank bila catatan tertaut ke
    mutasi, selain itu dari catatan). Tiap pola memuat kunci merchant, nominal
    khas (median), jenis pola, tanggal berikutnya, tanggal terakhir, jumlah
    kemunculan, ID catatannya, serta tanda apakah tanggal dan nominalnya
    persis. Modul ini hanya membaca catatan dan belum dipakai tampilan mana
    pun, jadi tidak ada yang berubah di layar atau di data tersimpan.
    *Keputusan agen (mudah dibatalkan):* nominal dibandingkan dengan kemunculan
    terbaru (±7,5%, hitungan bilangan bulat). Tanggal dibandingkan dengan satu
    hari acuan per pola (hari dalam minggu atau tanggal dalam bulan yang paling
    cocok), bukan dengan kemunculan sebelumnya, supaya pola tidak bergeser
    pelan-pelan; akibatnya dua kemunculan boleh berjarak sampai empat hari.
    Tanggal 29–31 di bulan pendek berarti hari terakhir bulan itu dan tetap
    dihitung persis. “Berturut-turut” juga berarti tidak ada kemunculan
    bernominal mirip di antaranya, sehingga belanja harian tidak dianggap
    mingguan; belanja lepas bernominal lain di merchant yang sama diabaikan.
    Dua tagihan bernominal berbeda di satu merchant menjadi dua pola. Pola
    yang terlambat tetap dilaporkan (tanggal berikutnya sudah lewat) selama
    satu periode, lalu dibuang. Biaya tidak ikut nominal. Dompet tunai ikut
    dideteksi; pemakai hasilnya yang menyaring. Pola dua mingguan tidak
    dikerjakan karena butir ini hanya menyebut bulanan dan mingguan.
    *Tes:* suite baru gagal sebelum modul ada. Sebelas kasus dengan data
    sintetis memeriksa batas ±2 hari dan ±7,5%, akhir bulan dan lintas tahun,
    pola mingguan, belanja harian dan dua mingguan, pemisahan dompet, arah,
    merchant, dan nominal, jenis catatan yang tidak dihitung, tanggal
    mendatang, pola terlambat, keterangan bank, urutan catatan, dan data yang
    tidak berubah. Delapan mutan gagal (toleransi 3 hari, nominal 10%, tanggal
    mendatang ikut, pola mati tetap dilaporkan, cukup 2 kemunculan, baris
    Perlu dicek ikut, dompet digabung, biaya masuk nominal). `npm test`
    98 berkas / 2.176 tes dan build produksi lulus.
    *Belum terbukti:* belum ada tampilan (MW-157b), jadi tidak ada tes
    browser. Belum diuji pada riwayat bank sungguhan: seberapa sering kunci
    merchant menyatukan atau memecah tagihan yang sama belum diketahui. Dua
    tagihan bernominal mirip di merchant yang sama pada tanggal berbeda
    saling memutus dan tidak terdeteksi. Setelah harga naik lebih dari 7,5%,
    pola lama masih dilaporkan terlambat sampai harga baru muncul tiga kali.
    Waktu hitung pada catatan yang sangat banyak belum diukur.
    *Tinjauan 2 Des 2026:* satu tagihan bisa dilaporkan dua kali: pola kedua
    memakai ulang catatan pola pertama bila ada catatan bernominal mirip dengan
    bulan-bulan lama tetapi tidak dengan yang terbaru (93.000, 93.000, lalu
    87.000 dan 100.000 di bulan yang sama). Sekarang satu catatan hanya masuk
    satu pola; tes baru gagal sebelum perbaikan. Suite menjadi dua belas
    kasus, `npm test` 98 berkas / 2.177 tes. Diukur sekilas di mesin
    pengembang: 6.000 catatan satu merchant selesai kira-kira setengah detik;
    waktunya naik kuadratik per merchant dan belum diukur di HP.
  - [x] **b.** (S–M) Panel baca-saja "Kelihatannya rutin" di Ringkasan: pola yang
    ditemukan beserta status bulan ini (sudah masuk atau belum). Tidak membuat
    catatan apa pun, sesuai keputusan MW-13a; ini juga menutup celah MW-133
    untuk tagihan yang datang lewat impor.
    *Selesai 2 Des 2026:* panel lipat “Kelihatannya rutin” di Ringkasan, di
    bawah “Tren 6 bulan”. Tiap pola dari `detectRecurring` (MW-157a) tampil
    dengan kunci merchant, nominal khas (“sekitar” bila nominalnya tidak selalu
    sama), pemasukan atau pengeluaran, tiap minggu atau tiap bulan, nama
    dompet, jumlah kemunculan berturut-turut, dan status bulan ini: “Sudah
    tercatat bulan ini” dengan tanggalnya, “Belum tercatat bulan ini” dengan
    perkiraan tanggal (“biasanya …” bila tanggalnya sudah lewat), atau “Tidak
    jatuh bulan ini” bila kemunculan untuk bulan ini datang sehari-dua lebih
    awal di akhir bulan lalu. Yang belum tercatat tampil paling atas. Hitungan
    status ada di `src/lib/recurringOverview.ts`; tampilannya
    `src/components/RecurringPanel.tsx`. Panel hanya membaca: tidak ada
    tombol selain pelipatnya, tidak ada catatan yang dibuat, dan tidak ada
    yang ditulis ke penyimpanan.
    *Keputusan agen (mudah dibatalkan):* panel mulai terlipat dan riwayat baru
    dicari saat dibuka, seperti “Tren 6 bulan”, karena waktu hitung deteksi
    belum diukur di HP. Cakupannya rekening dan e-wallet mata uang yang
    dipilih; dompet tunai tidak ikut, sama dengan panel Ringkasan lain.
    “Sudah tercatat” berarti kemunculan terbaru bertanggal di bulan berjalan,
    juga untuk pola mingguan (ditambah tanggal berikutnya); status per minggu
    tidak dibuat karena butir ini menyebut status bulan ini. Nama yang
    tampil adalah kunci merchant apa adanya (huruf kecil), seperti “Merchant
    teratas” di Rekap; nama tampilan yang lebih rapi belum ada. Kata
    “tercatat” dipakai menggantikan “masuk” supaya cocok untuk pengeluaran.
    *Tes:* dua suite baru gagal sebelum modul ada. Empat kasus
    `recurringOverview` (status sudah/belum/terlambat/tidak jatuh bulan ini,
    urutan, cakupan dompet dan mata uang, data tidak berubah) dan lima kasus
    panel (terlipat tanpa menghitung, isi baris, terlambat, keadaan kosong dan
    tanpa kontrol, mode sembunyikan nominal), semuanya data sintetis. Delapan
    mutan gagal (dompet tunai ikut, mata uang lain ikut, batas bulan, batas
    terlambat, urutan dibuang, status tertukar, nominal bocor saat
    disembunyikan, panel mulai terbuka). `npm test` 100 berkas / 2.186 tes
    dan build produksi lulus. `tests/cashflow_browser.py` mendapat lima
    kasus baru (1440 terang dan gelap, 390 terang, 320 gelap, dan mata uang
    tanpa pola): isi dan urutan baris, lebar halaman, byte data tidak
    berubah.
    *Belum terbukti:* tes browser tidak dijalankan di mesin pengembang
    (Playwright tidak terpasang); hanya CI yang menjalankannya. Kontras warna
    panel tidak diukur terpisah; panel memakai warna teks yang sudah ada.
    Belum dicoba pada riwayat bank sungguhan, jadi belum diketahui apakah
    kunci merchant cukup terbaca sebagai nama. Pola yang berhenti tetap
    tampil “Belum tercatat” sampai satu periode penuh terlewat (aturan
    MW-157a). `docs/PETA_KODE.md` sudah usang sebelum butir ini dan tidak
    dibuat ulang di sini supaya tidak bertabrakan dengan PR lain.
    *Tinjauan 2 Des 2026:* pola mingguan tetap tampil sepekan setelah satu
    harinya terlewat, dan panel waktu itu menulis “berikutnya” untuk tanggal
    yang sudah lewat. Sekarang tertulis “yang berikutnya belum (biasanya …)”;
    statusnya tetap “Sudah tercatat bulan ini”. Satu kasus panel ditambah
    (gagal tanpa perbaikan ini), jadi `npm test` 100 berkas / 2.187 tes.
  - [x] **c.** (M) `src/lib/balanceForecast.ts` + tes dan kartu "Perkiraan saldo
    akhir bulan" per mata uang: saldo aktual hari ini (`actualWalletBalance`)
    ditambah pola rutin yang belum lewat bulan ini, dengan daftar penyumbangnya
    dan label "perkiraan".
    *Selesai 2 Des 2026:* kartu lipat “Perkiraan saldo akhir bulan” di
    Ringkasan, di bawah “Kelihatannya rutin”, untuk mata uang yang dipilih.
    Isinya: angka perkiraan berlabel “Perkiraan” dengan tanggal akhir bulan,
    hitungannya (saldo hari ini, pemasukan rutin yang ditunggu, pengeluaran
    rutin yang ditunggu), dan daftar “Yang ikut dihitung”: kunci merchant,
    nominal bertanda (“sekitar” bila nominalnya tidak selalu sama), pemasukan
    atau pengeluaran, tiap minggu atau tiap bulan, nama dompet, dan perkiraan
    tanggalnya. Hitungannya ada di `src/lib/balanceForecast.ts`
    (`balanceForecast`); tampilannya `src/components/BalanceForecastCard.tsx`.
    Kartu hanya membaca: tidak ada tombol selain pelipatnya, tidak ada catatan
    yang dibuat, dan tidak ada yang ditulis ke penyimpanan.
    *Keputusan agen (mudah dibatalkan):* “belum lewat bulan ini” berarti
    perkiraan tanggalnya dari hari ini sampai hari terakhir bulan; yang jatuh
    tepat hari ini masih dihitung. Pola yang tanggal biasanya sudah lewat dan
    belum tercatat tidak dihitung, tetapi jumlah polanya disebut di bawah
    daftar supaya tidak hilang diam-diam; akibatnya perkiraan bisa terlalu
    tinggi bila tagihan itu hanya terlambat. Pola mingguan dihitung sekali
    untuk tiap minggu yang tersisa. Pola bulanan yang terlambat sampai
    berganti bulan (misalnya biasanya tanggal 25, bulan lalu tidak tercatat)
    juga hanya disebut sebagai terlambat: tanggalnya di bulan ini tidak
    ditebak, sampai polanya hilang sendiri dari daftar; ini ditemukan saat
    tinjauan dan dikunci dengan satu pemeriksaan (jadi 2.289 tes, jumlah kasus
    tetap). Saldo hari ini diambil dari
    `currentCurrencyBalances` (jumlah `actualWalletBalance` semua rekening dan
    e-wallet mata uang itu, sama dengan kartu “Saldo per mata uang”), bukan
    dijumlah sendiri, supaya saldo yang belum dapat dipastikan (tanggal
    transfer tidak diketahui) tidak diam-diam dianggap pasti: saat itu kartu
    menulis “Belum dapat diperkirakan” dan tetap menampilkan daftarnya. Dompet
    tunai tidak ikut, sama dengan panel Ringkasan lain. Kartu mulai terlipat
    dan riwayat baru dicari saat dibuka, seperti “Kelihatannya rutin”. Biaya
    admin tidak ikut nominal (aturan MW-157a). Kartunya satu, mengikuti mata
    uang yang dipilih di Ringkasan, bukan satu kartu per mata uang sekaligus.
    *Tes:* dua suite baru gagal sebelum modul ada. Tujuh kasus
    `balanceForecast` (jumlah saldo dan penyumbang yang dihitung tangan, batas
    hari ini dan terlambat, batas akhir bulan termasuk Februari kabisat, pola
    mingguan beberapa kali dan bulanan sekali, cakupan dompet dan mata uang,
    saldo tidak diketahui, tanggal tidak valid dan data tidak berubah) dan
    enam kasus kartu (terlipat tanpa menghitung, isi dan hitungan, pola
    terlambat, keadaan kosong dan tanpa kontrol, saldo tidak diketahui, mode
    sembunyikan nominal), semuanya data sintetis. Sepuluh mutan gagal (hari
    ini tidak dihitung, lewat akhir bulan ikut, dompet tunai ikut, mata uang
    lain ikut, pola bulanan diulang tiap minggu, batas terlambat, hitungan
    terlambat dibuang, tanda terbalik, kartu mulai terbuka, nominal bocor
    saat disembunyikan); mutan “bulanan diulang tiap minggu” semula lolos
    dan satu pemeriksaan ditambah untuknya. `npm test` 112 berkas / 2.289 tes
    (sebelumnya 110 / 2.276) dan build produksi lulus.
    `tests/cashflow_browser.py` mendapat lima kasus baru (1440 terang dan
    gelap, 390 terang, 320 gelap, dan mata uang tanpa pola): isi dan urutan
    penyumbang, perkiraan = saldo + pemasukan − pengeluaran, catatan pola
    terlambat, lebar halaman, byte data tidak berubah.
    *Belum terbukti:* tes browser tidak dijalankan di mesin pengembang
    (Playwright tidak terpasang); hanya CI yang menjalankannya. Kontras warna
    kartu tidak diukur terpisah; kartu memakai warna teks yang sudah ada.
    Belum dicoba pada riwayat bank sungguhan, jadi belum diketahui seberapa
    dekat perkiraan ini dengan saldo akhir bulan yang sebenarnya; belanja
    harian tidak ikut sampai MW-157d. Bila “Kelihatannya rutin” dan kartu ini
    sama-sama terbuka, riwayat dicari dua kali; waktunya belum diukur di HP.
    `docs/PETA_KODE.md` tidak dibuat ulang di sini supaya tidak bertabrakan
    dengan PR lain.
  - [x] **d.** (S, opsional) Baris terpisah "pengeluaran harian biasa": median
    pengeluaran tidak rutin per hari (90 hari terakhir) × sisa hari, ditampilkan
    terpisah supaya jelas itu tebakan statistik.
    *Selesai 3 Des 2026:* bagian “Pengeluaran harian biasa” berlabel “Tebakan”
    di kartu “Perkiraan saldo akhir bulan”, di bawah keterangan perkiraannya.
    Isinya: “Sekitar … per hari × N hari lagi” dengan jumlahnya, saldo akhir
    bulan bila tebakan ini ikut dihitung, dan keterangan cara menebaknya
    beserta rentang 90 harinya. Angka “Perkiraan” di atasnya tidak berubah.
    Hitungannya ada di `balanceForecast` (`daily`, `src/lib/balanceForecast.ts`);
    tampilannya di `src/components/BalanceForecastCard.tsx`. Tetap baca-saja:
    tidak ada kontrol baru, catatan, atau penulisan ke penyimpanan.
    *Keputusan agen (mudah dibatalkan):* 90 hari terakhir berarti 90 hari
    sebelum hari ini; hari ini tidak ikut karena belanjanya sudah masuk saldo
    dan hari itu belum selesai. Sisa hari dihitung dari besok sampai akhir
    bulan, jadi pada hari terakhir bulan nilainya nol. Yang dihitung hanya
    pengeluaran terkonfirmasi di rekening dan e-wallet mata uang itu (dompet
    tunai tidak, sama dengan saldo kartu ini) yang bukan anggota pola rutin
    dari `detectRecurring`; pemasukan, transfer, penyesuaian, “Perlu dicek”,
    dan biaya admin tidak. Belanja satu hari dijumlah dulu, hari tanpa belanja
    dihitung nol, lalu diambil median dari 90 angka harian (yang lebih kecil
    dari dua angka tengah, seperti nominal khas MW-157a), sehingga pembelian
    besar sesekali tidak menaikkan tebakan; akibatnya orang yang belanja
    kurang dari separuh hari mendapat nol. Bila riwayat rekening dan e-wallet
    mata uang itu belum sampai 90 hari (tidak ada catatan pada atau sebelum
    hari pertama rentangnya), tebakan tidak dibuat dan kartu menulis
    alasannya, supaya hari sebelum riwayat dimulai tidak dianggap hari tanpa
    belanja. Tebakan tidak digabung ke angka “Perkiraan”; saldo bila ikut
    dihitung ditulis di baris tersendiri.
    *Tes:* tujuh kasus baru, gagal sebelum perubahan (9 tes gagal). Empat
    kasus `balanceForecast` (median dengan hari kosong dan dua belanja dalam
    sehari, batas separuh hari, pola rutin dan jenis catatan atau dompet yang
    tidak dihitung, hari ini dan sesudahnya, riwayat kurang dari 90 hari
    termasuk catatan mata uang lain dan tunai, hari terakhir bulan, saldo
    tidak diketahui) dan tiga kasus kartu (isi dan letak di bawah perkiraan,
    riwayat pendek, mode sembunyikan nominal), semuanya data sintetis.
    Sembilan mutan gagal (hari kosong tidak dihitung, pola rutin ikut, riwayat
    pendek diterima, hari ini ikut sisa hari, median atas, jenis lain ikut,
    belanja hari ini ikut, batas riwayat, tebakan tidak dikurangkan).
    `npm test` 112 berkas / 2.296 tes (sebelumnya 2.289) dan build produksi
    lulus. `tests/cashflow_browser.py`: kasus kartu perkiraan (1440 terang dan
    gelap, 390 terang, 320 gelap) kini memeriksa judul, “× 0 hari lagi”,
    rentang tanggal, jumlah nol, saldo yang sama dengan perkiraan, dan letak
    di bawah keterangan; kasus mata uang tanpa riwayat memeriksa pesan
    “belum sampai 90 hari”.
    *Belum terbukti:* tes browser tidak dijalankan di mesin pengembang
    (Playwright tidak terpasang); hanya CI yang menjalankannya. Fixture
    browser jatuh pada hari terakhir bulan, jadi di browser jumlahnya selalu
    nol; hitungan bukan nol hanya diuji di tes unit. Kontras warna bagian
    baru tidak diukur terpisah; warnanya warna kartu yang sudah ada. Belum
    dicoba pada riwayat bank sungguhan, jadi belum diketahui seberapa dekat
    tebakan ini dengan belanja sebenarnya; pola rutin yang sudah dibuang
    MW-157a (terlewat satu periode penuh) dihitung sebagai belanja biasa.
    Pada data yang sangat banyak waktunya belum diukur di HP.

- [x] **MW-158 — Tanya Claude soal data Uangku**
  Untuk Actual ada beberapa server MCP buatan komunitas (mis.
  `s-stefanov/actual-mcp`) yang membuat Claude bisa membaca anggaran dan
  ditanyai dengan bahasa biasa. Data Uangku hanya ada di browser; salinannya
  di luar browser adalah cadangan lengkap `uangku-lengkap-YYYY-MM-DD-HHmm.json`
  (tanggal dan jam lokal dari `downloadBackup` di `src/App.tsx:76`, dipanggil
  dengan jenis `lengkap` di `src/App.tsx:295`; isi dari `src/lib/fullBackup.ts`).
  - [x] **a.** (S) Tombol "Salin ringkasan untuk AI" di Ringkasan: teks ringkas
    satu bulan per mata uang (pemasukan, pengeluaran per kategori, selisih,
    status anggaran, dan merchant teratas bila MW-147a sudah ada), dengan
    pratinjau sebelum disalin. Tanpa nomor rekening atau kartu dan tanpa nama
    orang: transfer dari atau ke orang lain ditulis "orang lain". Tidak ada
    permintaan jaringan.
    *Selesai:* `src/lib/aiSummaryText.ts` menyusun teks dari
    `buildCashflowReport` (pemasukan, pengeluaran, selisih, total per
    kategori), `categoryBudgetRows` + `budgetProgress` (anggaran: sisa, hampir
    habis, lewat), dan `merchantKey` (lima merchant teratas). Tombolnya ada di
    samping "Salin untuk SankeyMATIC" (`src/components/AiSummaryExport.tsx`,
    lewat prop `exportActions` di `CashflowOverview`) dan membuka pratinjau
    dulu; clipboard baru ditulis sesudah "Salin teks" ditekan. Saat nominal
    disamarkan, teks tidak tampil sampai diminta, tetapi tetap bisa disalin.
    Bila clipboard ditolak, teks dibuka untuk disalin manual. Hanya membaca
    data; tidak ada `fetch` atau permintaan lain.
    *Keputusan agen:* cakupannya bulan dan mata uang yang sedang dipilih,
    selalu untuk semua rekening dan e-wallet mata uang itu (tanpa dompet tunai)
    walau satu dompet sedang dilihat, sama dengan cakupan anggaran; nama
    dompet tidak ditulis karena bisa memuat nomor rekening. Merchant hanya
    diambil dari keterangan bank yang tertaut; catatan yang diketik sendiri
    tidak pernah dibaca, karena bisa berisi nama orang. Keterangan transfer
    (jenis `bank-transfer`, atau memuat kata seperti transfer, trsf, trf, tf,
    kirim, BI-FAST, havale, EFT, FAST, virman, gelen, giden) ditulis "orang
    lain"; tarik/setor tunai, biaya, dan cashback tidak dianggap merchant.
    Keterangan yang jenisnya tidak dikenali hanya dipakai sebagai merchant bila
    bentuknya memang keterangan toko (`Transaksi POS`, `Pembayaran dengan Jago
    Pay`, atau `İŞYERİ:`); keterangan lain seperti "Pembayaran ke ..." atau
    "ŞAHSA ÖDEME ..." bisa memuat nama orang, jadi tidak ditulis (tambahan
    tinjauan PR #222).
    Label dibersihkan dari karakter kontrol dan pemisah baris, paling panjang
    60 karakter. Tombol hanya muncul pada periode bulanan yang sudah dimulai,
    sama dengan tombol SankeyMATIC.
    *Tes:* modul belum ada pada uji awal. `src/lib/aiSummaryText.test.ts` (5
    tes): angka dan status anggaran yang dihitung tangan, bulan berjalan dan
    bulan kosong, penolakan bulan yang belum mulai, peringkat merchant dari
    POS Jago, Ziraat İŞYERİ, dan GoFood, transfer Jago dan BCA sintetis yang
    menjadi "orang lain", keterangan tak dikenali berisi nama orang yang tidak
    ikut, catatan manual berisi nama dan nomor HP yang tidak ikut, label panjang dengan baris baru, dan data yang tidak berubah.
    Menghapus saringan kata transfer, saringan keterangan tak dikenali, atau
    membaca catatan manual membuat tes merchant gagal. `npm test`: 2.301 tes di 113 file lulus (sebelumnya
    2.296 di 112); `npm run build` lulus. `tests/cashflow_browser.py` mendapat
    kasus `ai-summary-copy` (1440 terang, 390 gelap, 320 terang): isi
    pratinjau, clipboard kosong sebelum "Salin teks", teks yang disalin sama
    dengan pratinjau, tidak ada permintaan ke luar, tidak ada geser
    horizontal, mode nominal tersamar, dan tombol hilang pada "Seluruh
    catatan"; di layar lebar juga bulan lain dalam USD dengan satu dompet
    dipilih.
    *Belum terbukti:* tes browser tidak dijalankan di mesin pengembang
    (Playwright tidak terpasang); hanya CI yang menjalankannya. Belum dicoba
    dengan riwayat bank sungguhan, jadi pola transfer bank lain yang tidak
    memakai kata di atas bisa lolos sebagai merchant; nama merchant QRIS
    perorangan tetap tertulis karena memang nama tokonya. Belum dicoba
    menempelkan teksnya ke AI mana pun.
  - [x] **b.** (M) `tools/uangku-mcp/`, paket Node terpisah dari build, `tsconfig`,
    dan Vitest aplikasi: server MCP stdio dengan SDK MCP TypeScript resmi yang
    membaca cadangan `uangku-lengkap-*.json` terbaru dari folder yang diatur
    (`UANGKU_BACKUP_DIR`) lewat `parseRestoreFile`. Alatnya hanya membaca:
    `ringkasan_bulan`, `cari_transaksi`, `total_kategori`, dan `daftar_dompet`;
    file cadangan tidak pernah ditulis. Tes memakai cadangan sintetis. README
    memuat contoh `claude_desktop_config.json` untuk Windows dan menjelaskan
    bahwa hasil alat terkirim ke Claude saat ditanya.
    *Selesai:* `tools/uangku-mcp/` punya `package.json`, lockfile,
    `tsconfig.json`, dan konfigurasi Vitest sendiri; tidak ada berkas di luar
    folder itu yang berubah selain daftar ini. `src/cadangan.ts` memilih file
    terbaru dari tanggal dan jam di nama file dan membacanya lewat
    `parseRestoreFile`; `src/alat.ts` menghitung keempat jawaban dengan fungsi
    aplikasi (`buildCashflowReport`, `categoryBudgetRows`, `queryHistory`,
    `walletBalanceAt`, `currentCurrencyBalances`), jadi angkanya sama dengan
    Ringkasan; `src/server.ts` mendaftarkan empat alat dengan anotasi
    `readOnlyHint`. `npm ci` di folder itu sekaligus membuat `dist/server.js`
    (esbuild, satu file), yang ditunjuk `claude_desktop_config.json`.
    *Keputusan agen:* cadangan dibaca ulang pada setiap panggilan, supaya file
    yang baru disimpan langsung terpakai tanpa menyalakan ulang server. Setiap
    jawaban menyebut nama file dan waktu cadangannya. Masalah cadangan (folder
    belum diatur, file rusak, versi lebih baru) dijawab sebagai galat alat
    dalam Bahasa Indonesia, bukan server yang mati. Dompet tunai lama tidak
    ditampilkan dan transaksi sesudah hari ini tidak masuk saldo, sama seperti
    aplikasi. `cari_transaksi` paling banyak 100 baris dan `total_kategori`
    paling panjang 24 bulan per panggilan. Catatan dan deskripsi bank dikirim
    apa adanya tanpa penyamaran: entri ini hanya meminta README
    menjelaskannya, dan penyamaran adalah lingkup MW-158a. Tes berakhiran
    `.tes.ts` supaya tidak terambil `npm test` di akar repo, yang tidak
    memasang SDK MCP.
    *Tes:* di `tools/uangku-mcp`, `npm run check` lulus: `tsc`, 29 tes di 3
    file, dan build. Tesnya memakai cadangan sintetis di folder sementara:
    pemilihan file terbaru, format tersimpan versi 2 dan buku format lama,
    angka tiap alat yang dihitung tangan, saringan pencarian, galat, isi dan
    waktu ubah file yang tidak berubah sesudah semua alat dipanggil (termasuk
    file bertanda hanya-baca), dan satu tes yang menjalankan bundelnya sebagai
    proses tersendiri lewat stdio. Membalik urutan file atau menghapus
    saringan dompet tunai membuat 4 tes gagal. Di akar repo: 2.157 tes unit di
    96 file dan build lulus, jumlahnya sama dengan sebelum perubahan.
    *Belum terbukti:* belum dicoba di Claude Desktop sungguhan maupun dengan
    cadangan asli; yang diuji hanya klien SDK MCP di tes. CI tidak menjalankan
    tes paket ini: menambahkannya berarti mengubah `ci.yml`, di luar entri
    ini. Akibatnya perubahan di `src/lib` yang merusak paket ini baru ketahuan
    saat `npm run check` dijalankan di folder itu.

- [ ] **MW-159 — Angka target kebebasan finansial (titik crossover)**
  Laporan Crossover Point di Actual (eksperimental,
  `packages/desktop-client/src/components/reports/reports/Crossover.tsx`)
  memproyeksikan penghasilan pasif dari investasi, dengan perkiraan imbal hasil
  dan persentase tarik aman (bawaan 4%), sampai menutup proyeksi pengeluaran
  yang diambil dari median atau rata-rata pengeluaran historis. Actual juga
  punya laporan Monte Carlo (folder `reports/monte-carlo/` di tempat yang sama).
  - [x] **a.** (S–M) `src/lib/financialIndependence.ts` + tes dan satu kartu di
    Ringkasan per mata uang: angka target = median pengeluaran bulanan
    terkonfirmasi dari 12 bulan penuh terakhir × 12 ÷ 4%. Kategori Investasi
    (mis. pembelian reksa dana Bibit, `src/lib/jagoStatement.ts`) tidak dihitung
    sebagai biaya hidup. Bila datanya kurang dari 3 bulan: "belum cukup data".
    Labelnya jelas: patokan kasar, bukan saran keuangan.
    *Selesai:* `src/lib/financialIndependence.ts` memakai `buildMonthlyTrend`
    (13 bulan, bulan berjalan dibuang), jadi angkanya sama dengan baris
    "Pengeluaran" di Ringkasan: rekening dan e-wallet mata uang itu, hanya
    catatan terkonfirmasi, biaya transfer ikut, dompet tunai tidak. Pengeluaran
    berkategori "Investasi" (huruf besar/kecil dan spasi tepi diabaikan)
    dikurangkan per bulan. Target = median × 12 × 25 (sama dengan ÷ 4%),
    dihitung dengan `bigint` dan ditolak bila melewati batas aman. Kartu
    "Angka kebebasan finansial" (`src/components/FinancialIndependenceCard.tsx`)
    ada di bawah "Umur uang", mengikuti mata uang yang dipilih, bukan bulan atau
    dompet laporan. Kartu menulis median dan rentang bulannya, catatan
    "Patokan kasar, bukan saran keuangan", dan ikut tersamar saat nominal
    disembunyikan. Hanya membaca data; format data dan penyimpanan tidak
    berubah.
    *Keputusan agen (mudah dibatalkan):* bulan dihitung mulai bulan pertama
    dalam jendela 12 bulan yang punya pemasukan atau pengeluaran terkonfirmasi;
    bulan sesudahnya yang kosong tetap dihitung sebagai 0. Tanpa itu, pemakai
    baru yang mulai mencatat 4 bulan lalu mendapat median 0 dari 8 bulan
    kosong. "Kurang dari 3 bulan" berarti kurang dari 3 bulan penuh seperti itu.
    Median jumlah bulan genap = rata-rata dua bulan tengah, dibulatkan setengah
    ke atas. Bulan berjalan tidak dihitung walau hari ini tanggal terakhirnya.
    *Tes:* modul belum ada pada uji awal (2.301 tes di 113 file).
    `src/lib/financialIndependence.test.ts` (7 tes): median × 300 dengan bulan
    berjalan diabaikan, kurang dari 3 bulan, awal catatan dan bulan kosong,
    batas 12 bulan, kategori Investasi dengan huruf kecil dan spasi tetapi
    biaya transfer tetap ikut, dompet tunai/mata uang lain/"Perlu dicek"/pindah
    uang tidak ikut, median genap, dan data tidak berubah. Mematikan saringan
    Investasi, awal catatan, atau batas jendela masing-masing membuat 1, 6, dan
    5 tes gagal. `npm test`: 2.308 tes di 114 file lulus; `npm run build`
    lulus. `tests/cashflow_browser.py` mendapat kasus `fi-target` (1440 terang
    dan gelap, 390 terang, 320 gelap): angka dan dasar hitungan, pembelian
    reksa dana dan bulan berjalan tidak ikut, tetap sama saat bulan laporan
    diganti, tidak ada geser horizontal, nominal tersamar, dan di layar lebar
    USD dengan 2 bulan menjadi "Belum cukup data".
    *Belum terbukti:* tes browser tidak dijalankan di mesin pengembang
    (Playwright tidak terpasang); hanya CI yang menjalankannya. Belum dicoba
    dengan riwayat sungguhan; pengeluaran investasi yang tidak diberi kategori
    persis "Investasi" (mis. "Reksa dana") tetap terhitung sebagai biaya hidup.
  - [x] **b.** (L) — **butuh keputusan** pemilik: mencatat nilai investasi. Jenis
    dompet sekarang hanya bank, e-wallet, dan cash (`WalletKind` di
    `src/lib/finance.ts`), jadi ini perubahan format data. Sesudahnya: grafik
    crossover (nilai investasi × 4% ÷ 12 lawan pengeluaran bulanan) dengan
    perkiraan imbal hasil yang diketik pemilik.
    *Selesai:* `src/lib/investmentValues.ts` menyimpan satu nilai per mata uang
    di kunci sendiri `uangku:investments:v1`: nilai dalam satuan terkecil,
    perkiraan imbal hasil per tahun setelah inflasi (basis poin, 0–20%) dan
    tanggal diketik. Kunci baru ada sesudah nilai pertama disimpan dan dihapus
    bersama nilai terakhir. Validasinya ketat: mata uang tak dikenal, angka di
    luar batas, atau field tambahan ditolak, sehingga nilai yang tidak terbaca
    dikunci dan tidak ditimpa. Penulisan (`saveInvestmentValues`, lewat
    `src/hooks/useInvestmentValues.ts`) memegang `CATEGORY_LOCK` (kunci yang
    juga dipegang pemulihan lengkap), mengklaim teks yang dilihat formulir
    lewat `withMetadataClaims`, dan ditolak bila teks itu berubah di tab lain
    atau saat pemulihan sedang diperiksa. `crossoverProjection` menumbuhkan
    nilai sekali setahun tanpa setoran baru (`bigint`, pembulatan setengah ke
    atas, paling lama 50 tahun) dan mencari tahun pertama nilai ≥ median
    pengeluaran bulanan × 300. Kartu "Angka kebebasan finansial" mendapat
    bagian "Nilai investasi dan titik crossover": tombol Catat/Ubah nilai,
    formulir dua kolom (nilai dan imbal hasil %), Hapus nilai, baris nilai dan
    penghasilan pasif per bulan, kalimat tahun crossover, dan grafik SVG garis
    (penghasilan pasif lawan median pengeluaran putus-putus). Saat nominal
    disembunyikan, nominal dan grafik ikut hilang; tahunnya tetap. Di data
    contoh bagian ini tidak muncul.
    *Keputusan agen (mudah dibatalkan):* pemilik memutuskan 2 Desember 2026
    agar MW ini dikerjakan tanpa menunggu. Dipilih jalan yang paling aman
    bagi data: tidak menambah `WalletKind` dan tidak mengubah format buku
    atau cadangan, melainkan kunci terpisah seperti batas seluruh pengeluaran
    dan tanggal cek saldo. Versi lama aplikasi tidak membaca atau menulis
    kunci itu, jadi tidak bisa merusaknya; membatalkan cukup dengan membuang
    kode dan kuncinya. Nilainya diketik tangan dan tidak ikut file cadangan,
    seperti batas seluruh pengeluaran. Imbal hasil dimaknai setelah inflasi,
    jadi garis pengeluaran dibuat datar. Tanpa setoran bulanan: entri hanya
    meminta nilai investasi dan imbal hasil. Grafik menampilkan 30 tahun bila
    crossover tidak tercapai, dan sampai 5 tahun sesudah crossover (minimal
    10) bila tercapai.
    *Tes:* garis dasar 2.431 tes di 124 file. `src/lib/investmentValues.test.ts`
    (6 tes; modulnya belum ada sebelum perubahan): urutan serialisasi dan
    roundtrip, penolakan 18 bentuk tidak sah termasuk field tambahan,
    pembacaan teks persen dan nominal, simpan di bawah `CATEGORY_LOCK` dengan
    klaim, tanpa menulis ulang teks yang sama, hapus kunci saat kosong, buku
    tidak tersentuh, penolakan saat tab lain mengubah nilai, saat pemulihan,
    tanpa Web Locks, nilai tidak sah dan kuota penuh (penyimpanan tetap sama),
    serta proyeksi yang dihitung tangan (10% per tahun: tahun ke-5) dan batas
    angka aman. `src/components/FinancialIndependenceCard.test.tsx` (4 tes,
    keempatnya gagal sebelum perubahan kartu): tombol Catat, nilai dan
    crossover 12 tahun dengan grafik, nominal tersamar tanpa grafik, nilai
    tidak terbaca mengunci formulir, dan data contoh tanpa bagian ini.
    `npm test`: 2.441 tes di 126 file lulus; `npm run build` lulus.
    *Tinjauan:* tahun crossover dihitung dari tanggal nilai dicatat, tetapi
    kalimatnya selalu berkata "N tahun lagi" dan sumbu grafik "Sekarang";
    untuk nilai yang diketik tahun lalu angkanya jadi terlalu panjang. Kini
    bila tahun pencatatan bukan tahun ini, kalimatnya berkata "N tahun sejak
    nilai dicatat" dan sumbunya "Saat dicatat" / "N tahun sesudahnya"; tes
    kartu kelima menguji nilai bertanggal 2025. `npm test`: 2.442 tes di 126
    file lulus; `npm run build` lulus.
    `tests/cashflow_browser.py` mendapat kasus `fi-investment` (1440 terang,
    390 gelap, 320 terang): kunci belum ada, imbal hasil 25% ditolak tanpa
    menulis, simpan 40.000 TRY pada 5% menghasilkan isi kunci yang persis,
    penghasilan 13.333, crossover 9 tahun (sekitar 2035), grafik 14 tahun,
    kontras teks dan kolom, tidak ada geser horizontal, tetap sesudah muat
    ulang, Hapus nilai membuang kuncinya, dan byte buku tidak berubah.
    *Belum terbukti:* tes browser tidak dijalankan di mesin pengembang
    (Playwright tidak terpasang); hanya CI yang menjalankannya. Nilai
    investasi belum ikut file cadangan, jadi hilang bila data browser
    dihapus; tidak ada setoran rutin, inflasi terpisah, atau nilai per
    produk. Belum dicoba dengan data sungguhan atau pembaca layar.
  - [ ] **c.** (opsional, belakangan) Simulasi Monte Carlo; tidak sekarang.

- [x] **MW-160 — React Compiler untuk MW-112**
  Satu ketikan di kotak cari me-render ulang seluruh `App` dua kali (median
  160 ms pada CPU 4×, lihat MW-112). React Compiler 1.0 (stabil sejak Oktober
  2025) menambahkan memoization otomatis saat build; tanpa itu, state yang
  berubah me-render ulang komponennya beserta semua anaknya kecuali di-memo
  manual. `@vitejs/plugin-react` 6.3 mendukungnya lewat jalur Babel
  (`@rolldown/plugin-babel` dan `babel-plugin-react-compiler`); jalur Rust-nya
  masih eksperimental. Uangku masih memakai 6.1.2 (`react()` di
  `vite.config.ts`). Kerjakan sesudah MW-112c supaya hasilnya terukur.
  - [x] **a.** (S) Naikkan `@vitejs/plugin-react` ke 6.3.x dan nyalakan compiler
    jalur Babel dalam mode `annotation`, hanya untuk komponen berat yang
    ditandai `"use memo"` (mis. tabel transaksi dan Ringkasan). Catat ukuran
    `index.html` dan sampel ketikan MW-112c sebelum dan sesudah; tes browser di
    tiga mesin harus lulus.
    *Selesai:* `@vitejs/plugin-react` 6.3.1 dengan `@rolldown/plugin-babel`
    0.3.2, `babel-plugin-react-compiler` 1.0.0 dan `@babel/core` 7.29.16
    (semuanya hanya dipakai saat build). `vite.config.ts` menyalakan
    `reactCompilerPreset({ compilationMode: 'annotation' })`; berkas tanpa tanda
    tidak dilewatkan ke Babel. Yang ditandai: `TransactionTable` dan
    `CashflowOverview` (kartu arus kas di Ringkasan). Format data, penyimpanan
    dan teks UI tidak berubah.
    *Keputusan agen (mudah dibatalkan):* Babel 7, bukan 8. Dengan
    `@babel/core` 8.1.4 compiler menolak nilai bawaan pada parameter
    (`groupByDate = false`) dan melewati tabel tanpa pesan. Kunci cache
    penjelasan bank di tabel kini `metadata` yang diambil dari `data`, bukan
    `[data.metadata]` di atas closure yang memegang `data`: compiler menolak
    kunci yang lebih sempit daripada closure-nya. Perilakunya sama (indeks
    hanya dibangun ulang bila metadata berganti); tipe parameter
    `createBankEntryPresentationLookup` dan `indexBankWording` disempitkan ke
    `Pick<SourceDocument, 'metadata'>`. Membatalkan: hapus `reactCompiler` dari
    `plugins`; tanda `"use memo"` yang tertinggal tidak berpengaruh.
    *Ukuran:* `dist/index.html` 970.452 → 975.451 byte (+4.999; `gzip -9`
    280.287 → 283.089). Tanpa compiler, 6.3.1 menghasilkan ukuran yang sama
    dengan 6.1.2. Build bertambah kira-kira 1 detik.
    *Sampel ketikan (Chromium, 10.000 baris, PC yang sedang dipakai sesi lain):*
    sebelum, 5 sampel × 8 ketikan: median 20,95 ms, maksimum 52,6 ms. Tiga
    putaran bergantian, masing-masing 3 sampel × 8 ketikan: tanpa compiler
    median 26,75 / 38,25 / 20,6 ms, dengan compiler 28,65 / 35,45 / 37,9 ms.
    Selisih antarputaran lebih besar daripada selisih antarbuild, jadi tidak ada
    perbaikan yang terukur. Itu sesuai dugaan: tiap ketikan mengganti daftar
    baris, sehingga tabel tetap dihitung ulang, dan `LedgerApp` yang me-render
    dua kali tidak ikut dikompilasi. Bahan untuk MW-160b.
    *Tes:* `scripts/react-compiler.test.mjs` (4 kasus) mengompilasi setiap
    berkas bertanda dan gagal bila compiler melewatinya; pada induk 2 kasus
    gagal, dan dengan kunci `[data.metadata]` yang lama kasus ketiga gagal
    ("Existing memoization could not be preserved"). 2.179 tes unit di 98
    berkas dan build produksi lulus. Chromium lokal pada build ini: `cashflow`
    41/41, `browser_smoke` 39 skenario, `bank_description` 9/9, `ux` 27/27.
    *Belum terbukti:* Firefox dan WebKit (hanya CI), suite browser lain, HP
    fisik, dan angka ketikan pada mesin yang tenang atau CPU 4×.
  - [x] **b.** (S) Bila hasilnya nyata dan tes lulus, pindah ke mode penuh. Bila
    tidak, catat angkanya di entri ini dan tutup PR tanpa merge.
    *Selesai:* mode penuh dicoba dan diukur, hasilnya tidak nyata, jadi
    `vite.config.ts` tetap di mode `annotation` (MW-160a). Tidak ada kode
    aplikasi, konfigurasi build, format data, atau teks UI yang berubah; PR
    butir ini hanya mencatat angka di entri ini.
    *Keputusan agen (mudah dibatalkan):* tetap `annotation`. Percobaan mode
    penuh (`reactCompilerPreset()` tanpa `compilationMode`) tidak pernah
    dijadikan PR, jadi tidak ada PR yang perlu ditutup. Mencoba lagi: hapus
    `{ compilationMode: 'annotation' }` di `vite.config.ts`.
    *Kenapa tidak membantu:* pada mode penuh compiler mengompilasi 41 fungsi
    dan melewati 19 fungsi di 18 berkas tanpa menggagalkan build. Yang
    dilewati termasuk `LedgerApp` (`src/App.tsx`), komponen yang me-render
    ulang per ketikan: compiler 1.0.0 antara lain menolak `try` dengan `finally`
    atau tanpa `catch`, `throw` di dalam `try`, dan literal BigInt, dan
    semuanya dipakai di sana (22 penolakan dalam satu fungsi). Sisanya
    kebanyakan dialog dan form dengan pola `try/finally` yang sama, plus
    `Modal` dan `useUnloadWarning` yang membaca ref saat render.
    *Ukuran:* `dist/index.html` 975.451 → 1.004.412 byte (+28.961);
    `gzip -9` 282.307 → 294.712 (+12.405).
    *Sampel ketikan (Chromium, 10.000 baris, PC yang sedang dipakai sesi
    lain):* tiga putaran bergantian, masing-masing 3 sampel × 8 ketikan.
    Mode `annotation`: median 18,1 / 17,95 / 18,25 ms, maksimum 45,9 / 44,3 /
    46,6 ms. Mode penuh: median 19,1 / 18,0 / 34,7 ms, maksimum 50,3 / 46,2 /
    113,4 ms. Mode penuh tidak pernah lebih cepat. Batch 10 edit: median
    4.515 / 4.500 / 4.454 ms lawan 4.469 / 4.406 / 4.563 ms.
    *Tes:* tidak ada tes baru karena tidak ada kode yang berubah;
    `scripts/react-compiler.test.mjs` dari MW-160a tetap menjaga mode
    `annotation`. 2.179 tes unit di 98 berkas dan build produksi lulus pada
    konfigurasi yang dipertahankan. Pada build mode penuh hanya
    `performance_browser.py` yang dijalankan: semua sampel edit dan ketikan
    selesai dan byte sumber stabil. Di putaran pertama kedua build melewati
    batas jeda frame 250 ms (352,6 dan 343,8 ms); putaran kedua dan ketiga
    lulus.
    *Belum terbukti:* angka pada mesin yang tenang, CPU 4×, atau HP fisik;
    suite browser lain, Firefox, dan WebKit pada build mode penuh. Bila
    `LedgerApp` kelak dipecah sehingga bagian yang me-render ulang bebas dari
    `try/finally` dan BigInt, pengukuran ini layak diulang.

- [x] **MW-161 — Rekap 2026 ala "Wrapped"**
  Rekap setahun dalam kartu-kartu yang bisa digeser, siap sebelum 31 Desember
  2026 dan muncul di Ringkasan dari 1 Desember sampai 31 Januari. Memakai
  MW-147a (merchant), MW-149a (total per hari), dan MW-154a (umur uang).
  - [x] **a.** (M) `src/lib/yearRecap.ts` + tes, per mata uang: total pemasukan dan
    pengeluaran setahun, 5 kategori dan 5 merchant teratas, bulan dan hari
    paling boros, rentang terpanjang tanpa pengeluaran, serta umur uang akhir
    tahun bila ada. Selama tahunnya belum selesai, rekap menyebut sampai
    tanggal berapa datanya dihitung.
    *Selesai:* rekap per mata uang memakai pengeluaran harian MW-149a,
    kunci merchant MW-147a, dan umur uang MW-154a sampai akhir periode.
    Pengeluaran serta biaya mengikuti tanggal posting. Biaya masuk ke
    kategori Biaya transfer. Merchant memakai pokok belanja dan keterangan
    bank bila tersedia. Peringkat seri diurutkan menurut nama, periode puncak
    atau rentang seri memakai yang paling awal. Hari tanpa pengeluaran
    berarti tidak ada pengeluaran tercatat pada hari itu. MW-170 membatasi
    perhitungan ke masa sejak catatan pertama mata uang yang dipilih.
    *Tes:* suite awal gagal memuat modul yang belum tersedia. Tujuh kasus
    menguji periode dan jendela tampil, batas nominal aman, urutan peringkat,
    pengeluaran per mata uang, umur uang, hari kosong dan rentang di tepi.
    Setelah perbaikan tipe penghitung rentang, build produksi serta 2.039
    tes unit di 84 berkas lulus.
    *Belum terbukti:* dialog, navigasi kartu, dan tampilan di perangkat.
  - [x] **b.** (M) Dialog "Rekap 2026" dari Ringkasan dengan kartu yang bisa
    digeser, tanpa pustaka baru, dan mengikuti mode privasi (MW-153). Tidak ada
    unggah atau bagi otomatis; pengguna bisa mengambil tangkapan layar sendiri.
    *Selesai:* tombol di Ringkasan membuka enam kartu untuk semua rekening
    dalam mata uang terpilih. Kartu bisa digeser atau dijelajahi dengan tombol.
    Hitungan baru dilakukan ketika dialog dibuka. Jika total melampaui batas,
    pesan tampil di dialog dan Ringkasan tetap bisa dipakai.
    *Keputusan agen:* dialog hanya membaca preferensi opsional
    `uangku:privacy:v1` sejak render pertama dan menanggapi perubahan dari
    tab lain. Kunci absen, `off`, `false` atau `0` berarti tampil. Nilai lain
    atau akses ditolak berarti samarkan nominal serta nama kategori/merchant,
    termasuk untuk pembaca layar. Mata uang, tanggal dan jumlah hari tetap
    terbaca. Sakelar global yang memakai pilihan ini tercatat pada MW-153b.
    *Tes:* pada 1 Desember tombol gagal ditemukan sebelum perbaikan. Sesudah
    perbaikan satu alur Chromium memeriksa nominal, navigasi, Esc dan buka
    ulang dengan preferensi privasi. 2.039 tes unit di 84 berkas dan build lulus.
    *Belum terbukti:* matriks browser tema dan lebar layar ada pada MW-161c.
  - [x] **c.** (S) Tes browser 390 dan 1440, terang dan gelap.
    *Selesai:* empat kasus `recap-2026` di `tests/cashflow_browser.py`
    menggunakan jam sintetis dan kedua batas jendela tampil. Kasus mencakup
    navigasi enam kartu, tata letak, tanggal akhir perhitungan, mata uang
    tanpa transaksi, penyamaran sejak dialog dibuka dan perubahan dari tab lain.
    *Tes:* pada build MW-161a, uji 390 terang gagal mencari tombol 1 Desember.
    Pada build produksi MW-161b keempat kasus Chromium lulus, termasuk
    16 pembandingan byte catatan dan pemeriksaan nilai preferensi privasi.
    Nominal dan nama tersamar di DOM kartu dan snapshot aksesibilitas.
    2.039 tes unit di 84 berkas serta build produksi lulus.
    *Belum terbukti:* perangkat fisik, gestur jari dan pembaca layar manual.
    Pengujian lokal menggunakan viewport HP dan geser dengan pointer.

**Keputusan bagian H** (kolom **Siapa** sama artinya dengan tabel keputusan
bagian F):

| MW | Siapa | Pertanyaan |
|---|---|---|
| MW-152b | pemilik | File mati temuan knip boleh dihapus? Daftarnya dilaporkan dulu. |
| MW-154a | agen | FIFO per mata uang. Pokok movement keluar dan transfer ke luar kolam mengurangi dana tanpa menambah sampel. Dana dari luar mulai berumur saat diterima kolam. Lihat MW-169. |
| MW-159b | pemilik | Nilai investasi dicatat di Uangku (format data baru)? |
| MW-160b | agen | Pindah ke mode penuh React Compiler bila hasil ukurnya nyata. |

---

## Antrean per 26 November 2026

- [x] **MW-168 — Selaraskan antrean dengan kode di `f847251`**
  *Selesai:* prioritas, status, pemegang keputusan dan rujukan diperbarui.
  *Tes:* jumlah skrip dicocokkan dengan pemanggilan di `ci.yml`. Pemeriksaan
  tampilan serta batas buktinya dicatat pada MW-75.
  *Belum terbukti:* entri terbuka masih memerlukan pembuktian pada kandidat masing-masing.

Satu butir atau sub-butir per PR. Periksa kembali rujukan baris pada kandidat.
Lewati dan laporkan butir yang memerlukan perubahan format atau tempat data
atau kebijakan pembukuan.

1. **Bug dan keamanan data.** MW-136 → 118 → 126a → 120a → 120b → 117a →
   102b → 101 → 99 → 100c. Pada MW-136 batalkan hanya run PR tersusul dengan
   kunci nomor PR. Verifikasi pemanggilan CI oleh Publikasikan setelah merge.
   Untuk MW-101 hitung sidik dari teks yang benar-benar tersimpan.
2. **Fitur pilihan pemilik.** MW-147a → 147b → 147c (jenis `suggestions`) →
   149a → 154a → 161a → 161b → 161c →
   154b → 148a → 148b → 149b → 149c → 147d. Rekap 2026 ditargetkan terbit
   sebelum 31 Desember. Uji jendela 1 Desember–31 Januari dengan jam uji
   tersendiri (jam tetap tes lain 31 Oktober, tes performa memakai jam asli).
3. **Alat dan CI**, boleh diselipkan. MW-150a → 150b → 150c → 152a
   (laporan saja) → 151a (peringatan) → 140a → 140b → 142a → 141b → 141a
   (jalankan tes impor). Perubahan `ci.yml` atau `pages.yml` harus berurutan.
   Lanjut MW-156a → 144c → 155a → 155b → 61 → 62 → 63d → 73 → 65 → 68 → 121.
4. **Bila masih ada waktu.** MW-119 → 125 → 122 → 127 → 124a → 124b → 124c →
   117b. Kecepatan: MW-112c → 112a → 112b, ukur ulang garis dasar sesudah
   MW-162, lalu MW-111a. Fitur: MW-130a → 130b → 132a → 103 (permintaan
   hanya ke origin sendiri dan perbarui kalimat Privasi).
5. **Mode privasi sesudah MW-103 terbit.** Pada 28 November pemilik memberi
   pengecualian untuk kunci tampilan per browser `uangku:privacy:v1` dan
   menjadwalkan MW-153a → 153b → 153c di akhir antrean. Baca nilai secara
   sinkron saat render pertama dan catat cakupan penyamaran dialog di MW-153b.

**Menunggu pemilik atau bahan:** MW-19, 20, 70, 81, 92, 105b, 108, 109,
120c, 130d, 132b, 133, 134, 135, 139, 152b, 159b, 159c. MW-100d dan 104
menambah tempat penyimpanan dan juga menunggu pemilik.

**Ditunda:** MW-126b, 130c, 131, 114, 157, 158, 159a, 160, 105c, 105d,
106c, 107, 138, 141c, 141d, 142b, 142c, 143, 144a, 144b, 151b,
152c, 155c, 156b, 156c dan bagian CSS yang ditunda atau diusulkan dibuang di F7.

## Tambahan audit 28 November 2026

- [x] **MW-169 — Umur uang saat dana masuk atau keluar dari kolam rekening**
  *Selesai.* Arus keluar lewat `movement` atau transfer ke dompet di luar
  kolam mengambil dana dari ember FIFO tertua. Pokok arus itu tidak menambah
  jumlah pengeluaran yang dirata-rata. Biaya transfer tetap menjadi sampel
  tersendiri pada tanggal debit.
  *Keputusan agen (MW-154a).* Ukur umur sejak dana tersedia dalam rekening
  mata uang yang dipilih. Movement positif menutup defisit lebih dulu,
  kemudian sisanya mulai berumur pada tanggal transaksi. Transfer dari kas
  lama atau mata uang lain memakai tanggal kredit pada rekening tujuan.
  Tanggal posting yang belum diketahui tetap belum diketahui.
  *Tes.* Dalam dua riwayat sintetis, setiap bulan gaji 2.000 masuk tanggal
  1, sejumlah 1.000 keluar tanggal 2, lalu sepuluh belanja 100 menghabiskan
  sisanya pada tanggal 3–12. Sebelum perbaikan, Ringkasan dan Rekap 2026
  menunjukkan 190 hari untuk movement dan transfer ke kas lama. Nilai yang
  benar untuk keduanya adalah 7 hari (rata-rata 6,5, dibulatkan).
  *Belum terbukti.* Usia dana sebelum memasuki kolam serta urutan transaksi
  dalam satu hari ketika catatan hanya memuat tanggal.

- [x] **MW-170 — Hitung hari tanpa pengeluaran sejak catatan pertama mata uang**
  *Selesai.* Kartu Rekap 2026 mencari rentang tanpa pengeluaran sejak tanggal
  posting pertama di rekening mata uang terpilih, paling awal 1 Januari 2026.
  Jika belum ada transaksi bertanggal hingga batas rekap, kartu memberi tahu
  pengguna bahwa riwayatnya belum tersedia.
  *Keputusan agen.* Pemasukan, belanja, dan perpindahan dana dapat menjadi
  catatan pertama. Sisi transfer ikut pada tanggal posting rekening tersebut.
  Dompet kas lama berada di luar cakupan Rekap. Saldo awal tanpa tanggal
  serta tanggal transfer yang tidak diketahui tidak memulai hitungan.
  *Tes.* Pada batas 1 Desember, belanja pertama tanggal 1 November dahulu
  menghasilkan 304 hari. Hasil yang benar adalah 30 hari, dari 2 November
  hingga 1 Desember. Jika uang pertama masuk 1 November dan belanja baru
  terjadi 1 Desember, rentangnya 1–30 November. Tes juga mencakup mata uang
  kedua, biaya transfer, riwayat sebelum 2026, dan mata uang tanpa catatan.
  *Belum terbukti.* Hari tanpa pengeluaran tercatat hanya menggambarkan
  data yang dimasukkan pengguna. Transaksi di luar catatan tidak teramati.

- [x] **MW-171 — Lindungi catatan dari versi Uangku yang lebih baru saat dimuat**
  *Selesai.* Pembaca ledger tersimpan dan pembaca file cadangan mengenali
  penanda versi yang sama. Jika versinya lebih baru, layar terkunci menampilkan
  “Data ini dibuat oleh Uangku versi lebih baru. Muat ulang halaman.”
  Pengguna dapat memuat ulang atau mengunduh byte asli. Catatan serta jurnal
  pemulihan yang sudah ada dilindungi dari penulisan dan penghapusan.
  *Keputusan agen.* Saat versi baru datang dari tab lain, pengguna dapat
  mengunduh draf yang gagal ditulis dan byte asli secara terpisah. Isian
  formulir yang belum dikirim tetap ada dalam memori jika tab lain
  mengembalikan byte ledger semula. Pembacaan tidak menambah kunci browser.
  *Tes.* Pada induk MW-170, empat bentuk versi baru diakui sebagai kerusakan
  biasa. Regresi mencakup pembacaan awal dengan jurnal, upaya mengganti data
  dengan token yang cocok, pemulihan lengkap, draf konflik dan isian terbuka.
  Pengujian memeriksa pesan, byte unduhan, serta panggilan penulisan browser.
  *Belum terbukti.* Pengujian memakai penanda versi sintetis. Pembaca
  memeriksa penanda sampai batas JSON mentah 32 MiB yang berlaku untuk file
  cadangan. Struktur yang kelak dipakai Uangku belum diketahui.

## Audit mode privasi 29 November 2026

- [x] **MW-172 — Percobaan Web Lock per dokumen untuk tombol Kembali**
  Kandidat `e38c985` masih menampilkan nominal lama. PR #169 ditutup tanpa
  merge. Penyamaran saat Kembali tetap menjadi batas yang diketahui di
  MW-153c, bersama hasil piksel dan pengukuran dengan 10.000 entri.

- [x] **MW-173 — Jelaskan kapan menyalakan mode privasi sebelum meninggalkan tab**
  Kalimat panduan di awal dialog Privasi dan cadangan menjelaskan kapan layar
  lama dapat terlihat saat Kembali. Batas penyamaran tercatat di MW-153c.
  *Tes.* Pemeriksaan kalimat persis pada dialog desktop dan ponsel gagal di
  build induk. Kedua kasus memeriksa bahwa kalimat itu terlihat saat dialog dibuka.

## Tambahan 3 Desember 2026

- [x] **MW-174 — Isian samping ikut Cadangkan semuanya**
  Keputusan pemilik 3 Desember 2026: batas seluruh pengeluaran
  (`uangku:budget-total:v1`, MW-130d), kurs acuan
  (`uangku:reference-rates:v1`, MW-132b), dan nilai investasi
  (`uangku:investments:v1`, MW-159b) ikut file “Cadangkan semuanya” dan
  dipulihkan lagi oleh “Pulihkan”. Pemilik menyetujui perubahan isi file
  cadangan untuk ini.
  *Selesai.* File cadangan lengkap mendapat tiga bagian opsional,
  `totalBudgets`, `referenceRates`, dan `investmentValues`, sesudah
  `budgets` dan `templates`. Isinya teks kanonik yang sama dengan nilai
  tersimpan, dan bagian itu hanya ditulis bila nilainya ada, jadi file tanpa
  isian ini tetap sama byte demi byte dengan format sebelumnya; `version`
  tetap 1. Pembaca cadangan memeriksa tiap bagian dengan validator
  penyimpanannya sendiri; bagian yang rusak menolak seluruh file dengan
  kalimat “Bagian … di file cadangan ini rusak atau tidak dikenali, jadi file
  ini tidak dipulihkan. Isi browser tidak diubah.” Pemulihan lengkap menulis
  ketiganya di jalur yang sama dengan anggaran dan template: di bawah kedua
  Web Lock profil, dengan klaim metadata atas teks yang diganti, sesudah
  ledger dan kategori tersimpan lewat jurnal. Dialog pemulihan menyebut
  isian yang ikut diganti. “Uji file cadangan” (MW-105d) menyebut bagian
  itu dan ikut membandingkannya; cadangan berfrasa sandi (MW-108) membungkus
  teks yang sama; cadangan otomatis (MW-100d) ikut menulis ulang file sesudah
  batas, kurs, atau nilai investasi disimpan. Teks di pengelola kategori,
  kartu kurs acuan, kartu kebebasan finansial, dan README tidak lagi bilang
  isian ini tidak ikut cadangan. `saveReferenceRates` dan
  `saveInvestmentValues` pindah ke `src/lib/backupExtrasStore.ts` supaya
  pembaca cadangan tidak membuat siklus impor baru (gerbang
  `npm run arsitektur`).
  *Keputusan agen.* (1) File lama tanpa bagian baru: nilai di browser
  dibiarkan, sama dengan anggaran dan template. Karena bagian kosong tidak
  ditulis, cadangan dari browser tanpa isian juga membiarkan isian browser
  tujuan. Bagian kosong yang ada di file (`{}`) menghapus kunci, seperti
  simpanan biasa nilai itu. (2) Tiga isian ini ditulis sesudah titik commit
  ledger, seperti anggaran dan template; jurnal pemulihan tetap hanya
  mencakup ledger dan kategori. Penulisan yang ditolak browser meninggalkan
  nilai lama dan pesan “… belum tersimpan”, tanpa membatalkan pemulihan.
  (3) Nilai tersimpan yang tidak terbaca menolak “Cadangkan semuanya” dengan
  kalimat yang menyebut nilainya dan menunjuk “Cadangkan transaksi saja”,
  sama dengan anggaran yang rusak; nilainya tidak dilewati diam-diam.
  (4) `uangku:balance-checks:v1` (MW-116b) tidak diikutkan: keputusan
  pemilik hanya menyebut tiga kunci, MW-116b sengaja menyimpannya per
  browser (tanggal itu tentang cek di perangkat ini), dan menambah isi file
  cadangan menunggu pemilik. Kandidat MW lanjutan bila pemilik mau.
  (5) Kunci lain yang tidak ikut, dengan alasannya: tampilan dan perangkat
  (`uangku:theme:v1`, `uangku:privacy:v1`, `uangku:nickname:v1`,
  `uangku:preferences:v1` berisi mata uang dan dompet terakhir); status
  cadangan perangkat ini (`uangku:last-backup:v1`,
  `uangku:backup-reminder-dismissed:v1`, pegangan file cadangan otomatis di
  IndexedDB `uangku-auto-backup`); salinan IndexedDB MW-109b dan sakelarnya
  (`uangku:ledger-source:v1`); serta catatan pengaman internal
  (`uangku:full-restore:v1`, slot `uangku:full-restore-unreadable:v1:*`,
  `uangku:categories:v1:unreadable`).
  (6) Versi Uangku lama: file yang memuat bagian baru ditolak dengan kalimat
  umum “File ini bukan cadangan Uangku yang bisa dibaca…” (detail teknis:
  “field totalBudgets tidak didukung”), karena pembaca lama menolak bidang
  tak dikenal. Bentuk paling ramah yang mudah dipilih: bagian hanya ditulis
  bila ada isinya, jadi cadangan tanpa isian ini tetap terbaca versi lama.
  Menaikkan `version` akan membuat semua cadangan baru tak terbaca versi
  lama, jadi tidak dipilih.
  *Tes.* Unit: `fullBackup.test.ts` (byte-identik tanpa isian, urutan dan
  teks bagian, roundtrip, file lama, bagian rusak dan terlalu besar ditolak
  dengan kalimat yang sama), `persistence.test.ts` (Cadangkan semuanya →
  Pulihkan di profil lain → nilai dan file cadangan berikutnya sama, file
  lama membiarkan nilai, cadangan ditolak saat nilai tak terbaca, penulisan
  yang ditolak dilaporkan, serta tiga kunci baru di kasus MW-164c untuk tab
  basi), `backupFileCheck.test.ts`, `backupPassphrase.test.ts`, dan teks
  `CategoryManager.test.tsx`. Kasus baru gagal pada kode induk (20 gagal di
  lima berkas) dan lulus sesudahnya. Browser: `full_backup_browser.py`
  (dari `category_browser.py`) membawa tiga isian dari profil sumber ke
  profil tujuan lewat file, memeriksa kalimat dialog, dan menolak tiga
  bagian rusak tanpa menulis; `ux_browser.py` memeriksa file cadangan
  otomatis memuat ketiganya.
  *Belum terbukti.* Tes browser hanya berjalan di CI. Pemicu cadangan
  otomatis sesudah menyimpan kurs atau nilai investasi lewat formulirnya
  belum diuji di browser (kasus browser mengisi kunci langsung sebelum file
  dipilih). Perilaku versi lama dibaca dari kode `origin/main`
  (`sourceKeys` menolak bidang tak dikenal), tidak dijalankan pada build lama.

- [x] **MW-175 — Pembaruan dependensi mayor (Dependabot #209)**
  Dependabot mengusulkan `@babel/core` 7.29.16 → 8.1.3, `@types/node`
  24.10.0 → 26.6.11, dan `typescript` 5.9.3 → 7.0.2 (semuanya hanya dipakai
  saat build/tes). CI merah di `scripts/react-compiler.test.mjs`:
  `TransactionTable.tsx` gagal dikompilasi (“BuildHIR::lowerAssignment
  Expected object property value to be an LVal, got: AssignmentPattern”).
  *Selesai.* Ketiga paket kembali ke versi `main`; `package.json` dan
  `package-lock.json` sama persis dengan `main`. `.github/dependabot.yml`
  mendapat tiga pengecualian `ignore` dengan komentar alasannya.
  *Keputusan agen (mudah dibatalkan: hapus entri `ignore`).*
  (1) `@babel/core` 8 ditahan. `babel-plugin-react-compiler` 1.0.0 (versi
  stabil terbaru) bergantung pada `@babel/types` ^7 dan tidak mengenali AST
  Babel 8, jadi tabel transaksi tidak lagi dikompilasi (sama dengan temuan
  MW-160a pada 8.1.4). (2) `typescript` 7.0 ditahan (`>=7.0.0 <7.1.0`).
  TS 7.0 tidak punya API JavaScript yang dipakai dependency-cruiser:
  `npm run arsitektur` memeriksa 0 modul lalu lulus palsu (peringatan
  `missing-tsc-transpiler`, dukungan kembali mulai 7.1), dan `tsc -b` gagal di
  `src/lib/dialogHistory.ts:190` karena tipe `navigation` di lib DOM baru.
  Migrasi itu ditunda ke PR 7.1 nanti. (3) `@types/node` mayor ditahan supaya
  tetap sama dengan Node 24 di workflow; naikkan bersama `node-version`.
  *Ukuran:* tidak berubah, karena paketnya sama dengan `main`
  (`dist/index.html` 1.218.501 byte; gzip Vite 362,10 kB).
  *Tes.* `npm test` (133 berkas, 2600 kasus lulus), `npm run build`,
  `npx knip`, `npm run arsitektur` (306 modul). Dengan paket PR: tes compiler
  gagal di CI; lokal `tsc -b` gagal dan dependency-cruiser memeriksa 0 modul.
  *Belum terbukti.* Bentuk `ignore` baru terbukti saat Dependabot berjalan
  sesudah merge. `@types/node` 26 tidak dicoba terpisah dengan TS 5.9.

- [x] **MW-176 — Konflik “Jadikan aturan” saat tab lain mengubah kategori**
  Dugaan: di CI WebKit, `merchant-rule-conflict` (`tests/category_browser.py`)
  gagal sekali (run 47136750754 attempt 1, PR #210): dialog “Jadikan aturan”
  tertutup dengan “Aturan saran tersimpan.” padahal tab lain baru menulis
  pengaturan kategori. `merchant-rule-simple` juga pernah gagal
  `to_be_focused` di WebKit (run 47010302646 attempt 1).
  *Selesai.* Kesimpulan: kelemahan tes, bukan race di aplikasi.
  (1) Token tidak diperbarui diam-diam: `CategoryAutomation` menyimpan
  `basis` (pengaturan + teks mentah) sekali saat pratinjau dibuka
  (`useState`) dan mengirim `basis.raw` sebagai `expectedRaw`; event storage
  hanya mengubah prop `settingsRaw`, yang justru memblokir tombol
  (“Pengaturan kategori berubah…”). `basis` hanya berganti sesudah simpan
  aturan sendiri berhasil. (2) Tab yang tertinggal membaca teks lama di bawah
  `CATEGORY_LOCK` memang bisa terjadi di WebKit (sinkronisasi localStorage
  antarproses tidak seketika). Itu sebabnya setiap penulis kunci
  `uangku:categories:v1` di aplikasi (`useCategorySettings.save`,
  pemulihan cadangan, rollback jurnal pemulihan) memakai
  `withMetadataClaims`: ia mengklaim nama lock untuk teks yang diganti dan
  menahannya 30 detik, sehingga tab tertinggal ditolak dengan “Pengaturan
  berubah di tab lain”. (3) Tes lama menulis `localStorage.setItem` mentah
  tanpa klaim, sesuatu yang tidak pernah dilakukan aplikasi; saat WebKit
  terlambat menyampaikan tulisan itu, tab utama sah-sah saja menyimpan.
  Perbaikan tes: penulis tab kedua di `merchant-rule-conflict` kini meniru
  protokol aplikasi (klaim teks yang diganti, `PEER_CLAIMED_WRITE`), dan
  pembacaan akhir menunggu kondisi (`wait_for_function`), bukan sleep.
  Kasus baru `merchant-rule-conflict-stale-view`: tab utama dipaksa membaca
  teks lama (`STALE_VIEW`), tab kedua menyimpan lewat Kelola kategori yang
  asli; simpan aturan ditolak, pengaturan tab kedua utuh, dan sesudah tab
  utama mengejar, pratinjau menampilkan peringatan dan tombol simpan mati.
  Fokus: `HistoryRuleDialog` ditutup dengan `Modal`, yang saat dilepas
  mengembalikan fokus ke elemen yang fokus saat dialog dibuka. Fokus ke
  pilihan kategori sebelumnya dipasang dengan `requestAnimationFrame`, yang
  di WebKit bisa jalan sebelum cleanup itu dan lalu direbut. Kini fokus
  dipasang di `useEffect` `CategoryAutomation` sesudah `ruleSource` kosong;
  React menjalankan cleanup komponen yang dilepas sebelum efek baru pada
  commit yang sama. `nav()` di tes kini menunggu salah satu navigasi tampil
  dulu: tepat sesudah `page.reload()`, `.sidebar` belum ada sehingga tes
  memilih `.mobile-nav` di layar desktop (gagal lokal di WebKit pada
  `merchant-rule-capacity`/`-protected`).
  *Keputusan agen.* Tidak mengubah jalur simpan aplikasi, karena tidak ada
  celah yang ditemukan: semua penulis kunci kategori sudah berklaim dan
  token berasal dari saat pratinjau dibuka. Penulis mentah tanpa klaim
  (ekstensi, devtools) di luar jaminan aplikasi.
  *Tes.* Probe lokal (skrip sementara, tidak di-commit) dengan tab utama
  dipaksa tertinggal: penulis mentah tanpa klaim → aturan tersimpan dan
  kategori tab kedua hilang (WebKit dan Chromium), sama dengan gejala CI;
  penulis berklaim → “Pengaturan berubah di tab lain”, kategori tab kedua
  utuh. `npm run tes-browser -- --tanpa-build category_browser.py --only
  merchant-rule` dengan `UANGKU_BROWSER=webkit` lulus 8/8 lima kali
  berturut-turut sesudah perbaikan `nav()` (sebelumnya 4 dari 5 putaran
  gagal di `-capacity`/`-protected` karena `nav()`); Chromium 8/8 sekali.
  Seluruh `category_browser.py` di WebKit lokal: 55/57 sebelum perbaikan
  `nav()` (`merchant-rule-protected` dan `full-backup-desktop`), 57/57
  sesudahnya.
  Unit: tidak ada kasus baru; perilaku klaim untuk pembaca tertinggal sudah
  diuji `metadataClaims.test.ts`.
  *Belum terbukti.* Kegagalan fokus `merchant-rule-simple` tidak berhasil
  direproduksi lokal sebelum perbaikan, jadi penyebabnya disimpulkan dari
  kode (urutan rAF vs cleanup `Modal`), belum dibuktikan. Tidak ada tes unit
  komponen (repo tanpa DOM test). Firefox tidak dijalankan lokal.
  `full-backup-desktop` gagal sekali lokal di WebKit Windows (strict mode,
  dua tombol “Pulihkan cadangan”), lulus di putaran berikutnya; di luar MW
  ini dan tidak diselidiki.

## Tambahan 15 Desember 2026

- [x] **MW-177 — Saran kategori dari riwayat langsung saat impor mutasi**
  Permintaan pemilik 15 Desember 2026: transaksi dari mutasi otomatis dapat
  kategori. Aturan kata kunci dan pola bank sudah mengisi kategori ketika file
  dibaca, tetapi kategori yang belajar dari riwayat (MW-147) baru muncul lewat
  tombol “Isi kategori otomatis” sesudah impor disimpan. Sesuai aturan bagian
  H, saran riwayat tetap saran dan tidak terisi sendiri (kecuali MW-177d
  disetujui pemilik).
  - [x] **a.** (S) `src/lib/importHistorySuggestions.ts` + tes: saran kategori
    dari riwayat tersimpan untuk baris pratinjau impor. Bukti sama dengan
    MW-147b (pemasukan/pengeluaran berkategori di luar dompet cash dan arsip,
    5 terbaru dalam 180 hari sampai tanggal baris, minimal 3 sama). Baris
    yang memenuhi syarat: baru, bukan transfer atau perpindahan dana, tidak
    cocok aturan, dan kategorinya masih kosong atau hanya kategori umum
    (`fallbackCategory`, mis. “Lainnya” pada Jago).
    *Selesai:* fungsi baca-saja; baris file itu sendiri tidak dihitung
    sebagai bukti. Belum dipakai UI.
    *Tes:* 5 kasus sintetis lulus; 2.617 tes unit di 136 berkas, build,
    knip, dan aturan arsitektur lulus.
    *Belum terbukti:* keterangan bank nyata selain format sintetis.
  - [x] **b.** (S–M) Pratinjau impor menampilkan “Saran dari riwayat:
    <kategori>” beserta alasannya pada baris yang memenuhi syarat. Tombolnya
    mengisi kategori baris itu; tanpa diklik kategori tidak berubah.
    *Selesai:* saran dihitung sekali saat file dibaca (bukan tiap render,
    karena indeks riwayat bisa besar) dan dibuang bersama pratinjau. Saran
    hilang bila baris sudah diberi kategori lain, punya saran aturan, sudah
    diimpor, atau menunggu keputusan sumber. Ringkasan pratinjau menyebut
    jumlah mutasi yang punya saran. Dengan mode privasi, alasan (berisi nama
    merchant) disembunyikan, sama seperti saran aturan.
    *Tes:* kasus `import-history-desktop` dan `import-history-mobile-dark` di
    `tests/category_browser.py` (impor Ziraat sintetis). Unit 2.617 tes di 136
    berkas, build, knip, dan aturan arsitektur lulus lokal.
    *Belum terbukti:* tes browser tidak dijalankan lokal (Playwright Python
    belum terpasang di sesi agen); buktinya dari CI di PR ini.
  - [x] **c.** (S) Ringkasan sesudah impor: bila catatan baru masih ada yang
    belum berkategori, tombol “Isi kategori otomatis” membuka dialog yang
    sudah ada (`CategoryAutomation`).
    *Selesai:* tombol muncul di panel hasil impor (impor mutasi dan catatan
    biasa) hanya bila ada catatan baru yang kategorinya masih kosong, dan
    memakai pembuka dialog yang sama dengan tombol di halaman Transaksi
    (data terbaru, cakupan semua periode). Tombol mati selama penyimpanan
    belum aman; tidak tampil saat pengaturan kategori sedang dipulihkan.
    *Tes:* lanjutan kasus `import-history-*` di `tests/category_browser.py`:
    tombol tampil, dialog terbuka, ditutup tanpa mengubah penyimpanan.
    *Belum terbukti:* tes browser tidak dijalankan lokal; buktinya dari CI.
  - [x] **d.** **butuh keputusan pemilik** (kebijakan kategori): saran riwayat
    yang sangat kuat (mis. 5 dari 5 transaksi terakhir) langsung mengisi
    kategori saat file dibaca, tetap bisa diubah sebelum Simpan. Ini
    mengubah aturan bagian H, jadi tidak dikerjakan tanpa jawaban pemilik.
    *Keputusan:* pemilik memilih “Isi otomatis” (15 Desember 2026); catatan
    pengecualian ditambahkan di bagian H (MW-147).
    *Selesai:* `importHistorySuggestions` menandai saran `strong` bila 5 dari
    5 transaksi terakhir (dalam 180 hari) sama. Pratinjau mengisi kategori
    baris itu saat file dibaca, menggantikan kategori umum
    (`fallbackCategory`), dan menulis “Riwayat saat dibaca: …”. Ringkasan
    menyebut jumlahnya. Saran yang lebih lemah tetap tombol. Tidak ada yang
    tersimpan sebelum Simpan.
    *Tes:* unit `strong` (5 dari 5, 4 dari 5, satu di luar 180 hari); kasus
    browser `import-history-*` diperluas dengan merchant 5 dari 5.
    *Belum terbukti:* tes browser tidak dijalankan lokal; buktinya dari CI.

- [x] **MW-178 — Daftar utang dan cicilan**
  Permintaan pemilik 15 Desember 2026 (ide 1 dari daftar ide app keuangan
  lain): paylater, pinjaman online, dan cicilan kartu dicatat dengan sisa,
  jatuh tempo berikutnya, dan perkiraan lunas.
  - [x] **a.** (M) Kartu “Utang dan cicilan” di Ringkasan. Utang disimpan di
    kunci sendiri `uangku:debts:v1` (pola MW-159b: validasi ketat, disimpan
    di bawah kunci kategori, ditolak saat jurnal pemulihan ada, kunci dihapus
    bila daftar kosong). Tiap utang: nama, mata uang, cicilan per bulan,
    jumlah cicilan, sudah dibayar, tanggal jatuh tempo. Menampilkan total sisa
    dan cicilan per bulan per mata uang, tanda “Terlambat”, grafik sisa utang
    sampai nol, dan hitungan “kalau bayar lebih tiap bulan, lunas kapan”.
    “Sudah bayar” hanya menghitung cicilan; transaksi tetap dicatat sendiri.
    Mode sembunyikan nominal menyembunyikan nama, angka, dan grafik.
    *Keputusan:* bunga tidak dihitung terpisah (sisa = cicilan × cicilan
    belum dibayar); daftar ikut “Cadangkan semuanya” sejak c.
    *Tes:* 17 tes unit baru (`src/lib/debts.test.ts`,
    `src/components/DebtsCard.test.tsx`); kasus browser `debts-*` di
    `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.
  - [x] **b.** (S–M) Cicilan yang belum dibayar sampai akhir bulan
    (termasuk yang terlambat dari bulan sebelumnya) tampil di “Rutin bulan
    ini” sesudah rutin, dengan jatuh tempo, nominal, dan tanda “Terlambat”.
    Hanya cicilan berikutnya dari tiap utang punya tombol “Sudah bayar”, yang
    sama seperti di kartu utang: hanya menghitung cicilan, transaksi tetap
    dicatat sendiri. Panel juga muncul bila hanya ada cicilan; tidak muncul
    di data contoh. Mode privasi menyembunyikan nama utang dan nominal.
    *Tes:* tes unit `installmentsDueThisMonth` di `debts.test.ts` dan
    `src/components/MonthlyRoutines.test.tsx`; kasus browser
    `safe-to-spend-*` menandai cicilan dari panel rutin.
    *Belum terbukti:* tes browser hanya dijalankan di CI.
  - [x] **c.** (S) Daftar utang ikut file “Cadangkan semuanya” sebagai
    bagian opsional `debts` (pola MW-174: ditulis hanya bila ada isinya,
    dengan teks yang sama seperti kunci `uangku:debts:v1`, sehingga file tanpa
    utang tetap sama byte demi byte dengan format sebelumnya). “Pulihkan
    semuanya” menggantinya; cadangan lama tanpa bagian itu membiarkan daftar
    di browser. Bagian yang rusak menolak seluruh file dengan kalimatnya
    sendiri; daftar tersimpan yang tak terbaca menolak pembuatan cadangan.
    Uji file cadangan dan dialog pemulihan menyebut “daftar utang”; cadangan
    otomatis ditulis ulang setelah daftar disimpan.
    *Keputusan pemilik 15 Desember 2026:* “Masukin ke cadangan”, lalu
    “Semuanya ke file cadangan” (data fitur baru berikutnya juga ikut).
    *Tes:* tes unit di `fullBackup.test.ts`, `backupFileCheck.test.ts`,
    `persistence.test.ts`; `tests/full_backup_browser.py` dan cadangan
    otomatis di `tests/ux_browser.py` ikut memuat daftar utang.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [ ] **MW-179 — Angka “aman dibelanjakan hari ini”**
  Permintaan pemilik 15 Desember 2026 (ide 2 dari daftar ide app keuangan
  lain): satu angka per hari di Ringkasan yang gampang dibaca sebelum jajan.
  - [x] **a.** (M) Kartu “Aman dibelanjakan hari ini” sesudah ringkasan arus
    rekening: saldo rekening dan e-wallet hari ini (tanpa cash), dikurangi
    pengeluaran “Rutin bulan ini” yang belum dicatat (bernominal tetap,
    mata uang yang sama) dan cicilan MW-178 yang belum ditandai dibayar
    sampai akhir bulan (termasuk yang terlambat), dibagi sisa hari termasuk
    hari ini. Bila saldo kurang, kartu menyebut kekurangannya dan angkanya 0.
    Daftar “Yang disisihkan” bisa dibuka. Hanya baca; tidak ada yang dicatat.
    Daftar utang yang disimpan di tab yang sama langsung ikut terhitung.
    *Keputusan:* pemasukan yang belum masuk tidak dihitung (hanya uang yang
    sudah ada); rutin tanpa nominal tetap dan transfer tidak disisihkan; pola
    “Kelihatannya rutin” tidak ikut agar tidak dobel dengan rutin.
    *Tes:* 9 tes unit baru (`src/lib/safeToSpend.test.ts`,
    `src/components/SafeToSpendCard.test.tsx`); kasus browser
    `safe-to-spend-*` di `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.
  - [x] **b.** (S) Target tabungan MW-182 ikut disisihkan: uang yang sudah
    ditandai untuk target dengan mata uang yang sama, ditambah setoran bulan
    ini yang belum ditandai (untuk target yang lewat tanggal: seluruh
    kekurangannya). Baris “Sudah ditandai untuk target tabungan” dan
    “Setoran target bulan ini yang belum ditandai” hanya muncul bila ada
    isinya; setoran muncul di “Yang disisihkan” sebagai “Target”.
    *Keputusan agen (mudah dibatalkan):* uang yang sudah ditandai ikut
    dikurangi, karena masih ada di saldo tetapi sudah punya tujuan.
    *Tes:* tes unit di `safeToSpend.test.ts` dan
    `SafeToSpendCard.test.tsx`; kasus browser `savings-goals-*` memeriksa
    angka di kartu aman dibelanjakan sebelum dan sesudah setoran ditandai.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [x] **MW-180 — Daftar “Transfer antar dompet”** (S–M)
  Permintaan pemilik 15 Desember 2026: uang yang cuma numpang lewat di
  rekening Rupiah jangan dihitung pemasukan atau pengeluaran. Transfer dan
  pemasangan dua mutasi sudah ada, tetapi hanya satu baris sekaligus lewat
  formulir “Cek transaksi ini”.
  *Selesai:* `src/lib/transferPairFinder.ts` mencari pasangan di seluruh buku:
  satu catatan keluar dan satu masuk, nominal sama, mata uang sama, dompet
  berbeda (bukan cash, bukan arsip, bukan baris baca-saja), selisih tanggal
  paling lama 3 hari. Yang ikut: “Perlu dicek”, perpindahan dana, dan juga
  pemasukan/pengeluaran yang sudah dikonfirmasi (sumber kebisingan utama).
  Tiap catatan dipakai sekali, tanggal terdekat dulu; pasangan yang punya
  calon lain diberi tanda “Pastikan pasangannya benar”. Halaman Dompet
  menampilkan pemberitahuan jumlah pasangan; “Periksa” membuka daftar.
  “Gabung jadi transfer” memakai perintah pasangan yang sama dengan formulir
  (`saveTransferEntry`), jadi sumber bank, anotasi, dan tanggal kedua sisi
  tetap tercatat. “Bukan transfer” hanya menyembunyikan pasangan sampai
  halaman dimuat ulang.
  *Keputusan agen (mudah dibatalkan):* daftar “Bukan transfer” tidak
  disimpan, supaya tidak ada kunci penyimpanan baru tanpa pemilik. Data
  contoh tidak diberi pemberitahuan.
  *Tes:* 7 kasus unit sintetis (`transferPairFinder.test.ts`), termasuk
  laporan arus: pemasukan dan pengeluaran 100.000 jadi 0 sesudah digabung.
  Kasus browser `transfer-pairs-join-and-skip` di `tests/wallet_browser.py`.
  *Belum terbukti:* tes browser tidak dijalankan lokal (Playwright Python
  tidak terpasang di sesi agen); buktinya dari CI. Transfer beda mata uang
  tidak dicari.

- [x] **MW-181 — Selisih “Cek saldo” bisa jadi satu baris pengeluaran** (S)
  Permintaan pemilik 15 Desember 2026: ada aplikasi wallet tanpa mutasi.
  Cukup ketik saldo sekarang, selisihnya jadi satu baris “pengeluaran
  wallet” dengan kategori yang bisa diubah.
  *Selesai:* `src/lib/balanceDifference.ts` mengubah cek saldo baru menjadi
  pengeluaran (saldo turun) atau pemasukan (saldo naik) dengan nominal
  selisih, tanggal hari ini, kategori pilihan, dan keterangan bawaan
  “Selisih saldo <nama dompet>”. Formulir Cek saldo memberi pilihan
  “Selisihnya dicatat sebagai” (Pengeluaran/Pemasukan atau Penyesuaian
  saldo) dan pilihan “Kategori selisih”. Saldo dompet sesudah disimpan tetap
  sama dengan angka yang diketik. Cek saldo yang sudah ada dan mengubah cek
  lama tidak berubah. Sesudah cek saldo baru tersimpan, tanggal cek dicatat
  di kunci MW-116b yang sama, karena saldo saat itu cocok dengan catatan.
  *Keputusan agen (mudah dibatalkan):* dompet jenis e-wallet bawaannya
  “Pengeluaran/Pemasukan”; bank dan lainnya tetap “Penyesuaian saldo”.
  Kategori bawaan “Lainnya” bila ada. Simpan ulang dari tab lain tidak
  menerapkan ulang selisih ini, karena nominalnya bergantung pada saldo yang
  dilihat formulir.
  *Tes:* 4 kasus unit sintetis (`balanceDifference.test.ts`), termasuk saldo
  akhir sama dengan angka diketik dan laporan arus menghitung 120.000 sebagai
  pengeluaran. Kasus browser `ewallet-balance-check-counts-difference` di
  `tests/wallet_browser.py`.
  *Belum terbukti:* tes browser tidak dijalankan lokal; buktinya dari CI.

- [x] **MW-182 — Target tabungan dengan tanggal**
  Permintaan pemilik 15 Desember 2026 (ide 3 dari daftar ide app keuangan
  lain): target seperti tiket pulang atau biaya ikamet, dengan jumlah yang
  perlu disisihkan tiap bulan dan status sesuai jadwal, lebih cepat, atau
  telat. Uangnya tidak dipindah, hanya ditandai dari saldo rekening.
  - [x] **a.** (M) Kartu “Target tabungan” sesudah daftar utang. Tiap target
    punya nama, mata uang, jumlah, yang sudah disisihkan, dan tanggal target;
    disimpan di kunci sendiri `uangku:savings-goals:v1` (paling banyak 50
    target, 32 KiB). Rencana lurus dari bulan target dibuat sampai bulan
    tanggal target: “Sisihkan X/bulan selama N bulan”, status Tercapai,
    Lebih cepat, Sesuai jadwal, Telat, atau Lewat tanggal, garis putus-putus
    jadwal dan titik posisi sekarang. “Tambah setoran” hanya menandai
    (tidak ada transaksi yang dibuat). Jumlah yang ditandai per mata uang
    dibandingkan dengan saldo rekening dan e-wallet sekarang (tanpa cash),
    dengan peringatan bila lebih besar. Mode privasi menyembunyikan nama,
    jumlah, dan grafik. Target ikut “Cadangkan semuanya” dan pemulihannya.
    *Keputusan pemilik 15 Desember 2026:* “Semuanya ke file cadangan”.
    *Keputusan agen (mudah dibatalkan):* bulan pertama rencana adalah bulan
    target dibuat dan tetap sama saat diubah; target baru tidak boleh
    bertanggal lewat; setoran berhenti di jumlah target.
    *Tes:* tes unit sintetis (`src/lib/savingsGoals.test.ts`,
    `src/components/SavingsGoalsCard.test.tsx`), cadangan lengkap di
    `fullBackup.test.ts` dan `persistence.test.ts`; kasus browser
    `savings-goals-*` di `tests/cashflow_browser.py`, serta isian baru di
    `tests/full_backup_browser.py` dan `tests/ux_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.
  - [x] **b.** (S) Tagihan tahunan (misalnya langganan setahun) sebagai
    target yang berulang tiap tahun. Begitu tanggal target lewat, baris
    target punya tombol “Ulangi tahun depan”: tanggalnya maju satu tahun
    (29 Februari jadi 28 Februari; maju terus sampai tidak lewat lagi),
    jumlah target tetap, yang sudah disisihkan kembali ke 0, dan rencananya
    mulai bulan ini. Format penyimpanan tidak berubah.
    *Keputusan agen (mudah dibatalkan):* tombol, bukan otomatis, supaya
    target sekali pakai tidak ikut berulang; setoran mulai dari 0 karena
    uang tahun lalu sudah dibayarkan; uang di dompet tidak disentuh.
    *Tes:* tes unit sintetis (`src/lib/savingsGoals.test.ts`,
    `src/components/SavingsGoalsCard.test.tsx`); kasus browser
    `savings-goals-*` di `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [x] **MW-183 — Siklus kartu kredit**
  Permintaan pemilik 15 Desember 2026 (ide 4 dari daftar ide app keuangan
  lain): kartu kredit punya tanggal cetak tagihan dan tanggal jatuh tempo,
  supaya tagihan yang harus dibayar terpisah dari belanja berjalan.
  - [x] **a.** (L) Kartu “Kartu kredit” sesudah target tabungan. Kartunya
    tetap dompet biasa (belanja dicatat sebagai pengeluaran dari dompet itu,
    pembayaran sebagai transfer ke dompet itu); pengaturannya disimpan di
    kunci sendiri `uangku:credit-cards:v1` (dompet, tanggal cetak, tanggal
    jatuh tempo; paling banyak 20 kartu, 16 KiB). Tagihan = utang kartu pada
    akhir tanggal cetak terakhir; pembayaran sesudah tanggal cetak mengurangi
    tagihan dulu, lalu belanja berjalan. Ditampilkan: tagihan dicetak,
    sudah dibayar sejak cetak, sisa tagihan dan jatuh temponya (Belum
    dibayar, Lunas, Terlambat, Tidak ada tagihan), serta belanja berjalan
    yang masuk tagihan berikutnya. Bulan pendek memakai tanggal terakhirnya.
    Mode privasi menyembunyikan nama dompet dan jumlah. Pengaturan ikut
    “Cadangkan semuanya” dan pemulihannya. Format buku besar tidak berubah.
    Bagian “Kartu kredit” ditambahkan di Panduan.
    *Keputusan pemilik 15 Desember 2026:* “Pengaturan terpisah”, dan
    “Semuanya ke file cadangan”.
    *Keputusan agen (mudah dibatalkan):* jatuh tempo adalah tanggal jatuh
    tempo pertama sesudah tanggal cetak; tanggal cetak dan jatuh tempo harus
    berbeda; dompet cash tidak bisa dipilih.
    *Tes:* tes unit sintetis (`src/lib/creditCards.test.ts`,
    `src/components/CreditCardsCard.test.tsx`), cadangan lengkap di
    `fullBackup.test.ts` dan `persistence.test.ts`; kasus browser
    `credit-cards-*` di `tests/cashflow_browser.py`, serta isian baru di
    `tests/full_backup_browser.py` dan `tests/ux_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.
  - [x] **b.** (S) Sisa tagihan kartu ikut disisihkan di “Aman
    dibelanjakan” dan muncul di “Rutin bulan ini”.
    Diperiksa saat polish: dompet kartu adalah dompet biasa yang saldonya
    minus, jadi utang kartu sudah mengurangi saldo rekening yang dipakai “Aman
    dibelanjakan hari ini”. Menyisihkan tagihannya lagi berarti dihitung dua
    kali, jadi yang dibuat adalah satu baris di kartu itu yang menyebut bahwa
    utang kartu kredit mata uang itu sudah mengurangi saldo. Jatuh tempo
    tagihan sudah muncul di “Akan datang” (MW-194a), jadi tidak ditambahkan ke
    “Rutin bulan ini”, yang berisi template.
    *Keputusan agen (mudah dibatalkan):* tidak ada angka tagihan di baris itu,
    supaya tidak terbaca sebagai pengurang kedua.
    *Tes:* `src/components/SafeToSpendCard.test.tsx`; kasus browser
    `credit-cards-*` di `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [x] **MW-184 — Kekayaan bersih**
  Permintaan pemilik 15 Desember 2026 (ide 5 dari daftar ide app keuangan
  lain): satu angka kekayaan bersih dari semua saldo, nilai investasi, dan
  aset lain dikurangi utang, dengan grafik bulanan.
  - [x] **a.** (M) Kartu “Kekayaan bersih” sebelum daftar utang. Per mata
    uang (tidak dikonversi): saldo semua dompet pada hari ini, termasuk
    tunai, ditambah nilai investasi MW-159b dan aset lain, dikurangi sisa
    utang MW-178. Aset lain (misalnya emas atau kripto) diketik sendiri:
    nama, mata uang, nilai sekarang, tanggal dicatat; disimpan di kunci
    sendiri `uangku:assets:v1` (paling banyak 50 aset, 16 KiB). Bila salah
    satu isian tersimpan tidak terbaca, totalnya tidak dihitung. Mode privasi
    menyembunyikan nama aset dan jumlah. Aset ikut “Cadangkan semuanya” dan
    pemulihannya; bagian “Kekayaan bersih” ditambahkan di Panduan.
    *Keputusan pemilik 15 Desember 2026:* “Semuanya ke file cadangan”.
    *Keputusan agen (mudah dibatalkan):* dompet tunai ikut dihitung; dompet
    yang saldonya tidak diketahui pada hari ini membuat total mata uang itu
    “Belum dapat dihitung”.
    *Tes:* tes unit sintetis (`src/lib/assets.test.ts`,
    `src/lib/netWorth.test.ts`, `src/components/NetWorthCard.test.tsx`),
    cadangan lengkap di `fullBackup.test.ts` dan `persistence.test.ts`; kasus
    browser `net-worth-*` di `tests/cashflow_browser.py`, serta isian baru di
    `tests/full_backup_browser.py` dan `tests/ux_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.
  - [x] **b.** (M) Grafik kekayaan bersih per bulan: saldo akhir bulan dari
    buku besar, ditambah catatan bulanan nilai investasi dan aset lain.
    Riwayat nilai baru di kunci sendiri `uangku:value-history:v1` (paling
    banyak 1.200 baris, 128 KiB): satu baris per mata uang per bulan berisi
    nilai investasi, aset lain, portofolio (nilai dan modal), dan sisa utang
    yang tampil hari itu, dengan tanggalnya. Kartu menulis baris bulan ini
    hanya kalau angkanya berubah; bulan baru yang sama dengan bulan sebelumnya
    tidak ditulis (dibawa). Mata uang yang hanya punya saldo dompet tidak
    memulai riwayat, karena saldo dompet dihitung dari buku besar. Kartu
    menampilkan “Per bulan” 12 bulan terakhir sejak riwayat dimulai, dengan
    batang dan jumlah; mode privasi menyembunyikan jumlahnya. Riwayat ikut
    “Cadangkan semuanya” dan pemulihannya; catatan di bagian Panduan
    “Kekayaan bersih”.
    *Keputusan pemilik 22 Desember 2026:* “Simpan riwayatnya” (format simpan
    baru ini atas pilihan pemilik); “Semuanya ke file cadangan”.
    *Keputusan agen (mudah dibatalkan):* grafik dimulai dari bulan pertama
    yang tercatat, tidak menebak bulan sebelumnya; satu baris per bulan.
    *Tes:* `src/lib/valueHistory.test.ts`, `NetWorthCard.test.tsx`,
    `fullBackup.test.ts`, `persistence.test.ts`; isian baru di
    `tests/full_backup_browser.py` dan `tests/ux_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI; belum dicoba di
    iPhone, iPad, atau Safari asli.

- [x] **MW-185 — Catat cepat dari iPhone**
  Permintaan pemilik 15 Desember 2026 (ide 6 dari daftar ide app keuangan
  lain): alamat khusus yang membuka formulir transaksi terisi, untuk app
  Pintasan, ditambah pintasan di ikon aplikasi.
  - [x] **a.** (S) Alamat `#/catat?jenis=…&nominal=…&kategori=…&catatan=…&dompet=…`
    membuka formulir pengeluaran atau pemasukan baru yang terisi, dengan
    pemberitahuan “Formulir diisi dari alamat Catat cepat”. Nama kategori dan
    dompet dicocokkan tanpa membedakan huruf besar; yang tidak cocok, nominal
    yang tidak terbaca, dan jenis yang tidak dikenal disebutkan sebagai
    peringatan dan tidak ditebak. Alamat langsung dikembalikan ke halaman
    biasa, jadi muat ulang atau Kembali tidak membuka formulir lagi; tidak ada
    yang tersimpan sebelum Simpan ditekan, dan rutin tidak ikut ditandai.
    Manifest punya `shortcuts` “Catat pengeluaran” dan “Catat pemasukan”.
    Bagian Panduan “Catat cepat dari iPhone” dan README ikut ditambah.
    *Keputusan agen (mudah dibatalkan):* nama isian berbahasa Indonesia;
    dompet cash tidak bisa dipilih lewat alamat (sama seperti formulir);
    alamat tidak menyimpan data baru, jadi “Cadangkan semuanya” tidak berubah.
    *Tes:* `src/lib/quickEntry.test.ts` (termasuk isi manifest); kasus
    browser `quick-entry-desktop` dan `quick-entry-mobile` di
    `tests/ux_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI. Safari iPhone tidak
    menampilkan `shortcuts` manifest; di sana jalannya lewat app Pintasan, dan
    belum dicoba di iPhone sungguhan.
  - [x] **b.** (S) Tombol “Salin alamat Catat cepat” di Panduan atau di
    formulir, supaya alamatnya tidak perlu diketik.
    Bagian Panduan “Catat cepat dari iPhone” punya “Salin alamat pengeluaran”
    dan “Salin alamat pemasukan”. Alamatnya dibuat dari tempat Uangku sedang
    dibuka, jadi salinan di alamat lain tetap benar. Bila browser menolak
    menyalin, alamatnya tampil di kotak hanya-baca untuk disalin manual.
    *Keputusan agen (mudah dibatalkan):* tombolnya di Panduan, tidak di
    formulir, supaya formulir tetap ringkas; alamat hanya berisi jenis, isian
    lain ditambah sendiri. Tidak ada data baru, jadi “Cadangkan semuanya” tidak
    berubah.
    *Tes:* `src/lib/quickEntry.test.ts`, `src/components/GuidePage.test.tsx`;
    kasus browser `quick-entry-*` di `tests/ux_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [x] **MW-186 — Garis laju belanja dalam sebulan**
  Permintaan pemilik 15 Desember 2026 (ide 7 dari daftar ide app keuangan
  lain): lihat sekilas apakah belanja bulan ini lebih cepat dari anggaran.
  - [x] **a.** (S–M) Di bawah “Batas seluruh pengeluaran” di Ringkasan
    (periode bulanan, semua dompet) ada grafik kecil: garis putus-putus untuk
    laju ideal dari 0 sampai batas di akhir bulan, garis penuh untuk
    pengeluaran terkonfirmasi kumulatif per hari sampai hari ini. Kalimat di
    bawahnya: lebih cepat, sesuai, atau di bawah laju, dengan selisihnya.
    `buildCashflowReport` kini juga memberi `expenseByDay` (aturan yang sama
    dengan total kategori). Mode privasi menyembunyikan grafik dan nominal.
    *Keputusan agen (mudah dibatalkan):* hanya muncul bila batas seluruh
    pengeluaran diisi (tidak menjumlahkan batas kategori); selisih di bawah 5%
    dari batas disebut “sesuai laju”; bulan yang akan datang tidak digambar.
    Tidak ada data baru, jadi “Cadangkan semuanya” tidak berubah.
    *Tes:* `src/lib/spendingPace.test.ts`,
    `src/components/SpendingPaceChart.test.tsx`, `cashflowReport.test.ts`;
    kasus browser `budget-total-*` di `tests/category_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.
  - [x] **b.** (S) Garis laju per kategori yang punya anggaran sendiri.
    Grafik yang sama, lebih kecil, di bawah baris kategori yang punya anggaran
    (anggaran berlanjut ikut dihitung). `buildCashflowReport` kini juga memberi
    `categoryExpenseByDay`; baris struk terpecah dihitung di kategorinya
    sendiri. Tidak ada data baru, jadi “Cadangkan semuanya” tidak berubah.
    *Tes:* `cashflowReport.test.ts`, `SpendingPaceChart.test.tsx`; kasus browser
    `budget-total-*` di `tests/category_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [ ] **MW-198 — Ikon atau emoji per kategori**
  Permintaan pemilik 15 Desember 2026 (ide 20 dari daftar ide app keuangan
  lain): emoji pilihan sendiri buat tiap kategori.
  - [x] **a.** (S–M) Panel lipat “Ikon kategori” di Ringkasan: pilih kategori,
    ketik satu emoji atau pakai salah satu dari 20 pilihan, lalu simpan.
    Emojinya tampil di depan nama di laporan kategori dan menggantikan ikon
    di baris transaksi pengeluaran. Disimpan di kunci sendiri
    `uangku:category-icons:v1`, terpisah dari pengaturan kategori, dan ikut
    “Cadangkan semuanya” dan pemulihannya (keputusan pemilik “Semuanya ke
    file cadangan”). Panduan mendapat bagian sendiri.
    *Keputusan agen (mudah dibatalkan):* tidak menyentuh “Kelola kategori”
    (berkas tugas kategori otomatis); ikon ikut nama, jadi kategori yang
    diganti namanya perlu dipilihkan ikon lagi.
    *Tes:* `src/lib/categoryIcons.test.ts`,
    `src/components/CategoryIconsCard.test.tsx`, bagian cadangan di
    `src/lib/fullBackup.test.ts` dan `src/lib/persistence.test.ts`; kasus
    browser `category-icons-*` di `tests/cashflow_browser.py`, serta isian
    tambahan di `tests/full_backup_browser.py` dan `tests/ux_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.
  - [ ] **b.** (S) Ikon ikut pindah saat kategori diganti namanya di “Kelola
    kategori”.

- [x] **MW-188 — Acara dan trip**
  Permintaan pemilik 15 Desember 2026 (ide 9 dari daftar ide app keuangan
  lain): kelompokkan transaksi dari kategori berbeda jadi satu acara,
  misalnya trip Bali, lalu lihat totalnya per kategori dan per mata uang.
  - [x] **a.** (M) Kartu “Acara dan trip” sesudah kartu kredit. Acara
    disimpan di kunci sendiri `uangku:events:v1` (nama, tanggal mulai,
    tanggal selesai, daftar transaksi yang dikeluarkan; paling banyak 50
    acara, 400 hari per acara, 500 transaksi dikeluarkan, 64 KiB). Semua
    pengeluaran di rentang tanggal itu sampai hari ini, dari dompet mana pun
    termasuk cash, ikut dihitung kecuali yang dikeluarkan lewat “Lihat
    transaksi”. Total per mata uang (tidak dikonversi) dan per kategori.
    Mode privasi menyembunyikan nama acara, catatan transaksi, dan jumlah.
    Acara ikut “Cadangkan semuanya” dan pemulihannya. Format buku besar
    tidak berubah, jadi transaksi tidak mendapat kolom baru. Bagian “Acara
    dan trip” ditambahkan di Panduan.
    *Keputusan pemilik 15 Desember 2026:* “Pengaturan terpisah” (berlaku
    juga untuk ide sesudahnya), dan “Semuanya ke file cadangan”.
    *Keputusan agen (mudah dibatalkan):* acara memakai rentang tanggal
    dengan pengecualian, bukan tanda per transaksi, supaya buku besar tidak
    berubah; hanya pengeluaran yang dihitung (pemasukan, transfer, dan
    biaya transfer tidak).
    *Tes:* `events.test.ts`, `EventsCard.test.tsx`, bagian baru di
    `fullBackup.test.ts` dan `persistence.test.ts`; kasus browser
    `events-trip` di `tests/cashflow_browser.py`, serta isian baru di
    `tests/full_backup_browser.py` dan `tests/ux_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.
  - [x] **b.** (S) Pengembalian dana (refund) di rentang acara mengurangi
    total acara, dan transaksi di luar rentang bisa dimasukkan.
    Pemasukan berkategori “Pengembalian dana” di rentang acara mengurangi
    total, sebagai baris kategori sendiri yang negatif, dan bisa dikeluarkan
    seperti pengeluaran. “Lihat transaksi” punya bagian “Di luar tanggal
    acara”: pengeluaran dan pengembalian dana 60 hari sebelum dan sesudah
    acara (sampai hari ini) yang bisa dicentang. Yang dicentang disimpan di
    isian baru `added` pada acara itu (paling banyak 200), yang tidak ditulis
    selama kosong, jadi acara lama dan cadangan lama tetap terbaca dengan isi
    sama. Ikut “Cadangkan semuanya” lewat bagian acara yang sudah ada.
    Panduan “Acara dan trip” mendapat langkah dan catatan baru.
    *Keputusan agen (mudah dibatalkan):* pengembalian dana dikenali dari
    kategorinya; jendela 60 hari.
    *Tes:* `events.test.ts`, `EventsCard.test.tsx`; kasus browser
    `events-trip` diperluas.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [x] **MW-197 — Hitungan pembulatan**
  Permintaan pemilik 15 Desember 2026 (ide 21 dari daftar ide app keuangan
  lain): “kalau tiap belanja dibulatkan ke Rp5.000, bulan ini kamu bisa
  menyisihkan Rp X”.
  - [x] **a.** (S) Kartu “Hitungan pembulatan” di Ringkasan: pengeluaran
    terkonfirmasi bulan ini dalam mata uang yang ditampilkan, tiap transaksi
    dibulatkan ke atas ke kelipatan yang dipilih (Rupiah Rp1.000, Rp5.000,
    Rp10.000; mata uang lain 1, 5, 10). Tidak ada yang disimpan atau dipindah,
    jadi tidak ada isian baru untuk “Cadangkan semuanya”. Panduan mendapat
    bagian sendiri.
    *Keputusan agen (mudah dibatalkan):* bawaan Rp5.000 (kelipatan kedua);
    pilihan kelipatan tidak diingat setelah halaman dibuka ulang.
    *Tes:* `src/lib/roundUp.test.ts`, `src/components/RoundUpCard.test.tsx`;
    kasus browser `round-up-*` di `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.
  - [x] **b.** (S) Tombol untuk mencatat jumlah itu sebagai transfer ke
    rekening tabungan.
    Tombol “Catat ke tabungan” (hanya data sendiri, saat ada jumlah)
    membuka formulir transfer terisi dengan jumlah bulan ini, tanggal hari
    ini, dan keterangan “Sisihkan hasil pembulatan ke …”, lewat formulir
    terisi MW-200b. Rekening tujuannya dipilih sendiri; tidak ada yang
    tercatat sebelum Simpan. Tidak ada data baru, jadi “Cadangkan semuanya”
    tidak berubah. Langkah baru di bagian Panduan “Hitungan pembulatan”.
    *Keputusan agen (mudah dibatalkan):* Uangku tidak menebak rekening
    tabungan, karena dompet tidak punya jenis “tabungan”.
    *Tes:* `RoundUpCard.test.tsx`; kasus browser `round-up-*` diperluas.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [x] **MW-187 — Langganan: biaya setahun dan harga naik**
  Permintaan pemilik 15 Desember 2026 (ide 8 dari daftar ide app keuangan
  lain): tahu berapa langganan dan tagihan rutin makan uang setahun, dan
  sadar saat harganya naik.
  - [x] **a.** (S) Di “Kelihatannya rutin”, tiap pola pengeluaran diberi
    “Sekitar X setahun” (bulanan ×12, mingguan ×52, dengan harga terbaru), dan
    di atas daftar ada total “Pengeluaran rutin setahun”. Tanda “Harga naik
    dari X jadi Y” muncul bila tagihan terbaru (milik pola itu, atau tagihan
    dengan harga baru dalam 3 hari dari tanggal yang diharapkan) lebih mahal
    dari tagihan sebelumnya dari merchant dan dompet yang sama. Hanya baca.
    *Keputusan agen (mudah dibatalkan):* tanda hanya membandingkan dua tagihan
    terakhir, jadi hilang sesudah tagihan berikutnya dengan harga sama;
    pemasukan tidak diberi angka setahun. Tidak ada data baru, jadi
    “Cadangkan semuanya” tidak berubah.
    *Tes:* `src/lib/subscriptionCost.test.ts`, `RecurringPanel.test.tsx`;
    kasus browser `recurring-panel-*` diperluas dan `recurring-price-rise-*`
    baru di `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.
  - [x] **b.** (S) Tandai sendiri mana yang langganan, supaya tagihan lain
    (sewa, cicilan) bisa dipisah dari totalnya.
    Tiap tagihan di “Kelihatannya rutin” punya kotak “Langganan”. Begitu ada
    yang dicentang, total setahun dipecah jadi “Langganan” dan “Tagihan rutin
    lain”. Tanda disimpan terpisah di `uangku:subscription-marks:v1` (dompet +
    merchant, paling banyak 200), ikut “Cadangkan semuanya” dan pemulihannya,
    dan tidak mengubah catatan. Mode demo hanya baca.
    *Keputusan agen (mudah dibatalkan):* tanda dicocokkan per dompet dan
    merchant, sama seperti polanya; pemasukan tidak bisa ditandai.
    *Tes:* `src/lib/subscriptionMarks.test.ts`, `RecurringPanel.test.tsx`,
    `fullBackup.test.ts`, `persistence.test.ts`; kasus browser
    `recurring-panel-*` di `tests/cashflow_browser.py`, cadangan di
    `tests/full_backup_browser.py` dan `tests/ux_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [x] **MW-189 — Periode anggaran ikut tanggal gajian**
  Permintaan pemilik 15 Desember 2026 (ide 10 dari daftar ide app keuangan
  lain): bulan anggaran mulai dari tanggal gajian, bukan tanggal 1.
  - [x] **a.** (M) Kartu “Periode gajian” sesudah “Kelihatannya rutin”.
    Tanggal gajian disimpan di kunci sendiri `uangku:pay-period:v1`
    (`startDay` 2 sampai 31; tanggal 1 berarti bulan biasa dan kuncinya
    dihapus). Kartu menampilkan rentang periode sekarang (dari hari gajian
    sampai sehari sebelum gajian berikutnya; bulan pendek memakai tanggal
    terakhirnya), sisa hari ke gajian berikutnya, pengeluaran terkonfirmasi
    rekening dan e-wallet di periode itu, sisa batas seluruh pengeluaran, dan
    sisa anggaran tiap kategori yang dihitung untuk periode itu.
    `buildCashflowReport` menerima `startDay`. Ikut “Cadangkan semuanya” dan
    pemulihannya. Bagian “Periode gajian” ditambahkan di Panduan.
    *Keputusan pemilik 15 Desember 2026:* “Pengaturan terpisah”, dan
    “Semuanya ke file cadangan”.
    *Keputusan agen (mudah dibatalkan):* periode diberi nama bulan tempat
    hari gajiannya; pilihan bulan di Ringkasan, peringatan anggaran, dan
    halaman Transaksi tetap memakai bulan kalender dulu supaya halaman
    Transaksi tidak ikut bergeser.
    *Tes:* `payPeriod.test.ts`, tes `startDay` di `cashflowReport.test.ts`,
    `PayPeriodCard.test.tsx`, bagian baru di `fullBackup.test.ts` dan
    `persistence.test.ts`; kasus browser `pay-period-*` di
    `tests/cashflow_browser.py`, serta isian baru di
    `tests/full_backup_browser.py` dan `tests/ux_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.
  - [x] **b.** (M) Pilihan bulan di Ringkasan, anggaran kategori, dan
    peringatan anggaran ikut periode gajian.
    *Hasil:* dengan tanggal gajian, daftar kategori Ringkasan (tampilan bulanan,
    semua rekening), batas seluruh pengeluaran, grafik laju belanja, peringatan
    anggaran, sisa anggaran bulan lalu, kartu 50/30/20, dan usulan “Isi batas
    anggaran dari riwayat” (juga di Kelola kategori) menghitung periode gajian
    yang dinamai bulan yang dilihat; untuk bulan berjalan, periode yang memuat
    hari ini, sama dengan kartu “Periode gajian”. Judul daftar kategori dan
    peringatan menyebut rentangnya, dan grafik laju memakai tanggal, bukan
    nomor hari. `spendingPaceBetween` ditambahkan; `spendingPace` memakainya
    untuk bulan kalender dengan hasil yang sama. Tidak ada data baru yang
    disimpan.
    *Keputusan agen (mudah dibatalkan):* pilihan bulan sendiri, kartu arus uang,
    dan halaman Transaksi tetap memakai bulan kalender, supaya angka arus
    rekening cocok dengan mutasi bank.
    *Tes:* `src/lib/spendingPace.test.ts` dan
    `src/components/SpendingPaceChart.test.tsx` (MW-189b); kasus browser
    `pay-period-*` di `tests/cashflow_browser.py` memeriksa daftar kategori.
    *Belum terbukti:* tes browser hanya dijalankan di CI.
  - [x] **c.** (S) Sisa anggaran di formulir pengeluaran ikut periode gajian.
    *Hasil:* dengan tanggal gajian, “Sisa anggaran …” di formulir pengeluaran
    menghitung periode gajian tempat tanggal transaksinya jatuh (juga sisa
    periode sebelumnya bila anggaran berlanjut aktif), dan menulis “periode
    gajian ini” atau rentangnya. `countedInBudget` menerima bulan atau rentang
    tanggal. Pantauan tempat belanja tetap per bulan kalender.
    *Tes:* `src/lib/budgets.test.ts` (MW-189c); kasus browser `pay-period-*`
    membuka formulir pengeluaran.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [x] **MW-190 — Bandingkan dengan bulan lalu sampai tanggal yang sama**
  Permintaan pemilik 15 Desember 2026 (ide 11 dari daftar ide app keuangan
  lain): tanggal 15 lebih adil dibandingkan dengan tanggal 1–15 bulan lalu,
  bukan dengan bulan lalu yang penuh.
  - [x] **a.** (S) Selama bulan yang dilihat masih berjalan, angka pembanding
    di bawah kartu arus rekening dan baris pemasukan/pengeluaran dihitung dari
    tanggal 1 sampai tanggal yang sama di bulan lalu, dengan label seperti
    “Bulan lalu sampai tanggal yang sama, 1–15 Nov 2026”. Bila tanggal hari
    ini sudah mencapai akhir bulan lalu (mis. 30 Desember terhadap November)
    atau bulannya sudah lewat, pembandingnya tetap sebulan penuh. Catatan
    di Panduan bagian “Kartu di Ringkasan” ditambahkan. Tidak ada data baru
    yang disimpan, jadi cadangan tidak berubah.
    *Tes:* `sameDayLastMonth` di `src/lib/historyView.test.ts`; kasus browser
    `same-day-last-month-*` di `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.
  - [x] **b.** (S) Selisih dalam persen terhadap periode pembanding. Baris
    bulan lalu di bawah pemasukan dan pengeluaran sekarang menutup dengan
    "pengeluaran naik/turun N% dari bulan lalu" (atau "sama dengan"), memakai
    pembanding yang sama dengan barisnya (sampai tanggal yang sama atau sebulan
    penuh), seperti baris tahun lalu (MW-223a). Tidak tampil saat nominal
    disembunyikan atau kalau bulan lalu tanpa pengeluaran. Dikerjakan saat
    polish siap jual (tahap 3).
    *Tes:* `spendingChangeText` di `src/lib/historyView.test.ts`; kasus browser
    `month-opening-cutoff-all-history` dan `previous-purpose-year-boundary` di `tests/cashflow_browser.py`.

- [x] **MW-191 — Pembagi gaji**
  Permintaan pemilik 15 Desember 2026 (ide 12 dari daftar ide app keuangan
  lain): pas gaji masuk, Uangku mengusulkan pembagian untuk tagihan dan
  cicilan, target, dan sisanya bebas. Cuma rencana, tidak memindahkan uang.
  - [x] **a.** (M) Kartu “Pembagi gaji” sesudah “Aman dibelanjakan hari
    ini”. Gaji = pemasukan berkategori Gaji terbaru bulan ini di mata uang
    yang dipilih (dompet mana pun, termasuk cash), atau pemasukan terbesar
    bila tidak ada; pemasukan lain bisa dipilih. Bagiannya sama dengan yang
    disisihkan “Aman dibelanjakan”: rutin pengeluaran yang belum dicatat,
    cicilan yang belum dibayar sampai akhir bulan, dan setoran target bulan
    ini yang belum ditandai; uang yang sudah ditandai untuk target tidak
    dikurangkan dari gaji. Bila gaji tidak cukup, kartu menyebut
    kurangnya. Tidak ada yang disimpan, jadi cadangan tidak berubah. Bagian
    “Pembagi gaji” ditambahkan di Panduan.
    *Keputusan agen (mudah dibatalkan):* pilihan pemasukan tidak disimpan
    dan kembali ke otomatis saat halaman dimuat ulang.
    *Tes:* `src/lib/paySplit.test.ts`, `src/components/PaySplitCard.test.tsx`;
    kasus browser `pay-split-*` di `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.
  - [x] **b.** (S) Ikut periode gajian MW-189 bila tanggal gajian diatur.
    Bila tanggal gajian diatur, pemasukan yang bisa dibagi adalah yang masuk
    sejak hari gajian periode sekarang sampai hari ini (bisa mulai di bulan
    lalu), dan kartunya menyebut “Pemasukan dihitung sejak gajian …”. Tanpa
    tanggal gajian tetap bulan kalender. Tidak ada data baru, jadi
    “Cadangkan semuanya” tidak berubah.
    *Keputusan agen (mudah dibatalkan):* tagihan, cicilan, dan setoran target
    yang disisihkan tetap dihitung sampai akhir bulan kalender, sama seperti
    “Aman dibelanjakan hari ini”.
    *Tes:* `src/lib/paySplit.test.ts`, `src/components/PaySplitCard.test.tsx`;
    kasus browser `pay-split-*` di `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [x] **MW-192 — Anggaran berlanjut (rollover)**
  Permintaan pemilik 15 Desember 2026 (ide 13 dari daftar ide app keuangan
  lain): sisa atau kelebihan anggaran bulan lalu ikut ke bulan ini.
  - [x] **a.** (S–M) Centang “Sisa anggaran bulan lalu ikut ke bulan ini” di
    bawah daftar kategori Ringkasan (periode bulanan, semua rekening), per
    mata uang. Saat menyala, batas tiap kategori bulan ini = batas yang
    diatur + (batas − pengeluaran terkonfirmasi kategori itu bulan lalu); hanya
    satu bulan yang ikut, tidak menumpuk. Baris anggaran dan peringatan 80%
    memakai batas itu dan menyebut sisa atau lewat yang ikut. Disimpan di
    `uangku:budget-rollover:v1` (daftar mata uang), di luar ledger dan
    anggaran, dan ikut “Cadangkan semuanya” serta pemulihannya sebagai bagian
    `budgetRollover` (keputusan pemilik “Semuanya ke file cadangan”). Panduan
    Anggaran mendapat catatan.
    *Keputusan agen (mudah dibatalkan):* batas yang turun ke nol atau kurang
    tetap 1 satuan terkecil, jadi pengeluaran apa pun bulan ini tampil lewat;
    batas seluruh pengeluaran tidak ikut berlanjut.
    *Tes:* `src/lib/budgetRollover.test.ts`,
    `src/components/BudgetRolloverToggle.test.tsx`, bagian MW-192a di
    `src/lib/fullBackup.test.ts` dan `src/lib/persistence.test.ts`; kasus
    browser `budget-rollover-*` di `tests/cashflow_browser.py`, serta isi
    cadangan di `tests/full_backup_browser.py` dan `tests/ux_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.
  - [x] **b.** (S) Sisa anggaran di formulir pengeluaran dan ringkasan untuk
    AI memakai batas yang berlanjut.
    Saat anggaran berlanjut menyala untuk mata uang dompetnya, sisa anggaran
    di formulir pengeluaran memakai batas bulan transaksi ditambah sisa (atau
    dipotong lewat) bulan sebelumnya, sama seperti Ringkasan, dan menyebutnya.
    “Salin ringkasan untuk AI” memakai batas yang sama untuk bulan yang
    dilihat. Tidak ada data baru, jadi “Cadangkan semuanya” tidak berubah.
    *Keputusan agen (mudah dibatalkan):* bulan sebelumnya dihitung dari bulan
    transaksi, jadi transaksi bulan lalu memakai sisa dua bulan lalu.
    *Tes:* `src/lib/budgetRollover.test.ts` (perhitungan yang sama); kasus
    browser `budget-rollover-*` di `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [x] **MW-193 — Isi anggaran dari riwayat**
  Permintaan pemilik 15 Desember 2026 (ide 14 dari daftar ide app keuangan
  lain): satu tombol untuk mengisi batas anggaran dari rata-rata 3 bulan
  terakhir, atau menyalin bulan lalu.
  - [x] **a.** (S) “Isi batas anggaran dari riwayat” di bawah daftar
    kategori Ringkasan (periode bulanan, semua rekening). Pilihan “Rata-rata
    3 bulan” memakai pengeluaran terkonfirmasi tiap kategori di tiga bulan
    sebelum bulan yang dilihat (bulan tanpa catatan dihitung nol; bila
    catatan baru mulai, rata-rata dari bulan yang ada), “Bulan lalu” memakai
    bulan sebelumnya saja. Usulan dibulatkan ke atas ke tiga angka
    penting, misalnya Rp1.234.567 jadi Rp1.240.000, dan tiap baris
    menyebut batas yang digantinya. “Pakai batas ini” menyimpan batas itu
    untuk mata uang yang dilihat; kategori lain tetap. Tidak ada kunci baru,
    jadi cadangan tetap lewat bagian anggaran yang sudah ada. Pengelola
    kategori tidak diubah supaya tidak bertabrakan dengan pekerjaan kategori
    otomatis. Panduan Anggaran mendapat catatan.
    *Keputusan agen (mudah dibatalkan):* tombolnya di Ringkasan, bukan di tab
    Anggaran pada Kelola kategori.
    *Tes:* `src/lib/budgetSuggest.test.ts`, `src/components/BudgetSuggest.test.tsx`;
    kasus browser `budget-suggest-*` di `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.
  - [x] **b.** (S) Tombol yang sama di tab Anggaran pada Kelola kategori,
    mengisi kolom tanpa langsung menyimpan.
    *Hasil:* tab Anggaran mendapat “Isi dari riwayat” dengan tombol
    “Rata-rata 3 bulan” dan “Bulan lalu” (mati bila tidak ada usulan) di atas
    “Tambah anggaran”. Angkanya sama dengan usulan di Ringkasan, dihitung
    hanya saat Kelola kategori terbuka, dan hanya mengisi kolom kategori yang
    ada. Tidak ada yang tersimpan sampai “Simpan pengaturan”; menutup tanpa
    menyimpan tetap memakai penjaga “Buang perubahan”. Pekerjaan kategori
    otomatis sedang tidak punya PR terbuka, jadi pengelola kategori aman
    disentuh. Panduan Anggaran mendapat catatan.
    *Tes:* `src/components/CategoryManager.test.tsx` (MW-193b); kasus browser
    `budget-suggest-*` di `tests/cashflow_browser.py` membuka tab Anggaran.
    *Belum terbukti:* tes browser hanya dijalankan di CI.
  - [x] **c.** (S) Usulan anggaran (a) dan sisa anggaran bulan lalu
    (MW-192a) dihitung hanya saat Ringkasan terbuka. Sebelumnya keduanya
    membaca beberapa bulan penuh setiap kali catatan berubah di halaman mana
    pun, dan tes kecepatan di Transaksi (10.000 baris) melewati batas jeda
    350 ms sejak a digabung.
    *Tes:* gerbang `tests/performance_browser.py` di CI; perilaku di Ringkasan
    tetap dijaga kasus `budget-suggest-*` dan `budget-rollover-*`.

- [x] **MW-194 — Akan datang**
  Permintaan pemilik 15 Desember 2026 (ide 15 dari daftar ide app keuangan
  lain): strip yang bisa digeser, isinya tagihan dan cicilan 7–14 hari ke
  depan.
  - [x] **a.** (S) Kartu “Akan datang · 14 hari ke depan” sebelum “Aman
    dibelanjakan hari ini”, per mata uang yang dipilih: rutin pengeluaran
    atau transfer dengan tanggal jatuh tempo yang belum dicatat untuk
    bulannya (termasuk bulan depan bila masuk jendela), cicilan yang belum
    ditandai dibayar, dan tagihan kartu kredit yang masih tersisa. Yang sudah
    lewat ditandai terlambat dan tetap tampil. Urut tanggal, digeser ke
    samping. Hanya membaca; tidak ada yang disimpan, jadi cadangan tidak
    berubah. Panduan Ringkasan mendapat catatan.
    *Keputusan agen (mudah dibatalkan):* jendelanya tetap 14 hari.
    *Tes:* `src/lib/upcoming.test.ts`, `src/components/UpcomingStrip.test.tsx`;
    kasus browser `upcoming-*` di `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.
  - [x] **b.** (S) Tombol “Catat” atau “Sudah bayar” langsung dari strip.
    Rutin bulan ini punya “Catat”, yang membuka formulir terisi seperti di “Rutin
    bulan ini”; rutin bulan depan belum diberi tombol karena mencatat sekarang
    terhitung untuk bulan ini. Cicilan berikutnya yang belum dibayar punya
    “Sudah bayar”, yang hanya menghitung cicilan di “Utang dan cicilan” seperti
    di kartunya; transaksinya tetap dicatat sendiri. Cicilan sesudahnya tidak
    diberi tombol karena dibayar berurutan. Tagihan kartu kredit tidak diberi
    tombol: membayarnya adalah transfer dari dompet yang dipilih sendiri.
    Dikerjakan saat polish siap jual (tahap 3).
    *Tes:* `src/lib/upcoming.test.ts`, `src/components/UpcomingStrip.test.tsx`;
    kasus browser `upcoming-*` di `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [x] **MW-195 — Pantau satu tempat belanja**
  Permintaan pemilik 15 Desember 2026 (ide 16 dari daftar ide app keuangan
  lain): batas sendiri buat satu toko atau layanan, misalnya GoFood atau
  kantin, di luar anggaran kategori.
  - [x] **a.** (S–M) Kartu “Pantau tempat belanja” di Ringkasan: nama tempat,
    kata yang dicari (kosong berarti nama tempat), mata uang, dan batas per
    bulan, disimpan di kunci sendiri `uangku:merchant-watch:v1` (paling banyak
    20). Pengeluaran terkonfirmasi bulan ini di dompet bermata uang itu,
    termasuk tunai, yang catatan atau keterangan banknya memuat kata itu
    dihitung terhadap batasnya; lewat batas ditandai. Transaksi tidak diubah
    atau dipindah kategori. Ikut “Cadangkan semuanya” dan pemulihannya
    (keputusan pemilik “Semuanya ke file cadangan”). Panduan mendapat bagian
    sendiri.
    *Keputusan agen (mudah dibatalkan):* pencocokan sederhana berisi kata,
    tanpa membedakan huruf besar kecil; biaya transfer tidak dihitung.
    *Tes:* `src/lib/merchantWatch.test.ts`,
    `src/components/MerchantWatchCard.test.tsx`, bagian cadangan di
    `src/lib/fullBackup.test.ts` dan `src/lib/persistence.test.ts`; kasus
    browser `merchant-watch-*` di `tests/cashflow_browser.py`, serta isian
    tambahan di `tests/full_backup_browser.py` dan `tests/ux_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.
  - [x] **b.** (S) Peringatan saat mencatat transaksi yang membuat satu tempat
    lewat batas.
    Di bawah “Keterangan” formulir pengeluaran: tempat yang cocok dengan
    keterangan, di mata uang dompetnya dan bulan tanggalnya, yang bakal lewat
    batas begitu transaksi disimpan, dengan total dan selisihnya. Saat mengubah
    transaksi tersimpan, nominal lamanya tidak dihitung dua kali. Nominal
    disamarkan menyembunyikan nama dan angka. Tidak ada data baru.
    *Tes:* `src/lib/merchantWatch.test.ts`; kasus browser `merchant-watch-*` di
    `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [x] **MW-196 — Patungan dan utang-piutang teman**
  Permintaan pemilik 15 Desember 2026 (ide 17 dari daftar ide app keuangan
  lain): catat tagihan yang dibagi dengan teman dan siapa masih utang ke siapa.
  - [x] **a.** (M) Kartu “Patungan dan utang teman” di Ringkasan: untuk apa,
    tanggal, mata uang, total, teman yang ikut (dipisah koma), apakah pemilik
    ikut, siapa yang bayar duluan, dan bagi rata atau bagian tiap orang.
    Disimpan di kunci sendiri `uangku:friend-splits:v1` (paling banyak 100
    patungan, 20 orang). Bagian yang terutang (bagian teman bila pemilik yang
    bayar, bagian pemilik bila teman yang bayar) bisa ditandai lunas; saldo
    tiap teman per mata uang diselisihkan. Tidak ada transaksi yang dibuat atau
    diubah. Ikut “Cadangkan semuanya” dan pemulihannya (keputusan pemilik
    “Semuanya ke file cadangan”). Panduan mendapat bagian sendiri.
    *Keputusan agen (mudah dibatalkan):* sisa pembagian rata (satuan terkecil)
    jatuh ke orang pertama, pemilik lebih dulu; tanda lunas hilang bila bagian
    orang itu atau yang bayar berubah.
    *Tes:* `src/lib/friendSplits.test.ts`,
    `src/components/FriendSplitsCard.test.tsx`, bagian cadangan di
    `src/lib/fullBackup.test.ts` dan `src/lib/persistence.test.ts`; kasus
    browser `friend-splits` di `tests/cashflow_browser.py`, serta isian
    tambahan di `tests/full_backup_browser.py` dan `tests/ux_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.
  - [x] **b.** (S) Tombol untuk mencatat transfer pelunasan langsung dari
    bagian yang ditandai lunas.
    Bagian yang sudah lunas punya tombol “Catat”. Menekannya membuka formulir
    transaksi baru yang sudah terisi: pemasukan bila teman membayar ke pemilik,
    pengeluaran bila pemilik membayar ke teman yang bayar duluan, nominal
    bagiannya, keterangan “Pelunasan patungan … dari/ke …”, tanggal hari ini,
    dompet yang terakhir dipakai untuk mata uangnya. Tidak ada yang tercatat
    sampai formulir disimpan. Mode demo tidak punya tombolnya.
    *Keputusan agen (mudah dibatalkan):* pemasukan/pengeluaran, bukan transfer,
    karena dompet teman tidak ada di Uangku; kategori dibiarkan “Belum
    dikategorikan” untuk dipilih pemilik; tidak ada penanda bahwa pelunasan
    sudah dicatat.
    *Tes:* `friendSplits.test.ts`, `FriendSplitsCard.test.tsx`; kasus browser
    `friend-splits-*` di `tests/cashflow_browser.py` diperluas.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [x] **MW-199 — Harga dalam jam kerja**
  Permintaan pemilik 16 Desember 2026 (ide 22): dari jam shift restoran,
  hitung perkiraan gaji, dan lihat tiap belanja sebagai jam kerja, misalnya
  “earphone = 14 jam shift”.
  - [x] **a.** (M) Kartu “Harga dalam jam kerja” di Ringkasan: upah per jam
    (mata uang sendiri), jam kerja per bulan, “Perkiraan gaji” = upah × jam,
    belanja bulan ini dan tiga belanja terbesar dalam jam kerja, dan hitungan
    cepat “Harga barang”. Kunci sendiri `uangku:work-hours:v1`, ikut
    “Cadangkan semuanya” dan pemulihannya. Tidak ada transaksi yang dibuat.
    *Keputusan agen (mudah dibatalkan):* mengganti mata uang upah
    mengosongkan jam yang sudah dicatat; di mode privasi, jam dari belanja dan
    catatan transaksi disamarkan karena bersama upah bisa membuka nominal.
    *Tes:* `src/lib/workHours.test.ts`, `WorkHoursCard.test.tsx`, bagian
    `workHours` di `fullBackup.test.ts` dan `persistence.test.ts`; kasus
    browser `work-hours-*` di `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.
  - [x] **b.** (S) Pilihan untuk mencatat perkiraan gaji sebagai pemasukan
    rencana di proyeksi saldo.
    *Hasil:* kartu “Perkiraan saldo akhir bulan” menawarkan centang “Hitung
    perkiraan gaji dari ‘Harga dalam jam kerja’ sebagai pemasukan rencana”
    bila upahnya dalam mata uang kartu dan jam bulan ini sudah dicatat.
    Dicentang, baris “Rencana + Perkiraan gaji” (upah × jam bulan ini) masuk
    ke perkiraan saldo. *Keputusan agen (mudah dibatalkan):* centangnya tidak
    disimpan dan awalnya kosong, supaya gaji yang sudah tampil sebagai pola
    rutin tidak terhitung dua kali tanpa sengaja; tidak ada transaksi atau
    kunci penyimpanan baru. *Tes:* bagian “MW-199b” di
    `BalanceForecastCard.test.tsx`; kasus browser `work-hours-*`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [x] **MW-200 — Dana darurat**
  Permintaan pemilik 16 Desember 2026 (ide 23): target dana darurat N bulan
  dari pengeluaran sendiri, dengan kemajuannya.
  - [x] **a.** (M) Kartu “Dana darurat” di Ringkasan, per mata uang: target
    1 sampai 24 bulan × median pengeluaran bulanan (sama dengan kartu “Angka
    kebebasan finansial”), rekening yang dicentang sebagai tempat dana
    darurat, lalu persen, bulan yang tertutup, terkumpul, target, dan
    kekurangan. Kunci sendiri `uangku:emergency-fund:v1`, ikut “Cadangkan
    semuanya” dan pemulihannya. Tidak ada uang yang dipindah.
    *Keputusan agen (mudah dibatalkan):* bawaan 6 bulan; saldo negatif
    dihitung nol; rekening yang terhapus atau beda mata uang dilewati dan
    disebut jumlahnya.
    *Tes:* `src/lib/emergencyFund.test.ts`, `EmergencyFundCard.test.tsx`,
    bagian `emergencyFund` di `fullBackup.test.ts` dan `persistence.test.ts`;
    kasus browser `emergency-fund-*` di `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.
  - [x] **b.** (S) Tombol untuk mencatat setoran ke rekening dana darurat
    sebagai transfer. Tombol “Catat setoran” muncul selama masih kurang dan
    ada rekening dana darurat yang aktif; membuka formulir transfer ke
    rekening itu dengan tanggal hari ini dan catatan “Setoran dana darurat”.
    Jumlahnya dikosongkan supaya diisi sendiri. Tidak ada data baru yang
    disimpan.
    *Keputusan agen (mudah dibatalkan):* dompet asal memakai dompet pilihan
    di mata uang yang sama selain rekening dana darurat; saat jumlah
    disembunyikan, pesan formulir tidak menyebut nama rekening.
    *Tes:* `EmergencyFundCard.test.tsx` (tombol muncul dan hilang, isian
    transfer).
    *Belum terbukti:* alur klik di browser belum punya kasus sendiri.

- [x] **MW-201 — Tren dengan pilihan rentang dan grafik**
  Permintaan pemilik 16 Desember 2026: “Tren 6 bulan” bisa dipilih setahun,
  6 bulan, 1 bulan, dan lainnya, dan tampil sebagai grafik.
  - [x] **a.** (S) Pilihan “Rentang” di kartu Tren: 1 bulan, 3 bulan,
    6 bulan, 1 tahun, 2 tahun, atau semua catatan (paling lama 2 tahun,
    batas hitung tren). Judul kartu mengikuti pilihan. Grafik batang
    pemasukan dan pengeluaran (atau satu kategori) di atas tabel, disembunyikan
    saat nominal disamarkan seperti batang tabel.
    *Keputusan agen (mudah dibatalkan):* pilihan rentang diingat di perangkat
    ini (`uangku:trend-range:v1`, dihapus saat kembali ke 6 bulan) dan tidak
    ikut “Cadangkan semuanya”, sama seperti tampilan; bawaan tetap 6 bulan.
    *Tes:* `src/lib/trendRange.test.ts`, `MonthlyTrendPanel.test.tsx`; kasus
    browser `monthly-trend-*` diperluas di `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.
  - [x] **b.** (S) Garis selisih (pemasukan dikurangi pengeluaran) di grafik.
    Garis di bawah batang, diukur terhadap selisih terjauh dari nol; garis
    putus-putus menandai nol. Tidak digambar untuk satu kategori, untuk satu
    bulan saja, atau bila ada bulan yang melampaui batas hitung.
    *Tes:* `src/lib/monthlyTrend.test.ts`, `MonthlyTrendPanel.test.tsx`; kasus
    browser `monthly-trend-*` di `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [x] **MW-202 — Inflasi pribadi**
  Pilihan pemilik 16 Desember 2026 (ide 28, putaran kedua daftar ide):
  seberapa naik harga yang dibayar pemilik sendiri, dibanding angka resmi.
  - [x] **a.** (M) Kartu “Inflasi pribadi” sesudah kartu kebebasan
    finansial. Tiga bulan penuh terakhir dibanding tiga bulan yang sama
    setahun sebelumnya; tanpa belanja setahun lalu, dibanding tiga bulan
    sebelumnya lalu dihitung untuk setahun. Satu tempat dihitung bila ada
    belanja di kedua periode (kunci tempat dari `merchantKey`); perubahan
    harganya = nilai tengah nominal sesudah dibanding sebelum, dan perubahan
    di atas 5× ke dua arah dilewati. Tempat dirata-rata per kategori menurut
    belanja sebelumnya, kategori menurut porsinya di periode sebelumnya.
    Minimal 3 tempat. Hanya rekening dan e-wallet, tanpa biaya transfer.
    Inflasi resmi per mata uang yang diketik pemilik disimpan di kunci
    sendiri `uangku:official-inflation:v1` (basis poin per tahun, −50% sampai
    1.000%), ikut “Cadangkan semuanya” dan pemulihannya. Bagian “Inflasi
    pribadi” ditambahkan di Panduan.
    *Keputusan pemilik 15 Desember 2026:* “Pengaturan terpisah”, dan
    “Semuanya ke file cadangan”.
    *Keputusan agen (mudah dibatalkan):* tiga tempat minimum dan batas 5×;
    kartu belum mengisi kartu kebebasan finansial sendiri, hanya memberi
    petunjuk cara memakainya.
    *Tes:* `personalInflation.test.ts`, `PersonalInflationCard.test.tsx`,
    bagian baru di `fullBackup.test.ts` dan `persistence.test.ts`; kasus
    browser `personal-inflation-*` di `tests/cashflow_browser.py`, serta
    isian baru di `tests/full_backup_browser.py` dan `tests/ux_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.
  - [x] **b.** (S) Isi otomatis imbal hasil setelah inflasi di kartu
    kebebasan finansial dari angka ini, bila pemilik mau.
    Di formulir nilai investasi ada isian “Imbal hasil sebelum inflasi (%)”
    dan tombol “Kurangi inflasi pribadi X%” (muncul hanya bila inflasi
    pribadi bisa dihitung). Menekannya mengisi imbal hasil setelah inflasi =
    sebelum inflasi − inflasi pribadi per tahun; baru tersimpan lewat “Simpan
    nilai”. Hasil di bawah 0% atau di atas 20% ditolak dengan pesan. Tidak ada
    data baru.
    *Keputusan agen (mudah dibatalkan):* dikurangi biasa (seperti petunjuk di
    kartu inflasi), bukan rumus Fisher; isian sebelum inflasi tidak disimpan.
    *Tes:* `investmentValues.test.ts`; kasus browser `personal-inflation-*`
    di `tests/cashflow_browser.py` diperluas.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [x] **MW-203 — Portofolio dengan harga beli rata-rata**
  Pilihan pemilik 16 Desember 2026 (ide 29, putaran kedua daftar ide):
  catat beli dan jual kripto atau reksa dana, lalu lihat harga beli
  rata-rata, modal, dan untung rugi dari harga yang diketik sendiri.
  - [x] **a.** (M) Kartu “Portofolio” sesudah “Kekayaan bersih”. Disimpan di
    kunci sendiri `uangku:portfolio:v1`: tiap aset punya nama, mata uang,
    harga per unit yang diketik (boleh kosong) beserta tanggalnya, dan daftar
    transaksi beli atau jual (tanggal, unit dalam 1/100.000.000, total uang).
    Metode harga rata-rata: penjualan mengambil modal sebesar rata-rata unit
    yang dijual; penjualan lebih banyak dari unit yang dimiliki ditolak.
    Kartu menampilkan unit, harga beli rata-rata, modal, nilai sekarang,
    untung rugi kalau dijual sekarang (dengan persen), dan untung rugi yang
    sudah dijual, plus riwayat yang bisa dihapus per transaksi. “Kekayaan
    bersih” menambah baris “+ Portofolio” (memakai modal kalau harga belum
    diisi, dan bilang begitu). Ikut “Cadangkan semuanya” dan pemulihannya.
    Bagian “Portofolio” ditambahkan di Panduan.
    *Keputusan pemilik 15 Desember 2026:* “Pengaturan terpisah”, dan
    “Semuanya ke file cadangan”.
    *Keputusan agen (mudah dibatalkan):* catatan portofolio tidak mengubah
    saldo dompet; aset yang sudah terjual semua tetap tampil dengan hasil
    penjualannya; unit diketik dengan koma desimal saja.
    *Tes:* `portfolio.test.ts`, `PortfolioCard.test.tsx`, tes portofolio di
    `netWorth.test.ts` dan `NetWorthCard.test.tsx`, bagian baru di
    `fullBackup.test.ts` dan `persistence.test.ts`; kasus browser
    `portfolio-*` di `tests/cashflow_browser.py`, serta isian baru di
    `tests/full_backup_browser.py` dan `tests/ux_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.
  - [x] **b.** (S) Grafik nilai portofolio dari waktu ke waktu memakai harga
    yang pernah diketik.
    “Nilai per bulan” di kartu Portofolio, per mata uang yang punya aset
    portofolio: nilai tiap akhir bulan dan modal yang masih di dalam, dari
    riwayat nilai MW-184b (`uangku:value-history:v1`), mulai bulan pertama
    yang punya portofolio, 12 bulan terakhir. Mode privasi menyembunyikan
    jumlahnya. Tidak ada kunci baru; riwayatnya sudah ikut “Cadangkan
    semuanya”. Catatan di bagian Panduan “Portofolio”.
    *Keputusan pemilik 22 Desember 2026:* “Simpan riwayatnya”.
    *Tes:* `PortfolioCard.test.tsx`, `src/lib/valueHistory.test.ts`.
    *Belum terbukti:* tes browser hanya dijalankan di CI; belum dicoba di
    iPhone, iPad, atau Safari asli.

- [ ] **MW-204 — Rekap mingguan** (M)
  Ide 31 dari daftar ide aplikasi lain, dipilih pemilik 16 Desember 2026.
  - [x] **a.** (M) Kartu “Rekap mingguan” di Ringkasan: 12 minggu terakhir
    (Senin–Minggu) sebagai bilah yang bisa dipilih; untuk minggu terpilih
    pengeluaran per hari, perubahan terhadap minggu sebelumnya (minggu ini
    dibandingkan sampai hari yang sama), tiga kategori teratas, belanja paling
    besar, dan tempat paling sering. Dasar hitungannya sama dengan kalender
    pengeluaran. Mode privasi menyembunyikan angka dan catatan. Panduan bagian
    “Rekap mingguan”. Tidak ada data baru yang disimpan.
    *Tes:* `src/lib/weeklyRecap.test.ts`, `src/components/WeeklyRecapCard.test.tsx`;
    kasus browser `weekly-recap-*` di `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.
  - [ ] **b.** (S) Kirim rekap ke notifikasi tiap Senin pagi.
    *Ditunda sampai ada server:* batasnya ditulis di Panduan bagian Rekap
    mingguan (MW-267).

- [x] **MW-205 — Refleksi bulanan (Kakeibo)** (M)
  Ide 32 dari daftar ide aplikasi lain, dipilih pemilik 16 Desember 2026.
  - [x] **a.** (M) Kartu “Refleksi bulanan” di Ringkasan untuk bulan dan mata
    uang yang dipilih: berapa uang masuk, target menabung dan sisa bulan itu,
    berapa yang keluar dalam empat kelompok (Kebutuhan, Keinginan, Budaya dan
    belajar, Tak terduga) dan apa yang mau diperbaiki. Jawaban bulan lalu
    tampil di atas. Target, jawaban dan kelompok kategori tersimpan di
    `uangku:kakeibo:v1`, terpisah dari catatan, dan ikut “Cadangkan semuanya”
    serta pemulihannya. Mode privasi menyembunyikan angka dan jawaban. Panduan
    bagian “Refleksi bulanan”.
    *Tes:* `src/lib/kakeibo.test.ts`, `src/components/KakeiboCard.test.tsx`,
    `fullBackup.test.ts`, `persistence.test.ts`; kasus browser `kakeibo-*` di
    `tests/cashflow_browser.py`, cadangan di `tests/full_backup_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.
  - [x] **b.** (S) Kelompok ikut berganti saat kategori diganti namanya.
    *Beres di MW-251* (siap jual D1).

- [x] **MW-206 — Aturan nabung kecil**
  Permintaan pemilik 16 Desember 2026 (ide 33 dari daftar ide app keuangan
  lain): aturan kecil yang menghitung berapa yang bisa disisihkan ke target
  tabungan, misalnya “tiap beli kopi, sisihkan 10.000”.
  - [x] **a.** (M) Kartu “Aturan nabung kecil” sesudah “Target tabungan”.
    Dua jenis aturan: tiap belanja di satu kategori atau satu tempat (dari
    catatan transaksi) sisihkan nominal tetap, atau kalau belanja satu
    kategori seminggu (Senin sampai Minggu, sesudah selesai) lebih kecil
    dari rata-rata 8 minggu sebelumnya, selisihnya ditabung. Hitungan mulai
    hari aturan dibuat dan dari semua dompet dengan mata uang target.
    “Tandai ke {target}” menambah yang ditandai di target itu (paling banyak
    sampai target) dan memajukan tanggal hitungan aturan, keduanya tersimpan
    bersama; uangnya tidak dipindah dan tidak ada transaksi. Aturan disimpan
    di kunci sendiri `uangku:save-rules:v1` (paling banyak 30) dan ikut
    “Cadangkan semuanya” serta pemulihannya. Bagian “Aturan nabung kecil”
    ditambahkan di Panduan.
    *Keputusan agen (mudah dibatalkan):* menandai tetap manual, tidak
    otomatis, supaya angka target hanya berubah saat kamu memilih.
    *Tes:* `src/lib/saveRules.test.ts`, `src/components/SaveRulesCard.test.tsx`,
    `src/lib/fullBackup.test.ts`, `src/lib/persistence.test.ts`; kasus
    browser `save-rules-*` di `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [x] **MW-207 — Tantangan nabung 52 minggu**
  Permintaan pemilik 16 Desember 2026 (ide 34 dari daftar ide app keuangan
  lain): minggu pertama nabung satu bagian, minggu kedua dua bagian, dan
  seterusnya sampai 52 bagian, dengan centang tiap minggu.
  - [x] **a.** (S) Kartu “Tantangan 52 minggu” sesudah “Target tabungan”.
    Isi nominal satu bagian, mata uang, dan tanggal mulai (minggu Senin
    sampai Minggu). Kartu menunjukkan minggu ke berapa, yang sudah dan total
    setahun, berapa yang disisihkan minggu ini, dan 52 kotak minggu. Minggu
    yang kelewat ikut ke centang berikutnya: “Sudah nabung minggu ini”
    mencentang semua minggu sampai minggu ini. Centang terakhir bisa
    dibatalkan. Disimpan di kunci sendiri `uangku:challenge-52:v1` dan ikut
    “Cadangkan semuanya” serta pemulihannya. Uangnya tidak dipindah dan tidak
    ada transaksi. Bagian “Tantangan 52 minggu” ditambahkan di Panduan.
    *Keputusan agen (mudah dibatalkan):* satu tantangan sekaligus, dan belum
    terhubung ke Target tabungan.
    *Tes:* `src/lib/challenge52.test.ts`, `src/components/Challenge52Card.test.tsx`,
    `src/lib/fullBackup.test.ts`, `src/lib/persistence.test.ts`; kasus
    browser `challenge-52-*` di `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [x] **MW-230 — Halaman Panduan untuk pengguna baru** (M)
  Permintaan pemilik 15 Desember 2026: fitur sudah banyak, perlu manual
  seperti untuk orang yang baru membuka aplikasi.
  *Selesai:* halaman **Panduan** (`#/panduan`) berisi “Mulai cepat” (4
  langkah), pencarian, daftar isi, dan 17 bagian: dompet, catat dan pindah
  uang, template dan rutin, cek saldo, impor, kategori otomatis, transfer antar
  dompet, Transaksi, anggaran, kartu Ringkasan, utang dan cicilan, mata uang,
  privasi, cadangan, pasang di HP, ekspor, dan tampilan. Isi ada di
  `src/lib/guideSections.ts`: fitur baru cukup menambah satu objek atau satu
  baris. Masuknya lewat sidebar (di bawah empat halaman utama) dan menu akun di
  HP, supaya navigasi bawah tetap empat tab; kartu “Mulai dari sini” juga
  menautkannya. Pengenalan singkat berada di spanduk data contoh (keadaan
  setiap kunjungan pertama) sebagai “Baru di sini? Lihat 4 langkah awal”.
  *Keputusan agen (mudah dibatalkan):* pengenalan ikut hilang bersama
  spanduk data contoh, jadi tidak perlu kunci penyimpanan “sudah dilihat”;
  tidak ada data baru, jadi “Cadangkan semuanya” tidak berubah.
  *Tes:* `guideSections.test.ts` juga memeriksa bahwa setiap label yang
  dikutip panduan dengan tanda “…” masih ada di kode aplikasi, supaya panduan
  tidak basi saat tombol berganti nama. `GuidePage.test.tsx`, `pageRoute`
  diperluas; kasus browser `desktop-guide` dan `mobile-guide` di
  `tests/kerangka_browser.py`.
  *Belum terbukti:* tes browser hanya dijalankan di CI (Playwright tidak bisa
  dipasang di sesi agen).

## Tambahan 16 Desember 2026

- [ ] **MW-208 — Cari dan filter transaksi lebih lengkap** (ide 35)
  Pilihan pemilik 16 Desember 2026 dari daftar ide ronde 3. Pencarian kata,
  nominal (angka), dompet, jenis, dan kategori sudah ada; yang belum ada
  rentang nominal dan rentang tanggal.
  - [x] **MW-208a — Filter nominal dan tanggal di Transaksi** (S)
    *Selesai:* bagian "Filter lanjutan" di atas daftar Transaksi berisi
    Nominal dari, Nominal sampai, Tanggal dari, dan Tanggal sampai. Nominal
    dibaca tanpa tanda dalam mata uang yang tampil (transfer antar mata uang
    memakai nominal di sisi mata uang itu). Rentang tanggal menggantikan
    bulan yang dipilih dan ikut dipakai Unduh CSV. Reset filter
    mengosongkannya. Isian yang tidak terbaca diabaikan. Hanya keadaan
    halaman, tidak disimpan, jadi tidak masuk file cadangan.
    *Keputusan agen (mudah dibatalkan):* bagian ini tersembunyi di antrean
    "Perlu dirapikan" karena antrean itu mencampur mata uang dan periode;
    hitungan "hasil di mata uang lain" tidak memakai rentang nominal.

- [ ] **MW-209 — Batalkan hapus atau ubah transaksi** (ide 37)
  Pilihan pemilik 16 Desember 2026. Urungkan untuk hapus sudah ada sejak
  MW-126b; yang belum ada untuk ubah dan kategori.
  - [x] **MW-209a — Urungkan ubah transaksi dan kategori** (S)
    *Selesai:* sesudah mengubah transaksi, memberi kategori massal, atau
    memberi kategori dari antrean "Perlu dirapikan", pesan yang muncul punya
    tombol Urungkan. Cara kerjanya sama dengan Urungkan hapus: dokumen
    sebelum simpan ditulis kembali hanya bila catatan yang tersimpan masih
    yang ditinggalkan simpan itu. Bila tombol Lihat juga ada (tanggal pindah
    bulan), keduanya tampil.
    *Keputusan agen (mudah dibatalkan):* baris dari mutasi bank tidak
    ditawari Urungkan, sama seperti hapusnya, karena riwayat sumbernya
    disimpan sendiri; begitu juga cek saldo dan pencocokan transfer.

- [ ] **MW-210 — Cek kerapian data** (ide 40)
  Pilihan pemilik 16 Desember 2026. Antrean "Perlu dirapikan" sudah menangani
  jenis dan kategori; yang belum ada pemeriksaan catatan yang janggal.
  - [x] **MW-210a — Kartu "Cek kerapian data" di Transaksi** (S)
    *Selesai:* bagian lipat di atas daftar Transaksi menampilkan kelompok
    yang mungkin dobel (dompet, tanggal, jenis, dan nominal sama, setidaknya
    satu dicatat manual), catatan bertanggal setelah hari ini, catatan
    bernominal nol, dan dompet yang saldonya minus. Tiap baris punya tombol
    Ubah. Hanya membaca; tidak menyimpan apa pun.
    *Keputusan agen (mudah dibatalkan):* dua baris yang sama-sama dari
    mutasi bank tidak dianggap dobel; penyesuaian saldo dan histori baca
    saja dilewati.
  - [ ] **MW-210b — Tandai "bukan dobel"** (S): simpan pilihan di kunci
    sendiri dan ikut file cadangan, bila pemilik merasa temuan yang sama
    terus muncul.

- [ ] **MW-211 — Peta hari dan jam boros** (ide 41)
  Pilihan pemilik 16 Desember 2026. Kalender pengeluaran 53 minggu sudah ada;
  yang belum ada ringkasan polanya.
  - [x] **MW-211a — Pola hari boros di Kalender pengeluaran** (S)
    *Selesai:* di bawah kalender ada judul "Paling boros di hari …" dengan
    batang rata-rata pengeluaran per hari dalam seminggu (Senin sampai
    Minggu) dan per bagian bulan (1–10, 11–20, 21 sampai akhir), dari hari
    yang sama dengan kalender. Mode privasi menyembunyikan nominal dan
    batangnya.
    *Keputusan agen (mudah dibatalkan):* jam tidak dipetakan karena
    transaksi hanya menyimpan tanggal; dicatat di teks kartu.

- [x] **MW-240 — Panduan desain anti-slop** (S)
  Permintaan pemilik 16 Desember 2026: tampilan Uangku tidak boleh terasa
  seperti hasil AI yang asal jadi; skill anti-slop dan unslop di GitHub dicek,
  digabung, dan disempurnakan.
  *Selesai:* `docs/panduan-desain.md` berisi arah Uangku (watak, momen kaya,
  lime sebagai stabilo), aturan warna, huruf, spasi, sudut, ikon, angka dan
  uang, komponen, keadaan kosong/memuat/gagal, teks, gerak, HP, dan
  aksesibilitas, tabel pola slop beserta gantinya, temuan pada tampilan
  sekarang, daftar periksa sebelum merge, dan sumber beserta lisensinya
  (unslop CC BY 4.0 dengan kredit, anti-slop, frontend-design-deslop,
  antislop-design, impeccable, taste-skill, frontend-design). `AGENTS.md`
  mendapat bagian "Desain" yang menunjuk ke panduan.
  *Keputusan agen (mudah dibatalkan):* panduan belum diterapkan ke tampilan;
  perbaikan dikerjakan per fungsi di tahap merapikan setelah antrean ide
  selesai. Usulan font sistem sebagai font resmi dicatat sebagai bahan MW-72,
  bukan diputuskan di sini. Tidak ada skrip atau paket dari sumber yang
  dipasang atau dijalankan.
  *Belum terbukti:* temuan di bagian 16 berasal dari pencarian teks di CSS dan
  TSX, belum dari melihat tampilan di browser.

- [ ] **MW-218 — Grafik saldo per dompet**
  Permintaan pemilik 16 Desember 2026 (ide 56 dari daftar ide app keuangan
  lain): naik turunnya saldo tiap dompet terlihat sebagai grafik.
  - [x] **a.** (S) Halaman Dompet (tab Aktif) mendapat “Grafik saldo per
    dompet” di bawah kartu dompet: pilih dompet dan rentang 3, 6, atau 12
    bulan; garis memakai saldo di akhir tiap bulan dan hari ini (dihitung
    dengan `walletBalanceAt`, sama seperti saldo aktual), lalu satu kalimat
    naik atau turun sejak titik pertama serta saldo terendah dan tertinggi.
    Titik sebelum saldo awal yang disetujui dilewati dan disebut jumlahnya.
    Saat nominal disembunyikan, garis dan angka tidak tampil. Tidak ada kunci
    baru. Panduan mendapat bagian “Grafik saldo per dompet”.
    *Keputusan agen (mudah dibatalkan):* pilihan dompet dan rentang tidak
    disimpan; bawaannya dompet pertama dan 6 bulan.
    *Tes:* `src/lib/walletBalanceHistory.test.ts`,
    `src/components/WalletBalanceChart.test.tsx`; kasus browser
    `wallet-balance-chart-*` di `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [ ] **MW-231 — Cari di Panduan dari halaman mana saja**
  - [x] **a.** (S) Tombol kaca pembesar “Cari di panduan” di bilah atas
    setiap halaman (kecuali Panduan sendiri, yang sudah punya kolom cari)
    membuka jendela pencarian. Hasilnya memakai pencarian yang sama dengan
    halaman Panduan, paling banyak 8 topik; memilih satu membuka Panduan
    dan langsung ke bagian itu (judulnya mendapat fokus). “Buka Panduan
    lengkap” membuka halamannya dari atas. Tombol tetap tampil di HP
    (lebar 320). Tidak ada data yang dibaca atau disimpan. Catatan di
    bagian Panduan “Tampilan dan sapaan”.
    *Tes:* `src/components/GuideSearch.test.tsx`; kasus browser
    `guide-search-320` dan `guide-search-1440` di `tests/ux_browser.py`.

- [x] **MW-230a — Kontribusi tiap bulan ke kebebasan finansial (ide 93).**
    Kartu “Angka kebebasan finansial” mendapat tombol “Lihat kontribusi per
    bulan”. Untuk bulan-bulan penuh yang sama dengan dasar angka target,
    tiap baris memuat pemasukan, biaya hidup (pengeluaran tanpa kategori
    Investasi), uang ke Investasi, dan kontribusinya (pemasukan dikurangi
    biaya hidup; bisa minus) beserta persennya terhadap target. Di atasnya
    total dan rata-rata per bulan. Hitungannya baru jalan saat dibuka. Saat
    nominal disembunyikan, angka dan persen tidak tampil. Tidak ada kunci
    baru. Catatan Ringkasan di Panduan diperbarui.
    *Keputusan agen (mudah dibatalkan):* uang ke kategori Investasi dihitung
    sebagai disisihkan, bukan biaya hidup, sama seperti angka targetnya.
    *Tes:* `src/lib/financialIndependence.test.ts`,
    `src/components/FinancialIndependenceCard.test.tsx`; kasus browser
    `fi-contributions-*` di `tests/cashflow_browser.py`.

- [x] **MW-229a — Tempat belanja teratas sepanjang catatan (ide 92).**
    Kartu lipat “Tempat belanja teratas” di Ringkasan menjumlah semua
    pengeluaran terkonfirmasi di mata uang yang dibuka, dari catatan pertama
    sampai hari ini, per tempat (nama dibaca dari keterangan bank atau
    catatan dengan `merchantKey`, sama seperti rekap tahunan). Tiap baris:
    total, berapa kali, rata-rata, dan tanggal terakhir; sepuluh pertama,
    lalu tombol untuk sepuluh berikutnya. Pengeluaran tanpa nama tempat dijumlah
    terpisah. Uang tunai ikut; biaya transfer tidak. Hitungannya baru jalan
    saat kartu dibuka. Saat nominal disembunyikan, nama jadi “Tempat N”.
    Tidak ada kunci baru. Panduan mendapat bagian “Tempat belanja teratas”.
    *Tes:* `src/lib/topMerchants.test.ts`; kasus browser
    `top-merchants-*` di `tests/cashflow_browser.py`.

- [x] **MW-228a — Kalender pengeluaran setahun penuh (ide 91).** Kartu
    “Kalender pengeluaran” mendapat pilihan “Rentang kalender”: 53 minggu
    terakhir (bawaan, seperti sebelumnya) atau satu tahun dari 1 Januari
    sampai 31 Desember (tahun berjalan sampai hari ini), paling banyak
    sepuluh tahun dari pengeluaran tertua di mata uang itu. Di atas
    kalender ada satu baris: total, jumlah hari ada dan tanpa pengeluaran,
    dan hari terbesar. Warna tetap empat tingkat kuartil atas hari yang
    tampil. Saat nominal disembunyikan, total dan warna tidak tampil.
    Tidak ada kunci baru. Panduan mendapat bagian “Kalender pengeluaran
    setahun”.
    *Keputusan agen (mudah dibatalkan):* pilihan rentang tidak disimpan.
    *Tes:* `src/lib/spendingCalendar.test.ts`; kasus browser
    `spending-calendar-year-*` di `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [ ] **MW-232 — Target hemat per kategori** (ide 72)
  Permintaan pemilik 16 Desember 2026: dari pilihan ide 72, pemilik memilih
  “Target hemat”, misalnya pengeluaran Makan turun 20% dari rata-rata, dengan
  kemajuannya.
  - [x] **a.** (S) Kartu “Target hemat” di Ringkasan sesudah “Refleksi bulanan”.
    Pilih kategori dan potongan 1 sampai 90 persen. “Biasanya” adalah rata-rata
    pengeluaran kategori itu di 3 bulan sebelumnya (bulan tanpa pengeluaran
    kategori itu dihitung nol), batasnya angka itu dikurangi potongan. Kartu
    menunjukkan batas, yang terpakai bulan ini, sisa atau lebihnya, dan apakah
    pemakaian lebih cepat dari bagian batas untuk hari yang sudah lewat. Satu
    target per kategori dan mata uang, paling banyak 30. Disimpan di kunci
    sendiri `uangku:saving-targets:v1` dan ikut “Cadangkan semuanya” serta
    pemulihannya. Anggaran tidak diubah dan tidak ada transaksi. Bagian
    “Target hemat” ditambahkan di Panduan.
    *Keputusan agen (mudah dibatalkan):* dasarnya pengeluaran rekening yang sama
    dengan usulan anggaran (MW-193a), dan batas dibulatkan ke bawah.
    *Tes:* `src/lib/savingTargets.test.ts`, `src/components/SavingTargetsCard.test.tsx`,
    `src/lib/fullBackup.test.ts`, `src/lib/persistence.test.ts`; kasus
    browser `saving-targets-*` di `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [x] **MW-233a — Data sub-kategori dan codec sumber v7 (ide 75, bagian 1).**
    Transaksi pemasukan, pengeluaran, dan yang belum dicek boleh punya satu
    kolom `subcategory` sendiri (teks 1–80 karakter, tanpa spasi di ujung).
    Catatan bank (anotasi) dan pasangan transfer ikut membawanya, jadi
    impor ulang, pelengkapan mutasi, dan memisah transfer tidak
    menghapusnya. Ganti kategori massal menghapus sub-kategori lama.
    Buku yang memakai sub-kategori disimpan dengan codec
    `table-tuples-v7`; buku tanpa sub-kategori tetap di format lamanya,
    jadi file cadangan lama tetap bisa dipulihkan dan codec lama menolak
    sub-kategori yang diselundupkan. Belum ada tampilan; formulir, riwayat,
    dan saringan menyusul di MW-233b, laporan dan CSV di MW-233c.
    *Keputusan pemilik:* kolom sub-kategori sendiri (pilihan 2).
    *Tes:* `src/lib/subcategories.test.ts`.
    *Belum terbukti:* belum ada tampilan untuk dicoba di browser.

- [x] **MW-233b — Sub-kategori di formulir, Transaksi, dan saringan (ide 75, bagian 2).**
    Formulir catat/ubah transaksi mendapat kolom “Sub-kategori” untuk
    pengeluaran dan pemasukan yang kategorinya sudah dipilih; yang pernah
    dipakai di kategori itu muncul sebagai pilihan. Mengganti kategori
    mengosongkan sub-kategori. Riwayat menulis “Makan › Kopi”, pencarian ikut
    mencari sub-kategori, dan saat satu kategori disaring muncul “Filter
    sub-kategori” (semua, satu sub-kategori, atau tanpa sub-kategori).
    Pilihan saringan tidak disimpan dan kembali ke semua saat kategori
    berganti. Panduan mendapat bagian “Sub-kategori”.
    *Tes:* `src/lib/subcategories.test.ts`, `src/lib/historyView.test.ts`,
    `src/hooks/useHistoryView.test.tsx`; kasus browser `subcategories-*` di
    `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [x] **MW-212a — Proyeksi saldo sampai akhir tahun** (S)
  Ide 42 dari daftar ide (dipilih pemilik 16 Desember 2026): perkiraan saldo
  akhir tahun ini atau akhir 2027.
  *Selesai:* `src/lib/yearEndProjection.ts` menghitung saldo rekening dan
  e-wallet hari ini ditambah rata-rata pemasukan dikurangi pengeluaran per
  bulan (paling banyak 6 bulan terakhir yang sudah selesai, mulai dari bulan
  pertama yang ada isinya) dikali sisa bulan sampai 31 Desember. Kartu
  "Perkiraan saldo akhir bulan" mendapat bagian "Proyeksi saldo akhir tahun"
  dengan pilihan tahun ini atau tahun depan. Tunai tidak ikut, sama seperti
  perkiraan akhir bulan. Hanya dibaca, tidak ada yang disimpan.
  *Keputusan agen (mudah dibatalkan):* garis lurus dari rata-rata, bukan pola
  rutin per bulan; sisa bulan berjalan dihitung sebagai pecahan hari.
  Pilihan tahun tidak diingat setelah halaman ditutup.

- [x] **MW-213a — Anggaran mingguan** (M)
  Ide 43 dari daftar ide (dipilih pemilik 16 Desember 2026).
  *Selesai:* kartu "Anggaran mingguan" di Ringkasan, di bawah "Periode
  gajian": satu batas belanja per minggu per mata uang, Senin sampai Minggu.
  Kartu menunjukkan tanggal minggu ini, yang sudah terpakai (pengeluaran
  terkonfirmasi rekening dan e-wallet, tanpa tunai), sisa atau lewat, bilah
  pemakaian, dan kira-kira per hari sampai Minggu. Batas disimpan di kunci
  sendiri `uangku:weekly-budget:v1` (keputusan pemilik "Pengaturan
  terpisah") dan ikut "Cadangkan semuanya", pemulihan, serta cadangan
  otomatis ("Semuanya ke file cadangan").
  *Keputusan agen (mudah dibatalkan):* minggu mulai Senin (ide 116 soal hari
  awal minggu tidak dipilih); satu batas total, bukan per kategori; sisa minggu
  lalu tidak ikut ke minggu ini.
  *Belum terbukti:* tes browser hanya dijalankan di CI.

- [x] **MW-233c — Total sub-kategori di Ringkasan dan kolom CSV (ide 75, bagian 3).**
    Di “Kategori pengeluaran terkonfirmasi”, kategori yang punya sub-kategori
    menampilkan total tiap sub-kategori di bawah barisnya, terbesar dulu,
    lalu sisanya sebagai “Tanpa sub-kategori”. Biaya transfer tidak punya
    sub-kategori. CSV riwayat mendapat kolom “Sub-kategori” setelah
    “Kategori”. Saat nominal disembunyikan, angkanya ikut tersembunyi.
    *Tes:* `src/lib/cashflowReport.test.ts`, `src/lib/csvExport.test.ts`,
    `src/components/SubcategoryTotals.test.tsx`; kasus browser
    `subcategories-*` di `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [x] **MW-234a — Mode sederhana dan lengkap untuk Ringkasan (ide 79).**
    Menu akun mendapat “Tampilan Ringkasan” dengan pilihan “Lengkap” (bawaan,
    sama seperti sebelumnya) dan “Sederhana”. Mode sederhana menyembunyikan
    kartu tambahan (ikon kategori sampai inflasi pribadi) dan menyisakan saldo,
    angka aman dibelanjakan, arus uang, kategori dengan anggaran, rutin bulan
    ini, dan transaksi terbaru, lalu menaruh catatan dengan tombol “Tampilkan
    semua kartu” di bawah Ringkasan. Pilihan disimpan di kunci sendiri
    `uangku:view-mode:v1` (hanya ada saat “Sederhana”) dan ikut “Cadangkan
    semuanya” serta pemulihannya. Panduan mendapat bagian “Mode sederhana”.
    *Keputusan agen (mudah dibatalkan):* bawaan tetap lengkap; yang disembunyikan
    satu blok kartu tambahan, bukan pilihan per kartu.
    *Tes:* `src/lib/viewMode.test.ts`, `src/lib/fullBackup.test.ts`,
    `src/lib/persistence.test.ts`, `src/components/SimpleOverviewNote.test.tsx`;
    kasus browser `simple-overview-*` di `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [x] **MW-214 — Harga per pakai buat barang mahal**
  Permintaan pemilik 16 Desember 2026 (ide 44 dari daftar ide app keuangan
  lain): lihat berapa harga sekali pakai barang mahal yang dibeli.
  - [x] **a.** (S–M) Kartu “Harga per pakai” di Ringkasan, sesudah
    “Kekayaan bersih”. Tiap barang punya nama, mata uang, harga beli, tanggal
    beli, dan jumlah pakai; baris menampilkan harga beli dibagi jumlah pakai
    (“Belum dipakai” sebelum pakai pertama) dan harga per hari sejak tanggal
    beli. “+1 pakai” menambah satu, “Ubah” membetulkan atau menghapus. Tidak
    mencatat transaksi. Disimpan di `uangku:cost-per-use:v1` (paling banyak
    50 barang, 16 KiB), di luar ledger, dan ikut “Cadangkan semuanya” serta
    pemulihannya sebagai bagian `costPerUse` (keputusan pemilik “Semuanya ke
    file cadangan”). Mode privasi menyembunyikan nama dan nominal. Panduan
    mendapat bagian “Harga per pakai”.
    *Keputusan agen (mudah dibatalkan):* jumlah pakai dicatat manual, tidak
    ditebak dari transaksi; harga per hari menghitung hari beli sebagai hari
    pertama.
    *Tes:* `src/lib/costPerUse.test.ts`, `src/components/CostPerUseCard.test.tsx`,
    bagian MW-214a di `src/lib/fullBackup.test.ts` dan
    `src/lib/persistence.test.ts`; kasus browser `cost-per-use-*` di
    `tests/cashflow_browser.py`, serta isi cadangan di
    `tests/full_backup_browser.py` dan `tests/ux_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.
  - [x] **b.** (S) Pilih transaksi pembelian untuk mengisi harga dan tanggal.
    Formulir barang punya pilihan “Isi dari transaksi pembelian”: 30
    pengeluaran terbesar 400 hari terakhir dalam mata uang barang itu (sampai
    hari ini). Memilihnya mengisi harga, tanggal beli, dan nama bila masih
    kosong (dari catatan transaksi); belum ada yang tersimpan sebelum “Simpan
    barang”. Mode privasi menyembunyikan catatan dan jumlah di pilihan itu.
    Tidak ada data baru, jadi “Cadangkan semuanya” tidak berubah. Langkah baru
    di bagian Panduan “Harga per pakai”.
    *Keputusan agen (mudah dibatalkan):* urut dari yang terbesar, karena
    barang mahal yang dicari.
    *Tes:* `src/lib/costPerUse.test.ts`; kasus browser `cost-per-use-*`
    diperluas.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [x] **MW-235a — Pecah struk ke beberapa kategori** (M)
  Ide 30 dari daftar ide (dipilih pemilik 16 Desember 2026; cara simpan
  "Disimpan terpisah", 21 Desember 2026).
  *Selesai:* di "Rincian transaksi" pengeluaran ada tombol "Pecah struk"
  (atau "Ubah pecahan"). Dialognya membagi nominal ke 2 sampai 10 baris,
  masing-masing dengan kategori dan nominal, dan baru bisa disimpan saat
  sisanya nol. Catatan transaksinya tidak berubah: pecahan disimpan di kunci
  sendiri `uangku:receipt-splits:v1` dan ikut "Cadangkan semuanya",
  pemulihan, serta cadangan otomatis. Laporan kategori di Ringkasan, anggaran
  bulanan (termasuk peringatan, anggaran berlanjut dan saran anggaran), dan
  perbandingan bulan lalu menghitung tiap baris di kategorinya. Daftar
  transaksi menulis "Dipecah: …". Pecahan yang nominal atau jenis
  transaksinya berubah tidak dihitung lagi dan ditandai di rincian.
  *Keputusan agen (mudah dibatalkan):* pintu masuknya "Rincian transaksi";
  2 sampai 10 baris; data contoh tidak punya tombolnya; baris pecahan tidak
  punya sub-kategori; pecahan transaksi yang dihapus tetap di kuncinya tapi
  diabaikan.
  *Belum:* kartu lain (periode gajian, target hemat, ringkasan teks, tren,
  inflasi pribadi, sisa anggaran di form transaksi) dan CSV masih memakai
  kategori transaksinya.
  *Tes:* `src/lib/receiptSplits.test.ts`, `src/lib/cashflowReport.test.ts`,
  `src/lib/fullBackup.test.ts`, `src/lib/persistence.test.ts`; kasus browser
  `receipt-split-*` di `tests/cashflow_browser.py`.
  *Belum terbukti:* tes browser hanya dijalankan di CI.

- [x] **MW-215 — Hari tanpa jajan**
  Permintaan pemilik 16 Desember 2026 (ide 46 dari daftar ide app keuangan
  lain): hitung hari tanpa jajan.
  - [x] **a.** (S–M) Kartu “Hari tanpa jajan” di Ringkasan, sesudah periode
    gajian. Menampilkan jumlah hari bulan ini (sampai hari ini) tanpa
    pengeluaran bank atau e-wallet di kategori yang dihitung jajan, deret
    berturut-turut sampai hari ini, rekor terpanjang bulan ini, dan satu kotak
    per hari. “Pilih yang dihitung jajan” mencentang kategori; tanpa centang,
    semua pengeluaran dihitung. Pilihan disimpan di `uangku:no-spend:v1`
    (daftar nama kategori), di luar ledger dan pengaturan kategori, dan ikut
    “Cadangkan semuanya” serta pemulihannya sebagai bagian `noSpend`
    (keputusan pemilik “Semuanya ke file cadangan”). Panduan mendapat bagian
    “Hari tanpa jajan”. Berkas kategori tidak diubah.
    *Keputusan agen (mudah dibatalkan):* biaya transfer tidak punya kategori,
    jadi hanya dihitung saat semua pengeluaran dihitung; dompet tunai lama
    tidak dihitung, sama seperti kalender pengeluaran.
    *Tes:* `src/lib/noSpend.test.ts`, `src/components/NoSpendCard.test.tsx`,
    bagian MW-215a di `src/lib/fullBackup.test.ts` dan
    `src/lib/persistence.test.ts`; kasus browser `no-spend-*` di
    `tests/cashflow_browser.py`, serta isi cadangan di
    `tests/full_backup_browser.py` dan `tests/ux_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.
  - [x] **b.** (S) Pilih bulan lain untuk melihat hari tanpa jajan bulan lalu.
    Kartu punya pilihan "Bulan" bila catatan di mata uang itu sudah ada sejak
    bulan sebelumnya: bulan ini dan bulan-bulan sebelumnya sampai bulan catatan
    pertama, paling banyak 12. Bulan yang sudah lewat menulis "Berturut-turut di
    akhir bulan" dan "Terpanjang bulan itu". Pilihannya tidak disimpan dan
    kembali ke bulan ini setiap kali halaman dibuka. Dikerjakan saat polish siap
    jual (tahap 3).
    *Tes:* `src/lib/noSpend.test.ts`, `src/components/NoSpendCard.test.tsx`,
    kasus browser `no-spend-*` di `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [ ] **MW-216 — Jatuh tempo tagihan ke Kalender iPhone**
  Permintaan pemilik 16 Desember 2026 (ide 48 dari daftar ide app keuangan
  lain): tanggal jatuh tempo masuk ke Kalender iPhone.
  - [x] **a.** (S) Kartu “Jatuh tempo ke kalender” di Ringkasan, sesudah
    kartu kredit. Menyusun sisa cicilan dari “Utang dan cicilan” (mulai hari
    ini) dan tanggal jatuh tempo tiap kartu kredit 12 bulan ke depan, lalu
    “Unduh untuk Kalender iPhone” mengunduh satu file iCalendar (.ics): acara
    seharian dengan pengingat jam 09.00 sehari sebelumnya dan UID tetap.
    Nominal cicilan tidak ikut saat nominal disembunyikan. Tidak ada kunci
    baru; file dibuat di perangkat dan tidak dikirim ke mana pun. Panduan
    mendapat bagian “Jatuh tempo ke Kalender iPhone”.
    *Keputusan agen (mudah dibatalkan):* tagihan kartu kredit tanpa nominal
    karena jumlahnya baru diketahui saat cetak tagihan; cicilan yang sudah
    lewat tidak ikut.
    *Tes:* `src/lib/dueCalendar.test.ts`, `src/components/DueCalendarCard.test.tsx`;
    kasus browser `due-calendar-*` di `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI; belum dicoba di
    iPhone sungguhan.
  - [ ] **b.** (S) Langganan kalender (URL) supaya perubahan ikut sendiri,
    bila nanti ada server.
    *Ditunda sampai ada server:* batasnya ditulis di Panduan bagian Jatuh
    tempo ke Kalender iPhone (MW-267).

- [ ] **MW-217 — Ukuran huruf dan kontras**
  Permintaan pemilik 16 Desember 2026 (ide 51 dari daftar ide app keuangan
  lain): teks bisa dibesarkan dan dibuat lebih tegas.
  - [x] **a.** (S) Menu akun mendapat “Ukuran huruf” (Biasa, Besar, Lebih
    besar) dan “Kontras tinggi”. Pilihan disimpan di kunci sendiri
    `uangku:readability:v1` dan dipasang sebagai `data-text-size` dan
    `data-contrast` di `<html>`; skrip kecil di `index.html` memasangnya
    sebelum React supaya tidak berkedip. Ukuran besar mengganti token
    `--text-xs` sampai `--text-xl`; kontras tinggi membuat teks pendamping
    memakai warna teks utama dan menggelapkan garis serta tepi kontrol (versi
    tema gelap dibuat lebih terang). Panduan bagian “Tampilan dan sapaan”
    diperbarui.
    *Keputusan agen (mudah dibatalkan):* sama seperti tema, ini pilihan
    perangkat sehingga tidak ikut “Cadangkan semuanya”; ukuran yang ditulis
    langsung dalam px (judul dan angka besar) tidak ikut membesar.
    *Tes:* `src/lib/readability.test.ts`,
    `src/components/ReadabilitySettings.test.tsx`; kasus browser
    `readability-*` di `tests/theme_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [ ] **MW-219 — Rasio tabungan per bulan**
  Permintaan pemilik 16 Desember 2026 (ide 57 dari daftar ide app keuangan
  lain): terlihat berapa persen pemasukan tiap bulan yang ditabung.
  - [x] **a.** (S) Kartu “Rasio tabungan” di Ringkasan, sesudah Tren
    bulanan: tiap bulan (6 atau 12 bulan, terbaru di atas) menampilkan persen
    pemasukan yang tidak terpakai dengan batang kecil, lalu rata-rata
    tertimbang bulan yang sudah selesai. Angkanya dari `buildMonthlyTrend`,
    jadi sama dengan Tren bulanan; bulan tanpa pemasukan ditulis “Tanpa
    pemasukan”, bulan yang belanjanya melewati pemasukan ditulis “Minus”.
    Tidak ada kunci baru. Panduan bagian “Kartu di Ringkasan” mendapat
    catatannya.
    *Keputusan agen (mudah dibatalkan):* persen tetap tampil saat nominal
    disembunyikan karena tidak menunjukkan jumlah uang; rupiah di bawahnya
    disembunyikan. Belum ada target persen.
    *Tes:* `src/lib/savingsRate.test.ts`, `src/components/SavingsRateCard.test.tsx`;
    kasus browser `savings-rate-*` di `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [x] **MW-220 — Pembagian 50/30/20**
  Permintaan pemilik 16 Desember 2026 (ide 58 dari daftar ide app keuangan
  lain): pengeluaran bulan ini dibandingkan dengan aturan 50% kebutuhan, 30%
  keinginan, dan 20% ditabung.
  - [x] **a.** (S–M) Ringkasan (periode bulanan, semua rekening) mendapat
    kartu “Pembagian 50/30/20”: pemasukan terkonfirmasi bulan ini, lalu
    kebutuhan, keinginan, dan yang ditabung (pemasukan dikurangi semua
    pengeluaran terkonfirmasi) masing-masing sebagai persen pemasukan, meter,
    dan selisih dari targetnya. Tiap kategori pengeluaran bulan ini dipilih
    Kebutuhan atau Keinginan di “Pilih kebutuhan dan keinginan”; yang belum
    dipilih disebut terpisah. Pilihan disimpan di `uangku:needs-wants:v1`, di
    luar ledger dan pengaturan kategori, dan ikut “Cadangkan semuanya” serta
    pemulihannya sebagai bagian `needsWants` (keputusan pemilik “Semuanya ke
    file cadangan”). Saat nominal disembunyikan, persen tetap tampil tetapi
    angka tidak. Panduan mendapat bagian “Pembagian 50/30/20”.
    *Keputusan agen (mudah dibatalkan):* pilihan berlaku untuk semua bulan dan
    mata uang; kategori yang diganti namanya perlu dipilih lagi; daftar pilihan
    terbuka sendiri bila belum ada kategori yang dipilih saat kartu dibuka,
    dan tetap terbuka selama kategori dipilih.
    *Tes:* `src/lib/needsWants.test.ts`,
    `src/components/NeedsWantsCard.test.tsx`, bagian MW-220a di
    `src/lib/fullBackup.test.ts` dan `src/lib/persistence.test.ts`; kasus
    browser `needs-wants-*` di `tests/cashflow_browser.py`, serta isi cadangan
    di `tests/full_backup_browser.py` dan `tests/ux_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.
  - [x] **b.** (S) Ikut periode gajian MW-189 bila tanggal gajian diatur.
    Bila tanggal gajian diatur, kartu memakai periode gajian yang dinamai
    dengan bulan yang dilihat (untuk bulan ini: periode tempat hari ini
    berada, seperti kartu “Periode gajian”) dan menyebut rentangnya. Pemasukan,
    pengeluaran per kategori, dan daftar pilihan memakai periode itu. Tanpa
    tanggal gajian tetap bulan kalender. Tidak ada data baru, jadi
    “Cadangkan semuanya” tidak berubah.
    *Tes:* `src/components/NeedsWantsCard.test.tsx`; kasus browser
    `needs-wants-*` di `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [ ] **MW-221 — Skenario kebebasan finansial**
  Permintaan pemilik 16 Desember 2026 (ide 59 dari daftar ide app keuangan
  lain): skenario financial freedom yang bisa digeser.
  - [x] **a.** (S) Kartu “Angka kebebasan finansial” mendapat “Coba
    skenario”: empat penggeser untuk setoran per bulan (0–200% dari median
    pengeluaran bulanan), imbal hasil per tahun setelah inflasi (0–10%),
    pengeluaran bulanan nanti (50–150%), dan persen yang ditarik per tahun
    (3–5%). Hasilnya angka kebebasan finansial di skenario itu dan perkiraan
    kapan tercapai (sampai 50 tahun), dimulai dari nilai investasi yang
    dicatat atau dari nol. Tidak ada yang disimpan dan tidak ada kunci baru;
    “Kembalikan” memulai lagi. Penggeser uang bergerak dalam persen, jadi saat
    nominal disembunyikan tidak ada angka di halaman. Panduan mendapat bagian
    “Skenario kebebasan finansial”.
    *Keputusan agen (mudah dibatalkan):* setoran awal 20% dari pengeluaran
    bulanan; nilai tumbuh tiap bulan dan setoran masuk tiap akhir bulan;
    pilihan penggeser tidak disimpan.
    *Tes:* `src/lib/fiScenario.test.ts`, bagian MW-221a di
    `src/components/FinancialIndependenceCard.test.tsx`; kasus browser
    `fi-scenario-*` di `tests/cashflow_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [x] **MW-223a — Bulan yang sama, tahun ini lawan tahun lalu** (S)
  Ide 68 dari daftar ide (dipilih pemilik 16 Desember 2026). Baris pemasukan
  dan pengeluaran di Ringkasan mendapat baris pembanding bulan yang sama tahun
  lalu untuk cakupan dompet yang sama: pemasukan, pengeluaran, selisih, dan
  pengeluaran naik atau turun berapa persen. Selama bulan berjalan, tahun lalu
  dipotong di tanggal yang sama (`sameDayLastYear`), seperti pembanding bulan
  lalu (MW-190a). Baris tidak muncul untuk periode "Semua" atau kalau tahun
  lalu tidak ada pemasukan maupun pengeluaran terkonfirmasi. Saat nominal
  disembunyikan, angka dan persennya tidak tampil. Tidak ada kunci baru.
  Panduan "Kartu di Ringkasan" mendapat satu catatan.
  *Tes:* `src/lib/historyView.test.ts`; kasus browser `last-year-purpose-*` di
  `tests/cashflow_browser.py`.
  *Belum terbukti:* tes browser hanya dijalankan di CI.

- [x] **MW-224a — Tanda pengeluaran yang gak biasa** (S)
  Ide 69 dari daftar ide (dipilih pemilik 16 Desember 2026). Kartu
  "Pengeluaran gak biasa" di Ringkasan mendaftar pengeluaran terkonfirmasi
  bulan ini (sampai hari ini) yang setidaknya 3 kali nilai tengah kategori yang
  sama dalam 180 hari sebelum bulan ini, setelah ada minimal 5 catatan di
  kategori itu. Paling banyak 5, yang bedanya paling besar dulu; sisanya
  dihitung. Tiap baris: kategori, tanggal dan keterangan, nominal, dan "sekitar
  N× biasanya (nilai tengah)". Saat nominal disembunyikan, nominal, keterangan,
  dan kelipatannya tidak tampil. Catatan tidak diubah; tidak ada kunci baru.
  Panduan "Kartu di Ringkasan" mendapat satu catatan.
  *Keputusan agen (mudah dibatalkan):* patokan dibaca dari sebelum bulan ini,
  supaya beberapa belanja besar di bulan yang sama tidak menaikkan patokan
  satu sama lain; ambang 3× dan minimal 5 catatan.
  *Tes:* `src/lib/unusualSpending.test.ts`,
  `src/components/UnusualSpendingCard.test.tsx`; kasus browser `unusual-*` di
  `tests/cashflow_browser.py`.
  *Belum terbukti:* tes browser hanya dijalankan di CI.

- [x] **MW-225a — Biaya hidup per hari** (S)
  Ide 70 dari daftar ide (dipilih pemilik 16 Desember 2026). Kartu "Biaya hidup
  per hari" di Ringkasan: pengeluaran terkonfirmasi bulan ini sampai hari ini
  dibagi jumlah harinya, totalnya, lalu rata-rata per hari dari tiga bulan penuh
  terakhir yang ada pengeluarannya (paling jauh setahun) dan bulan ini berapa
  persen lebih tinggi atau rendah. Saat nominal disembunyikan, nominal dan
  persennya tidak tampil. Tidak ada kunci baru. Panduan "Kartu di Ringkasan"
  mendapat satu catatan.
  *Keputusan agen (mudah dibatalkan):* bulan kosong dilewati supaya rata-rata
  tidak turun karena bulan yang belum dicatat; biaya transfer tidak ikut.
  *Tes:* `src/lib/dailyCost.test.ts`, `src/components/DailyCostCard.test.tsx`;
  kasus browser `daily-cost-*` di `tests/cashflow_browser.py`.
  *Belum terbukti:* tes browser hanya dijalankan di CI.

- [x] **MW-226a — Perkiraan pemasukan bulan depan** (S)
  Ide 71 dari daftar ide (dipilih pemilik 16 Desember 2026). Kartu "Perkiraan
  pemasukan bulan depan" di Ringkasan: pemasukan yang tampak rutin (dari pola
  "Kelihatannya rutin") dihitung untuk bulan depan, yang mingguan sebanyak
  jatuhnya di bulan itu, beserta rata-rata pemasukan terkonfirmasi tiga bulan
  penuh terakhir yang ada pemasukannya (paling jauh setahun). Kalau belum ada
  yang rutin, perkiraannya memakai rata-rata itu. Saat nominal disembunyikan,
  atribut nominal tidak ditulis. Tidak ada kunci baru. Panduan "Kartu di
  Ringkasan" mendapat satu catatan.
  *Keputusan agen (mudah dibatalkan):* bila ada yang rutin, perkiraan hanya
  dari yang rutin supaya tidak menebak pemasukan sekali-sekali; rata-ratanya
  tetap ditampilkan sebagai pembanding.
  *Tes:* `src/lib/incomeForecast.test.ts`,
  `src/components/IncomeForecastCard.test.tsx`; kasus browser
  `income-forecast-*` di `tests/cashflow_browser.py`.
  *Belum terbukti:* tes browser hanya dijalankan di CI.
- [x] **MW-227a — Peringatan saldo minimum per dompet (ide 74).** Kartu
    “Saldo minimum dompet” di Ringkasan menyimpan satu saldo minimum per
    dompet di kunci sendiri `uangku:wallet-minimum:v1` (paling banyak 50,
    batas 4 KiB, tidak pernah ditimpa bila isinya tidak terbaca). Saldo
    dibaca dengan `walletBalance`, sama seperti kartu dompet; baris yang di
    bawah minimum tampil paling atas dengan peringatan, lalu yang tinggal
    10% atau kurang di atas minimum, lalu yang aman. Saat nominal
    disembunyikan, selisih tidak tampil di atribut. Isinya ikut “Cadangkan
    semuanya” dan pemulihannya. Panduan mendapat bagian “Saldo minimum
    dompet”.
    *Keputusan agen (mudah dibatalkan):* batas “hampir” 10% dari minimum.
    *Tes:* `src/lib/walletMinimum.test.ts`,
    `src/components/WalletMinimumCard.test.tsx`, `fullBackup.test.ts`,
    `persistence.test.ts`; kasus browser `wallet-minimum-*` di
    `tests/cashflow_browser.py` serta `full_backup_browser.py` dan
    `ux_browser.py`.
    *Belum terbukti:* tes browser hanya dijalankan di CI.

- [x] **MW-222a — Tampilan iPad dua kolom** (S)
  Ide 63 dari daftar ide (dipilih pemilik 16 Desember 2026). Di layar lebih
  dari 1000px (iPad mendatar dan komputer), kartu Ringkasan di bawah "Dompetmu"
  dan pasangan "Aman dibelanjakan hari ini" dan "Pembagi gaji" berjajar dua
  kolom dalam `.overview-cards`. "Tren", "Perkiraan saldo akhir bulan", dan
  "Kalender pengeluaran" tetap selebar halaman. Di 1000px ke bawah (iPad tegak
  dan HP) semuanya satu kolom seperti sebelumnya, sama dengan `.dashboard-columns`.
  Urutan DOM dan urutan Tab tidak berubah; kartu yang kosong tidak meninggalkan
  celah. Tidak ada kunci baru. Panduan "Tampilan dan sapaan" mendapat satu catatan.
  *Keputusan agen (mudah dibatalkan):* iPad tegak tetap satu kolom karena dengan
  sidebar tiap kolom cuma sekitar 250px; kartu di satu baris rata atas, bukan
  disamakan tingginya, supaya membuka formulir di satu kartu tidak meregangkan
  kartu sebelahnya.
  *Tes:* kasus browser `overview-two-columns` di `tests/cashflow_browser.py`.
  *Belum terbukti:* belum dicoba di iPad asli; tes browser hanya dijalankan di CI.

- [x] **MW-236 — Tetap cepat dengan data banyak**
  Permintaan pemilik 16 Desember 2026 (ide 82 dari daftar ide app keuangan
  lain): Uangku tetap cepat saat catatannya banyak.
  - [x] **a.** (S–M) Hitungan yang diulang tiap simpan dibuat lebih hemat,
    tanpa mengubah hasilnya. Daftar Transaksi memakai lagi baris riwayat yang
    catatan, tanggal posting, dan dompetnya sama seperti sebelumnya, jadi satu
    simpan tidak membangun ulang 10.000 baris. Laporan arus uang mengingat
    hasil cek tanggal dan pembersihan teks deskripsi bank per teks
    (`src/lib/stringMemo.ts`, dibatasi supaya memori tidak terus tumbuh).
    Panduan mendapat bagian “Tetap cepat dengan data banyak”.
    *Ukuran di mesin agen (Node, 10.000 catatan sintetis):* indeks riwayat
    sesudah satu simpan dari sekitar 70 ms jadi 15 ms; satu laporan bulanan
    dari 20 ms jadi 7 ms bila catatan tersebar 12 bulan, dan dari 100 ms jadi
    30 ms bila semuanya di bulan yang sama. Ringkasan menghitung beberapa
    laporan per simpan (bulan ini, bulan lalu, saran anggaran), jadi
    hematnya berlipat.
    *Keputusan agen (mudah dibatalkan):* baris dipakai lagi hanya bila setiap
    isian catatan bernilai sama persis; isian bertingkat selalu dihitung ulang.
    Batas anggaran tes performa tidak diubah.
    *Tes:* `src/lib/stringMemo.test.ts`, bagian MW-236a di
    `src/lib/historyView.test.ts`; tes laporan dan deskripsi bank yang ada
    tetap lolos tanpa diubah. Tes performa browser jalan di CI.
    *Belum terbukti:* angka di atas dari Node, bukan dari browser; validasi
    dokumen saat simpan (sekitar 40 ms di 10.000 catatan) belum disentuh.
  - [x] **b.** (M) Validasi dokumen saat simpan memakai lagi catatan yang
    sudah tervalidasi. *Ditutup tanpa perubahan kode (22 Desember 2026).*
    *Ukuran di mesin agen (Node, 10.000 catatan sintetis, satu dompet):*
    `validateSourceDocument` median 31 ms, paling lama 71 ms dari 15 kali.
    Simpan catatan biasa memvalidasi sekali (`prepareBackup` di
    `src/App.tsx`), jadi masih di bawah 100 ms yang terasa langsung.
    *Keputusan agen (mudah dibatalkan):* validasi tetap memeriksa seluruh
    dokumen tiap simpan, karena pemeriksaan antarcatatan (ID ganda, pasangan
    transfer, total bulanan) tidak bisa dilewati per catatan tanpa
    melemahkan penjaga data. Dibuka lagi kalau tes performa browser
    melewati anggarannya.
    *Belum terbukti:* angka dari Node, bukan dari Safari di iPhone, yang
    bisa dua sampai tiga kali lebih lambat.

- [x] **MW-241 — Checklist siap jual per fungsi** (S)
  Permintaan pemilik 16 Desember 2026: setelah semua ide selesai, setiap fungsi
  dirapikan sampai tidak ada yang setengah jadi, karena Uangku mungkin dijual,
  dengan desain anti-slop. Pemilik memilih masuk tahap ini 22 Desember 2026.
  *Selesai:* `docs/siap-jual.md` berisi delapan standar siap jual, urutan kerja
  (tahap 1 tampilan seluruh aplikasi dari bagian 16 panduan desain, termasuk
  ide 83 gerak; tahap 2 data yang harus benar di semua fungsi; tahap 3 per
  fungsi dengan sub-tugas terbuka dan batas yang tercatat; tahap 4 halaman
  jualan, ide 64), dan apa yang tidak masuk tahap ini (ide 19, 36, 39, 49, 50).
  *Keputusan agen (mudah dibatalkan):* sub-tugas yang butuh server (notifikasi
  rekap mingguan MW-204b, langganan kalender MW-216b) dan simulasi Monte Carlo
  MW-159c tidak dikerjakan; yang butuh server ditulis sebagai batas di Panduan.
  MW-109b tetap menunggu keputusan pemilik karena mengubah tempat penyimpanan.
  *Belum terbukti:* isi kolom "Sisa" dari `MICRO_TASKS.md`, catatan saat fitur
  dibuat, dan pencarian kode, belum dari melihat setiap layar di browser.

- [x] **MW-242 — Token gerak (ide 83, siap jual T1)** (S)
  Permintaan pemilik 16 Desember 2026 (ide 83 animasi, dikerjakan di tahap
  merapikan dengan panduan desain).
  *Selesai:* `dasar.css` punya `--ease` (`cubic-bezier(0.22, 1, 0.36, 1)`),
  `--motion-quick` (0,16 detik: hover, tekan, panah lipat) dan
  `--motion-panel` (0,2 detik: modal, lembar bawah di HP, notifikasi). Semua
  `transition` dan `animation` memakai token itu; durasi lama yang tersebar
  (0,08 sampai 0,2 detik dengan `ease-out` dan `ease`) hilang. Pindah tab di
  `.tab-group` tidak lagi diberi transisi karena pindah tab aksi yang sering
  diulang. Semuanya tetap mati di `prefers-reduced-motion`.
  *Keputusan agen (mudah dibatalkan):* modal dan latar belakangnya kini muncul
  dalam 0,2 detik (sebelumnya 0,08 sampai 0,1 detik), batas bawah panduan untuk
  menu dan modal; tidak ada gerak baru.
  *Tes:* `src/styles.test.ts` menolak `transition`/`animation` tanpa token,
  dengan detik tertulis langsung, atau `all` (gagal pada CSS sebelum MW ini).
  Tes browser tema dan kontras yang menunggu animasi jalan di CI.
  *Belum terbukti:* rasa gerak belum dilihat di HP asli.

- [x] **MW-243 — Sudut kartu, panel, dan modal (siap jual T2)** (S)
  Permintaan pemilik 22 Desember 2026 (tahap merapikan dengan panduan desain,
  bagian 6).
  *Selesai:* `--radius` turun dari 22px ke 16px untuk kartu dan panel, dan
  `--radius-modal` (20px) baru dipakai modal di semua lebar layar, termasuk
  sudut atas lembar bawah di HP. Di HP, kartu dan panel tidak lagi memakai
  18px sendiri, jadi sudutnya sama 16px di semua layar. Kotak di dalam kartu
  (rincian mata uang, catatan privasi, ringkasan impor, grafik saldo dompet,
  tinjauan impor massal, file impor, panel akun, area tarik file) turun dari
  14 atau 18px ke 12px, jadi sudut dalam selalu lebih kecil dari kartunya.
  *Keputusan agen (mudah dibatalkan):* catatan di menu samping tetap 14px karena
  tidak berada di dalam kartu, dan ikon file impor tetap 18px karena berdiri
  sendiri.
  *Tes:* `src/styles.test.ts` memeriksa nilai kedua token dan memastikan hanya
  kartu dan panel yang memakai `--radius` dan hanya modal yang memakai
  `--radius-modal` (gagal pada CSS sebelum MW ini).
  *Belum terbukti:* tampilan belum dilihat di HP asli.

- [x] **MW-244 — Berat huruf dan jarak huruf (siap jual T3)** (S)
  Permintaan pemilik 22 Desember 2026 (tahap merapikan dengan panduan desain,
  bagian 4).
  *Selesai:* 29 aturan yang memakai berat 700 (judul halaman, judul bagian,
  total, label grup tanggal, sorotan hari) kini 600; 700 tinggal di nama merek
  dan logo Uangku. Jarak huruf di teks bawah 16px kini 0: judul bagian dan
  panel, ikon dompet, kode mata uang, judul lipatan, catatan di menu samping,
  tulisan di bawah nama merek, remah roti di atas, dan nominal di tabel
  transaksi HP. Jarak huruf rapat di angka dan judul besar (16px ke atas)
  tetap.
  *Keputusan agen (mudah dibatalkan):* label huruf besar (kepala tabel, label
  grup tanggal, keterangan menu, label impor di HP, `.eyebrow`, tulisan kecil
  di bawah merek) masih berjarak lebar sampai T4 mengubahnya ke huruf kapital
  di awal saja, karena jarak lebar memang dipakai untuk huruf besar.
  *Tes:* `src/styles.test.ts` menolak berat 700 di luar merek dan jarak huruf
  bukan 0 di teks bawah 16px selain label huruf besar itu (gagal pada CSS
  sebelum MW ini).
  *Belum terbukti:* tampilan belum dilihat di HP asli.

- [x] **MW-245 — Label huruf besar jadi huruf kapital di awal (siap jual T4)** (S)
  Permintaan pemilik 22 Desember 2026 (tahap merapikan dengan panduan desain,
  bagian 4).
  *Selesai:* tidak ada lagi `text-transform: uppercase` di CSS. Kepala tabel
  transaksi dan impor, label grup tanggal di HP, label kolom impor di HP,
  `.eyebrow`, dan tulisan kecil di bawah merek kini tampil seperti ditulis,
  tanpa jarak huruf lebar. Teks yang ditulis huruf besar di kode juga diganti:
  "Ruang uangmu" di menu samping, "Sedikit dicatat, banyak terbantu" di
  Ringkasan, dan "Cara kerjanya" di halaman impor. Label 11px yang dulu huruf
  besar naik ke 12px agar tetap terbaca dalam huruf kecil.
  *Tes:* `src/styles.test.ts` menolak `text-transform: uppercase`, dan tes
  jarak huruf dari MW-244 tidak lagi memberi pengecualian untuk label huruf
  besar (keduanya gagal pada CSS sebelum MW ini).
  *Belum terbukti:* tampilan belum dilihat di HP asli.

- [x] **MW-246 — Dua tingkat bayangan netral (siap jual T5)** (S)
  Permintaan pemilik 22 Desember 2026 (tahap merapikan dengan panduan desain,
  bagian 6).
  *Selesai:* `:root` punya `--shadow-sm` dan `--shadow-lg` berwarna hitam
  netral (sebelumnya tiap bayangan punya warna hijau dan ukurannya sendiri),
  dan tema gelap menimpa keduanya. Yang besar hanya untuk modal; yang kecil
  untuk notifikasi, menu akun, dan tombol catat di HP. Bayangan di tempat yang
  tidak melayang dibuang: menu aktif di samping, tab mata uang, tab di kelompok
  tab, tombol panah geser jenis transaksi, dan navigasi bawah HP (yang sudah
  punya garis atas). Tombol aktif di pilihan bersegmen kini diberi garis tipis
  di dalam sebagai ganti bayangan. Token `--modal-shadow`, `--popover-shadow`,
  dan `--nav-shadow` tidak dipakai lagi dan dihapus dari tema gelap.
  *Tes:* `src/styles.test.ts` memeriksa kedua tingkat di tema terang dan gelap,
  menolak bayangan lain, dan memastikan hanya modal, notifikasi, menu akun, dan
  tombol catat yang punya bayangan (gagal pada CSS sebelum MW ini). Daftar
  token tema di `src/lib/themeSurfaces.test.ts` tidak lagi memuat tiga token
  bayangan lama.
  *Belum terbukti:* tampilan belum dilihat di HP asli.

- [x] **MW-247 — Tanda pisah dan titik di judul pendek (siap jual T6)** (S)
  Permintaan pemilik 22 Desember 2026 (tahap merapikan dengan panduan desain,
  bagian 11).
  *Selesai:* "Saran — pilih sendiri" di pratinjau kategori otomatis jadi
  "Saran, pilih sendiri", dan pilihan "Belum tercatat — buat sisi pasangannya"
  di modal transfer jadi "Belum tercatat, buat sisi pasangannya". Judul
  "Nggak harus sempurna" di menu samping dan "Mutasi masuk, catatan beres" di
  halaman impor tidak lagi bertitik. Tanda pisah yang berdiri sendiri sebagai
  tanda kosong (sel kategori, nominal nol) tetap.
  *Keputusan agen (mudah dibatalkan):* kalimat tebal yang langsung disambung
  kalimat lain di baris yang sama (spanduk data contoh, versi baru, catatan
  privasi, peringatan frasa sandi, impor biasa, tampilan sederhana) tetap
  bertitik karena di situ titik memisahkan dua kalimat. `CategoryAutomation.tsx`
  milik pekerjaan kategori otomatis, tapi tugas itu tidak punya PR terbuka, jadi
  satu kata di sana diubah di sini.
  *Tes:* `src/screenText.test.ts` (baru) menolak tanda pisah panjang di dalam
  teks dan judul `h1` sampai `h6` yang diakhiri titik (gagal pada kode sebelum
  MW ini); `tests/category_browser.py` ikut teks baru.

- [x] **MW-248 — Ukuran ikon dan satu ketebalan garis (siap jual T7)** (S)
  Permintaan pemilik 22 Desember 2026 (tahap merapikan dengan panduan desain,
  bagian 7).
  *Selesai:* `dasar.css` punya `--icon-sm` (16px), `--icon-md` (18px), dan
  `--icon-lg` (28px). Semua aturan ukuran ikon di CSS memakai token itu
  (sebelumnya 12 sampai 37px di 40-an aturan): 16 di teks, tombol, dan baris;
  18 di menu samping, navigasi bawah HP, kotak ikon (dompet, kartu angka,
  pengingat), dan ikon pembuka catatan; 28 untuk keadaan kosong, area tarik
  file, dan ikon file impor. Ketebalan garis yang ditimpa sendiri (1,3 sampai
  1,8 di delapan tempat) dibuang, jadi semua ikon memakai ketebalan bawaan
  lucide. Angka `size` di komponen disamakan dengan ukuran yang benar-benar
  tampil (84 tempat).
  *Keputusan agen (mudah dibatalkan):* ikon plus di tombol catat bulat di HP
  tetap 24px karena tombol itu 52px dan aksi utama; logo dan grafik tidak
  dihitung sebagai ikon.
  *Tes:* `src/icons.test.ts` (baru) menolak ukuran ikon CSS di luar ketiga
  token, ketebalan garis yang ditimpa, dan `size` selain 16, 18, atau 28 di
  komponen (gagal pada kode sebelum MW ini).
  *Belum terbukti:* tampilan belum dilihat di HP asli.

- [x] **MW-249 — Spasi di kelipatan 4 (siap jual T9)** (M)
  Permintaan pemilik 22 Desember 2026 (tahap merapikan dengan panduan desain,
  bagian 5).
  *Selesai:* 515 nilai `margin`, `padding`, dan `gap` di semua file CSS
  digeser ke kelipatan 4 terdekat. Angka ganjil ke kelipatan terdekat (13 ke
  12, 15 ke 16, 9 ke 8); angka yang tepat di tengah turun di bawah 20 (10 ke
  8, 14 ke 12, 18 ke 16) agar kontrol tetap ringkas, dan naik dari 22 (22 ke
  24, padding kartu kini 24 sesuai kepadatan panduan). Langkah 1, 2, dan 6px
  tetap boleh untuk garis tipis dan isi kontrol kecil.
  *Keputusan agen (mudah dibatalkan):* tinggi (`height`, `min-height`) belum
  digeser karena ikut menentukan ukuran tombol dan grafik; dirapikan per fungsi
  di Tahap 3. Aturan pembulatan di atas juga keputusan agen.
  *Tes:* `src/styles.test.ts` menolak margin, padding, dan celah di luar
  kelipatan 4 selain 1, 2, dan 6px (gagal pada CSS sebelum MW ini). Tes
  browser tata letak HP dan iPad jalan di CI.
  *Belum terbukti:* tampilan belum dilihat di HP asli.

- [x] **MW-250 — Ringkasan punya satu elemen utama (siap jual T8)** (S)
  Permintaan pemilik 22 Desember 2026 (tahap merapikan dengan panduan desain,
  bagian 5, "Ritme, bukan keseragaman").
  *Selesai:* di layar lebar, kartu saldo kini mengisi kolom kiri yang lebar dan
  kartu uang masuk dan uang keluar ditumpuk di kolom kanan, tanpa tinggi
  minimum, jadi tidak lagi tampil sebagai tiga kotak sama tinggi. Angka saldo
  sedikit lebih besar (28 sampai 44px) dan angka di kedua kartu kecil sedikit
  lebih kecil (20 sampai 24px). Di bawah 1000px kartu saldo selebar layar dan
  kedua kartu kecil berdampingan di bawahnya, juga tanpa tinggi minimum.
  *Keputusan agen (mudah dibatalkan):* pembagian kolom 1,7 banding 1 dan ukuran
  angka di atas. Tampilan baru belum dilihat di browser sebelum digabung
  (browser di mesin agen tidak tersedia), jadi dicek di situs setelah terbit.
  *Tes:* `src/styles.test.ts` memeriksa kisi Ringkasan dua kolom di semua lebar
  dan tidak ada tinggi minimum di kartu angka (gagal pada CSS sebelum MW ini).
  *Belum terbukti:* tampilan belum dilihat di HP asli.
- [x] **MW-251 — Ganti nama kategori ikut memindahkan pengaturan per kategori (siap jual D1)** (S)
  Simpan pengaturan di Kelola kategori sekarang juga memindahkan ikon (MW-198a),
  kelompok Kakeibo (MW-205b), tanda kebutuhan/keinginan (MW-220a), hari tanpa
  jajan (MW-215a), target hemat (MW-232a) dan aturan nabung yang mencocokkan
  kategori ke nama baru, masing-masing lewat penyimpan kuncinya sendiri dengan
  klaim teks lama. Pecahan struk ikut hanya kalau catatan lama juga diganti.
  Kalau nama baru sudah punya pengaturannya sendiri, yang itu dipakai, sama
  seperti anggaran. Kunci yang gagal ditulis tetap memakai nama lama dan
  disebut di pesan simpan. Anggaran mingguan per mata uang, jadi tidak berubah.
  *Tes:* `src/lib/categoryRenameExtras.test.ts` (pindah, tabrakan nama,
  rantai ganti nama, pecahan struk, satu kunci gagal).
  *Belum terbukti:* alurnya belum dicoba di browser asli.
- [x] **MW-252 — Tanggal cek saldo ikut cadangan lengkap (siap jual D2)** (S)
  Tanggal cek saldo yang cocok per dompet (MW-116b) sekarang ditulis ke
  "Cadangkan semuanya" sebagai bagian `balanceChecks` dan dipulihkan bersama
  isian lain, sesuai keputusan pemilik 15 Desember 2026 ("Semuanya ke file
  cadangan"). Bagian kosong tidak ditulis, bagian rusak menolak seluruh file
  dengan kata-kata, dan isi tersimpan yang tidak terbaca menolak pembuatan
  cadangan seperti isian lain. Cek saldo yang cocok juga memicu file cadangan
  otomatis menulis ulang.
  *Tes:* `src/lib/fullBackup.test.ts` (tulis, baca, kosong, rusak),
  `src/lib/persistence.test.ts` (pemulihan per kunci), dan
  `tests/full_backup_browser.py` (cadangan dan pulihkan di browser, CI).
  *Belum terbukti:* belum dicoba dengan file cadangan asli pemilik.
- [x] **MW-253 — Pecahan struk dihitung di semua kartu kategori (siap jual D3)** (S)
  Baris pecahan struk (MW-235a) sekarang dihitung di kategorinya sendiri juga
  di periode gajian, target hemat, peringatan anggaran di formulir transaksi,
  ringkasan untuk AI, refleksi bulanan (Kakeibo), rekap mingguan (struknya
  tetap satu belanja), hari tanpa jajan (hari terhitung jajan kalau salah satu
  barisnya di kategori jajan), aturan nabung per kategori (hanya baris di
  kategori itu), dan acara. Pengeluaran gak biasa dan inflasi pribadi sengaja
  tetap membandingkan struk utuh.
  *Tes:* `src/lib/receiptSplitsCards.test.ts` (satu struk dua baris di tiap
  perhitungan, dibandingkan tanpa pecahan).
  *Belum terbukti:* kartu belum dilihat di browser dengan struk asli.
- [x] **MW-254 Pilihan tampilan diingat (siap jual D4).** Rentang "Rasio
  tabungan", geseran "Coba skenario", serta dompet dan rentang "Grafik saldo per
  dompet" disimpan di perangkat ini, masing-masing di kuncinya sendiri
  (`src/lib/viewChoices.ts`). Seperti tema dan rentang Tren, pilihan tampilan
  tidak ikut ke file cadangan. Nilai yang rusak atau dompet yang sudah tidak ada
  kembali ke bawaan kartu.
  *Tes:* `src/lib/viewChoices.test.ts`.
  *Belum terbukti:* belum dicoba buka ulang halaman di browser.
- [x] **MW-255 — Peringatan saldo minimum di mode sederhana (siap jual tahap 3)** (S)
  Mode sederhana menyembunyikan kartu "Saldo minimum dompet", padahal isinya
  peringatan. Sekarang dompet yang di bawah atau mendekati minimumnya tetap
  tampil di atas catatan mode sederhana, dengan tautan ke tampilan lengkap untuk
  mengatur angkanya. Kalau semua aman, tidak ada yang tampil.
  *Tes:* `src/components/WalletMinimumWarning.test.tsx`.
  *Belum terbukti:* belum dilihat di browser.
- [x] **MW-256 — Kategori lama tetap bisa disaring (siap jual tahap 3)** (S)
  Filter kategori di Transaksi dulu hanya memuat kategori dari pengaturan, jadi
  catatan lama dengan kategori yang sudah dihapus tidak bisa disaring. Sekarang
  nama yang masih dipakai catatan tapi tidak ada di pengaturan muncul di bagian
  "Tidak ada lagi di pengaturan" pada filter yang sama. Transfer dan
  penyesuaian tidak dihitung karena filter kategori memang tidak memuatnya.
  Tidak ada kunci baru.
  *Tes:* `src/components/HistoryFilters.test.ts`.
  *Belum terbukti:* belum dilihat di browser.
- [x] **MW-257 — Sub-kategori tidak hilang diam-diam (siap jual tahap 3)** (S)
  Mengganti kategori di formulir transaksi dulu langsung mengosongkan
  sub-kategori tanpa kabar. Sekarang formulir menulis bahwa sub-kategori itu
  dilepas, dengan tombol "Pakai juga di [kategori baru]". Kembali ke kategori
  lama mengembalikan sub-kategorinya; mengetik sub-kategori baru menutup
  pesannya. Yang tersimpan tetap hanya sub-kategori yang ada di kolom saat
  Simpan. Tidak ada kunci baru.
  *Tes:* kasus browser `subcategories` di `tests/cashflow_browser.py`.
  *Belum terbukti:* tes browser hanya jalan di CI.
- [x] **MW-258 — Pembulatan Target hemat dijelaskan (siap jual tahap 3)** (S)
  Kartu "Target hemat" sekarang menulis sekali di bawah daftar targetnya bahwa
  "Biasanya" dibulatkan ke atas dan batasnya ke bawah, jadi batas tidak pernah
  lebih longgar dari potongan yang dipilih. Catatan Panduan ikut diperjelas.
  Perhitungannya tidak berubah.
  *Tes:* `src/components/SavingTargetsCard.test.tsx`.
- [x] **MW-259 — Perkiraan pemasukan menyebut dasarnya (siap jual tahap 3)** (S)
  Saat ada pemasukan yang tampak rutin, kartu "Perkiraan pemasukan bulan
  depan" sekarang menulis bahwa angkanya hanya dari yang rutin, pemasukan
  sekali-sekali seperti bonus atau kerja lepas tidak dihitung, dan rata-rata di
  bawahnya memasukkan semuanya sebagai pembanding. Perhitungannya tidak berubah.
  *Tes:* `src/components/IncomeForecastCard.test.tsx`.
- [x] **MW-260 — Semua halaman dicek di ukuran iPad (siap jual T10)** (S)
  Keputusan pemilik 22 Desember 2026: Uangku harus optimal di Chrome dan
  Safari, di desktop, iPad, dan iPhone. Suite baru `tests/tablet_browser.py`
  membuka Ringkasan, Dompet, Transaksi, Impor mutasi, Panduan, dan formulir
  “Catat transaksi” di iPad tegak (820x1180, tema terang) dan mendatar
  (1180x820, tema gelap) dengan sentuh menyala, di Chromium, Firefox, dan
  WebKit. Gagal kalau halaman bisa digeser ke samping atau ada bagian yang
  keluar dari tepi layar di luar area gulir; tombol dan isian di bawah 24px
  dihitung di laporan untuk dirapikan, belum jadi syarat lulus. Tangkapan
  layar tiap halaman masuk bukti CI. Data sintetis saja.
  *Keputusan agen (mudah dibatalkan):* sasaran sentuh kecil dicatat dulu,
  bukan digagalkan, karena kotak centang memang 15px sekarang; dirapikan di
  pemeriksaan tampilan per kartu.
  *Belum terbukti:* ukuran layar diemulasi di mesin browser Playwright di
  Linux, bukan iPad asli atau Safari asli.
- [x] **MW-261 — Data contoh: satu kartu untuk fitur yang butuh data sendiri (siap jual T12)** (S)
  Di data contoh, 21 kartu di Ringkasan (kekayaan bersih sampai inflasi
  pribadi) dulu masing-masing hanya berkata bisa dipakai setelah memakai data
  sendiri. Sekarang kartu itu tidak tampil di data contoh, dan satu kartu
  "Terbuka setelah memakai data sendiri" menyebut nama semuanya. Dengan data
  sendiri tidak ada yang berubah. Tidak ada kunci baru.
  *Tes:* `src/components/OwnDataFeaturesCard.test.tsx`; kasus browser
  `storage-gating` di `tests/ux_browser.py` memeriksa kartunya di data contoh.
  *Belum terbukti:* tes browser hanya jalan di CI.
- [x] **MW-262 — Menu ikon di iPad tegak (siap jual T13)** (S)
  Pilihan pemilik 22 Desember 2026: "Ikon aja di samping". Antara 761px dan
  1000px (iPad tegak) menu samping sekarang selebar 76px dan hanya berisi ikon;
  nama tiap menu tetap dibaca pembaca layar, jumlah catatan yang perlu
  dirapikan jadi lencana kecil di ikon Transaksi. Tip, tombol cadangan, dan
  nama ruang disembunyikan di lebar ini; cadangkan dan pulihkan tetap ada di
  menu akun di kanan atas. Di atas 1000px menu lengkap seperti dulu, di bawah
  761px tetap bar bawah. Aturannya di `src/styles/menu-ikon.css`.
  *Tes:* `tests/tablet_browser.py` memeriksa menu ikon 80px atau kurang dan
  halaman minimal 700px di iPad tegak, menu lengkap di iPad mendatar.
  *Belum terbukti:* ukuran layar diemulasi di Playwright, bukan iPad asli.
- [x] **MW-263 — Hierarki tulisan kartu Ringkasan (siap jual T14)** (S)
  Hasil cek tampilan 22 Desember 2026. Di kartu Ringkasan judul kartu sekarang
  15px tebal 600 dengan warna teks utama, dan isi tanpa ukuran sendiri ikut
  14px dari skala (jadi ikut membesar di pengaturan huruf besar), sehingga
  judul tidak lagi lebih kecil dari isinya. "Belum cukup data" di Umur uang
  dan Angka kebebasan finansial tampil kecil dan pudar, bukan seukuran angka.
  Di Rasio tabungan, bulan tanpa pemasukan tidak lagi tebal. Rekap mingguan:
  label minggu hanya tanggal, nama bulan di bawahnya hanya di minggu pertama
  tiap bulan, dan judul minggu diberi jarak dari grafik.
  *Tes:* `WeeklyRecapCard.test.tsx`, `FinancialIndependenceCard.test.tsx`.
  *Belum terbukti:* tampilan dilihat lewat tangkapan layar CI, bukan perangkat asli.

- [x] **MW-264 — Kartu Ringkasan tanpa celah, judul tanpa simbol (siap jual T14)** (S)
  Sisa hasil cek tampilan 22 Desember 2026. Di dua kolom (di atas 1000px)
  kartu pendek di samping kartu tinggi tidak lagi meninggalkan celah: tiap
  kartu memakai baris 4px sebanyak tingginya, jadi kartu berikutnya langsung
  mulai di bawahnya. Urutan baca dan urutan tombol Tab tetap urutan kartu.
  Grafik selebar halaman tetap menunggu dua kolom selesai. Simbol “✳” di
  belakang judul Ringkasan dibuang: di iPhone dan iPad Safari ia tampil
  sebagai emoji hijau dan tidak berarti apa-apa.
  *Keputusan agen (mudah dibatalkan):* tata letak dihitung dengan
  ResizeObserver tanpa dependency baru; tanpa ResizeObserver kisi tetap
  seperti sebelumnya.
  *Tes:* `src/hooks/useMasonry.test.ts`; kasus browser
  `overview-two-columns-*` memeriksa jarak antar kartu di satu kolom.
  *Belum terbukti:* tes browser hanya dijalankan di CI; perangkat asli belum.

- [x] **MW-265 — Gerak saat kartu lipat dan menu akun dibuka (ide 83)** (S)
  Sisa ide 83 sesudah MW-242. Panduan desain bagian 12 memberi gerak untuk
  “menu terbuka”; sebelumnya isi kartu lipat (Perkiraan saldo, Tren, Kalender
  belanja, dan lainnya) dan menu akun muncul seketika. Sekarang isi kartu lipat
  muncul dengan `fade-in` dan menu akun turun 4px sambil muncul (`drop-in`),
  keduanya 0,2 detik dengan token `--motion-panel` dan `--ease`. Hanya
  `opacity` dan `transform`; tinggi kartu tidak dianimasikan, dan semuanya mati
  di `prefers-reduced-motion`.
  *Tes:* `src/styles.test.ts` (token gerak).
  *Belum terbukti:* rasa gerak dilihat di perangkat asli (masuk daftar T11).

- [x] **MW-266 — Daftar cek di perangkat asli (siap jual T11)** (S)
  `docs/cek-perangkat-asli.md`: yang hanya bisa dibuktikan di iPhone dan iPad
  Safari, Chrome di komputer, dan Safari di Mac (bilah alamat, papan angka,
  pemilih tanggal, lembar formulir dan papan ketik, Layar Utama, unduh dan
  pulihkan cadangan lewat aplikasi File, menu ikon iPad tegak, dua kolom tanpa
  celah, papan ketik, perbesaran 200%, Kurangi Gerakan). T11 di siap-jual
  tetap terbuka sampai pemilik mencobanya.

- [x] **MW-267 — Rapikan sisa tahap 3 siap jual** (S)
  Baris tahap 3 yang hanya menunggu D1–D4 dicoret karena keempatnya sudah
  beres (MW-251 sampai MW-254); yang tersisa di baris itu tinggal periksa
  standar. MW-205b ditandai beres karena sudah dikerjakan di MW-251. Dua batas
  yang butuh server ditulis di Panduan: rekap mingguan tidak dikirim ke
  notifikasi Senin (MW-204b), dan belum ada langganan kalender yang
  memperbarui sendiri (MW-216b). Keduanya tetap terbuka di sini sampai ada
  server.
  *Tes:* tes Panduan yang ada (`guideSections.test.ts`).

- [x] **MW-268 — Hari tanpa jajan mulai dari catatan pertama** (S)
  Ditemukan saat periksa standar 5 (keadaan lain) di situs: catatan baru yang
  masih kosong menampilkan "22 dari 22 hari tanpa jajan" dan rekor 22 hari,
  padahal belum ada catatan sama sekali. Sekarang hari sebelum catatan
  pertama di mata uang itu tidak dihitung (kotak tanpa garis, "sebelum
  catatan pertama"), dan kalau belum ada catatan kartu menjelaskan bahwa
  hitungan mulai dari catatan pertama. Panduan menjelaskan kotak baru itu.
  *Tes:* `noSpend.test.ts` dan `NoSpendCard.test.tsx` (hari sebelum catatan
  pertama, buku kosong); tes browser `no_spend` untuk November yang dimulai
  tanggal 20.

- [x] **MW-269 — "Persisten: tidak" jadi kata biasa** (S)
  Ditemukan saat periksa standar di situs: tanda di samping "Tersimpan di
  browser" berbunyi "Persisten: tidak", istilah teknis yang tidak bilang apa
  yang perlu dilakukan. Sekarang tanda itu berbunyi "Cadangkan rutin", di
  menu akun "Browser bisa menghapus catatan saat penuh", dan di jendela
  Privasi "Dilindungi dari hapus otomatis". Penjelasan di jendela itu juga
  tanpa kata "persisten". Cara kerjanya tidak berubah.
  *Tes:* `storagePersistence.test.ts` dan tes browser penyimpanan di
  `ux_browser.py`.

- [x] **MW-270 — satu pilihan periode di Ringkasan** (S)
  Ditemukan saat periksa standar di layar HP: kartu arus rekening punya dua
  pilihan untuk hal yang sama, "Periode" (bulan ini atau Seluruh catatan)
  dan pemilih bulan dengan panah, yang juga punya "Seluruh catatan". Di HP
  keduanya bertumpuk dan nama bulan di pemilih terpotong jadi "Desember ...".
  Sekarang pilihan "Periode" dihapus; pemilih bulan jadi satu-satunya
  (termasuk "Seluruh catatan"), dan gaya pilihan Dompet tidak lagi ikut
  mempersempit pemilih bulan di HP.
  *Tes:* tes browser arus rekening, kategori, dan tinjau mutasi memakai
  pemilih bulan.

- [x] **MW-271 — grafik saldo dompet kosong tidak menggambar garis datar** (S)
  Ditemukan saat periksa standar di buku kosong: "Grafik saldo per dompet"
  menggambar garis datar di nol dengan ruang kosong di bawahnya, plus
  "Saldo BCA sama dengan akhir Jul 2026. Terendah Rp 0, tertinggi Rp 0",
  yang tidak memberi tahu apa-apa. Sekarang dompet yang saldonya nol
  sepanjang rentang menampilkan satu kalimat bahwa garisnya muncul setelah
  ada catatan yang mengubah saldo. Mode privasi tidak berubah. Panduan
  menambah catatan itu.
  *Tes:* `WalletBalanceChart.test.tsx` (dompet baru tanpa catatan).

- [x] **MW-272 — mode sederhana sesuai penjelasannya** (S)
  Ditemukan saat periksa standar 7: di mode sederhana Ringkasan masih
  menampilkan Pembagi gaji, Pembagian 50/30/20 dan Rekap tahunan, padahal
  menu akun bilang "Hanya saldo, arus uang, kategori dan transaksi terbaru".
  Sekarang ketiga kartu analisis itu ikut disembunyikan. Akan datang dan
  "Rutin bulan ini" tetap tampil karena dipakai untuk mencatat tagihan.
  Tulisan di menu akun, catatan di bawah Ringkasan, dan Panduan menyebut
  kartu yang tampil apa adanya.
  *Tes:* tes browser `simple_overview` (Pembagi gaji hilang di mode
  sederhana).

- [x] **MW-273 — tes untuk tulisan "Terbaca" di bawah kolom jumlah** (S)
  Ditemukan saat periksa standar 8: `MoneyEcho` dipakai di hampir semua
  formulir jumlah tapi belum punya tes sendiri. Tesnya memeriksa pemisah
  ribuan Rupiah, desimal Lira, jumlah kosong, pendek atau tak terbaca, dan
  jumlah yang disamarkan saat mode privasi menyala. Tampilan tidak berubah.
  *Tes:* `MoneyEcho.test.tsx`.

- [x] **MW-274 — tes untuk daftar "Transfer antar dompet"** (S)
  Ditemukan saat periksa standar 8: tes browser untuk pencari pasangan
  transfer tidak pernah sampai ke catatan "Ada catatan lain dengan nominal
  sama". Tes baru memeriksa daftar kosong, dua sisi pasangan dengan
  nominalnya, catatan nominal kembar, dan jumlah serta keterangan yang
  disamarkan saat mode privasi menyala. Tampilan tidak berubah.
  *Tes:* `TransferPairFinder.test.tsx`.

- [x] **MW-275 — tanggal periode cukup sekali di HP** (S)
  Ditemukan saat cek web live sesudah MW-270: di HP, "1 Des 2026 – 23 Des
  2026" tampil dua kali, di kartu saldo dan lagi di bawah pilihan Dompet.
  Sekarang di HP tanggalnya cukup di kartu saldo. Di komputer dan iPad
  tetap di samping pilihan bulan seperti sebelumnya.
  *Tes:* tes browser `ux_browser` (di HP tanggal ada di kartu saldo dan
  tidak dobel).

- [x] **MW-276 — kartu "Ikon kategori" dilipat seperti kartu lain** (S)
  Ditemukan saat periksa standar 3 (konsisten): kartu ini satu-satunya
  yang memakai lipatan bawaan browser, jadi di HP tampil sebagai kotak
  berisi satu kata kecil tanpa penjelasan dan tanpa tanda bisa dibuka.
  Sekarang memakai kepala lipatan yang sama dengan Tren, Kalender dan
  Tempat belanja teratas: judul, satu baris penjelasan (atau jumlah
  kategori yang sudah punya emoji), dan panah. Isinya tidak berubah.
  *Tes:* `CategoryIconsCard.test.tsx` (kepala lipatan, awal tertutup);
  tes browser `category_icons` membuka kartu lewat judulnya seperti
  sebelumnya.

- [x] **MW-277 — kartu kosong bilang kosong (Rekap mingguan, Rasio tabungan, Tantangan 52 minggu)** (S)
  Ditemukan saat periksa standar 4 (keadaan kosong) di HP.
  Di buku tanpa catatan, Rekap mingguan tidak lagi menggambar 12 batang
  Rp 0 dan Rasio tabungan tidak lagi menulis "Tanpa pemasukan" di tiap
  bulan; keduanya cukup satu kalimat. Contoh di Tantangan 52 minggu kini
  menyebut mata uangnya (Rp 10.000 per bagian, Rp 13.780.000 setahun).
  *Tes:* `WeeklyRecapCard.test.tsx`, `SavingsRateCard.test.tsx`,
  `Challenge52Card.test.tsx`.

- [x] **MW-278 — kotak impor di HP dan iPad tidak menyuruh "taruh file"** (S)
  Ditemukan saat periksa standar 6 (perangkat): layar sentuh tidak bisa
  menaruh file, jadi di sana judulnya jadi "Impor file Excel mutasi" dan
  baris "atau pilih file" hilang; tombol pilih file tetap sama. Komputer
  dengan tetikus tetap melihat teks lama.
  *Tes:* `importDropTouch.test.ts` (aturan CSS layar sentuh).

- [x] **MW-279 — pilihan "Simpan ke dompet" di HP selebar kartunya** (S)
  Ditemukan saat periksa standar 2 (tata letak) di 500px: batas lebar
  330px untuk komputer membuat pilihan dompet lebih sempit dari kotak
  file di bawahnya. Di bawah 600px batas itu dilepas.
  *Tes:* `importDropTouch.test.ts`.

- [x] **MW-280 — Transaksi tanpa catatan tidak menawarkan kategori massal** (S)
  Ditemukan saat periksa standar 4 (keadaan kosong): baris "0 transaksi"
  masih menulis "Pilih catatan di halaman ini untuk kategori massal."
  Kalimat itu kini muncul hanya kalau ada catatan yang bisa dipilih.
  *Tes:* `useHistoryView.test.tsx`.

- [x] **MW-281 — periksa standar: Aturan nabung kecil dan Tantangan 52 minggu** (S)
  Delapan standar siap jual dicek untuk dua kartu ini: semua sub-tugas
  beres, keduanya ikut "Cadangkan semuanya", ada di Panduan, menyembunyikan
  nominal di mode privasi, menolak nominal yang terlalu besar, dan punya tes
  unit dan browser. Satu temuan: contoh "sisihkan 10.000" tanpa mata uang.
  Contoh di kedua kartu kini memakai `exampleAmount` (Rp 10.000, atau 10
  untuk mata uang lain) dan menyebut mata uangnya. Induk MW-206 dan MW-207
  dicentang karena semua sub-tugasnya sudah selesai.
  *Tes:* `exampleAmount.test.ts`, `SaveRulesCard.test.tsx`,
  `Challenge52Card.test.tsx`.

- [x] **MW-282 — periksa standar: Utang dan cicilan** (S)
  Delapan standar siap jual dicek untuk kartu Utang dan cicilan: semua
  sub-tugas MW-178 beres, data ikut "Cadangkan semuanya", ada di Panduan,
  mode privasi menyembunyikan nama, nominal, dan grafik, nama dibatasi 60
  huruf dan nominal ditolak bila terlalu besar, ada teks kosong dan demo.
  Di browser (500px, gelap) nama 60 huruf tanpa spasi dipotong rapi dengan
  elipsis di kartu ini dan di "Jatuh tempo ke kalender", tanpa geser ke
  samping; nama lengkapnya tetap di label tombol dan di formulir Ubah.
  Tidak ada yang perlu diubah di kode. Induk MW-178 dicentang.

- [x] **MW-283 — Contoh nominal ikut tersembunyi di mode privasi** (S)
  Ditemukan oleh tes browser mode privasi: contoh "Rp 10.000" dari MW-277
  dan MW-281 masih tampil saat nominal disembunyikan. Contoh di Tantangan
  52 minggu dan Aturan nabung kecil kini memakai `fixedAmountText`, yang di
  mode privasi menulis "10.000 IDR" tanpa simbol mata uang, sama seperti
  pilihan pembulatan di Hitungan pembulatan (yang kini memakai fungsi yang
  sama).
  *Tes:* `exampleAmount.test.ts`, `Challenge52Card.test.tsx`, tes browser
  `privacy-mode`.

- [x] **MW-284 — Pesan nominal yang tidak terbaca menyebut sebabnya** (S)
  Ditemukan saat periksa standar Dompet dan saldo awal (nominal besar):
  saldo awal 999.999.999.999.999 ditolak dengan saran "angka tanpa
  pengelompokan", padahal titik ribuan diterima dan masalahnya angka yang
  terlalu besar. `moneyInputProblem` kini membedakan nominal terlalu besar
  dari cara tulis yang belum terbaca dan memberi contoh (1.500.000 atau
  1.500.000,50). Dipakai di formulir dompet dan formulir catat transaksi,
  yang sebelumnya hanya menulis "Isi dompet dan nominal yang valid."
  *Tes:* `moneyInputProblem.test.ts`.

- [x] **MW-285 — Nama dompet panjang dipotong rapi di kartu Dompet** (S)
  Ditemukan saat periksa standar Dompet dan saldo awal (nama panjang): nama
  60 huruf tanpa spasi menabrak tombol "Atur" dan membuat halaman Dompet
  bisa digeser ke samping di layar 1440px. Namanya kini dipotong dengan
  elipsis di kolomnya; nama lengkap tetap di label tombol, di formulir
  Atur, dan muncul saat kursor diarahkan.
  *Tes:* `walletCardName.test.ts`.

- [x] **MW-286 — Kata-kata formulir Cek saldo** (S)
  Ditemukan saat periksa standar Cek saldo: judul kecil formulir masih
  "Kategori bisa dibereskan nanti" dan contoh keterangannya "makan siang",
  padahal cek saldo tidak memakai kategori. Kini kalimatnya menyuruh
  membuka aplikasi bank atau e-wallet, dan contohnya "cek saldo akhir bulan".
  *Tes:* `entryTypeLabels.test.ts`.

- [x] **MW-287 — Nama mata uang dalam bahasa Indonesia** (S)
  Ditemukan saat periksa standar Beberapa mata uang: di "Kelola mata uang"
  dan tab mata uang, selain Rupiah, Lira Turki, dan Dolar AS namanya masih
  bahasa Inggris dari daftar ISO ("UAE Dirham", "Swiss Franc"), dan daftar
  tambah memuat kode dana seperti USN dan UYI yang tidak dipakai di dompet.
  Kini nama memakai bahasa Indonesia dari browser (cadangannya label
  katalog), pencarian tetap menerima nama Inggris, dan kode dana tidak
  ditawarkan kecuali sudah dipakai dompet. Data katalog dan data
  tersimpan tidak berubah.
  *Tes:* `currencyCatalog.test.ts`; `tests/currency_import_browser.py` visual.

- [x] **MW-288 — Kurs "1.000" tidak lagi terbaca 1** (S)
  Ditemukan saat periksa standar Beberapa mata uang: kurs acuan "1.000"
  tersimpan sebagai 1, padahal dalam bahasa Indonesia itu seribu. Kurs di
  formulir transfer beda mata uang sama ("16.000" jadi 16). Kini titik
  tunggal dengan tepat tiga angka ditolak karena ambigu, seperti nominal,
  dan pesannya memberi contoh 16000 atau 0,0291. Juga "Anda" diganti
  "kamu" di dua kalimat supaya sama dengan bagian lain.
  *Tes:* `referenceRates.test.ts`.

- [x] **MW-289 — Isian kosong memakai pesan Uangku, bukan pesan browser** (S)
  Ditemukan saat periksa standar Catat transaksi: menyimpan tanpa nominal
  memunculkan "Please fill out this field." dari browser, yang mengikuti
  bahasa perangkat (Inggris atau Turki). Formulir catat transaksi dan dompet
  kini mematikan pesan browser dan memakai pesannya sendiri: "Isi nominalnya
  dulu.", "Isi nama dompet terlebih dahulu.", "Pilih dompet tujuan yang
  tersedia." Atribut required tetap ada untuk pembaca layar.
  *Tes:* `moneyInputProblem.test.ts`, `formOwnMessages.test.ts`.

- [x] **MW-290 — Kolom nama template langsung terlihat di HP** (S)
  Ditemukan saat periksa standar Template: di layar HP, menekan "Simpan
  sebagai template" membuka kolom nama di bawah layar, jadi tombol Simpan
  template tidak terlihat. Kini bagian itu digeser ke layar. Pesan "klik
  Simpan transaksi" menjadi "pilih Simpan transaksi", dan Panduan menulis
  "Ketuk atau klik judul transaksi".
  *Tes:* `touchWords.test.ts`.

- [x] **MW-291 — "Sudah dicatat" di Rutin bulan ini** (S)
  Ditemukan saat periksa standar Template dan "Rutin bulan ini": tagihan
  yang dicatat dengan cara lain (misalnya dari mutasi bank) tetap tampil
  belum dicatat sebulan penuh, dan "Aman dibelanjakan" mengurangkannya dua
  kali. Kini tiap rutin yang belum dicatat punya tombol "Sudah dicatat" di
  samping "Catat". Tombol itu hanya menandai rutin, tanpa membuat transaksi,
  dan pesannya punya "Urungkan". Tandanya disimpan di template yang sama,
  jadi ikut "Cadangkan semuanya". Panduan ditambah satu langkah.
  *Tes:* `transactionTemplates.test.ts`, `MonthlyRoutines.test.tsx`,
  `tests/category_browser.py` monthly_routines.
- [x] **MW-292 — Impor CSV umum: saran format tanggal dan pratinjau yang lebih jelas** (S)
  Ditemukan saat periksa standar Impor mutasi bank dengan file CSV palsu.
  Format tanggal selalu mulai di YYYY-MM-DD tanpa saran, padahal file bank
  Indonesia biasanya DD/MM/YYYY; saran urutan file baru muncul setelah format
  tanggalnya benar. Kini format tanggal ikut diberi "Pakai saran". Bila hari
  dan bulan sama-sama bisa dibaca, saran memilih bacaan yang tanggalnya paling
  rapat. Label pembaca layar tiap baris pratinjau tidak lagi memuat kode
  internal baris, tetapi keterangan dan tanggalnya. Ringkasan sesudah simpan
  ikut digulir ke layar dan nama dompet panjang tidak lagi melebar ke samping.
  File yang semuanya sudah pernah diimpor kini mengatakannya dengan jelas.
  Sekalian: petunjuk kurs di Catat transaksi tidak lagi memberi contoh
  angka tetap (16000 salah arah untuk pasangan lain), cukup "tanpa titik
  ribuan; pecahan memakai koma".
  *Tes:* `genericImportHints.test.ts`, `importRowNames.test.ts`,
  `tests/browser_smoke.py` (impor ulang Ziraat).
- [x] **MW-293 — Transfer antar dompet: urungkan gabung, tombol bernama** (S)
  Ditemukan saat periksa standar Transfer antar dompet dengan dua catatan
  contoh. "Gabung jadi transfer" langsung mengganti dua catatan tanpa jalan
  balik; kini pesannya punya "Urungkan" bila kedua catatan tanpa data bank.
  Pesan itu tampil di dalam dialog, jadi bisa dicapai dengan keyboard. Tombol
  tiap pasangan menyebut dompet dan tanggalnya untuk pembaca layar, label
  "Belum dikategorikan" tidak ditampilkan lagi, daftar yang habis diperiksa
  bilang "Semua pasangan sudah diperiksa.", dan dialog serta Panduan
  menjelaskan bahwa "Bukan transfer" hanya berlaku sampai Uangku dibuka lagi.
  *Tes:* `TransferPairFinder.test.tsx`, `tests/wallet_browser.py` transfer_pairs.
- [x] **MW-294 — Pesan dengan "Urungkan" tidak hilang saat sedang dipakai** (S)
  Ditemukan saat periksa standar Batalkan hapus atau ubah. Pesan dengan
  tombol hilang setelah 10 detik walaupun sedang ditunjuk atau dipilih dengan
  keyboard, jadi "Urungkan" bisa lepas di tengah jalan. Kini waktunya berhenti
  selama penunjuk ada di atas pesan atau fokus ada di dalamnya, lalu mulai
  lagi setelah keduanya pergi. Panduan ditambah satu kalimat.
  *Tes:* `toastHold.test.ts`, `tests/source_browser.py` (tunggu 10,5 detik
  sambil menunjuk pesan), `tests/ux_browser.py` receipt_keyboard (struk yang
  sedang dipilih keyboard tetap ada setelah 5,5 detik, lalu ditutup Enter).

- [x] **MW-295 — Pecah struk: baris pertama mengikuti sisa** (S)
  Periksa standar untuk Pecah struk. Pecahan baru dibuka dengan baris pertama
  berisi seluruh nominal, jadi begitu baris kedua diisi jumlahnya langsung
  "lebih" dan pengguna harus mengetik ulang baris pertama. Kini, selama baris
  pertama belum diketik sendiri, nominalnya mengikuti sisa dari baris lain.
  Pilihan kategori memakai gaya pilihan yang sama dengan formulir transaksi,
  dan tombol hapus baris jadi 44px. Panduan ditambah satu kalimat.
  *Tes:* `receiptSplits.test.ts`, `tests/cashflow_browser.py` (baris pertama
  mengikuti sisa sebelum diketik).

- [x] **MW-296 — Cek transaksi impor dibuka di pilihan jenis** (S)
  Periksa standar untuk Cek kerapian. "Cek transaksi ini" meminta satu
  keputusan, yaitu jenisnya, tetapi fokus jatuh ke Keterangan di bawah,
  sehingga di layar HP pilihan jenis tergulir keluar. Kini fokus ada di jenis
  yang sedang terpilih. Nominal mutasi bank di "Asal dan data bank" memakai
  tanda minus yang sama dengan bagian lain (−Rp, bukan -Rp).
  *Tes:* `importCheckFocus.test.ts`, `tests/browser_smoke.py` (jenis terpilih
  difokus saat cek dibuka).
- [x] **MW-297 — Anggaran bulanan lebih rapi** (S)
  Ditemukan saat periksa standar Anggaran bulanan. Pilihan "Tambah anggaran"
  mencampur kategori pemasukan seperti Gaji dengan kategori belanja; kini
  kategori yang selama ini hanya dipakai untuk pemasukan ada di bawah, dalam
  kelompok "Biasanya untuk pemasukan". Baris kategori yang sudah 80% terpakai
  menulis "hampir habis" (atau "habis") di samping sisanya, sama dengan
  peringatan di atas. Selisih dari garis laju ideal kini dibulatkan ke rupiah
  utuh, jadi tidak ada lagi "Rp 2.741,94". Panduan ditambah satu kalimat.
  *Tes:* `budgetTidy.test.tsx`.
- [x] **MW-298 — Perkiraan saldo akhir bulan ikut rutin dan cicilan** (S)
  Ditemukan saat periksa standar Perkiraan saldo akhir bulan. Kartunya hanya
  memakai pola yang ditebak dari riwayat, jadi tagihan yang sudah diatur di
  "Rutin bulan ini" dan cicilan di "Utang dan cicilan" tidak ikut, padahal
  "Aman dibelanjakan" menyisihkannya. Kini keduanya ikut (yang lewat tanggal
  juga), tiap baris menyebut asalnya, dan pola dari riwayat yang nominalnya
  sama dihitung sekali. Rata-rata dan proyeksi akhir tahun dibulatkan ke
  rupiah utuh; saldo hari ini tetap persis. Panduan diperbarui.
  *Tes:* `balanceForecast.test.ts` (MW-298), `BalanceForecastCard.test.tsx` (MW-298).
- [x] **MW-299 — Tempat belanja teratas dengan pilihan rentang** (S)
  Ditemukan saat periksa standar Tempat belanja teratas. Daftarnya hanya
  sepanjang catatan, jadi tempat dari tahun lalu bisa menutupi belanja bulan
  ini. Kini ada pilihan "Bulan ini", "3 bulan", "12 bulan", dan "Semua"
  (bawaan "Semua", tidak disimpan), dan kalimat jumlahnya menyebut sejak
  kapan. Rata-rata sekali belanja dibulatkan ke rupiah utuh. Panduan
  diperbarui.
  *Tes:* `topMerchants.test.ts` (MW-299).
- [x] **MW-300 — Perbandingan bulan tanpa persen raksasa** (XS)
  Ditemukan saat periksa standar Bulan sama tahun lalu. Baris pembandingnya
  sudah lengkap, tapi kalau tahun lalu atau bulan lalu pengeluarannya kecil
  sekali, tulisannya bisa "naik 4900%". Mulai sepuluh kali lipat, kini
  tertulis "pengeluaran sekitar 49 kali lipat tahun lalu". Berlaku juga
  untuk pembanding bulan lalu. Panduan ditambah satu kalimat.
  *Tes:* `historyView.test.ts` (MW-223a spendingChangeText).
- [x] **MW-301 — Pengeluaran gak biasa: bulan tertulis, kosong yang jujur** (S)
  Periksa standar kartu Pengeluaran gak biasa. Kartunya selalu membaca bulan
  berjalan, kini tertulis di bawah judul ("Desember 2026 sampai 16 Des 2026 ·
  semua dompet IDR"). Kosong kini dibedakan tiga: belum ada pengeluaran,
  belum bisa dibandingkan karena riwayat kategori kurang, dan aman (dengan
  jumlah yang sudah dibandingkan). "Ada N lagi" yang buntu jadi tombol
  "Tampilkan N lagi". Panduan ditambah.
  *Tes:* `unusualSpending.test.ts`, `UnusualSpendingCard.test.tsx` (MW-301).
- [x] **MW-302 — Biaya hidup per hari: rupiah utuh dan kalimat yang jujur** (S)
  Periksa standar kartu Biaya hidup per hari. Angka per hari kini dibulatkan
  ke satuan utuh mata uangnya (tidak ada lagi "Rp 153.555,55"). Kalau ada
  bulan kosong yang dilewati, rentangnya disebut satu per satu ("September
  2026 dan November 2026"), bukan "September sampai November". Kenaikan
  sepuluh kali lipat atau lebih ditulis dengan kata. Di enam hari pertama
  bulan ada catatan bahwa angkanya masih bisa banyak berubah. Panduan ditambah.
  *Tes:* `dailyCost.test.ts`, `DailyCostCard.test.tsx` (MW-302).
- [x] **MW-303 — Aman dibelanjakan tanpa sen** (XS)
  Ditemukan saat periksa standar di situs: "Rp 153.555,55" per hari. Angka
  per hari kini dibulatkan ke bawah ke satuan utuh mata uangnya, jadi jumlah
  per hari × sisa hari tidak pernah melebihi sisa bebas. Panduan ditambah.
  *Tes:* `safeToSpend.test.ts` (MW-303), `SafeToSpendCard.test.tsx`,
  `cashflow_browser.py` (nilai per hari di tes browser ikut dibulatkan).
- [x] **MW-304 — Umur uang: angka yang dijelaskan, kosong yang menjelaskan** (S)
  Periksa standar kartu Umur uang. Di bawah angkanya kini ada satu kalimat
  artinya. "Belum cukup data" kini bilang sudah berapa dari sepuluh
  pengeluaran yang bisa ditelusuri, dan bahwa yang masih memakai saldo awal
  belum dihitung; atau bahwa ada transfer yang tanggal postingnya belum
  diketahui. Rumusnya tidak berubah (`ageOfMoney` tetap dipakai Rekap).
  *Tes:* `ageOfMoney.test.ts`, `AgeOfMoneyCard.test.tsx` (MW-304).

- [x] **MW-305 — Tema, sapaan, privasi: periksa standar** (S)
  Periksa standar tema, sapaan, dan mode privasi di layar 500px dan 1440px,
  terang dan gelap. Sapaan dengan nama panggilan 24 huruf tanpa spasi tetap
  terbungkus; mode privasi menyamarkan semua nominal di Ringkasan. Satu yang
  kurang: di HP tombol tema berupa lingkaran 40px di antara tombol cari dan
  privasi yang kotak 44px. Kini sama, kotak 44px. Panduan Privasi menyebut
  bahwa mode privasi bertahan dan tidak ikut cadangan.
  *Tes:* `styles.test.ts` (MW-305).

- [x] **MW-306 — Ringkasan untuk AI dan diagram arus: periksa standar** (S)
  Periksa standar dua tombol ekspor di Ringkasan, di layar 500px dan mode
  privasi. Teks untuk AI kini menyebut berapa catatan bulan itu yang masih
  "Perlu dicek" dan belum ikut, supaya AI tahu angkanya bisa bertambah; kalau
  tidak ada, ditulis begitu. Ekspor SankeyMATIC kini bilang di pratinjaunya
  kalau bulan itu belum punya pemasukan atau pengeluaran terkonfirmasi, jadi
  diagramnya kosong.
  *Tes:* `aiSummaryText.test.ts`, `sankeyText.test.ts` (MW-306).

- [x] **MW-307 — Anggaran mingguan: periksa standar** (S)
  Periksa standar kartu Anggaran mingguan. Angka per hari kini dibulatkan ke
  bawah ke rupiah utuh, seperti Aman dibelanjakan. Kalimat di bawah angka kini
  pas untuk dua keadaan yang dulu janggal: batas yang terpakai tepat habis
  (dulu "Sekitar Rp 0 per hari"), dan hari Minggu (dulu "untuk 1 hari lagi,
  termasuk hari ini").
  *Tes:* `weeklyBudget.test.ts`, `WeeklyBudgetCard.test.tsx` (MW-307).

- [x] **MW-308 — Pembagian 50/30/20: periksa standar** (S)
  Target 50% dan 30% dibulatkan ke rupiah utuh, dan target ditabung tetap
  sisanya. Kalimat "Dari pemasukan terkonfirmasi" kini menulis "periode ini"
  saat tanggal gajian dipasang. Baris kategori yang belum dipilih mulai dengan
  "Pengeluaran", jadi saat mode privasi tidak terbaca "IDR ••••• dari 1
  kategori".
  *Tes:* `needsWants.test.ts`, `NeedsWantsCard.test.tsx` (MW-308).

- [x] **MW-309 — Refleksi bulanan: periksa standar** (S)
  Kartu ini mengikuti bulan yang dipilih, tapi kalimatnya selalu menulis
  "bulan ini". Kalimat sisa, label target, dan tombol hapus kini menyebut
  bulannya, misalnya "Hapus refleksi November 2026". Saat uang keluar lebih
  besar dari uang masuk, kartu menulis selisihnya, bukan "-Rp".
  *Tes:* `KakeiboCard.test.tsx` (MW-309), `tests/cashflow_browser.py` kakeibo.

- [x] **MW-310 — Rasio tabungan: periksa standar** (S)
  Bulan yang ada pengeluarannya tapi tidak ada pemasukan dulu hanya menulis
  "Tanpa pemasukan". Kini di bawahnya tertulis berapa yang keluar, kecuali saat
  mode privasi.
  *Tes:* `SavingsRateCard.test.tsx` (MW-310).

- [x] **MW-311 — Hari tanpa jajan: periksa standar** (S)
  Kotak hari dulu selalu mulai dari kolom pertama, jadi kolomnya bukan hari
  dalam minggu, dan arti warnanya hanya ada di Panduan. Kini ada baris nama
  hari Senin sampai Minggu, tanggal 1 jatuh di kolom harinya, dan di bawah kotak
  ada keterangan "Tanpa jajan", "Ada jajan", dan "Belum lewat".
  *Tes:* `NoSpendCard.test.tsx` (MW-311), `styles.test.ts`.

- [x] **MW-312 — Ikon kategori: periksa standar** (S)
  Tiap ikon di daftar atas kartu kini tombol yang membuka kategori itu di
  isian, 44px di HP. Label "Kategori" memakai id dari `useId`, bukan id tetap.
  Panduan dibetulkan: ikon ikut pindah saat kategori diganti namanya
  (sudah begitu sejak `categoryRenameExtras`), bukan dipilih lagi.
  *Tes:* `CategoryIconsCard.test.tsx` (MW-312), `styles.test.ts`.

- [x] **MW-313 — Cadangan dan pindah perangkat: periksa standar** (S)
  Kotak "Pulihkan cadangan lengkap?" dulu memuat semua isian lain dalam satu
  kalimat panjang (31 nama untuk cadangan lengkap), sehingga di HP tombolnya
  jauh di bawah. Kini kalimatnya menyebut tiga dan menghitung sisanya, dan
  daftar lengkapnya dilipat di "Lihat semua N isian lain". Tiga isian atau
  kurang tetap disebut semua.
  *Tes:* `fullBackup.test.ts` (MW-313), `tests/full_backup_browser.py`.

- [x] **MW-314 — Pilihan bulan laporan lebih pendek** (S)
  Pilihan "Bulan laporan" dulu memuat tiga tahun ke belakang dan setahun ke
  depan, jadi buku baru dibuka dengan puluhan bulan kosong, sampai Desember
  tahun depan. Kini daftarnya setahun ke belakang sampai bulan depan, dan tetap
  melebar untuk catatan yang lebih tua atau lebih jauh ke depan. Tombol panah
  tetap bisa melangkah melewati ujungnya.
  *Tes:* `monthOptions.test.ts` (MW-314), `tests/cashflow_browser.py`.

- [x] **MW-315 — Rapikan tampilan iPhone dari foto pemilik** (M)
  Dari foto iPhone pemilik (tema gelap). Bilah atas di HP: kiri atas kini logo
  dan nama Uangku (membuka Ringkasan), karena nama halaman sudah ada di judul
  besar di bawahnya. Ikon mata di tombol privasi kini di tengah kotaknya, avatar
  akun jadi kotak 44px seperti tombol lain di semua ukuran layar, dan status
  simpan di HP dan iPad jadi titik kecil di pojok tombol akun, bukan tombol
  keenam. Jadi di HP tinggal empat kotak sama: cari, tema, privasi, akun. "Salin untuk SankeyMATIC" dan "Salin ringkasan untuk AI"
  kini di satu kartu kecil "Salin data bulan ini" dengan lebar tombol sama;
  "Rekap 2026" juga di kartunya sendiri. Kartu 50/30/20: pilihan kebutuhan dan
  keinginan memakai bentuk isian Uangku (bukan gaya bawaan Safari), ringkasan
  buka-tutupnya pakai panah Uangku, dan "Ditabung" yang lewat target kini
  ditulis "lebih X di atas target". Pilihan pemasukan di kartu bagi gaji juga
  memakai bentuk isian Uangku. Semua meter kini berwarna seperti batang
  anggaran, bukan warna bawaan browser.
  *Tes:* `NeedsWantsCard.test.tsx` (MW-315), `YearRecap.test.tsx`,
  `styles.test.ts` (nama Uangku di bilah atas boleh tebal seperti logo).
  *Belum terbukti:* tampilan di iPhone asli; dicek di emulasi Chromium/WebKit.

- [x] **MW-316 — Huruf besar tidak memotong bulan dan nama dompet** (S)
  Dengan ukuran huruf Besar atau Lebih besar, di HP pilihan bulan laporan kini
  memakai satu baris penuh di antara dua panahnya, jadi “Desember 2026” tidak
  terpotong jadi “Desember 202”. Kartu dompet jadi satu kolom, jadi nama seperti
  “BCA Digital” atau “ShopeePay” tidak dipendekkan. Lebar pilihan bulan di layar
  lain kini ikut ukuran huruf (13em), bukan angka tetap.
  *Tes:* `theme_browser.py` (keterbacaan juga di lebar 500px; bulan yang dipilih
  dan semua nama dompet utuh).
  *Belum terbukti:* tampilan di iPhone dan iPad asli dengan huruf besar.

- [x] **MW-317 — Teks saldo, tanda minus, dan baris transfer lebih jelas** (S)
  Pesan saat laporan meminta tanggal sebelum catatan dimulai kini memakai tanggal
  biasa (“30 Sep 2026”) dan bilang langkahnya: impor mutasi atau cek saldo dari
  sebelum tanggal awal. Jumlah negatif memakai tanda minus asli (−), sama seperti
  angka lain di tabel. Di baris transfer, baris kecil di bawah rute “BCA → BCA
  Digital” kini hanya tanggal, jadi nama dompet tidak muncul dua kali.
  *Tes:* `cashflowReport.test.ts`, `localSourceFoundation.test.ts`,
  `TransactionTable.test.tsx` (baru).
  *Belum terbukti:* tampilan di iPhone asli.

- [x] **MW-318 — Pilihan kategori cepat di Cek mengikuti jenis transaksi** (S)
  Di antrean Cek, pilihan kategori untuk satu baris kini disusun seperti di
  formulir catat: kategori yang sudah sering dipakai untuk jenis itu di atas,
  sisanya di “Kategori lain”. Untuk pengeluaran, kategori yang selama ini hanya
  dipakai untuk pemasukan (misalnya Gaji) ditaruh paling bawah. Tidak ada
  kategori yang dihapus dari pilihan.
  *Tes:* `TransactionTable.test.tsx`.
  *Belum terbukti:* tampilan daftar pilihan di Safari iPhone asli.

- [x] **MW-319 — Grafik laju belanja punya keterangan garis** (S)
  Di bawah grafik laju belanja utama kini ada keterangan: garis penuh untuk
  pengeluaran sebenarnya, garis putus-putus untuk laju ideal sampai batas. Grafik
  kecil di bawah tiap kategori memakai keterangan yang sama, jadi tidak diulang.
  Dalam mode privasi keterangan ikut tersembunyi bersama grafiknya.
  *Tes:* `SpendingPaceChart.test.tsx`.
  *Belum terbukti:* tampilan di iPhone dan iPad asli.

- [x] **MW-320 — “Isi kategori otomatis” lebih mudah dipakai** (S)
  Ringkasan di atas daftar hanya menyebut yang ada (“1 menunggu pilihanmu”),
  bukan “0 cocok dengan aturan otomatis”. Baris yang punya saran kini punya
  tombol “Pakai Transportasi”, jadi saran tidak perlu dicari lagi di daftar.
  Pilihan kategorinya disusun seperti di formulir catat (sering dipakai untuk
  jenis itu di atas; untuk pengeluaran, kategori khusus pemasukan di bawah).
  Bilah halaman hanya muncul kalau ada lebih dari satu halaman. Judul kecil dan
  pesan kosong memakai kata biasa (“nama tempat belanja”, bukan “merchant”).
  Di daftar Transaksi, kalimat “Kategori belum diisi; jenis
  pengeluaran/pemasukan sudah diketahui.” dibuang karena baris di atasnya sudah
  menulis “Belum dikategorikan”. Pemilih kategori dipakai bersama lewat
  `CategoryOptionGroups` dan `categoryPickerOrder`.
  *Tes:* `CategoryAutomation.test.tsx` (baru), `TransactionTable.test.tsx`.
  *Belum terbukti:* daftar pilihan bawaan di Safari iPhone asli.

- [x] **MW-321 — Halaman tentang Uangku (ide 64)** (S)
  `public/tentang.html` dan `public/tentang.css` disalin apa adanya ke dist.
  Halaman berdiri sendiri: tanpa skrip, tanpa gaya inline, CSP
  `default-src 'none'; style-src 'self'; img-src 'self'`. Warna dan ukuran dari
  token aplikasi, terang dan gelap mengikuti perangkat, tombol 48px. Isinya
  diambil dari Panduan supaya tidak menjanjikan yang tidak ada: impor Ziraat,
  Bank Jago, CSV/Excel; transfer sendiri dicatat sebagai pindah uang; kategori
  dari kata kunci dan riwayat; laporan; anggaran, target, dana darurat, utang;
  privasi; cara mulai; dan yang belum bisa. Footer aplikasi menautkan
  “Tentang Uangku”.
  *Tes:* `src/lib/aboutPage.test.ts` (CSP, tanpa skrip, tautan lokal, tanpa
  harga atau testimoni, tautan footer), `kerangka_browser.py` `run_about`
  (dari footer, 360/390/820/1440px tanpa geser ke samping, kembali ke aplikasi).
  *Belum terbukti:* Safari iPhone dan iPad asli.

- [x] **MW-322 — Tag bebas lewat #kata di keterangan (ide 36)** (S)
  Tag ditulis di keterangan, mis. “Makan malam #bali”. Tidak ada kolom baru,
  jadi format penyimpanan tidak berubah dan tag ikut cadangan bersama
  catatannya. `src/lib/tags.ts` membaca tag (harus ada huruf, jadi “#2” bukan
  tag; tidak di tengah kata atau alamat web). Di Transaksi ada “Filter tag”
  (tag paling sering dulu) yang menulis “#tag” ke pencarian; pencarian satu tag
  mencocokkan tag persis, jadi #bal tidak ikut menampilkan #bali. Total masuk
  dan keluar yang sudah ada di atas daftar jadi total per tag. Di formulir,
  begitu kata terakhir diawali “#”, tag yang pernah dipakai muncul untuk
  diketuk. Mode privasi menyembunyikan daftar tag bersama keterangan. Panduan
  punya bagian “Tag”.
  *Tes:* `tags.test.ts` (baru), `historyView.test.ts`, `HistoryFilters.test.ts`,
  `browser_smoke.py` (saran tag di formulir, Filter tag).
  *Belum terbukti:* keyboard Safari iPhone asli saat mengetik “#”.

- [x] **MW-323 — Rutin bulanan yang ada bulan terakhirnya (ide 101)** (S)
  Di Kelola template, rutin bulanan punya pilihan kedua: “Tanpa akhir”,
  “Berakhir bulan ini”, atau “Sampai Februari 2027 · 3 bulan” sampai dua tahun
  ke depan (jumlah bulan menghitung bulan ini). Disimpan sebagai `endMonth`
  (YYYY-MM) di template yang sama, hanya kalau diisi, jadi daftar tanpa bulan
  terakhir tetap sama byte per byte dan ikut cadangan seperti template lain.
  *Keputusan agen:* kolom opsional di template, bukan tempat simpan baru;
  “sekian kali” ditulis sebagai bulan terakhir supaya tidak bergantung pada
  kapan rutin dicatat. Mudah dibatalkan: pilih “Tanpa akhir”. “Bukan rutin”
  menghapus bulan terakhirnya juga. Sesudah bulan terakhir, rutin tidak tampil
  di “Rutin bulan ini”, “Akan datang”, aman dibelanjakan, pembagian gaji, dan
  perkiraan saldo; di bulan terakhirnya ditandai “Bulan terakhir”.
  *Tes:* `transactionTemplates.test.ts`, `upcoming.test.ts`,
  `MonthlyRoutines.test.tsx`, `category_browser.py` (pilih Berakhir bulan ini).
  *Belum terbukti:* pilihan bulan di Safari iPhone asli.
- [x] **MW-324a — Kecualikan transaksi dari laporan (ide 106, bagian 1)** (M)
  Di “Rincian transaksi” pengeluaran atau pemasukan ada “Kecualikan dari
  laporan”, untuk transaksi yang jarang terjadi (beli laptop, tiket pulang,
  uang titipan). Uang masuk, uang keluar, dan semua saldo tetap
  menghitungnya; total kategori, pemasukan dan pengeluaran terkonfirmasi,
  pengeluaran per hari, anggaran, saran anggaran, “Tren bulanan”, dan
  “Rasio tabungan” tidak. Ringkasan menulis
  berapa yang dikecualikan pada periode itu, dan baris transaksinya menulis
  “Tidak masuk laporan”.
  *Keputusan agen (butuh keputusan, mudah dibatalkan):* daftarnya disimpan
  terpisah di `uangku:report-exclusions:v1` (id transaksi saja, terurut),
  bukan kolom baru di transaksi, mengikuti pilihan pemilik untuk pecahan struk
  (21 Des 2026, “Disimpan terpisah”). Format ledger tidak berubah; kuncinya
  hilang bersama transaksi terakhir yang dikecualikan. Ikut “Cadangkan
  semuanya” dan pulihnya (15 Des 2026, “Semuanya ke file cadangan”).
  *Tes:* `reportExclusions.test.ts` (baru), `cashflowReport.test.ts`,
  `monthlyTrend.test.ts`, `fullBackup.test.ts`, `persistence.test.ts`,
  `cashflow_browser.py`
  `report_exclusion` (1440/390/320px, ledger tetap sama byte per byte).
  *Sisa (MW-324b):* kartu yang membaca transaksi langsung, bukan dari laporan
  (rekap mingguan, kalender pengeluaran, refleksi bulanan, hari tanpa jajan,
  proyeksi akhir tahun, dan sejenisnya).

- [x] **MW-324b — Kartu analisis lain ikut “Kecualikan dari laporan” (ide 106, bagian 2)** (M)
  Transaksi yang dikecualikan (MW-324a) sekarang juga tidak dihitung di
  “Kalender pengeluaran”, “Anggaran mingguan”, “Hari tanpa jajan”, rekap
  mingguan, rekap tahun, “Refleksi bulanan”, “Inflasi pribadi”, perkiraan saldo
  akhir tahun, pengeluaran bulanan dana darurat dan angka bebas finansial, serta
  “Ringkasan untuk AI” (yang menulis berapa yang dikecualikan). Kontribusi
  bebas finansial tetap memakai uang yang benar-benar disisihkan.
  Tetap menghitungnya: saldo, perkiraan saldo bulan ini, umur uang, acara,
  aturan menabung, batas per tempat belanja, jam kerja, dan harga per pakai,
  karena semuanya tentang uang yang benar-benar keluar.
  *Tes:* `reportExclusionsAnalytics.test.ts` (baru).
- [x] **MW-325a — Pindah ke perangkat lain pakai kode QR (ide 39)** (M)
  Menu akun punya “Kirim ke perangkat lain” dan “Terima dari perangkat lain”.
  Pengirim menampilkan cadangan lengkap yang sama dengan “Cadangkan semuanya”,
  dikompres (fflate) lalu dipotong jadi kode QR 700 byte yang berganti tiap
  0,45 detik; bisa dijeda dan dimajukan satu per satu. Penerima membaca kamera
  belakang, mengumpulkan kode dalam urutan apa pun, mencocokkan SHA-256, lalu
  menyerahkan teksnya ke pemulihan biasa (“Pulihkan semuanya” tetap ditanya).
  Kode dari pengiriman lain ditolak supaya tidak tercampur; isi yang dibuka
  dibatasi 32 MiB seperti file. Tanpa internet dan tanpa server.
  *Dependency baru (disetujui pemilik lewat daftar ide 22 Des 2026):*
  `qrcode-generator` 2.0.4 (MIT) untuk membuat kode, `jsqr` 1.4.0
  (Apache-2.0) untuk membaca kamera, karena Safari tidak punya
  BarcodeDetector. Lisensi aslinya di `public/lisensi-pihak-ketiga.txt`.
  *Tes:* `qrTransfer.test.ts` (urutan acak, kode ganda, pengiriman lain, isi
  diubah, dan kode yang digambar lalu dibaca balik dengan jsQR),
  `kerangka_browser.py` `run_qr_transfer` (dialog kirim, jeda dan maju, dialog terima).
  *Belum terbukti:* membaca kamera di iPhone dan iPad asli
  (`docs/cek-perangkat-asli.md`).
- [x] **MW-326a — Mesin bahasa Inggris dan Turki, bagian 1 (ide 49)** (M)
  Teks di kode tetap bahasa Indonesia dan menjadi kunci kamus `src/i18n/en.json`
  dan `src/i18n/tr.json`. Kalau perangkat memilih bahasa lain
  (`uangku:language:v1`, pilihan perangkat seperti tema, tidak ikut cadangan),
  `startDomTranslation` mengganti isi teks dan atribut yang dibaca (aria-label,
  title, placeholder, alt) dengan terjemahannya dan mengikuti perubahan React,
  tanpa mengubah susunan elemen. Kalimat yang React tulis terpecah ("Kode ", 3,
  " dari ", 12) diterjemahkan utuh; bagian yang berubah ditulis {0}, {1} di kunci.
  Teks yang belum ada di kamus tetap tampil dalam bahasa Indonesia.
  `scripts/teks-layar.mjs` mengumpulkan teks layar dari kode (5.186 saat ini);
  `npm run -s teks-layar -- <nama file>` mencetak yang belum diterjemahkan.
  Bagian 1 berisi kamus navigasi, menu akun, dan judul halaman. Pilihan bahasanya
  baru muncul di menu akun di bagian terakhir, setelah semua teks diterjemahkan,
  supaya tidak ada tampilan setengah Inggris.
  *Tes:* `language.test.ts`, `src/i18n/kamus.test.ts` (kunci sama di dua bahasa,
  tidak ada kunci basi, bagian {n} tidak hilang), `kerangka_browser.py`
  `run_language`.
- [x] **MW-326b — Terjemahan Inggris dan Turki untuk seluruh app dan Panduan (ide 49)** (M)
  Kamus `en.json` dan `tr.json` kini memuat 4.933 teks layar: semua halaman,
  kartu, dialog, pesan, petunjuk, dan seluruh Panduan. Yang sengaja tidak
  diterjemahkan adalah kata kunci yang dicocokkan dengan mutasi bank (BCA, Jago,
  Ziraat, Papara, kolom impor umum), nama bank, kode, dan teks file SankeyMATIC.
  Istilah: Ringkasan = Overview / Özet, Dompet = Wallets / Cüzdanlar,
  Transaksi = Transactions / İşlemler; ejaan Inggris Amerika.
  `scripts/teks-layar.mjs` kini membaca aria-* dan entitas HTML di JSX dan
  melewati data uji serta katalog mata uang. Pola pendek (kurang dari 16 huruf
  tetap) tidak dipakai kalau isian slotnya empat kata atau lebih, supaya
  "{0} lagi" tidak menelan satu kalimat panjang.
  *Butuh keputusan (diambil agen, mudah dibalik):* kamus dimuat statis di file
  app, jadi `dist/index.html` naik sekitar 1,06 MB (sekitar 300 KB setelah
  gzip). Memuat kamus terpisah butuh file kedua atau fetch, yang mengubah cara
  app dibuka offline; ukuran ini dipilih dulu dan bisa diganti nanti.
  Pilihan bahasanya masih tersembunyi sampai MW-326c.
  *Tes:* `language.test.ts` (pola pendek), `src/i18n/kamus.test.ts`.
- [x] **MW-326c — Pilihan Bahasa di menu akun dan tanggal ikut bahasa (ide 49)** (S)
  Menu akun punya pilihan Bahasa (Bahasa Indonesia, English, Türkçe), di atas
  Ukuran huruf. Nama tiap bahasa ditulis dalam bahasanya sendiri dan tidak ikut
  diterjemahkan. Memilih bahasa memuat ulang halaman, supaya nama bulan dan hari
  dari `Intl.DateTimeFormat` ikut bahasa itu (`dateLocale()` di `language.ts`).
  *Butuh keputusan (diambil agen, mudah dibalik):* angka dan nominal tetap
  berformat Indonesia (titik ribuan, koma desimal) di semua bahasa, karena
  nominal diketik dan dibaca balik dengan format itu; mengganti format angka
  per bahasa butuh pengurai nominal yang ikut berubah. Pilihan bahasa adalah
  pilihan perangkat dan tidak ikut cadangan. Tab lain yang terbuka ganti bahasa
  langsung, tanggalnya ikut setelah dimuat ulang.
  Kalimat "lebih tinggi/rendah" di kartu biaya harian kini dua kalimat utuh.
  *Tes:* `language.test.ts` (`dateLocale`), `LanguageSetting.test.tsx`,
  `kamus.test.ts` (setiap teks layar punya terjemahan kecuali kata kunci bank
  dan kode yang tercatat; tombol yang dikutip “…” memakai kata yang sama dengan
  tombolnya), `kerangka_browser.py` `run_language_picker`.
- [x] **MW-327a — Kelompok dompet dengan subtotal (ide 110)** (S–M)
  Di halaman Dompet, “Kelompokkan dompet” membuka satu formulir: tiap dompet aktif
  mendapat nama kelompok, misalnya Indonesia, Turki, atau Tabungan. Nama yang sudah
  dipakai muncul sebagai saran, dan nama yang sama tanpa melihat huruf besar kecil
  digabung ke ejaan yang sudah ada. Dompet lalu tampil per kelompok (A sampai Z,
  “Tanpa kelompok” paling bawah) dengan jumlah dompet dan subtotal saldo hari ini;
  kalau ada saldo yang belum bisa dihitung, subtotalnya bilang begitu dan tidak
  menebak. Kelompok hanya label tampilan: buku besar, saldo, dan laporan tidak
  berubah. Disimpan terpisah di `uangku:wallet-groups:v1` (batas 16 KiB, nama
  paling panjang 30 huruf) dengan kunci kategori dan jurnal pemulihan yang sama
  seperti data sampingan lain, dan ikut “Cadangkan semuanya” serta pemulihannya.
  Mode contoh tidak menampilkan formulirnya. Isi yang rusak tidak dipakai dan
  dikunci supaya tidak tertimpa.
  *Tes:* `walletGroups.test.ts`, `WalletGroupsEditor.test.tsx`,
  `fullBackup.test.ts` (MW-327a), `persistence.test.ts`,
  `wallet_browser.py` `wallet-groups-subtotals-ledger-unchanged`.
  *Belum terbukti:* tampilan di iPhone dan iPad asli (`docs/cek-perangkat-asli.md`).
- [x] **MW-328b — Lembar dialog tetap di atas keyboard HP** (S)
  Di iPhone, keyboard menutup bagian bawah layar tanpa menggeser elemen `fixed`,
  jadi lembar "Cari di panduan" (dan lembar lain yang punya kolom isian) tertutup
  keyboard. `Modal` sekarang membaca `visualViewport`: selama bagian layar yang
  terlihat jelas lebih pendek dari halaman dan tidak sedang di-zoom
  (`keyboardFrame`), latar dialog dipaskan ke bagian yang terlihat itu dan kolom
  yang sedang diisi digulir ke dalam pandangan. Tombol tutup lembar cari panduan
  hilang di layar ≤420px karena aturan `.topbar .icon-button`; dialognya sekarang
  dipasang di `body`. Ikon kaca pembesar di kolom cari sekarang sejajar tengah
  dengan teksnya.
  *Tes:* `keyboardFrame.test.ts`, `ux_browser.py` `guide_search_case` (320, 390,
  1440: tombol Tutup terlihat, ikon sejajar, kolom cari dan kolom formulir
  transaksi tetap di bagian yang terlihat saat keyboard tiruan menutup 45% layar).
  *Belum terbukti:* keyboard iOS asli; browser uji tidak punya keyboard layar,
  jadi pembacaan `visualViewport` ditiru (`docs/cek-perangkat-asli.md`).
- [x] **MW-332a — Tagihan kartu kredit menghitung cicilan (ide 98, bagian 1)** (S)
  Belanja kartu yang dicicil bank tetap satu pengeluaran utuh di dompet kartu,
  jadi saldo dan laporan tetap menghitungnya sekali. Rencana cicilan (kunci
  `uangku:card-installments:v1`, isi `entryId` dan `months` 2–36) hanya
  menentukan berapa yang masuk tiap tagihan: dibagi rata dalam satuan terkecil,
  cicilan pertama membawa sisanya dan biaya transaksinya, ditagih mulai cetak
  tagihan pertama pada atau sesudah tanggal belanja. Kartu kredit dan strip
  "Akan datang" memakai tagihan yang sudah dikurangi cicilan yang belum
  ditagih, dan kartu menampilkan "Sisa cicilan sesudah tagihan itu". Bunga atau
  biaya cicilan dari bank dicatat sebagai pengeluaran sendiri. Ikut "Cadangkan
  semuanya" dan pemulihannya; nilai yang rusak mengunci daftarnya. Menandai
  belanja sebagai cicilan menyusul di MW-332b.
  *Tes:* `cardInstallments.test.ts`, `CreditCardsCard.test.tsx` (MW-332a),
  `fullBackup.test.ts` (MW-332a), `persistence.test.ts`.
  *Belum terbukti:* cara tiap bank membulatkan cicilan bisa berbeda dari
  pembagian rata di sini; bandingkan dengan lembar tagihan asli.
- [x] **MW-328a — Jarak dan tepi kartu Ringkasan** (S)
  Laporan pemilik dari iPhone (23 Des 2026): kartu “Setahun uangmu” menempel di
  bawah kartu “Pembagian 50/30/20”, dan teksnya mulai lebih ke kiri dari kartu
  lain. Penyebabnya, kartu di Ringkasan memakai dua cara memberi jarak (ada yang
  memberi jarak di atas, ada yang di bawah), jadi dua kartu tertentu yang
  berurutan tidak berjarak sama sekali; dan strip ekspor memakai padding 16px
  sendiri. Sekarang jarak di Ringkasan menjadi milik kartu di bawahnya
  (`.overview-stack`), apa pun kartu yang tampil di atasnya menurut bulan dan
  mode, dan strip “Setahun uangmu” serta “Salin data bulan ini” memakai tepi
  dalam yang sama dengan kartu lain.
  *Tes:* `cashflow_browser.py` `overview_stack_spacing` di kasus needs-wants pada
  lebar 1440, 820, 390, dan 320 (jarak antarkartu minimal `--block-gap`, tepi
  dalam semua kartu sama).
  *Belum terbukti:* tampilan di iPhone dan iPad asli.

- [x] **MW-328c — Ringkasan di iPad tanpa celah, menu samping muat layar (laporan pemilik 23 Desember 2026)** (M)
  Di iPad mendatar, kartu setengah lebar yang sendirian di antara dua kartu
  lebar kini dibuat selebar penuh, kartu pendek ditaruh di kolom yang lebih
  pendek, dan kartu terakhir sebelum kartu lebar (atau di akhir) memanjang
  sampai sejajar kolom sebelahnya, jadi tidak ada lubang. Tetap berlaku saat
  kartu disembunyikan, diurutkan ulang, dilipat atau dibuka (`planMasonry` di
  `useMasonry.ts`). Tombol di bawah paragraf dalam kartu (Tambah pantauan dan
  sejenisnya) diberi jarak yang sama. Kartu inflasi pribadi dan rekap mingguan
  menamai baris kartu bank dengan nama tokonya, bukan teks mutasi mentah
  (`merchantName`); pengelompokannya memang sudah per toko. Di layar pendek
  (tinggi 960px ke bawah) kartu "Nggak harus sempurna" disembunyikan dan jarak
  di bawah logo dikurangi supaya menu samping muat tanpa digeser; menu tetap
  bisa digeser kalau teks besar, tanpa ikut menarik halaman. Batang "Paling
  boros di hari" kini mulai dan berakhir di tempat yang sama di tiap baris.
  *Tes:* `useMasonry.test.ts`, `personalInflation.test.ts`,
  `cashflow_browser.py` (kolom Ringkasan saat dilipat/dibuka, panjang batang).
  *Belum terbukti:* tampilan di iPad asli; tes CI memakai emulasi ukuran layar.
- [x] **MW-354r — Ringkasan tetap rapi saat iPad diputar** (S)
  Kartu Ringkasan yang sudah tersusun dua kolom di iPad mendatar sekarang kembali ke satu kolom saat iPad diputar ke
  potret. Sebelumnya jumlah kolom dibaca dari daftar kolom hasil hitung browser, yang masih memuat kolom kedua bayangan
  dari kartu yang ditaruh di kolom 2, jadi tata letak dua kolom tidak pernah dilepas: satu kolom jadi strip tipis dan
  kolom lain menimpanya. Jumlah kolom sekarang dibaca dari stylesheet (`--masonry-columns`).
  *Tes:* `useMasonry.test.ts` (satu kolom walau daftar kolom masih memuat kolom bayangan), `cashflow_browser.py`
  (halaman yang sudah terbuka diubah ukurannya dari mendatar ke potret dan balik: satu kolom selebar halaman tanpa
  kartu bertumpuk, lalu dua kolom lagi).
  *Belum terbukti:* diputar di iPad sungguhan, Split View, dan Stage Manager.
- [x] **MW-331a — Salinan sebelum pemulihan dan tombol balikin (ide 115)** (S)
  Sebelum "Pulihkan semuanya" (cadangan lengkap atau file lama) mengganti isi
  browser, Uangku menyimpan cadangan lengkap isi yang sekarang (teks yang sama
  dengan "Cadangkan semuanya") ke IndexedDB `uangku-salinan`, lalu membacanya
  balik. Menu akun menampilkan "Balikin ke sebelum pemulihan" dengan waktu dan
  jumlahnya; memilihnya membuka kotak pemulihan biasa dengan perbandingannya.
  *Keputusan pemilik (23 Desember 2026):* salinan disimpan "Di browser ini".
  Hanya salinan terakhir yang disimpan, satu per profil, dan tidak ikut cadangan
  karena isinya sama dengan cadangan. Kalau salinan gagal disimpan, pemulihan
  ditahan kecuali cadangan terakhir sudah sama persis dengan isi sekarang.
  Salinan sebelum impor mutasi menyusul di MW-331b.
  *Tes:* `stepSnapshot.test.ts`, `full_backup_browser.py` (salinan ada di
  IndexedDB setelah pemulihan, tombol menu membuka kotak pemulihannya, Batal
  tidak mengubah apa pun).
  *Belum terbukti:* Safari iPhone dengan penyimpanan hampir penuh.
- [x] **MW-331b — Salinan sebelum impor mutasi (ide 115)** (S)
  Sebelum impor mutasi (file bank atau catatan biasa) disimpan, Uangku menyimpan
  salinan isi sekarang dengan cara yang sama seperti MW-331a, lalu menu akun
  menampilkan "Balikin ke sebelum impor". Kalau salinan gagal disimpan, impor
  ditahan dengan pratinjau tetap ada, kecuali cadangan terakhir sudah sama
  persis dengan isi sekarang. Panduan "Balikin pemulihan atau impor" menjelaskan
  bahwa membalikin impor juga membuang catatan sesudah impor itu.
  *Tes:* `browser_smoke.py` (salinan berisi 10 dompet dan 0 transaksi setelah
  impor pertama, tombol menu muncul).
  *Belum terbukti:* Safari iPhone dengan penyimpanan hampir penuh.
- [x] **MW-329a — Beberapa profil, bagian 1: mesin penukar profil (ide 50)** (M)
  Profil yang terbuka tetap memakai kunci penyimpanan biasa, jadi semua bagian
  app (termasuk “Cadangkan semuanya” dan pemulihannya) otomatis hanya membaca
  dan menulis profil yang terbuka, sesuai pilihan pemilik 23 Des 2026 (“Profil
  yang dibuka”). Profil lain diparkir di satu kunci masing-masing
  (`uangku:profile:<id>:v1`) sebagai salinan persis teks kuncinya. Membuka profil
  lain memarkir profil yang terbuka dulu secara utuh, baru menulis profil tujuan
  ke kunci biasa; tanda `switching` di `uangku:profiles:v1` membuat tab yang
  tertutup di tengah jalan diselesaikan atau dibatalkan saat app dibuka lagi.
  Profil pertama adalah data yang sudah ada dan tidak dipindah sampai profil
  kedua dibuka; browser dengan satu profil tidak menyimpan daftar apa pun.
  `PROFILE_KEYS` dan `DEVICE_KEYS` menyebut setiap kunci: tema, privasi,
  keterbacaan, dan bahasa ikut browser; catatan, kategori, semua data sampingan,
  tanggal cadangan terakhir, pilihan dompet terakhir, dan nama panggilan ikut
  profil. Tes menolak kunci baru yang belum digolongkan. Paling banyak 8 profil.
  Kalau penyimpanan penuh, profil tidak diganti dan isi yang terbuka utuh.
  Bagian ini belum terlihat di layar; menu profilnya di MW-329b.
  *Tes:* `profiles.test.ts` (bolak-balik persis per byte, penyimpanan penuh,
  pemulihan tab yang tertutup di tengah jalan, nama dan batas, daftar rusak,
  semua kunci tergolong).
- [x] **MW-332b — Menandai belanja kartu sebagai cicilan (ide 98, bagian 2)** (S)
  Di tiap kartu di "Kartu kredit" ada "Cicilan di kartu ini": "Jadikan
  cicilan" memilih belanja kartu yang belum dicicil (60 terbaru) dan lama
  cicilannya 2–36 bulan. Tiap cicilan menampilkan tanggal beli, berapa yang
  sudah ditagih, cicilan berikutnya dengan tanggal tagihannya, dan sisanya;
  "Batalkan" mengembalikan belanjanya utuh ke tagihannya. Saat nilai tersimpan
  rusak, daftarnya tetap tampil tapi tidak bisa diubah. Panduan "Kartu kredit"
  menjelaskan langkahnya.
  *Tes:* `cardInstallments.test.ts` (MW-332b), `CreditCardsCard.test.tsx`
  (MW-332b), `cashflow_browser.py` credit-cards (desktop, 390 px, 320 px).
  *Belum terbukti:* iPhone dan iPad asli.
- [x] **MW-333a — Sisa limit, poin, dan cashback kartu (ide 99, bagian 1)** (S)
  Kunci sampingan baru `uangku:card-extras:v1`: per dompet kartu boleh ada
  limit, jumlah poin, nilai satu poin, dan cashback yang terkumpul (semua
  satuan terkecil, bulat, 0 ke atas). Kartu kredit menampilkan "Sisa limit"
  (limit dikurangi utang kartu hari ini, beserta persen terpakai, atau "Lewat
  dari limit") dan "Nilai poin dan cashback". Tidak ada yang dicatat di
  transaksi; cashback yang cair tetap dicatat sebagai pemasukan. Ikut
  "Cadangkan semuanya" dan pemulihannya; nilai yang rusak mengunci isiannya.
  Isian limit dan poin menyusul di MW-333b.
  *Tes:* `cardExtras.test.ts`, `CreditCardsCard.test.tsx` (MW-333a),
  `fullBackup.test.ts` (MW-333a), `persistence.test.ts`.
- [x] **MW-333b — Isian limit, poin, dan cashback kartu (ide 99, bagian 2)** (S)
  Tombol "Atur limit dan poin" di tiap kartu membuka isian limit kartu, jumlah
  poin (angka bulat), nilai satu poin, dan cashback terkumpul. Semua boleh
  kosong; mengosongkan semuanya menghapus baris kartu itu, dan kunci dihapus
  bersama baris terakhir. Isian yang tidak terbaca menyebut kolomnya dan tidak
  menyimpan apa pun. Tombolnya disembunyikan saat nominal disembunyikan dan
  dikunci saat isi tersimpan rusak. Panduan "Kartu kredit" ikut diperbarui.
  *Tes:* `cardExtras.test.ts` (MW-333b), `CreditCardsCard.test.tsx` (MW-333b),
  `cashflow_browser.py` (credit cards).
  *Belum terbukti:* iPhone dan iPad asli.
- [x] **MW-334a — Perkiraan bunga dompet dan deposito (ide 100, bagian 1)** (M)
  Kunci sampingan baru `uangku:wallet-interest:v1`: per dompet bunga per tahun
  dan potongan pajak (basis poin), plus tanggal cair untuk deposito. Kartu
  "Bunga dan deposito" di Ringkasan (muncul setelah ada bunga tersimpan)
  menampilkan perkiraan bunga bersih bulan ini dari saldo hari ini, bunga yang
  sudah dicatat bulan ini (pemasukan yang kategori, subkategori, atau
  catatannya memuat bunga, bagi hasil, interest, faiz, atau getiri), dan
  selisihnya. Deposito menampilkan perkiraan bunga bersih sampai cair dan
  totalnya. Tidak ada yang dicatat di transaksi. Ikut "Cadangkan semuanya" dan
  pemulihannya. Isiannya menyusul di MW-334b.
  *Tes:* `walletInterest.test.ts`, `InterestCard.test.tsx`,
  `fullBackup.test.ts` (MW-334a), `persistence.test.ts`.
- [x] **MW-334b — Isian bunga dompet dan deposito (ide 100, bagian 2)** (S)
  Kartu "Bunga dan deposito" sekarang selalu tampil dengan penjelasan singkat
  dan tombol "Tambah bunga dompet". Isiannya: dompet, bunga per tahun (%),
  potongan pajak (%, boleh kosong), dan tanggal cair untuk deposito (kosong =
  tabungan biasa). Persen boleh pakai koma atau titik, paling banyak dua angka
  di belakangnya. Tiap dompet bisa diubah atau dihapus. Panduan baru "Bunga dan
  deposito".
  *Tes:* `walletInterest.test.ts` (MW-334b), `InterestCard.test.tsx`,
  `cashflow_browser.py` (wallet interest).
  *Belum terbukti:* iPhone dan iPad asli.
- [x] **MW-335a — Hitungan dan kartu biaya awal semester (ide 102, bagian 1)** (S)
  Daftar biaya yang datang tiap awal semester (kuliah, buku, alat, izin tinggal)
  disimpan di kunci sendiri `uangku:semester-costs:v1`, ikut "Cadangkan
  semuanya". Tiap biaya punya perkiraan jumlah, tanggal jatuh tempo, dan boleh
  punya tanggal semester lalu dan kategori. Angka semester lalu = pengeluaran di
  kategori itu, di dompet dengan mata uang yang sama, 30 hari sebelum sampai 30
  hari sesudah tanggal semester lalu. Kartu "Biaya awal semester" di Ringkasan
  menunjukkan total per mata uang, sisa hari, dan bedanya dengan semester lalu.
  Kartu tersembunyi sampai ada biaya; isiannya di MW-335b.
  *Tes:* `semesterCosts.test.ts`, `SemesterCostsCard.test.tsx`,
  `fullBackup.test.ts` (MW-335a), `persistence.test.ts`.
- [x] **MW-335b — Isian biaya awal semester (ide 102, bagian 2)** (S)
  Kartu "Biaya awal semester" sekarang selalu tampil dengan penjelasan singkat
  dan tombol "Tambah biaya semester". Isiannya: nama, perkiraan jumlah, mata
  uang (kalau dompetnya lebih dari satu mata uang), jatuh tempo berikutnya,
  tanggal semester lalu, dan kategori pengeluaran dari daftar kategori yang
  pernah dipakai. Tiap biaya bisa diubah atau dihapus. Panduan baru "Biaya
  awal semester".
  *Tes:* `semesterCosts.test.ts` (MW-335b), `SemesterCostsCard.test.tsx`,
  `cashflow_browser.py` (semester costs).
  *Belum terbukti:* iPhone dan iPad asli.
- [x] **MW-335c — Biaya awal semester jadi target tabungan (ide 102, bagian 3)** (S)
  Di samping total tiap mata uang ada "Jadikan target tabungan": membuat target
  tabungan "Biaya awal semester" sebesar totalnya, jatuh tempo di biaya yang
  paling awal, mulai bulan ini. Kalau targetnya sudah ada dan totalnya berubah,
  tombolnya jadi "Samakan target tabungan"; ditolak kalau yang sudah disisihkan
  lebih besar dari total baru. Menghapus biaya tidak menghapus targetnya.
  *Tes:* `semesterCosts.test.ts` (MW-335c), `SemesterCostsCard.test.tsx`,
  `cashflow_browser.py` (semester costs).
  *Belum terbukti:* iPhone dan iPad asli.
- [x] **MW-336a — Pemasukan per sumber (ide 103, bagian 1)** (S)
  Kartu baru "Pemasukan per sumber" di Ringkasan: pemasukan terkonfirmasi dari
  paling banyak 6 bulan penuh terakhir dipisah menurut kategorinya, dengan porsi,
  rata-rata per bulan, dan stabil / naik turun / tidak tiap bulan. Kalau semua
  ada di satu kategori, kartunya menyarankan memisahkan kategori. Hanya membaca;
  tidak ada kunci baru.
  *Tes:* `incomeSources.test.ts`, `IncomeSourcesCard.test.tsx`,
  `cashflow_browser.py` (income sources).
  *Belum terbukti:* iPhone dan iPad asli.
- [x] **MW-337a — Tiap pengeluaran dalam jam kerja (ide 104)** (S)
  "Harga dalam jam kerja" (MW-199a) sudah menampilkan belanja sebulan, tiga
  belanja terbesar, dan kalkulator harga dalam jam kerja; itu dipertahankan.
  Yang ditambah: rincian tiap pengeluaran menampilkan "Setara jam kerja" kalau
  upah per jam tersimpan dengan mata uang dompetnya. Disamarkan kalau nominal
  disembunyikan. Tidak ada kunci baru.
  *Tes:* `workHours.test.ts` (MW-337a), `cashflow_browser.py` (work hours).
  *Belum terbukti:* iPhone dan iPad asli.
- [x] **MW-338a — Paket kategori siap pakai (ide 105, bagian 1)** (S)
  Di "Atur kategori" bagian Kategori ada "Paket kategori siap pakai": Pelajar,
  Pekerja, atau Perantau. "Tambahkan paket" memasukkan nama yang belum ada ke
  formulir (tanpa beda huruf besar kecil), tidak mengubah atau menghapus yang
  lain, dan ditolak kalau lewat 100 kategori. Disimpan lewat "Simpan pengaturan"
  seperti biasa, di kunci kategori yang sudah ada tanpa format baru.
  *Tes:* `categoryPacks.test.ts`, `CategoryManager.test.tsx` (MW-338a),
  `cashflow_browser.py` (category pack).
  *Belum terbukti:* iPhone dan iPad asli.
- [x] **MW-338b — Paket kategori saat mulai pakai data sendiri (ide 105, bagian 2)** (S)
  Jendela "Mulai dengan uangmu sendiri?" punya pilihan "Paket kategori siap
  pakai" (awalnya Tanpa paket). Setelah catatan tersimpan, nama paketnya
  ditambahkan ke pengaturan kategori lewat penyimpanan yang biasa. Kalau gagal,
  catatannya tetap tersimpan dan pesannya menyuruh menambah lewat Kelola kategori.
  *Tes:* `StartOwnModal.test.tsx`, `browser_smoke.py` (desktop, paket Pelajar).
  *Belum terbukti:* iPhone dan iPad asli.
- [x] **MW-339a — Hitungan dan penyimpanan laporan buatan sendiri (ide 107, bagian 1)** (S)
  `runReport` menghitung pengeluaran, pemasukan, atau selisihnya dalam satu mata
  uang, dikelompokkan per kategori, dompet, tag, atau bulan, untuk N bulan
  terakhir atau tanggal tetap. Hanya pemasukan dan pengeluaran yang sudah pasti;
  transaksi yang dikecualikan dari laporan tidak ikut, dan struk yang dipecah
  dihitung per barisnya. Laporan yang disimpan punya kunci sendiri
  `uangku:custom-reports:v1` (paling banyak 20) dan ikut "Cadangkan semuanya".
  *Tes:* `customReports.test.ts`, `fullBackup.test.ts`, `persistence.test.ts`.
  *Belum terbukti:* kartunya menyusul di MW-339b.
- [x] **MW-339b — Kartu laporan buatan sendiri (ide 107, bagian 2)** (S)
  Kartu "Laporan buatan sendiri" di Ringkasan: pilih yang dihitung, dikelompokkan
  per apa, rentang (N bulan terakhir atau tanggal sendiri), mata uang kalau ada
  lebih dari satu, dan bentuk batang atau tabel. Laporan diberi nama lalu
  disimpan; "Laporan tersimpan" membukanya lagi, "Simpan perubahan" menimpanya,
  "Hapus laporan" menghapusnya. Yang disimpan hanya pilihannya, bukan angkanya.
  Bagian panduan "Laporan buatan sendiri".
  *Tes:* `CustomReportsCard.test.tsx`, `cashflow_browser.py` (custom_reports, 3 ukuran).
  *Belum terbukti:* iPhone dan iPad asli.
- [x] **MW-340a — Titik saldo terendah ke depan (ide 108)** (M)
  Di kartu "Perkiraan saldo akhir bulan": saldo rekening bank dan dompet digital
  per hari untuk 3, 6, atau 12 bulan ke depan, dari rutin (sampai bulan terakhirnya),
  cicilan yang belum dibayar, setoran target tabungan per bulan, dan pola rutin dari
  riwayat (yang sama nominalnya dengan rutin atau cicilan dihitung sekali; tagihan
  bulanan yang sudah telat tidak ditebak lagi). Grafik tangga dengan tanggal saldo
  paling tipis ditandai, plus peringatan kalau saldonya minus. Hanya membaca,
  tidak menyimpan apa pun. Saat nominal disembunyikan, cuma tanggalnya yang tampil.
  *Tes:* `lowBalance.test.ts`, `LowBalanceView.test.tsx`, `cashflow_browser.py` (low_point, 3 ukuran).
  *Belum terbukti:* iPhone dan iPad asli.
- [x] **MW-341a — Batas belanja per tag atau dompet, hitungan dan penyimpanan (ide 109, bagian 1)** (S)
  Batas bulanan untuk satu tag di keterangan (mis. #pipit) atau satu dompet, di
  samping batas per kategori. Belanjanya dibaca seperti "Laporan buatan sendiri":
  pengeluaran terkonfirmasi bulan ini di dompet bermata uang batasnya, tanpa
  transaksi yang dikecualikan dari laporan. Satu batas per tag atau dompet per mata
  uang. Disimpan di `uangku:scope-budgets:v1` (paling banyak 40), ikut "Cadangkan semuanya".
  *Tes:* `scopeBudgets.test.ts`, `fullBackup.test.ts`, `persistence.test.ts`.
  *Belum terbukti:* kartunya menyusul di MW-341b.
- [x] **MW-341b — Kartu anggaran per tag atau dompet (ide 109, bagian 2)** (S)
  Kartu "Anggaran per tag atau dompet" di Ringkasan, di bawah "Anggaran mingguan":
  tiap batas dengan bilah pemakaian, terpakai, sisa atau lewatnya, dan catatan kalau
  lebih cepat dari jalannya bulan. Formulir memilih tag (dengan saran tag yang dipakai)
  atau dompet, lalu batas per bulan; batas untuk tag atau dompet yang sama diganti.
  Saat nominal disembunyikan, angka dan nama dompet ikut disembunyikan. Catatan di
  panduan "Anggaran bulanan".
  *Tes:* `ScopeBudgetsCard.test.tsx`, `cashflow_browser.py` (scope_budgets, 3 ukuran).
  *Belum terbukti:* iPhone dan iPad asli.
- [x] **MW-342a — Membaca tabel yang ditempel sebagai teks (ide 111, bagian 1)** (S)
  `readPastedTable` mengubah teks yang ditempel jadi satu tabel untuk pemetaan impor umum:
  tabel Markdown (`| a | b |` dengan garis `|---|`, teks di sekitarnya diabaikan, `\|` tetap
  di dalam sel), atau baris yang dipisah tab, titik koma, atau koma (ditebak, bisa dipilih).
  Baris kosong dibuang; sel tetap teks, jadi nominal dan tanggal melewati pemeriksaan yang sama
  dengan file CSV. Maksimal 2 MiB dan 50.000 transaksi. Tidak ada yang dikirim ke server.
  *Tes:* `pastedTable.test.ts`.
  *Belum terbukti:* kolom tempel di layar menyusul di MW-342b.
- [x] **MW-342b — Kolom "Atau tempel tabel sebagai teks" di impor umum (ide 111, bagian 2)** (S)
  Di bawah pemilih file CSV / Excel umum ada kotak lipat untuk menempel tabel. "Baca teks yang
  ditempel" memakai `readPastedTable`, lalu tabelnya masuk langkah pemetaan yang sama dengan file
  (baris judul, kolom, format, mata uang, pratinjau, dan pilihan tanpa kolom saldo). Pemisah yang
  ditebak bisa diganti untuk teks biasa; tabel Markdown tidak butuh pemisah. Kotak dikosongkan
  setelah dibaca, dan memilih file baru membuang teks lama. Catatan di panduan impor.
  *Tes:* `GenericImportMapper.test.tsx`, `currency_import_browser.py` (pasted-table, 1440 dan 320 gelap).
  *Belum terbukti:* menempel dari app Catatan atau chat di iPhone dan iPad asli.
- [x] **MW-343a — Kunci bulan: hitungan, penjagaan, dan cadangan (ide 114, bagian 1)** (S)
  `lib/monthLocks.ts` menyimpan kunci per dompet dan bulan di kunci samping baru
  `uangku:month-locks:v1`, dengan saldo akhir bulan saat dikunci. Hanya bulan yang sudah lewat
  yang bisa dikunci. `brokenMonthLock` menolak perubahan nominal, tanggal, arah, atau dompet
  transaksi di bulan itu, dan perubahan apa pun yang menggeser saldo akhirnya (misalnya bulan
  sebelumnya atau saldo awal dompet). Kategori dan catatan tetap bisa diubah, jadi kategori
  otomatis dan peninjauan tetap jalan. Kunci ikut "Cadangkan semuanya" dan pemulihannya.
  *Tes:* `monthLocks.test.ts`, `fullBackup.test.ts`, `persistence.test.ts`.
  *Belum terbukti:* penjagaan di App dan kartu "Kunci bulan" menyusul di MW-343b dan MW-343c.
- [x] **MW-343b — Kunci bulan dijaga saat menyimpan (ide 114, bagian 2)** (S)
  `useMonthLocks` dan `monthLockStore` menyimpan kunci di kunci samping dengan kunci tulis yang
  sama seperti nilai samping lain. Setiap simpanan buku lewat `persistCandidate` (dan transaksi baru
  yang ditambahkan ulang setelah tab lain menyimpan) sekarang memanggil `assertLockedMonthsUnchanged`
  di samping penjagaan dompet arsip. Pemulihan cadangan utuh tidak dijaga, karena ia mengganti
  seluruh buku. Kunci untuk dompet yang dihapus (hanya dompet tanpa transaksi) tidak menjaga apa pun.
  *Tes:* `monthLocks.test.ts` (dompet terhapus).
  *Belum terbukti:* alur di browser menyusul bersama kartu "Kunci bulan" di MW-343c.
- [x] **MW-343c — Kartu "Kunci bulan" di Ringkasan (ide 114, bagian 3)** (S)
  Kartu di Ringkasan (tampilan lengkap) memilih dompet dan satu dari dua belas bulan terakhir yang
  sudah lewat, lalu menunjukkan saldo akhir bulan itu di catatan sebelum dikunci, supaya dicocokkan
  dulu dengan rekening koran. Setiap kunci tampil dengan saldo saat dikunci dan apakah catatan masih
  sama (misalnya setelah cadangan lama dipulihkan), dengan tombol "Buka kunci". Mode privasi
  menyembunyikan nominal dan nama dompet. Catatan di panduan "Cek saldo".
  *Tes:* `MonthLocksCard.test.tsx`, `monthLocks.test.ts`, `cashflow_browser.py` (month-locks, 1440,
  390 gelap, 320): kunci November, nominal transaksi November ditolak dengan alasannya dan buku
  tidak berubah, keterangan tetap bisa diubah, lalu kunci dibuka.
  *Belum terbukti:* Safari di iPhone dan iPad asli.
- [x] **MW-344a — Hari awal minggu: pengaturan dan cadangan (ide 116, bagian 1)** (S)
  `lib/weekStart.ts` menyimpan hari awal minggu (Senin, Sabtu, atau Minggu) di kunci samping baru
  `uangku:week-start:v1`. Senin bawaan dan menghapus kuncinya. `dayOfWeek` dan `weekdayNames`
  menghitung urutan hari dari pilihan itu. Pilihan ikut "Cadangkan semuanya" dan pemulihannya.
  *Tes:* `weekStart.test.ts`, `fullBackup.test.ts`, `persistence.test.ts`.
  *Belum terbukti:* anggaran mingguan, rekap mingguan, dan pemilihnya di layar menyusul di MW-344b.
- [x] **MW-344b — Hari awal minggu di anggaran dan rekap mingguan (ide 116, bagian 2)** (S)
  "Anggaran mingguan" punya pilihan "Minggu mulai hari" (Senin, Sabtu, atau Minggu) yang disimpan lewat
  `lib/weekStartStore.ts` dan `hooks/useWeekStart.ts`. `weekStatus` dan `weeklyRecap` menerima hari awal itu,
  dan "Rekap mingguan" mengurutkan nama harinya dari hari yang sama. Kalender tanpa jajan, tantangan 52 minggu,
  dan aturan menabung tetap mulai Senin. Panduan diperbarui.
  *Tes:* `weeklyRecap.test.ts`, `WeeklyBudgetCard.test.tsx`, `WeeklyRecapCard.test.tsx`,
  `cashflow_browser.py` (weekly-budget).
  *Belum terbukti:* tampilan di iPhone dan iPad asli.
- [x] **MW-345a — Foto bukti: format dan bagian cadangan (ide 112, bagian 1)** (M)
  `lib/receiptPhotos.ts` memeriksa foto bukti yang dilampirkan ke transaksi: JPEG, WebP, atau PNG yang isinya
  cocok dengan jenisnya, paling besar 200 KB dan 1600 piksel per sisi, paling banyak 3 foto per transaksi, dan
  semuanya bersama paling besar 24 MiB supaya file cadangan tetap di bawah batas pemulihan 32 MiB. Foto ikut
  "Cadangkan semuanya" sebagai bagian `photos` (pilihan pemilik "Ikut cadangan utama"); foto transaksi yang
  sudah dihapus tidak ikut. Bagian yang rusak menolak seluruh file.
  *Tes:* `receiptPhotos.test.ts`, `fullBackup.test.ts`, `persistence.test.ts`.
  *Belum terbukti:* penyimpanan di browser, pengecilan foto, dan tombolnya menyusul di MW-345b dan MW-345c.
- [x] **MW-345b — Foto bukti: simpanan di browser dan cadangan (ide 112, bagian 2)** (M)
  Foto disimpan di IndexedDB `uangku-foto`, terpisah dari ruang 8 MiB catatan, satu baris per foto di bawah
  `profil-1/<id>`, jadi dua tab yang menambah foto tidak saling menimpa. `lib/photoShrink.ts` mengecilkan foto
  di browser sampai paling besar 200 KB dan 1600 piksel (EXIF ikut hilang karena gambarnya digambar ulang).
  "Cadangkan semuanya", cadangan otomatis, berbagi, dan cek cadangan memuat fotonya; pemulihan file yang
  punya bagian `photos` mengganti semua foto dalam satu transaksi, file tanpa bagian itu membiarkan foto yang
  ada. Kirim lewat QR tidak membawa foto karena kodenya terlalu besar.
  *Tes:* `receiptPhotoStore.test.ts`, `cashflow_browser.py` kasus `photo-backup`.
  *Belum terbukti:* tombol lampirkan foto menyusul di MW-345c; foto HEIC dari iPhone baru terbukti di perangkat asli.
- [x] **MW-345c — Foto bukti: tombol di formulir transaksi (ide 112, bagian 3)** (M)
  Formulir "Ubah transaksi" punya bagian "Foto bukti": "Tambah foto" mengecilkan dan langsung menyimpan foto,
  foto kecil bisa diketuk untuk dilihat besar, dan tiap foto punya tombol hapus. Batas 3 foto per transaksi dan
  ruang yang terpakai dari 24 MiB tertulis di bawahnya. Mode privasi menyembunyikan fotonya. Data contoh tidak
  menampilkan bagian ini. Panduan punya bagian "Foto bukti".
  *Tes:* `ReceiptPhotosField.test.tsx`, `cashflow_browser.py` kasus `photo-attach` (gambar buatan, bukan foto asli).
  *Belum terbukti:* kamera dan galeri iPhone/iPad di perangkat asli. Foto dari transaksi yang dihapus tetap di
  browser sampai pemulihan berikutnya dan tidak ikut cadangan.
- [x] **MW-346a — Impor mutasi tanpa dobel: bukti ujung ke ujung (ide 117)** (S)
  Uangku sudah punya fungsinya: sidik baris bank memuat saldo berjalan, jadi file yang sama atau periode yang
  tumpang tindih ditandai "sudah ada", sedangkan dua transaksi kembar di hari yang sama tetap dua. Sesuai aturan
  pemilik ("kalau udah bagus, jangan diganti"), kodenya tidak diubah. Tes baru mengunci janji itu lewat jalur impor
  yang dipakai layar, dan memastikan kode baca dan simpan mutasi tidak memanggil jaringan.
  *Tes:* `importNoDuplicates.test.ts` (mutasi buatan).
  *Belum terbukti:* parser untuk bank lain (ide 19) masih menunggu contoh file mutasi dari pemilik.

- [x] **MW-347a — Kategori otomatis belajar dari koreksi (ide 118)** (S)
  Riwayat tempat yang sama sudah dipakai untuk baris yang kategorinya kosong, tapi aturan kata kunci selalu menang.
  Sekarang, kalau pemilik terus mengganti tebakan aturan (bukan pola bank) di satu tempat, riwayatnya yang dipakai:
  5 dari 5 langsung terisi, 3 dari 5 jadi saran dengan tebakan aturan sebagai pilihan kedua. Berlaku di pratinjau
  impor dan di "Isi kategori otomatis". Alasannya ditulis, jadi pemilik tahu kenapa aturan dikalahkan.
  *Tes:* `importHistorySuggestions.test.ts`, `categoryLearning.test.ts` (transaksi buatan).
  *Belum terbukti:* catatan manual di form transaksi masih memakai aturan saja.

- [x] **MW-348a — Lokasi transaksi, bagian 1: simpanan dan cadangan (ide 113)** (S)
  Kunci samping baru `uangku:entry-places:v1`: titik lokasi per transaksi, persis seperti yang diberi browser
  (6 desimal, sekitar 0,1 m) beserta akurasinya, sesuai pilihan pemilik "Persis". Ikut "Cadangkan semuanya" dan
  pemulihannya; titik dari transaksi yang sudah dihapus tidak ikut cadangan. Dari titik itu dihitung daftar tempat
  yang paling sering (titik dalam 100 m jadi satu tempat, minimal 3 kunjungan) dan kategori yang paling sering
  dipakai di tempat itu. Belum ada tombol; lokasi baru diminta di bagian 2, hanya saat pemilik menekan tombolnya.
  *Tes:* `entryPlaces.test.ts`, `fullBackup.test.ts`, `persistence.test.ts` (titik buatan).
  *Belum terbukti:* izin lokasi di Safari iPhone dan Chrome; dicek di bagian 2.

- [x] **MW-348b — Lokasi transaksi, bagian 2: tombol di form dan saran kategori (ide 113)** (S)
  Di form pengeluaran dan pemasukan ada bagian "Lokasi" (opsional). Browser baru diminta lokasinya saat pemilik
  menekan "Simpan lokasi sekarang"; titiknya ikut tersimpan saat "Simpan transaksi", dan bisa dihapus lagi. Kalau
  tempat itu sudah punya minimal 3 transaksi dengan kategori sama, muncul "Saran dari tempat ini" dengan alasannya.
  Mode privasi menyembunyikan akurasinya. Data contoh tidak menyimpan lokasi.
  *Tes:* `EntryPlaceField.test.tsx` (titik buatan).
  *Belum terbukti:* izin lokasi di Safari iPhone dan Chrome; diuji di browser pada bagian 3.
- [x] **MW-348c — Lokasi transaksi, bagian 3: daftar tempat yang sering didatangi (ide 113)** (S)
  Di Ringkasan ada kartu lipat "Tempat yang sering didatangi": lokasi yang berjarak sampai 100 m digabung, dan
  tempat dengan minimal 3 transaksi tampil dengan jumlah transaksi, kategori paling sering, dan tanggal terakhir.
  Tanpa peta dan tanpa jaringan; mode sembunyikan nominal menyembunyikan namanya. Panduan punya bagian
  "Lokasi transaksi". Tes browser `entry-places-*` memakai titik buatan dari browser uji, bukan lokasi asli.
- [x] **MW-349a — Rekap bulanan (ide 119)** (S)
  Di Ringkasan, di bawah "Rekap mingguan", ada kartu "Rekap bulanan" untuk bulan yang sudah lewat (sampai 12 bulan,
  mulai bulan pertama yang ada catatannya). Isinya pemasukan, pengeluaran, dan selisih dibanding bulan sebelumnya,
  tiga kategori paling boros dengan bagiannya, serta kategori yang paling naik dan paling turun. Angkanya dari hitungan
  yang sama dengan tren bulanan, jadi transaksi yang dikecualikan tetap tidak ikut. Hanya membaca; tidak ada data baru.
- [x] **MW-349b — Rekap bulanan, bagian 2: panduan dan tes browser (ide 119)** (S)
  Panduan punya bagian "Rekap bulanan". Tes browser `monthly-recap-*` (1440 terang, 390 gelap, 320 terang) memakai
  data buatan: November dibanding Oktober, pilih bulan lain, mode sembunyikan nominal, kontras, dan tidak ada
  geser samping. Byte catatan keuangan tidak berubah karena kartu ini hanya membaca.
- [x] **MW-350a — Tagihan rutin setelah 3 kali berturut-turut: sudah ada, dikunci dengan tes (ide 120)** (S)
  Kartu "Kelihatannya rutin" (MW-157) sudah menampilkan tagihan dan pemasukan yang tercatat tiga kali atau lebih
  berturut-turut, tiap minggu atau tiap bulan, dengan status bulan ini, total setahun, kenaikan harga, dan tanda
  langganan. Fungsinya tidak diganti. Tes baru mengunci aturannya: dua kali belum dianggap rutin, bulan yang terlewat
  memulai hitungan dari awal, dan tagihan mingguan juga baru muncul di minggu ketiga.
- [x] **MW-351a — Perkiraan saldo ke depan dari tagihan rutin: sudah ada, dikunci dengan tes (ide 121)** (S)
  Kartu "Perkiraan saldo akhir bulan" (MW-157) dan grafik "Titik saldo terendah ke depan" (MW-340a) sudah
  menghitung saldo ke depan dari pola rutin yang ketemu di riwayat, ditambah rutin, cicilan, dan target tabungan,
  untuk 3, 6, atau 12 bulan. Fungsinya tidak diganti. Tes baru mengunci bahwa tagihan mingguan diulang tiap
  minggu sampai ujung rentang, dan tagihan yang baru muncul dua kali tidak ikut ditebak.
- [x] **MW-352a — Tanya AI: pertanyaan sendiri di atas ringkasan (ide 122, bagian 1)** (S)
  Pilihan pemilik: salin, tempel sendiri. "Salin ringkasan untuk AI" (MW-158a) tetap jadi dasarnya dan tidak
  diganti. Di jendelanya kini ada kotak "Pertanyaanmu (boleh kosong)" dan tiga contoh pertanyaan. Teks yang
  disalin diawali pertanyaan itu, menyebut pemasukan dan pengeluaran bulan lalu yang dihitung dengan cara sama,
  dan ditutup catatan yang meminta AI menjelaskan dari angka Uangku saja, tanpa menghitung ulang atau menebak.
  Tidak ada kunci API dan tidak ada yang dikirim; teks baru keluar kalau pemilik sendiri yang menempel.
  *Tes:* `aiSummaryText.test.ts`.
- [x] **MW-352b — Tanya AI: panduan dan tes browser (ide 122, bagian 2)** (S)
  Panduan "Ekspor" menambah langkah menulis atau memilih pertanyaan, dan catatannya menyebut angka bulan lalu
  serta permintaan agar AI menjelaskan dari angka Uangku saja. Tes browser memeriksa baris bulan lalu dan
  catatan untuk AI, contoh pertanyaan mengisi kotak, pratinjau ikut berubah, papan klip baru berubah sesudah
  "Salin teks", dan kotaknya kosong lagi saat jendela dibuka ulang.
  *Tes:* `cashflow_browser.py` (ai-summary-copy). *Belum terbukti:* iPhone dan iPad asli.
- [x] **MW-349c — Pencarian panduan: judul yang cocok tampil duluan** (S)
  Kotak "Cari di panduan" cuma menampilkan 8 hasil pertama. Bagian "Rekap bulanan" ikut menyebut cadangan, jadi
  bagian "Cadangan" terdorong keluar dari 8 itu. Sekarang bagian yang judulnya memuat semua kata tampil duluan,
  sisanya tetap urut halaman. Halaman Panduan sendiri tidak berubah urutannya.
- [x] **MW-329b — Beberapa profil, bagian 2: menu Profil (ide 50)** (M)
  “Profil” di menu akun membuka daftar profil di browser ini: tambah profil
  kosong, ganti nama profil yang terbuka, dan buka profil lain (halaman dimuat
  ulang). Penggantian memegang kunci file cadangan otomatis, catatan, dan
  kategori sekaligus, menyelesaikan pemulihan lengkap yang tertunda dulu, dan
  ditolak selama ada perubahan yang belum tersimpan. Tab lain yang masih
  membuka profil lama dimuat ulang. Saat app dibuka, penggantian yang tertinggal
  di tengah jalan diselesaikan atau dibatalkan sebelum catatan dibaca. Tiap
  profil memilih file “Cadangan otomatis ke file” sendiri; profil pertama tetap
  memakai pilihan lamanya. Menu akun menulis profil yang terbuka bila ada lebih
  dari satu. Panduan “Beberapa profil”.
  *Butuh keputusan pemilik:* menghapus profil belum ada, karena menghapus data
  menunggu pemilik (AGENTS.md).
  *Tes:* `profileSwitch.test.ts`, `ProfilesDialog.test.tsx`,
  `cashflow_browser.py` (tambah, buka, kembali persis per byte, 1440 dan 390).
  *Belum terbukti:* dua tab terbuka bersamaan di Safari iPhone.
  Sesudah digabung dengan main: salinan "Balikin ke sebelum pemulihan/impor" (MW-331a) disimpan per profil, jadi
  langkah mundur tidak pernah membawa isi profil lain; kalau daftar profil tidak terbaca, salinan tidak ditawarkan.
  Kunci data dari ide yang masih antre (kartu, bunga dompet, biaya semester, laporan sendiri, anggaran cakupan,
  kunci bulan, awal minggu, lokasi transaksi) sudah ikut daftar kunci profil.

- [x] **MW-353a — Foto bukti ikut profil yang dibuka (ide 112 dan 50)** (S)
  Foto bukti disimpan di bawah id profil yang terbuka, bukan selalu di profil pertama. Jadi tiap profil punya
  fotonya sendiri, dan "Cadangkan semuanya" hanya membawa foto profil yang terbuka, sama seperti transaksinya.
  Foto yang sudah ada tetap di profil pertama, karena id profil pertama tetap `profil-1`.
  *Tes:* `receiptPhotoStore.test.ts`, `profileSwitch.test.ts` (id profil yang terbuka, dan profil pertama kalau
  daftar tidak terbaca), `cashflow_browser.py` (foto dan cadangan di profil pertama tetap sama).
  *Belum terbukti:* foto di profil kedua di browser sungguhan dan di Safari iPhone.
- [x] **MW-354a — Kartu Ringkasan tidak melar jadi kotak kosong** (S)
  Di laptop dan iPad mendatar, kartu yang pendek tidak lagi ditarik setinggi kartu panjang di sebelahnya. Kartu paling
  banyak ditarik 96px; kalau dua kolom berakhir lebih jauh dari itu, kartu terakhir sebelum ujung yang tidak rata
  tampil selebar halaman. Dompetmu dan Kategori pengeluaran ditumpuk kalau tingginya beda lebih dari 96px, baik saat
  kartu kategori dibuka maupun ditutup. Tinggi kartu selalu diukur dalam posisi setengah lebar di frame yang sama,
  jadi tata letaknya tidak bolak-balik. Nama toko dari baris kartu bank juga dirapikan: awalan pemroses pembayaran
  ("PY/"), cabang sesudah garis miring, dan akhiran badan usaha ("A.S", "LTD STI") tidak ditampilkan.
  *Tes:* `useMasonry.test.ts` (batas tarikan, pasangan ditumpuk, kartu terakhir dilebarkan, pairGrid),
  `merchantKey.test.ts`, `cashflow_browser.py` (tidak ada kartu Ringkasan yang melar lebih dari 96px, kategori dibuka
  dan ditutup).
  *Belum terbukti:* di iPad dan Safari sungguhan; nama toko yang terpotong dari bank ("... KONT") tetap seperti aslinya.
- [x] **MW-355a — Kirim ke perangkat lain sebagai satu file** (S)
  "Kirim ke perangkat lain" sekarang menawarkan satu file cadangan lengkap (foto bukti ikut) di atas kode QR, lewat
  menu bagikan perangkat (AirDrop, Simpan ke File) atau sebagai unduhan kalau browser tidak punya menu itu. Kalau
  kodenya lebih dari 8, cara file ditaruh paling depan. "Terima dari perangkat lain" punya tombol "Pakai file
  cadangan" yang membuka pemulihan biasa, jadi salinan sebelum pemulihan tetap dibuat. Teksnya tidak menjanjikan apa
  pun soal aplikasi lain di menu bagikan: AirDrop atau kabel pindah langsung, aplikasi chat atau penyimpanan awan bisa
  menyimpannya di server mereka. Fitur bagikan dan unduh yang sudah ada (MW-105c) dipakai ulang.
  *Tes:* `kerangka_browser.py` (blok file tampil, tombol mengunduh cadangan lengkap, tombol file di penerima).
  *Belum terbukti:* AirDrop dari laptop Windows tidak ada; di iPad dan iPhone menu bagikan sungguhan.
- [x] **MW-356a — Kode QR lebih pelan, kode terbaca disimpan, mode "Kamera jelek"** (M)
  Data cadangan dipotong jadi keping 120 byte; satu kode membawa 6 keping (Padat), 3 (Biasa, bawaan) atau 1
  (Kamera jelek). Ganti ukuran tidak mengulang bacaan: penerima menyimpan per keping, jadi kode yang sudah terbaca
  tetap terpakai dan hitungannya ikut ukuran yang sedang tampil. Kecepatan bawaan 1 kode per detik (Kamera jelek
  1,5 detik), bisa diganti 0,6 sampai 2 detik. Penerima menampilkan berapa kode terbaca dan, kalau sisanya 40 atau
  kurang, nomor yang belum; pengirim bisa mengetik nomor itu untuk mengulang hanya kode tersebut. Penerima membaca
  kotak tengah gambar kamera dengan resolusi penuh di setiap pembacaan kedua, dengan kotak panduan di atas video.
  Kode lama (versi 1) ditolak dengan pesan "versi Uangku lain".
  *Ukuran (data contoh seukuran 130 kode lama, 486 KB teks, 90 KB setelah dikompres):* Padat 126 kode, Biasa 252,
  Kamera jelek 754. Satu putaran tanpa ada yang terlewat: Padat sekitar 2 menit, Biasa sekitar 4 menit, Kamera jelek
  sekitar 19 menit (1,5 detik per kode). File cadangan (MW-355a) tetap cara paling cepat.
  *Pengukuran baca (gambar kamera buatan 576 px, kode selebar 290 px, 16 percobaan):* jelas: semua ukuran terbaca
  94–100%. Buram (sigma 1,8 px): Kamera jelek 94%, Biasa dan kode lama 0%. Redup (gelap 80, terang 150): Kamera jelek
  100%, Biasa 75%, kode lama 6%. Buram dan redup: Kamera jelek 75%, lainnya 0%. Satu pembacaan jsQR sekitar 26 ms di
  mesin tes; dengan prosesor 6 kali lebih lambat tetap ada 3 pembacaan kotak tengah per kode pada 1 detik, jadi
  simulasinya (200 kali) memberi waktu yang sama: Biasa redup sekitar 4,3 menit kalau nomor yang terlewat diketik ulang,
  8,7 menit kalau tidak.
  *Tes:* `qrTransfer.test.ts` (ganti ukuran di tengah, daftar nomor yang belum, panjang keping, gambar buram dan redup
  buatan), `kerangka_browser.py` (ukuran, kecepatan, daftar nomor).
  *Belum terbukti:* kamera sungguhan di laptop, iPad dan iPhone.
- [x] **MW-354b — Batang laporan buatan sendiri tampil lagi** (XS)
  Bentuk "Batang" di Laporan buatan sendiri hanya menampilkan nama dan jumlah: warna batangnya hanya ditetapkan di
  dalam Kalender pengeluaran, jadi di luar kalender batang tidak punya warna dan tidak terlihat, di tema terang dan
  gelap, di semua browser. Skala hijaunya sekarang juga berlaku untuk daftar batang laporan. Saat jumlah
  disembunyikan, batangnya ikut disembunyikan, sama seperti Pola pengeluaran, karena panjang batang menunjukkan
  perbandingan jumlahnya. Tes unit menambah kasus kartu pendek di samping tumpukan dua kartu (sudah ditangani
  MW-354a: kartu terakhir tumpukan tampil selebar halaman). Tes browser memastikan batang dan isinya berwarna dan
  batang terbesar terisi penuh, di tema terang dan gelap.
- [x] **MW-356b — Ukuran kode "Biasa" lebih tahan kamera buram, perkiraan waktu tiap ukuran** (S)
  "Biasa" sekarang membawa 2 keping per kode (versi 10, 57 modul), bukan 3 (versi 13). Di gambar kamera buatan yang
  sama dengan MW-356a (576 px, kode selebar 290 px, 16 percobaan): buram 94% (dulu 0%), redup 100% (dulu 75%),
  buram dan redup sekaligus 12% (Kamera jelek 69%). Jadi Biasa cukup untuk kamera yang agak buram atau ruangan redup,
  dan Kamera jelek tetap untuk keduanya sekaligus. Data contoh yang sama (90 KB setelah dikompres, 754 keping) jadi
  Padat 126 kode (sekitar 2 menit), Biasa 377 (sekitar 6 menit), Kamera jelek 754 (sekitar 19 menit pada 1,5 detik).
  Jendela kirim menampilkan perkiraan satu putaran untuk ketiga ukuran sebelum memindai, dan kalau putaran yang
  dipilih lebih dari 3 menit, menunjuk ke "Kirim sebagai file". Data cadangan sudah dikompres (deflate) sebelum
  dipotong; membuang data yang bisa dihitung ulang akan mengubah format cadangan, jadi tidak dilakukan di sini.
  *Tes:* `qrTransfer.test.ts` (kode Biasa terbaca di gambar buram dan di gambar redup), `kerangka_browser.py`
  (perkiraan tiga ukuran tampil).
  *Belum terbukti:* kamera sungguhan.

- [x] **MW-357a — Font sistem jadi font resmi (temuan impeccable)** (XS)
  Pemolesan akhir dimulai dengan `impeccable detect` (paket npm `impeccable` 4.13.20, Apache-2.0, dijalankan di
  komputer kerja saja, tidak masuk ke repo, tanpa kirim data pemakaian). Pemindaian kode di `src/` menemukan satu hal:
  `font-family` di `dasar.css` menyebut Inter, font yang terlalu umum dan sebenarnya tidak pernah dimuat. Inter
  dihapus dari daftar dan `system-ui` jadi nama pertama, sesuai usulan panduan desain bagian 4. Di iPhone, iPad dan
  Windows tampilan tidak berubah, karena di sana Inter memang tidak terpasang. Pemindaian halaman yang sudah tampil
  (kontras, ukuran tombol, teks terpotong) butuh Chrome di komputer kerja, jadi tidak dijalankan; cek anti-slop
  terakhir melihat halaman yang tampil.
  Tes browser di CI memasang Inter sebagai pengganti font sistem HP. Tanpa Inter di daftar, Firefox dan WebKit di
  runner jatuh ke DejaVu Sans yang jauh lebih lebar, dan menu akun dengan huruf "Lebih besar" di layar 320 px melebar.
  Itu bukan yang dilihat pemakai, jadi `.github/scripts/font-sistem-ci.sh` mengarahkan `system-ui` dan `sans-serif` ke Inter
  di runner Chromium, Firefox, dan WebKit (di Chromium, font sistem runner sempat bikin geser kartu Rekap meleset).
  *Tes:* `styles.test.ts` (daftar font sistem, tidak ada Inter, tidak ada berkas font), `theme_browser.py`
  (huruf lebih besar di 320 px tanpa geser ke samping) di Firefox dan WebKit.

- [x] **MW-358a — Kartu saldo tanpa lingkaran hiasan (temuan anti-slop)** (XS)
  Cek anti-slop terakhir melihat situs live dengan data contoh di layar 1440 px dan 500 px, tema gelap. Kartu saldo
  di Ringkasan punya dua lingkaran tipis di pojok kanan bawah yang tidak menjelaskan apa pun, pola "bercak di belakang
  konten" di panduan desain bagian 15. Lingkarannya dihapus; warna kartu, isi, dan ukurannya tetap.
  *Tes:* `styles.test.ts` (tidak ada `balance-orbit` di CSS maupun komponen).

- [x] **MW-358b — Ikon kilau dan petir diganti (temuan anti-slop)** (XS)
  Spanduk data contoh memakai ikon kilau, dan "Isi cepat dari template" di formulir transaksi memakai ikon petir.
  Keduanya ada di daftar pola slop panduan desain bagian 15. Spanduk sekarang memakai ikon info, dan template memakai
  ikon penanda (bookmark), sama dengan tombol simpan template di formulir yang sama.
  *Tes:* `styles.test.ts` (tidak ada ikon Sparkles, Zap, atau Bot di App dan formulir transaksi).

- [x] **MW-358c — Tombol tanpa panah di ujung (temuan anti-slop)** (XS)
  Sepuluh tombol dan tautan, misalnya "Lihat semua", "Semua transaksi", "Cek catatan", "+5 dompet lainnya", dan
  "Mulai pakai data sendiri", diakhiri ikon panah. Panduan desain bagian 15 menyebut panah di setiap tombol sebagai
  pola slop; teks tombolnya sudah bilang ke mana. Panahnya dihapus. Panah yang menunjukkan arah uang di pencari
  pasangan transfer tetap ada.
  *Tes:* `styles.test.ts` (tidak ada tombol yang diakhiri ikon panah); `kamus.test.ts` (dua teks tombol yang sekarang utuh punya terjemahan Inggris dan Turki).

- [x] **MW-358d — Menu bawah HP padat, tidak tembus pandang (temuan anti-slop)** (XS)
  Menu bawah di HP memakai latar setengah tembus pandang dengan efek kaca buram, pola "kaca buram di elemen biasa" di
  panduan desain bagian 15. Latarnya sekarang padat dengan warna yang sama di tema terang dan gelap, tanpa blur.
  Blur tinggal di latar belakang jendela dialog, tempat yang memang perlu memisahkan dialog dari halaman.
  *Tes:* `styles.test.ts` (hanya `.modal-backdrop` yang memakai `backdrop-filter`; warna menu HP padat).

- [x] **MW-358e — "Akan datang" melebar di tablet dan laptop (temuan anti-slop)** (XS)
  Di layar 1440 px tiap tagihan di "Akan datang" tetap selebar 168 px di panel yang lebar, jadi satu-dua tagihan
  kejepit di kiri dengan ruang kosong di kanan, dan "Terlambat · Kemarin" turun baris. Sekarang tiap tagihan mulai dari
  168 px di HP dan 216 px mulai 761 px, lalu melebar mengisi ruang kosong sampai 280 px. Kalau tagihannya banyak,
  daftarnya tetap digeser ke samping seperti sebelumnya.
  *Tes:* `styles.test.ts` (aturan lebarnya); `cashflow_browser.py` upcoming (mulai 761 px tiap tagihan minimal 216 px
  dan "Terlambat · 3 hari lalu" muat satu baris).

- [x] **MW-359a — Kode QR tidak lagi ketiban teks di iPhone** (XS)
  Di iPhone asli, di "Kirim ke perangkat lain", baris "Kode 9 dari 736", "Hanya kode yang belum terbaca", kolom
  nomor, dan tombol "Tampilkan nomor ini" tergambar di atas kode QR, di ketiga ukuran. Safari di iPhone memberi SVG
  kodenya tinggi nol di grid dialog, jadi semua yang di bawahnya naik ke atas kode. Sekarang kodenya ada di kotak
  persegi yang tingginya diambil dari lebarnya sendiri, dan SVG mengisi kotak itu. Tes browser sebelumnya hanya
  memeriksa lebar kode, dan mesin WebKit di tes tidak menunjukkan masalah ini.
  *Tes:* `styles.test.ts` (kotak persegi dari padding, SVG mengisi kotaknya, tidak ada `height: auto` di SVG);
  `kerangka_browser.py` qr-transfer (kode persegi minimal 200 px dan tidak ada bagian dialog kirim maupun terima yang
  menumpuk, di HP, iPad tegak, iPad miring, laptop, dan di ukuran "Kamera jelek").

- [x] **MW-359b — Waktu "Kamera jelek" dan teksnya cocok** (XS)
  Di daftar waktu satu putaran, ukuran yang tidak dipilih dihitung dengan kecepatan bawaannya, tapi kecepatannya tidak
  disebut. Jadi "Kamera jelek" tertulis 18 menit 24 detik saat ukuran lain dipilih, lalu 12 menit 16 detik setelah
  dipilih di "Sedang (1 detik)", sementara teksnya tetap bilang kodenya berganti lebih pelan. Sekarang tiap waktu
  diikuti nama kecepatannya, misalnya "Kamera jelek: 18 menit 24 detik · Pelan (1,5 detik)", dan teks "Kamera jelek"
  bilang kecepatannya mulai dari "Pelan (1,5 detik)" dan bisa diubah.
  *Tes:* `kerangka_browser.py` qr-transfer (ukuran yang dipilih memakai kecepatan yang dipilih dan waktunya sama dengan
  satu putaran di bawah kode; ukuran lain menyebut kecepatan bawaannya); `kamus.test.ts` (teks baru punya terjemahan).

- [x] **MW-360 — Kode QR bisa berganti tiap 0,4 atau 0,2 detik** (XS)
  Permintaan pemilik 24 Desember 2026, setelah mencoba QR yang sudah diperbaiki di perangkatnya. "Kecepatan" di "Kirim
  ke perangkat lain" mendapat dua pilihan baru: "Sangat cepat (0,4 detik)" dan "Kilat (0,2 detik)". Bawaannya tetap
  1 detik (Kamera jelek 1,5 detik). Batas bawahnya 0,2 detik: di bawah 0,17 detik kodenya berkedip lebih dari tiga kali
  sedetik, batas aman kedipan di WCAG 2.3.1. Panduan menyebut kecepatannya bisa dipilih.
  *Ukuran:* 41 kode Padat dari pembuat kode Uangku dijadikan video kamera tiruan 30 fps di Chromium, sedikit buram dan
  berbintik, satu putaran 0,2 detik per kode. Kamera 640x480 (yang diberikan Chromium kalau aplikasi tidak meminta
  ukuran): 41 dari 41 kode terbaca; dengan prosesor diperlambat 3 kali 35 sampai 37. Kamera 1280x720: 40 sampai 41,
  dan 22 sampai 26 dengan prosesor diperlambat 3 kali. Kode yang terlewat dibaca di putaran berikutnya.
  Jendela "Terima dari perangkat lain" sendiri, dengan kamera 640x480, selesai membaca ke-41 kode dalam 7,9 detik
  (0,2 detik per kode) dan 16 detik (0,4 detik per kode).
  *Dicoba, tidak dipakai:* penerima yang melihat kamera lebih sering dan bertahan di bagian gambar yang terbaca. Di
  simulasi hasilnya lebih baik, tapi di browser tidak konsisten: kadang lebih banyak, kadang lebih sedikit kode terbaca,
  karena membaca kotak tengah di kamera 1280x720 makan sekitar 100 ms. Penerimanya jadi tidak diubah.
  *Tes:* `kerangka_browser.py` qr-transfer (daftar kecepatan, dan tiga kode berganti dalam 2,5 detik di 0,2 detik);
  `kamus.test.ts` (teks baru punya terjemahan).
  *Belum terbukti:* kecepatan 0,4 dan 0,2 detik dengan kamera sungguhan.

- [x] **MW-361 — Kode QR dihapus, pindah perangkat lewat file** (S)
  Keputusan pemilik 25 Desember 2026: memindai kode QR tetap lama dan melelahkan, juga sesudah MW-360, jadi fiturnya
  dihapus. Yang hilang: "Kirim ke perangkat lain" dan "Terima dari perangkat lain" di menu akun, jendela, encoder, dan
  penerimanya, bagian Panduannya, serta pustaka `jsqr` dan `qrcode-generator` beserta lisensinya. Ini menggantikan
  MW-325a, MW-356a, MW-356b, MW-359a, MW-359b, dan MW-360 (ide 39).
  Yang tetap: "Bagikan / simpan ke Files" (MW-105c), yang mengirim cadangan lengkap yang sama lewat menu bagikan,
  termasuk AirDrop dan foto bukti, "Cadangkan semuanya" untuk mengunduh, dan "Pulihkan cadangan" di perangkat tujuan.
  Tombol "Kirim sebagai file" dari MW-355a menjalankan hal yang sama, jadi tidak ada cara kirim file yang hilang.
  Panduan "Cadangan dan pindah perangkat" menyebut cara AirDrop. Format cadangan dan data tersimpan tidak berubah.
  Mengembalikannya cukup dengan membatalkan commit ini.
  *Tes:* `category_browser.py` full-backup (menu bagikan mengirim cadangan lengkap) tetap berlaku; kasus qr-transfer di
  `kerangka_browser.py` dan `qrTransfer.test.ts` ikut dihapus karena fiturnya tidak ada lagi.
  *Belum terbukti:* AirDrop dari iPhone dan iPad sungguhan.

- [x] **MW-362 — Daftar kerja tampilan baru** (XS)
  Keputusan pemilik 25 Desember 2026: Uangku dirancang ulang supaya simpel, sedikit tulisan, dan enak dibuka tiap hari,
  tanpa membuang fitur, dan dikerjakan dicicil. Daftar tugas (MW-363 sampai MW-385), keputusan, rancangan, aturan jatah
  harian, dan peta semua fitur ada di `docs/tampilan-baru.md`. Hasil tiap tugas tetap dicatat di file ini.
  *Tes:* tidak ada kode yang berubah.

- [x] **MW-363 — Hitungan jatah harian untuk kalender stabilo** (S)
  `src/lib/dailyAllowance.ts` menilai tiap hari yang sudah selesai: di bawah jatah atau lewat. Jatahnya dari batas
  seluruh pengeluaran, lalu jumlah batas per kategori, lalu rata-rata tiga bulan sebelumnya, sesuai aturan pemilik
  25 Desember 2026 di `docs/tampilan-baru.md`. Tagihan bulanan yang sudah berulang tiga kali tidak dihitung di belanja
  maupun di jatah. Pindah uang antar dompet sendiri, cash, mata uang lain, dan transaksi yang dikecualikan tidak ikut.
  Hari ini, hari yang belum datang, dan hari sebelum catatan pertama tidak dinilai. Belum ada tampilan yang memakainya,
  dan tidak ada data yang disimpan.
  *Keputusan agen (mudah dibatalkan):* jatah dari batas per kategori hanya dibandingkan dengan belanja di kategori itu;
  batas yang habis untuk tagihan rutin dianggap tidak ada, jadi riwayat yang dipakai; riwayat di bawah 14 hari tidak dipakai.
  *Tes:* `dailyAllowance.test.ts` (8 kasus, data palsu).
  *Belum terbukti:* tagihan yang belum tiga kali berulang masih dihitung sebagai belanja biasa, jadi hari itu bisa lewat
  jatah. 10.000 catatan makan sekitar 0,2 detik di mesin kerja.

- [x] **MW-383 — Klik tidak hilang saat kartu Ringkasan disusun ulang** (S)
  Tes WebKit di layar 1440 px kadang gagal karena satu klik tidak berpengaruh: "Ubah patungan" di publikasi 24 Desember
  2026 dan kotak "Belanja" di "Hari tanpa jajan" di CI PR #517. Penyebabnya: di dua kolom, kartu yang berubah tinggi
  membuat kartu lain dipindah pada gambar berikutnya. Kalau itu terjadi di antara tombol ditekan dan dilepas, keduanya
  jatuh di elemen berbeda dan browser tidak mengirim klik. Pemakai laptop dan iPad mendatar bisa mengalami hal yang sama.
  Sekarang penyusunan kartu menunggu sampai tekanan selesai (`src/lib/pressHold.ts`), paling lama satu detik.
  *Bukti:* di Chromium, kartu di atasnya ditinggikan 260 px selagi mouse ditekan. Sebelumnya kotaknya bergeser dan tidak
  tercentang; sekarang tercentang, lalu kartunya baru bergeser sesudah dilepas.
  Dikerjakan di PR yang sama dengan MW-363 karena CI PR itu tidak bisa hijau tanpa perbaikan ini.
  *Tes:* `pressHold.test.ts`, `kerangka_browser.py` press-hold (laptop).
  *Belum terbukti:* kejadian aslinya di WebKit tidak bisa diulang di mesin kerja, jadi hubungannya disimpulkan dari gejala
  yang sama. Crash WebKit pada "Patungan" di publikasi 24 Desember pagi adalah hal lain dan belum dijelaskan.

- [x] **MW-364 — Pilihan "Tampilan baru" dan menu barunya** (M)
  Menu akun punya "Tampilan aplikasi": Lama (bawaan) atau Baru. Di tampilan baru, menu bawah dan sidebar berisi Hari
  ini, Dompet, Transaksi, dan Rencana, dan judul halaman menyebut nama halamannya. Rencana (`#/rencana`) memuat semua
  kartu Ringkasan lama, jadi tidak ada yang hilang. Hari ini masih sementara memuat kartu "Aman dibelanjakan", "Akan
  datang", dan transaksi terbaru. Impor mutasi dibuka dari menu akun, dan dari sidebar di layar lebar. Pilihan Sederhana
  atau Lengkap hanya ada di tampilan lama. Tampilan lama tidak berubah.
  Pilihannya disimpan per perangkat di `uangku:new-look:v1`, tidak ikut cadangan dan sama untuk semua profil. Tab lain
  yang sedang terbuka mengikuti pilihan ini sesudah dimuat ulang.
  *Tes:* `newLook.test.ts`, `pageRoute.test.ts` (alamat di kedua tampilan), `kerangka_browser.py` new-look di HP dan
  laptop (pindah dua arah, empat tempat, semua kartu di Rencana, muat ulang, tombol kembali, isi buku tidak berubah).
  *Belum terbukti:* di iPhone sungguhan. Tombol "Buka Ringkasan" di Panduan membuka Rencana di tampilan baru; teksnya
  menyusul di MW-381.

- [x] **MW-365 — Hari ini: tanggal dan satu angka besar** (M)
  Di tampilan baru, layar Hari ini dibuka dengan tanggal dan satu angka: "Aman dipakai hari ini". Angkanya jatah hari ini
  menurut uang bebas tadi pagi, dikurangi yang sudah keluar hari ini, jadi mencatat 85 menurunkannya 85. Tagihan dari
  "Rutin bulan ini" yang dicatat hari ini tidak mengurangi jatah, karena uangnya sudah disisihkan. Kalau jatahnya lewat,
  labelnya "Lewat jatah hari ini" tanpa stabilo dan tanpa warna merah. "Lihat hitungan" membuka empat baris asal
  angkanya. Nominal panjang memakai huruf yang lebih kecil, dan mode privasi menyamarkannya.
  Di HP, tombol "Catat transaksi" dan "Pindah uang" di atas tidak ditampilkan di layar ini, karena tombol + sudah ada di
  menu bawah; pindah uang dipilih di dalam formulirnya. Tampilan lama dan kartu "Aman dibelanjakan" tidak berubah.
  *Keputusan agen (mudah dibatalkan):* angka dibulatkan ke satuan utuh, ke arah yang hati-hati. Tagihan rutin dikenali dari
  nominalnya, atau dari kategori dan keterangannya kalau nominalnya berubah.
  *Tes:* `todayFigure.test.ts` (8 kasus), `kerangka_browser.py` new-look (tanggal jadi judul, angka ada di layar pertama).
  *Belum terbukti:* di iPhone sungguhan. Cicilan yang ditandai dibayar hari ini masih dihitung sebagai belanja hari ini.

- [x] **MW-386 — Klik salah sasaran di WebKit sesudah kartu disusun ulang** (S)
  Koreksi untuk MW-383: publikasi 25 Desember 2026 yang sudah memuat perbaikan itu tetap gagal di WebKit 1440px, karena
  satu klik di "Refleksi bulanan" tidak berpengaruh.
  Penyebab: WebKit 27.2 menahan posisi gulir saat isi halaman berubah tinggi (scroll anchoring). Sesudah kartu dua kolom
  disusun ulang, sampai koreksi gulir itu selesai, tekanan mouse dikirim ke wadah di belakang tombol, padahal
  `elementFromPoint` di titik yang sama menunjuk tombolnya. Kartu tidak bergeser. Direkam di "Hari tanpa jajan"; kegagalan
  "Refleksi bulanan" dan "Patungan" bergejala sama tetapi tidak direkam.
  Perbaikan: `overflow-anchor: none` pada kartu dua kolom. Akibatnya Chrome di layar lebar juga tidak lagi menahan posisi
  gulir di antara kartu itu. Layar di bawah 1000px tidak berubah.
  *Tes:* `run_press_target` di `kerangka_browser.py`. Di WebKit 27.2 dengan build lama 36 dari 240 tekanan salah sasaran,
  dengan perbaikan 0 dari 240. Lebar 390 dan 820 dengan build lama: 0 dari 326 dan 0 dari 150.
  Skenario `cashflow_browser.py` yang gagal sekarang ikut mencetak 60 kejadian terakhir di halaman.
  *Belum terbukti:* Safari di perangkat asli.

- [x] **MW-366 — Kalender stabilo di Hari ini** (M)
  Kalender bulan ini di bawah angka besar, hanya di tampilan baru. Hari yang belanjanya di bawah jatah distabilo, dan yang
  berurutan menyambung jadi satu garis per baris. Hari yang lewat jatah dibiarkan kosong. Menekan satu hari menampilkan
  yang keluar hari itu; tagihan rutin dan belanja di luar anggaran kategori disebut terpisah sebagai "Di luar jatah".
  Hitungannya dari MW-363. Minggu dimulai dari pilihan "Hari awal minggu". Hanya dibaca, tidak ada yang disimpan.
  Keputusan agen, mudah diubah: tanpa anggaran dan tanpa catatan bulan lalu, kalender tampil polos dengan satu kalimat
  petunjuk; pengingat cadangan pindah ke bawah kalender.
  *Tes:* `dailyAllowance.test.ts` (sambungan garis, tanggal polos, di luar jatah), `run_today_calendar` di
  `kerangka_browser.py`.

- [x] **MW-367 — Tagihan berikutnya dan transaksi hari ini** (M)
  Di tampilan baru, layar Hari ini memakai dua daftar polos menggantikan kartu "Akan datang" dan "Transaksi terbaru".
  "Tagihan berikutnya" berisi tagihan yang sama dengan "Akan datang", tiga dulu, sisanya di balik "Lihat … lagi".
  Kotak tagihan rutin membuka formulir yang sudah terisi dan baru tercentang sesudah catatannya disimpan. Kotak cicilan
  menghitung cicilannya di "Utang dan cicilan" dan bisa diurungkan. Tagihan kartu kredit tidak punya kotak.
  Transaksi hari ini tampil paling banyak lima baris; menekan satu baris membuka rinciannya.
  Keputusan agen, mudah diubah: centang tidak pernah menandai tagihan tanpa catatan, karena uangnya akan dianggap bebas
  padahal masih ada di saldo; hari tanpa transaksi menampilkan hari terakhir yang ada catatannya; tanpa tagihan,
  bagiannya tidak tampil.
  Kode yang dipakai bersama tampilan lama: `useUpcoming.ts` (dari `UpcomingStrip`) dan `entryIcon.ts` (dari
  `TransactionTable`).
  *Tes:* `run_today_lists` di `kerangka_browser.py`; tes kartu lama tidak berubah.

- [x] **MW-368 — Rekap minggu lalu yang dibuka seperti story** (M)
  Di layar Hari ini, minggu yang sudah selesai dibuka sebagai tiga halaman hijau tua, satu angka per halaman: yang keluar
  dan bedanya dengan minggu sebelumnya, tempat yang paling sering didatangi (atau belanja paling besar), dan jumlah hari
  di bawah jatah. Pindah halaman dengan tombol, panah, atau geser. Layar penuh di HP, kotak di layar lebar.
  Rekap mingguan lengkap dengan batangnya tetap di Rencana.
  Keputusan agen, mudah diubah: tombol besar "Minggu lalu sudah bisa dibuka" tampil tiga hari pertama tiap minggu, lalu
  jadi satu baris; halaman yang tidak punya isi dilewati, termasuk hari di bawah jatah kalau jumlahnya nol; minggu tanpa
  pengeluaran tidak punya story. Tidak ada yang disimpan.
  *Tes:* `dailyAllowance.test.ts` (satu minggu di dua bulan), `run_week_story` di `kerangka_browser.py`.

- [x] **MW-369 — Peringatan di Hari ini yang muncul hanya kalau terjadi** (M)
  Di tampilan baru, di antara angka besar dan kalender: satu baris untuk tiap dompet di bawah atau hampir menyentuh saldo
  minimum (paling banyak dua), satu untuk anggaran yang hampir habis atau lewat, dan satu untuk pengeluaran yang jauh di
  atas biasanya. Menekan barisnya membuka Dompet, Rencana, atau rincian transaksinya. Kalau tidak ada apa-apa, bagian ini
  tidak tampil. Hitungannya sama dengan kartu lama; tidak ada yang disimpan.
  Keputusan agen, mudah diubah: pengeluaran gak biasa tampil tiga hari saja; pengingat cadangan dan mutasi tetap berupa
  kotak di bawah kalender.
  *Tes:* `currentBudget.test.ts` (bulan berjalan, periode gajian, sisa bulan lalu), `run_today_alerts` di
  `kerangka_browser.py`.

- [x] **MW-387 — Kartu disusun langsung sesudah klik mouse** (XS)
  MW-383 menahan penyusunan kartu selama tombol ditekan dan 60 milidetik sesudahnya. Jeda itu hanya perlu untuk sentuhan,
  karena HP mengirim klik sedikit sesudah jari diangkat; mouse mengirimnya saat itu juga. Untuk mouse jedanya sekarang nol.
  *Tes:* `pressHold.test.ts` (kasus mouse), `run_press_hold` dan `run_press_target` di `kerangka_browser.py`.

- [x] **MW-370 — Lembar catat cepat** (L)
  Di tampilan baru, tombol + di HP membuka lembar "Catat": papan angka, empat kategori pengeluaran yang paling sering
  dipakai 90 hari terakhir, lalu Simpan. Hasilnya satu pengeluaran hari ini dari dompet terakhir yang dipakai. Sesudah
  tersimpan, layar Hari ini terbuka, angka besarnya turun, dan "Tercatat …" tampil 10 detik dengan "Urungkan" yang hanya
  menghapus catatan itu. "Lengkapi" membuka formulir lengkap dengan isian yang ikut pindah (jenis lain, tanggal, catatan).
  Penyimpanan tetap lewat jalur formulir lama. Kalau browser menolak, lembarnya tetap terbuka dan tombolnya menjadi "Coba
  simpan lagi" untuk catatan yang sama, supaya tidak tercatat dua kali.
  Keputusan agen, mudah diubah: kategori teratas sudah terpilih; rupiah memakai tombol 000, mata uang lain koma; catatan
  tanpa keterangan tampil dengan nama kategorinya di Hari ini; di layar lebar tetap formulir lengkap.
  *Tes:* `quickSheet.test.ts`, `run_quick_sheet` di `kerangka_browser.py` (HP).

- [x] **MW-371 — Pindah uang, template, dan impor dari tombol +** (S)
  Lembar "Catat" punya satu baris di bawah Simpan yang bisa digeser ke samping: "Pindah uang" (kalau ada dua dompet),
  "Impor mutasi", lalu template yang tersimpan. Template membuka formulir yang sudah terisi, seperti sebelumnya; tidak ada
  yang langsung tercatat. "Lengkapi" sudah ada sejak MW-370. Impor mutasi juga tetap ada di menu akun dan sidebar.
  *Tes:* `run_quick_sheet` di `kerangka_browser.py`.

- [x] **MW-372 — Rencana jadi daftar, satu baris per bagian** (L)
  Di tampilan baru, gulungan 40-an kartu di Rencana diganti daftar: Bulan ini, Jangka panjang, Laporan, dan sementara
  Dompet dan kategori. Tiap baris membuka kartunya di halaman sendiri (`#/rencana/<nama>`), sudah terbuka lipatannya,
  dengan tautan kembali ke tempat semula di daftar. Pilihan bulan hanya tampil di halaman yang memakainya.
  Kartunya sama dengan Ringkasan lama dan ditulis sekali di `planCards`, jadi tidak ada fitur yang hilang atau berbeda.
  Ikut diperbaiki: panduan mulai untuk pembukuan kosong tampil di Hari ini, dan baris anggaran di peringatan langsung
  membuka halaman Anggaran.
  *Tes:* `pageRoute.test.ts`, `run_plan` di `kerangka_browser.py` membuka semua baris satu per satu.

- [x] **MW-373 — Angka dan bilah di Rencana, bagian "Bulan ini"** (M)
  Tiap baris menampilkan satu angka: sisa atau lewatnya anggaran, uang yang aman dibelanjakan, tagihan yang belum
  dicatat, tagihan kartu berikutnya, hari menuju gajian, dan seterusnya. Baris yang punya batas juga punya bilah: warna
  stabilo selama di bawah batas, abu-abu kalau lewat. Beberapa batas dalam satu baris diringkas, misalnya "1 lewat batas".
  Hitungannya sama dengan kartunya. Nama baris digambar dulu, angkanya menyusul. Di mode privasi bilahnya tidak tampil.
  *Tes:* `currentBudget.test.ts`, `run_plan` di `kerangka_browser.py`.

- [x] **MW-374 — Angka dan bilah di Rencana, bagian "Jangka panjang"** (S)
  Target tabungan (persen terkumpul), dana darurat (berapa bulan yang tertutup), utang (sisa dan bagian yang lunas),
  patungan (akan diterima atau harus dibayar), biaya semester (jatuh tempo terdekat), acara, kebebasan finansial, aturan
  nabung, dan tantangan 52 minggu. Beberapa target atau utang dalam satu mata uang dijumlahkan jadi satu bilah. Hitungannya
  sama dengan kartunya.
  *Tes:* `run_plan` di `kerangka_browser.py`, dengan isi dari tiap penyimpanan.

- [x] **MW-375 — Angka di Rencana, bagian "Laporan" dan "Dompet dan kategori"** (S)
  Uang masuk dan keluar (sisa bulan ini), rekap bulanan dan mingguan, rasio tabungan, perkiraan saldo dan pemasukan, umur
  uang, biaya hidup per hari, pengeluaran gak biasa, inflasi pribadi, harga per pakai, harga dalam jam kerja, dan laporan
  buatan sendiri. Di kelompok dompet: kekayaan bersih, portofolio, bunga, saldo minimum, kunci bulan, dan ikon kategori.
  Hitungannya sama dengan kartunya; baris yang isinya grafik atau daftar tetap tanpa angka.
  *Tes:* `run_plan` di `kerangka_browser.py` mencocokkan nominal di tujuh baris dengan nominal di halamannya.

- [x] **MW-376 — Tombol "fitur lain" di Rencana** (S)
  Baris yang belum pernah diatur tidak lagi memenuhi daftar: semuanya di balik satu tombol di akhir, misalnya "31 fitur
  lain", dan tampil sebagai nama saja. Begitu ada isinya, barisnya pindah ke kelompoknya dengan angkanya. Yang selalu
  tampil hanya 13 baris yang jalan tanpa diatur, antara lain Anggaran, Tagihan rutin, Uang masuk dan keluar, dan rekap.
  Keputusan agen, mudah diubah: ke-13 baris itu dipilih agen. Pemakaian tidak dicatat, karena itu berarti data baru.
  *Tes:* `run_plan` di `kerangka_browser.py`.

- [x] **MW-389 — Tes batas per tag memuat ulang sebelum simpanannya selesai** (S)
  Skenario `scope-budgets` menekan "Simpan batas" lalu langsung memuat ulang, jadi kadang batas barunya belum tersimpan.
  Ketahuan di mesin kerja: 3 kegagalan di antara 5 kali jalan pada versi terbaru, sedangkan versi lama kebetulan lulus.
  Tesnya sekarang menunggu barisnya berubah dulu. Tempat lain yang bertindak lalu langsung memuat ulang sudah dicek, dan
  tidak ada lagi yang menyimpan. Aplikasinya tidak diubah.
  *Tes:* skenario `scope-budgets` diulang; hasilnya ada di PR.
- [x] **MW-377 — Layar Dompet di tampilan baru** (M)
  Semua mata uang tampil sekaligus: satu total per mata uang dengan garis saldo enam bulan terakhir, lalu satu baris per
  dompet. Tekan barisnya untuk Riwayat, Catat di dompet ini, Cek saldo, dan Atur dompet. Di bawahnya Kekayaan bersih,
  Grafik saldo per dompet, dan Semua mata uang (berikut perkiraan total dengan kurs acuan), masing-masing di halamannya
  sendiri. Kelompok dompet, kelola mata uang, dan dompet arsip tetap ada. Tampilan lama tidak berubah.
  Keputusan agen, mudah diubah: total tidak memasukkan dompet arsip, sama seperti halaman Dompet lama; sesudah
  mengarsipkan, layarnya tetap di dompet aktif; di mode privasi garisnya tidak tampil.
  *Tes:* `run_money` di `kerangka_browser.py`.

- [x] **MW-378 — Layar Transaksi di tampilan baru** (M)
  Kolom cari, tiga jenis (Semua, Keluar, Masuk), lalu catatan di bawah harinya dengan jumlah yang keluar hari itu. Saringan
  lain ada di tombol "Saring", dan yang sedang dipakai tampil sebagai label yang bisa ditekan untuk membuangnya. Pilih
  beberapa, Unduh CSV, Kelola kategori, Ikon kategori, Isi kategori otomatis, dan Cek kerapian data ada di "Lainnya".
  Tampilan lama tidak berubah.
  Keputusan agen, mudah diubah: nama dompet tidak ditulis di tiap baris, tapi ada di rinciannya; jumlah per hari dihitung
  dari semua catatan yang cocok, bukan hanya yang tampil di halaman itu.
  *Tes:* `run_history` di `kerangka_browser.py`.

- [x] **MW-388 — Tes pilihan bahasa kadang macet di Firefox** (S)
  `run_language_picker` menunggu `networkidle` sesudah halaman dimuat ulang. Di Firefox keadaan itu kadang tidak pernah
  dilaporkan Playwright, padahal semua permintaan sudah selesai dan halamannya sudah tampil: 4 dari 50 ulangan di mesin
  kerja. Tesnya sekarang menunggu bahasa halamannya berubah, dan lulus 72 dari 72 ulangan. Empat tempat lain yang menunggu
  dengan cara sama (halaman Tentang dan ganti profil) ikut menunggu isi halamannya. Aplikasinya tidak diubah.
  *Tes:* `run_language_picker` dan `run_about` di `kerangka_browser.py`, skenario `profiles` di `cashflow_browser.py`.

- [x] **MW-379 — Tampilan baru di iPad dan laptop** (M)
  Mulai 1001px (iPad mendatar dan laptop) keempat layar jadi dua kolom: Hari ini dengan tagihan dan transaksinya di
  kanan, Dompet dengan "Lainnya" di kanan, Rencana dengan "Laporan" di kanan, dan Transaksi dengan saringannya selalu
  terbuka di samping daftar. Di iPad tegak tetap satu kolom selebar layar, dan kepala Hari ini muat di satu baris.
  Batas lebar baru: min-width 1001px, pasangan max-width 1000px yang sudah ada.
  *Tes:* `run_wide` di `kerangka_browser.py`, di lebar 820, 1024, 1180, dan 1440.

- [x] **MW-380 — Keterbacaan tampilan baru** (M)
  Diperiksa di sembilan keadaan. Kontras teks sudah lolos di semuanya dan tidak ada yang keluar layar. Yang dibetulkan:
  stabilo di kalender, kategori terpilih, dan bilah anggaran hilang di mode warna paksa (Kontras Tinggi Windows); kata
  terpotong di tengah, misalnya "Transport-asi" di lembar catat pada layar 375px dan "Anggara-n" di Rencana dengan huruf
  besar; judul bagian tidak ikut membesar; dan nama Uangku di 320px tampil "u…", juga di tampilan lama. Mode privasi tidak
  perlu diubah.
  Keputusan agen, mudah diubah: di 320px, atau di HP dengan huruf besar, empat kategori di lembar catat jadi dua kolom.
  *Tes:* `run_readable` di `kerangka_browser.py`; mode warna paksa hanya teruji di browser yang mendukungnya.

- [x] **MW-381 — Panduan di tampilan baru** (M)
  Panduan jadi daftar topik yang tertutup, menurut urutan menu, sekitar 5 layar iPhone dari sekitar 58. Tekan satu topik
  untuk membacanya di tempat; tombolnya langsung membuka halaman yang dijelaskan, misalnya "Buka Utang dan cicilan".
  Ditambah lima topik untuk layar baru: Hari ini, tombol +, Transaksi, Dompet, dan Rencana. Bagian yang hanya ada di
  tampilan lama tidak tampil. Kalimat bersama tidak lagi menyebut Ringkasan, jadi berlaku di kedua tampilan.
  *Tes:* `run_guide_topics` di `kerangka_browser.py` dan `GuidePage.test.tsx`.

- [x] **MW-382 — Batang Rekap mingguan dan angka Rekap bulanan** (S)
  Batang minggu yang di bawahnya tertulis nama bulan naik 14px dari yang lain; sekarang semuanya berdiri di satu garis.
  Nominal di Rekap bulanan, termasuk per kategori, rata kanan. Kartunya dipakai kedua tampilan, jadi keduanya ikut berubah.
  *Tes:* `run_plan` di `kerangka_browser.py`.

- [x] **MW-390 — "Fitur lain" jadi halaman sendiri** (M)
  Masukan pemilik, 26 Desember 2026: kumpulan tombol "fitur lain" di Rencana beda gaya dan terasa tidak diurus. Dari tiga
  contoh, pemilik memilih yang ini. Di Rencana tinggal satu baris "Fitur lain", yang membuka halaman berisi fitur yang
  belum dipakai, dikelompokkan menurut gunanya: Biar gak boros, Buat nabung, Tagihan, gaji, dan utang, Kuliah dan
  jalan-jalan, dan Lihat lebih dalam. Barisnya sama dengan Hari ini: ikon, nama, dan satu kalimat, atau angkanya kalau
  sudah bisa dihitung. Dompet punya halaman yang sama untuk empat fiturnya. Kembali dari satu fitur membawa ke tempat
  semula di halaman ini.
  *Tes:* `run_plan`, `run_money`, dan `run_readable` di `kerangka_browser.py`, serta `PlanOthers.test.tsx`.

- [x] **MW-391 — Kulit halaman dalam di tampilan baru** (M)
  Masukan pemilik, 26 Desember 2026: yang dirapikan baru halaman depannya. Ini lapisan pertama untuk ke-47 halaman di balik
  Rencana dan Dompet: kartunya tidak lagi berkotak, judulnya tidak diulang, hurufnya naik (paling kecil 13px, isi 15 sampai
  16px), angka utamanya 36px, dan baris, isian, serta tombolnya setinggi yang di layar depan. Daftar sisa kerjanya, MW-392
  sampai MW-406, ada di `docs/tampilan-baru.md`. Tampilan lama tidak berubah.
  *Tes:* `run_plan` di `kerangka_browser.py` memeriksa tiap halaman.

- [x] **MW-392 — Halaman yang belum diisi di tampilan baru** (M)
  20 fitur yang belum diisi sekarang menampilkan ikonnya, satu kalimat pendek, dan satu tombol utama selebar layar, bukan
  paragraf kecil. Aturan nabung dan Jatuh tempo, yang tadinya buntu, punya tombol ke bagian yang harus diisi dulu.
  Kalimatnya ada di `planNeeds.ts`. Tampilan lama tidak berubah.
  *Tes:* `PartStart.test.tsx`; `run_plan` dan `run_money` di `kerangka_browser.py` memeriksa ke-20 halamannya.

- [x] **MW-393 — Penjelasan panjang dilipat di tampilan baru** (M)
  Penjelasan hitungan di 21 kartu sekarang di bawah satu baris "Cara menghitungnya", tertutup sampai ditekan. Yang tidak
  boleh terlewat tetap tampil sebagai satu kalimat, misalnya "Perkiraan kasar" dan "bukan saran keuangan". Tidak ada
  penjelasan yang dibuang. Tampilan lama tidak berubah.
  *Tes:* `HowCounted.test.tsx`; `run_plan` di `kerangka_browser.py` menolak paragraf panjang di luar lipatan.

- [x] **MW-394 — Kepala halaman dalam di tampilan baru** (S)
  Pilihan mata uang pindah ke kepala halaman, sebaris dengan tombol kembali di HP, jadi isi halaman mulai lebih tinggi.
  Di 19 halaman yang tidak mengikuti mata uang, misalnya Utang dan Kunci bulan, pilihannya tidak tampil lagi. Pilihan
  bulan jadi satu kendali. Rencana dan Transaksi memakai kepala yang sama. Tampilan lama tidak berubah.
  *Tes:* `run_plan` di `kerangka_browser.py`.

- [x] **MW-395 — Halaman Anggaran di tampilan baru** (M)
  Sisa anggaran jadi satu angka besar dengan batangnya, sama dengan angka di Rencana. Di bawahnya kategori yang ada
  batasnya, lalu yang belum. Baris yang ditekan membuka laju belanja, sub-kategori, transaksinya, dan pengaturan batas.
  Tanpa batas sama sekali, langkah pertamanya "Pasang batas". Pindahan sisa bulan lalu dan usulan dari riwayat tetap ada
  di bawah. Hitungannya tidak berubah. Tampilan lama tidak berubah.
  *Tes:* `BudgetOverview.test.tsx`; `run_budget` di `kerangka_browser.py`.

- [x] **MW-396 — Aman dibelanjakan, Tagihan rutin, dan Perkiraan saldo di tampilan baru** (M)
  Ketiganya dibuka dengan satu angka utama. Label barisnya dipendekkan dan baris yang nol tidak ditampilkan. Tagihan rutin
  jadi satu baris per tagihan dengan tanggalnya; ditekan, isinya dompet, biaya setahun, harga yang naik, dan tanda
  langganan. Hitungannya tidak berubah. Tampilan lama tidak berubah.
  *Tes:* `RecurringRows.test.tsx`; `run_bills` di `kerangka_browser.py`.

- [x] **MW-397a — Fitur yang sudah diisi satu gaya di tampilan baru** (M)
  Di 20 fitur yang sudah diisi, daftarnya tidak lagi bertitik atau berkotak, batang kemajuannya sama tinggi dan sama
  warna, tombol "Tambah" selebar layar, dan "Ubah" yang sendirian duduk di kanan namanya. Empat keterangan panjang
  dilipat. Tampilan lama tidak berubah. Angka utama di atas halamannya menyusul di MW-397b.
  *Tes:* `run_filled` di `kerangka_browser.py`.

- [x] **MW-397b — Angka utama di fitur yang sudah diisi** (M)
  Target tabungan, Utang, Dana darurat, Anggaran mingguan, Periode gajian, Tantangan 52 minggu, dan Harga dalam jam kerja
  dibuka dengan satu angka besar, dengan batangnya kalau ada batas atau target. Hitungannya tidak berubah. Tampilan lama
  tidak berubah.
  *Tes:* `run_filled` di `kerangka_browser.py`.

- [x] **MW-398a — Laporan pendek di tampilan baru** (S)
  Rasio tabungan, Tempat belanja teratas, Biaya hidup per hari, Perkiraan pemasukan, dan Inflasi pribadi dibuka dengan
  angka utamanya. Barisnya setinggi baris di halaman lain. Di Tempat belanja teratas, tanggal belanja terakhir tidak
  tampil lagi di tampilan baru supaya barisnya muat; tanggalnya tetap ada di Transaksi. Hitungannya tidak berubah.
  Tampilan lama tidak berubah.
  *Tes:* `run_bills` di `kerangka_browser.py`.

- [x] **MW-398b — Laporan bergrafik di tampilan baru** (M)
  Kalender, Rekap mingguan, dan Rekap bulanan dibuka dengan angka utamanya. Di Kalender, hari yang ditekan terbuka tepat
  di bawah kalendernya, bukan di bawah rata-rata. Di Tren, kedua pilihannya sebaris dan batang kecil di tabel dibuang
  karena grafiknya sudah di atasnya. Kebutuhan dan Laporan buatan sendiri dipadatkan. Hitungannya tidak berubah. Tampilan
  lama tidak berubah.
  *Tes:* `run_bills` di `kerangka_browser.py`.

- [x] **MW-399 — Uang masuk dan keluar di tampilan baru** (M)
  Halamannya dibuka dengan sisanya, lalu masuk dan keluar sebagai dua batang, perbandingan dengan bulan lalu dan tahun
  lalu, hitungan saldo, dan rinciannya per jenis. Kartu saldo hijau tidak tampil lagi di halaman ini karena saldo
  akhirnya ada di hitungan. Hitungannya tidak berubah. Tampilan lama tidak berubah.
  *Tes:* `run_bills` di `kerangka_browser.py`.

- [x] **MW-400 — Halaman dari Dompet di tampilan baru** (S)
  Kekayaan bersih dan Grafik saldo dibuka dengan angka utamanya, juga Kebebasan finansial dan Umur uang. Semua mata uang
  jadi baris biasa. Di Kekayaan bersih, rinciannya hanya tampil kalau isinya lebih dari saldo dompet, dan pilihan mata
  uangnya tidak tampil karena halamannya menampilkan semua. Hitungannya tidak berubah. Tampilan lama tidak berubah.
  *Tes:* `run_filled` di `kerangka_browser.py`, juga angka 18 huruf di layar 320px.

- [x] **MW-401 — Formulir di dalam fitur di tampilan baru** (S)
  Jarak antar isian dilegakan, tombol simpannya selebar formulir, "Batal" di bawahnya, dan penjelasan panjang di atas
  tombol dilipat di bawah "Yang perlu kamu tahu". Isiannya sendiri tidak berubah. Tampilan lama tidak berubah.
  *Tes:* `run_forms` di `kerangka_browser.py`.

- [x] **MW-402 — Formulir transaksi di tampilan baru** (M)
  Nominal pindah ke atas dengan angka besar, jenisnya tiga kata biasa (Keluar, Masuk, Pindah), kategori yang sering
  dipakai jadi tombol bergambar, dan tombol simpannya selebar layar. Perpindahan dana, Cek saldo, template, dan lokasi ada
  di "Lainnya". Isian, pemeriksaan, dan yang disimpan tidak berubah. Tampilan lama tidak berubah.
  *Tes:* `run_entry_form` di `kerangka_browser.py`.

- [x] **MW-403 — Rincian transaksi, pecah struk, dan atur dompet di tampilan baru** (M)
  Rincian transaksi dibuka dengan nominal besar, lalu fakta yang belum disebut, lalu tindakannya sebagai baris; data bank
  dilipat. Pecah struk memimpin dengan sisa yang belum dibagi dan batangnya. Atur dompet menaruh isian yang terkunci dan
  arsip di "Lainnya". Yang disimpan tidak berubah. Tampilan lama tidak berubah.
  *Tes:* `run_entry_sheets` di `kerangka_browser.py`.

- [x] **MW-404a — Kelola kategori di tampilan baru** (M)
  Daftarnya langsung tampil: kategori dengan ikonnya, batas anggaran sebagai baris, dan aturan sebagai baris yang bisa
  dibuka. Penjelasan, paket siap pakai, dan formulir aturan baru dilipat. Yang disimpan tidak berubah. Tampilan lama
  tidak berubah.
  *Tes:* `run_category_manager` di `kerangka_browser.py`.

- [x] **MW-404b — Dialog lain di tampilan baru** (M)
  Semua dialog punya dasar yang sama: kepala tanpa garis, isian lega, dan tombol utama selebar dialognya. Kelola mata uang
  jadi daftar pendek dengan tiga tombol ikon, penjelasannya dilipat. Isi kategori otomatis dan Cek kerapian data ikut
  dirapikan. Tampilan lama tidak berubah.
  *Tes:* `run_dialogs` di `kerangka_browser.py`.

- [x] **MW-405a — Halaman impor mutasi di tampilan baru** (S)
  Isinya tinggal tiga langkah: bank, dompet, file. Tombol pilih file besar dan langsung terlihat di HP. Cara kerjanya
  dilipat, dan tombol yang tidak berhubungan dengan impor hilang dari kepalanya. Yang disimpan tidak berubah. Tampilan
  lama tidak berubah.
  *Tes:* `run_import` di `kerangka_browser.py`.

- [x] **MW-405b — Hasil bacaan impor di tampilan baru** (M)
  Yang paling besar adalah jumlah transaksi yang siap disimpan. Tiap mutasi jadi satu baris: ikon, nama, tanggal, kategori,
  dan nominal; jenis dan kategorinya diubah dengan membuka barisnya. Baris yang butuh keputusan terbuka sendiri. Selisih
  saldo tetap tampil satu baris, rinciannya dilipat. Yang dibaca dan disimpan tidak berubah. Tampilan lama tidak berubah.
  *Tes:* `run_import` di `kerangka_browser.py`.

- [x] **MW-405c — Antrean "Perlu dirapikan" di tampilan baru** (M)
  Judulnya sendiri, sisa catatan jadi angka besar, dan satu tombol lebar untuk mengisi kategori otomatis. Tiap catatan satu
  baris dengan yang masih kurang saja: cek jenis, pilih kategori, atau keduanya. "Periksa kelengkapan mutasi" di halaman
  impor ikut jadi baris biasa. Yang disimpan tidak berubah. Tampilan lama tidak berubah.
  *Tes:* `run_review` di `kerangka_browser.py`.

- [x] **MW-406 — Menu akun, cadangan, dan profil di tampilan baru** (M)
  Menu akun jadi satu lembar: nama, tombol besar "Cadangkan semuanya", lalu tempat lain sebagai baris. Cadangan yang jarang
  dipakai, bahasa, ukuran huruf, dan pilihan tampilan dilipat. Penjelasan privasi dibuka per bagian. Pengingat cadangan
  jadi lebih pendek, tombolnya sebaris. Isi dan cara mencadangkan tidak berubah. Tampilan lama tidak berubah, kecuali
  menunya menutup sesudah tampilannya diganti.
  *Tes:* `run_account` di `kerangka_browser.py`.
