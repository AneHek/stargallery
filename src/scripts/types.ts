import type { Locale } from '../lib/constants';

/** 客户端媒体项（服务端已本地化，图片 url 已带 base 前缀） */
export interface MediaItem {
  kind: 'image' | 'video';
  url: string;
  poster?: string;
  embed?: string;
  duration?: string;
  /** IG 帖子内图片个数（v4.33） */
  imageCount?: number;
  /** IG 帖子内视频个数（v4.33） */
  videoCount?: number;
}

/** 来源媒体汇总（v4.33） */
export interface MediaSummary {
  imageCount: number;
  videoCount: number;
  total: number;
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
  /** 图片 / 视频 / 总媒体数汇总（v4.33） */
  mediaSummary: MediaSummary;
  thumbnail: string;
}

export interface GalleryI18n {
  resultCount: string;
  /**
   * 未筛选时的总量文案（共 N 条），与 resultCount 二选一使用。
   * 可选：作品详情页的弹窗入参复用本接口但不做列表统计，无需提供。
   */
  total?: string;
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
