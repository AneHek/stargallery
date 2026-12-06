export const LOCALES = ['zh', 'en', 'ko'] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = 'zh';
export const NON_DEFAULT_LOCALES = ['en', 'ko'] as const;

export const CATEGORIES = [
  'works',
  'events',
  'magazine',
  'fanmeeting',
  'airport',
  'candid',
  'daily',
] as const;
export type Category = (typeof CATEGORIES)[number];

/** 使用通用「日期分组 + 单行媒体列表」布局的分类 */
export const TIMELINE_CATEGORIES = [
  'events',
  'magazine',
  'fanmeeting',
  'airport',
  'candid',
  'daily',
] as const;
export type TimelineCategory = (typeof TIMELINE_CATEGORIES)[number];

export const CATEGORY_META: Record<
  Category,
  { icon: string; label: Record<Locale, string> }
> = {
  works: {
    icon: '/images/icons/works.svg',
    label: { zh: '作品', en: 'Works', ko: '작품' },
  },
  events: {
    icon: '/images/icons/events.svg',
    label: { zh: '活动', en: 'Events', ko: '행사' },
  },
  magazine: {
    icon: '/images/icons/magazine.svg',
    label: { zh: '杂志', en: 'Magazine', ko: '화보' },
  },
  fanmeeting: {
    icon: '/images/icons/fanmeeting.svg',
    label: { zh: '粉丝见面会', en: 'Fan Meeting', ko: '팬미팅' },
  },
  airport: {
    icon: '/images/icons/airport.svg',
    label: { zh: '机场照', en: 'Airport', ko: '공항' },
  },
  candid: {
    icon: '/images/icons/candid.svg',
    label: { zh: '路人照', en: 'Candid', ko: '직캠·목격' },
  },
  daily: {
    icon: '/images/icons/daily.svg',
    label: { zh: '日常照', en: 'Daily', ko: '일상' },
  },
};

export const PLATFORM_LABEL: Record<string, Record<Locale, string>> = {
  bilibili: { zh: 'B站', en: 'Bilibili', ko: '빌리빌리' },
  weibo: { zh: '微博', en: 'Weibo', ko: '웨이보' },
  douyin: { zh: '抖音', en: 'Douyin', ko: '더우인' },
  youtube: { zh: 'YouTube', en: 'YouTube', ko: '유튜브' },
  other: { zh: '其他', en: 'Other', ko: '기타' },
};

/** 社交媒体来源枚举：profile.socialLinks[].source 只允许这些值，图标文件名与入参一致 */
export const SOCIAL_SOURCES = ['ig', 'weibo', 'facebook', 'threads', 'x', 'tiktok'] as const;
export type SocialSource = (typeof SOCIAL_SOURCES)[number];

/** 社交媒体来源 → 三语无障碍名称与本地图标路径（24×24 线性 SVG，随图标预置在 public/） */
export const SOCIAL_META: Record<
  SocialSource,
  { icon: string; label: Record<Locale, string> }
> = {
  ig: {
    icon: '/images/icons/ig.png',
    label: { zh: 'Instagram', en: 'Instagram', ko: '인스타그램' },
  },
  weibo: {
    icon: '/images/icons/weibo.svg',
    label: { zh: '微博', en: 'Weibo', ko: '웨이보' },
  },
  facebook: {
    icon: '/images/icons/facebook.svg',
    label: { zh: 'Facebook', en: 'Facebook', ko: '페이스북' },
  },
  threads: {
    icon: '/images/icons/threads.webp',
    label: { zh: 'Threads', en: 'Threads', ko: '스레드' },
  },
  x: {
    icon: '/images/icons/x.svg',
    label: { zh: 'X', en: 'X', ko: 'X' },
  },
  tiktok: {
    icon: '/images/icons/tiktok.svg',
    label: { zh: '抖音', en: 'TikTok', ko: '틱톡' },
  },
};
