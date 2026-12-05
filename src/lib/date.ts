import type { Locale } from './constants';

const LOCALE_MAP: Record<Locale, string> = {
  zh: 'zh-CN',
  en: 'en-US',
  ko: 'ko-KR',
};

/** 按语言输出完整日期；英文使用短月份以匹配设计文档 */
export function formatFullDate(date: Date | string, lang: Locale): string {
  const value = typeof date === 'string' ? new Date(date) : date;
  return new Intl.DateTimeFormat(LOCALE_MAP[lang], {
    year: 'numeric',
    month: lang === 'en' ? 'short' : 'long',
    day: 'numeric',
  }).format(value);
}

/** 输出年份分组标题，如 2024年 / 2024 / 2024년 */
export function formatYear(year: number, lang: Locale): string {
  const suffix = { zh: '年', en: '', ko: '년' }[lang];
  return `${year}${suffix}`;
}

/** 输出月份分组标题，如 6月 / Jun / 6월 */
export function formatMonth(month: number, lang: Locale): string {
  if (lang === 'en') {
    return new Intl.DateTimeFormat('en-US', { month: 'short' }).format(
      new Date(2024, month - 1, 1),
    );
  }
  return `${month}${{ zh: '月', ko: '월' }[lang]}`;
}
