import { useState } from 'react';
import { MapPin, Trash2 } from 'lucide-react';
import { placeFromPosition, type EntryPlace, type PlaceCategorySuggestion } from '../lib/entryPlaces';

/** The browser's location API, passed in so the field can be shown without a browser. */
export type LocationReader = Pick<Geolocation, 'getCurrentPosition'> | undefined;

const browserLocation = (): LocationReader => typeof navigator !== 'undefined' && 'geolocation' in navigator ? navigator.geolocation : undefined;

function locationProblem(error: GeolocationPositionError | null): string {
  if (!error) return 'Browser ini tidak bisa membaca lokasi.';
  if (error.code === 1) return 'Izin lokasi ditolak browser. Kamu bisa mengizinkannya di pengaturan situs browser, lalu coba lagi.';
  if (error.code === 3) return 'Lokasi belum terbaca dalam 15 detik. Coba lagi.';
  return 'Lokasi belum bisa dibaca. Coba lagi sebentar lagi.';
}

/**
 * MW-348b (idea 113): the location of one expense or income, inside its form. The browser is asked only when the
 * owner presses “Simpan lokasi sekarang”; the point is kept with the transaction when the form is saved.
 */
export default function EntryPlaceField({ shown, pending, error, hidden, suggestion, onRead, onRemove, onUseCategory, location = browserLocation() }: {
  /** The point the form will keep: the stored one, a new one read just now, or null for none. */
  shown: EntryPlace | null;
  /** True when `shown` differs from what is stored and waits for Simpan transaksi. */
  pending: boolean;
  /** The stored places could not be read: nothing is shown and nothing new is kept. */
  error: string;
  /** Privacy mode: the accuracy is left out, only that a location is kept. */
  hidden: boolean;
  suggestion: PlaceCategorySuggestion | null;
  onRead: (place: EntryPlace) => void;
  onRemove: () => void;
  onUseCategory: (category: string) => void;
  location?: LocationReader;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  function read() {
    if (busy) return;
    setProblem('');
    if (!location) { setProblem(locationProblem(null)); return; }
    setBusy(true);
    location.getCurrentPosition(position => {
      setBusy(false);
      const place = placeFromPosition('baru', position.coords);
      if (place) onRead(place); else setProblem(locationProblem(null));
    }, failure => { setBusy(false); setProblem(locationProblem(failure)); }, { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 });
  }

  const accuracy = shown?.accuracy !== undefined && !hidden ? `, akurat sekitar ${shown.accuracy} m` : '';
  return <div className="field full entry-place" data-testid="entry-place" aria-busy={busy}>
    <span className="field-label">Lokasi <span className="optional">opsional</span></span>
    {error ? <p className="notice error" role="alert">{error}</p> : <>
      {shown ? <div className="entry-place-row">
        <p className="field-help" role="status"><MapPin size={16} aria-hidden="true" /> {pending ? `Lokasi terbaca${accuracy}. Ikut tersimpan saat kamu menekan Simpan transaksi.` : `Lokasi tersimpan${accuracy}.`}</p>
        <button type="button" className="button secondary small" onClick={() => { setProblem(''); onRemove(); }}><Trash2 size={16} aria-hidden="true" /> Hapus lokasi</button>
      </div> : <>
        <button type="button" className="button secondary small" disabled={busy} onClick={read}><MapPin size={16} aria-hidden="true" /> {busy ? 'Membaca lokasi…' : 'Simpan lokasi sekarang'}</button>
        <p className="field-help">Browser akan minta izin dulu. Titiknya disimpan persis di browser ini, buat daftar tempat yang sering kamu datangi, dan ikut “Cadangkan semuanya”.</p>
      </>}
      {pending && !shown && <p className="field-help" role="status">Lokasi dihapus saat kamu menekan Simpan transaksi.</p>}
      {suggestion && <p className="category-suggest" role="group" aria-label="Saran kategori dari tempat ini"><MapPin size={16} aria-hidden="true" /> Saran dari tempat ini:<button type="button" className="text-link" onClick={() => onUseCategory(suggestion.category)}>{suggestion.category}</button><span>{suggestion.reason}</span></p>}
      {problem && <p className="notice error" role="alert">{problem}</p>}
    </>}
  </div>;
}
