import { useSyncExternalStore } from 'react';
import { EN_CORE } from './dict/core';
import { EN_ADMIN } from './dict/admin';
import { EN_CABINET } from './dict/cabinet';
import { EN_SHOP } from './dict/shop';
import { EN_API } from './dict/api';

export type Lang = 'ru' | 'en';

export const LANGS: Lang[] = ['ru', 'en'];
const STORAGE_KEY = 'bf-lang';

const EN: Record<string, string> = {
  ...EN_CORE,
  ...EN_ADMIN,
  ...EN_CABINET,
  ...EN_SHOP,
  ...EN_API,
};

function readInitial(): Lang {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'ru' || saved === 'en') return saved;
  } catch {
    // storage unavailable (private mode, blocked): fall back to default
  }
  return 'ru';
}

let current: Lang = readInitial();
const listeners = new Set<() => void>();

function apply(lang: Lang) {
  document.documentElement.lang = lang;
}
apply(current);

export function getLang(): Lang {
  return current;
}

export function setLang(lang: Lang) {
  if (lang === current) return;
  current = lang;
  try {
    window.localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // ignore: language still switches for this session
  }
  apply(lang);
  listeners.forEach((l) => l());
}

/** BCP-47 locale for Intl formatting. */
export function locale(): string {
  return current === 'en' ? 'en-GB' : 'ru-RU';
}

/**
 * Translate a Russian source string. The Russian text itself is the key,
 * so untranslated strings simply render in Russian.
 * Placeholders: t('Найдено: {n}', { n: 3 }).
 */
export function t(key: string, vars?: Record<string, string | number>): string {
  let text = current === 'en' ? (EN[key] ?? key) : key;
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.split(`{${name}}`).join(String(value));
    }
  }
  return text;
}

/** Plural form: one / few / many for Russian, one / other for English. */
export function plural(n: number, one: string, few: string, many: string): string {
  if (current === 'en') return n === 1 ? one : many;
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * React hook: re-renders the component when the language changes.
 * Usage: const { t, lang, setLang } = useI18n();
 */
export function useI18n() {
  const lang = useSyncExternalStore(subscribe, getLang, getLang);
  return { t, lang, setLang, locale, plural };
}
