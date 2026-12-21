import { useSyncExternalStore } from 'react';
import type { LanguageCode } from '../types/launcher';

export type SupportedLang = 'ru' | 'en' | 'kk';

export interface TranslateOptions {
  ctx?: string;
}

export type DictionaryEntry = string | string[];
export type Dictionary = Record<string, DictionaryEntry>;

const LOADERS: Record<Exclude<SupportedLang, 'ru'>, () => Promise<{ default: Dictionary }>> = {
  en: () => import('../i18n/en.json'),
  kk: () => import('../i18n/kk.json'),
};

const LOCALE_TAGS: Record<SupportedLang, string> = {
  ru: 'ru-RU',
  en: 'en-US',
  kk: 'kk-KZ',
};

const LOCAL_STORAGE_KEY = 'moondrive_launcher_profile_v1';
const LEGACY_LOCAL_STORAGE_KEY = 'monodrive_launcher_profile_v1';

const EMPTY_DICT: Dictionary = {};
let currentLang: SupportedLang = 'ru';
let activeDict: Dictionary = EMPTY_DICT;
const loadedDicts = new Map<SupportedLang, Dictionary>();
let pluralRules = new Intl.PluralRules(LOCALE_TAGS.ru);
const ruPluralRules = new Intl.PluralRules(LOCALE_TAGS.ru);

const formatCache = new Map<string, string>();
const MAX_CACHE_ENTRIES = 2000;

const listeners = new Set<() => void>();
let loadGeneration = 0;

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): SupportedLang {
  return currentLang;
}

function getServerSnapshot(): SupportedLang {
  return 'ru';
}

export function resolveLanguage(code?: LanguageCode): SupportedLang {
  if (code === 'ru' || code === 'en' || code === 'kk') {
    return code;
  }
  const navLang =
    typeof navigator !== 'undefined' && typeof navigator.language === 'string'
      ? navigator.language.toLowerCase()
      : '';
  if (navLang.startsWith('kk')) return 'kk';
  if (navLang.startsWith('en')) return 'en';
  if (navLang.startsWith('ru')) return 'ru';
  return 'ru';
}

export function getLang(): SupportedLang {
  return currentLang;
}

export function getAppLocale(code?: LanguageCode): string {
  const resolved = code !== undefined ? resolveLanguage(code) : currentLang;
  return LOCALE_TAGS[resolved];
}

export function useLang(): SupportedLang {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

function applyLanguageState(target: SupportedLang, dict: Dictionary): void {
  currentLang = target;
  activeDict = dict;
  pluralRules = new Intl.PluralRules(LOCALE_TAGS[target]);
  formatCache.clear();
  if (typeof document !== 'undefined') {
    document.documentElement.lang = target;
  }
  notifyListeners();
}

export function setLanguage(code: LanguageCode = 'auto'): Promise<void> {
  const target = resolveLanguage(code);
  const generation = ++loadGeneration;

  if (target === 'ru') {
    if (currentLang !== 'ru' || activeDict !== EMPTY_DICT) {
      applyLanguageState('ru', EMPTY_DICT);
    } else if (typeof document !== 'undefined' && document.documentElement.lang !== 'ru') {
      document.documentElement.lang = 'ru';
    }
    return Promise.resolve();
  }

  const cachedDict = loadedDicts.get(target);
  if (cachedDict) {
    if (currentLang !== target || activeDict !== cachedDict) {
      applyLanguageState(target, cachedDict);
    }
    return Promise.resolve();
  }

  const loader = LOADERS[target];
  return loader()
    .then((mod) => {
      if (generation !== loadGeneration) return;
      const dict = mod?.default ?? {};
      loadedDicts.set(target, dict);
      applyLanguageState(target, dict);
    })
    .catch(() => {
      if (generation !== loadGeneration) return;
      applyLanguageState(target, {});
    });
}

export function readSavedLanguageFromStorage(): LanguageCode {
  try {
    if (typeof localStorage === 'undefined') return 'auto';
    const raw =
      localStorage.getItem(LOCAL_STORAGE_KEY) ??
      localStorage.getItem(LEGACY_LOCAL_STORAGE_KEY);
    if (!raw) return 'auto';
    const parsed = JSON.parse(raw) as { systemSettings?: { language?: unknown } };
    const lang = parsed?.systemSettings?.language;
    if (lang === 'auto' || lang === 'ru' || lang === 'en' || lang === 'kk') {
      return lang;
    }
  } catch {
    // Ignore storage read errors and fall back to auto
  }
  return 'auto';
}

export function initI18n(savedLanguage: LanguageCode = readSavedLanguageFromStorage()): Promise<void> {
  return setLanguage(savedLanguage);
}

function isTranslateOptions(value: unknown): value is TranslateOptions {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && 'ctx' in value;
}

function splitArgs(
  rawArgs: Array<string | number | TranslateOptions>,
): { ctx?: string; formatArgs: Array<string | number> } {
  if (rawArgs.length > 0 && isTranslateOptions(rawArgs[rawArgs.length - 1])) {
    const opts = rawArgs[rawArgs.length - 1] as TranslateOptions;
    return {
      ctx: opts.ctx,
      formatArgs: rawArgs.slice(0, -1) as Array<string | number>,
    };
  }
  return {
    formatArgs: rawArgs as Array<string | number>,
  };
}

function formatTemplate(template: string, args: Array<string | number>): string {
  if (args.length === 0) return template;
  let seq = 0;
  return template.replace(/\{(\d*)\}/g, (match, indexStr: string) => {
    const idx = indexStr ? Number(indexStr) - 1 : seq++;
    if (idx >= 0 && idx < args.length && args[idx] !== undefined) {
      return String(args[idx]);
    }
    return match;
  });
}

function cacheResult(cacheKey: string, value: string): string {
  if (formatCache.size >= MAX_CACHE_ENTRIES) {
    formatCache.clear();
  }
  formatCache.set(cacheKey, value);
  return value;
}

export function t(
  text: string,
  ...rawArgs: Array<string | number | TranslateOptions>
): string {
  if (!text) return text;
  const { ctx, formatArgs } = splitArgs(rawArgs);
  const lookupKey = ctx ? `${text}|${ctx}` : text;
  const cacheKey =
    formatArgs.length > 0 ? `t:${lookupKey}\0${formatArgs.join('\0')}` : `t:${lookupKey}`;

  const cached = formatCache.get(cacheKey);
  if (cached !== undefined) return cached;

  let template = text;
  if (currentLang !== 'ru') {
    const entry = activeDict[lookupKey];
    if (typeof entry === 'string') {
      template = entry;
    } else if (Array.isArray(entry) && typeof entry[0] === 'string') {
      template = entry[0];
    }
  }

  return cacheResult(cacheKey, formatTemplate(template, formatArgs));
}

function selectRussianForm(n: number, forms: readonly string[]): string {
  const cat = ruPluralRules.select(Math.abs(n));
  if (cat === 'one') return forms[0];
  if (cat === 'few') return forms[1] ?? forms[0];
  if (cat === 'many') return forms[2] ?? forms[1] ?? forms[0];
  // Fractional numbers (e.g. 1.5 -> 'other') in Russian take genitive singular (forms[1])
  return forms[1] ?? forms[2] ?? forms[0];
}

function selectBinaryPluralForm(n: number, forms: readonly string[]): string {
  const cat = pluralRules.select(Math.abs(n));
  if (cat === 'one') return forms[0];
  return forms[1] ?? forms[0];
}

export function tp(
  n: number,
  forms: readonly [string, string, string] | readonly [string, string],
  ...rawArgs: Array<string | number | TranslateOptions>
): string {
  const { ctx, formatArgs } = splitArgs(rawArgs);
  const allArgs: Array<string | number> = [n, ...formatArgs];
  const baseKey = forms[0];
  const lookupKey = ctx ? `${baseKey}|${ctx}` : baseKey;
  const cacheKey = `tp:${lookupKey}\0${allArgs.join('\0')}`;

  const cached = formatCache.get(cacheKey);
  if (cached !== undefined) return cached;

  let template: string;
  if (currentLang === 'ru') {
    template = selectRussianForm(n, forms);
  } else {
    const entry = activeDict[lookupKey];
    if (Array.isArray(entry) && entry.length >= 2) {
      template = selectBinaryPluralForm(n, entry);
    } else if (typeof entry === 'string') {
      template = entry;
    } else {
      template = selectRussianForm(n, forms);
    }
  }

  return cacheResult(cacheKey, formatTemplate(template, allArgs));
}

export function formatNumber(
  value: number,
  options?: Intl.NumberFormatOptions,
  code?: LanguageCode,
): string {
  return new Intl.NumberFormat(getAppLocale(code), options).format(value);
}
