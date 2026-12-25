import { BookOpen, Search } from 'lucide-react';
import { useId, useState } from 'react';
import { createPortal } from 'react-dom';
import Modal from './Modal';
import { guideSectionsFor, rankGuideSections } from '../lib/guideSections';

const SHOWN = 8;

/**
 * MW-231a: search the Panduan from any page. Picking a topic opens the Panduan at that section; the full page
 * holds the rest. Text only: nothing here reads or changes saved data.
 */
export function GuideSearchButton({ newLook, onOpenSection, onOpenGuide }: { newLook: boolean; onOpenSection: (id: string) => void; onOpenGuide: () => void }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="icon-button guide-search-button" aria-label="Cari di panduan" title="Cari di panduan" data-testid="guide-search-open" onClick={() => setOpen(true)}>
      <Search size={18} aria-hidden="true" /></button>
    {/* MW-328b: the button lives in the top bar, whose narrow-screen rules hide icon buttons; the dialog sits outside it. */}
    {open && createPortal(<GuideSearchDialog newLook={newLook} onClose={() => setOpen(false)}
      onOpenSection={id => { setOpen(false); onOpenSection(id); }} onOpenGuide={() => { setOpen(false); onOpenGuide(); }} />, document.body)}
  </>;
}

function GuideSearchDialog({ newLook, onClose, onOpenSection, onOpenGuide }: { newLook: boolean; onClose: () => void; onOpenSection: (id: string) => void; onOpenGuide: () => void }) {
  const [query, setQuery] = useState('');
  const inputId = useId();
  const typed = query.trim().length > 0;
  const found = typed ? rankGuideSections(query, guideSectionsFor(newLook)) : [];
  return <Modal title="Cari di panduan" subtitle="Ketik topik atau nama tombol yang kamu lihat." onClose={onClose}>
    <div className="modal-body guide-search-dialog">
      <label className="search-input guide-search" htmlFor={inputId}><Search size={16} aria-hidden="true" />
        <input id={inputId} type="search" data-autofocus aria-label="Kata yang dicari" placeholder="Mis. cadangan, kategori, cicilan" value={query}
          onChange={event => setQuery(event.target.value)} /></label>
      {typed && <p className="field-help" role="status" data-testid="guide-search-count">{found.length ? `${found.length} topik cocok.` : 'Tidak ada topik yang cocok. Coba kata lain.'}</p>}
      {found.length > 0 && <ul className="guide-search-results" data-testid="guide-search-results">{found.slice(0, SHOWN).map(section =>
        <li key={section.id}><button type="button" className="guide-search-result" data-testid="guide-search-result" data-guide={section.id} onClick={() => onOpenSection(section.id)}>
          <strong>{section.title}</strong><span>{section.summary}</span></button></li>)}</ul>}
      {found.length > SHOWN && <p className="field-help">{`${found.length - SHOWN} topik lain ada di halaman Panduan.`}</p>}
      <button type="button" className="button secondary small" onClick={onOpenGuide}><BookOpen size={16} aria-hidden="true" /> Buka Panduan lengkap</button>
    </div>
  </Modal>;
}
