import type { Locale } from '../lib/constants';

/** 客户端轻量条目，字段在服务端已完成本地化 */
export interface ClientItem {
  id: string;
  title: string;
  category: string;
  date: string;
  year: number;
  month: number;
  type: 'video' | 'image';
  platform: string;
  thumbnail: string;
  tags: string[];
  images?: string[];
  embedUrl?: string;
  sourceUrl?: string;
  description?: string;
  duration?: string;
}

/** 作品弹窗所需的最小结构 */
export interface WorksModalItem {
  id: string;
  kind: 'film-tv' | 'variety';
  title: string;
  roleName?: string;
  poster: string[];
  behindScenes: string[];
  description?: string;
  sourceUrl?: string;
  date: string;
}

export interface GalleryI18n {
  resultCount: string;
  empty: string;
  counter: string;
  viewSource: string;
  close: string;
  prev: string;
  next: string;
}

export interface GalleryPayload {
  locale: Locale;
  items: ClientItem[];
  i18n: GalleryI18n;
  tagLabels: Record<string, string>;
  platformLabels: Record<string, string>;
}

export interface WorksI18n {
  counter: string;
  viewSource: string;
  close: string;
  prev: string;
  next: string;
  poster: string;
  behindScenes: string;
  detail: string;
}

export interface WorksPayload {
  locale: Locale;
  items: WorksModalItem[];
  i18n: WorksI18n;
}
