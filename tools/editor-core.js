/**
 * 填写工具共用核心：表单 ↔ JSON 序列化 + 与 scripts/validate-data.mjs 同规则校验。
 * 纯 ES Module，无依赖；浏览器（editor.html）与 Node（editor-server.mjs）共用。
 */

/** 标签注册表：由调用方注入（浏览器从内嵌 JSON 读取，Node 从 tags.json 读取） */
export const LANGUAGES = ['zh', 'en', 'ko'];

/** 多语字段：可写字符串或 {zh,en,ko} */
export function normalizeLocalized(value) {
  if (typeof value === 'string') return value;
  if (!value || typeof value !== 'object') return {};
  const out = {};
  for (const lang of LANGUAGES) {
    if (typeof value[lang] === 'string' && value[lang].length) out[lang] = value[lang];
  }
  return out;
}

/** 将多语字段压成最少形态：单语言且为中文→字符串；否则对象 */
export function packLocalized(value) {
  if (typeof value === 'string') return value;
  const clean = normalizeLocalized(value);
  const keys = Object.keys(clean);
  if (keys.length === 1 && keys[0] === 'zh') return clean.zh;
  return clean;
}

/**
 * 日期校验：YYYY-MM-DD / YYYY-MM / YYYY，并按 UTC 真实日历校验（与 schema / validate-data 对齐，拦截 2026-02-31）。
 * @param {unknown} value 待校验值
 * @returns {boolean} 是否为合法内容日期
 */
export function isValidDate(value) {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = match[2] === undefined ? undefined : Number(match[2]);
  const day = match[3] === undefined ? undefined : Number(match[3]);
  if (year < 1900 || year > 2200) return false;
  if (month !== undefined && (month < 1 || month > 12)) return false;
  if (day !== undefined) {
    const d = new Date(Date.UTC(year, month - 1, day));
    if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
      return false;
    }
  }
  return true;
}

/** http(s) URL 校验 */
export function isValidUrl(value) {
  if (typeof value !== 'string') return false;
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

/** 视频 url：合法 http(s) 来源页，或 /videos/ 下的本地视频路径 */
export function isValidVideoUrl(value) {
  if (typeof value !== 'string') return false;
  if (/^\/videos\/.+\.(?:mp4|webm)$/.test(value)) return true;
  return isValidUrl(value);
}

/** 图片路径：本地 / 开头 或 https 外链 */
export function isImageSource(value, { localOnly = false } = {}) {
  if (typeof value !== 'string') return false;
  if (value.startsWith('https://')) return !localOnly;
  return value.startsWith('/');
}

/** 判断媒体项是否为视频或 IG 帖子对象（对象而非字符串） */
export function isVideo(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** 与 src/lib/instagram.ts 一致：IG 帖子链接（/p/、/reel/、/reels/、/tv/） */
const INSTAGRAM_POST_PATTERN =
  /^https?:\/\/(?:www\.)?instagram\.com\/(p|reel|reels|tv)\/[A-Za-z0-9_-]+/i;

/** 判断是否为 Instagram 帖子链接 */
export function isInstagramPostUrl(value) {
  return typeof value === 'string' && INSTAGRAM_POST_PATTERN.test(value);
}

/**
 * 校验单个媒体项（图片字符串 / IG 帖子对象 / 视频对象）。
 * v4.24：IG 对象只允许 url + 可选 poster，不接受 embed / duration。
 */
export function validateMediaEntry(entry, label) {
  const errors = [];
  if (typeof entry === 'string') {
    if (!isImageSource(entry)) errors.push(`${label}：图片需为 / 本地路径或 https 外链`);
    return errors;
  }
  if (!isVideo(entry)) {
    errors.push(`${label}：必须是图片字符串、IG 帖子对象或视频对象`);
    return errors;
  }
  if (isInstagramPostUrl(entry.url)) {
    if (entry.poster !== undefined && !isImageSource(entry.poster)) {
      errors.push(`${label}：poster 需为 / 本地路径或 https 外链`);
    }
    if (entry.embed !== undefined) {
      errors.push(`${label}：IG 帖子项不接受 embed`);
    }
    if (entry.duration !== undefined) {
      errors.push(`${label}：IG 帖子项不接受 duration`);
    }
    for (const field of ['imageCount', 'videoCount']) {
      const value = entry[field];
      if (value === undefined) continue;
      if (!Number.isInteger(value) || value < 0) {
        errors.push(`${label}：${field} 需为非负整数`);
      }
    }
    if (entry.imageCount !== undefined || entry.videoCount !== undefined) {
      const total = (entry.imageCount ?? 0) + (entry.videoCount ?? 0);
      if (!(total > 0)) errors.push(`${label}：imageCount 与 videoCount 不能同时为 0`);
    }
    return errors;
  }
  if (!isValidVideoUrl(entry.url)) {
    errors.push(`${label}：视频 url 需为合法 http(s) 来源页或 /videos/ 本地路径`);
  }
  if (entry.embed !== undefined && !isValidUrl(entry.embed)) {
    errors.push(`${label}：embed 不是合法 http(s) URL`);
  }
  if (entry.poster !== undefined && !isImageSource(entry.poster)) {
    errors.push(`${label}：poster 需为 / 本地路径或 https 外链`);
  }
  return errors;
}

/**
 * 校验单条通用条目，返回错误信息数组。
 * @param {object} item
 * @param {string} label 定位信息
 * @param {Set<string>} tagRegistry 已注册标签 slug
 */
export function validateTimelineItem(item, label, tagRegistry) {
  const errors = [];
  if (!isValidDate(item.date)) errors.push(`${label}：date 需为 YYYY-MM-DD 或 YYYY-MM`);
  const title = packLocalized(item.title);
  if (!title || (typeof title === 'object' && !Object.keys(title).length)) {
    errors.push(`${label}：title 不能为空`);
  }
  if (item.tags !== undefined) {
    if (!Array.isArray(item.tags)) errors.push(`${label}：tags 必须是数组`);
    else {
      item.tags.forEach((slug) => {
        if (typeof slug !== 'string' || !tagRegistry.has(slug)) {
          errors.push(`${label}：未注册标签 ${slug}`);
        }
      });
    }
  }
  if (item.sourceUrl !== undefined && !isValidUrl(item.sourceUrl)) {
    errors.push(`${label}：sourceUrl 不是合法 http(s) URL`);
  }
  if (!Array.isArray(item.media) || item.media.length === 0) {
    errors.push(`${label}：media 至少需 1 项`);
  } else {
    item.media.forEach((entry, i) => {
      errors.push(...validateMediaEntry(entry, `${label} media[${i}]`));
    });
  }
  return errors;
}

/** 作品 slug：kebab-case 拉丁字符，全站唯一，作为 /works/{slug}/ 路由 */
const WORK_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** 作品类型目录（v4.20：类型由目录决定，条目不再写 kind） */
export const WORK_TYPES = ['film', 'tv', 'variety'];

/**
 * 校验作品条目（v4.20：无 kind，类型由调用方传入的类型目录决定）。
 * @param {object} item 作品条目
 * @param {string} label 定位信息
 * @param {Set<string>} tagRegistry 已注册标签（作品标签免注册，此处仅保留签名一致）
 * @param {'film'|'tv'|'variety'} type 目标类型目录
 */
export function validateWorksItem(item, label, tagRegistry, type = 'tv') {
  const errors = [];
  if (!WORK_TYPES.includes(type)) errors.push(`${label}：作品类型必须是 film / tv / variety`);
  if (item.kind !== undefined) {
    errors.push(`${label}：不得包含 kind 字段（类型由类型目录决定）`);
  }
  if (!isValidDate(item.date)) errors.push(`${label}：date 需为 YYYY-MM-DD 或 YYYY-MM`);

  const title = packLocalized(item.title);
  if (!title || (typeof title === 'object' && !Object.keys(title).length)) {
    errors.push(`${label}：title 不能为空`);
  }
  if (typeof item.slug !== 'string' || !WORK_SLUG.test(item.slug)) {
    errors.push(`${label}：slug 需为 kebab-case 拉丁字符`);
  }

  // 作品标签是自由展示文案：字符串或 {zh,en,ko} 对象，免注册
  if (item.tags !== undefined) {
    if (!Array.isArray(item.tags)) {
      errors.push(`${label}：tags 需为数组`);
    } else {
      item.tags.forEach((tag, i) => {
        if (typeof tag === 'string') {
          if (!tag.trim()) errors.push(`${label} tags[${i}]：不能为空字符串`);
          return;
        }
        if (!tag || typeof tag !== 'object') {
          errors.push(`${label} tags[${i}]：需为字符串或 {zh,en,ko} 对象`);
          return;
        }
        const filled = LANGUAGES.filter((lang) => typeof tag[lang] === 'string' && tag[lang].trim());
        if (!filled.length) errors.push(`${label} tags[${i}]：至少填写一种语言`);
      });
    }
  }

  if (item.watchLinks !== undefined) {
    if (!Array.isArray(item.watchLinks)) {
      errors.push(`${label}：watchLinks 需为数组`);
    } else {
      item.watchLinks.forEach((link, i) => {
        if (!link || typeof link !== 'object') {
          errors.push(`${label} watchLinks[${i}]：需为 { platform, url }`);
          return;
        }
        if (!link.platform) errors.push(`${label} watchLinks[${i}]：缺少 platform`);
        if (!isValidUrl(link.url)) errors.push(`${label} watchLinks[${i}]：url 非合法 http(s)`);
      });
    }
  }

  if (item.behindSources !== undefined) {
    if (!Array.isArray(item.behindSources)) {
      errors.push(`${label}：behindSources 需为数组`);
    } else {
      item.behindSources.forEach((source, i) => {
        const sLabel = `${label} behindSources[${i}]`;
        if (!source || typeof source !== 'object') {
          errors.push(`${sLabel}：需为来源对象`);
          return;
        }
        if (source.date !== undefined && !isValidDate(source.date)) {
          errors.push(`${sLabel}：date 需为 YYYY-MM-DD 或 YYYY-MM`);
        }
        if (source.sourceUrl !== undefined && !isValidUrl(source.sourceUrl)) {
          errors.push(`${sLabel}：sourceUrl 非合法 http(s)`);
        }
        if (!Array.isArray(source.media) || source.media.length === 0) {
          errors.push(`${sLabel}：media 至少需 1 项`);
        } else {
          source.media.forEach((entry, j) => {
            errors.push(...validateMediaEntry(entry, `${sLabel} media[${j}]`));
          });
        }
      });
    }
  }

  if (type === 'variety') {
    if (!isImageSource(item.cover, { localOnly: true })) {
      errors.push(`${label}：cover 需为本地路径`);
    }
    ['roleName', 'characterPhoto', 'spineImage', 'backgroundColor', 'backgroundImage'].forEach(
      (forbidden) => {
        if (item[forbidden] !== undefined && item[forbidden] !== '') {
          errors.push(`${label}：综艺条目不得出现 ${forbidden}`);
        }
      },
    );
    if (item.poster !== undefined) {
      if (!Array.isArray(item.poster)) {
        errors.push(`${label}：poster 需为数组`);
      } else {
        item.poster.forEach((p, i) => {
          if (!isImageSource(p)) errors.push(`${label} poster[${i}]：图片路径非法`);
        });
      }
    }
  } else {
    if (!item.roleName) errors.push(`${label}：缺少 roleName`);
    if (!Array.isArray(item.poster) || item.poster.length === 0) {
      errors.push(`${label}：poster 至少需 1 项`);
    } else {
      item.poster.forEach((p, i) => {
        if (!isImageSource(p)) errors.push(`${label} poster[${i}]：图片路径非法`);
      });
    }
    if (!isImageSource(item.characterPhoto, { localOnly: true })) {
      errors.push(`${label}：characterPhoto 需为本地路径`);
    }
    if (item.cover !== undefined && item.cover !== '') {
      errors.push(`${label}：影视条目不得出现 cover`);
    }
    if (item.spineImage !== undefined && item.spineImage !== '' && !isImageSource(item.spineImage, { localOnly: true })) {
      errors.push(`${label}：spineImage 需为本地路径`);
    }
  }

  if (item.sourceUrl !== undefined && item.sourceUrl !== '' && !isValidUrl(item.sourceUrl)) {
    errors.push(`${label}：sourceUrl 不是合法 http(s) URL`);
  }
  return errors;
}

/** 四类区块校验：区块只有 date/title，内容在 sources[]（tags/description/sourceUrl 随来源） */
export function validateBlockItem(block, label, tagRegistry) {
  const errors = [];
  if (!isValidDate(block.date)) errors.push(`${label}：date 需为 YYYY-MM-DD 或 YYYY-MM`);
  const title = packLocalized(block.title);
  if (!title || (typeof title === 'object' && !Object.keys(title).length)) {
    errors.push(`${label}：title 不能为空`);
  }
  if (!Array.isArray(block.sources) || block.sources.length === 0) {
    errors.push(`${label}：sources 至少需 1 项`);
    return errors;
  }
  block.sources.forEach((source, i) => {
    const sLabel = `${label}.sources[${i}]`;
    if (source.sourceUrl !== undefined && !isValidUrl(source.sourceUrl)) {
      errors.push(`${sLabel}：sourceUrl 不是合法 http(s) URL`);
    }
    if (source.tags) {
      source.tags.forEach((slug) => {
        if (!tagRegistry.has(slug)) errors.push(`${sLabel}：未注册标签 ${slug}`);
      });
    }
    if (!Array.isArray(source.media) || source.media.length === 0) {
      errors.push(`${sLabel}：media 至少需 1 项`);
    } else {
      source.media.forEach((entry, j) => {
        errors.push(...validateMediaEntry(entry, `${sLabel} media[${j}]`));
      });
    }
  });
  return errors;
}

/** 四类分类 slug */
const BLOCK_CATEGORIES = ['events', 'magazine', 'fanmeeting', 'airport'];

/**
 * 校验整个 payload（分类或作品）
 * @param {object} payload { items: [...] }
 * @param {string} category 分类 slug
 * @param {Set<string>} tagRegistry 已注册标签
 * @param {'film'|'tv'|'variety'} [workType] 作品类型目录（仅 works 使用，默认 tv）
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validatePayload(payload, category, tagRegistry, workType = 'tv') {
  const errors = [];
  const items = Array.isArray(payload) ? payload : payload?.items;
  if (!Array.isArray(items)) {
    return { valid: false, errors: ['顶层必须是 { "items": [...] }'] };
  }
  items.forEach((item, i) => {
    const label = `${category}[${i}]`;
    let found;
    if (category === 'works') found = validateWorksItem(item, label, tagRegistry, workType);
    else if (BLOCK_CATEGORIES.includes(category)) found = validateBlockItem(item, label, tagRegistry);
    else found = validateTimelineItem(item, label, tagRegistry);
    errors.push(...found);
  });
  return { valid: errors.length === 0, errors };
}

/** 生成四类区块的空白模板：区块只有 date/title，含一个空来源 */
export function blankBlockItem() {
  return {
    date: '',
    title: { zh: '' },
    sources: [blankSource()],
  };
}

/** 生成来源空白模板（标签/描述跟随来源） */
export function blankSource() {
  return {
    sourceUrl: '',
    tags: [],
    description: { zh: '' },
    media: [{ kind: 'image', url: '' }],
  };
}

/** 生成新条目的空白模板（两类扁平） */
export function blankTimelineItem() {
  return {
    date: '',
    title: { zh: '' },
    tags: [],
    description: { zh: '' },
    sourceUrl: '',
    media: [{ kind: 'image', url: '' }],
  };
}

/**
 * 生成新条目的空白模板（作品）
 * v4.20：条目不含 kind，类型由目标类型目录决定。
 * @param {'film'|'tv'|'variety'} type 作品类型目录
 */
export function blankWorksItem(type = 'tv') {
  if (type === 'variety') {
    return {
      date: '',
      title: { zh: '' },
      slug: '',
      tags: [],
      cover: '',
      poster: [],
      behindSources: [],
      description: { zh: '' },
      sourceUrl: '',
    };
  }
  return {
    date: '',
    title: { zh: '' },
    slug: '',
    roleName: { zh: '' },
    tags: [],
    description: { zh: '' },
    sourceUrl: '',
    poster: [],
    behindSources: [],
    characterPhoto: '',
    backgroundColor: '',
    backgroundImage: '',
    spineImage: '',
  };
}
