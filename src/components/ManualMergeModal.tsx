import { useMemo, useState } from 'react';
import Modal from './Modal';
import { maskedMoney, usePrivacyAmounts } from './PrivacyAmounts';
import { formatDate, formatMoney } from '../lib/finance';
import { typeLabels } from '../lib/entryTypeLabels';
import { manualMergeSkipLines, planManualMerge } from '../lib/manualMerge';
import type { StoredData } from '../lib/storage';

interface Props {
  /** The browser's own ledger the merge is guarded to add to. */
  browser: StoredData;
  file: StoredData;
  fileName: string;
  busy: boolean;
  onClose: () => void;
  onMerge: (ids: readonly string[]) => void;
}

/** MW-134: a checklist of the file's typed records the browser does not have. Nothing is ticked at first. */
export default function ManualMergeModal({ browser, file, fileName, busy, onClose, onMerge }: Props) {
  const { hidden } = usePrivacyAmounts();
  const plan = useMemo(() => planManualMerge(browser, file), [browser, file]);
  const skipLines = useMemo(() => manualMergeSkipLines(plan.skipped), [plan]);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set());
  const walletName = (id?: string) => browser.state.wallets.find(wallet => wallet.id === id)?.name ?? '';
  const currencyOf = (id: string) => browser.state.wallets.find(wallet => wallet.id === id)!.currency;
  function toggle(id: string, checked: boolean) {
    const next = new Set(chosen);
    if (checked) next.add(id); else next.delete(id);
    setChosen(next);
  }
  const all = plan.candidates.length > 0 && chosen.size === plan.candidates.length;
  return <Modal title="Gabungkan catatan manual" subtitle={fileName} onClose={onClose}>
    <div className="modal-body manual-merge" data-testid="manual-merge">
      <p className="confirm-copy">Hanya pemasukan, pengeluaran, dan transfer yang kamu ketik sendiri dan belum ada di browser ini. Catatan di browser ini tidak diubah atau dihapus. Data bank, dompet, kategori, dan pengaturan dari file tidak ikut.</p>
      {plan.candidates.length === 0
        ? <p className="notice" data-testid="manual-merge-empty"><span>Tidak ada catatan manual di file ini yang bisa ditambahkan.</span></p>
        : <>
          <p className="field-help">Belum ada yang dicentang. Catatan yang kamu hapus di browser ini bisa muncul lagi di sini, dan catatan yang sama yang diketik di dua perangkat tampil dua kali; jangan centang yang itu.</p>
          <label className="checkbox-row manual-merge-all"><input type="checkbox" disabled={busy} checked={all} onChange={event => setChosen(event.target.checked ? new Set(plan.candidates.map(entry => entry.id)) : new Set())} /><span>Pilih semua ({plan.candidates.length})</span></label>
          <div className="manual-merge-list" data-testid="manual-merge-list">{plan.candidates.map(entry => {
            const currency = currencyOf(entry.walletId);
            const where = entry.type === 'transfer' ? `${walletName(entry.walletId)} → ${walletName(entry.toWalletId)}` : walletName(entry.walletId);
            return <label key={entry.id} className="checkbox-row">
              <input type="checkbox" disabled={busy} checked={chosen.has(entry.id)} onChange={event => toggle(entry.id, event.target.checked)} />
              <span>{formatDate(entry.date)} · {typeLabels[entry.type]} · {where} · {hidden ? maskedMoney(currency) : formatMoney(entry.amount, currency)}{(hidden ? entry.category : entry.note || entry.category) ? ` · ${hidden ? entry.category : entry.note || entry.category}` : ''}</span>
            </label>;
          })}</div>
        </>}
      {skipLines.length > 0 && <p className="field-help" data-testid="manual-merge-skipped">Tidak ditawarkan: {skipLines.join(' ')}</p>}
    </div>
    <div className="modal-footer">
      {busy && <span className="field-help" role="status">Sedang menyimpan…</span>}
      <button className="button secondary" data-autofocus disabled={busy} onClick={onClose}>Batal</button>
      {plan.candidates.length > 0 && <button className="button primary" disabled={busy || chosen.size === 0} onClick={() => onMerge([...chosen])}>{chosen.size ? `Tambahkan ${chosen.size} catatan` : 'Tambahkan catatan'}</button>}
    </div>
  </Modal>;
}
