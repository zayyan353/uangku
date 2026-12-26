import { useId, useMemo, useState } from 'react';
import { currencyScale } from '../lib/currencyCatalog';
import { formatDate, type Currency } from '../lib/finance';
import { needsWantsSplit, setNeedsWants, shareOfIncome, type NeedsWantsKind, type NeedsWantsSplit } from '../lib/needsWants';
import { useNeedsWants } from '../hooks/useNeedsWants';
import { PrivateAmount, usePrivacyAmounts } from './PrivacyAmounts';
import HowCounted from './HowCounted';
import { useOwnPage } from '../hooks/useFold';

interface Props {
  demo: boolean;
  currency: Currency;
  /** Confirmed income and confirmed expense by category of the month shown, from its cashflow report. */
  income: number;
  totals: ReadonlyArray<readonly [string, number]>;
  /** MW-220b: the pay period the figures cover, when a payday is set; otherwise the calendar month. */
  period?: { start: string; end: string };
}

/** MW-220a "Pembagian 50/30/20": this month's needs, wants and what is left against 50%, 30% and 20% of its income. */
export default function NeedsWantsCard(props: Props) {
  if (props.demo) return null;
  return <NeedsWantsBody {...props} />;
}

const KIND_LABEL: Record<NeedsWantsKind, string> = { need: 'Kebutuhan', want: 'Keinginan' };

function NeedsWantsBody({ currency, income, totals, period }: Props) {
  const { hidden } = usePrivacyAmounts();
  const stored = useNeedsWants();
  const [pending, setPending] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);
  // Opens by itself only when nothing was marked at first; it then stays as the owner leaves it while marking.
  const [editOpen, setEditOpen] = useState(() => stored.marks.length === 0);
  const result = useMemo<{ value?: NeedsWantsSplit; error?: string }>(() => {
    try { return { value: needsWantsSplit(income, totals, stored.marks, currencyScale(currency)) }; }
    catch (error) { return { error: error instanceof Error ? error.message : 'Pembagian 50/30/20 belum dapat dihitung.' }; }
  }, [income, totals, stored.marks, currency]);
  const kinds = new Map(stored.marks.map(mark => [mark.name, mark.kind]));
  const spent = totals.filter(([, amount]) => amount > 0);
  async function mark(name: string, kind: NeedsWantsKind | null) {
    setPending(name);
    setMessage(null);
    try {
      await stored.save(setNeedsWants(stored.marks, name, kind));
      setMessage({ text: kind ? `${name} sekarang dihitung sebagai ${KIND_LABEL[kind].toLowerCase()}.` : `${name} belum dipilih lagi.`, failed: false });
    } catch (reason) {
      setMessage({ text: reason instanceof Error ? reason.message : 'Pilihan belum tersimpan.', failed: true });
    } finally { setPending(null); }
  }
  const value = result.value;
  const own = useOwnPage();
  return <section className="panel needs-wants-card" aria-labelledby="needs-wants-title" data-testid="needs-wants">
    <h2 className="stat-label" id="needs-wants-title">Pembagian 50/30/20</h2>
    {result.error && <p className="notice warning" role="alert">{result.error}</p>}
    {period && <p className="stat-foot" data-testid="needs-wants-period">Periode gajian {formatDate(period.start)} sampai {formatDate(period.end)}.</p>}
    {value && income === 0 && <p className="stat-foot">Belum ada pemasukan {currency} terkonfirmasi {period ? 'di periode ini' : 'bulan ini'}. Setelah ada, pengeluaranmu dibandingkan dengan 50% untuk kebutuhan, 30% untuk keinginan, dan 20% untuk ditabung.</p>}
    {value && income > 0 && <SplitRows value={value} currency={currency} hidden={hidden} periodWord={period ? 'periode ini' : 'bulan ini'} />}
    {value && value.unsorted > 0 && <p className="field-help" data-testid="needs-wants-unsorted">
      {own ? <>Pengeluaran <PrivateAmount value={value.unsorted} currency={currency} /> dari {value.unsortedNames.length} kategori belum dipilih.</>
        : <>Pengeluaran <PrivateAmount value={value.unsorted} currency={currency} /> dari {value.unsortedNames.length} kategori belum dipilih, jadi belum masuk kebutuhan atau keinginan: {value.unsortedNames.join(', ')}.</>}</p>}
    {spent.length > 0 && <details className="needs-wants-edit" open={editOpen} onToggle={event => setEditOpen(event.currentTarget.open)}>
      <summary>Pilih kebutuhan dan keinginan</summary>
      {stored.error && <p className="notice warning" role="alert">{stored.error}</p>}
      <ul className="needs-wants-list">{spent.map(([name]) => <KindPick key={name} name={name} kind={kinds.get(name) ?? null}
        disabled={pending !== null || !!stored.error} onChange={kind => void mark(name, kind)} />)}</ul>
      <HowCounted label="Soal pilihannya"><p className="field-help">Kategori {period ? 'periode ini' : 'bulan ini'} yang ada pengeluarannya. Pilihan berlaku di semua bulan dan mata uang, dan ikut ke “Cadangkan semuanya”.</p></HowCounted>
    </details>}
    {message && <p className={message.failed ? 'notice warning' : 'field-help'} role={message.failed ? 'alert' : 'status'} data-testid="needs-wants-message">{message.text}</p>}
  </section>;
}

function KindPick({ name, kind, disabled, onChange }: { name: string; kind: NeedsWantsKind | null; disabled: boolean; onChange: (kind: NeedsWantsKind | null) => void }) {
  const id = useId();
  return <li className="needs-wants-pick">
    <label htmlFor={id}>{name}</label>
    <select id={id} className="select-input" value={kind ?? ''} disabled={disabled} onChange={event => onChange(event.target.value === 'need' || event.target.value === 'want' ? event.target.value : null)}>
      <option value="">Belum dipilih</option>
      <option value="need">Kebutuhan</option>
      <option value="want">Keinginan</option>
    </select>
  </li>;
}

function SplitRows({ value, currency, hidden, periodWord }: { value: NeedsWantsSplit; currency: Currency; hidden: boolean; periodWord: string }) {
  const shown = (amount: number) => hidden ? undefined : amount;
  const rows = [
    { key: 'need', name: 'Kebutuhan', target: 50, amount: value.needs, limit: value.targets.needs, saving: false },
    { key: 'want', name: 'Keinginan', target: 30, amount: value.wants, limit: value.targets.wants, saving: false },
    { key: 'saved', name: 'Ditabung', target: 20, amount: value.saved, limit: value.targets.saved, saving: true },
  ];
  return <>
    <p className="stat-foot">Dari pemasukan terkonfirmasi {periodWord} <span data-testid="needs-wants-income" data-amount={shown(value.income)}><PrivateAmount value={value.income} currency={currency} /></span>.</p>
    <ul className="needs-wants-rows">{rows.map(row => {
      const share = shareOfIncome(Math.max(row.amount, 0), value.income) ?? 0;
      const gap = row.saving ? row.limit - row.amount : row.amount - row.limit;
      return <li key={row.key} data-testid={`needs-wants-${row.key}`} data-amount={shown(row.amount)}>
        <div className="needs-wants-head"><strong>{row.name}</strong><span>{row.saving && row.amount < 0 ? 'Minus' : `${share}%`} · target {row.target}%</span></div>
        <meter className="storage-meter needs-wants-meter" aria-label={`${row.name}, ${share}% dari pemasukan`} min={0} max={100}
          value={Math.min(share, 100)} {...(row.saving ? { low: row.target, optimum: 100 } : { high: row.target, optimum: 0 })} />
        <p className="needs-wants-note">{row.saving && row.amount < 0
          ? <>Pengeluaran melebihi pemasukan <PrivateAmount value={-row.amount} currency={currency} />.</>
          : <><PrivateAmount value={row.amount} currency={currency} /> dari target <PrivateAmount value={row.limit} currency={currency} />{gap > 0
            ? <>, {row.saving ? 'kurang' : 'lewat'} <PrivateAmount value={gap} currency={currency} />.</>
            : row.saving && gap < 0 ? <>, lebih <PrivateAmount value={-gap} currency={currency} /> di atas target.</>
            : row.saving ? <>, pas di target.</> : <>, masih sesuai.</>}</>}</p>
      </li>;
    })}</ul>
  </>;
}
