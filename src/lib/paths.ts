import type { Locale } from './constants';
import { LOCALES } from './constants';

const LANG_PREFIX = /^\/(en|ko)(?=\/|$)/;

/** 去掉 URL 中的语言前缀，得到以 / 开头的裸路径 */
export function pathWithoutLang(pathname: string): string {
  const bare = pathname.replace(LANG_PREFIX, '');
  return bare || '/';
}

/** 将裸路径转换为目标语言的实际路径 */
export function localizedPath(lang: Locale, bare: string): string {
  const normalized = bare.startsWith('/') ? bare : `/${bare}`;
  if (lang === 'zh') return normalized;
  return normalized === '/' ? `/${lang}/` : `/${lang}${normalized}`;
}

/** 生成当前页面的全语言 alternate 路径 */
export function getAlternateLinks(pathname: string): Record<Locale, string> {
  const bare = pathWithoutLang(pathname);
  return Object.fromEntries(
    LOCALES.map((lang) => [lang, localizedPath(lang, bare)]),
  ) as Record<Locale, string>;
}
