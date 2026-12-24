import { useRef, useState } from 'react';
import { Camera, Trash2, X } from 'lucide-react';
import { photosFor, photoSpaceText, PHOTOS_PER_ENTRY, type ReceiptPhoto } from '../lib/receiptPhotos';

/**
 * MW-345c (idea 112): the receipt photos of one saved transaction, inside its edit form.
 * A photo is kept the moment it is added or removed, apart from the form's own Simpan transaksi.
 */
export default function ReceiptPhotosField({ entryId, rows, ready, error, hidden, onAttach, onRemove }: {
  entryId: string;
  rows: readonly ReceiptPhoto[];
  ready: boolean;
  error: string;
  /** Privacy mode: the pictures stay out of sight, only their count is shown. */
  hidden: boolean;
  onAttach: (file: File) => Promise<unknown>;
  onRemove: (id: string) => Promise<void>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const own = photosFor(rows, entryId);
  const full = own.length >= PHOTOS_PER_ENTRY;
  const shown = own.find(photo => photo.id === open) ?? null;

  async function add(file: File | undefined) {
    if (input.current) input.current.value = '';
    if (!file || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      await onAttach(file);
      setMessage({ kind: 'success', text: 'Foto bukti tersimpan di browser ini.' });
    } catch (problem) {
      setMessage({ kind: 'error', text: problem instanceof Error ? problem.message : 'Foto bukti belum bisa disimpan di browser ini.' });
    } finally { setBusy(false); }
  }

  async function drop(id: string) {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      await onRemove(id);
      if (open === id) setOpen(null);
      setMessage({ kind: 'success', text: 'Foto bukti dihapus.' });
    } catch (problem) {
      setMessage({ kind: 'error', text: problem instanceof Error ? problem.message : 'Foto bukti belum bisa dihapus.' });
    } finally { setBusy(false); }
  }

  return <div className="field full receipt-photos" data-testid="receipt-photos" aria-busy={busy || !ready}>
    <span className="field-label">Foto bukti</span>
    {error ? <p className="notice error" role="alert">{error}</p> : <>
      {own.length > 0 && (hidden
        ? <p className="field-help">{own.length} foto tersimpan. Matikan mode privasi untuk melihatnya.</p>
        : <ul className="receipt-photo-list">{own.map((photo, index) => <li key={photo.id}>
          <button type="button" className="receipt-photo-thumb" aria-label={`Lihat foto ${index + 1}`} aria-pressed={open === photo.id} onClick={() => setOpen(open === photo.id ? null : photo.id)}>
            <img src={`data:${photo.type};base64,${photo.data}`} alt="" width={photo.width} height={photo.height} loading="lazy" decoding="async" />
          </button>
          <button type="button" className="icon-button" aria-label={`Hapus foto ${index + 1}`} disabled={busy} onClick={() => void drop(photo.id)}><Trash2 size={16} /></button>
        </li>)}</ul>)}
      {shown && !hidden && <figure className="receipt-photo-view">
        <img src={`data:${shown.type};base64,${shown.data}`} alt={`Foto bukti ${own.indexOf(shown) + 1}`} width={shown.width} height={shown.height} />
        <button type="button" className="button secondary small" onClick={() => setOpen(null)}><X size={16} /> Tutup foto</button>
      </figure>}
      <div className="receipt-photo-actions">
        <button type="button" className="button secondary small" disabled={busy || !ready || full} onClick={() => input.current?.click()}><Camera size={16} /> {busy ? 'Menyimpan foto…' : 'Tambah foto'}</button>
        <input ref={input} type="file" accept="image/*" hidden aria-label="Pilih foto bukti" onChange={event => void add(event.target.files?.[0])} />
      </div>
      <span className="field-help">{full ? `Sudah ${PHOTOS_PER_ENTRY} foto, batasnya per transaksi. ` : 'Struk atau bukti transfer, paling banyak 3 per transaksi. Fotonya dikecilkan dulu di browser ini. '}{photoSpaceText(rows)} Ikut file “Cadangkan semuanya”.</span>
      {message && <p className={`notice ${message.kind}`} role={message.kind === 'error' ? 'alert' : 'status'}>{message.text}</p>}
    </>}
  </div>;
}
