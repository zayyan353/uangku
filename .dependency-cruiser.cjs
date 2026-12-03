const testFiles = '(^|/)(__tests__|testing|tests)/|\\.(test|spec)\\.[cm]?[jt]sx?$';

// Pengecualian lama (MW-156b): `npm run arsitektur` mengabaikan pelanggaran yang tercatat di
// .dependency-cruiser-known-violations.json. Isinya 19 siklus impor di src/lib (modul kategori dan
// pemetaan bank, finance/transferPostings, persistence/metadataClaims/fullRestoreStorage) yang sudah
// ada sebelum pemeriksaan ini menjadi gerbang CI (MW-156a). Memutusnya berarti memindah kode
// kategorisasi dan penyimpanan, jadi dikerjakan di MW tersendiri, bukan di gerbang ini. Pelanggaran
// baru, termasuk siklus lama yang bertambah anggota, tetap menggagalkan CI. Setelah sebuah siklus
// diputus, `npm run arsitektur:susutkan` menghapusnya dari daftar; perintah itu tidak pernah menambah.
// Untuk melihat semua pelanggaran: npx depcruise --config .dependency-cruiser.cjs src

module.exports = {
  forbidden: [
    {
      name: 'tanpa-siklus',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'lib-tidak-memakai-ui',
      severity: 'error',
      from: { path: '^src/lib/' },
      to: { path: '^src/(components|hooks)/|(^|/)node_modules/(react|react-dom)(/|$)' },
    },
    {
      name: 'produksi-tidak-memakai-tes',
      severity: 'error',
      from: { path: '^src/', pathNot: testFiles },
      to: { path: testFiles },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
  },
};
