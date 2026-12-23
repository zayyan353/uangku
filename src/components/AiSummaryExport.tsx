import { useState } from 'react';
import { aiSummaryText } from '../lib/aiSummaryText';
import { useReceiptSplits } from '../hooks/useReceiptSplits';
import { useReportExclusions } from '../hooks/useReportExclusions';
import type { Currency } from '../lib/finance';
import type { SourceDocument } from '../lib/sourceModel';
import Modal from './Modal';
import { usePrivacyAmounts } from './PrivacyAmounts';

interface Preview { text: string; status: 'ready' | 'copying' | 'copied' | 'manual' }
const notices = {
  ready: 'Periksa dulu isinya. Uangku tidak mengirim teks ini ke mana pun; kamu yang memilih menempelkannya ke AI.',
  copying: 'Menyalin teks…',
  copied: 'Teks disalin. Tempelkan di percakapan dengan AI pilihanmu.',
  manual: 'Clipboard tidak tersedia. Pilih teks ringkasan untuk salin manual.',
};

function SummaryText({ text }: { text: string }) {
  return <label className="field"><span className="field-label">Teks ringkasan</span>
    <textarea className="field-input" readOnly rows={12} value={text} onFocus={event => event.currentTarget.select()} />
  </label>;
}

export default function AiSummaryExport({ data, currency, month, today, budgets }: {
  data: SourceDocument; currency: Currency; month: string; today: string; budgets?: Readonly<Record<string, number>>;
}) {
  const { hidden } = usePrivacyAmounts();
  const splits = useReceiptSplits().setting ?? undefined;
  const excluded = useReportExclusions().exclusions ?? undefined;
  const [preview, setPreview] = useState<Preview | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [error, setError] = useState('');
  function open() {
    setRevealed(false);
    try {
      setPreview({ text: aiSummaryText(data, { currency, month, today, budgets, splits, excluded }), status: 'ready' });
      setError('');
    } catch (problem) {
      setPreview(null);
      setError(problem instanceof Error ? problem.message : 'Ringkasan belum dapat dibuat.');
    }
  }
  async function copy(current: Preview) {
    const copying: Preview = { ...current, status: 'copying' };
    setPreview(copying);
    let status: Preview['status'];
    try {
      await navigator.clipboard.writeText(current.text);
      status = 'copied';
    } catch {
      status = 'manual';
    }
    // A late clipboard response belongs only to the preview that requested it.
    setPreview(latest => latest === copying ? { ...copying, status } : latest);
    if (status === 'manual') setRevealed(true);
  }
  return <>
    <button type="button" className="button secondary small" onClick={open}>Salin ringkasan untuk AI</button>
    {error && <p className="notice warning" role="status">{error}</p>}
    {preview && <Modal title="Ringkasan untuk AI" onClose={() => setPreview(null)}>
      <div className="modal-body">
        <p role="status" className="field-help">{notices[preview.status]}</p>
        <p className="field-help">Isinya pemasukan, pengeluaran per kategori, selisih, anggaran, dan merchant teratas bulan ini. Tanpa nomor rekening, nomor kartu, catatan pribadi, atau nama orang.</p>
        {hidden && <button type="button" className="button secondary small" aria-expanded={revealed} onClick={() => setRevealed(!revealed)}>
          {revealed ? 'Samarkan kembali teks ringkasan' : 'Tampilkan teks beserta nominal'}
        </button>}
        {(!hidden || revealed) && <SummaryText text={preview.text} />}
      </div>
      <div className="modal-footer">
        <button type="button" className="button secondary" onClick={() => setPreview(null)}>Tutup</button>
        <button type="button" className="button primary" data-autofocus disabled={preview.status === 'copying'} onClick={() => void copy(preview)}>Salin teks</button>
      </div>
    </Modal>}
  </>;
}
