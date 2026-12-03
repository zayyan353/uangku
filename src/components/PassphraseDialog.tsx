import { useState } from 'react';
import { Modal } from './Modal';
import { PASSPHRASE_MAX_LENGTH, PASSPHRASE_MIN_LENGTH, passphraseProblem } from '../lib/backupPassphrase';

/**
 * MW-108: asks for the passphrase of a backup. `create` sets one (typed twice) for a new backup file; `open` asks for
 * the passphrase of a chosen file. The passphrase lives only in this dialog's state and is never stored.
 */
export function PassphraseDialog({ mode, fileName, busy, error, onSubmit, onClose }: {
  mode: 'create' | 'open';
  fileName?: string;
  busy: boolean;
  /** Refusal of the last attempt, shown under the field; the dialog stays open for another try. */
  error: string | null;
  onSubmit: (passphrase: string) => void;
  onClose: () => void;
}) {
  const [passphrase, setPassphrase] = useState('');
  const [repeat, setRepeat] = useState('');
  const [tried, setTried] = useState(false);
  const create = mode === 'create';
  const problem = create ? passphraseProblem(passphrase, repeat) : passphrase ? null : 'Isi frasa sandinya dulu.';
  const shown = tried && problem ? problem : error;
  function submit() {
    setTried(true);
    if (problem || busy) return;
    onSubmit(passphrase);
  }
  return <Modal title={create ? 'Cadangkan dengan frasa sandi' : 'Buka cadangan berfrasa sandi'} onClose={() => { if (!busy) onClose(); }}>
    <form className="modal-body" data-testid="passphrase-dialog" data-mode={mode} onSubmit={event => { event.preventDefault(); submit(); }}>
      {create
        ? <><p className="confirm-copy">Cadangan lengkap dikunci dengan frasa sandi, jadi isinya tidak bisa dibaca orang yang memegang filenya tanpa frasa itu.</p>
          <p className="notice warning" role="note"><span><strong>Frasa sandi yang terlupa tidak bisa dipulihkan.</strong> Uangku tidak menyimpannya di mana pun, jadi tanpa frasa itu cadangan ini tidak bisa dibuka sama sekali. Catat di tempat aman. Versi Uangku lama tidak bisa membuka file ini.</span></p></>
        : <p className="confirm-copy">File <strong>{fileName}</strong> dikunci dengan frasa sandi. Masukkan frasa sandi yang dipakai saat cadangan dibuat. Frasa sandi tidak disimpan.</p>}
      <label className="field">
        <span className="field-label">Frasa sandi</span>
        <input className="field-input" type="password" aria-label="Frasa sandi" autoComplete={create ? 'new-password' : 'current-password'} maxLength={PASSPHRASE_MAX_LENGTH} value={passphrase} onChange={event => setPassphrase(event.target.value)} />
        {create && <span className="field-help">Minimal {PASSPHRASE_MIN_LENGTH} karakter. Beberapa kata acak lebih mudah diingat dan sulit ditebak.</span>}
      </label>
      {create && <label className="field">
        <span className="field-label">Ulangi frasa sandi</span>
        <input className="field-input" type="password" aria-label="Ulangi frasa sandi" autoComplete="new-password" maxLength={PASSPHRASE_MAX_LENGTH} value={repeat} onChange={event => setRepeat(event.target.value)} />
      </label>}
      {shown && <p className="notice error" role="alert" data-testid="passphrase-error"><span>{shown}</span></p>}
      <button type="submit" hidden />
    </form>
    <div className="modal-footer">
      <button type="button" className="button secondary" disabled={busy} onClick={onClose}>Batal</button>
      <button type="button" className="button primary" disabled={busy} onClick={submit}>{busy ? (create ? 'Mengunci…' : 'Membuka…') : create ? 'Kunci dan unduh' : 'Buka file'}</button>
    </div>
  </Modal>;
}
