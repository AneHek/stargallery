import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const categories = [
  'works',
  'events',
  'magazine',
  'fanmeeting',
  'airport',
  'candid',
  'daily',
];
const timelineCategories = categories.filter((category) => category !== 'works');
// 与 src/lib/constants.ts 的 SOCIAL_SOURCES / SOCIAL_META 保持一致：Node 校验脚本无法直接导入 TS 常量
const socialSources = ['ig', 'weibo', 'facebook', 'threads', 'x', 'tiktok'];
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
const ids = new Map();
let total = 0;

/** 读取一个分类的 JSON 数据 */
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

/** 校验 id 全局唯一 */
function checkId(id, label) {
  if (typeof id !== 'string' || !/^[a-z0-9-]+$/.test(id)) {
    errors.push(`${label} 的 id 不符合规则：${id}`);
    return;
  }
  if (ids.has(id)) {
    errors.push(`重复 id：${id}（${ids.get(id)} 与 ${label}）`);
    return;
  }
  ids.set(id, label);
}

/** 校验标签 slug 已在 tags.json 注册 */
function checkTags(itemTags, label) {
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

/**
 * 校验图片来源：可外链字段放行 https，其余要求 public/ 下文件真实存在
 * @param {string} path 图片路径或 URL
 * @param {string} label 条目定位信息
 * @param {string} field 字段名
 * @param {{ allowRemote?: boolean }} options 是否允许 https 外链
 */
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

/**
 * 校验书脊背景纯色：只接受 3/6 位 hex，避免注入任意 CSS 值
 * @param {string} value 背景色配置
 * @param {string} label 条目定位信息
 */
function checkSpineColor(value, label) {
  if (typeof value !== 'string' || !/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value)) {
    errors.push(`${label} 的 backgroundColor 需为 3/6 位 hex：${value}`);
  }
}

/**
 * 校验原始链接：作品弹窗右侧链接与社交媒体链接均需为合法 http(s) URL
 * @param {string} value 原始链接
 * @param {string} label 条目定位信息
 * @param {string} field 字段名，默认保持作品数据的 sourceUrl
 */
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

/**
 * 校验首页社交媒体链接：来源枚举、链接合法性与本地图标文件是否齐全
 * @param {Array} links profile.socialLinks
 */
function checkSocialLinks(links) {
  if (links === undefined) return;
  if (!Array.isArray(links)) {
    errors.push('profile.socialLinks 必须是数组');
    return;
  }
  const seen = new Set();
  links.forEach((link, index) => {
    const label = `profile.socialLinks[${index}]`;
    if (!link || typeof link !== 'object') {
      errors.push(`${label} 必须是包含 source 与 url 的对象`);
      return;
    }
    if (!socialSources.includes(link.source)) {
      errors.push(`${label} 的 source 不在枚举内：${link.source}（可选：${socialSources.join(' / ')}）`);
    } else {
      if (seen.has(link.source)) {
        errors.push(`${label} 的 source 重复：${link.source}`);
      }
      seen.add(link.source);
      checkImage(socialIconPaths[link.source], label, 'source 对应图标');
    }
    checkSourceUrl(link.url, label, 'url');
  });
}

/** 收集多语字段缺失情况，仅输出警告 */
function checkTranslation(value, label, field) {
  if (typeof value === 'string') {
    warnings.push(`${label} 的 ${field} 仅有中文回退值`);
    return;
  }
  if (!value || typeof value !== 'object') {
    errors.push(`${label} 的 ${field} 必须是字符串或多语对象`);
    return;
  }
  if (!value.zh) errors.push(`${label} 的 ${field} 缺少 zh 值`);
  if (!value.en) warnings.push(`${label} 的 ${field} 缺少 en 值`);
  if (!value.ko) warnings.push(`${label} 的 ${field} 缺少 ko 值`);
}

for (const category of timelineCategories) {
  const items = loadCategory(category);
  total += items.length;

  items.forEach((item, index) => {
    const label = `${category}[${index}] ${item.id ?? '(missing id)'}`;
    checkId(item.id, label);
    checkTranslation(item.title, label, 'title');
    if (item.description) checkTranslation(item.description, label, 'description');
    checkTags(item.tags, label);
    checkImage(item.thumbnail, label, 'thumbnail', { allowRemote: true });

    if (item.type === 'image') {
      if (!Array.isArray(item.images) || item.images.length === 0) {
        errors.push(`${label} 是图片类，但 images 为空`);
      } else {
        item.images.forEach((path, imageIndex) =>
          checkImage(path, label, `images[${imageIndex}]`, { allowRemote: true }),
        );
      }
    } else if (item.type === 'video') {
      if (!item.embedUrl && !item.sourceUrl) {
        errors.push(`${label} 是视频类，但缺少 embedUrl 或 sourceUrl`);
      }
    } else {
      errors.push(`${label} 的 type 必须是 video 或 image`);
    }
  });
}

const works = loadCategory('works');
total += works.length;

works.forEach((item, index) => {
  const label = `works[${index}] ${item.id ?? '(missing id)'}`;
  checkId(item.id, label);
  checkTranslation(item.title, label, 'title');

  if (item.kind === 'film-tv') {
    if (!item.roleName) errors.push(`${label} 缺少 roleName`);
    else checkTranslation(item.roleName, label, 'roleName');
    if (!item.characterPhoto) errors.push(`${label} 缺少 characterPhoto`);
    else checkImage(item.characterPhoto, label, 'characterPhoto');
    if (item.backgroundColor) checkSpineColor(item.backgroundColor, label);
    if (item.backgroundImage) checkImage(item.backgroundImage, label, 'backgroundImage');
    if (item.spineImage) checkImage(item.spineImage, label, 'spineImage');
    if (item.spineImage && (item.backgroundColor || item.backgroundImage)) {
      warnings.push(`${label} 已配置 spineImage，backgroundColor/backgroundImage 在书脊上被忽略`);
    }
    if (!Array.isArray(item.poster) || item.poster.length === 0) {
      errors.push(`${label} 缺少 poster（须为非空数组）`);
    } else {
      item.poster.forEach((path, posterIndex) =>
        checkImage(path, label, `poster[${posterIndex}]`, { allowRemote: true }),
      );
    }
    const scenes = item.behindScenes ?? [];
    scenes.forEach((path, sceneIndex) =>
      checkImage(path, label, `behindScenes[${sceneIndex}]`, { allowRemote: true }),
    );
    if (item.description) checkTranslation(item.description, label, 'description');
    if (item.sourceUrl) checkSourceUrl(item.sourceUrl, label);
  } else if (item.kind === 'variety') {
    if (!item.cover) errors.push(`${label} 缺少 cover`);
    else checkImage(item.cover, label, 'cover');
    if (item.description) checkTranslation(item.description, label, 'description');
    if (item.sourceUrl) checkSourceUrl(item.sourceUrl, label);
  } else {
    errors.push(`${label} 的 kind 必须是 film-tv 或 variety`);
  }
});

/** profile.json 的 heroImages 为首页首屏轮播，可本地或 https 外链 */
try {
  const profile = JSON.parse(readFileSync(join(root, 'src/data/profile.json'), 'utf8'));
  const heroImages = profile.heroImages ?? [];
  heroImages.forEach((path, index) =>
    checkImage(path, 'profile', `heroImages[${index}]`, { allowRemote: true }),
  );
  checkSocialLinks(profile.socialLinks);
} catch (error) {
  errors.push(`profile.json 读取失败：${error.message}`);
}

if (errors.length) {
  console.error(`❌ 数据校验失败，共 ${errors.length} 项错误：`);
  errors.forEach((error) => console.error(`  - ${error}`));
  process.exit(1);
}

console.log(`✅ 数据校验通过：${total} 条内容，${Object.keys(tags).length} 个标签。`);
if (warnings.length) {
  console.log(`⚠️  翻译提示 ${warnings.length} 项（已按回退链处理，不阻塞构建）：`);
  warnings.slice(0, 20).forEach((warning) => console.log(`  - ${warning}`));
  if (warnings.length > 20) console.log(`  - ……其余 ${warnings.length - 20} 项`);
}
