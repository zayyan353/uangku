# uangku-mcp — tanya Claude soal data Uangku

Server MCP kecil yang membuat Claude Desktop bisa menjawab pertanyaan seperti
"bulan ini paling banyak keluar untuk apa?" dari **file cadangan** Uangku.

- Yang dibaca: file `uangku-lengkap-TTTT-BB-HH-JJmm.json` **terbaru** di satu
  folder yang kamu tentukan. Yang terbaru dipilih dari tanggal dan jam di nama
  file.
- **Hanya membaca.** Tidak ada alat untuk menambah, mengubah, atau menghapus.
  File cadangan tidak pernah ditulis, dan data di browser tidak tersentuh sama
  sekali: server ini tidak tahu apa-apa soal browsermu.
- Angkanya berlaku **sampai waktu cadangan dibuat**. Transaksi yang dicatat
  sesudah itu baru terlihat setelah kamu membuat cadangan lengkap lagi dan
  menyimpannya di folder yang sama. Server tidak perlu dinyalakan ulang.
- File dibaca dengan pemeriksa yang sama dengan tombol **Pulihkan** di aplikasi
  (`parseRestoreFile`), dan angkanya dihitung dengan kode yang sama dengan
  halaman Ringkasan.

Paket ini terpisah dari aplikasi: punya `package.json`, `tsconfig.json`, dan tes
sendiri, dan tidak ikut `npm test` maupun `npm run build` di akar repo.

## Apa yang terkirim ke Claude

Server ini sendiri tidak membuka koneksi internet. Tetapi **jawaban setiap alat
dikirim ke Claude** (server Anthropic) saat kamu bertanya, karena begitulah
Claude bisa membacanya. Yang terkirim adalah hasil alat yang dipanggil untuk
pertanyaan itu, bukan seluruh file cadangan:

- nama dompet, saldo, total pemasukan dan pengeluaran, nama kategori, anggaran;
- untuk `cari_transaksi`: tanggal, nominal, kategori, **catatan**, dan
  **deskripsi dari mutasi bank**. Dua yang terakhir bisa memuat nama orang atau
  nomor rekening bila memang tertulis di sana. Server tidak menyamarkannya.

Kalau ada hal yang tidak ingin kamu kirim, jangan pasang server ini, atau
cabut lagi dari `claude_desktop_config.json`.

## Alat

| Alat | Isi jawaban |
| --- | --- |
| `ringkasan_bulan` | Satu bulan per mata uang: pemasukan, pengeluaran per kategori, selisih, status anggaran, saldo awal dan akhir, jumlah transaksi yang masih perlu dicek. |
| `cari_transaksi` | Transaksi yang cocok dengan teks, bulan, rentang tanggal, jenis, dompet, atau kategori. Paling banyak 100 baris per panggilan. |
| `total_kategori` | Pengeluaran per kategori dan per bulan, bawaan 6 bulan terakhir, paling panjang 24 bulan. |
| `daftar_dompet` | Rekening bank dan e-wallet dengan saldo tercatat sampai hari ini dan total per mata uang. |

Mata uang yang berbeda tidak pernah dijumlahkan. Dompet tunai lama tidak
ditampilkan, sama seperti di aplikasi.

## Memasang (Windows)

Butuh Node.js 22.12 atau lebih baru (`node --version`).

1. Siapkan satu folder khusus untuk cadangan, misalnya
   `C:\Users\NAMA\Documents\Cadangan Uangku`. Di Uangku, buat **cadangan
   lengkap**, lalu pindahkan filenya ke folder itu. Jangan taruh folder ini di
   dalam folder kode Uangku.
2. Buka PowerShell di folder kode Uangku, lalu jalankan:

   ```powershell
   npm ci
   cd tools\uangku-mcp
   npm ci
   ```

   `npm ci` yang kedua sekaligus membuat `dist\server.js`. Untuk membuatnya
   ulang (misalnya sesudah `git pull`): `npm run build`.
3. Buka `%APPDATA%\Claude\claude_desktop_config.json` (di Claude Desktop:
   Settings → Developer → Edit Config) dan tambahkan `uangku` ke `mcpServers`.
   Ganti kedua jalur dengan punyamu; di JSON, setiap `\` ditulis `\\`:

   ```json
   {
     "mcpServers": {
       "uangku": {
         "command": "node",
         "args": ["C:\\Users\\NAMA\\claude-projects\\uangku\\tools\\uangku-mcp\\dist\\server.js"],
         "env": {
           "UANGKU_BACKUP_DIR": "C:\\Users\\NAMA\\Documents\\Cadangan Uangku"
         }
       }
     }
   }
   ```

4. Tutup Claude Desktop sepenuhnya (klik kanan ikon di pojok kanan bawah →
   Quit), lalu buka lagi. Coba tanya: "Pakai Uangku: berapa saldo tiap dompet?"

## Kalau ada masalah

Pesan di bawah ini muncul sebagai jawaban alat, jadi Claude akan
menyampaikannya.

| Pesan | Artinya |
| --- | --- |
| Folder cadangan belum diatur | `UANGKU_BACKUP_DIR` belum ada di bagian `env`. |
| Folder cadangan tidak bisa dibuka | Jalurnya salah ketik atau foldernya sudah dipindah. |
| Belum ada file uangku-lengkap-….json | Folder ada, tetapi belum berisi cadangan lengkap. Cadangan buku saja (`uangku-cadangan-…`) tidak dipakai. |
| Dibuat oleh Uangku versi lebih baru | Perbarui kode (`git pull`), lalu `npm run build` di folder ini. |
| Bukan cadangan Uangku yang bisa dibaca | Filenya rusak atau bukan dari Uangku. File tidak diubah. |

## Untuk pengembang

```powershell
npm run typecheck   # tsc untuk paket ini
npm test            # Vitest, tes/*.tes.ts, cadangan sintetis saja
npm run build       # dist/server.js (esbuild)
```

Tesnya berakhiran `.tes.ts`, bukan `.test.ts`, supaya tidak terambil
`npm test` di akar repo yang tidak memasang dependency paket ini. Tes terakhir
di `tes/server.tes.ts` membuat bundelnya dan menjalankannya sebagai proses
tersendiri lewat stdio.

Pembaca cadangan dan semua hitungan diimpor dari `src/lib` aplikasi, jadi
perubahan format cadangan di sana ikut terbawa saat paket ini dibuat ulang.
Karena itu `npm ci` di akar repo perlu dijalankan lebih dulu.
