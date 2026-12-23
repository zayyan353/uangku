import { useEffect, useLayoutEffect, useState } from 'react';
import { startDomTranslation } from '../lib/domTranslation';
import { compileDictionary, LANGUAGE_KEY, readLanguage, sanitizeLanguage, writeLanguage, type CompiledDictionary, type Language } from '../lib/language';
import en from '../i18n/en.json';
import tr from '../i18n/tr.json';

const compiled = new Map<Language, CompiledDictionary>();
function dictionaryFor(language: Exclude<Language, 'id'>): CompiledDictionary {
  let dictionary = compiled.get(language);
  if (!dictionary) { dictionary = compileDictionary(language === 'en' ? en : tr); compiled.set(language, dictionary); }
  return dictionary;
}

/** MW-326a: the screen language for the whole page. Called once, in App, which is always mounted. */
export function useLanguage() {
  const [language, setLanguage] = useState(readLanguage);
  useLayoutEffect(() => {
    document.documentElement.lang = language;
    if (language === 'id') return;
    return startDomTranslation(document.body, dictionaryFor(language));
  }, [language]);
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key === LANGUAGE_KEY || event.key === null) setLanguage(readLanguage());
    };
    globalThis.addEventListener('storage', changed);
    return () => globalThis.removeEventListener('storage', changed);
  }, []);
  function choose(next: Language) {
    const clean = sanitizeLanguage(next);
    setLanguage(clean);
    writeLanguage(clean);
  }
  return { language, choose };
}
