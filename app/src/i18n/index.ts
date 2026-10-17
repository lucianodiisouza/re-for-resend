import { getLocales } from 'expo-localization';
import i18n from 'i18next';
import { createElement, Fragment, type ReactNode, useSyncExternalStore } from 'react';
import { initReactI18next } from 'react-i18next';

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

// The pref lives in memory as well, so hooks can read it as a store snapshot.
let pref = savedPref();
const listeners = new Set<() => void>();

function initialLang(): Lang {
  return pref === 'system' ? systemLang() : pref;
}

i18n.use(initReactI18next).init({
  resources: { 'pt-BR': { translation: ptBR }, en: { translation: en } },
  lng: initialLang(),
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
  returnNull: false,
});

// Live switch: changeLanguage re-renders every component using useTranslation, no restart.
export function setLanguage(next: LangPref) {
  track('language_changed', { value: next });
  pref = next;
  prefs.set(KEY, next);
  i18n.changeLanguage(next === 'system' ? systemLang() : next);
  listeners.forEach((fn) => fn());
}

// Both hooks read real stores whose snapshot is the value itself: the React Compiler memoizes
// plain module calls in render, so a hook that only re-renders and then reads a module would go stale.
function subscribePref(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function subscribeLang(fn: () => void) {
  i18n.on('languageChanged', fn);
  return () => i18n.off('languageChanged', fn);
}

// What the user picked, including "follow the system"; useLang is the language in effect.
export function useLangPref(): LangPref {
  return useSyncExternalStore(subscribePref, () => pref);
}

export function useLang(): Lang {
  return useSyncExternalStore(subscribeLang, () => i18n.language as Lang);
}

// Screen wrapper for the root Stack's screenLayout. Formatters (numbers, dates, prices) read
// i18n.language as a module call, which the compiler memoizes, so a language switch remounts every
// screen's content. Navigation state and the query cache stay; only local screen state resets.
export function LangScreen({ children }: { children: ReactNode }) {
  return createElement(Fragment, { key: useLang() }, children);
}

export default i18n;
