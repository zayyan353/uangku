import { useState, type ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import Modal from './Modal';
import { maskedMoney, usePrivacyAmounts } from './PrivacyAmounts';
import { formatDate, formatMoney, type Entry } from '../lib/finance';
import { typeLabels } from '../lib/entryTypeLabels';
import type { TransferPairSuggestion } from '../lib/transferPairFinder';
import type { StoredData } from '../lib/storage';

/**
 * MW-180: possible transfers between the user's own wallets, one card per pair. Nothing changes until
 * "Gabung jadi transfer" is pressed; "Bukan transfer" only hides the pair until the page is reloaded.
 */
export default function TransferPairFinder({ data, receipt, pairs, busy, onJoin, onSkip, onClose }: {
  data: StoredData;
  /** MW-293: the app's message, shown inside the dialog so its Urungkan can be reached by keyboard. */
  receipt?: ReactNode;
  pairs: readonly TransferPairSuggestion[];
  busy: boolean;
  onJoin: (pair: TransferPairSuggestion) => void;
  onSkip: (pair: TransferPairSuggestion) => void;
  onClose: () => void;
}) {
  const { hidden } = usePrivacyAmounts();
  // MW-293: once a pair was joined or set aside here, an empty list means the review is done, not that nothing was found.
  const [hadPairs, setHadPairs] = useState(pairs.length > 0);
  if (pairs.length > 0 && !hadPairs) setHadPairs(true);
  const entry = (id: string) => data.state.entries.find(row => row.id === id);
  const wallet = (id: string) => data.state.wallets.find(row => row.id === id);
  const side = (row: Entry, direction: 'out' | 'in') => {
    const kind = row.type === 'unreviewed' ? 'Perlu dicek' : typeLabels[row.type];
    const label = [kind, row.category && row.type !== 'unreviewed' && row.category !== 'Belum dikategorikan' ? row.category : '', hidden ? '' : row.note.slice(0, 60)].filter(Boolean).join(' · ');
    return <div className="transfer-pair-side">
      <span className="field-help">{direction === 'out' ? 'Keluar dari' : 'Masuk ke'} · {formatDate(row.date)}</span>
      <strong>{wallet(row.walletId)?.name}</strong>
      <span className="field-help">{label}</span>
    </div>;
  };
  return <Modal title="Transfer antar dompet" subtitle="Uang yang cuma pindah antar dompetmu sendiri" onClose={onClose}>
    {receipt}
    <div className="modal-body transfer-pairs" data-testid="transfer-pairs">
      <p className="confirm-copy">Tiap pasangan punya nominal sama, arah berlawanan, di dua dompet berbeda, dengan jarak paling lama 3 hari. Kalau digabung, keduanya jadi satu transfer: saldo tetap sama, tapi tidak dihitung sebagai pemasukan atau pengeluaran. “Bukan transfer” menyembunyikan pasangan itu sampai Uangku dibuka lagi.</p>
      {pairs.length === 0
        ? <p className="notice" data-testid="transfer-pairs-empty"><span>{hadPairs ? 'Semua pasangan sudah diperiksa.' : 'Tidak ada pasangan yang mungkin transfer saat ini.'}</span></p>
        : <ul className="transfer-pair-list">{pairs.map(pair => {
          const debit = entry(pair.debitId), credit = entry(pair.creditId);
          if (!debit || !credit) return null;
          const currency = wallet(debit.walletId)?.currency ?? 'IDR';
          // MW-293: each button names its own pair, so a screen reader does not hear the same two labels on every card.
          const pairName = `${wallet(debit.walletId)?.name ?? 'dompet'} ke ${wallet(credit.walletId)?.name ?? 'dompet'}, ${formatDate(credit.date)}`;
          return <li key={`${pair.debitId}|${pair.creditId}`} className="transfer-pair" data-testid="transfer-pair">
            <div className="transfer-pair-amount"><strong>{hidden ? maskedMoney(currency) : formatMoney(pair.amount, currency)}</strong>
              {pair.ambiguous && <span className="field-help" data-testid="transfer-pair-ambiguous">Ada catatan lain dengan nominal sama. Pastikan pasangannya benar.</span>}</div>
            <div className="transfer-pair-sides">{side(debit, 'out')}<ArrowRight size={16} aria-hidden="true" />{side(credit, 'in')}</div>
            <div className="transfer-pair-actions">
              <button type="button" className="button secondary small" disabled={busy} aria-label={`Bukan transfer: ${pairName}`} onClick={() => onSkip(pair)}>Bukan transfer</button>
              <button type="button" className="button primary small" disabled={busy} aria-label={`Gabung jadi transfer: ${pairName}`} onClick={() => onJoin(pair)}>Gabung jadi transfer</button>
            </div>
          </li>;
        })}</ul>}
    </div>
    <div className="modal-footer">
      {busy && <span className="field-help" role="status">Sedang menyimpan…</span>}
      <button type="button" className="button secondary" data-autofocus onClick={onClose}>Selesai</button>
    </div>
  </Modal>;
}
