/**
 * MW-198a: an emoji of the owner's choice for a category, shown beside its name in the category report and in place
 * of the arrow in transaction rows. A category without one keeps the built-in look.
 *
 * Kept under its own key, outside the ledger and the category settings, and written into “Cadangkan semuanya”
 * (owner decision of 15 December 2026, “Semuanya ke file cadangan”). The key does not exist until an icon is saved
 * and is removed with the last one. A renamed category loses its icon until one is picked again.
 */
export interface CategoryIcon {
  /** The category's name as in the category settings. */
  name: string;
  /** One emoji. */
  icon: string;
}

export const CATEGORY_ICONS_KEY = 'uangku:category-icons:v1';
export const CATEGORY_ICONS_LIMIT = 16 * 1024;
const MAX_ICONS = 200;
const MAX_NAME = 60;
const FIELDS = 'icon,name';

/** Emoji picks offered in the form; any single emoji can be typed instead. */
export const SUGGESTED_ICONS = ['🍜', '☕', '🛒', '🛍️', '🚌', '🛵', '✈️', '🧾', '📱', '🔁', '💊', '🎓', '🎬', '🏠', '👕', '🎁', '🏦', '💵', '🐱', '💡'] as const;

function invalid(detail = 'format tidak valid.'): Error {
  return new Error(`Ikon kategori: ${detail}`);
}

function plainRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw invalid();
  const record = value as Record<string, unknown>;
  if (Object.getOwnPropertySymbols(record).length) throw invalid();
  for (const key of Object.getOwnPropertyNames(record)) {
    const descriptor = Object.getOwnPropertyDescriptor(record, key)!;
    if (!Object.hasOwn(descriptor, 'value') || !descriptor.enumerable) throw invalid();
  }
  return record;
}

const segmenter = new Intl.Segmenter('id-ID', { granularity: 'grapheme' });

/** The typed text as one emoji, trimmed, or null when it is empty, more than one character, or not an emoji. */
export function cleanIcon(text: string): string | null {
  const value = text.trim();
  if (!value || value.length > 16) return null;
  const parts = [...segmenter.segment(value)];
  return parts.length === 1 && /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(value) ? value : null;
}

/**
 * Validates and normalises the list. Fields are written in one order, so equal lists serialise identically.
 * Unknown fields throw rather than being dropped, so a list from a newer version is never overwritten unseen.
 */
export function validateCategoryIcons(value: unknown): CategoryIcon[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw invalid();
  if (value.length > MAX_ICONS) throw invalid(`paling banyak ${MAX_ICONS} kategori.`);
  const names = new Set<string>();
  const result = value.map((entry: unknown) => {
    const item = plainRecord(entry);
    if (Object.keys(item).sort().join() !== FIELDS) throw invalid('isi tidak dikenal.');
    const { name, icon } = item;
    if (typeof name !== 'string' || !name.trim() || name.trim() !== name || [...name].length > MAX_NAME || /[\u0000-\u001f\u007f]/.test(name)) throw invalid('nama kategori tidak valid.');
    if (names.has(name)) throw invalid(`${name} tercatat dua kali.`);
    names.add(name);
    if (typeof icon !== 'string' || cleanIcon(icon) !== icon) throw invalid(`ikon ${name} harus satu emoji.`);
    return { name, icon } satisfies CategoryIcon;
  });
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > CATEGORY_ICONS_LIMIT) throw invalid('melewati batas 16 KiB.');
  return result;
}

/** Canonical JSON for storage, or null for an empty list: the key is then removed instead of holding "[]". */
export function serializeCategoryIcons(icons: readonly CategoryIcon[]): string | null {
  const checked = validateCategoryIcons([...icons]);
  return checked.length ? JSON.stringify(checked) : null;
}

/** A missing key is an empty list; a corrupt, unknown or oversized value throws, so it is never overwritten unseen. */
export function parseStoredCategoryIcons(raw: string | null): CategoryIcon[] {
  if (raw === null) return [];
  if (raw.length > CATEGORY_ICONS_LIMIT) throw new Error('Ikon kategori tersimpan melewati batas 16 KiB.');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Ikon kategori tersimpan tidak dapat dibaca.'); }
  return validateCategoryIcons(value);
}

/** Sets the icon for `name`, or removes it when `text` is empty. Throws with a message for the form. */
export function setCategoryIcon(icons: readonly CategoryIcon[], name: string, text: string): CategoryIcon[] {
  if (!text.trim()) return validateCategoryIcons(icons.filter(item => item.name !== name));
  const icon = cleanIcon(text);
  if (!icon) throw new Error(`Ikon ${name}: isi satu emoji, misalnya 🍜.`);
  const exists = icons.some(item => item.name === name);
  return validateCategoryIcons(exists ? icons.map(item => item.name === name ? { name, icon } : item) : [...icons, { name, icon }]);
}

/** Name → emoji, for showing. */
export function categoryIconMap(icons: readonly CategoryIcon[]): ReadonlyMap<string, string> {
  return new Map(icons.map(item => [item.name, item.icon]));
}
