import type { Locale } from './constants';
import { LOCALES } from './constants';

/** Astro 的 base 前缀（去掉尾部斜杠），本地部署时为空串 */
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');
const LANG_PREFIX = /^\/(en|ko)(?=\/|$)/;

/**
 * 把 public 下的根相对路径转换为带 base 前缀的可访问路径。
 * 外链与已经是 base 开头的路径保持不变。
 * @param path 以 / 开头的本地资源路径或完整 URL
 */
export function assetPath(path: string): string {
  if (!path.startsWith('/')) return path;
  if (BASE && (path === BASE || path.startsWith(`${BASE}/`))) return path;
  return `${BASE}${path}`;
}

/** 去掉 base 与语言前缀，得到以 / 开头的裸路径 */
export function pathWithoutLang(pathname: string): string {
  let bare = pathname;
  if (BASE && (bare === BASE || bare.startsWith(`${BASE}/`))) {
    bare = bare.slice(BASE.length) || '/';
  }
  bare = bare.replace(LANG_PREFIX, '');
  return bare || '/';
}

/** 将裸路径转换为目标语言的实际路径（含 base 前缀） */
export function localizedPath(lang: Locale, bare: string): string {
  const normalized = bare.startsWith('/') ? bare : `/${bare}`;
  const langPath =
    lang === 'zh'
      ? normalized
      : normalized === '/'
        ? `/${lang}/`
        : `/${lang}${normalized}`;
  return `${BASE}${langPath}`;
}

/** 生成当前页面的全语言 alternate 路径 */
export function getAlternateLinks(pathname: string): Record<Locale, string> {
  const bare = pathWithoutLang(pathname);
  return Object.fromEntries(
    LOCALES.map((lang) => [lang, localizedPath(lang, bare)]),
  ) as Record<Locale, string>;
}
