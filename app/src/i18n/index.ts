import { getLocales } from 'expo-localization';
import i18n from 'i18next';
import { initReactI18next, useTranslation } from 'react-i18next';

import { prefs } from '@/lib/storage';
import { en, ptBR } from './locales';

export const languages = [
  { code: 'pt-BR', label: 'Português (Brasil)', short: 'PT' },
  { code: 'en', label: 'English', short: 'EN' },
] as const;

export type Lang = (typeof languages)[number]['code'];

const KEY = 'lang';

function initialLang(): Lang {
  const saved = prefs.get(KEY);
  if (saved === 'pt-BR' || saved === 'en') return saved;
  // Default: system language. Any Portuguese variant gets PT-BR, everything else English.
  return getLocales()[0]?.languageCode === 'pt' ? 'pt-BR' : 'en';
}

i18n.use(initReactI18next).init({
  resources: { 'pt-BR': { translation: ptBR }, en: { translation: en } },
  lng: initialLang(),
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
  returnNull: false,
});

// Live switch: changeLanguage re-renders every component using useTranslation, no restart.
export function setLanguage(lang: Lang) {
  prefs.set(KEY, lang);
  i18n.changeLanguage(lang);
}

export function useLang() {
  const { i18n: inst } = useTranslation();
  return inst.language as Lang;
}

export default i18n;
