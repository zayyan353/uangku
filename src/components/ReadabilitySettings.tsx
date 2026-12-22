import { TEXT_SIZE_LABELS, type Readability, type TextSize } from '../lib/readability';

/** MW-217a: text size and high contrast, in the account menu next to the nickname. */
export default function ReadabilitySettings({ value, onChange }: { value: Readability; onChange: (next: Partial<Readability>) => void }) {
  return <div className="account-readability" data-testid="readability">
    <label className="account-readability-size"><span>Ukuran huruf</span>
      <select className="field-input" aria-label="Ukuran huruf" value={value.textSize} onChange={event => onChange({ textSize: event.target.value as TextSize })}>
        {(Object.keys(TEXT_SIZE_LABELS) as TextSize[]).map(size => <option key={size} value={size}>{TEXT_SIZE_LABELS[size]}</option>)}
      </select>
    </label>
    <label className="account-readability-contrast"><input type="checkbox" checked={value.contrast} onChange={event => onChange({ contrast: event.target.checked })} /><span>Kontras tinggi</span></label>
    <small>Garis dan teks pendamping dibuat lebih tegas. Hanya tersimpan di browser ini, tidak ikut cadangan.</small>
  </div>;
}
