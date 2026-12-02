// Membuat docs/PETA_KODE.md: peta hubungan impor per folder (bukan per berkas).
//
//   npm run peta-kode              menulis ulang docs/PETA_KODE.md
//   npm run peta-kode -- --periksa hanya membandingkan; keluar 1 bila peta usang
//
// Datanya dari dependency-cruiser dengan konfigurasi yang sama dengan
// `npm run arsitektur`. Skrip ini hanya membaca kode sumber dan menulis satu
// berkas dokumen; tidak menyentuh data aplikasi.

import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Sama dengan `testFiles` di .dependency-cruiser.cjs.
const BERKAS_TES = /(^|\/)(__tests__|testing|tests)\/|\.(test|spec)\.[cm]?[jt]sx?$/;
const AKAR = 'src';
const LIB = /^src\/lib(\/|$)/;
const UI = /^src\/(components|hooks)(\/|$)/;

const urut = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const diSrc = (berkas) => berkas.startsWith(`${AKAR}/`);
const folderDari = (berkas) => berkas.slice(0, berkas.lastIndexOf('/'));
const idSimpul = (folder) => folder.replace(/[^A-Za-z0-9]/g, '_');

function namaPaket(modul) {
  const bagian = modul.split('/');
  return modul.startsWith('@') ? bagian.slice(0, 2).join('/') : bagian[0];
}

/**
 * Meringkas keluaran JSON dependency-cruiser menjadi angka per folder.
 * Hanya kode produksi di `src/` yang membentuk panah dan daftar paket;
 * berkas tes cuma dihitung jumlahnya.
 */
export function ringkasPerFolder(hasil) {
  const folder = new Map();
  const catat = (nama) => {
    if (!folder.has(nama)) folder.set(nama, { nama, berkas: 0, tes: 0, imporDalam: 0 });
    return folder.get(nama);
  };
  const panah = new Map();
  const paket = new Map();

  for (const modul of hasil.modules) {
    if (!diSrc(modul.source)) continue;
    const asal = catat(folderDari(modul.source));
    if (BERKAS_TES.test(modul.source)) {
      asal.tes += 1;
      continue;
    }
    asal.berkas += 1;

    const sudah = new Set();
    for (const dep of modul.dependencies ?? []) {
      if ((dep.dependencyTypes ?? []).includes('npm')) {
        if (!paket.has(asal.nama)) paket.set(asal.nama, new Set());
        paket.get(asal.nama).add(namaPaket(dep.module));
        continue;
      }
      const tujuan = dep.resolved;
      if (!diSrc(tujuan) || BERKAS_TES.test(tujuan) || tujuan === modul.source || sudah.has(tujuan)) continue;
      sudah.add(tujuan);
      const ke = folderDari(tujuan);
      if (ke === asal.nama) {
        asal.imporDalam += 1;
        continue;
      }
      const kunci = `${asal.nama}\n${ke}`;
      if (!panah.has(kunci)) panah.set(kunci, { dari: asal.nama, ke, jumlah: 0 });
      panah.get(kunci).jumlah += 1;
    }
  }

  return {
    folder: [...folder.values()].sort((a, b) => urut(a.nama, b.nama)),
    panah: [...panah.values()].sort((a, b) => urut(a.dari, b.dari) || urut(a.ke, b.ke)),
    paket: [...paket.entries()]
      .map(([nama, isi]) => ({ folder: nama, paket: [...isi].sort(urut) }))
      .sort((a, b) => urut(a.folder, b.folder)),
  };
}

/** Isi docs/PETA_KODE.md. Tanpa tanggal atau commit, supaya bisa dibandingkan. */
export function buatPetaKode(hasil) {
  const { folder, panah, paket } = ringkasPerFolder(hasil);
  const melanggar = (p) => LIB.test(p.dari) && UI.test(p.ke);
  const jumlahLanggar = panah.filter(melanggar).reduce((n, p) => n + p.jumlah, 0);

  const baris = [
    '# Uangku — Peta kode',
    '',
    'Berkas ini dibuat oleh skrip. Jangan disunting dengan tangan; buat ulang dengan:',
    '',
    '```',
    'npm run peta-kode',
    '```',
    '',
    '`npm run peta-kode -- --periksa` hanya membandingkan dan gagal bila peta ini',
    'sudah tidak cocok dengan kode.',
    '',
    '## Peta folder',
    '',
    'Satu kotak adalah satu folder. Panah A → B berarti ada berkas di A yang',
    'mengimpor berkas di B; angkanya jumlah pasangan berkas (impor tipe ikut',
    'dihitung). Berkas tes dan folder `testing` tidak digambar.',
    '',
    '```mermaid',
    'flowchart TD',
  ];
  for (const f of folder) {
    if (f.berkas > 0) baris.push(`  ${idSimpul(f.nama)}["${f.nama}<br/>${f.berkas} berkas"]`);
  }
  for (const p of panah) {
    baris.push(
      melanggar(p)
        ? `  ${idSimpul(p.dari)} -.->|${p.jumlah} melanggar| ${idSimpul(p.ke)}`
        : `  ${idSimpul(p.dari)} -->|${p.jumlah}| ${idSimpul(p.ke)}`,
    );
  }
  baris.push('```', '');

  baris.push(
    jumlahLanggar > 0
      ? `**Ada ${jumlahLanggar} impor dari \`src/lib\` ke \`src/components\` atau \`src/hooks\`** (panah putus-putus). Aturannya: \`src/lib\` tidak boleh bergantung pada tampilan.`
      : 'Tidak ada panah dari `src/lib` ke `src/components` atau `src/hooks`: logika di `src/lib` tidak bergantung pada tampilan.',
    'Pemeriksaan aturan yang sebenarnya (termasuk impor melingkar antar-berkas)',
    'ada di `npm run arsitektur`; peta ini hanya gambaran.',
    '',
    '## Isi tiap folder',
    '',
    '| Folder | Berkas kode | Berkas tes | Impor di dalam folder |',
    '|---|---:|---:|---:|',
    ...folder.map((f) => `| \`${f.nama}\` | ${f.berkas} | ${f.tes} | ${f.imporDalam} |`),
    '',
    '## Paket luar yang dipakai kode produksi',
    '',
  );
  if (paket.length === 0) {
    baris.push('Tidak ada.');
  } else {
    baris.push(
      '| Folder | Paket |',
      '|---|---|',
      ...paket.map((p) => `| \`${p.folder}\` | ${p.paket.map((n) => `\`${n}\``).join(', ')} |`),
    );
  }
  return `${baris.join('\n')}\n`;
}

function jalankanDepcruise(akarRepo) {
  const bin = resolve(akarRepo, 'node_modules/dependency-cruiser/bin/dependency-cruiser.mjs');
  const proses = spawnSync(
    process.execPath,
    [bin, '--config', '.dependency-cruiser.cjs', '--output-type', 'json', AKAR],
    { cwd: akarRepo, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 },
  );
  try {
    return JSON.parse(proses.stdout);
  } catch {
    throw new Error(`dependency-cruiser tidak menghasilkan JSON (status ${proses.status}).\n${proses.stderr ?? ''}`);
  }
}

function utama() {
  const akarRepo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const tujuan = resolve(akarRepo, 'docs/PETA_KODE.md');
  const peta = buatPetaKode(jalankanDepcruise(akarRepo));

  if (process.argv.includes('--periksa')) {
    let lama = '';
    try {
      lama = readFileSync(tujuan, 'utf8').replace(/\r\n/g, '\n');
    } catch {
      // Belum ada: dianggap usang.
    }
    if (lama !== peta) {
      console.error('docs/PETA_KODE.md tidak cocok dengan kode. Jalankan: npm run peta-kode');
      process.exit(1);
    }
    console.log('docs/PETA_KODE.md cocok dengan kode.');
    return;
  }
  writeFileSync(tujuan, peta);
  console.log('docs/PETA_KODE.md ditulis ulang.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) utama();
