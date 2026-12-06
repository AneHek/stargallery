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

/** 传给客户端的轻量条目结构 */
export interface ClientItem {
  id: string;
  title: string;
  category: Category;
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

export interface WorksFilmTvItem {
  id: string;
  kind: 'film-tv';
  title: string;
  roleName: string;
  characterPhoto: string;
  poster: string[];
  behindScenes: string[];
  description?: string;
  sourceUrl?: string;
  date: string;
  backgroundColor?: string;
  backgroundImage?: string;
  spineImage?: string;
}

export interface WorksVarietyItem {
  id: string;
  kind: 'variety';
  title: string;
  cover: string;
  description?: string;
  sourceUrl?: string;
  date: string;
}

export type WorksItem = WorksFilmTvItem | WorksVarietyItem;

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

interface RawBase {
  id: string;
  title: LocalizedString;
  date: Date | string;
  platform: string;
  thumbnail: string;
  tags: string[];
  description?: LocalizedString;
  sourceUrl?: string;
  featured?: boolean;
}

type RawItem =
  | (RawBase & { type: 'video'; embedUrl?: string; duration?: string })
  | (RawBase & { type: 'image'; images: string[] });

interface RawWorksFilmTv {
  id: string;
  kind: 'film-tv';
  title: LocalizedString;
  roleName: LocalizedString;
  characterPhoto: string;
  poster: string[];
  behindScenes?: string[];
  description?: LocalizedString;
  sourceUrl?: string;
  date: Date | string;
  backgroundColor?: string;
  backgroundImage?: string;
  spineImage?: string;
}

interface RawWorksVariety {
  id: string;
  kind: 'variety';
  title: LocalizedString;
  cover: string;
  description?: LocalizedString;
  sourceUrl?: string;
  date: Date | string;
}

type RawWorksItem = RawWorksFilmTv | RawWorksVariety;

/** 读取某分类的原始数组 */
export async function loadCategory(category: Category): Promise<RawItem[]> {
  const entry = await getEntry(category, category);
  return (entry?.data?.items ?? []) as unknown as RawItem[];
}

/** 将原始条目序列化为当前语言的客户端结构 */
function serialize(item: RawItem, category: Category, lang: Locale): ClientItem {
  const date = new Date(item.date);
  return {
    id: item.id,
    title: pickText(item.title, lang),
    category,
    date: date.toISOString().slice(0, 10),
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    type: item.type,
    platform: item.platform,
    thumbnail: assetPath(item.thumbnail),
    tags: item.tags ?? [],
    images: item.type === 'image' ? item.images.map(assetPath) : undefined,
    embedUrl: item.type === 'video' ? item.embedUrl : undefined,
    sourceUrl: item.sourceUrl,
    description: item.description ? pickText(item.description, lang) : undefined,
    duration: item.type === 'video' ? item.duration : undefined,
  };
}

/** 读取、本地化并按日期倒序排序某分类条目 */
export async function getCategoryItems(
  category: Category,
  lang: Locale,
): Promise<ClientItem[]> {
  const raw = await loadCategory(category);
  return raw
    .map((item) => serialize(item, category, lang))
    .sort((a, b) => b.date.localeCompare(a.date));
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

  for (const item of raw) {
    const date = new Date(item.date).toISOString().slice(0, 10);
    if (item.kind === 'film-tv') {
      filmTv.push({
        id: item.id,
        kind: 'film-tv',
        title: pickText(item.title, lang),
        roleName: pickText(item.roleName, lang),
        characterPhoto: assetPath(item.characterPhoto),
        poster: item.poster.map(assetPath),
        behindScenes: (item.behindScenes ?? []).map(assetPath),
        description: item.description ? pickText(item.description, lang) : undefined,
        sourceUrl: item.sourceUrl,
        date,
        ...(item.backgroundColor ? { backgroundColor: item.backgroundColor } : {}),
        ...(item.backgroundImage ? { backgroundImage: assetPath(item.backgroundImage) } : {}),
        ...(item.spineImage ? { spineImage: assetPath(item.spineImage) } : {}),
      });
    } else {
      variety.push({
        id: item.id,
        kind: 'variety',
        title: pickText(item.title, lang),
        cover: assetPath(item.cover),
        description: item.description ? pickText(item.description, lang) : undefined,
        sourceUrl: item.sourceUrl,
        date,
      });
    }
  }

  const byDate = (a: { date: string }, b: { date: string }) => b.date.localeCompare(a.date);
  return { filmTv: filmTv.sort(byDate), variety: variety.sort(byDate) };
}

/** 按日期 + 当前语言标题分组，用于分类页时间线 */
export function groupByDate(items: ClientItem[]): DateGroupData[] {
  const map = new Map<string, DateGroupData>();
  for (const item of items) {
    const key = `${item.date}|${item.title}`;
    if (!map.has(key)) {
      map.set(key, { key, date: item.date, title: item.title, items: [] });
    }
    map.get(key)!.items.push(item);
  }
  return [...map.values()].sort((a, b) => b.date.localeCompare(a.date));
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

/** 标签 slug → 当前语言显示名 */
export function tagLabel(slug: string, lang: Locale = DEFAULT_LOCALE): string {
  const record = (tagsRegistry as Record<string, Partial<Record<Locale, string>>>)[slug];
  return record?.[lang] || record?.zh || slug;
}

/** 提取某分类实际使用的标签，按条目数降序 */
export function extractTags(items: ClientItem[], lang: Locale = DEFAULT_LOCALE): TagInfo[] {
  const count = new Map<string, number>();
  items.forEach((item) =>
    item.tags.forEach((slug) => count.set(slug, (count.get(slug) ?? 0) + 1)),
  );
  return [...count.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([slug, n]) => ({ slug, label: tagLabel(slug, lang), count: n }));
}

/** 汇总时间线分类的标签，并记录使用最多的分类 */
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
