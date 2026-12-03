import { CalendarClock } from 'lucide-react';
import { monthLabel } from '../lib/historyView';
import type { MonthlyRoutine, TransactionTemplate } from '../lib/transactionTemplates';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';

const shortDay = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/**
 * "Rutin bulan ini": templates with a due day, for the current calendar month.
 * Catat only opens the filled form; nothing is recorded until the user saves it.
 */
export default function MonthlyRoutines({ routines, today, onRecord }: {
  routines: readonly MonthlyRoutine[]; today: string; onRecord: (template: TransactionTemplate) => void;
}) {
  const { hidden } = usePrivacyAmounts();
  if (!routines.length) return null;
  const open = routines.filter(row => !row.recorded).length;
  return <section className="panel routine-panel" aria-labelledby="routine-title" data-testid="monthly-routines">
    <div className="panel-header"><div>
      <h2 id="routine-title"><CalendarClock size={16} aria-hidden="true" /> Rutin bulan ini</h2>
      <p>{monthLabel(today.slice(0, 7))} · {open ? `${open} belum dicatat` : 'Semua sudah dicatat'}</p>
    </div></div>
    <ul className="routine-list">{routines.map((row, index) => {
      const { template } = row;
      const label = hidden ? `Rutin ${index + 1}` : template.name;
      return <li key={template.id} data-recorded={row.recorded}>
        <span className="routine-name"><strong>{label}</strong>
          <span>Jatuh tempo {shortDay.format(new Date(`${row.dueOn}T12:00:00Z`))} · {template.type === 'income' ? 'Pemasukan' : template.type === 'transfer' ? 'Transfer' : 'Pengeluaran'}{template.amount !== undefined && <> · <PrivateAmount value={template.amount} currency={template.currency} /></>}</span>
        </span>
        {row.overdue && <span className="badge unreviewed">Terlambat</span>}
        {row.recorded ? <span className="badge neutral">Sudah dicatat</span>
          : <button type="button" className="button secondary small" aria-label={`Catat rutin ${label}`} onClick={() => onRecord(template)}>Catat</button>}
      </li>;
    })}</ul>
    <p className="field-help">Tidak ada yang dicatat otomatis. Catat membuka formulir yang sudah terisi; transaksi baru tersimpan setelah Anda menyimpannya. Tagihan yang dicatat tanpa lewat template tetap tampil belum dicatat.</p>
  </section>;
}
