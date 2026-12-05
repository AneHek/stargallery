import type { Locale } from '../lib/constants';
import zh from './zh';
import en from './en';
import ko from './ko';

/** 以中文字典为结构基准，强制其他语言字段一致 */
export type Dict = typeof zh;

const dicts: Record<Locale, Dict> = { zh, en, ko };

/** 取指定语言的字典，未知语言回退中文 */
export function getDict(lang: Locale): Dict {
  return dicts[lang] ?? dicts.zh;
}

/** 创建带 {var} 插值的翻译函数 */
export function createT(lang: Locale) {
  const dict = getDict(lang);

  return function t(path: string, vars?: Record<string, string | number>): string {
    const value = path.split('.').reduce<unknown>((acc, key) => {
      if (acc && typeof acc === 'object' && key in acc) {
        return (acc as Record<string, unknown>)[key];
      }
      return undefined;
    }, dict);

    if (typeof value !== 'string') {
      console.warn(`[i18n] missing key: ${path} (${lang})`);
      return path;
    }

    if (!vars) return value;
    return value.replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key] ?? `{${key}}`));
  };
}
