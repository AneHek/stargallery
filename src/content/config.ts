import { defineCollection, z } from 'astro:content';

/** 多语字符串：纯字符串（视为中文）或部分语言对象 */
const localizedString = z.union([
  z.string(),
  z.object({
    zh: z.string().optional(),
    en: z.string().optional(),
    ko: z.string().optional(),
  }),
]);

/** 仅本地图片路径：以 / 开头，指向 public/ 下的文件 */
const localImagePath = z.string().regex(/^\//, '本地图片路径需以 / 开头');

/** 图片来源：本地路径或 https 外链 */
const localOrRemoteImage = z.union([
  localImagePath,
  z.string().url().refine((url) => url.startsWith('https://'), '外链需为 https'),
]);

/** 书脊背景纯色：只接受 3/6 位 hex */
const cssColor = z
  .string()
  .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, '背景纯色需为 3/6 位 hex');

/** 日期：YYYY-MM-DD 或 YYYY-MM（月刊等无具体日） */
const contentDate = z
  .string()
  .regex(/^\d{4}-\d{2}(?:-\d{2})?$/, '日期需为 YYYY-MM-DD 或 YYYY-MM');

/** 视频项：url=来源页，poster=封面，embed=手动播放器（优先），duration=时长 */
const videoItem = z.object({
  url: z.string().url().refine((url) => /^https?:\/\//.test(url), '视频来源需为 http(s) URL'),
  poster: localOrRemoteImage.optional(),
  embed: z.string().url().optional(),
  duration: z.string().optional(),
});

/** 媒体项：字符串为图片直链，对象为视频 */
const mediaItem = z.union([localOrRemoteImage, videoItem]);

/* ── 四类（活动/杂志/粉丝见面会/机场照）：显式区块 ─────────────── */

/**
 * 来源：区块内的内容单元。描述与标签跟随来源，而非区块。
 * 一个来源一个框，媒体可多张（图片/视频混排）。
 */
const sourceSchema = z.object({
  sourceUrl: z.string().url().optional(),
  tags: z.array(z.string()).default([]),
  description: localizedString.optional(),
  media: z.array(mediaItem).min(1, '来源 media 至少需 1 项'),
});

/** 区块：只有 date 与 title，sources 装着该活动下的所有来源 */
const blockSchema = z.object({
  date: contentDate,
  title: localizedString,
  sources: z.array(sourceSchema).min(1, '区块至少需 1 个来源'),
});
const blockListSchema = z.object({ items: z.array(blockSchema) });

/* ── 两类（路人照/日常照）：扁平条目 ───────────────────────────── */

const flatItemSchema = z.object({
  date: contentDate,
  title: localizedString,
  tags: z.array(z.string()).default([]),
  description: localizedString.optional(),
  sourceUrl: z.string().url().optional(),
  media: z.array(mediaItem).min(1, 'media 至少需 1 项'),
});
const flatListSchema = z.object({ items: z.array(flatItemSchema) });

/** 作品：影视（书脊卡片） */
const worksFilmTv = z.object({
  kind: z.literal('film-tv'),
  date: contentDate,
  title: localizedString,
  roleName: localizedString,
  tags: z.array(z.string()).default([]),
  description: localizedString.optional(),
  sourceUrl: z.string().url().optional(),
  poster: z.array(localOrRemoteImage).min(1),
  /** 花絮：图片字符串与视频对象混排 */
  behindScenes: z.array(mediaItem).default([]),
  characterPhoto: localImagePath,
  backgroundColor: cssColor.optional(),
  backgroundImage: localImagePath.optional(),
  spineImage: localImagePath.optional(),
});

/** 作品：综艺（网格卡片）。海报可为空；点击后展示海报/花絮，两者皆空时用 cover 兜底 */
const worksVariety = z.object({
  kind: z.literal('variety'),
  date: contentDate,
  title: localizedString,
  tags: z.array(z.string()).default([]),
  cover: localImagePath,
  /** 海报：图片字符串数组，可为空 */
  poster: z.array(localOrRemoteImage).default([]),
  /** 花絮：图片字符串与视频对象混排，可为空 */
  behindScenes: z.array(mediaItem).default([]),
  description: localizedString.optional(),
  sourceUrl: z.string().url().optional(),
});

const worksSchema = z.discriminatedUnion('kind', [worksFilmTv, worksVariety]);
const worksListSchema = z.object({ items: z.array(worksSchema) });

export const collections = {
  works: defineCollection({ type: 'data', schema: worksListSchema }),
  // 四类：显式区块
  events: defineCollection({ type: 'data', schema: blockListSchema }),
  magazine: defineCollection({ type: 'data', schema: blockListSchema }),
  fanmeeting: defineCollection({ type: 'data', schema: blockListSchema }),
  airport: defineCollection({ type: 'data', schema: blockListSchema }),
  // 两类：扁平条目
  candid: defineCollection({ type: 'data', schema: flatListSchema }),
  daily: defineCollection({ type: 'data', schema: flatListSchema }),
};
