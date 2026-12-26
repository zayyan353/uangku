import type { ReactNode } from 'react';
import Modal from './Modal';
import More from './More';
import { useNewLook } from '../hooks/useNewLook';
import { persistenceLabel, type PersistenceStatus } from '../lib/storagePersistence';
import { autoBackupLabel, type AutoBackupState } from '../lib/autoBackupFile';
import { storageUsageText, STORAGE_WARNING_PERCENT, type StorageUsage } from '../lib/storageUsage';
/** MW-100d: what the privacy window needs to show and steer the automatic backup file. Absent where the browser cannot offer it. */
export interface AutoBackupPanel {
  state: AutoBackupState;
  /** False while there are no stored records of the user's own to write. */
  eligible: boolean;
  onChoose: () => void;
  onAllow: () => void;
  onRetry: () => void;
  onStop: () => void;
}
function AutoBackupSection({ panel }: { panel: AutoBackupPanel }) {
  const { state } = panel, text = autoBackupLabel(state), off = state.status === 'off';
  return <div data-testid="auto-backup" data-status={state.status}>
    <h3>Cadangan otomatis ke file</h3>
    <p><strong>Cadangan otomatis: {text.answer}.</strong> <span data-testid="auto-backup-detail">{text.detail}</span></p>
    <p>Hanya di Chrome atau Edge di komputer. File itu selalu berisi keadaan terakhir saja dan bisa dibaca siapa pun yang memegangnya. Kegagalan menulis file tidak membatalkan simpanan di browser. Pengingat cadangan tetap muncul: sesekali tetap pilih <strong>Cadangkan semuanya</strong> untuk salinan di tempat lain.</p>
    <p>Di jendela simpan, pakai nama file baru. File lama dengan nama yang sama akan ditimpa.{off && !panel.eligible && <> Tersedia setelah catatanmu sendiri tersimpan di browser ini.</>}</p>
    <p className="auto-backup-actions">
      {state.status === 'needs-permission' && <button type="button" className="button primary small" onClick={panel.onAllow}>Izinkan menulis ke file</button>}
      {state.status === 'failed' && <button type="button" className="button primary small" onClick={panel.onRetry}>Coba tulis lagi</button>}
      <button type="button" className="button secondary small" disabled={!panel.eligible} onClick={panel.onChoose}>{off ? 'Pilih file cadangan otomatis' : 'Ganti file'}</button>
      {!off && <button type="button" className="button secondary small" onClick={panel.onStop}>Hentikan cadangan otomatis</button>}
    </p>
  </div>;
}
/** MW-406: one part of the notice; in the new look it opens under its own line. */
function Part({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) {
  return useNewLook() ? <More label={title} open={open}>{children}</More> : <><h3>{title}</h3>{children}</>;
}

/** Plain-language boundary disclosure. This component performs no storage writes itself; the automatic backup buttons call back to the app. */
export function PrivacyNotice({ onClose, persistence = 'not-requested', usage = null, autoBackup = null }: { onClose: () => void; persistence?: PersistenceStatus; usage?: StorageUsage | null; autoBackup?: AutoBackupPanel | null }) {
  const persistenceText = persistenceLabel(persistence);
  return <Modal title="Privasi dan cadangan" subtitle="Pahami tempat catatanmu disimpan" onClose={onClose}>
    <div className="modal-body privacy-notice">
      <p>Nyalakan mode privasi sebelum meninggalkan Uangku di sebuah tab, karena tab yang tersimpan di riwayat bisa sempat menampilkan layar lamanya saat kamu menekan Kembali.</p>
      <Part title="Di mana catatanmu disimpan" open>
      <p>Hanya di browser ini, di perangkat ini. Uangku tidak memerlukan akun. Saat kamu kembali ke jendela Uangku, browser memeriksa versi terbaru di alamat situs yang sama. Permintaan itu tidak menyertakan isi catatan, file, pengaturan, atau cookie. Browser atau profil lain, juga alamat situs lain, punya catatannya sendiri.</p>
      <p data-testid="offline-help">Di situs terbitnya (alamat https), setelah pernah dibuka dengan internet, Uangku bisa dibuka lagi tanpa internet: browser menyimpan salinan halaman aplikasi, bukan catatanmu, dan memakainya hanya saat jaringan tidak terjangkau, jadi yang terbuka adalah versi terakhir yang pernah dimuat di perangkat ini.</p>
      <p data-testid="storage-persistence" data-status={persistence}><strong>Dilindungi dari hapus otomatis: {persistenceText.answer}.</strong> {persistenceText.detail}</p>
      {usage && <p data-testid="storage-usage" data-level={usage.level}><strong>Ruang penyimpanan: {usage.percent}% terpakai.</strong><meter className="storage-meter" aria-label="Ruang penyimpanan terpakai" min={0} max={usage.quotaChars} low={usage.quotaChars * STORAGE_WARNING_PERCENT / 100} high={usage.quotaChars * 0.9} optimum={0} value={Math.min(usage.usedChars, usage.quotaChars)} /> {storageUsageText(usage)}, dihitung dari semua yang tersimpan di alamat situs ini. Bila penuh, simpan atau impor berikutnya ditolak dan catatan yang sudah tersimpan tetap utuh. Batas ini berlaku di Chrome dan Edge; batas browser lain belum diukur dan bisa lebih kecil.</p>}
      </Part>
      <Part title="Supaya tidak hilang">
      <p>Menghapus data situs di browser ikut menghapus catatan. Safari dapat menghapus catatan setelah 7 hari penggunaan Safari tanpa interaksi dengan Uangku. Pilih <strong>Cadangkan semuanya</strong> secara berkala dan simpan filenya di tempat pribadi. File cadangan berisi transaksi dan data mutasi bank dalam bentuk yang bisa dibaca siapa pun yang memegangnya; jangan dibagikan atau diunggah ke tempat umum. Untuk file yang terkunci, pilih <strong>Cadangkan dengan frasa sandi</strong> di menu akun; frasa sandi yang terlupa tidak bisa dipulihkan.</p>
      {autoBackup && <AutoBackupSection panel={autoBackup} />}
      </Part>
      <Part title="Pindah perangkat atau browser">
      <p>Di tempat lama pilih Cadangkan semuanya. Di tempat baru pilih Pulihkan cadangan, periksa jumlah dompet, transaksi, kategori, dan aturan, lalu pilih Pulihkan semuanya.</p>
      </Part>
      <Part title="Tambah ke Layar Utama">
      <p data-testid="home-screen-help">Di iPhone: Safari → Bagikan → Tambah ke Layar Utama. Di Android: Chrome → menu ⋮ → Instal aplikasi. <strong>Di iPhone, aplikasi dari Layar Utama punya penyimpanan terpisah dari Safari</strong>, jadi catatan di Safari tidak ikut pindah dan aplikasinya akan tampak kosong; datamu tidak hilang. Pindahkan dengan: Cadangkan semuanya di Safari → buka Uangku dari Layar Utama → Pulihkan cadangan → Pulihkan semuanya. Setelah itu, catat di satu tempat saja supaya catatan tidak terpecah.</p>
      </Part>
      <details className="privacy-technical"><summary>Detail teknis</summary>
        <p><strong>Catatan lokal mengikuti origin dan profil browser.</strong> Origin adalah gabungan protokol, nama host, dan port. Path berbeda pada origin yang sama berbagi penyimpanan; misalnya dua halaman di zayyan353.github.io tidak otomatis terpisah.</p>
        <p>Gunakan profil browser dan situs yang kamu percayai. Script lain pada origin yang sama dapat mengakses penyimpanan yang sama. Aplikasi ini tidak menyediakan pemisahan dengan akun atau enkripsi data lokal.</p>
        <p>Jika beberapa project pada origin yang sama memiliki pengelola atau script yang tidak kamu percayai bersama, gunakan origin tersendiri. Perpindahan origin belum dilakukan oleh aplikasi ini.</p>
      </details>
    </div>
    <div className="modal-footer"><button className="button secondary" onClick={onClose}>Tutup penjelasan privasi</button></div>
  </Modal>;
}
