import { LayoutGrid } from 'lucide-react';

/** MW-234a: the line at the foot of Ringkasan in “Sederhana” mode, with the way back to every card. */
export default function SimpleOverviewNote({ onShowAll }: { onShowAll: () => void }) {
  return <section className="panel simple-overview-note" data-testid="simple-overview-note">
    <LayoutGrid size={18} aria-hidden="true" />
    <p><strong>Tampilan sederhana.</strong> Kartu lain seperti tren, utang, target, pembagi gaji, 50/30/20 dan kalender disembunyikan. Datanya tetap ada.</p>
    <button type="button" className="text-link" onClick={onShowAll}>Tampilkan semua kartu</button>
  </section>;
}
