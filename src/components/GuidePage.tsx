import { ArrowRight, BookOpen, Search } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { filterGuideSections, QUICK_START, type GuideTarget } from '../lib/guideSections';
import QuickEntryCopy from './QuickEntryCopy';

const TARGET_LABELS: Readonly<Record<GuideTarget, string>> = { overview: 'Ringkasan', wallets: 'Dompet', transactions: 'Transaksi', import: 'Impor mutasi' };

/** Steps shared by the Panduan page and the short intro on sample data. */
function QuickStartSteps() {
  return <ol className="start-steps guide-quick-steps">{QUICK_START.map(step => <li key={step.title}><span className="start-step-text"><strong>{step.title}</strong><span>{step.text}</span></span></li>)}</ol>;
}

/**
 * MW-230: the short intro on sample data, the state every first visit starts in. It leaves together with the
 * sample banner once the person starts with their own data, so it needs no stored "seen" flag.
 */
export function GuideIntro({ onOpenGuide }: { onOpenGuide: () => void }) {
  return <details className="guide-intro" data-testid="guide-intro">
    <summary>Baru di sini? Lihat 4 langkah awal</summary>
    <QuickStartSteps />
    <button type="button" className="button secondary small" onClick={onOpenGuide}><BookOpen size={16} /> Baca panduan lengkap</button>
  </details>;
}

/**
 * MW-230: the Panduan page. Text only: nothing here reads or changes saved data.
 * Section links scroll inside the page instead of changing the address, because the hash is the page route.
 */
export default function GuidePage({ onOpen, jumpTo }: { onOpen: (target: GuideTarget) => void;
  /** MW-231a: a section picked in the search from another page; a new object each time, so the same pick jumps again. */
  jumpTo?: { id: string } }) {
  const [query, setQuery] = useState('');
  const searchId = useId();
  const shown = filterGuideSections(query);
  const jump = (id: string) => {
    const heading = document.getElementById(`guide-${id}-title`);
    heading?.scrollIntoView({ block: 'start' });
    heading?.focus({ preventScroll: true });
  };
  useEffect(() => { if (jumpTo) jump(jumpTo.id); }, [jumpTo]);
  return <div className="guide-page" data-testid="guide-page">
    <section className="panel guide-start" aria-labelledby="guide-start-title">
      <div className="panel-header"><div><h2 id="guide-start-title">Mulai cepat</h2><p>Empat langkah pertama. Sisanya bisa dibaca kapan saja di bawah.</p></div></div>
      <QuickStartSteps />
    </section>
    <section className="panel guide-index" aria-labelledby="guide-index-title">
      <div className="panel-header"><div><h2 id="guide-index-title">Isi panduan</h2><p>Pilih topik, atau cari nama tombol yang kamu lihat.</p></div></div>
      <label className="search-input guide-search" htmlFor={searchId}><Search size={16} aria-hidden="true" /><input id={searchId} type="search" aria-label="Cari di panduan" placeholder="Mis. cadangan, kategori, cicilan" value={query} onChange={event => setQuery(event.target.value)} /></label>
      {shown.length > 0
        ? <ul className="guide-toc">{shown.map(section => <li key={section.id}><button type="button" className="text-link" onClick={() => jump(section.id)}>{section.title}</button></li>)}</ul>
        : <p className="field-help" role="status">Tidak ada topik yang cocok. Coba kata lain.</p>}
    </section>
    {shown.map(section => <section key={section.id} className="panel guide-section" aria-labelledby={`guide-${section.id}-title`} data-guide={section.id}>
      <h2 id={`guide-${section.id}-title`} tabIndex={-1}><BookOpen size={18} aria-hidden="true" /> {section.title}</h2>
      <p className="guide-summary">{section.summary}</p>
      <ol className="guide-steps">{section.steps.map(step => <li key={step}>{step}</li>)}</ol>
      {section.id === 'catat-cepat' && <QuickEntryCopy />}
      {section.notes && section.notes.length > 0 && <ul className="guide-notes">{section.notes.map(note => <li key={note}>{note}</li>)}</ul>}
      {section.open && <button type="button" className="button secondary small" onClick={() => onOpen(section.open!)}>Buka {TARGET_LABELS[section.open]} <ArrowRight size={16} /></button>}
    </section>)}
  </div>;
}
