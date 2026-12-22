/**
 * Features that keep the owner's own records apart from the ledger, in the order their cards stand on Ringkasan.
 * In sample mode each of them could only say it opens with the owner's own data, so they are named once here.
 */
export const OWN_DATA_FEATURES = [
  'Kekayaan bersih', 'Portofolio', 'Harga per pakai', 'Saldo minimum per dompet', 'Periode gajian', 'Refleksi bulanan',
  'Target hemat', 'Anggaran mingguan', 'Hari tanpa jajan', 'Utang dan cicilan', 'Patungan dengan teman',
  'Target tabungan', 'Aturan nabung kecil', 'Tantangan 52 minggu', 'Upah per jam', 'Tagihan kartu kredit',
  'Jatuh tempo ke kalender', 'Acara dan trip', 'Batas per tempat belanja', 'Dana darurat', 'Inflasi pribadi',
] as const;

/**
 * MW-261: in sample mode, one compact card lists what opens with the owner's own data, in place of about twenty
 * cards that each said only that. Nothing here reads or writes data.
 */
export default function OwnDataFeaturesCard() {
  return <section className="panel own-data-card" aria-labelledby="own-data-title" data-testid="own-data-features">
    <h2 className="stat-label" id="own-data-title">Terbuka setelah memakai data sendiri</h2>
    <p className="stat-foot">Fitur ini menyimpan catatanmu sendiri, jadi di data contoh belum bisa dicoba.</p>
    <ul className="own-data-list">{OWN_DATA_FEATURES.map(name => <li key={name}>{name}</li>)}</ul>
  </section>;
}
