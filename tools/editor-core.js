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

/** 日期校验：YYYY-MM-DD 或 YYYY-MM */
export function isValidDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}(?:-\d{2})?$/.test(value);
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

/** 图片路径：本地 / 开头 或 https 外链 */
export function isImageSource(value, { localOnly = false } = {}) {
  if (typeof value !== 'string') return false;
  if (value.startsWith('https://')) return !localOnly;
  return value.startsWith('/');
}

/** 判断媒体项是否为视频对象 */
export function isVideo(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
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
      const mLabel = `${label} media[${i}]`;
      if (typeof entry === 'string') {
        if (!isImageSource(entry)) errors.push(`${mLabel}：图片需为 / 本地路径或 https 外链`);
      } else if (isVideo(entry)) {
        if (!isValidUrl(entry.url)) errors.push(`${mLabel}：视频 url 不是合法 http(s) URL`);
        if (entry.embed !== undefined && !isValidUrl(entry.embed)) {
          errors.push(`${mLabel}：embed 不是合法 http(s) URL`);
        }
        if (entry.poster !== undefined && !isImageSource(entry.poster)) {
          errors.push(`${mLabel}：poster 需为 / 本地路径或 https 外链`);
        }
      } else {
        errors.push(`${mLabel}：必须是图片字符串或视频对象`);
      }
    });
  }
  return errors;
}

/** 校验作品条目 */
export function validateWorksItem(item, label, tagRegistry) {
  const errors = [];
  if (!isValidDate(item.date)) errors.push(`${label}：date 需为 YYYY-MM-DD 或 YYYY-MM`);
  const title = packLocalized(item.title);
  if (!title || (typeof title === 'object' && !Object.keys(title).length)) {
    errors.push(`${label}：title 不能为空`);
  }
  if (item.tags) {
    item.tags.forEach((slug) => {
      if (!tagRegistry.has(slug)) errors.push(`${label}：未注册标签 ${slug}`);
    });
  }
  if (item.kind === 'film-tv') {
    if (!item.roleName) errors.push(`${label}：缺少 roleName`);
    if (!Array.isArray(item.poster) || item.poster.length === 0) {
      errors.push(`${label}：poster 至少需 1 项`);
    } else {
      item.poster.forEach((p, i) => {
        if (!isImageSource(p)) errors.push(`${label} poster[${i}]：图片路径非法`);
      });
    }
    if (item.behindScenes) {
      item.behindScenes.forEach((entry, i) => {
        const scene = typeof entry === 'string' ? { kind: 'image', url: entry } : entry;
        if (scene.kind === 'image' && !isImageSource(scene.url)) {
          errors.push(`${label} behindScenes[${i}]：图片路径非法`);
        }
      });
    }
    if (!isImageSource(item.characterPhoto, { localOnly: true })) {
      errors.push(`${label}：characterPhoto 需为本地路径`);
    }
  } else if (item.kind === 'variety') {
    if (!isImageSource(item.cover, { localOnly: true })) {
      errors.push(`${label}：cover 需为本地路径`);
    }
    // 综艺海报/花絮可为空，但一旦填写需合法（图片路径或视频对象）
    if (item.poster !== undefined) {
      if (!Array.isArray(item.poster)) {
        errors.push(`${label}：poster 需为数组`);
      } else {
        item.poster.forEach((p, i) => {
          if (!isImageSource(p)) errors.push(`${label} poster[${i}]：图片路径非法`);
        });
      }
    }
    if (item.behindScenes !== undefined) {
      if (!Array.isArray(item.behindScenes)) {
        errors.push(`${label}：behindScenes 需为数组`);
      } else {
        item.behindScenes.forEach((entry, i) => {
          const scene = typeof entry === 'string' ? { kind: 'image', url: entry } : entry;
          if (scene.kind === 'image' && !isImageSource(scene.url)) {
            errors.push(`${label} behindScenes[${i}]：图片路径非法`);
          }
        });
      }
    }
  } else {
    errors.push(`${label}：kind 需为 film-tv 或 variety`);
  }
  if (item.sourceUrl !== undefined && !isValidUrl(item.sourceUrl)) {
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
        if (typeof entry === 'string') {
          if (!isImageSource(entry)) errors.push(`${sLabel} media[${j}]：图片路径非法`);
        } else if (isVideo(entry)) {
          if (!isValidUrl(entry.url)) errors.push(`${sLabel} media[${j}]：视频 url 非法`);
          if (entry.poster !== undefined && !isImageSource(entry.poster)) {
            errors.push(`${sLabel} media[${j}]：poster 路径非法`);
          }
        } else {
          errors.push(`${sLabel} media[${j}]：必须是图片字符串或视频对象`);
        }
      });
    }
  });
  return errors;
}

/** 四类分类 slug */
const BLOCK_CATEGORIES = ['events', 'magazine', 'fanmeeting', 'airport'];

/**
 * 校验整个 payload（分类或作品）
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validatePayload(payload, category, tagRegistry) {
  const errors = [];
  const items = Array.isArray(payload) ? payload : payload?.items;
  if (!Array.isArray(items)) {
    return { valid: false, errors: ['顶层必须是 { "items": [...] }'] };
  }
  items.forEach((item, i) => {
    const label = `${category}[${i}]`;
    let found;
    if (category === 'works') found = validateWorksItem(item, label, tagRegistry);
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

/** 生成新条目的空白模板（作品） */
export function blankWorksItem(kind = 'film-tv') {
  if (kind === 'variety') {
    return {
      kind: 'variety',
      date: '',
      title: { zh: '' },
      tags: [],
      cover: '',
      poster: [],
      behindScenes: [],
      description: { zh: '' },
      sourceUrl: '',
    };
  }
  return {
    kind: 'film-tv',
    date: '',
    title: { zh: '' },
    roleName: { zh: '' },
    tags: [],
    description: { zh: '' },
    sourceUrl: '',
    poster: [],
    behindScenes: [],
    characterPhoto: '',
    backgroundColor: '',
    backgroundImage: '',
    spineImage: '',
  };
}
