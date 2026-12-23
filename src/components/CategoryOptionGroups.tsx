import type { OrderedCategories } from '../lib/categoryOrder';

/** MW-318/MW-320: a category picker's options, grouped as on the record form when the ledger has history for this kind. */
export default function CategoryOptionGroups({ order: { frequent, rest }, type }: { order: OrderedCategories; type: string }) {
  if (frequent.length === 0) return <>{rest.map(name => <option key={name}>{name}</option>)}</>;
  return <>
    <optgroup label={`Sering dipakai untuk ${type === 'income' ? 'pemasukan' : type === 'movement' ? 'perpindahan dana' : 'pengeluaran'}`}>{frequent.map(name => <option key={name}>{name}</option>)}</optgroup>
    <optgroup label="Kategori lain">{rest.map(name => <option key={name}>{name}</option>)}</optgroup>
  </>;
}
