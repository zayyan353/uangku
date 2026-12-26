import { useMemo, useState } from 'react';
import { downloadText } from '../lib/downloadText';
import { dueCalendarText, dueEvents } from '../lib/dueCalendar';
import { formatDate } from '../lib/finance';
import type { SourceDocument } from '../lib/sourceModel';
import { useCreditCards } from '../hooks/useCreditCards';
import { useDebts } from '../hooks/useDebts';
import { usePrivacyAmounts } from './PrivacyAmounts';
import PartStart from './PartStart';
import HowCounted from './HowCounted';

interface Props { demo: boolean; data: SourceDocument; today: string }

const SHOWN = 3;

/**
 * MW-216a “Jatuh tempo ke kalender”: the coming installment and credit card due dates as one .ics file for the
 * iPhone Calendar app. Reads the debts and card settings; stores nothing.
 */
export default function DueCalendarCard({ demo, ...props }: Props) {
  return <section className="panel due-calendar-card" aria-labelledby="due-calendar-title" data-testid="due-calendar">
    <h2 className="stat-label" id="due-calendar-title">Jatuh tempo ke kalender</h2>
    {demo
      ? <p className="stat-foot">Jatuh tempo bisa dikirim ke kalender setelah kamu memakai data sendiri.</p>
      : <DueCalendarBody {...props} />}
  </section>;
}

function DueCalendarBody({ data, today }: Omit<Props, 'demo'>) {
  const { hidden } = usePrivacyAmounts();
  const debts = useDebts();
  const cards = useCreditCards();
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const unreadable = [debts.error && 'daftar utang', cards.error && 'pengaturan kartu kredit'].filter(Boolean) as string[];
  const result = useMemo(() => {
    try { return { events: dueEvents(debts.debts, cards.cards, data.state.wallets, today, !hidden), problem: '' }; }
    catch (error) { return { events: [], problem: error instanceof Error ? error.message : 'Jatuh tempo belum dapat disusun.' }; }
  }, [debts.debts, cards.cards, data.state.wallets, today, hidden]);

  function download() {
    try {
      downloadText(dueCalendarText(result.events, today), `uangku-jatuh-tempo-${today}.ics`, 'text/calendar');
      setMessage({ text: `File kalender dengan ${result.events.length} tanggal diunduh. Buka file itu di iPhone lalu pilih “Tambahkan semua”.`, ok: true });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'File kalender belum dapat dibuat.', ok: false });
    }
  }

  return <div className="due-calendar-body">
    {unreadable.map(part => <p key={part} className="notice warning" role="alert">Isian {part} tersimpan tidak dapat dibaca, jadi tanggalnya belum ikut.</p>)}
    {result.problem && <p className="notice warning" role="alert">{result.problem}</p>}
    {result.events.length === 0
      ? <PartStart go={[{ plan: 'utang', label: 'Catat cicilan' }, { plan: 'kartu-kredit', label: 'Catat kartu kredit' }]}><p className="stat-foot" data-testid="due-calendar-empty">Belum ada cicilan atau kartu kredit yang jatuh tempo. Isi dulu di “Utang dan cicilan” atau “Kartu kredit”.</p></PartStart>
      : <>
        <p className="stat-foot" data-testid="due-calendar-count" data-count={result.events.length}>{result.events.length} tanggal jatuh tempo: sisa cicilan dan tagihan kartu kredit 12 bulan ke depan.</p>
        <ul className="goal-list" data-testid="due-calendar-list">
          {result.events.slice(0, SHOWN).map(event => <li key={event.uid} data-testid="due-calendar-row">
            <span className="routine-name"><strong>{event.title}</strong><span>{formatDate(event.date)}</span></span>
          </li>)}
        </ul>
        <button type="button" className="button secondary small" onClick={download}>Unduh untuk Kalender iPhone</button>
        <HowCounted label="Soal kalendernya"><p className="field-help">Tiap tanggal jadi acara seharian dengan pengingat jam 09.00 sehari sebelumnya.{hidden ? ' Nominal tidak ikut selama nominal disembunyikan.' : ''} Kalau cicilan berubah, unduh lagi; acara lama di kalender tidak terhapus sendiri.</p></HowCounted>
      </>}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="due-calendar-message">{message.text}</p>}
  </div>;
}
