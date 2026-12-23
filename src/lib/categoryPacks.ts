import { validateCategorySettings, type CategorySettings } from './categorySettings';

/**
 * MW-338a (idea 105) “Paket kategori siap pakai”: ready-made category names for a student, a worker or someone living
 * abroad, added to the category form in one tap. Only names are added; nothing already there is changed or removed,
 * and saving still goes through “Simpan pengaturan”.
 */
export type CategoryPackId = 'pelajar' | 'pekerja' | 'perantau';
interface CategoryPack { id: CategoryPackId; label: string; names: readonly string[] }

export const CATEGORY_PACKS: readonly CategoryPack[] = [
  { id: 'pelajar', label: 'Pelajar', names: ['Biaya kuliah', 'Buku & alat tulis', 'Fotokopi & cetak', 'Kegiatan kampus', 'Uang saku', 'Kiriman keluarga'] },
  { id: 'pekerja', label: 'Pekerja', names: ['Makan siang kerja', 'Transport kerja', 'Perlengkapan kerja', 'Tip', 'Bonus', 'Lembur'] },
  { id: 'perantau', label: 'Perantau', names: ['Izin tinggal', 'Tiket pulang', 'Kirim uang ke keluarga', 'Biaya kirim uang', 'Kartu SIM & roaming', 'Kiriman keluarga'] },
];
/** Settings hold at most this many category names. */
const MAX_NAMES = 100;

/** Adds the pack's names that are not there yet, compared without case. Throws when the names would pass 100. */
export function addCategoryPack(settings: CategorySettings, id: CategoryPackId): { settings: CategorySettings; added: number; label: string } {
  const pack = CATEGORY_PACKS.find(item => item.id === id);
  if (!pack) throw new Error('Paket kategori tidak dikenal.');
  const seen = new Set(settings.names.map(name => name.toLocaleLowerCase('id-ID')));
  const missing = pack.names.filter(name => !seen.has(name.toLocaleLowerCase('id-ID')));
  if (settings.names.length + missing.length > MAX_NAMES) throw new Error(`Paket ${pack.label} butuh ${missing.length} tempat, tetapi kategori paling banyak ${MAX_NAMES}. Hapus beberapa kategori dulu.`);
  return { settings: validateCategorySettings({ ...settings, names: [...settings.names, ...missing] }), added: missing.length, label: pack.label };
}
