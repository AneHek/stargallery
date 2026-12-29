import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { WATCH_PLATFORMS } from './lib/constants';
import { isInstagramPost } from './lib/instagram';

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
  z.url().refine((url) => url.startsWith('https://'), '外链需为 https'),
]);

/** 书脊背景纯色：只接受 3/6 位 hex */
const cssColor = z
  .string()
  .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, '背景纯色需为 3/6 位 hex');

/** 日期：YYYY-MM-DD 或 YYYY-MM（月刊等无具体日）或 YYYY（仅知年份） */
const contentDate = z
  .string()
  .regex(/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/, '日期需为 YYYY-MM-DD、YYYY-MM 或 YYYY');

/** 本地视频路径：/videos/ 下的 mp4 / webm（落盘到 public/videos，须真实存在） */
const localVideoPath = z
  .string()
  .regex(/^\/videos\/.+\.(?:mp4|webm)$/, '本地视频需为 /videos/ 下的 mp4 / webm');

/**
 * 视频项：url=本地视频路径（直接播放）或 http(s) 来源页（四级播放器兜底），poster=封面，embed=手动播放器。
 * IG 帖子链接不允许作为视频项（走 instagramItem，不接受 embed）。
 */
const videoItem = z
  .object({
    url: z.union([
      localVideoPath,
      z
        .url()
        .refine((url) => /^https?:\/\//.test(url), '视频来源需为 http(s) 来源页或 /videos/ 本地路径'),
    ]),
    poster: localOrRemoteImage.optional(),
    embed: z.url().optional(),
    duration: z.string().optional(),
  })
  .refine((item) => !isInstagramPost(item.url), 'IG 帖子请使用 { url, poster } 入参，不支持作为视频项');

/**
 * Instagram 帖子项（v4.24）：类似视频项但**无 embed**。
 * url 必须是 IG 帖子链接；poster 可选（本地路径或 https），供卡片首图使用；strict 拒绝 embed / duration。
 * v4.33：imageCount / videoCount 可选入参（非负整数），用于统计帖子内图片 / 视频个数。
 */
const instagramItem = z
  .object({
    url: z
      .url()
      .refine(isInstagramPost, '需为 Instagram 帖子链接（/p/、/reel/、/tv/）'),
    poster: localOrRemoteImage.optional(),
    imageCount: z.number().int().min(0, '图片个数需为非负整数').optional(),
    videoCount: z.number().int().min(0, '视频个数需为非负整数').optional(),
  })
  .strict()
  .refine(
    (item) =>
      item.imageCount === undefined && item.videoCount === undefined
        ? true
        : (item.imageCount ?? 0) + (item.videoCount ?? 0) > 0,
    '图片个数与视频个数不能同时为 0',
  );

/** 媒体项：字符串为图片直链，对象为 IG 帖子项或视频项 */
const mediaItem = z.union([localOrRemoteImage, instagramItem, videoItem]);

/** 作品 slug：kebab-case 拉丁字符，三语共用，作为 /works/{slug}/ 路由 */
const workSlug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug 需为 kebab-case 拉丁字符');

/** 播放源：去哪看这部作品（与花絮来源的 sourceUrl 严格区分） */
const watchLinkSchema = z.object({
  platform: z.enum(WATCH_PLATFORMS),
  url: z.url(),
});

/** 花絮来源：一条来源一个对象，media 为图片/视频混排 */
const behindSourceSchema = z.object({
  date: contentDate.optional(),
  title: localizedString.optional(),
  sourceUrl: z.url().optional(),
  description: localizedString.optional(),
  media: z.array(mediaItem).min(1, '来源 media 至少需 1 项'),
});

/* ── 四类（活动/杂志/粉丝见面会/机场照）：显式区块 ─────────────── */

/**
 * 来源：区块内的内容单元。描述与标签跟随来源，而非区块。
 * 一个来源一个框，媒体可多张（图片/视频混排）。
 */
const sourceSchema = z.object({
  sourceUrl: z.url().optional(),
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
  sourceUrl: z.url().optional(),
  media: z.array(mediaItem).min(1, 'media 至少需 1 项'),
});
const flatListSchema = z.object({ items: z.array(flatItemSchema) });

/** 作品：影视（书脊卡片）。类型由所在目录决定（works/film、works/tv），条目不含 kind */
const worksFilmTv = z.object({
  date: contentDate,
  title: localizedString,
  slug: workSlug,
  roleName: localizedString,
  /** 标签：三语对象（也可写纯字符串视为中文）。**无需在 tags.json 注册**，
      与其它分类的 tags slug 语义不同，可写任意文本，如「医疗 · 悬疑」 */
  tags: z.array(localizedString).default([]),
  /** 播放源：平台 + 链接，空数组时 Hero 不渲染整行 */
  watchLinks: z.array(watchLinkSchema).default([]),
  description: localizedString.optional(),
  sourceUrl: z.url().optional(),
  poster: z.array(localOrRemoteImage).min(1),
  /** 花絮来源：一来源一卡（取代旧 behindScenes 扁平数组） */
  behindSources: z.array(behindSourceSchema).default([]),
  characterPhoto: localImagePath,
  backgroundColor: cssColor.optional(),
  backgroundImage: localImagePath.optional(),
  spineImage: localImagePath.optional(),
});

/** 作品：综艺（网格卡片）。类型由所在目录决定（works/variety），条目不含 kind */
const worksVariety = z.object({
  date: contentDate,
  title: localizedString,
  slug: workSlug,
  /** 标签：三语对象（也可写纯字符串视为中文）。**无需在 tags.json 注册**，
      与其它分类的 tags slug 语义不同，可写任意文本，如「医疗 · 悬疑」 */
  tags: z.array(localizedString).default([]),
  /** 播放源：平台 + 链接，空数组时 Hero 不渲染整行 */
  watchLinks: z.array(watchLinkSchema).default([]),
  cover: localImagePath,
  /** 海报：图片字符串数组，可为空 */
  poster: z.array(localOrRemoteImage).default([]),
  /** 花絮来源：一来源一卡（取代旧 behindScenes 扁平数组） */
  behindSources: z.array(behindSourceSchema).default([]),
  description: localizedString.optional(),
  sourceUrl: z.url().optional(),
});

/**
 * 作品联合类型：条目不再带 `kind`，形态由字段组合区分
 * （影视必须有 roleName / characterPhoto / poster；综艺必须有 cover）。
 * 类型与目录是否匹配由 `scripts/validate-data.mjs` 强校验，Zod 看不到文件路径。
 */
const worksSchema = z.union([worksFilmTv, worksVariety]);
const worksListSchema = z.object({ items: z.array(worksSchema) });

/**
 * 内容集合（Astro 6 Content Layer）：
 * 每个集合用 glob loader 加载 src/content/<集合名>/ 下的 JSON 分片，
 * entry id 为相对集合目录的路径（如 `tv/2026/works`、`2026/events`），与旧 data 集合保持一致。
 */
export const collections = {
  works: defineCollection({
    loader: glob({ pattern: '**/*.json', base: './src/content/works' }),
    schema: worksListSchema,
  }),
  // 四类：显式区块
  events: defineCollection({
    loader: glob({ pattern: '**/*.json', base: './src/content/events' }),
    schema: blockListSchema,
  }),
  magazine: defineCollection({
    loader: glob({ pattern: '**/*.json', base: './src/content/magazine' }),
    schema: blockListSchema,
  }),
  fanmeeting: defineCollection({
    loader: glob({ pattern: '**/*.json', base: './src/content/fanmeeting' }),
    schema: blockListSchema,
  }),
  airport: defineCollection({
    loader: glob({ pattern: '**/*.json', base: './src/content/airport' }),
    schema: blockListSchema,
  }),
  // 两类：扁平条目
  candid: defineCollection({
    loader: glob({ pattern: '**/*.json', base: './src/content/candid' }),
    schema: flatListSchema,
  }),
  daily: defineCollection({
    loader: glob({ pattern: '**/*.json', base: './src/content/daily' }),
    schema: flatListSchema,
  }),
};
