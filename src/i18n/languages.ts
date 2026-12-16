/**
 * The languages of the app. English is the reference; every other file has the same keys
 * (checked by src/i18n/__tests__/locales.test.ts). Dares exist in the same languages
 * (content/challenges, English when a translation is missing).
 *
 * To add a language: create locales/<code>.json and native/<code>.json, add the code here
 * and in src/i18n/index.ts, in app.json "locales", and as a column of public.challenges.
 */
export const SUPPORTED_LANGUAGES = ['en', 'fr', 'de', 'es', 'it', 'nl', 'pt'] as const;
export type AppLanguage = (typeof SUPPORTED_LANGUAGES)[number];

/** Each language in its own words, the same whatever the app's language (easier to find). */
export const LANGUAGE_NAMES: Record<AppLanguage, string> = {
  en: 'English',
  fr: 'Français',
  de: 'Deutsch',
  es: 'Español',
  it: 'Italiano',
  nl: 'Nederlands',
  pt: 'Português (Brasil)',
};

export function isAppLanguage(code: unknown): code is AppLanguage {
  return typeof code === 'string' && (SUPPORTED_LANGUAGES as readonly string[]).includes(code);
}
