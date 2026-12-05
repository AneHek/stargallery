import type { Locale } from './constants';

/** 多语字符串：纯字符串视为中文，或按语言提供的部分对象 */
export type LocalizedString = string | Partial<Record<Locale, string>>;

/** 按「当前语言 → 中文 → 首个非空值」回退解析文本 */
export function pickText(value: LocalizedString | undefined, lang: Locale): string {
  if (!value) return '';
  if (typeof value === 'string') return value;
  return value[lang] || value.zh || Object.values(value).find(Boolean) || '';
}
