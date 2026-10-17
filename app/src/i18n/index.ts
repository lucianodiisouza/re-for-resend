import { getLocales } from 'expo-localization';
import i18n from 'i18next';
import { initReactI18next, useTranslation } from 'react-i18next';

import { track } from '@/lib/analytics';
import { prefs } from '@/lib/storage';
import { en, ptBR } from './locales';

export const languages = [
  { code: 'pt-BR', label: 'Português (Brasil)', short: 'PT' },
  { code: 'en', label: 'English', short: 'EN' },
] as const;

export type Lang = (typeof languages)[number]['code'];
export type LangPref = Lang | 'system';

const KEY = 'lang';

// Any Portuguese variant gets PT-BR, everything else English.
export function systemLang(): Lang {
  return getLocales()[0]?.languageCode === 'pt' ? 'pt-BR' : 'en';
}

function savedPref(): LangPref {
  const saved = prefs.get(KEY);
  return saved === 'pt-BR' || saved === 'en' ? saved : 'system';
}

function initialLang(): Lang {
  const p = savedPref();
  return p === 'system' ? systemLang() : p;
}

i18n.use(initReactI18next).init({
  resources: { 'pt-BR': { translation: ptBR }, en: { translation: en } },
  lng: initialLang(),
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
  returnNull: false,
});

// Live switch: changeLanguage re-renders every component using useTranslation, no restart.
export function setLanguage(pref: LangPref) {
  track('language_changed', { value: pref });
  prefs.set(KEY, pref);
  i18n.changeLanguage(pref === 'system' ? systemLang() : pref);
}

// What the user picked, including "follow the system"; useLang is the language in effect.
export function useLangPref(): LangPref {
  useTranslation();
  return savedPref();
}

export function useLang() {
  const { i18n: inst } = useTranslation();
  return inst.language as Lang;
}

export default i18n;
