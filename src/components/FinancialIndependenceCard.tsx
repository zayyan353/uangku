import { useId, useMemo, useState, type FormEvent } from 'react';
import { FI_MIN_MONTHS, fiContributions, financialIndependenceTarget } from '../lib/financialIndependence';
import { useReportExclusions } from '../hooks/useReportExclusions';
import { formatDate, type Currency } from '../lib/finance';
import { monthLabel } from '../lib/historyView';
import { applyInvestmentInput, crossoverProjection, investmentInput, returnAfterInflation, returnPercentText, type CrossoverProjection, type InvestmentValue } from '../lib/investmentValues';
import { percentText, personalInflation } from '../lib/personalInflation';
import type { SourceDocument } from '../lib/sourceModel';
import type { PostingContext } from '../lib/transferPostings';
import { useInvestmentValues } from '../hooks/useInvestmentValues';
import FiScenario from './FiScenario';
import MoneyEcho from './MoneyEcho';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import HowCounted from './HowCounted';
import PlanHero from './PlanHero';
import { useOwnPage } from '../hooks/useFold';

/** MW-159a: a rough financial-independence number per currency, read-only. MW-159b: the owner's investment value against it. */
export default function FinancialIndependenceCard({ data, currency, today, postings }: { data: SourceDocument; currency: Currency; today: string; postings?: PostingContext }) {
  const { hidden } = usePrivacyAmounts();
  const excluded = useReportExclusions().exclusions ?? undefined;
  const result = useMemo(() => {
    try { return financialIndependenceTarget(data, currency, today, excluded); } catch { return null; }
  }, [data, currency, today, excluded]);
  const months = result?.months ?? [];
  const range = months.length ? `${monthLabel(months[0])}–${monthLabel(months[months.length - 1])}` : '';

  const own = useOwnPage();
  return <section className="panel fi-target" aria-labelledby="fi-target-title" data-testid="fi-target">
    <h2 className="stat-label" id="fi-target-title">Angka kebebasan finansial</h2>
    {own && result?.target != null ? <PlanHero label="Modal yang dibutuhkan" testId="fi-target-value" amount={result.target} value={<PrivateAmount value={result.target} currency={currency} />} />
      : <strong className={`stat-value${result?.target == null ? ' is-empty' : ''}`} data-testid="fi-target-value" data-amount={hidden || result?.target == null ? undefined : result.target}>
      {!result ? 'Belum dapat dihitung' : result.target === null ? 'Belum cukup data' : <PrivateAmount value={result.target} currency={currency} />}
    </strong>}
    {result?.monthlyMedian == null && result && <p className="stat-foot" data-testid="fi-target-basis">Butuh catatan minimal {FI_MIN_MONTHS} bulan penuh di rekening {currency}{months.length ? `; baru ${months.length} bulan` : ''}.</p>}
    <HowCounted note="Modal yang cukup buat hidup dari 4% setahun. Patokan kasar, bukan saran keuangan.">
      {result?.monthlyMedian != null && <p className="stat-foot" data-testid="fi-target-basis" data-amount={hidden ? undefined : result.monthlyMedian}>Median pengeluaran bulanan <PrivateAmount value={result.monthlyMedian} currency={currency} /> dari {months.length} bulan penuh ({range}) × 12 ÷ 4%.</p>}
      <p className="stat-foot">Kira-kira modal yang cukup menutup pengeluaran rutinmu bila setiap tahun ditarik 4% darinya. Hanya pengeluaran terkonfirmasi di rekening dan e-wallet {currency}; kategori Investasi tidak dihitung sebagai biaya hidup. Patokan kasar, bukan saran keuangan.</p>
    </HowCounted>
    {result?.months.length ? <ContributionPart data={data} currency={currency} today={today} /> : null}
    {/* The two parts below start afresh for another currency. As neighbours they need keys of their own: with the same one
        React keeps an old copy of the first on the page. */}
    {data.demo
      ? <p className="stat-foot fi-investment-demo">Nilai investasi bisa dicatat setelah kamu memakai data sendiri.</p>
      : <InvestmentPart key={`investasi-${currency}`} data={data} postings={postings} currency={currency} today={today} monthlySpending={result?.monthlyMedian ?? null} />}
    {result?.monthlyMedian != null && result.monthlyMedian > 0 && <FiScenario key={`skenario-${currency}`} demo={data.demo} currency={currency} today={today} monthlySpending={result.monthlyMedian} />}
  </section>;
}

const percent = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2, minimumFractionDigits: 0 });

/** MW-230a: what each counted month put toward the number above: income minus living spending. Folded until asked. */
function ContributionPart({ data, currency, today }: { data: SourceDocument; currency: Currency; today: string }) {
  const { hidden } = usePrivacyAmounts();
  const [open, setOpen] = useState(false);
  const id = useId();
  const excluded = useReportExclusions().exclusions ?? undefined;
  const result = useMemo(() => {
    if (!open) return null;
    try { return { value: fiContributions(data, currency, today, excluded) }; }
    catch (error) { return { error: error instanceof Error ? error.message : 'Kontribusi belum dapat dihitung.' }; }
  }, [open, data, currency, today, excluded]);
  return <div className="fi-contributions" data-testid="fi-contributions">
    <button type="button" className="text-link" aria-expanded={open} aria-controls={id} onClick={() => setOpen(value => !value)}>
      {open ? 'Sembunyikan kontribusi per bulan' : 'Lihat kontribusi per bulan'}</button>
    <div id={id} hidden={!open}>{result && (result.value ? <>
      <p className="stat-foot" data-testid="fi-contributions-total" data-amount={hidden ? undefined : result.value.total} data-average={hidden || result.value.average === null ? undefined : result.value.average}>
        {`Total ${result.value.rows.length} bulan `}<PrivateAmount value={result.value.total} currency={currency} />{', rata-rata '}<PrivateAmount value={result.value.average ?? 0} currency={currency} />{' per bulan. Kontribusi = pemasukan dikurangi biaya hidup; uang yang masuk kategori Investasi ikut dihitung sebagai disisihkan.'}
      </p>
      <ul className="routine-list fi-contribution-list">{result.value.rows.map(row =>
        <li key={row.month} className={row.saved < 0 ? 'is-negative' : undefined} data-testid="fi-contribution-row" data-month={row.month}
          data-amount={hidden ? undefined : row.saved} data-share={hidden || row.shareBp === null ? undefined : row.shareBp}>
          <span className="routine-name"><strong>{monthLabel(row.month)}</strong>
            <span>{'Pemasukan '}<PrivateAmount value={row.income} currency={currency} />{' · biaya hidup '}<PrivateAmount value={row.living} currency={currency} />
              {row.invested > 0 && <>{' · investasi '}<PrivateAmount value={row.invested} currency={currency} /></>}</span></span>
          <span className="fi-contribution-value"><strong>{row.saved < 0 ? 'Minus ' : ''}<PrivateAmount value={Math.abs(row.saved)} currency={currency} /></strong>
            {!hidden && row.shareBp !== null && <small>{`${percent.format(row.shareBp / 100)}% dari target`}</small>}</span>
        </li>)}</ul>
    </> : <p className="notice warning" role="alert">{result.error}</p>)}</div>
  </div>;
}

/** The owner's own estimate, kept apart from the ledger; nothing here records or changes an entry. */
function InvestmentPart({ data, postings, currency, today, monthlySpending }: { data: SourceDocument; postings?: PostingContext; currency: Currency; today: string; monthlySpending: number | null }) {
  const { hidden } = usePrivacyAmounts();
  const investments = useInvestmentValues();
  const item = Object.hasOwn(investments.values, currency) ? investments.values[currency] : undefined;
  const [form, setForm] = useState<{ value: string; returnPct: string; nominalPct: string; base: string | null } | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const projection = useMemo(() => {
    if (!item || monthlySpending === null) return null;
    try { return crossoverProjection(item.value, item.returnBp, monthlySpending); } catch { return null; }
  }, [item, monthlySpending]);

  function open() {
    setForm({ ...investmentInput(investments.values, currency), nominalPct: '', base: investments.raw });
    setMessage(null);
  }
  async function store(valueText: string, returnText: string) {
    if (!form || pending) return;
    let next;
    try { next = applyInvestmentInput(investments.values, currency, valueText, returnText, today); }
    catch (error) { setMessage({ text: error instanceof Error ? error.message : 'Isian belum dapat dibaca.', ok: false }); return; }
    setPending(true);
    try {
      await investments.save(next, form.base);
      setForm(null);
      setMessage({ text: Object.hasOwn(next, currency) ? 'Nilai investasi tersimpan di browser ini.' : 'Nilai investasi dihapus dari browser ini.', ok: true });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Nilai investasi belum tersimpan.', ok: false });
    } finally { setPending(false); }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (form) void store(form.value, form.returnPct);
  }

  return <div className="fi-investment" data-testid="fi-investment">
    <h3 className="forecast-heading">Nilai investasi dan titik crossover</h3>
    {investments.error && <p className="notice warning" role="alert">{investments.error}</p>}
    {item && <InvestmentSummary item={item} currency={currency} today={today} monthlySpending={monthlySpending} projection={projection} hidden={hidden} />}
    {!item && !form && !investments.error && <p className="stat-foot">Catat perkiraan nilai investasimu (reksa dana, saham, deposito) untuk melihat kapan 4% setahun darinya bisa menutup pengeluaran bulanan.</p>}
    {form ? <form className="fi-investment-form" onSubmit={submit} noValidate>
      <label className="field"><span className="field-label">Nilai investasi sekarang ({currency})</span>
        <input className="field-input" aria-label={`Nilai investasi sekarang (${currency})`} inputMode="decimal" autoComplete="off" maxLength={24} placeholder="Contoh: 50.000.000" value={form.value} disabled={pending}
          onChange={event => { setForm({ ...form, value: event.target.value }); setMessage(null); }} />
        <MoneyEcho text={form.value} currency={currency} /></label>
      <label className="field"><span className="field-label">Perkiraan imbal hasil per tahun setelah inflasi (%)</span>
        <input className="field-input" aria-label="Perkiraan imbal hasil per tahun setelah inflasi (%)" inputMode="decimal" autoComplete="off" maxLength={6} placeholder="Contoh: 3" value={form.returnPct} disabled={pending}
          onChange={event => { setForm({ ...form, returnPct: event.target.value }); setMessage(null); }} /></label>
      <RealReturnHelper data={data} postings={postings} currency={currency} today={today} disabled={pending} nominal={form.nominalPct}
        onNominal={nominalPct => { setForm({ ...form, nominalPct }); setMessage(null); }}
        onFill={(returnPct, text) => { setForm({ ...form, returnPct }); setMessage({ text, ok: true }); }}
        onError={text => setMessage({ text, ok: false })} />
      <HowCounted label="Yang perlu kamu tahu"><p className="field-help">Tersimpan di browser ini, terpisah dari catatan transaksi, dan ikut file “Cadangkan semuanya”. Uangku tidak menghubungi bank atau aplikasi investasi; ketik ulang bila nilainya berubah.</p></HowCounted>
      <div className="fi-investment-actions">
        <button type="submit" className="button primary small" disabled={pending}>Simpan nilai</button>
        <button type="button" className="button ghost small" disabled={pending} onClick={() => { setForm(null); setMessage(null); }}>Batal</button>
        {item && <button type="button" className="button ghost small" disabled={pending} onClick={() => void store('', '')}>Hapus nilai</button>}
      </div>
    </form> : !investments.error && <button type="button" className="button secondary small" onClick={open}>{item ? 'Ubah nilai investasi' : 'Catat nilai investasi'}</button>}
    {message && <p className={`notice ${message.ok ? 'success' : 'warning'}`} role={message.ok ? 'status' : 'alert'} data-testid="fi-investment-message">{message.text}</p>}
  </div>;
}

/**
 * MW-202b: fills the after-inflation return from a return before inflation minus the owner's personal inflation,
 * only when they press the button. Nothing is saved until they press "Simpan nilai".
 */
function RealReturnHelper({ data, postings, currency, today, disabled, nominal, onNominal, onFill, onError }: {
  data: SourceDocument; postings?: PostingContext; currency: Currency; today: string; disabled: boolean; nominal: string;
  onNominal: (text: string) => void; onFill: (returnPct: string, message: string) => void; onError: (message: string) => void;
}) {
  const excluded = useReportExclusions().exclusions ?? undefined;
  const inflation = useMemo(() => {
    try { return personalInflation(data, currency, today, postings, excluded)?.annual ?? null; } catch { return null; }
  }, [data, currency, today, postings, excluded]);
  if (inflation === null) return null;
  const rate = percentText(inflation);
  function fill() {
    try {
      const bp = returnAfterInflation(nominal, inflation!);
      const text = returnPercentText(bp);
      onFill(text, `Imbal hasil setelah inflasi diisi ${text}%: ${nominal.trim().replace(/\s*%$/, '')}% dikurangi inflasi pribadi ${rate}. Periksa, lalu simpan.`);
    } catch (error) { onError(error instanceof Error ? error.message : 'Imbal hasil belum dapat dihitung.'); }
  }
  return <div className="fi-real-return" data-testid="fi-real-return" data-inflation={Math.round(inflation * 10_000)}>
    <label className="field"><span className="field-label">Imbal hasil sebelum inflasi (%), bila ingin dihitungkan</span>
      <input className="field-input" aria-label="Imbal hasil sebelum inflasi (%)" inputMode="decimal" autoComplete="off" maxLength={7} placeholder="Contoh: 15" value={nominal} disabled={disabled}
        onChange={event => onNominal(event.target.value)} /></label>
    <button type="button" className="button secondary small" disabled={disabled || !nominal.trim()} onClick={fill}>Kurangi inflasi pribadi {rate}</button>
  </div>;
}

function InvestmentSummary({ item, currency, today, monthlySpending, projection, hidden }: { item: InvestmentValue; currency: Currency; today: string; monthlySpending: number | null; projection: CrossoverProjection | null; hidden: boolean }) {
  // Years count from the day the value was typed; for a value typed in an earlier year, "lagi" (from now) would be too long.
  const recent = item.asOf.slice(0, 4) === today.slice(0, 4);
  const shown = (value: number) => hidden ? undefined : value;
  const percent = `${(item.returnBp / 100).toLocaleString('id-ID', { maximumFractionDigits: 2 })}%`;
  const income = projection?.points[0]?.monthlyIncome;
  const year = projection?.crossoverYear ?? null;
  return <>
    <dl className="forecast-steps">
      <div><dt>Nilai investasi · dicatat {formatDate(item.asOf)}</dt><dd data-testid="fi-investment-value" data-amount={shown(item.value)}><PrivateAmount value={item.value} currency={currency} /></dd></div>
      {income !== undefined && <div><dt>4% setahun ÷ 12 · penghasilan pasif per bulan</dt><dd data-testid="fi-investment-income" data-amount={shown(income)}><PrivateAmount value={income} currency={currency} /></dd></div>}
    </dl>
    {monthlySpending === null || !projection
      ? <p className="stat-foot" data-testid="fi-crossover">Titik crossover muncul setelah angka kebebasan finansial di atas bisa dihitung.</p>
      : <>
        <p className="fi-crossover" data-testid="fi-crossover" data-year={year ?? undefined}>{year === 0
          ? 'Sudah tercapai: 4% setahun dari nilai investasimu sudah menutup median pengeluaran bulanan.'
          : year === null
            ? `Belum tercapai dalam ${projection.points.length - 1} tahun dengan imbal hasil ${percent} per tahun tanpa setoran baru.`
            : `Perkiraan titik crossover: ${year} tahun ${recent ? 'lagi' : 'sejak nilai dicatat'} (sekitar ${Number(item.asOf.slice(0, 4)) + year}) dengan imbal hasil ${percent} per tahun tanpa setoran baru.`}</p>
        {!hidden && <CrossoverChart projection={projection} monthlySpending={monthlySpending} currency={currency} recent={recent} />}
        <p className="stat-foot">Garis penuh: nilai investasi × 4% ÷ 12 bila tumbuh {percent} per tahun. Garis putus-putus: median pengeluaran bulanan di atas, dianggap tetap karena imbal hasilnya sudah setelah inflasi. Perkiraan kasar, bukan janji hasil investasi.</p>
      </>}
  </>;
}

const CHART_W = 320, CHART_H = 120;

function CrossoverChart({ projection, monthlySpending, currency, recent }: { projection: CrossoverProjection; monthlySpending: number; currency: Currency; recent: boolean }) {
  const last = projection.points.length - 1;
  const horizon = Math.min(last, projection.crossoverYear === null ? 30 : Math.max(10, projection.crossoverYear + 5));
  const points = projection.points.slice(0, horizon + 1);
  const top = Math.max(monthlySpending, ...points.map(point => point.monthlyIncome), 1) * 1.1;
  const x = (year: number) => horizon ? year / horizon * CHART_W : 0;
  const y = (amount: number) => CHART_H - amount / top * CHART_H;
  const line = points.map(point => `${x(point.year).toFixed(1)},${y(point.monthlyIncome).toFixed(1)}`).join(' ');
  const cross = projection.crossoverYear !== null && projection.crossoverYear <= horizon ? projection.crossoverYear : null;
  const label = cross === null
    ? `Grafik ${horizon} tahun: penghasilan pasif per bulan dari investasi ${currency} belum menyentuh median pengeluaran bulanan.`
    : `Grafik ${horizon} tahun: penghasilan pasif per bulan dari investasi ${currency} menyentuh median pengeluaran bulanan pada tahun ke-${cross}.`;
  return <figure className="fi-chart" data-testid="fi-chart" data-horizon={horizon}>
    <svg viewBox={`0 0 ${CHART_W} ${CHART_H}`} preserveAspectRatio="none" role="img" aria-label={label}>
      <line className="fi-chart-spending" x1="0" x2={CHART_W} y1={y(monthlySpending)} y2={y(monthlySpending)} vectorEffect="non-scaling-stroke" />
      {cross !== null && <line className="fi-chart-cross" x1={x(cross)} x2={x(cross)} y1="0" y2={CHART_H} vectorEffect="non-scaling-stroke" />}
      <polyline className="fi-chart-income" points={line} vectorEffect="non-scaling-stroke" />
    </svg>
    <figcaption className="fi-chart-axis"><span>{recent ? 'Sekarang' : 'Saat dicatat'}</span><span>{horizon} tahun {recent ? 'lagi' : 'sesudahnya'}</span></figcaption>
  </figure>;
}
