# Uangku — Peta kode

Berkas ini dibuat oleh skrip. Jangan disunting dengan tangan; buat ulang dengan:

```
npm run peta-kode
```

`npm run peta-kode -- --periksa` hanya membandingkan dan gagal bila peta ini
sudah tidak cocok dengan kode.

## Peta folder

Satu kotak adalah satu folder. Panah A → B berarti ada berkas di A yang
mengimpor berkas di B; angkanya jumlah pasangan berkas (impor tipe ikut
dihitung). Berkas tes dan folder `testing` tidak digambar.

```mermaid
flowchart TD
  src["src<br/>4 berkas"]
  src_components["src/components<br/>39 berkas"]
  src_hooks["src/hooks<br/>13 berkas"]
  src_lib["src/lib<br/>101 berkas"]
  src -->|32| src_components
  src -->|8| src_hooks
  src -->|46| src_lib
  src_components -->|13| src_hooks
  src_components -->|163| src_lib
  src_hooks -->|1| src_components
  src_hooks -->|33| src_lib
```

Tidak ada panah dari `src/lib` ke `src/components` atau `src/hooks`: logika di `src/lib` tidak bergantung pada tampilan.
Pemeriksaan aturan yang sebenarnya (termasuk impor melingkar antar-berkas)
ada di `npm run arsitektur`; peta ini hanya gambaran.

## Isi tiap folder

| Folder | Berkas kode | Berkas tes | Impor di dalam folder |
|---|---:|---:|---:|
| `src` | 4 | 1 | 2 |
| `src/components` | 39 | 8 | 64 |
| `src/hooks` | 13 | 1 | 2 |
| `src/lib` | 101 | 116 | 284 |
| `src/lib/testing` | 0 | 2 | 0 |

## Paket luar yang dipakai kode produksi

| Folder | Paket |
|---|---|
| `src` | `lucide-react`, `react`, `react-dom` |
| `src/components` | `lucide-react`, `react` |
| `src/hooks` | `react` |
| `src/lib` | `fast-xml-parser`, `fflate` |
