import { getEntry } from 'astro:content';
import tagsRegistry from '../data/tags.json';
import {
  DEFAULT_LOCALE,
  TIMELINE_CATEGORIES,
  type Category,
  type Locale,
  type TimelineCategory,
} from './constants';
import { pickText, type LocalizedString } from './i18n-content';
import { assetPath } from './paths';
import { isInstagramPost } from '../scripts/instagram-embed';

/** 媒体项：图片直链或视频对象（已在服务端本地化） */
export interface MediaItem {
  kind: 'image' | 'video';
  url: string;
  poster?: string;
  embed?: string;
  duration?: string;
}

/**
 * 来源条目：可弹窗的内容单元。
 * - 四类：由 block.sources[] 展开，title/date 继承所属区块，tags/description/sourceUrl 来自来源自身
 * - 两类：由扁平条目直接生成，自身即来源
 */
export interface ClientItem {
  /** 弹窗唯一定位 ID：`blockIndex-sourceIndex`（四类）或 `f-index`（两类） */
  sourceId: string;
  /** 所属区块索引（四类）；两类为 flat index */
  groupIndex: number;
  title: string;
  category: Category;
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

/** 区块：四类专用，一个区块对应页面上的一个日期+标题分组 */
export interface BlockData {
  key: string;
  index: number;
  date: string;
  sortKey: string;
  title: string;
  /** 区块自己的来源列表（每个来源一个框） */
  sources: ClientItem[];
}

export interface WorksFilmTvItem {
  index: number;
  kind: 'film-tv';
  title: string;
  roleName: string;
  tags: string[];
  description?: string;
  sourceUrl?: string;
  date: string;
  sortKey: string;
  characterPhoto: string;
  poster: string[];
  behindScenes: MediaItem[];
  backgroundColor?: string;
  backgroundImage?: string;
  spineImage?: string;
}

export interface WorksVarietyItem {
  index: number;
  kind: 'variety';
  title: string;
  tags: string[];
  cover: string;
  /** 海报（可为空）：点击后优先展示 */
  poster: string[];
  /** 花絮（可为空）：图片/视频混排 */
  behindScenes: MediaItem[];
  description?: string;
  sourceUrl?: string;
  date: string;
  sortKey: string;
}

export type WorksItem = WorksFilmTvItem | WorksVarietyItem;

/** 兼容旧引用的分组类型 */
export interface DateGroupData {
  key: string;
  date: string;
  title: string;
  items: ClientItem[];
}

export interface TagInfo {
  slug: string;
  label: string;
  count: number;
}

export interface AggregatedTag extends TagInfo {
  category: TimelineCategory;
}

/* ── 原始数据结构（与 config.ts v6 schema 对应） ───────────────── */

interface RawVideo {
  url: string;
  poster?: string;
  embed?: string;
  duration?: string;
}
type RawMedia = string | RawVideo;

interface RawSource {
  sourceUrl?: string;
  tags?: string[];
  description?: LocalizedString;
  media: RawMedia[];
}

interface RawBlock {
  date: string;
  title: LocalizedString;
  sources: RawSource[];
}

interface RawFlatItem {
  date: string;
  title: LocalizedString;
  tags?: string[];
  description?: LocalizedString;
  sourceUrl?: string;
  media: RawMedia[];
}

interface RawWorksFilmTv {
  kind: 'film-tv';
  date: string;
  title: LocalizedString;
  roleName: LocalizedString;
  tags?: string[];
  description?: LocalizedString;
  sourceUrl?: string;
  poster: string[];
  behindScenes?: RawMedia[];
  characterPhoto: string;
  backgroundColor?: string;
  backgroundImage?: string;
  spineImage?: string;
}

interface RawWorksVariety {
  kind: 'variety';
  date: string;
  title: LocalizedString;
  tags?: string[];
  cover: string;
  poster?: string[];
  behindScenes?: RawMedia[];
  description?: LocalizedString;
  sourceUrl?: string;
}

type RawWorksItem = RawWorksFilmTv | RawWorksVariety;

/* ── 日期与平台工具 ────────────────────────────────────────────── */

export function normalizeDateKey(date: string): string {
  return /^\d{4}-\d{2}$/.test(date) ? `${date}-01` : date;
}

function toYearMonth(date: string): { year: number; month: number } {
  const key = normalizeDateKey(date);
  return { year: Number(key.slice(0, 4)), month: Number(key.slice(5, 7)) };
}

export function derivePlatform(url: string | undefined): string {
  if (!url) return 'other';
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    if (/weibo\./.test(host)) return 'weibo';
    if (/bilibili\.|b23\.tv/.test(host)) return 'bilibili';
    if (/douyin\.|tiktok\./.test(host)) return 'douyin';
    if (/youtube\.|youtu\.be/.test(host)) return 'youtube';
  } catch {
    // 非法 URL 走 other
  }
  return 'other';
}

/* ── 媒体与来源序列化 ─────────────────────────────────────────── */

function serializeMedia(raw: RawMedia): MediaItem {
  if (typeof raw === 'string') {
    return { kind: 'image', url: assetPath(raw) };
  }
  return {
    kind: 'video',
    url: raw.url,
    ...(raw.poster ? { poster: assetPath(raw.poster) } : {}),
    ...(raw.embed ? { embed: raw.embed } : {}),
    ...(raw.duration ? { duration: raw.duration } : {}),
  };
}

function deriveThumbnail(media: MediaItem[]): string {
  const first = media[0];
  if (!first) return '';
  if (first.kind === 'video') return first.poster ?? '';
  if (!isInstagramPost(first.url)) return first.url;
  // IG 帖子链接不能作为 <img> 使用：优先取后面第一张普通图片，其次取视频封面
  const image = media.find((item) => item.kind === 'image' && !isInstagramPost(item.url));
  if (image) return image.url;
  return media.find((item) => item.kind === 'video')?.poster ?? '';
}

/** 来源 → ClientItem（title/date 由调用方注入，来自所属区块） */
function serializeSource(
  source: RawSource,
  meta: {
    sourceId: string;
    groupIndex: number;
    title: string;
    date: string;
    category: Category;
    lang: Locale;
  },
): ClientItem {
  const media = source.media.map(serializeMedia);
  const sortKey = normalizeDateKey(meta.date);
  const { year, month } = toYearMonth(meta.date);
  const firstVideo = media.find((m) => m.kind === 'video');
  const platformSource = source.sourceUrl ?? firstVideo?.url;
  return {
    sourceId: meta.sourceId,
    groupIndex: meta.groupIndex,
    title: meta.title,
    category: meta.category,
    date: meta.date,
    sortKey,
    year,
    month,
    tags: source.tags ?? [],
    ...(source.description ? { description: pickText(source.description, meta.lang) } : {}),
    ...(source.sourceUrl ? { sourceUrl: source.sourceUrl } : {}),
    platform: derivePlatform(platformSource),
    media,
    thumbnail: deriveThumbnail(media),
  };
}

/* ── 数据读取 ─────────────────────────────────────────────────── */

function isBlockCategory(category: Category): boolean {
  return (
    category === 'events' ||
    category === 'magazine' ||
    category === 'fanmeeting' ||
    category === 'airport'
  );
}

/** 读取、本地化并按排序键倒序返回某分类的条目（两类扁平 / 四类是区块来源展平） */
export async function getCategoryItems(
  category: Category,
  lang: Locale,
): Promise<ClientItem[]> {
  const entry = await getEntry(category, category);
  const raw = (entry?.data?.items ?? []) as unknown as (RawBlock | RawFlatItem)[];

  if (isBlockCategory(category)) {
    const blocks = raw as RawBlock[];
    const out: ClientItem[] = [];
    blocks.forEach((block, bIndex) => {
      const title = pickText(block.title, lang);
      block.sources.forEach((source, sIndex) => {
        out.push(
          serializeSource(source, {
            sourceId: `${bIndex}-${sIndex}`,
            groupIndex: bIndex,
            title,
            date: block.date,
            category,
            lang,
          }),
        );
      });
    });
    return out.sort((a, b) => b.sortKey.localeCompare(a.sortKey));
  }

  const items = raw as RawFlatItem[];
  return items
    .map((item, index) =>
      serializeSource(item, {
        sourceId: `f-${index}`,
        groupIndex: index,
        title: pickText(item.title, lang),
        date: item.date,
        category,
        lang,
      }),
    )
    .sort((a, b) => b.sortKey.localeCompare(a.sortKey));
}

/** 读取四类区块（含来源），按日期倒序；页面直接按区块渲染，不再依赖 title 字符串聚合 */
export async function getCategoryBlocks(
  category: TimelineCategory,
  lang: Locale,
): Promise<BlockData[]> {
  if (!isBlockCategory(category)) return [];
  const entry = await getEntry(category, category);
  const raw = (entry?.data?.items ?? []) as unknown as RawBlock[];
  return raw
    .map((block, index) => {
      const title = pickText(block.title, lang);
      const sortKey = normalizeDateKey(block.date);
      return {
        key: `${index}`,
        index,
        date: block.date,
        sortKey,
        title,
        sources: block.sources.map((source, sIndex) =>
          serializeSource(source, {
            sourceId: `${index}-${sIndex}`,
            groupIndex: index,
            title,
            date: block.date,
            category,
            lang,
          }),
        ),
      };
    })
    .sort((a, b) => b.sortKey.localeCompare(a.sortKey) || a.index - b.index);
}

/** 读取作品数据并拆分为影视与综艺两组 */
export async function getWorksItems(lang: Locale): Promise<{
  filmTv: WorksFilmTvItem[];
  variety: WorksVarietyItem[];
}> {
  const entry = await getEntry('works', 'works');
  const raw = (entry?.data?.items ?? []) as unknown as RawWorksItem[];
  const filmTv: WorksFilmTvItem[] = [];
  const variety: WorksVarietyItem[] = [];

  for (let index = 0; index < raw.length; index += 1) {
    const item = raw[index];
    const sortKey = normalizeDateKey(item.date);
    if (item.kind === 'film-tv') {
      filmTv.push({
        index,
        kind: 'film-tv',
        title: pickText(item.title, lang),
        roleName: pickText(item.roleName, lang),
        tags: item.tags ?? [],
        ...(item.description ? { description: pickText(item.description, lang) } : {}),
        ...(item.sourceUrl ? { sourceUrl: item.sourceUrl } : {}),
        date: item.date,
        sortKey,
        characterPhoto: assetPath(item.characterPhoto),
        poster: item.poster.map(assetPath),
        behindScenes: (item.behindScenes ?? []).map(serializeMedia),
        ...(item.backgroundColor ? { backgroundColor: item.backgroundColor } : {}),
        ...(item.backgroundImage ? { backgroundImage: assetPath(item.backgroundImage) } : {}),
        ...(item.spineImage ? { spineImage: assetPath(item.spineImage) } : {}),
      });
    } else {
      variety.push({
        index,
        kind: 'variety',
        title: pickText(item.title, lang),
        tags: item.tags ?? [],
        cover: assetPath(item.cover),
        poster: (item.poster ?? []).map(assetPath),
        behindScenes: (item.behindScenes ?? []).map(serializeMedia),
        ...(item.description ? { description: pickText(item.description, lang) } : {}),
        ...(item.sourceUrl ? { sourceUrl: item.sourceUrl } : {}),
        date: item.date,
        sortKey,
      });
    }
  }

  const byDate = (a: { sortKey: string }, b: { sortKey: string }) =>
    b.sortKey.localeCompare(a.sortKey);
  return { filmTv: filmTv.sort(byDate), variety: variety.sort(byDate) };
}

/** 兼容旧引用：按日期+标题分组（v6 已由 getCategoryBlocks 取代，保留给潜在调用） */
export function groupByDate(items: ClientItem[]): DateGroupData[] {
  const map = new Map<string, DateGroupData>();
  for (const item of items) {
    const key = `${item.date}|${item.title}`;
    if (!map.has(key)) {
      map.set(key, { key, date: item.date, title: item.title, items: [] });
    }
    map.get(key)!.items.push(item);
  }
  return [...map.values()].sort((a, b) =>
    normalizeDateKey(b.date).localeCompare(normalizeDateKey(a.date)),
  );
}

/** 按年月分组的工具方法（供未来年份页扩展使用） */
export function groupByYearMonth(items: ClientItem[]): DateGroupData[] {
  const map = new Map<string, DateGroupData>();
  for (const item of items) {
    const key = `${item.year}-${String(item.month).padStart(2, '0')}`;
    if (!map.has(key)) {
      map.set(key, {
        key,
        date: `${item.date.slice(0, 7)}-01`,
        title: `${item.year}-${String(item.month).padStart(2, '0')}`,
        items: [],
      });
    }
    map.get(key)!.items.push(item);
  }
  return [...map.values()].sort((a, b) => b.key.localeCompare(a.key));
}

export function tagLabel(slug: string, lang: Locale = DEFAULT_LOCALE): string {
  const record = (tagsRegistry as Record<string, Partial<Record<Locale, string>>>)[slug];
  return record?.[lang] || record?.zh || slug;
}

export function extractTags(items: ClientItem[], lang: Locale = DEFAULT_LOCALE): TagInfo[] {
  const count = new Map<string, number>();
  items.forEach((item) =>
    item.tags.forEach((slug) => count.set(slug, (count.get(slug) ?? 0) + 1)),
  );
  return [...count.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([slug, n]) => ({ slug, label: tagLabel(slug, lang), count: n }));
}

export async function getAllTags(lang: Locale): Promise<AggregatedTag[]> {
  const usage = new Map<
    string,
    { count: number; byCategory: Map<TimelineCategory, number> }
  >();

  for (const category of TIMELINE_CATEGORIES) {
    const items = await getCategoryItems(category, lang);
    for (const item of items) {
      for (const slug of item.tags) {
        if (!usage.has(slug)) {
          usage.set(slug, { count: 0, byCategory: new Map() });
        }
        const record = usage.get(slug)!;
        record.count += 1;
        record.byCategory.set(category, (record.byCategory.get(category) ?? 0) + 1);
      }
    }
  }

  return [...usage.entries()]
    .map(([slug, record]) => {
      const bestCategory = [...record.byCategory.entries()].sort((a, b) => b[1] - a[1])[0][0];
      return {
        slug,
        label: tagLabel(slug, lang),
        count: record.count,
        category: bestCategory,
      };
    })
    .sort((a, b) => b.count - a.count || a.slug.localeCompare(b.slug));
}
