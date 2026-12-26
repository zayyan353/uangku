import { useId, useState, type FormEvent } from 'react';
import { FoldHeader } from './CashflowOverview';
import HowCounted from './HowCounted';
import { categoryIconMap, setCategoryIcon, SUGGESTED_ICONS, type CategoryIcon } from '../lib/categoryIcons';
import { useCategoryIcons } from '../hooks/useCategoryIcons';
import { useFold } from '../hooks/useFold';

const UNCATEGORIZED = 'Belum dikategorikan';

/**
 * MW-198a “Ikon kategori”: an emoji per category, picked here and shown in the category report and transaction rows.
 * Folded by default with the same header as the other folded cards (MW-276); the category list itself is still managed in “Kelola kategori”.
 */
export default function CategoryIconsCard({ names }: { names: readonly string[] }) {
  const store = useCategoryIcons();
  const choices = names.filter(name => name !== UNCATEGORIZED);
  const [name, setName] = useState('');
  const [text, setText] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [open, setOpen] = useFold();
  const controls = useId();
  const selectId = useId();
  const icons = categoryIconMap(store.icons);
  const current = choices.includes(name) ? name : choices[0] ?? '';
  const value = text ?? icons.get(current) ?? '';
  const pick = (next: string) => { setName(next); setText(null); setMessage(null); };

  async function save(change: () => CategoryIcon[], done: string) {
    if (pending || !current) return;
    let next: CategoryIcon[];
    try { next = change(); }
    catch (error) { setMessage({ text: error instanceof Error ? error.message : 'Ikon belum dapat dibaca.', ok: false }); return; }
    setPending(true);
    try {
      await store.save(next);
      setMessage({ text: done, ok: true });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Ikon belum tersimpan.', ok: false });
    } finally { setPending(false); }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    void save(() => setCategoryIcon(store.icons, current, value), value.trim() ? `Ikon ${current} tersimpan.` : `Ikon ${current} dihapus.`);
  }
  const shown = store.icons.filter(item => choices.includes(item.name));

  return <section className="panel category-icons-card" data-testid="category-icons">
    <FoldHeader mark="icons" title="Ikon kategori" description={shown.length ? `${shown.length} kategori sudah punya emoji` : 'Emoji untuk tiap kategori di daftar transaksi dan laporan'}
      open={open} controls={controls} onToggle={() => setOpen(value => !value)} />
    <div id={controls} hidden={!open}>
    {store.error && <p className="notice warning" role="alert">{store.error}</p>}
    {shown.length > 0
      ? <ul className="category-icon-list" data-testid="category-icon-list">{shown.map(item =>
        // MW-312: a saved icon opens in the form with one tap.
        <li key={item.name}><button type="button" className="category-icon-item" aria-pressed={item.name === current} aria-label={`Ubah ikon ${item.name}`}
          disabled={pending} onClick={() => pick(item.name)}><span className="category-emoji" aria-hidden="true">{item.icon}</span>{item.name}</button></li>)}</ul>
      : <p className="stat-foot">Kasih emoji buat tiap kategori supaya daftar transaksi dan laporan kategori lebih gampang dibaca sekilas.</p>}
    {choices.length > 0 && !store.error && <form className="fi-investment-form" onSubmit={submit} noValidate data-testid="category-icon-form">
      <div className="field category-icon-pick">
        <label htmlFor={selectId}>Kategori</label>
        <select id={selectId} className="field-input" value={current} disabled={pending} onChange={event => pick(event.target.value)}>
          {choices.map(choice => <option key={choice} value={choice}>{icons.has(choice) ? `${icons.get(choice)} ${choice}` : choice}</option>)}
        </select>
      </div>
      <label className="field"><span className="field-label">Ikon (satu emoji)</span>
        <input className="field-input" aria-label="Ikon (satu emoji)" autoComplete="off" maxLength={16} placeholder="Contoh: 🍜" value={value} disabled={pending}
          onChange={event => { setText(event.target.value); setMessage(null); }} /></label>
      <div className="category-icon-suggestions" role="group" aria-label="Pilihan ikon">
        {SUGGESTED_ICONS.map(icon => <button key={icon} type="button" className="button ghost small" aria-label={`Pakai ${icon}`} aria-pressed={value.trim() === icon} disabled={pending}
          onClick={() => { setText(icon); setMessage(null); }}>{icon}</button>)}
      </div>
      <HowCounted label="Yang perlu kamu tahu"><p className="field-help">Kosongkan lalu simpan untuk kembali ke ikon bawaan. Tersimpan di browser ini dan ikut file “Cadangkan semuanya”.</p></HowCounted>
      <div className="fi-investment-actions">
        <button type="submit" className="button primary small" disabled={pending}>Simpan ikon</button>
      </div>
    </form>}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="category-icon-message">{message.text}</p>}
    </div>
  </section>;
}
