import AsyncStorage from '@react-native-async-storage/async-storage';

import { type AppLanguage, isAppLanguage } from '@/i18n/languages';

/**
 * Small settings kept on this phone only (not in the database).
 */
const KEYS = {
  disclaimerAccepted: 'buzzdare.disclaimerAccepted.v1',
  ageBlocked: 'buzzdare.ageBlocked',
  language: 'buzzdare.language',
} as const;

export type LanguagePreference = 'system' | AppLanguage;

export type LocalFlags = {
  disclaimerAccepted: boolean;
  ageBlocked: boolean;
  language: LanguagePreference;
};

export async function readLocalFlags(): Promise<LocalFlags> {
  try {
    const entries = await AsyncStorage.multiGet([KEYS.disclaimerAccepted, KEYS.ageBlocked, KEYS.language]);
    const map = Object.fromEntries(entries);
    const language = map[KEYS.language];
    return {
      disclaimerAccepted: map[KEYS.disclaimerAccepted] === '1',
      ageBlocked: map[KEYS.ageBlocked] === '1',
      language: isAppLanguage(language) ? language : 'system',
    };
  } catch {
    return { disclaimerAccepted: false, ageBlocked: false, language: 'system' };
  }
}

export async function saveDisclaimerAccepted(): Promise<void> {
  await AsyncStorage.setItem(KEYS.disclaimerAccepted, '1');
}

/** The age block stays on this phone (spec: block under 18). */
export async function saveAgeBlocked(blocked: boolean): Promise<void> {
  if (blocked) await AsyncStorage.setItem(KEYS.ageBlocked, '1');
  else await AsyncStorage.removeItem(KEYS.ageBlocked);
}

export async function saveLanguagePreference(language: LanguagePreference): Promise<void> {
  await AsyncStorage.setItem(KEYS.language, language);
}
