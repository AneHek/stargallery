import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const locales = ['zh', 'en', 'ko'];
const blockCategories = ['events', 'magazine', 'fanmeeting', 'airport'];
const flatCategories = ['candid', 'daily'];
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
const tags = JSON.parse(readFileSync(join(root, 'src/data/tags.json'), 'utf8'));

const errors = [];
const warnings = [];
let totalBlocks = 0;
let blockSources = 0;
let totalFlat = 0;

function loadCategory(category) {
  const path = join(root, 'src/content', category, `${category}.json`);
  try {
    const payload = JSON.parse(readFileSync(path, 'utf8'));
    const data = Array.isArray(payload) ? payload : payload?.items;
    if (!Array.isArray(data)) {
      errors.push(`${category}.json 顶层必须是 { "items": [...] }`);
      return [];
    }
    return data;
  } catch (error) {
    errors.push(`${category}.json 读取失败：${error.message}`);
    return [];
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
    const langs = ['zh', 'en', 'ko'];
    const unknown = Object.keys(tag).filter((key) => !langs.includes(key));
    if (unknown.length) errors.push(`${tagLabel} 含未知语言键：${unknown.join(',')}`);
    const filled = langs.filter((key) => typeof tag[key] === 'string' && tag[key].trim());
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

function checkDate(value, label) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}(?:-\d{2})?$/.test(value)) {
    errors.push(`${label} 的 date 需为 YYYY-MM-DD 或 YYYY-MM：${value}`);
    return;
  }
  const [year, month, day] = value.split('-').map(Number);
  if (month < 1 || month > 12) errors.push(`${label} 的 date 月份非法：${value}`);
  if (day !== undefined && (day < 1 || day > 31)) {
    errors.push(`${label} 的 date 日期非法：${value}`);
  }
  if (year < 1900 || year > 2200) errors.push(`${label} 的 date 年份异常：${value}`);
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
      errors.push(`${itemLabel} 必须是图片字符串或视频对象`);
      return;
    }
    if (!entry.url) errors.push(`${itemLabel} 视频缺少 url（来源页）`);
    else checkSourceUrl(entry.url, itemLabel, 'url');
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

/** 四类：区块（date + title）+ sources[] */
for (const category of blockCategories) {
  const blocks = loadCategory(category);
  totalBlocks += blocks.length;
  blocks.forEach((block, bIndex) => {
    const label = `${category}[${bIndex}]`;
    checkDate(block.date, label);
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

/** 两类：扁平条目 */
for (const category of flatCategories) {
  const items = loadCategory(category);
  totalFlat += items.length;
  items.forEach((item, index) => {
    const label = `${category}[${index}]`;
    checkDate(item.date, label);
    checkLocalizedShape(item.title, label, 'title');
    checkSource(item, label);
  });
}

/** 作品条目 */
const works = loadCategory('works');
totalFlat += works.length;
const workSlugs = new Set();
works.forEach((item, index) => {
  const label = `works[${index}]`;
  checkDate(item.date, label);
  checkLocalizedShape(item.title, label, 'title');
  // 作品标签与其它分类的 slug 语义不同：免注册、允许三语对象
  checkWorkTags(item.tags, label);

  // slug：必填、kebab-case 拉丁字符、全站唯一（规范 §6.2.5.2）
  if (typeof item.slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.slug)) {
    errors.push(`${label} 的 slug 需为 kebab-case 拉丁字符：${item.slug}`);
  } else if (workSlugs.has(item.slug)) {
    errors.push(`${label} 的 slug 重复：${item.slug}`);
  } else {
    workSlugs.add(item.slug);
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

  if (item.kind === 'film-tv') {
    if (!item.roleName) errors.push(`${label} 缺少 roleName`);
    else checkLocalizedShape(item.roleName, label, 'roleName');
    if (!item.characterPhoto) errors.push(`${label} 缺少 characterPhoto`);
    else checkImage(item.characterPhoto, label, 'characterPhoto');
    if (item.backgroundColor && !/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(item.backgroundColor)) {
      errors.push(`${label} 的 backgroundColor 需为 3/6 位 hex`);
    }
    if (item.backgroundImage) checkImage(item.backgroundImage, label, 'backgroundImage');
    if (item.spineImage) checkImage(item.spineImage, label, 'spineImage');
    if (item.spineImage && (item.backgroundColor || item.backgroundImage)) {
      warnings.push(`${label} 已配置 spineImage，backgroundColor/backgroundImage 在书脊上被忽略`);
    }
    checkMedia([item.poster].flat(), label, 'poster');
    if (item.description) checkLocalizedShape(item.description, label, 'description');
    if (item.sourceUrl) checkSourceUrl(item.sourceUrl, label);
  } else if (item.kind === 'variety') {
    if (!item.cover) errors.push(`${label} 缺少 cover`);
    else checkImage(item.cover, label, 'cover');
    if (item.description) checkLocalizedShape(item.description, label, 'description');
    if (item.sourceUrl) checkSourceUrl(item.sourceUrl, label);
  } else {
    errors.push(`${label} 的 kind 必须是 film-tv 或 variety`);
  }
});

/** profile.json */
try {
  const profile = JSON.parse(readFileSync(join(root, 'src/data/profile.json'), 'utf8'));
  (profile.heroImages ?? []).forEach((path, index) =>
    checkImage(path, 'profile', `heroImages[${index}]`, { allowRemote: true }),
  );
  // avatars：本人头像，只允许本地路径（导航随机取一张 / 信息卡轮播共用）
  // 依据是首页两处均需要头像，配置为空会导致两处无内容可渲染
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
  `✅ 数据校验通过：${totalBlocks} 个区块 / ${blockSources} 个来源、${totalFlat} 条扁平/作品条目，${Object.keys(tags).length} 个标签。`,
);
if (warnings.length) {
  console.log(`⚠️  提示 ${warnings.length} 项（不阻塞构建）：`);
  warnings.slice(0, 20).forEach((warning) => console.log(`  - ${warning}`));
  if (warnings.length > 20) console.log(`  - ……其余 ${warnings.length - 20} 项`);
}
