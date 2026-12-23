import { LANGUAGE_NAMES, readLanguage, sanitizeLanguage, writeLanguage, type Language } from '../lib/language';

/** Reloads so dates, which are formatted when a screen first loads, follow the new language too. */
function choose(next: string) {
  if (writeLanguage(sanitizeLanguage(next))) globalThis.location?.reload();
}

/** MW-326c: the screen language, in the account menu. Kept in this browser only, like text size. */
export default function LanguageSetting({ value = readLanguage() }: { value?: Language }) {
  return <label className="account-language" data-testid="language-setting"><span>Bahasa</span>
    <select className="field-input" aria-label="Bahasa" value={value} onChange={event => choose(event.target.value)}>
      {(Object.keys(LANGUAGE_NAMES) as Language[]).map(language => <option key={language} value={language} lang={language} translate="no">{LANGUAGE_NAMES[language]}</option>)}
    </select>
    <small>Angka dan nominal tetap memakai format Indonesia. Hanya tersimpan di browser ini, tidak ikut cadangan.</small>
  </label>;
}
