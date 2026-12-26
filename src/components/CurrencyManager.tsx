import { useMemo, useRef, useState } from 'react';
import { FailureText } from './FailureText';
import { ArrowDown, ArrowUp, Check, Eye, EyeOff, Plus, Search } from 'lucide-react';
import { useDiscardGuard } from '../hooks/useDiscardGuard';
import Modal from './Modal';
import More from './More';
import HowCounted from './HowCounted';
import { useNewLook } from '../hooks/useNewLook';
import { CURRENCY_CATALOG, currencyInfo, currencyName, isEverydayCurrency, type Currency } from '../lib/currencyCatalog';
import { visibleCurrencyCodes } from '../lib/currencySettings';
import type { StoredData } from '../lib/storage';

export default function CurrencyManager({ data, onSave, onView, onClose, disabled = false }: {
  data: StoredData; onSave: (codes: Currency[]) => Promise<boolean>;
  onView: (code: Currency) => void; onClose: () => void; disabled?: boolean;
}) {
  const [initial] = useState(() => visibleCurrencyCodes(data));
  const [codes, setCodes] = useState<Currency[]>(initial);
  const [query, setQuery] = useState('');
  const [choice, setChoice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const newLook = useNewLook();
  const saving = useRef(false);
  const changed = JSON.stringify(codes) !== JSON.stringify(initial);
  const used = useMemo(() => new Map<Currency, number>([...new Set(data.state.wallets.map(wallet => wallet.currency))].map(code => [code, data.state.wallets.filter(wallet => wallet.currency === code).length])), [data.state.wallets]);
  const available = CURRENCY_CATALOG.filter(info => !codes.includes(info.code) && (isEverydayCurrency(info.code) || used.has(info.code)) && `${info.code} ${currencyName(info.code)} ${info.label}`.toLocaleLowerCase('id-ID').includes(query.trim().toLocaleLowerCase('id-ID')));
  const selected = available.some(info => info.code === choice) ? choice as Currency : available[0]?.code;
  const guard = useDiscardGuard(changed, onClose, busy);
  const searching = query.trim().length > 0;
  function move(code: Currency, by: -1 | 1) {
    setCodes(current => {
      const from = current.indexOf(code), to = from + by;
      if (from < 0 || to < 0 || to >= current.length) return current;
      const next = [...current]; [next[from], next[to]] = [next[to], next[from]];
      return next;
    });
  }
  async function save() {
    if (saving.current || disabled) return;
    saving.current = true; setBusy(true); setError('');
    try { if (!await onSave(codes)) setError('Daftar mata uang belum tersimpan. Pilihan tetap ada; periksa status penyimpanan.'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Daftar mata uang belum dapat disimpan.'); }
    finally { saving.current = false; setBusy(false); }
  }
  const row = (code: Currency, visible: boolean) => {
    const info = currencyInfo(code);
    return <li key={code}><div><strong>{code} · {currencyName(code)}</strong><span className="field-help">{newLook ? used.has(code) ? `${used.get(code)} dompet` : '' : <>{info.digits} digit desimal{used.has(code) ? ` · ${used.get(code)} dompet tetap tersimpan` : ''}</>}</span></div><div className="currency-manager-row-actions">{visible && <><button className="icon-button" disabled={busy || codes.indexOf(code) === 0} aria-label={`Naikkan ${code}`} title="Naikkan urutan" onClick={() => move(code, -1)}><ArrowUp size={16} /></button><button className="icon-button" disabled={busy || codes.indexOf(code) === codes.length - 1} aria-label={`Turunkan ${code}`} title="Turunkan urutan" onClick={() => move(code, 1)}><ArrowDown size={16} /></button></>}{visible ? <button className="button secondary small" disabled={busy || codes.length <= 1} aria-label={`Sembunyikan ${code}`} onClick={() => setCodes(current => current.filter(value => value !== code))}><EyeOff size={16} />{!newLook && ' Sembunyikan'}</button> : <button className="button secondary small" disabled={busy} aria-label={`Tampilkan ${code}`} onClick={() => setCodes(current => [...current, code])}><Eye size={16} /> Tampilkan</button>}{used.has(code) && !(newLook && visible) && <button className="button secondary small" disabled={busy || changed} aria-label={`Buka laporan ${code}`} onClick={() => onView(code)}>Buka laporan</button>}</div></li>;
  };
  const about = <p className="notice">Menyembunyikan mata uang hanya mengubah daftar pilihan. Dompet, histori, saldo, dan kurs transaksi tetap tersimpan. Mata uang yang sudah tercatat tetap dapat dibuka laporannya.</p>;
  const order = <p className="field-help">Sisakan setidaknya satu mata uang. Urutan ini dipakai pada tab mata uang; ubah dengan panah naik dan turun.</p>;
  const add = <div className="currency-manager-add"><label className="field"><span className="field-label">Mata uang tambahan</span><select className="select-input" aria-label="Mata uang tambahan" value={selected ?? ''} disabled={busy || !selected} onChange={event => setChoice(event.target.value)}>{!available.length && <option value="">Tidak ada hasil</option>}{available.map(info => <option key={info.code} value={info.code}>{info.code} · {currencyName(info.code)} · {info.digits} desimal</option>)}</select></label><button className="button secondary" disabled={busy || !selected} onClick={() => { if (selected) setCodes(current => [...current, selected]); }}><Plus size={16} /> Tambah mata uang</button></div>;
  return <Modal title="Kelola mata uang" subtitle={newLook ? undefined : 'Atur mata uang yang tampil dan tersedia saat menambah dompet.'} onClose={guard.request}>
    <div className={newLook ? 'modal-body currency-manager is-new' : 'modal-body currency-manager'}>
      {disabled && <p className="notice warning">Penyimpanan belum siap. Selesaikan pemulihan atau konflik pada status penyimpanan sebelum menyimpan daftar ini.</p>}
      {!newLook && about}
      <label className="search-input"><Search size={16} /><input aria-label="Cari mata uang" placeholder="Cari kode atau nama: EUR, JPY…" value={query} disabled={busy} onChange={event => setQuery(event.target.value)} /></label>
      {searching && <ul className="currency-manager-results" aria-label="Hasil pencarian mata uang">{available.slice(0, 8).map(info => <li key={info.code}><span><strong>{info.code}</strong> · {currencyName(info.code)}</span><button className="button secondary small" disabled={busy} aria-label={`Tambah ${info.code}`} onClick={() => setCodes(current => [...current, info.code])}><Plus size={16} /> Tambah</button></li>)}{!available.length && <li className="field-help">Tidak ada mata uang yang cocok, atau sudah ada di daftar tampil.</li>}{available.length > 8 && <li className="field-help">{available.length - 8} hasil lain. Ketik lebih spesifik, atau pilih dari daftar di bawah.</li>}</ul>}
      {!newLook && add}
      {!newLook && <><h3>Daftar tampil · {codes.length}</h3>{order}</>}<ul className="currency-manager-list">{codes.map(code => row(code, true))}</ul>
      {[...used.keys()].some(code => !codes.includes(code)) && <><h3>Tercatat tetapi disembunyikan</h3><ul className="currency-manager-list">{[...used.keys()].filter(code => !codes.includes(code)).map(code => row(code, false))}</ul></>}
      {changed && !newLook && <p className="field-help">Simpan atau batalkan perubahan sebelum membuka laporan.</p>}
      {newLook && <><More label="Mata uang tambahan">{add}</More><HowCounted label="Cara kerjanya">{order}{about}</HowCounted></>}
      {error && <div className="notice error" role="alert"><FailureText text={error} /></div>}
    </div>{guard.prompt}<div className="modal-footer"><button className="button secondary" disabled={busy} onClick={guard.request}>Batal</button><button className="button primary" disabled={busy || disabled} onClick={save}><Check size={16} /> {busy ? 'Menyimpan…' : 'Simpan mata uang'}</button></div>
  </Modal>;
}
