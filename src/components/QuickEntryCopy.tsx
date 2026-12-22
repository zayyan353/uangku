import { Copy } from 'lucide-react';
import { useState } from 'react';
import { quickEntryAddress } from '../lib/quickEntry';

const KINDS = [
  { type: 'expense', label: 'pengeluaran', button: 'Salin alamat pengeluaran' },
  { type: 'income', label: 'pemasukan', button: 'Salin alamat pemasukan' },
] as const;

/**
 * MW-185b: copy the quick-entry address from the Panduan, so it never has to be typed into the Shortcuts app.
 * When the browser refuses the clipboard, the address is shown in a read-only box to copy by hand.
 * Nothing is saved.
 */
export default function QuickEntryCopy() {
  const [result, setResult] = useState<{ label: string; address: string; copied: boolean } | null>(null);
  async function copy(type: 'expense' | 'income', label: string) {
    const address = quickEntryAddress(window.location, type);
    let copied = true;
    try {
      await navigator.clipboard.writeText(address);
    } catch {
      copied = false;
    }
    setResult({ label, address, copied });
  }
  return <div className="quick-entry-copy" data-testid="quick-entry-copy">
    <div className="quick-entry-copy-actions">{KINDS.map(kind =>
      <button key={kind.type} type="button" className="button secondary small" onClick={() => void copy(kind.type, kind.label)}>
        <Copy size={16} aria-hidden="true" /> {kind.button}
      </button>)}
    </div>
    {result && <p className="field-help" role="status">{result.copied
      ? `Alamat ${result.label} disalin. Tempel di aksi Buka URL, lalu tambah &nominal=… atau &kategori=… kalau perlu.`
      : `Browser tidak mengizinkan menyalin. Salin manual alamat ${result.label} di bawah.`}</p>}
    {result && !result.copied && <input className="quick-entry-copy-address" readOnly aria-label={`Alamat Catat cepat ${result.label}`}
      value={result.address} onFocus={event => event.currentTarget.select()} />}
  </div>;
}
