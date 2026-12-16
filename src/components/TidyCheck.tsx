import { ClipboardCheck } from 'lucide-react';
import { useMemo } from 'react';
import { formatDate, formatMoney, type Entry, type State } from '../lib/finance';
import { findTidyIssues } from '../lib/dataTidy';
import type { PostingContext } from '../lib/transferPostings';
import { maskedMoney, usePrivacyAmounts } from './PrivacyAmounts';

const SHOWN = 5;

/** MW-210a: "Cek kerapian data" above Transaksi. Lists what looks off; each row opens its own editor, nothing changes by itself. */
export function TidyCheck({ state, today, postingContext, readOnlyEntryIds, onEdit }: {
  state: State;
  today: string;
  postingContext: PostingContext;
  readOnlyEntryIds: ReadonlySet<string>;
  onEdit: (entry: Entry) => void;
}) {
  const { hidden } = usePrivacyAmounts();
  const report = useMemo(() => findTidyIssues(state, today, postingContext, readOnlyEntryIds), [state, today, postingContext, readOnlyEntryIds]);
  const wallets = useMemo(() => new Map(state.wallets.map(wallet => [wallet.id, wallet])), [state.wallets]);
  const money = (entry: Entry) => {
    const code = wallets.get(entry.walletId)?.currency ?? 'IDR';
    return hidden ? maskedMoney(code) : formatMoney(Math.abs(entry.amount), code);
  };
  const row = (entry: Entry, key = entry.id) => <li key={key} className="tidy-row" data-testid="tidy-row">
    <span className="tidy-row-text"><strong>{entry.note.trim() || entry.category.trim() || 'Tanpa keterangan'}</strong>
      <small>{formatDate(entry.date)} · {wallets.get(entry.walletId)?.name ?? 'Dompet'} · {money(entry)}</small></span>
    <button type="button" className="button ghost small" onClick={() => onEdit(entry)}>Ubah</button>
  </li>;
  const more = (count: number) => count > SHOWN ? <p className="tidy-more">dan {count - SHOWN} lagi.</p> : null;
  return <details className="tidy-check" data-testid="tidy-check" data-count={report.total}>
    <summary><ClipboardCheck size={16} /> Cek kerapian data <span className="tidy-count">{report.total ? `· ${report.total} temuan` : '· semua rapi'}</span></summary>
    {report.total === 0 ? <p className="tidy-empty">Tidak ada catatan dobel, bertanggal nanti, bernilai nol, atau saldo minus.</p> : <div className="tidy-groups">
      {report.duplicates.length > 0 && <section data-testid="tidy-duplicates" data-count={report.duplicates.length}>
        <h4>Mungkin dobel · {report.duplicates.length} kelompok</h4>
        <p className="tidy-help">Dompet, tanggal, jenis, dan nominalnya sama, dan setidaknya satu dicatat manual. Hapus satu bila memang sama.</p>
        {report.duplicates.slice(0, SHOWN).map(group => <div key={group[0].id}><ul className="tidy-group">{group.slice(0, SHOWN).map(entry => row(entry))}</ul>{more(group.length)}</div>)}
        {more(report.duplicates.length)}
      </section>}
      {report.future.length > 0 && <section data-testid="tidy-future" data-count={report.future.length}>
        <h4>Tanggalnya belum lewat · {report.future.length}</h4>
        <p className="tidy-help">Bisa jadi salah ketik tahun atau bulan.</p>
        <ul className="tidy-group">{report.future.slice(0, SHOWN).map(entry => row(entry))}</ul>{more(report.future.length)}
      </section>}
      {report.zero.length > 0 && <section data-testid="tidy-zero" data-count={report.zero.length}>
        <h4>Nominal nol · {report.zero.length}</h4>
        <ul className="tidy-group">{report.zero.slice(0, SHOWN).map(entry => row(entry))}</ul>{more(report.zero.length)}
      </section>}
      {report.negative.length > 0 && <section data-testid="tidy-negative" data-count={report.negative.length}>
        <h4>Saldo minus · {report.negative.length} dompet</h4>
        <p className="tidy-help">Biasanya ada pemasukan atau saldo awal yang belum dicatat. Pakai Cek saldo di halaman Dompet untuk menyamakan.</p>
        <ul className="tidy-group">{report.negative.map(({ wallet, balance }) => <li key={wallet.id} className="tidy-row" data-testid="tidy-wallet">
          <span className="tidy-row-text"><strong>{wallet.name}</strong><small>{hidden ? maskedMoney(wallet.currency) : formatMoney(balance, wallet.currency)}</small></span>
        </li>)}</ul>
      </section>}
    </div>}
  </details>;
}
