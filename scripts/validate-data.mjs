/**
 * 数据校验（v4.20：年份目录 + 作品类型目录）。
 *
 * 目录约定：
 *   src/content/works/<film|tv|variety>/<YYYY>/works.json
 *   src/content/<category>/<YYYY>/<category>.json   （events / magazine / fanmeeting / airport / candid / daily）
 *
 * 本次新增校验：
 *   ① 目录层级与文件名合法（多余层级、非 4 位年份、文件名与集合名不符均报错）
 *   ② 目录年份 = 条目年份
 *   ③ 作品条目不得含 `kind`（类型只有一个来源，即类型目录）
 *   ④ 类型目录与形态匹配（film/tv 必须有 roleName/characterPhoto/poster 且不得有 cover；variety 反之）
 *   ⑤ 作品 slug 跨全部年份/类型目录唯一
 *   ⑥ 真实日历校验（2026-02-31 之类被拦截）
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const contentDir = join(root, 'src/content');
const locales = ['zh', 'en', 'ko'];
const blockCategories = ['events', 'magazine', 'fanmeeting', 'airport'];
const flatCategories = ['candid', 'daily'];
const workTypes = ['film', 'tv', 'variety'];
// 与 src/lib/constants.ts 的 SOCIAL_SOURCES / SOCIAL_META 保持一致
const socialSources = ['ig', 'weibo', 'facebook', 'threads', 'x', 'tiktok'];
// 与 src/lib/constants.ts 的 WATCH_PLATFORMS 保持一致
const watchPlatforms = [
  'netflix',
  'viki',
  'disney',
  'wavve',
  'tving',
  'iqiyi',
  'tencent',
  'youku',
  'youtube',
  'bilibili',
  'coupangplay',
  'watcha',
  'sbs官网',
  'mbc官网',
  'jtbc官网',
  'tvn官网',
  'other',
];
const socialIconPaths = {
  ig: '/images/icons/ig.png',
  weibo: '/images/icons/weibo.svg',
  facebook: '/images/icons/facebook.svg',
  threads: '/images/icons/threads.webp',
  x: '/images/icons/x.svg',
  tiktok: '/images/icons/tiktok.svg',
};
// 与 src/lib/instagram.ts 保持一致：IG 帖子链接（/p/、/reel/、/reels/、/tv/）
const instagramPostPattern =
  /^https?:\/\/(?:www\.)?instagram\.com\/(p|reel|reels|tv)\/[A-Za-z0-9_-]+/i;
const isInstagramPostUrl = (url) => typeof url === 'string' && instagramPostPattern.test(url);
const tags = JSON.parse(readFileSync(join(root, 'src/data/tags.json'), 'utf8'));

const errors = [];
const warnings = [];
let totalBlocks = 0;
let blockSources = 0;
let totalFlat = 0;
let totalWorks = 0;
const workTypeCount = { film: 0, tv: 0, variety: 0 };

/** 递归列出某集合目录下的全部 .json（.bak 等非 .json 自动跳过） */
function listJsonFiles(collection) {
  const base = join(contentDir, collection);
  if (!existsSync(base)) return [];
  const out = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name.endsWith('.json')) out.push(full);
    }
  };
  walk(base);
  return out.sort();
}

/**
 * 解析并校验文件路径与集合约定是否一致。
 * @returns {{ year: string, type?: string } | null} 合法时返回目录信息
 */
function checkLayout(collection, file, label) {
  const rel = relative(contentDir, file).replaceAll('\\', '/');
  const segments = rel.split('/');
  const fileName = segments.pop();
  const expectedName = `${collection}.json`;
  if (fileName !== expectedName) {
    errors.push(`${label} 文件名必须为 ${expectedName}：${rel}`);
    return null;
  }
  // 去掉集合目录本身，剩下的才是「类型目录 / 年份目录」
  if (segments[0] === collection) segments.shift();

  if (collection === 'works') {
    if (segments.length !== 2) {
      errors.push(`${label} 作品路径必须为 works/<film|tv|variety>/<YYYY>/works.json：${rel}`);
      return null;
    }
    const [type, year] = segments;
    if (!workTypes.includes(type)) {
      errors.push(`${label} 作品类型目录必须是 film / tv / variety：${rel}`);
      return null;
    }
    if (!/^\d{4}$/.test(year)) {
      errors.push(`${label} 年份目录必须是 4 位数字：${rel}`);
      return null;
    }
    return { year, type };
  }

  if (segments.length !== 1) {
    errors.push(`${label} 路径必须为 <category>/<YYYY>/${expectedName}：${rel}`);
    return null;
  }
  if (!/^\d{4}$/.test(segments[0])) {
    errors.push(`${label} 年份目录必须是 4 位数字：${rel}`);
    return null;
  }
  return { year: segments[0] };
}

/** 读取一个文件的 items 数组 */
function loadItems(file, label) {
  try {
    const payload = JSON.parse(readFileSync(file, 'utf8'));
    const data = Array.isArray(payload) ? payload : payload?.items;
    if (!Array.isArray(data)) {
      errors.push(`${label} 顶层必须是 { "items": [...] }`);
      return null;
    }
    return data;
  } catch (error) {
    errors.push(`${label} 读取失败：${error.message}`);
    return null;
  }
}

function checkTags(itemTags, label) {
  if (itemTags === undefined) return;
  if (!Array.isArray(itemTags)) {
    errors.push(`${label} 的 tags 必须是数组`);
    return;
  }
  for (const slug of itemTags) {
    if (typeof slug !== 'string' || !(slug in tags) || slug.startsWith('_')) {
      errors.push(`${label} 使用了未注册标签：${slug}`);
    }
  }
}

/** 作品标签：免注册，允许纯字符串或 {zh,en,ko}，至少一种语言非空 */
function checkWorkTags(itemTags, label) {
  if (itemTags === undefined) return;
  if (!Array.isArray(itemTags)) {
    errors.push(`${label} 的 tags 必须是数组`);
    return;
  }
  itemTags.forEach((tag, index) => {
    const tagLabel = `${label}.tags[${index}]`;
    if (typeof tag === 'string') {
      if (!tag.trim()) errors.push(`${tagLabel} 不能为空字符串`);
      return;
    }
    if (!tag || typeof tag !== 'object') {
      errors.push(`${tagLabel} 需为字符串或 {zh,en,ko} 对象`);
      return;
    }
    const unknown = Object.keys(tag).filter((key) => !locales.includes(key));
    if (unknown.length) errors.push(`${tagLabel} 含未知语言键：${unknown.join(',')}`);
    const filled = locales.filter((key) => typeof tag[key] === 'string' && tag[key].trim());
    if (!filled.length) errors.push(`${tagLabel} 至少需填写 zh/en/ko 中的一种`);
  });
}

function checkImage(path, label, field, { allowRemote = false } = {}) {
  if (typeof path !== 'string') {
    errors.push(`${label} 的 ${field} 必须是字符串：${path}`);
    return;
  }
  if (/^https?:\/\//.test(path)) {
    if (!allowRemote || !path.startsWith('https://')) {
      errors.push(`${label} 的 ${field} 只允许 https 外链或本地路径：${path}`);
    }
    return;
  }
  if (!path.startsWith('/')) {
    errors.push(`${label} 的 ${field} 必须是 / 开头的本地路径或 https 外链：${path}`);
    return;
  }
  const fullPath = join(root, 'public', path.replace(/^\//, ''));
  if (!existsSync(fullPath)) {
    errors.push(`${label} 的 ${field} 指向的文件不存在：${path}`);
  }
}

function checkSourceUrl(value, label, field = 'sourceUrl') {
  if (typeof value !== 'string') {
    errors.push(`${label} 的 ${field} 必须是字符串：${value}`);
    return;
  }
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol)) {
      errors.push(`${label} 的 ${field} 必须是 http(s) URL：${value}`);
    }
  } catch {
    errors.push(`${label} 的 ${field} 不是合法 URL：${value}`);
  }
}

/** 真实日历校验：格式 YYYY-MM-DD / YYYY-MM / YYYY，且日期真实存在（拦截 02-31） */
function checkDate(value, label) {
  if (typeof value !== 'string' || !/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(value)) {
    errors.push(`${label} 的 date 需为 YYYY-MM-DD、YYYY-MM 或 YYYY：${value}`);
    return;
  }
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1900 || year > 2200) {
    errors.push(`${label} 的 date 年份异常：${value}`);
    return;
  }
  if (month !== undefined && (month < 1 || month > 12)) {
    errors.push(`${label} 的 date 月份非法：${value}`);
    return;
  }
  if (day !== undefined) {
    const d = new Date(Date.UTC(year, month - 1, day));
    if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
      errors.push(`${label} 的 date 日期不存在（如 02-31）：${value}`);
    }
  }
}

/** 校验媒体数组：字符串图片 / 视频对象 */
function checkMedia(media, label, field = 'media') {
  if (!Array.isArray(media) || media.length === 0) {
    errors.push(`${label} 的 ${field} 必须是非空数组`);
    return;
  }
  media.forEach((entry, index) => {
    const itemLabel = `${label} 的 ${field}[${index}]`;
    if (typeof entry === 'string') {
      checkImage(entry, itemLabel, '图片', { allowRemote: true });
      return;
    }
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      errors.push(`${itemLabel} 必须是图片字符串、IG 帖子对象或视频对象`);
      return;
    }
    // v4.24/4.33：IG 帖子对象 { url, poster?, imageCount?, videoCount? }，不接受 embed / duration
    if (isInstagramPostUrl(entry.url)) {
      checkSourceUrl(entry.url, itemLabel, 'url');
      if (entry.poster !== undefined) {
        checkImage(entry.poster, itemLabel, 'poster', { allowRemote: true });
      }
      const allowedKeys = ['url', 'poster', 'imageCount', 'videoCount'];
      Object.keys(entry).forEach((key) => {
        if (allowedKeys.includes(key)) return;
        if (key === 'embed' || key === 'duration') {
          errors.push(`${itemLabel} 为 IG 帖子项，不接受 ${key}（应使用 { url, poster?, imageCount?, videoCount? }）`);
        } else {
          errors.push(`${itemLabel} 为 IG 帖子项，含不支持的字段 ${key}`);
        }
      });
      ['imageCount', 'videoCount'].forEach((field) => {
        const value = entry[field];
        if (value === undefined) return;
        if (!Number.isInteger(value) || value < 0) {
          errors.push(`${itemLabel} 的 ${field} 需为非负整数：${value}`);
        }
      });
      if (entry.imageCount !== undefined || entry.videoCount !== undefined) {
        const total = (entry.imageCount ?? 0) + (entry.videoCount ?? 0);
        if (!(total > 0)) {
          errors.push(`${itemLabel} 的 imageCount 与 videoCount 不能同时为 0`);
        }
      }
      return;
    }
    if (!entry.url) errors.push(`${itemLabel} 视频缺少 url（本地视频路径或来源页）`);
    else if (typeof entry.url === 'string' && entry.url.startsWith('/')) {
      // 本地视频：/videos/ 下的 mp4/webm，文件须真实存在
      if (!/^\/videos\/.+\.(?:mp4|webm)$/.test(entry.url)) {
        errors.push(`${itemLabel} 的 url 本地路径需为 /videos/ 下 mp4/webm：${entry.url}`);
      } else {
        checkImage(entry.url, itemLabel, '视频');
      }
    } else {
      checkSourceUrl(entry.url, itemLabel, 'url');
    }
    if (entry.embed !== undefined) checkSourceUrl(entry.embed, itemLabel, 'embed');
    if (entry.poster !== undefined) {
      checkImage(entry.poster, itemLabel, 'poster', { allowRemote: true });
    }
    if (entry.duration !== undefined && typeof entry.duration !== 'string') {
      errors.push(`${itemLabel} 的 duration 必须是字符串`);
    }
  });
}

/**
 * 校验多语字段结构：允许纯字符串作为中文回退值，
 * 对象只接受 zh/en/ko 字符串键；覆盖率缺失交由 i18n:report 统计。
 */
function checkLocalizedShape(value, label, field) {
  if (typeof value === 'string') return;
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    errors.push(`${label} 的 ${field} 必须是字符串或多语对象`);
    return;
  }

  for (const [lang, text] of Object.entries(value)) {
    if (!locales.includes(lang)) {
      errors.push(`${label} 的 ${field} 含未知语言键：${lang}`);
      continue;
    }
    if (typeof text !== 'string') errors.push(`${label} 的 ${field}.${lang} 必须是字符串`);
  }
}

/** 校验一个来源：sourceUrl / tags / description / media */
function checkSource(source, label, countFlag) {
  if (source.sourceUrl !== undefined) checkSourceUrl(source.sourceUrl, label);
  checkTags(source.tags, label);
  if (source.description) checkLocalizedShape(source.description, label, 'description');
  checkMedia(source.media, label);
  if (countFlag === 'block') blockSources += 1;
}

/** 四类：区块（date + title）+ sources[]，按年份目录逐文件校验 */
for (const category of blockCategories) {
  for (const file of listJsonFiles(category)) {
    const rel = relative(root, file).replaceAll('\\', '/');
    const layout = checkLayout(category, file, rel);
    const items = loadItems(file, rel);
    if (!layout || !items) continue;
    items.forEach((block, bIndex) => {
      const label = `${rel}[${bIndex}]`;
      totalBlocks += 1;
      checkDate(block.date, label);
      if (typeof block.date === 'string' && block.date.slice(0, 4) !== layout.year) {
        errors.push(`${label} 的 date 年份与目录年份不符（目录 ${layout.year}）：${block.date}`);
      }
      checkLocalizedShape(block.title, label, 'title');
      if (!Array.isArray(block.sources) || block.sources.length === 0) {
        errors.push(`${label} 的 sources 必须是非空数组`);
        return;
      }
      block.sources.forEach((source, sIndex) =>
        checkSource(source, `${label}.sources[${sIndex}]`, 'block'),
      );
    });
  }
}

/** 两类：扁平条目，按年份目录逐文件校验 */
for (const category of flatCategories) {
  for (const file of listJsonFiles(category)) {
    const rel = relative(root, file).replaceAll('\\', '/');
    const layout = checkLayout(category, file, rel);
    const items = loadItems(file, rel);
    if (!layout || !items) continue;
    items.forEach((item, index) => {
      const label = `${rel}[${index}]`;
      totalFlat += 1;
      checkDate(item.date, label);
      if (typeof item.date === 'string' && item.date.slice(0, 4) !== layout.year) {
        errors.push(`${label} 的 date 年份与目录年份不符（目录 ${layout.year}）：${item.date}`);
      }
      checkLocalizedShape(item.title, label, 'title');
      checkSource(item, label);
    });
  }
}

/** 作品：类型目录 + 年份目录 */
const workSlugs = new Map();
for (const file of listJsonFiles('works')) {
  const rel = relative(root, file).replaceAll('\\', '/');
  const layout = checkLayout('works', file, rel);
  const items = loadItems(file, rel);
  if (!layout || !items) continue;
  const { type, year } = layout;
  workTypeCount[type] += items.length;

  items.forEach((item, index) => {
    const label = `${rel}[${index}]`;
    totalWorks += 1;
    totalFlat += 1;

    // 类型只有一个来源：目录。条目出现 kind 即报错
    if ('kind' in item) {
      errors.push(`${label} 不得包含 kind 字段（类型由类型目录决定）`);
    }

    checkDate(item.date, label);
    if (typeof item.date === 'string' && item.date.slice(0, 4) !== year) {
      errors.push(`${label} 的 date 年份与目录年份不符（目录 ${year}）：${item.date}`);
    }
    checkLocalizedShape(item.title, label, 'title');
    checkWorkTags(item.tags, label);

    // slug：必填、kebab-case、跨全部年份/类型目录唯一
    if (typeof item.slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.slug)) {
      errors.push(`${label} 的 slug 需为 kebab-case 拉丁字符：${item.slug}`);
    } else if (workSlugs.has(item.slug)) {
      errors.push(`${label} 的 slug 与 ${workSlugs.get(item.slug)} 重复：${item.slug}`);
    } else {
      workSlugs.set(item.slug, rel);
    }

    // watchLinks：平台枚举 + http(s) URL
    if (item.watchLinks !== undefined) {
      if (!Array.isArray(item.watchLinks)) {
        errors.push(`${label} 的 watchLinks 必须是数组`);
      } else {
        item.watchLinks.forEach((link, lIndex) => {
          const linkLabel = `${label}.watchLinks[${lIndex}]`;
          if (!link || typeof link !== 'object') {
            errors.push(`${linkLabel} 必须是 { platform, url } 对象`);
            return;
          }
          if (!watchPlatforms.includes(link.platform)) {
            errors.push(`${linkLabel} 的 platform 不在枚举内：${link.platform}`);
          }
          checkSourceUrl(link.url, linkLabel, 'url');
        });
      }
    }

    // behindSources：一来源一卡，media 非空
    if (item.behindSources !== undefined) {
      if (!Array.isArray(item.behindSources)) {
        errors.push(`${label} 的 behindSources 必须是数组`);
      } else {
        item.behindSources.forEach((source, sIndex) => {
          const sourceLabel = `${label}.behindSources[${sIndex}]`;
          if (!source || typeof source !== 'object') {
            errors.push(`${sourceLabel} 必须是来源对象`);
            return;
          }
          if (source.date !== undefined) checkDate(source.date, sourceLabel);
          if (source.title !== undefined) checkLocalizedShape(source.title, sourceLabel, 'title');
          if (source.description !== undefined) {
            checkLocalizedShape(source.description, sourceLabel, 'description');
          }
          if (source.sourceUrl !== undefined) checkSourceUrl(source.sourceUrl, sourceLabel);
          checkMedia(source.media, sourceLabel);
        });
      }
    }

    // 类型目录与形态匹配
    if (type === 'variety') {
      if (!item.cover) errors.push(`${label} 缺少 cover（综艺必填）`);
      else checkImage(item.cover, label, 'cover');
      for (const forbidden of [
        'roleName',
        'characterPhoto',
        'spineImage',
        'backgroundColor',
        'backgroundImage',
      ]) {
        if (item[forbidden] !== undefined) {
          errors.push(`${label} 综艺条目不得出现影视专属字段 ${forbidden}`);
        }
      }
      if (item.poster !== undefined) checkMedia(item.poster, label, 'poster');
    } else {
      if (!item.roleName) errors.push(`${label} 缺少 roleName（影视必填）`);
      else checkLocalizedShape(item.roleName, label, 'roleName');
      if (!item.characterPhoto) errors.push(`${label} 缺少 characterPhoto（影视必填）`);
      else checkImage(item.characterPhoto, label, 'characterPhoto');
      if (!Array.isArray(item.poster) || item.poster.length === 0) {
        errors.push(`${label} 缺少 poster（影视必填，≥1）`);
      } else {
        checkMedia(item.poster, label, 'poster');
      }
      if (item.cover !== undefined) errors.push(`${label} 影视条目不得出现 cover`);
      if (item.backgroundColor && !/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(item.backgroundColor)) {
        errors.push(`${label} 的 backgroundColor 需为 3/6 位 hex`);
      }
      if (item.backgroundImage) checkImage(item.backgroundImage, label, 'backgroundImage');
      if (item.spineImage) checkImage(item.spineImage, label, 'spineImage');
      if (item.spineImage && (item.backgroundColor || item.backgroundImage)) {
        warnings.push(`${label} 已配置 spineImage，backgroundColor/backgroundImage 在书脊上被忽略`);
      }
    }
    if (item.description) checkLocalizedShape(item.description, label, 'description');
    if (item.sourceUrl) checkSourceUrl(item.sourceUrl, label);
  });
}

/** profile.json */
try {
  const profile = JSON.parse(readFileSync(join(root, 'src/data/profile.json'), 'utf8'));
  (profile.heroImages ?? []).forEach((path, index) =>
    checkImage(path, 'profile', `heroImages[${index}]`, { allowRemote: true }),
  );
  // avatars：本人头像，只允许本地路径（导航随机取一张 / 信息卡轮播共用）
  if (!Array.isArray(profile.avatars) || profile.avatars.length === 0) {
    errors.push('profile.avatars 必须是至少包含 1 项的数组');
  } else {
    profile.avatars.forEach((path, index) =>
      checkImage(path, 'profile', `avatars[${index}]`),
    );
  }
  const links = profile.socialLinks;
  if (links !== undefined) {
    if (!Array.isArray(links)) {
      errors.push('profile.socialLinks 必须是数组');
    } else {
      const seen = new Set();
      links.forEach((link, index) => {
        const label = `profile.socialLinks[${index}]`;
        if (!link || typeof link !== 'object') {
          errors.push(`${label} 必须是包含 source 与 url 的对象`);
          return;
        }
        if (!socialSources.includes(link.source)) {
          errors.push(`${label} 的 source 不在枚举内：${link.source}`);
        } else {
          if (seen.has(link.source)) errors.push(`${label} 的 source 重复：${link.source}`);
          seen.add(link.source);
          checkImage(socialIconPaths[link.source], label, 'source 对应图标');
        }
        checkSourceUrl(link.url, label, 'url');
      });
    }
  }
} catch (error) {
  errors.push(`profile.json 读取失败：${error.message}`);
}

if (errors.length) {
  console.error(`❌ 数据校验失败，共 ${errors.length} 项错误：`);
  errors.forEach((error) => console.error(`  - ${error}`));
  process.exit(1);
}

console.log(
  `✅ 数据校验通过：${totalBlocks} 个区块 / ${blockSources} 个来源、${totalFlat} 条扁平/作品条目` +
    `（作品 ${totalWorks}：tv ${workTypeCount.tv} / variety ${workTypeCount.variety} / film ${workTypeCount.film}），` +
    `${Object.keys(tags).length} 个标签。`,
);
if (warnings.length) {
  console.log(`⚠️  提示 ${warnings.length} 项（不阻塞构建）：`);
  warnings.slice(0, 20).forEach((warning) => console.log(`  - ${warning}`));
  if (warnings.length > 20) console.log(`  - ……其余 ${warnings.length - 20} 项`);
}
