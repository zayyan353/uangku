import { ChevronDown } from 'lucide-react';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import { useOwnPage } from '../hooks/useFold';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { currentCurrencyBalances, formatDate, type Currency, type PostingDateIndex, type State } from '../lib/finance';
import { useReferenceRates } from '../hooks/useReferenceRates';
import { estimateReferenceTotal, rateInputText, ratesFromForm, type ReferenceRates } from '../lib/referenceRates';

export default function CurrencyBalances({ state, day, postings, demo = false }: { state: State; day: string; postings: PostingDateIndex; demo?: boolean }) {
  const { hidden } = usePrivacyAmounts();
  const own = useOwnPage();
  const balances = useMemo(() => currentCurrencyBalances(state, day, postings), [state, day, postings]);
  if (!balances.size) return null;
  return <section className="currency-balances" aria-labelledby="currency-balances-title">
    <h2 id="currency-balances-title">Semua mata uang</h2>
    {own ? <p>Rekening dan e-wallet hari ini, termasuk yang diarsipkan.</p> : <p>Saldo aktual {formatDate(day)} · rekening dan e-wallet, termasuk dompet arsip.</p>}
    <dl>{Array.from(balances, ([currency, balance]) => <div key={currency}>
      <dt>{currency}</dt>
      <dd data-amount={hidden ? undefined : balance ?? undefined}>{balance === null ? 'Belum dapat dipastikan' : <PrivateAmount value={balance} currency={currency} />}</dd>
    </div>)}</dl>
    {/* MW-132b: an estimate only, never a balance. The demo does not store rates. */}
    {!demo && balances.size > 1 && <ReferenceTotal balances={balances} />}
  </section>;
}

function inputsFor(settings: ReferenceRates | null, base: Currency, codes: Currency[]): Record<string, string> {
  return Object.fromEntries(codes.map(code => [code,
    settings?.base === base && Object.hasOwn(settings.rates, code) ? rateInputText(settings.rates[code]) : '']));
}

function ReferenceTotal({ balances }: { balances: ReadonlyMap<Currency, number | null> }) {
  const { hidden } = usePrivacyAmounts();
  const { raw, settings, unreadable, save } = useReferenceRates();
  const codes = useMemo(() => Array.from(balances.keys()), [balances]);
  const storedBase = settings?.base ?? codes[0];
  const [base, setBase] = useState<Currency>(storedBase);
  const others = codes.filter(code => code !== base);
  const [inputs, setInputs] = useState(() => inputsFor(settings, base, others));
  const [message, setMessage] = useState<{ kind: 'success' | 'warning'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  // Another tab, a refused save or a removal changes what is stored: the form follows it.
  useEffect(() => {
    setBase(storedBase);
    setInputs(inputsFor(settings, storedBase, codes.filter(code => code !== storedBase)));
  }, [raw]); // eslint-disable-line react-hooks/exhaustive-deps
  const estimate = settings && estimateReferenceTotal(balances, settings);
  // A currency that appeared after the form was filled shows (and keeps) its stored rate until edited.
  const storedText = (code: Currency) => settings?.base === base && Object.hasOwn(settings.rates, code) ? rateInputText(settings.rates[code]) : '';

  function changeBase(next: Currency) {
    setBase(next);
    setInputs(inputsFor(settings, next, codes.filter(code => code !== next)));
    setMessage(null);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const form = ratesFromForm(settings, base, others, inputs);
    if ('invalid' in form) { setMessage({ kind: 'warning', text: `Kurs ${form.invalid} belum valid. Tulis angka tanpa titik ribuan, misalnya 1000 atau 0,0291; pecahan memakai koma.` }); return; }
    const { rates } = form;
    await store({ base, rates }, Object.keys(rates).length ? 'Kurs acuan tersimpan.' : 'Kurs acuan dihapus.');
  }

  async function store(next: ReferenceRates | null, success: string) {
    setBusy(true);
    const error = await save(next);
    setBusy(false);
    setMessage(error ? { kind: 'warning', text: error } : { kind: 'success', text: success });
  }

  return <div className="reference-total">
    {unreadable
      ? <p className="notice warning" data-testid="reference-estimate">Kurs acuan tersimpan tidak dapat dibaca. Nilainya dibiarkan dan tidak ditimpa.</p>
      : estimate && <p className="reference-estimate" data-testid="reference-estimate">
        {estimate.kind === 'ok' ? <>
          <span>Perkiraan total dalam {settings!.base}</span>
          <strong data-amount={hidden ? undefined : estimate.total}>≈ <PrivateAmount value={estimate.total} currency={settings!.base} /></strong>
          <small>Hanya perkiraan dengan kurs acuan yang kamu isi, bukan saldo.</small>
        </> : estimate.kind === 'missing' ? `Perkiraan total belum lengkap: isi kurs ${estimate.currencies.join(', ')} ke ${settings!.base}.`
          : estimate.kind === 'unknown' ? `Perkiraan total belum dapat dihitung karena saldo ${estimate.currencies.join(', ')} belum dapat dipastikan.`
            : 'Perkiraan total terlalu besar untuk ditampilkan.'}
      </p>}
    <details className="reference-rates">
      <summary>{settings ? 'Atur kurs acuan' : 'Perkiraan total dengan kurs acuan'}<ChevronDown size={18} aria-hidden="true" /></summary>
      <form onSubmit={event => void submit(event)}>
        <p className="field-help" id="reference-rates-help">Kurs diketik sendiri dan tidak diperbarui otomatis. Saldo dan catatan tidak diubah; angka ini hanya perkiraan. Kurs tersimpan di browser ini dan ikut file “Cadangkan semuanya”.</p>
        <label className="field">
          <span className="field-label">Mata uang dasar</span>
          <select className="select-input" aria-label="Mata uang dasar" value={base} disabled={unreadable || busy} onChange={event => changeBase(event.target.value as Currency)}>
            {(codes.includes(base) ? codes : [base, ...codes]).map(code => <option key={code} value={code}>{code}</option>)}
          </select>
        </label>
        {others.map(code => <label className="field reference-rate" key={code}>
          <span className="field-label">1 {code} =</span>
          <span className="reference-rate-input">
            <input className="field-input" aria-label={`Kurs 1 ${code} dalam ${base}`} aria-describedby="reference-rates-help" inputMode="decimal" autoComplete="off" maxLength={30}
              placeholder="Belum diisi" disabled={unreadable || busy} value={inputs[code] ?? storedText(code)}
              onChange={event => { const text = event.target.value; setInputs(current => ({ ...current, [code]: text })); setMessage(null); }} />
            <span>{base}</span>
          </span>
        </label>)}
        {message && <p className={`notice ${message.kind}`} role={message.kind === 'warning' ? 'alert' : 'status'}>{message.text}</p>}
        <div className="reference-rate-actions">
          <button type="submit" className="button primary small" disabled={unreadable || busy}>Simpan kurs</button>
          {settings && <button type="button" className="button secondary small" disabled={busy} onClick={() => void store(null, 'Kurs acuan dihapus.')}>Hapus semua kurs</button>}
        </div>
      </form>
    </details>
  </div>;
}
