// Menyusun laporan job "Bandingkan tampilan" (visual.yml, MW-155c). Laporan saja: skrip ini selalu keluar 0,
// apa pun hasilnya, supaya perbedaan piksel tidak menahan pull request.
//
// Masukan: satu folder berisi
// - status-acuan     kode keluar tests/visual_browser.py saat memotret build `main`
// - status-kandidat  kode keluar skrip yang sama saat memotret build pull request dan membandingkan
// - hasil.json       keluaran JSON skrip itu untuk kandidat (bisa hilang atau rusak bila skrip gagal)
// Keluaran: ringkasan Markdown ditambahkan ke $GITHUB_STEP_SUMMARY (bila ada) dan satu anotasi
// `::notice::` atau `::warning::` di stdout.
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

function bacaStatus(path) {
  try {
    const teks = readFileSync(path, 'utf8').trim();
    return /^\d+$/.test(teks) ? Number(teks) : null;
  } catch {
    return null;
  }
}

export function bacaHasil(folder) {
  let hasil = null;
  try {
    hasil = JSON.parse(readFileSync(join(folder, 'hasil.json'), 'utf8'));
  } catch {
    hasil = null;
  }
  return {
    hasil,
    statusAcuan: bacaStatus(join(folder, 'status-acuan')),
    statusKandidat: bacaStatus(join(folder, 'status-kandidat')),
  };
}

const CATATAN = '_Laporan saja: hasil ini tidak menahan pull request. Untuk MW fondasi CSS (aturan D6) ' +
  'jumlah piksel beda harus 0. Gambar acuan, kandidat, dan gambar beda (`*.diff.png`) ada di artefak ' +
  '`perbandingan-tampilan`._';

export function susunLaporan({ hasil, statusAcuan, statusKandidat }) {
  const judul = '## Perbandingan tampilan main dan pull request (Chromium)';
  if (statusAcuan !== 0) {
    const pesan = 'Tangkapan layar main tidak tersedia (build atau pemotretan gagal), jadi tidak ada pembanding. Lihat log langkah "Potret dan bandingkan".';
    return { anotasi: { jenis: 'warning', pesan }, ringkasan: `${judul}\n\n${pesan}\n\n${CATATAN}\n` };
  }
  const gambar = hasil && typeof hasil.changed_pixels === 'object' && hasil.changed_pixels
    ? Object.entries(hasil.changed_pixels) : [];
  const sah = gambar.length > 0 && gambar.every(([, jumlah]) => Number.isInteger(jumlah) && jumlah >= 0);
  if (!(statusKandidat === 0 || statusKandidat === 1) || !sah) {
    const pesan = 'Tangkapan layar pull request gagal diambil atau dibandingkan. Lihat log langkah "Potret dan bandingkan".';
    return { anotasi: { jenis: 'warning', pesan }, ringkasan: `${judul}\n\n${pesan}\n\n${CATATAN}\n` };
  }
  const urut = [...gambar].sort(([a, x], [b, y]) => y - x || a.localeCompare(b));
  const berubah = urut.filter(([, jumlah]) => jumlah > 0).length;
  const baris = urut.map(([nama, jumlah]) => `| \`${nama}\` | ${jumlah} |`).join('\n');
  const anotasi = berubah
    ? { jenis: 'warning', pesan: `Tampilan berubah: ${berubah} dari ${gambar.length} tangkapan layar berbeda dari main.` }
    : { jenis: 'notice', pesan: `Tampilan sama dengan main: ${gambar.length}/${gambar.length} tangkapan layar 0 piksel beda.` };
  const ringkasan = `${judul}\n\n${anotasi.pesan}\n\n| Tangkapan layar | Piksel beda |\n| --- | ---: |\n${baris}\n\n` +
    `Build PR (sha256 index.html): \`${String(hasil.dist_sha256 ?? '-')}\`\n\n${CATATAN}\n`;
  return { anotasi, ringkasan };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { anotasi, ringkasan } = susunLaporan(bacaHasil(process.argv[2] ?? '.'));
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, ringkasan);
  process.stdout.write(`${ringkasan}\n::${anotasi.jenis}::${anotasi.pesan}\n`);
}
