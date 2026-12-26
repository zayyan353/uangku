import { useMemo } from 'react';
import { categoryPickerOrder, type OrderedCategories } from '../lib/categoryOrder';
import type { Entry } from '../lib/finance';
import CategoryOptionGroups from './CategoryOptionGroups';

/** MW-318: like the record form, the picker puts first the categories already used for that kind of entry, so a spending row opens on spending categories, not Gaji. */
export function useQuickOrder(names: readonly string[] | undefined, entries: readonly Entry[]): (type: string) => OrderedCategories {
  return useMemo(() => {
    const usable = (names ?? []).filter(name => name !== 'Belum dikategorikan');
    const byType = new Map<string, OrderedCategories>();
    return (type: string) => byType.get(type) ?? byType.set(type, categoryPickerOrder(usable, entries, type)).get(type)!;
  }, [names, entries]);
}

/** Gives one record its category from its row in the review queue. */
export default function QuickCategory({ entry, label, order, onPick }: { entry: Entry; label: string; order: (type: string) => OrderedCategories; onPick: (entry: Entry, category: string) => void }) {
  return <select className="select-input quick-category" aria-label={`Kategori untuk ${label}`} value="" onChange={event => { if (event.target.value) onPick(entry, event.target.value); }}>
    <option value="" disabled>Pilih kategori…</option><CategoryOptionGroups order={order(entry.type)} type={entry.type} /></select>;
}
