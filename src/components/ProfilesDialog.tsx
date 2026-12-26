import { useState, type FormEvent } from 'react';
import { PROFILE_LIMIT, PROFILE_NAME_MAX, type ProfileRegistry } from '../lib/profiles';
import HowCounted from './HowCounted';
import Modal from './Modal';

interface Props {
  registry: ProfileRegistry;
  /** Words for why profiles cannot be changed now, such as unsaved work; the list still shows. */
  blocked?: string;
  onOpen: (id: string) => Promise<void>;
  onAdd: (name: string) => Promise<void>;
  onRename: (id: string, name: string) => Promise<void>;
  onClose: () => void;
}

/**
 * MW-329b (idea 50): the profiles in this browser. Opening another profile reloads the page; the profile that was
 * open is kept exactly as it was.
 */
export default function ProfilesDialog({ registry, blocked, onOpen, onAdd, onRename, onClose }: Props) {
  const open = registry.profiles.find(profile => profile.id === registry.open)!;
  const [rename, setRename] = useState(open.name);
  const [name, setName] = useState('');
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  async function attempt(run: () => Promise<void>, done: string) {
    setPending(true);
    try { await run(); setMessage({ text: done, ok: true }); return true; }
    catch (error) { setMessage({ text: error instanceof Error ? error.message : 'Profil belum tersimpan.', ok: false }); return false; }
    finally { setPending(false); }
  }
  async function add(event: FormEvent) {
    event.preventDefault();
    if (await attempt(() => onAdd(name), `Profil ${name.trim().replace(/\s+/g, ' ')} ditambahkan. Masih kosong sampai dibuka.`)) setName('');
  }
  async function saveName(event: FormEvent) {
    event.preventDefault();
    await attempt(() => onRename(open.id, rename), 'Nama profil tersimpan.');
  }
  async function choose(id: string) {
    setPending(true);
    setMessage(null);
    try { await onOpen(id); }
    catch (error) { setMessage({ text: error instanceof Error ? error.message : 'Profil belum diganti.', ok: false }); }
    finally { setPending(false); }
  }
  return <Modal title="Profil" subtitle="Tiap profil punya catatan, kategori, dan cadangannya sendiri di browser ini." onClose={onClose}>
    <div className="modal-body profiles-dialog" data-testid="profiles-dialog">
      {blocked && <p className="notice warning" role="alert">{blocked}</p>}
      <ul className="profiles-list">{registry.profiles.map(profile => <li key={profile.id} className="profiles-row" data-testid="profile-row" data-profile-id={profile.id}>
        <span className="profiles-name">{profile.name}</span>
        {profile.id === registry.open
          ? <span className="profiles-open">Terbuka</span>
          : <button type="button" className="button secondary small" aria-label={`Buka profil ${profile.name}`} disabled={pending || !!blocked} onClick={() => void choose(profile.id)}>Buka</button>}
      </li>)}</ul>
      <form className="profiles-form" onSubmit={event => void saveName(event)} noValidate>
        <label className="field"><span className="field-label">Nama profil yang terbuka</span>
          <input className="field-input" maxLength={PROFILE_NAME_MAX} autoComplete="off" value={rename} disabled={pending} onChange={event => { setRename(event.target.value); setMessage(null); }} /></label>
        <button type="submit" className="button secondary small" disabled={pending}>Simpan nama</button>
      </form>
      {registry.profiles.length < PROFILE_LIMIT && <form className="profiles-form" onSubmit={event => void add(event)} noValidate>
        <label className="field"><span className="field-label">Profil baru</span>
          <input className="field-input" maxLength={PROFILE_NAME_MAX} autoComplete="off" placeholder="Misalnya Usaha" value={name} disabled={pending} onChange={event => { setName(event.target.value); setMessage(null); }} /></label>
        <button type="submit" className="button secondary small" disabled={pending}>Tambah profil</button>
      </form>}
      {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="profiles-message">{message.text}</p>}
      <HowCounted label="Cara kerjanya"><p className="field-help">“Cadangkan semuanya” hanya berisi profil yang terbuka, dan memulihkan cadangan hanya mengganti profil yang terbuka. Tema, ukuran huruf, privasi, dan bahasa sama untuk semua profil. Membuka profil lain memuat ulang halaman.</p></HowCounted>
    </div>
  </Modal>;
}
