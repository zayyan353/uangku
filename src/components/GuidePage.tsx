import { BookOpen, ChevronDown, Search } from 'lucide-react';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { filterGuideSections, guideSectionsFor, QUICK_START, type GuideSection, type GuideTarget } from '../lib/guideSections';
import { PLAN_GROUPS, planRow, type PlanId } from '../lib/planRows';
import QuickEntryCopy from './QuickEntryCopy';

const TARGET_LABELS: Readonly<Record<GuideTarget, string>> = { today: 'Hari ini', overview: 'Ringkasan', wallets: 'Dompet', transactions: 'Transaksi', import: 'Impor mutasi' };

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
  const shown = filterGuideSections(query, guideSectionsFor(false));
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
      {section.open && <button type="button" className="button secondary small" onClick={() => onOpen(section.open!)}>Buka {TARGET_LABELS[section.open]}</button>}
    </section>)}
  </div>;
}

const START = 'Mulai dari sini', DATA = 'Data dan tampilan';
/** The groups follow the menu: how to begin, then the screens in their order, then everything about the data itself. */
const GROUPS = [START, 'Transaksi', 'Dompet', ...PLAN_GROUPS.filter(group => group.id !== 'dompet').map(group => group.label), DATA];
const PLACE_GROUPS: Partial<Record<string, string>> = { dompet: 'Dompet', transaksi: 'Transaksi', wallets: 'Dompet', transactions: 'Transaksi' };

function groupOf(section: GuideSection): string {
  const plan = section.plan && planRow(section.plan);
  if (plan) return PLACE_GROUPS[plan.group] ?? PLAN_GROUPS.find(group => group.id === plan.group)!.label;
  return section.open ? PLACE_GROUPS[section.open] ?? START : DATA;
}

/**
 * MW-381: the guide in the new look: a list of closed topics in the order of the menu, since all of them open made a
 * page of some 58 phone screens. The button of a topic leads to the very page it is about. Text only, like the old one.
 */
export function GuideTopics({ onOpen, onPlan, jumpTo }: { onOpen: (target: GuideTarget) => void; onPlan: (plan: PlanId) => void; jumpTo?: { id: string } }) {
  const [query, setQuery] = useState('');
  const shown = filterGuideSections(query, guideSectionsFor(true)), few = query.trim() !== '' && shown.length <= 2;
  useEffect(() => {
    const topic = jumpTo && document.getElementById(`guide-${jumpTo.id}`);
    if (!(topic instanceof HTMLDetailsElement)) return;
    topic.open = true;
    topic.scrollIntoView({ block: 'start' });
    topic.querySelector('summary')?.focus({ preventScroll: true });
  }, [jumpTo]);
  return <div className="guide-topics" data-testid="guide-page">
    <label className="search-input"><Search size={18} aria-hidden="true" /><input type="search" aria-label="Cari di panduan" placeholder="Mis. cadangan, kategori, cicilan" value={query} onChange={event => setQuery(event.target.value)} /></label>
    {!shown.length && <p className="today-empty" role="status">Tidak ada topik yang cocok. Coba kata lain.</p>}
    {GROUPS.map(group => {
      const topics = shown.filter(section => groupOf(section) === group), start = group === START && !query.trim();
      return (start || topics.length > 0) && <section key={group} className="today-section" aria-label={group} data-testid="guide-group">
        <h2>{group}</h2>
        {start && <Topic id="mulai-cepat" title="Mulai cepat"><QuickStartSteps /></Topic>}
        {topics.map(section => <Topic key={`${section.id}${few}`} id={section.id} title={section.title} open={few}>
          <p>{section.summary}</p>
          <ol className="guide-steps">{section.steps.map(step => <li key={step}>{step}</li>)}</ol>
          {section.id === 'catat-cepat' && <QuickEntryCopy />}
          {section.notes && section.notes.length > 0 && <ul className="guide-notes">{section.notes.map(note => <li key={note}>{note}</li>)}</ul>}
          <OpenButton section={section} onOpen={onOpen} onPlan={onPlan} />
        </Topic>)}
      </section>;
    })}
  </div>;
}

function Topic({ id, title, open, children }: { id: string; title: string; open?: boolean; children: ReactNode }) {
  return <details className="guide-topic" id={`guide-${id}`} data-guide={id} open={open || undefined}>
    <summary><span>{title}</span><ChevronDown size={18} aria-hidden="true" /></summary>
    <div className="guide-topic-text">{children}</div>
  </details>;
}

function OpenButton({ section, onOpen, onPlan }: { section: GuideSection; onOpen: (target: GuideTarget) => void; onPlan: (plan: PlanId) => void }) {
  const plan = section.plan && planRow(section.plan);
  if (plan) return <button type="button" className="button secondary" onClick={() => onPlan(plan.id)}>Buka {plan.label}</button>;
  if (!section.open) return null;
  // A topic that both looks share names the first page of the old one.
  const target = section.open === 'overview' && !section.look ? 'today' : section.open;
  return <button type="button" className="button secondary" onClick={() => onOpen(target)}>Buka {target === 'overview' ? 'Rencana' : TARGET_LABELS[target]}</button>;
}
