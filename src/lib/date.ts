import type { Locale } from './constants';

const LOCALE_MAP: Record<Locale, string> = {
  zh: 'zh-CN',
  en: 'en-US',
  ko: 'ko-KR',
};

/** 判断是否为「YYYY-MM」精度（无具体日） */
export function isMonthPrecision(date: string): boolean {
  return /^\d{4}-\d{2}$/.test(date);
}

/** 归一为排序键：YYYY-MM → YYYY-MM-01 */
export function toSortKey(date: string): string {
  return isMonthPrecision(date) ? `${date}-01` : date;
}

/**
 * 按语言输出日期。
 * - YYYY-MM：输出「yyyy 年 m 月」/「M yyyy」/「yyyy년 m월」
 * - YYYY-MM-DD：输出完整日期（英文短月份）
 */
export function formatFullDate(date: Date | string, lang: Locale): string {
  if (typeof date === 'string' && isMonthPrecision(date)) {
    const [year, month] = date.split('-').map(Number);
    if (lang === 'zh') return `${year} 年 ${month} 月`;
    if (lang === 'ko') return `${year}년 ${month}월`;
    return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(
      new Date(year, month - 1, 1),
    );
  }
  const value = typeof date === 'string' ? new Date(toSortKey(date)) : date;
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
