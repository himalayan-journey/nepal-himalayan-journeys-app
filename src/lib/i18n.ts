import en from '../../locales/en.json';
import { LanguageCode } from '../types';

export type LocaleDictionary = Record<string, unknown>;

export interface LocaleMeta {
  code: LanguageCode;
  label: string;
  nativeLabel: string;
}

/**
 * Planned locales metadata. Only locales imported and registered in
 * REGISTERED_LOCALES below are active at runtime.
 *
 * Right before launch, add the translated JSON files under /locales/
 * (e.g. ne.json, ja.json, zh-CN.json, fr.json), import them here, and
 * add them to REGISTERED_LOCALES — the language switcher will automatically
 * become available once more than one locale is registered.
 */
export const SUPPORTED_LOCALES: LocaleMeta[] = [
  { code: 'en', label: 'English', nativeLabel: 'English' },
  { code: 'ne', label: 'Nepali', nativeLabel: 'नेपाली' },
  { code: 'ja', label: 'Japanese', nativeLabel: '日本語' },
  { code: 'zh-CN', label: 'Chinese (Simplified)', nativeLabel: '简体中文' },
  { code: 'fr', label: 'French', nativeLabel: 'Français' },
];

const REGISTERED_LOCALES: Partial<Record<LanguageCode, LocaleDictionary>> = {
  en: en as LocaleDictionary,
  // ne,
  // ja,
  // 'zh-CN': zhCN,
  // fr,
};

export const AVAILABLE_LOCALES: LocaleMeta[] = SUPPORTED_LOCALES.filter(
  (loc) => Boolean(REGISTERED_LOCALES[loc.code]),
);

/**
 * Disabled/hidden while only English is loaded so the UI stays clean.
 * Flipping on happens automatically once a second locale JSON is registered.
 */
export const LANGUAGE_SWITCHER_ENABLED = AVAILABLE_LOCALES.length > 1;

export const DEFAULT_LANGUAGE: LanguageCode = 'en';

export function isLocaleAvailable(code: string | null | undefined): code is LanguageCode {
  if (!code) return false;
  return Boolean(REGISTERED_LOCALES[code as LanguageCode]);
}

function getNestedValue(dict: LocaleDictionary | undefined, key: string): string | undefined {
  if (!dict) return undefined;
  const parts = key.split('.');
  let current: unknown = dict;
  for (const part of parts) {
    if (current && typeof current === 'object' && part in (current as Record<string, unknown>)) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return typeof current === 'string' ? current : undefined;
}

export type TranslationVars = Record<string, string | number>;

const OG_LOCALE_MAP: Record<LanguageCode, string> = {
  en: 'en_US',
  ne: 'ne_NP',
  ja: 'ja_JP',
  'zh-CN': 'zh_CN',
  fr: 'fr_FR',
};

export function getOgLocale(lang: LanguageCode): string {
  return OG_LOCALE_MAP[lang] || 'en_US';
}

export function hasTranslationKey(key: string, lang: LanguageCode = DEFAULT_LANGUAGE): boolean {
  const dict = REGISTERED_LOCALES[lang] ?? REGISTERED_LOCALES[DEFAULT_LANGUAGE];
  return getNestedValue(dict, key) !== undefined;
}

const warnedMissingKeys = new Set<string>();

export function translate(
  lang: LanguageCode,
  key: string,
  vars?: TranslationVars,
): string {
  const activeDict = REGISTERED_LOCALES[lang];
  const fallbackDict = REGISTERED_LOCALES[DEFAULT_LANGUAGE];
  const resolved = getNestedValue(activeDict, key) ?? getNestedValue(fallbackDict, key);

  if (resolved === undefined) {
    const isDev =
      typeof import.meta !== 'undefined' &&
      Boolean((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV);
    if (isDev && !warnedMissingKeys.has(key)) {
      warnedMissingKeys.add(key);
      console.warn(`[i18n] Missing translation key: "${key}"`);
    }
  }

  let template = resolved ?? key;

  if (vars) {
    template = template.replace(/\{\{(\w+)\}\}/g, (_, token: string) =>
      Object.prototype.hasOwnProperty.call(vars, token) ? String(vars[token]) : `{{${token}}}`,
    );
  }
  return template;
}

/**
 * Backwards-compatible alias for direct translation calls outside React hooks.
 */
export const t = translate;
