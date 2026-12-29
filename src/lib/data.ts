import { getCollection } from 'astro:content';
import tagsRegistry from '../data/tags.json';
import {
  DEFAULT_LOCALE,
  TIMELINE_CATEGORIES,
  WATCH_PLATFORM_LABEL,
  type Category,
  type Locale,
  type TimelineCategory,
  type WatchPlatform,
} from './constants';
import { pickText, type LocalizedString } from './i18n-content';
import { assetPath } from './paths';
import { IG_HINT_IMAGE, isInstagramPost } from './instagram';
import { youtubeDefaultPoster } from './video-providers';

/**
 * 媒体项：图片直链或视频对象（已在服务端本地化）。
 * v4.24：IG 帖子项同样是 kind:'image'，url 为帖子链接，poster 为其卡片封面（非首项可省略）。
 */
export interface MediaItem {
  kind: 'image' | 'video';
  url: string;
  poster?: string;
  embed?: string;
  duration?: string;
  /** IG 帖子内图片个数（v4.33，仅 IG 项） */
  imageCount?: number;
  /** IG 帖子内视频个数（v4.33，仅 IG 项） */
  videoCount?: number;
}

/** 来源媒体汇总（v4.33）：图片 / 视频个数与总媒体数；多帖子按帖子入参累加 */
export interface MediaSummary {
  imageCount: number;
  videoCount: number;
  /** 总媒体数 = imageCount + videoCount */
  total: number;
}

/**
 * 汇总 media[] 的真实媒体数。
 * - 普通图片字符串 / 视频对象各计 1；
 * - IG 帖子项按 imageCount / videoCount 入参累加，两者均缺省时按 1 计（兼容旧数据）；
 * - 同一来源内多个帖子自动求和。
 * @param media 已序列化的媒体项
 * @returns 图片数、视频数与总媒体数
 */
export function summarizeMedia(media: MediaItem[]): MediaSummary {
  let imageCount = 0;
  let videoCount = 0;
  for (const item of media) {
    if (item.kind === 'video') {
      videoCount += 1;
      continue;
    }
    if (isInstagramPost(item.url)) {
      if (item.imageCount !== undefined || item.videoCount !== undefined) {
        imageCount += item.imageCount ?? 0;
        videoCount += item.videoCount ?? 0;
      } else {
        imageCount += 1;
      }
      continue;
    }
    imageCount += 1;
  }
  return { imageCount, videoCount, total: imageCount + videoCount };
}

/* ── 目录分层（v4.20）辅助 ─────────────────────────────────────── */

/**
 * entry id 含路径（`tv/2026/works`、`2026/events`）。
 * 派生 entryKey 作为 DOM 键与排序依据：斜杠换连字符（`tv-2026-works`）。
 */
export function entryKey(id: string): string {
  return id.replaceAll('/', '-');
}

/** 作品类型由类型目录首段决定：film / tv → film-tv，variety → variety */
export function workKindOf(entryId: string): 'film-tv' | 'variety' {
  return entryId.startsWith('variety/') ? 'variety' : 'film-tv';
}

/** 集合内单个 entry（多文件之一） */
interface CollectionEntryData<T> {
  /** entry id，含目录路径（如 `tv/2026/works`） */
  id: string;
  items: T[];
}

/**
 * 读取集合全部 entry 的 items，并按 entry id 字典序稳定排序。
 * Content Layer 的 glob loader 每个 JSON 分片为一个 entry；同集合跨年/跨类型文件在此合并。
 */
async function loadCollection<T>(collection: Category): Promise<CollectionEntryData<T>[]> {
  const entries = await getCollection(collection);
  return entries
    .map((entry) => ({
      id: entry.id,
      items: (((entry.data as { items?: unknown }).items ?? []) as T[]),
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

/** 播放源：去哪看这部作品（与花絮来源的 sourceUrl 严格区分） */
export interface WatchLink {
  platform: WatchPlatform;
  url: string;
  /** 当前语言的平台名，取自 WATCH_PLATFORM_LABEL */
  label: string;
}

/** 花絮来源卡片：一条来源一张卡，点击进通用媒体弹窗 */
export interface BehindSourceItem {
  /** 作品内唯一键，用于 DOM 定位与弹窗数据源 */
  key: string;
  date?: string;
  title: string;
  description?: string;
  sourceUrl?: string;
  media: MediaItem[];
  /** 封面：取 media[0]，IG 帖子链接会跳过，失败时为 '' */
  thumbnail: string;
  /** 总媒体数（含 IG 帖子入参，v4.33） */
  mediaCount: number;
  /** 图片 / 视频 / 总数汇总（v4.33） */
  mediaSummary: MediaSummary;
  /** media[0] 是否为视频（卡片左上角「视频」角标） */
  isVideoFirst: boolean;
  /** 归一化日期（YYYY-MM-DD）；无日期为 ''，排序时排最后 */
  sortKey: string;
}

/** 同系列上/下一部导航项 */
export interface WorkNavItem {
  slug: string;
  title: string;
  year: number;
}

/**
 * 作品详情页数据（§6.2.5）。
 * 海报与花絮媒体均已完成 assetPath 本地化；IG 帖子链接保留为 image 项，由查看器/弹窗识别。
 */
export interface WorkDetail {
  slug: string;
  kind: 'film-tv' | 'variety';
  title: string;
  /** 仅影视有角色名 */
  roleName?: string;
  year: number;
  date: string;
  /** i18n key：影视 works.kindFilm / 综艺 works.kindVariety */
  kindLabelKey: string;
  tags: string[];
  description?: string;
  /** 海报轮播源（MediaItem[]）：影视海报 / 综艺 poster[]，可为空 */
  poster: MediaItem[];
  watchLinks: WatchLink[];
  behindSources: BehindSourceItem[];
  /** 组内上一部（列表顺序中更靠前，即更新的一部）；组内无则 undefined */
  prev?: WorkNavItem;
  /** 组内下一部（列表顺序中更靠后，即更早的一部）；组内无则 undefined */
  next?: WorkNavItem;
  /** 综艺封面：无海报时 Hero 兜底 */
  cover?: MediaItem;
  /** 影视书脊图（已 assetPath） */
  spineImage?: string;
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
  /** 图片 / 视频 / 总媒体数汇总（v4.33；卡片角标按 total 显示） */
  mediaSummary: MediaSummary;
  thumbnail: string;
}

/** 区块：四类专用，一个区块对应页面上的一个日期+标题分组 */
export interface BlockData {
  key: string;
  index: number;
  /** 所属数据文件的 entry id（如 `2026/events`），本地编辑接口用于定位区域 */
  entryId: string;
  /** 区块在所属 entry `items` 数组中的下标（v4.26 本地编辑用） */
  blockIndex: number;
  date: string;
  sortKey: string;
  title: string;
  /** 区块自己的来源列表（每个来源一个框） */
  sources: ClientItem[];
}

export interface WorksFilmTvItem {
  /** 列表页锚点仍在用，保留 works.json 中的原始索引 */
  index: number;
  kind: 'film-tv';
  slug: string;
  title: string;
  roleName: string;
  tags: string[];
  description?: string;
  sourceUrl?: string;
  date: string;
  sortKey: string;
  characterPhoto: string;
  /** 海报 URL 列表，供列表页/书脊复用 */
  poster: string[];
  /** 海报媒体项，供详情页轮播 */
  posterMedia: MediaItem[];
  watchLinks: WatchLink[];
  /** 花絮来源（已按日期倒序，一来源一卡） */
  behindSources: BehindSourceItem[];
  backgroundColor?: string;
  backgroundImage?: string;
  spineImage?: string;
}

export interface WorksVarietyItem {
  index: number;
  kind: 'variety';
  slug: string;
  title: string;
  tags: string[];
  cover: string;
  /** 海报（可为空）：列表页用 URL 字符串 */
  poster: string[];
  /** 海报媒体项，供详情页轮播 */
  posterMedia: MediaItem[];
  watchLinks: WatchLink[];
  /** 花絮来源（已按日期倒序，一来源一卡） */
  behindSources: BehindSourceItem[];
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
/** IG 帖子项：url 为帖子链接，poster 可选，imageCount / videoCount 可选（无 embed / duration） */
interface RawInstagram {
  url: string;
  poster?: string;
  imageCount?: number;
  videoCount?: number;
}
type RawMedia = string | RawInstagram | RawVideo;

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

interface RawWatchLink {
  platform: WatchPlatform;
  url: string;
}

interface RawBehindSource {
  date?: string;
  title?: LocalizedString;
  sourceUrl?: string;
  description?: LocalizedString;
  media: RawMedia[];
}

/** 作品标签：三语对象或纯字符串（视为中文），免注册 */
type RawWorkTag = string | LocalizedString;

interface RawWorksFilmTv {
  date: string;
  title: LocalizedString;
  slug: string;
  roleName: LocalizedString;
  tags?: RawWorkTag[];
  watchLinks?: RawWatchLink[];
  description?: LocalizedString;
  sourceUrl?: string;
  poster: string[];
  behindSources?: RawBehindSource[];
  characterPhoto: string;
  backgroundColor?: string;
  backgroundImage?: string;
  spineImage?: string;
}

interface RawWorksVariety {
  date: string;
  title: LocalizedString;
  slug: string;
  tags?: RawWorkTag[];
  watchLinks?: RawWatchLink[];
  cover: string;
  poster?: string[];
  behindSources?: RawBehindSource[];
  description?: LocalizedString;
  sourceUrl?: string;
}

type RawWorksItem = RawWorksFilmTv | RawWorksVariety;

/* ── 日期与平台工具 ────────────────────────────────────────────── */

export function normalizeDateKey(date: string): string {
  if (/^\d{4}$/.test(date)) return `${date}-01-01`;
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
  // v4.24：IG 帖子对象 { url, poster?, imageCount?, videoCount? } → 图片类媒体项，poster 仅用于卡片首图
  if (isInstagramPost(raw.url)) {
    const ig = raw as RawInstagram;
    return {
      kind: 'image',
      url: ig.url,
      ...(ig.poster ? { poster: assetPath(ig.poster) } : {}),
      ...(ig.imageCount !== undefined ? { imageCount: ig.imageCount } : {}),
      ...(ig.videoCount !== undefined ? { videoCount: ig.videoCount } : {}),
    };
  }
  const video = raw as RawVideo;
  // 未显式填写 poster 的 YouTube 视频按视频 ID 自动补充 sddefault 封面（显式 poster 优先）
  const poster = video.poster || youtubeDefaultPoster(video.url);
  return {
    kind: 'video',
    // 本地视频（/videos/...）需套 base 前缀；http(s) 来源页原样输出
    url: video.url.startsWith('/') ? assetPath(video.url) : video.url,
    ...(poster ? { poster: assetPath(poster) } : {}),
    ...(video.embed ? { embed: video.embed } : {}),
    ...(video.duration ? { duration: video.duration } : {}),
  };
}

/**
 * 卡片首图推导。
 * - 视频取 poster；
 * - 首项为 IG 帖子：有 poster 用 poster，无 poster 用三语提示图（不再向后找普通图片）；
 * - 其余图片取自身 url。
 */
function deriveThumbnail(media: MediaItem[]): string {
  const first = media[0];
  if (!first) return '';
  if (first.kind === 'video') return first.poster ?? '';
  if (isInstagramPost(first.url)) return first.poster ?? assetPath(IG_HINT_IMAGE);
  return first.url;
}

/** 播放源 → 带当前语言平台名的 WatchLink[] */
function serializeWatchLinks(raw: RawWatchLink[] | undefined, lang: Locale): WatchLink[] {
  return (raw ?? []).map((link) => ({
    platform: link.platform,
    url: link.url,
    label: WATCH_PLATFORM_LABEL[link.platform]?.[lang] ?? link.platform,
  }));
}

/** 花絮来源 → BehindSourceItem[]，按日期倒序（无日期排最后，同日保持原始顺序） */
function serializeBehindSources(
  raw: RawBehindSource[] | undefined,
  lang: Locale,
  slug: string,
): BehindSourceItem[] {
  return (raw ?? [])
    .map((source, index) => {
      const media = source.media.map(serializeMedia);
      const mediaSummary = summarizeMedia(media);
      const date = source.date;
      const description = source.description ? pickText(source.description, lang) : '';
      return {
        key: `${slug}-b${index}`,
        ...(date ? { date } : {}),
        title: source.title ? pickText(source.title, lang) : '',
        ...(description ? { description } : {}),
        ...(source.sourceUrl ? { sourceUrl: source.sourceUrl } : {}),
        media,
        thumbnail: deriveThumbnail(media),
        mediaCount: mediaSummary.total,
        mediaSummary,
        isVideoFirst: media[0]?.kind === 'video',
        sortKey: date ? normalizeDateKey(date) : '',
      };
    })
    .sort((a, b) => {
      if (!a.sortKey && !b.sortKey) return 0;
      if (!a.sortKey) return 1;
      if (!b.sortKey) return -1;
      return b.sortKey.localeCompare(a.sortKey);
    });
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
  const mediaSummary = summarizeMedia(media);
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
    mediaSummary,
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
  const entries = await loadCollection<RawBlock | RawFlatItem>(category);

  if (isBlockCategory(category)) {
    const out: ClientItem[] = [];
    for (const { id, items } of entries) {
      const blocks = items as RawBlock[];
      blocks.forEach((block, bIndex) => {
        const title = pickText(block.title, lang);
        block.sources.forEach((source, sIndex) => {
          out.push(
            serializeSource(source, {
              // 跨文件唯一：entryKey + 文件内序号，避免多年文件同序号冲突
              sourceId: `${entryKey(id)}:${bIndex}-${sIndex}`,
              groupIndex: out.length,
              title,
              date: block.date,
              category,
              lang,
            }),
          );
        });
      });
    }
    return out.sort(
      (a, b) =>
        b.sortKey.localeCompare(a.sortKey) ||
        a.sourceId.localeCompare(b.sourceId, undefined, { numeric: true }),
    );
  }

  const out: ClientItem[] = [];
  for (const { id, items } of entries) {
    (items as RawFlatItem[]).forEach((item, index) => {
      out.push(
        serializeSource(item, {
          sourceId: `${entryKey(id)}:f-${index}`,
          groupIndex: out.length,
          title: pickText(item.title, lang),
          date: item.date,
          category,
          lang,
        }),
      );
    });
  }
  return out.sort(
    (a, b) =>
      b.sortKey.localeCompare(a.sortKey) ||
      a.sourceId.localeCompare(b.sourceId, undefined, { numeric: true }),
  );
}

/** 读取四类区块（含来源），按日期倒序；页面直接按区块渲染，不再依赖 title 字符串聚合 */
export async function getCategoryBlocks(
  category: TimelineCategory,
  lang: Locale,
): Promise<BlockData[]> {
  if (!isBlockCategory(category)) return [];
  const entries = await loadCollection<RawBlock>(category);
  const blocks: BlockData[] = [];
  for (const { id, items } of entries) {
    items.forEach((block, index) => {
      const title = pickText(block.title, lang);
      const sortKey = normalizeDateKey(block.date);
      // 全局序号：跨年份目录后仍需唯一、稳定的 block 索引与 DOM key
      const globalIndex = blocks.length;
      blocks.push({
        key: `${entryKey(id)}:${index}`,
        index: globalIndex,
        entryId: id,
        blockIndex: index,
        date: block.date,
        sortKey,
        title,
        sources: block.sources.map((source, sIndex) =>
          serializeSource(source, {
            sourceId: `${entryKey(id)}:${index}-${sIndex}`,
            groupIndex: globalIndex,
            title,
            date: block.date,
            category,
            lang,
          }),
        ),
      });
    });
  }
  return blocks.sort(
    (a, b) => b.sortKey.localeCompare(a.sortKey) || a.key.localeCompare(b.key),
  );
}

/** 读取作品数据并拆分为影视与综艺两组（类型由 `works/<type>/` 目录决定） */
export async function getWorksItems(lang: Locale): Promise<{
  filmTv: WorksFilmTvItem[];
  variety: WorksVarietyItem[];
}> {
  const entries = await loadCollection<RawWorksItem>('works');
  const filmTv: WorksFilmTvItem[] = [];
  const variety: WorksVarietyItem[] = [];
  let index = 0;

  for (const { id, items } of entries) {
    const kind = workKindOf(id);
    for (const item of items) {
      const sortKey = normalizeDateKey(item.date);
      if (kind === 'film-tv') {
        const film = item as RawWorksFilmTv;
        filmTv.push({
          index,
          kind: 'film-tv',
          slug: film.slug,
          title: pickText(film.title, lang),
          roleName: pickText(film.roleName, lang),
          tags: (film.tags ?? []).map((tag) => pickText(tag, lang)),
          ...(film.description ? { description: pickText(film.description, lang) } : {}),
          ...(film.sourceUrl ? { sourceUrl: film.sourceUrl } : {}),
          date: film.date,
          sortKey,
          characterPhoto: assetPath(film.characterPhoto),
          poster: film.poster.map(assetPath),
          posterMedia: film.poster.map(serializeMedia),
          watchLinks: serializeWatchLinks(film.watchLinks, lang),
          behindSources: serializeBehindSources(film.behindSources, lang, film.slug),
          ...(film.backgroundColor ? { backgroundColor: film.backgroundColor } : {}),
          ...(film.backgroundImage ? { backgroundImage: assetPath(film.backgroundImage) } : {}),
          ...(film.spineImage ? { spineImage: assetPath(film.spineImage) } : {}),
        });
      } else {
        const show = item as RawWorksVariety;
        variety.push({
          index,
          kind: 'variety',
          slug: show.slug,
          title: pickText(show.title, lang),
          tags: (show.tags ?? []).map((tag) => pickText(tag, lang)),
          cover: assetPath(show.cover),
          poster: (show.poster ?? []).map(assetPath),
          posterMedia: (show.poster ?? []).map(serializeMedia),
          watchLinks: serializeWatchLinks(show.watchLinks, lang),
          behindSources: serializeBehindSources(show.behindSources, lang, show.slug),
          ...(show.description ? { description: pickText(show.description, lang) } : {}),
          ...(show.sourceUrl ? { sourceUrl: show.sourceUrl } : {}),
          date: show.date,
          sortKey,
        });
      }
      index += 1;
    }
  }

  const byDate = (a: { sortKey: string }, b: { sortKey: string }) =>
    b.sortKey.localeCompare(a.sortKey);
  return { filmTv: filmTv.sort(byDate), variety: variety.sort(byDate) };
}

/** 作品路由条目：供详情页 getStaticPaths 使用（23 条） */
export interface WorkSlugEntry {
  slug: string;
  kind: 'film-tv' | 'variety';
  /** 预留语言字段：slug 三语共用，当前不区分 */
  lang?: Locale;
}

/** 读取全部作品 slug（三语共用，故与 lang 无关），供 /works/{slug}/ 的 getStaticPaths 使用 */
export async function getAllWorkSlugs(): Promise<WorkSlugEntry[]> {
  const entries = await loadCollection<RawWorksItem>('works');
  const out: WorkSlugEntry[] = [];
  for (const { id, items } of entries) {
    const kind = workKindOf(id);
    items.forEach((item) => out.push({ slug: item.slug, kind }));
  }
  return out;
}

/** 作品 → 同系列导航项（已本地化标题） */
function toWorkNav(item: RawWorksItem, lang: Locale): WorkNavItem {
  return {
    slug: item.slug,
    title: pickText(item.title, lang),
    year: Number(normalizeDateKey(item.date).slice(0, 4)),
  };
}

/**
 * 读取单部作品详情（§6.2.5）。
 * - 海报转 MediaItem[]：IG 帖子链接保留为 image 项，由查看器/弹窗自行识别；
 * - behindSources 媒体已完成 assetPath，并按日期倒序（无日期排最后）；
 * - 同系列上/下一部：先影视组、后综艺组，各自按 sortKey 倒序（与列表页一致）取相邻项，
 *   跨组不串 —— 影视最后一部没有 next，综艺第一部没有 prev。
 */
export async function getWorkDetail(lang: Locale, slug: string): Promise<WorkDetail | undefined> {
  const entries = await loadCollection<RawWorksItem>('works');
  // 合并全部年份/类型目录：kind 由 entry 所属类型目录注入
  const all = entries.flatMap(({ id, items }) =>
    items.map((item) => ({ item, kind: workKindOf(id) })),
  );
  const found = all.find(({ item }) => item.slug === slug);
  if (!found) return undefined;
  const current = found.item;
  const currentKind = found.kind;

  // 列表顺序：日期倒序（与列表页一致），sort 稳定
  const sorted = [...all].sort((a, b) =>
    normalizeDateKey(b.item.date).localeCompare(normalizeDateKey(a.item.date)),
  );
  const filmTv = sorted.filter((entry) => entry.kind === 'film-tv');
  const variety = sorted.filter((entry) => entry.kind === 'variety');
  const siblings = currentKind === 'film-tv' ? filmTv : variety;
  const position = siblings.findIndex((entry) => entry.item.slug === slug);
  const prev = position > 0 ? toWorkNav(siblings[position - 1].item, lang) : undefined;
  const next =
    position >= 0 && position < siblings.length - 1
      ? toWorkNav(siblings[position + 1].item, lang)
      : undefined;

  const description = current.description ? pickText(current.description, lang) : '';

  return {
    slug: current.slug,
    kind: currentKind,
    title: pickText(current.title, lang),
    ...(currentKind === 'film-tv'
      ? { roleName: pickText((current as RawWorksFilmTv).roleName, lang) }
      : {}),
    year: Number(normalizeDateKey(current.date).slice(0, 4)),
    date: current.date,
    kindLabelKey: currentKind === 'film-tv' ? 'works.kindFilm' : 'works.kindVariety',
    tags: (current.tags ?? []).map((tag) => pickText(tag, lang)),
    ...(description ? { description } : {}),
    poster: (current.poster ?? []).map(serializeMedia),
    watchLinks: serializeWatchLinks(current.watchLinks, lang),
    behindSources: serializeBehindSources(current.behindSources, lang, current.slug),
    ...(prev ? { prev } : {}),
    ...(next ? { next } : {}),
    ...(currentKind === 'variety'
      ? { cover: serializeMedia((current as RawWorksVariety).cover) }
      : (current as RawWorksFilmTv).spineImage
        ? { spineImage: assetPath((current as RawWorksFilmTv).spineImage as string) }
        : {}),
  };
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
