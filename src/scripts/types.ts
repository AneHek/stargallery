import type { Locale } from '../lib/constants';

/** 客户端媒体项（服务端已本地化，图片 url 已带 base 前缀） */
export interface MediaItem {
  kind: 'image' | 'video';
  url: string;
  poster?: string;
  embed?: string;
  duration?: string;
}

/** 客户端来源条目：四类=区块来源，两类=扁平条目 */
export interface ClientItem {
  /** 弹窗唯一定位：四类 `blockIndex-sourceIndex`，两类 `f-index` */
  sourceId: string;
  /** 所属区块索引 */
  groupIndex: number;
  title: string;
  category: string;
  date: string;
  sortKey: string;
  year: number;
  month: number;
  tags: string[];
  description?: string;
  sourceUrl?: string;
  platform: string;
  media: MediaItem[];
  thumbnail: string;
}

/** 作品弹窗条目 */
export interface WorksModalItem {
  index: number;
  kind: 'film-tv' | 'variety';
  title: string;
  roleName?: string;
  tags: string[];
  /** 网格封面：海报/花絮都为空时作为弹窗兜底 */
  cover?: string;
  poster: string[];
  behindScenes: MediaItem[];
  description?: string;
  sourceUrl?: string;
  date: string;
}

export interface GalleryI18n {
  resultCount: string;
  empty: string;
  counter: string;
  viewSource: string;
  viewOnProvider: string;
  playVideo: string;
  videoFailed: string;
  close: string;
  prev: string;
  next: string;
  newestFirst: string;
  oldestFirst: string;
  sortLabel: string;
}

export interface GalleryPayload {
  locale: Locale;
  items: ClientItem[];
  i18n: GalleryI18n;
  tagLabels: Record<string, string>;
  platformLabels: Record<string, string>;
  layout: 'grouped' | 'flat';
}

export interface WorksI18n {
  counter: string;
  viewSource: string;
  viewOnProvider: string;
  close: string;
  prev: string;
  next: string;
  poster: string;
  behindScenes: string;
  detail: string;
  playVideo: string;
  videoFailed: string;
  newestFirst: string;
  oldestFirst: string;
  sortLabel: string;
}

export interface WorksPayload {
  locale: Locale;
  items: WorksModalItem[];
  i18n: WorksI18n;
}
