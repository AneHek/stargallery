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

/** 图片来源：本地路径或 https 外链（可外链字段专用） */
const localOrRemoteImage = z.union([
  localImagePath,
  z.string().url().refine((url) => url.startsWith('https://'), '外链需为 https'),
]);

/** 书脊背景纯色：只接受 3/6 位 hex，避免注入任意 CSS 值 */
const cssColor = z
  .string()
  .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, '背景纯色需为 3/6 位 hex');

const baseFields = {
  id: z.string().regex(/^[a-z0-9-]+$/, 'id 只能用小写字母/数字/连字符'),
  title: localizedString,
  date: z.coerce.date(),
  platform: z.enum(['bilibili', 'weibo', 'douyin', 'youtube', 'other']),
  thumbnail: localOrRemoteImage,
  tags: z.array(z.string()).default([]),
  description: localizedString.optional(),
  sourceUrl: z.string().url().optional(),
  featured: z.boolean().default(false),
};

const videoItem = z.object({
  ...baseFields,
  type: z.literal('video'),
  embedUrl: z.string().url().optional(),
  duration: z.string().optional(),
});

const imageItem = z.object({
  ...baseFields,
  type: z.literal('image'),
  images: z.array(localOrRemoteImage).min(1),
});

const itemSchema = z.discriminatedUnion('type', [videoItem, imageItem]);
/** Astro 4 数据集合要求 entry 根为对象，数组放在 items 字段中 */
const listSchema = z.object({ items: z.array(itemSchema) });

/** 作品专用：电视剧 / 电影（书脊卡片） */
const worksFilmTv = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/, 'id 只能用小写字母/数字/连字符'),
  kind: z.literal('film-tv'),
  title: localizedString,
  roleName: localizedString,
  characterPhoto: localImagePath,
  poster: z.array(localOrRemoteImage).min(1),
  behindScenes: z.array(localOrRemoteImage).default([]),
  description: localizedString.optional(),
  sourceUrl: z.string().url().optional(),
  date: z.coerce.date(),
  backgroundColor: cssColor.optional(),
  backgroundImage: localImagePath.optional(),
  spineImage: localImagePath.optional(),
});

/** 作品专用：综艺（网格卡片） */
const worksVariety = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/, 'id 只能用小写字母/数字/连字符'),
  kind: z.literal('variety'),
  title: localizedString,
  cover: localImagePath,
  description: localizedString.optional(),
  sourceUrl: z.string().url().optional(),
  date: z.coerce.date(),
});

const worksSchema = z.discriminatedUnion('kind', [worksFilmTv, worksVariety]);
const worksListSchema = z.object({ items: z.array(worksSchema) });

export const collections = {
  works: defineCollection({ type: 'data', schema: worksListSchema }),
  events: defineCollection({ type: 'data', schema: listSchema }),
  magazine: defineCollection({ type: 'data', schema: listSchema }),
  fanmeeting: defineCollection({ type: 'data', schema: listSchema }),
  airport: defineCollection({ type: 'data', schema: listSchema }),
  candid: defineCollection({ type: 'data', schema: listSchema }),
  daily: defineCollection({ type: 'data', schema: listSchema }),
};
