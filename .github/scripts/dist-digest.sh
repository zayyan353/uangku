#!/usr/bin/env bash
# Sidik jari satu folder build: SHA-256 atas daftar "hash  ./nama-file" semua file di dalamnya,
# diurutkan menurut nama. Dipakai tiga kali dengan cara hitung yang sama:
#   - job "Tes dan build" mencatatnya tepat sesudah `npm run build`;
#   - tiap job tes browser mencocokkan artefak yang diunduhnya sebelum menguji;
#   - job "Siapkan situs" mencocokkannya sekali lagi sebelum menerbitkan.
#
# Pemakaian:
#   dist-digest.sh <folder>             mencetak sidik jari
#   dist-digest.sh <folder> <harapan>   keluar 1 bila sidik jari berbeda dari <harapan>
set -euo pipefail

dir="${1:?folder build belum disebut}"
if [ ! -s "$dir/index.html" ]; then
  echo "::error::$dir/index.html tidak ada atau kosong; ini bukan build Uangku." >&2
  exit 1
fi

digest="$(cd "$dir" && find . -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum | sha256sum | cut -d' ' -f1)"

if [ "$#" -ge 2 ]; then
  if ! printf '%s' "$2" | grep -Eq '^[0-9a-f]{64}$'; then
    echo "::error::Sidik jari build yang diuji tidak tersedia (diterima: '$2')." >&2
    exit 1
  fi
  if [ "$digest" != "$2" ]; then
    echo "::error::Isi $dir ($digest) berbeda dari build yang diuji ($2)." >&2
    exit 1
  fi
  echo "Isi $dir cocok dengan build yang diuji: $digest ($(find "$dir" -type f | wc -l) file)."
else
  echo "$digest"
fi
