import textsDe from '../locales/de.json';
import textsEn from '../locales/en.json';
import textsEs from '../locales/es.json';
import textsFr from '../locales/fr.json';
import textsIt from '../locales/it.json';
import textsNl from '../locales/nl.json';
import textsPt from '../locales/pt.json';
import { type AppLanguage, LANGUAGE_NAMES, SUPPORTED_LANGUAGES } from '../languages';
import nativeDe from '../native/de.json';
import nativeEn from '../native/en.json';
import nativeEs from '../native/es.json';
import nativeFr from '../native/fr.json';
import nativeIt from '../native/it.json';
import nativeNl from '../native/nl.json';
import nativePt from '../native/pt.json';

/**
 * Every language has exactly the keys of English, the same {{placeholders}} and the same
 * <tags> in each text, and the same number of lines in lists (legal texts, plan features).
 * A missing key would show English in the middle of another language; a missing placeholder
 * would show a sentence without its name or number.
 */
const LOCALES: Record<AppLanguage, unknown> = {
  en: textsEn,
  fr: textsFr,
  de: textsDe,
  es: textsEs,
  it: textsIt,
  nl: textsNl,
  pt: textsPt,
};
const NATIVE: Record<AppLanguage, Record<string, unknown>> = {
  en: nativeEn,
  fr: nativeFr,
  de: nativeDe,
  es: nativeEs,
  it: nativeIt,
  nl: nativeNl,
  pt: nativePt,
};
// Texts that really are the same as in English.
const SAME_AS_ENGLISH: Partial<Record<AppLanguage, string[]>> = { fr: ['lobby.players'] };

/** path -> text, lists flattened as path[0], path[1]… */
function flatten(tree: unknown, prefix = '', out: Map<string, string> = new Map()): Map<string, string> {
  if (typeof tree === 'string') {
    out.set(prefix, tree);
  } else if (Array.isArray(tree)) {
    tree.forEach((item, index) => flatten(item, `${prefix}[${index}]`, out));
  } else if (tree && typeof tree === 'object') {
    for (const [key, value] of Object.entries(tree)) flatten(value, prefix ? `${prefix}.${key}` : key, out);
    if (Object.keys(tree).length === 0) out.set(`${prefix}{}`, '');
  }
  return out;
}

const marks = (text: string) =>
  [...(text.match(/\{\{\s*[\w.]+\s*\}\}/g) ?? []), ...(text.match(/<\/?\w+>/g) ?? [])]
    .map((mark) => mark.replace(/\s+/g, ''))
    .sort();

// Plural forms (_one, _other…) can differ between languages: compare the base key.
const baseKey = (path: string) => path.replace(/_(zero|one|two|few|many|other)$/, '');

const english = flatten(LOCALES.en);
const others = SUPPORTED_LANGUAGES.filter((lang) => lang !== 'en');

describe('interface languages', () => {
  it('names every supported language in its own words', () => {
    expect(Object.keys(LANGUAGE_NAMES).sort()).toEqual([...SUPPORTED_LANGUAGES].sort());
    expect(new Set(Object.values(LANGUAGE_NAMES)).size).toBe(SUPPORTED_LANGUAGES.length);
  });

  it.each(others)('%s has the same keys as English', (lang) => {
    const texts = flatten(LOCALES[lang]);
    const keys = (map: Map<string, string>) => [...new Set([...map.keys()].map(baseKey))].sort();
    expect(keys(texts)).toEqual(keys(english));
  });

  it.each(others)('%s keeps every {{placeholder}} and <tag>', (lang) => {
    const texts = flatten(LOCALES[lang]);
    const different: string[] = [];
    for (const [path, text] of texts) {
      const reference = english.get(path) ?? english.get(`${baseKey(path)}_other`);
      if (reference === undefined) continue; // reported by the key test
      if (marks(text).join() !== marks(reference).join()) different.push(path);
    }
    expect(different).toEqual([]);
  });

  it.each(others)('%s has no empty text and no text left in English', (lang) => {
    const texts = flatten(LOCALES[lang]);
    const empty = [...texts].filter(([path, text]) => !path.endsWith('{}') && text.trim() === '');
    expect(empty).toEqual([]);
    // Long sentences identical to English were forgotten (short ones like "Standard" are fine).
    const untranslated = [...texts]
      .filter(([path, text]) => text.length > 25 && text === english.get(path) && !path.startsWith('setup.'))
      .filter(([path]) => !SAME_AS_ENGLISH[lang]?.includes(path))
      .map(([path]) => path);
    expect(untranslated).toEqual([]);
  });

  it.each(SUPPORTED_LANGUAGES)('%s has its phone texts (app name, camera, photos)', (lang) => {
    const native = NATIVE[lang];
    expect(Object.keys(native).sort()).toEqual(Object.keys(NATIVE.en).sort());
    for (const value of Object.values(native)) expect(typeof value === 'string' && value.length > 0).toBe(true);
  });
});
