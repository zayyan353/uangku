/**
 * MW-326a (idea 49): the screen language. Indonesian is the source text everywhere in the code; English and
 * Turkish are dictionaries keyed by that source text (see translateText). A device preference like the theme,
 * so it stays out of the backup file.
 */
export type Language = 'id' | 'en' | 'tr';
export const LANGUAGE_KEY = 'uangku:language:v1';

export function sanitizeLanguage(value: unknown): Language {
  return value === 'en' || value === 'tr' ? value : 'id';
}

export function readLanguage(): Language {
  try { return sanitizeLanguage(globalThis.localStorage?.getItem(LANGUAGE_KEY)); }
  catch { return 'id'; }
}

export function writeLanguage(value: Language): boolean {
  try {
    if (!globalThis.localStorage) return false;
    const clean = sanitizeLanguage(value);
    if (clean === 'id') globalThis.localStorage.removeItem(LANGUAGE_KEY);
    else globalThis.localStorage.setItem(LANGUAGE_KEY, clean);
    return true;
  } catch { return false; }
}

/** MW-326c: each language in its own name, so a reader who cannot read the current screen language still finds theirs. */
export const LANGUAGE_NAMES: Record<Language, string> = { id: 'Bahasa Indonesia', en: 'English', tr: 'Türkçe' };

const DATE_LOCALES: Record<Language, string> = { id: 'id-ID', en: 'en-US', tr: 'tr-TR' };

/**
 * MW-326c: the locale for dates (month and weekday names). Read once per page load; choosing a language reloads
 * the page, so formatters made when a module loads stay right. Numbers keep the Indonesian format everywhere,
 * because amounts are typed and read back that way.
 */
export function dateLocale(language: Language = readLanguage()): string {
  return DATE_LOCALES[language];
}

/** Source text → translation. A key may hold {0}, {1}… for the parts that change, like a count or a name. */
export type Dictionary = Readonly<Record<string, string>>;

interface Pattern { test: RegExp; out: string; slots: number[]; weight: number }
export interface CompiledDictionary { exact: Map<string, string>; patterns: Pattern[] }

const SLOT = /\{(\d+)\}/g;
/** Fixed text shorter than this marks a pattern as short. */
const SHORT_PATTERN = 16;
const wordCount = (text: string) => text.split(/\s+/).filter(word => /\p{L}{2}/u.test(word)).length;
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Keys without a slot become an exact lookup; keys with one become an anchored pattern, longest literal first. */
export function compileDictionary(dictionary: Dictionary): CompiledDictionary {
  const exact = new Map<string, string>();
  const patterns: Pattern[] = [];
  for (const [source, target] of Object.entries(dictionary)) {
    if (!target) continue;
    if (!SLOT.test(source)) { exact.set(source, target); continue; }
    SLOT.lastIndex = 0;
    const slots: number[] = [];
    let body = '';
    let last = 0;
    for (const match of source.matchAll(SLOT)) {
      body += escape(source.slice(last, match.index)) + '([\\s\\S]+?)';
      slots.push(Number(match[1]));
      last = match.index + match[0].length;
    }
    body += escape(source.slice(last));
    const weight = source.replace(SLOT, '').length;
    patterns.push({ test: new RegExp(`^${body}$`), out: target, slots, weight });
  }
  patterns.sort((a, b) => b.weight - a.weight);
  return { exact, patterns };
}

/**
 * Translates one piece of screen text, keeping its outer spaces. Unknown text is returned as it is, so an
 * untranslated part stays readable in Indonesian rather than going blank. The changing parts of a pattern are
 * translated only when they are themselves a known exact text (a category or page name, say).
 */
export function translateText(text: string, dictionary: CompiledDictionary): string {
  const core = text.trim();
  if (!core || !/\p{L}/u.test(core)) return text;
  const lead = text.slice(0, text.indexOf(core[0]));
  const trail = text.slice(lead.length + core.length);
  const normalized = core.replace(/\s+/g, ' ');
  const hit = dictionary.exact.get(normalized);
  if (hit !== undefined) return lead + hit + trail;
  for (const pattern of dictionary.patterns) {
    const match = pattern.test.exec(normalized);
    if (!match) continue;
    // A short pattern like "{0} sampai {1}" must not swallow a whole untranslated sentence around it.
    if (pattern.weight < SHORT_PATTERN && match.slice(1).some(value => wordCount(value) >= 4)) continue;
    const values = new Map<number, string>();
    pattern.slots.forEach((slot, index) => { const value = match[index + 1]; values.set(slot, dictionary.exact.get(value.trim()) ?? value); });
    return lead + pattern.out.replace(SLOT, (whole, slot: string) => values.get(Number(slot)) ?? whole) + trail;
  }
  return text;
}
