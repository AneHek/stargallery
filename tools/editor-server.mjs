/**
 * 本地填写服务（仅 Node 内置模块，v4.32）：
 *   npm run editor → 浏览器打开 http://127.0.0.1:4329
 *   npm run dev / npm run preview → 由 scripts/with-editor.mjs 自动拉起本服务
 *
 * 路由：
 *   GET  /                     编辑器页面
 *   GET  /editor-core.js       共用校验模块
 *   GET  /api/tags             标签表 + 分类清单 + 作品类型
 *   GET  /api/meta             各分类已有年份 / 作品类型（供下拉）
 *   GET  /api/data/<cat>       递归读该分类全部年份目录并合并；works 需 ?type=
 *   POST /api/save             按「类型 + 年份」重写目录（写前 .bak，写完清理空目录）
 *
 * 本地开发/预览编辑接口（v4.26，仅分类页 localhost 按钮调用）：
 *   GET  /api/edit/health
 *   GET  /api/edit/works?lang=                    作品列表（改分类到作品用）
 *   GET  /api/edit/blocks?category=               区域型分类已有区块
 *   GET  /api/edit/source?category=&sourceId=     卡片原始信息
 *   GET  /api/edit/region?category=&entryId=&blockIndex=
 *   POST /api/edit/delete     仅移除 JSON 引用，空区块一并移除
 *   POST /api/edit/move       跨分类 / 跨区块迁移并按目标结构映射字段
 *   POST /api/edit/region     修改区块三语标题与日期；同名同时间先返回 409，merge:true 合并
 *   POST /api/edit/item       修改扁平条目（路人照 / 日常照）三语标题与日期（v4.29）
 *   POST /api/edit/poster     dev 模式下回写失效的 YouTube 封面地址（v4.32）
 *   POST /api/edit/batch-delete 事务批量删除所选卡片（v4.32）
 *   POST /api/edit/batch-move   事务批量修改所选卡片分类（v4.32）
 *   POST /api/edit/merge        同分类 / 同作品小卡片拖拽合入（媒体追加、源卡移除、元数据丢弃，v4.34）
 *   （v4.30：/api/edit/source|delete|move 同时支持 category=works 的作品花絮来源）
 *
 * 安全：只监听 127.0.0.1；POST 校验 Origin 仅允许本机来源（任意端口）；请求体上限 5MB。
 */
import { createServer } from 'node:http';
import {
  readFileSync,
  writeFileSync,
  renameSync,
  existsSync,
  readdirSync,
  mkdirSync,
  rmSync,
} from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as editorCore from './editor-core.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const contentDir = join(root, 'src/content');
const PORT = Number(process.env.EDITOR_PORT ?? 4329);
const CATEGORIES = ['works', 'events', 'magazine', 'fanmeeting', 'airport', 'candid', 'daily'];
const WORK_TYPES = ['film', 'tv', 'variety'];
/** 区域型分类：条目为「区块（date + title + sources[]）」，页面上显示区域卡片 */
const BLOCK_CATEGORIES = ['events', 'magazine', 'fanmeeting', 'airport'];
/** 扁平分类：条目直接是卡片，无区域卡片 */
const FLAT_CATEGORIES = ['candid', 'daily'];
const TIMELINE_CATEGORIES = [...BLOCK_CATEGORIES, ...FLAT_CATEGORIES];
const LANGUAGES = ['zh', 'en', 'ko'];
const MAX_BODY = 5 * 1024 * 1024;

const tags = JSON.parse(readFileSync(join(root, 'src/data/tags.json'), 'utf8'));
const tagRegistry = new Set(Object.keys(tags).filter((k) => !k.startsWith('_')));

/** 可预期的请求错误（带 HTTP 状态码、可选字段错误列表与附加字段如合并冲突信息） */
class HttpError extends Error {
  constructor(status, message, errors, extra) {
    super(message);
    this.status = status;
    this.errors = errors;
    this.extra = extra;
  }
}

/** 是否为本机来源（localhost / 127.0.0.1 任意端口） */
function isLocalOrigin(origin) {
  return typeof origin === 'string' && /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(origin);
}

/** 给响应附加本机 CORS 头（仅当 Origin 合法） */
function applyCors(req, res) {
  const origin = req.headers.origin;
  if (isLocalOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Max-Age', '600');
  }
}

/** 输出 JSON 响应（禁止缓存：编辑后再次打开弹窗必须读到最新数据） */
function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

/** 统一错误响应体（附加合并冲突等扩展字段） */
function errorBody(error) {
  const status = error instanceof HttpError ? error.status : 500;
  return {
    status,
    body: {
      ok: false,
      error: error.message,
      ...(error.errors ? { errors: error.errors } : {}),
      ...(error.extra ?? {}),
    },
  };
}

/** 读取静态文件 */
function serveFile(res, path, contentType) {
  try {
    const data = readFileSync(path);
    res.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-store' });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
}

/** 原子写回：写 .tmp 再 rename，避免中途失败损坏原文件 */
function atomicWrite(path, content) {
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, content, 'utf8');
  renameSync(tmp, path);
}

/** 备份（已存在则不覆盖），保证一次会话可回滚到最初状态 */
function backup(path) {
  const bak = `${path}.bak`;
  if (!existsSync(bak)) writeFileSync(bak, readFileSync(path));
}

/** 递归列出某集合下的数据文件（.bak / .tmp 自动跳过） */
function listFiles(collection) {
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

/** entry id：相对集合目录的路径去扩展名（tv/2026/works、2026/events） */
function entryIdOf(collection, file) {
  return relative(join(contentDir, collection), file).replaceAll('\\', '/').replace(/\.json$/, '');
}

/** entryKey：与 src/lib/data.ts 一致（斜杠换连字符） */
function entryKeyOf(id) {
  return id.replaceAll('/', '-');
}

/** 读取集合全部 entry（保留 id / key / 文件路径与 items 引用，供编辑接口原地修改） */
function loadEntries(collection) {
  return listFiles(collection).map((file) => {
    const id = entryIdOf(collection, file);
    const payload = JSON.parse(readFileSync(file, 'utf8'));
    return {
      id,
      key: entryKeyOf(id),
      file,
      items: Array.isArray(payload?.items) ? payload.items : [],
    };
  });
}

/** 读取整集合：entries 保留 id，items 为合并后的条目（works 可按 type 过滤） */
function loadCollection(collection, { type } = {}) {
  const entries = loadEntries(collection).map((entry) => ({
    id: entry.id,
    items: entry.items,
  }));
  const selected = type ? entries.filter((entry) => entry.id.startsWith(`${type}/`)) : entries;
  return { entries, items: selected.flatMap((entry) => entry.items) };
}

/** 已有年份 / 作品类型清单（供下拉） */
function meta() {
  const out = {};
  for (const category of CATEGORIES) {
    const ids = listFiles(category).map((file) => entryIdOf(category, file));
    const years = new Set();
    for (const id of ids) {
      // id 形如 2026/events 或 tv/2026/works：取其中的 4 位年份段
      const year = id.split('/').find((segment) => /^\d{4}$/.test(segment));
      if (year) years.add(year);
    }
    out[category] = {
      years: [...years].sort().reverse(),
      types:
        category === 'works'
          ? [...new Set(ids.map((id) => id.split('/')[0]))].filter((t) => WORK_TYPES.includes(t))
          : [],
    };
  }
  return out;
}

/**
 * 条目日期决定年份目录（支持 YYYY / YYYY-MM / YYYY-MM-DD，与 schema 一致）；
 * 非法日期直接抛出，避免写进错误目录。
 */
function yearOf(date) {
  if (typeof date !== 'string' || !/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(date)) {
    throw new Error(`条目 date 非法，无法决定年份目录：${JSON.stringify(date)}`);
  }
  return date.slice(0, 4);
}

/** 按 key 分组（保持相对顺序） */
function groupBy(items, keyFn) {
  const map = new Map();
  for (const item of items) {
    const key = keyFn(item);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
  }
  return map;
}

/** 深拷贝 JSON 数据（编辑迁移时隔离原对象引用） */
function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

/** 多语字段按「当前语言 → zh → 首个非空语言」取文本（与 pickText 对齐） */
function textOf(value, lang = 'zh') {
  if (typeof value === 'string') return value;
  if (!value || typeof value !== 'object') return '';
  const order = [lang, 'zh', ...LANGUAGES, 'en', 'ko'];
  for (const key of order) {
    if (typeof value[key] === 'string' && value[key].trim()) return value[key];
  }
  return '';
}

/**
 * 多语标题的「同名」签名：按 zh / en / ko 各自的回退结果拼接。
 * 例如 { zh: 'X' } 与 { zh: 'X', en: 'X', ko: 'X' } 视为同名，而 en/ko 译文不同的标题不视为同名。
 */
function titleSignature(value) {
  return LANGUAGES.map((lang) => textOf(value, lang)).join('\u0000');
}

/** 清理所有年份子目录中没有数据文件的空目录（只剩 .bak / .tmp 也视为空目录） */
function pruneEmptyDirs(base) {
  if (!existsSync(base)) return;
  const prune = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const full = join(dir, entry.name);
      prune(full);
      const remaining = readdirSync(full).filter(
        (name) => !name.endsWith('.bak') && !name.endsWith('.tmp'),
      );
      if (remaining.length === 0) rmSync(full, { recursive: true, force: true });
    }
  };
  prune(base);
}

/**
 * 重写整个集合的数据文件（按 key 分目录），并清理作用域内不再有数据的旧文件与空目录。
 * @param {string} collection 分类
 * @param {Map<string, any[]>} buckets key = `${year}` 或 `${type}/${year}`
 * @param {{ scopePrefix?: string }} options scopePrefix 限定清理范围（旧保存接口按作品类型时使用）
 * @returns {Set<string>} 实际写出的文件路径
 */
function writeCollection(collection, buckets, { scopePrefix = '' } = {}) {
  const written = new Set();
  for (const [key, items] of buckets) {
    if (!items.length) continue;
    const dir = join(contentDir, collection, key);
    const file = join(dir, `${collection}.json`);
    mkdirSync(dir, { recursive: true });
    if (existsSync(file)) backup(file);
    atomicWrite(file, `${JSON.stringify({ items }, null, 2)}\n`);
    written.add(file);
  }
  const base = join(contentDir, collection);
  if (!existsSync(base)) return written;
  // 删除本次重写后不应再存在的旧文件（例如跨年迁移后清空的原年份文件）
  for (const file of listFiles(collection)) {
    const id = entryIdOf(collection, file);
    if (scopePrefix && !id.startsWith(scopePrefix)) continue;
    if (!written.has(file)) rmSync(file, { force: true });
  }
  pruneEmptyDirs(base);
  return written;
}

/** 时间线分类条目按年份分桶并落盘 */
function persistTimeline(category, entries) {
  const items = entries.flatMap((entry) => entry.items);
  return writeCollection(category, groupBy(items, (item) => yearOf(item.date)));
}

/** 作品条目按「类型目录 + 年份」分桶并落盘（类型取 entry id 首段，不写回条目） */
function persistWorks(entries) {
  const buckets = new Map();
  for (const entry of entries) {
    const type = entry.id.split('/')[0];
    if (!WORK_TYPES.includes(type)) throw new Error(`作品 entry 类型目录非法：${entry.id}`);
    for (const item of entry.items) {
      const key = `${type}/${yearOf(item.date)}`;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(item);
    }
  }
  return writeCollection('works', buckets);
}

/** 在已加载条目中定位卡片（sourceId 与 src/lib/data.ts 生成规则一致：区域 `${key}:${b}-${s}`，扁平 `${key}:f-${i}`） */
function locateSourceIn(category, entries, sourceId) {
  if (typeof sourceId !== 'string' || !sourceId) throw new HttpError(400, '缺少 sourceId');
  if (category === 'works') {
    // 作品花絮 key 与 data.ts 序列化一致：`${slug}-b${原始数组下标}`
    for (const entry of entries) {
      for (const work of entry.items) {
        const sources = Array.isArray(work?.behindSources) ? work.behindSources : [];
        for (let index = 0; index < sources.length; index += 1) {
          if (sources[index] && `${work.slug}-b${index}` === sourceId) {
            return {
              entries,
              entry,
              work,
              behindIndex: index,
              kind: 'behind',
              source: sources[index],
              date: sources[index].date,
              title: sources[index].title,
            };
          }
        }
      }
    }
    throw new HttpError(404, '未找到目标花絮卡片（数据可能已更新，请刷新页面后重试）');
  }
  if (BLOCK_CATEGORIES.includes(category)) {
    for (const entry of entries) {
      for (let blockIndex = 0; blockIndex < entry.items.length; blockIndex += 1) {
        const block = entry.items[blockIndex];
        if (!block || !Array.isArray(block.sources)) continue;
        for (let sourceIndex = 0; sourceIndex < block.sources.length; sourceIndex += 1) {
          if (`${entry.key}:${blockIndex}-${sourceIndex}` === sourceId) {
            return {
              entries,
              entry,
              block,
              blockIndex,
              blockKey: `${entry.key}:${blockIndex}`,
              source: block.sources[sourceIndex],
              sourceIndex,
              kind: 'source',
              date: block.date,
              title: block.title,
            };
          }
        }
      }
    }
  } else {
    for (const entry of entries) {
      for (let index = 0; index < entry.items.length; index += 1) {
        if (`${entry.key}:f-${index}` === sourceId) {
          const item = entry.items[index];
          return {
            entries,
            entry,
            item,
            index,
            kind: 'flat',
            source: item,
            date: item.date,
            title: item.title,
          };
        }
      }
    }
  }
  throw new HttpError(404, '未找到目标卡片（数据可能已更新，请刷新页面后重试）');
}

/** 定位卡片（单卡删除 / 修改分类 / 修改条目共用；批量操作使用 locateSourceIn 复用内存数据） */
function locateSource(category, sourceId) {
  if (!TIMELINE_CATEGORIES.includes(category) && category !== 'works') {
    throw new HttpError(400, '仅六个时间线分类与作品花絮卡片支持编辑');
  }
  if (typeof sourceId !== 'string' || !sourceId) throw new HttpError(400, '缺少 sourceId');
  return locateSourceIn(category, loadEntries(category), sourceId);
}

/** 定位区域型分类的区块（entryId + 文件内区块下标） */
function locateBlock(category, entryId, blockIndex) {
  if (!BLOCK_CATEGORIES.includes(category)) {
    throw new HttpError(400, '仅活动 / 杂志 / 粉丝见面会 / 机场照支持区域编辑');
  }
  if (typeof entryId !== 'string' || !entryId) throw new HttpError(400, '缺少 entryId');
  const index = Number(blockIndex);
  if (!Number.isInteger(index) || index < 0) throw new HttpError(400, 'blockIndex 非法');
  const entries = loadEntries(category);
  const entry = entries.find((candidate) => candidate.id === entryId);
  const block = entry?.items[index];
  if (!entry || !block) throw new HttpError(404, '未找到目标区域（数据可能已更新，请刷新页面后重试）');
  return { entries, entry, block, blockIndex: index };
}

/** 校验目标编辑结果，失败抛 400（磁盘尚未改动） */
function validateTimeline(category, entries) {
  const items = entries.flatMap((entry) => entry.items);
  const result = editorCore.validatePayload({ items }, category, tagRegistry);
  if (!result.valid) throw new HttpError(400, '写入校验失败', result.errors);
}

/** 校验作品全部 entry（按类型目录分别校验 + 跨类型目录 slug 唯一） */
function validateWorks(entries) {
  const errors = [];
  const slugOwner = new Map();
  for (const entry of entries) {
    const type = entry.id.split('/')[0];
    const result = editorCore.validatePayload(
      { items: entry.items },
      'works',
      tagRegistry,
      WORK_TYPES.includes(type) ? type : 'tv',
    );
    if (!result.valid) errors.push(...result.errors);
    for (const item of entry.items) {
      if (!item || typeof item.slug !== 'string') continue;
      if (slugOwner.has(item.slug) && slugOwner.get(item.slug) !== entry.id) {
        errors.push(`作品 slug 跨目录重复：${item.slug}`);
      }
      slugOwner.set(item.slug, entry.id);
    }
  }
  if (errors.length) throw new HttpError(400, '写入校验失败', errors);
}

/** 规范化三语标题输入：仅保留非空语言；至少需一种语言非空 */
function normalizeTitle(input) {
  if (typeof input === 'string') {
    const zh = input.trim();
    if (!zh) throw new HttpError(400, '标题不能为空');
    return { zh };
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new HttpError(400, '标题格式非法');
  }
  const out = {};
  for (const lang of LANGUAGES) {
    if (typeof input[lang] === 'string' && input[lang].trim()) out[lang] = input[lang].trim();
  }
  if (!Object.keys(out).length) throw new HttpError(400, '标题至少需填写一种语言');
  return out;
}

/**
 * 将原标题并入描述首行（仅用于扁平条目移入已有区域时保留标题信息）。
 * 按语言逐项合并：目标描述无该语言则以标题作为该语言描述；已有且未包含标题则前置标题 + 换行。
 */
function mergeTitleIntoDescription(description, title) {
  const desc =
    typeof description === 'string'
      ? { zh: description }
      : description && typeof description === 'object'
        ? { ...description }
        : {};
  const titleObj =
    typeof title === 'string' ? { zh: title } : title && typeof title === 'object' ? title : {};
  for (const lang of LANGUAGES) {
    const titleText = typeof titleObj[lang] === 'string' ? titleObj[lang].trim() : '';
    if (!titleText) continue;
    const descText = typeof desc[lang] === 'string' ? desc[lang].trim() : '';
    if (!descText) desc[lang] = titleText;
    else if (!descText.includes(titleText)) desc[lang] = `${titleText}\n${desc[lang]}`;
  }
  const filled = Object.keys(desc).filter((key) => typeof desc[key] === 'string' && desc[key].trim());
  if (!filled.length) return description;
  return desc;
}

/** 统计卡片媒体中可作为作品海报的图片字符串数量（视频 / IG 对象不计） */
function countPosterImages(media) {
  return Array.isArray(media)
    ? media.filter((entry) => typeof entry === 'string' && entry.trim()).length
    : 0;
}

/** 读取并解析 JSON 请求体（带 5MB 上限） */
function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    let tooLarge = false;
    req.on('data', (chunk) => {
      if (tooLarge) return;
      body += chunk;
      if (body.length > MAX_BODY) {
        tooLarge = true;
        reject(new HttpError(413, '请求体超过 5MB'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (tooLarge) return;
      if (!body.trim()) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new HttpError(400, '请求体不是合法 JSON'));
      }
    });
    req.on('error', (error) => reject(error));
  });
}

/** 删除卡片：仅移除 JSON 引用，来源删空后一并移除区块，不删媒体文件 */
function handleEditDelete(body) {
  const { category, sourceId } = body ?? {};
  const loc = locateSource(category, sourceId);
  if (loc.kind === 'behind') {
    // 仅移除该花絮来源，删完保留空数组；不删除媒体文件、不触碰作品其他字段
    loc.work.behindSources.splice(loc.behindIndex, 1);
    validateWorks(loc.entries);
    persistWorks(loc.entries);
    return { ok: true, removed: true };
  }
  if (loc.kind === 'source') {
    loc.block.sources.splice(loc.sourceIndex, 1);
    if (!loc.block.sources.length) {
      const blockAt = loc.entry.items.indexOf(loc.block);
      if (blockAt >= 0) loc.entry.items.splice(blockAt, 1);
    }
  } else {
    loc.entry.items.splice(loc.index, 1);
  }
  validateTimeline(category, loc.entries);
  persistTimeline(category, loc.entries);
  return { ok: true, removed: true };
}

/**
 * 修改分类：从原位置移除并按目标结构写入目标分类 / 区块 / 作品。
 * 规则（v4.30）：见 docs/技术选型方案文档-v4.30.md §5.9。
 */
function handleEditMove(body) {
  const { category, sourceId, targetCategory } = body ?? {};
  const target = body?.target && typeof body.target === 'object' ? body.target : {};
  if (!TIMELINE_CATEGORIES.includes(category) && category !== 'works') {
    throw new HttpError(400, '仅六个时间线分类与作品花絮卡片支持修改分类');
  }
  if (!CATEGORIES.includes(targetCategory)) throw new HttpError(400, '未知目标分类');
  if (targetCategory === category && FLAT_CATEGORIES.includes(category)) {
    throw new HttpError(400, '目标分类与当前分类相同');
  }

  const loc = locateSource(category, sourceId);
  const src = loc.source;
  const originDate = loc.date;
  const originTitle = loc.title;
  const media = clone(Array.isArray(src.media) ? src.media : []);

  let targetEntries = null;
  let worksEntries = null;
  let targetBlockRef = null;
  let newRegion = null;
  let flatItem = null;
  let movedSource = null;

  // 1) 先定位目标并构建迁移后的数据（失败时不改动原位置）
  if (targetCategory === 'works') {
    // 花絮来源移到作品时复用同一份 works entries（同作品迁移时引用保持一致）
    worksEntries = category === 'works' ? loc.entries : loadEntries('works');
    const slug = typeof target.slug === 'string' ? target.slug : '';
    let targetWork = null;
    for (const entry of worksEntries) {
      targetWork = entry.items.find((item) => item && item.slug === slug);
      if (targetWork) break;
    }
    if (!targetWork) throw new HttpError(400, `未找到作品：${slug || '(空)'}`);

    if (target.purpose === 'poster') {
      const posters = media.filter((item) => typeof item === 'string' && item.trim());
      if (!posters.length) {
        throw new HttpError(
          400,
          '该卡片媒体中没有可作为海报的图片 URL（视频 / IG 帖子对象不支持作为海报）',
        );
      }
      if (!Array.isArray(targetWork.poster)) targetWork.poster = [];
      targetWork.poster.push(...posters.map((item) => item.trim()));
    } else if (target.purpose === 'behind') {
      const moved = {};
      if (originDate !== undefined) moved.date = clone(originDate);
      if (originTitle !== undefined) moved.title = clone(originTitle);
      if (src.sourceUrl !== undefined) moved.sourceUrl = clone(src.sourceUrl);
      if (src.description !== undefined) moved.description = clone(src.description);
      moved.media = media;
      if (!Array.isArray(targetWork.behindSources)) targetWork.behindSources = [];
      targetWork.behindSources.push(moved);
    } else {
      throw new HttpError(400, '作品用途需为 behind（花絮）或 poster（海报）');
    }
  } else if (BLOCK_CATEGORIES.includes(targetCategory)) {
    targetEntries = targetCategory === category ? loc.entries : loadEntries(targetCategory);
    if (target.mode === 'existing') {
      const entry = targetEntries.find((candidate) => candidate.id === target.entryId);
      const blockIndex = Number(target.blockIndex);
      const block =
        entry && Number.isInteger(blockIndex) && blockIndex >= 0
          ? entry.items[blockIndex]
          : undefined;
      if (!block) throw new HttpError(400, '未找到目标区域，请刷新后重试');
      if (targetCategory === category && loc.kind === 'source' && block === loc.block) {
        throw new HttpError(400, '目标区域与当前区域相同');
      }
      targetBlockRef = block;
    } else if (target.mode === 'new') {
      const date = typeof target.date === 'string' ? target.date.trim() : '';
      if (!editorCore.isValidDate(date)) {
        throw new HttpError(400, '新建区域的日期需为 YYYY-MM-DD、YYYY-MM 或 YYYY 且真实存在');
      }
      newRegion = { date, title: normalizeTitle(target.title), sources: [] };
    } else {
      throw new HttpError(400, '区域目标模式需为 existing 或 new');
    }
  } else {
    targetEntries = loadEntries(targetCategory);
  }

  // 2) 组装来源对象（用于目标为区域卡片）
  if (BLOCK_CATEGORIES.includes(targetCategory)) {
    movedSource = {};
    if (src.sourceUrl !== undefined) movedSource.sourceUrl = clone(src.sourceUrl);
    if (Array.isArray(src.tags)) movedSource.tags = clone(src.tags);
    let description = src.description;
    // 扁平条目 / 作品花絮移入已有区域时，原标题并入描述首行，避免标题静默丢失
    if (
      target.mode === 'existing' &&
      (loc.kind === 'flat' || loc.kind === 'behind') &&
      originTitle !== undefined
    ) {
      description = mergeTitleIntoDescription(description, originTitle);
    }
    if (description !== undefined) movedSource.description = clone(description);
    movedSource.media = media;
  }

  // 3) 组装扁平条目对象（用于目标为路人 / 日常）
  if (FLAT_CATEGORIES.includes(targetCategory)) {
    // 扁平条目 schema 要求 date / title 均存在；作品花絮可能缺少 date，直接拒绝并提示
    if (originDate === undefined || originDate === null || originDate === '' || originTitle === undefined) {
      throw new HttpError(400, '花絮缺少日期或标题，无法移入扁平分类');
    }
    flatItem = { date: clone(originDate), title: clone(originTitle) };
    if (Array.isArray(src.tags)) flatItem.tags = clone(src.tags);
    if (src.description !== undefined) flatItem.description = clone(src.description);
    if (src.sourceUrl !== undefined) flatItem.sourceUrl = clone(src.sourceUrl);
    flatItem.media = media;
  }

  // 4) 移除原位置（作品花絮：从 behindSources 删除；同作品追加已在步骤 1 完成，按原下标删除不影响新追加项）
  if (loc.kind === 'source') {
    loc.block.sources.splice(loc.sourceIndex, 1);
    if (!loc.block.sources.length) {
      const blockAt = loc.entry.items.indexOf(loc.block);
      if (blockAt >= 0) loc.entry.items.splice(blockAt, 1);
    }
  } else if (loc.kind === 'behind') {
    loc.work.behindSources.splice(loc.behindIndex, 1);
  } else {
    loc.entry.items.splice(loc.index, 1);
  }

  // 5) 追加到目标（同分类时 targetEntries 就是 loc.entries，引用保持一致）
  if (targetCategory === 'works') {
    // 作品目标已在上方直接修改 worksEntries
  } else if (BLOCK_CATEGORIES.includes(targetCategory)) {
    if (targetBlockRef) {
      if (!Array.isArray(targetBlockRef.sources)) targetBlockRef.sources = [];
      targetBlockRef.sources.push(movedSource);
    } else {
      newRegion.sources.push(movedSource);
      if (!targetEntries.length) targetEntries.push({ id: '', key: '', file: '', items: [] });
      // 追加到最后一个 entry 的 items：落盘按年份重新分桶后位于同年份数据末尾
      targetEntries[targetEntries.length - 1].items.push(newRegion);
    }
  } else {
    if (!targetEntries.length) targetEntries.push({ id: '', key: '', file: '', items: [] });
    targetEntries[targetEntries.length - 1].items.push(flatItem);
  }

  // 6) 全部校验通过后再落盘（校验失败抛错，磁盘保持原样）
  if (targetCategory === 'works') {
    validateWorks(worksEntries);
    if (category !== 'works') {
      validateTimeline(category, loc.entries);
      persistTimeline(category, loc.entries);
    }
    persistWorks(worksEntries);
  } else if (category === 'works') {
    validateTimeline(targetCategory, targetEntries);
    validateWorks(loc.entries);
    persistWorks(loc.entries);
    persistTimeline(targetCategory, targetEntries);
  } else if (targetCategory === category) {
    validateTimeline(category, loc.entries);
    persistTimeline(category, loc.entries);
  } else {
    validateTimeline(targetCategory, targetEntries);
    validateTimeline(category, loc.entries);
    persistTimeline(category, loc.entries);
    persistTimeline(targetCategory, targetEntries);
  }
  return { ok: true, from: category, to: targetCategory };
}

/** 修改区域标题与日期（三语标题 + 单日期；日期跨年时自动迁移年份目录）；同名同时间冲突时可确认合并 */
function handleEditRegion(body) {
  const { category, entryId, blockIndex, date } = body ?? {};
  const loc = locateBlock(category, entryId, blockIndex);
  const nextDate = typeof date === 'string' ? date.trim() : '';
  if (!editorCore.isValidDate(nextDate)) {
    throw new HttpError(400, '日期需为 YYYY-MM-DD、YYYY-MM 或 YYYY 且真实存在');
  }
  const title = normalizeTitle(body?.title);
  const target = findRegionConflict(loc, nextDate, title);

  // 同名 + 同日期：未确认合并时先返回 409，由客户端提示「是否合并」；确认后在本次请求内完成合并
  if (target && body?.merge !== true) {
    throw new HttpError(409, '已存在同名同时间的区域，是否合并？', undefined, {
      conflict: true,
      target: {
        entryId: target.entry.id,
        date: target.block.date,
        title: target.block.title,
      },
      sourceCount: loc.block.sources.length,
    });
  }
  if (target) {
    if (!Array.isArray(target.block.sources)) target.block.sources = [];
    target.block.sources.push(...loc.block.sources);
    const blockAt = loc.entry.items.indexOf(loc.block);
    if (blockAt >= 0) loc.entry.items.splice(blockAt, 1);
    validateTimeline(category, loc.entries);
    persistTimeline(category, loc.entries);
    return { ok: true, merged: true, sourceCount: target.block.sources.length };
  }

  loc.block.date = nextDate;
  loc.block.title = title;
  validateTimeline(category, loc.entries);
  persistTimeline(category, loc.entries);
  return { ok: true };
}

/** 规范化批量 sourceIds：必须为非空数组，去重并保留传入顺序 */
function normalizeBatchIds(input) {
  if (!Array.isArray(input)) throw new HttpError(400, '缺少 sourceIds 数组');
  const ids = [];
  const seen = new Set();
  for (const id of input) {
    if (typeof id !== 'string' || !id) throw new HttpError(400, 'sourceIds 含非法项');
    if (!seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  if (!ids.length) throw new HttpError(400, '至少选择一张卡片');
  return ids;
}

/** 按初始内存数据一次性解析批量卡片定位信息（任一不存在即 404，不改盘） */
function locateSourcesInBatch(category, entries, sourceIds) {
  return normalizeBatchIds(sourceIds).map((id) => locateSourceIn(category, entries, id));
}

/**
 * 事务批量删除：按初始引用一次性移除所选卡片。
 * 时间线来源删空后清理空区块；作品花絮删完保留空 behindSources；全部校验通过后才落盘。
 */
function handleEditBatchDelete(body) {
  const { category } = body ?? {};
  if (!TIMELINE_CATEGORIES.includes(category) && category !== 'works') {
    throw new HttpError(400, '仅六个时间线分类与作品花絮卡片支持批量删除');
  }
  const entries = loadEntries(category);
  const locs = locateSourcesInBatch(category, entries, body?.sourceIds);
  for (const loc of locs) {
    if (loc.kind === 'behind') {
      const arr = loc.work.behindSources;
      const at = Array.isArray(arr) ? arr.indexOf(loc.source) : -1;
      if (at >= 0) arr.splice(at, 1);
    } else if (loc.kind === 'source') {
      const arr = loc.block.sources;
      const at = Array.isArray(arr) ? arr.indexOf(loc.source) : -1;
      if (at >= 0) arr.splice(at, 1);
    } else {
      const at = loc.entry.items.indexOf(loc.source);
      if (at >= 0) loc.entry.items.splice(at, 1);
    }
  }
  // 区域型来源全部移除后移除空区块，避免留下无来源的空区域卡片
  if (BLOCK_CATEGORIES.includes(category)) {
    for (const entry of entries) {
      entry.items = entry.items.filter(
        (block) => !block || !Array.isArray(block.sources) || block.sources.length > 0,
      );
    }
  }
  if (category === 'works') {
    validateWorks(entries);
    persistWorks(entries);
  } else {
    validateTimeline(category, entries);
    persistTimeline(category, entries);
  }
  return { ok: true, removed: locs.length };
}

/**
 * 事务批量修改分类：按 sourceIds 顺序把全部所选卡片迁往同一目标（区域已有 / 新建、作品花絮 / 海报、扁平分类）。
 * 先在内存中完成目标追加与原位移除，全部校验通过后才统一落盘；任一条件不满足则不改动磁盘。
 */
function handleEditBatchMove(body) {
  const { category, targetCategory } = body ?? {};
  const target = body?.target && typeof body.target === 'object' ? body.target : {};
  if (!TIMELINE_CATEGORIES.includes(category) && category !== 'works') {
    throw new HttpError(400, '仅六个时间线分类与作品花絮卡片支持批量修改分类');
  }
  if (!CATEGORIES.includes(targetCategory)) throw new HttpError(400, '未知目标分类');
  if (targetCategory === category && FLAT_CATEGORIES.includes(category)) {
    throw new HttpError(400, '目标分类与当前分类相同');
  }

  const sourceEntries = loadEntries(category);
  const locs = locateSourcesInBatch(category, sourceEntries, body?.sourceIds);
  // 在移除 / 追加前快照每项来源的日期、标题、字段与媒体，保证按传入顺序稳定迁移
  const items = locs.map((loc) => ({
    loc,
    kind: loc.kind,
    date: loc.date,
    title: loc.title,
    src: loc.source,
    media: clone(Array.isArray(loc.source.media) ? loc.source.media : []),
  }));

  let targetEntries = null;
  let worksEntries = null;
  let targetBlockRef = null;
  let newRegion = null;

  // 1) 解析目标并写入目标结构（失败时抛错，磁盘不变）
  if (targetCategory === 'works') {
    worksEntries = category === 'works' ? sourceEntries : loadEntries('works');
    const slug = typeof target.slug === 'string' ? target.slug : '';
    let targetWork = null;
    for (const entry of worksEntries) {
      targetWork = entry.items.find((item) => item && item.slug === slug);
      if (targetWork) break;
    }
    if (!targetWork) throw new HttpError(400, `未找到作品：${slug || '(空)'}`);

    if (target.purpose === 'poster') {
      const posterLists = items.map((item) =>
        item.media.filter((entry) => typeof entry === 'string' && entry.trim()),
      );
      if (posterLists.some((list) => list.length === 0)) {
        throw new HttpError(
          400,
          '所选卡片中存在没有可用海报图片 URL 的项（视频 / IG 帖子对象不支持作为海报）',
        );
      }
      if (!Array.isArray(targetWork.poster)) targetWork.poster = [];
      for (const list of posterLists) {
        targetWork.poster.push(...list.map((entry) => entry.trim()));
      }
    } else if (target.purpose === 'behind') {
      if (!Array.isArray(targetWork.behindSources)) targetWork.behindSources = [];
      for (const item of items) {
        const moved = {};
        if (item.date !== undefined) moved.date = clone(item.date);
        if (item.title !== undefined) moved.title = clone(item.title);
        if (item.src.sourceUrl !== undefined) moved.sourceUrl = clone(item.src.sourceUrl);
        if (item.src.description !== undefined) moved.description = clone(item.src.description);
        moved.media = clone(item.media);
        targetWork.behindSources.push(moved);
      }
    } else {
      throw new HttpError(400, '作品用途需为 behind（花絮）或 poster（海报）');
    }
  } else if (BLOCK_CATEGORIES.includes(targetCategory)) {
    targetEntries = targetCategory === category ? sourceEntries : loadEntries(targetCategory);
    if (target.mode === 'existing') {
      const entry = targetEntries.find((candidate) => candidate.id === target.entryId);
      const blockIndex = Number(target.blockIndex);
      const block =
        entry && Number.isInteger(blockIndex) && blockIndex >= 0
          ? entry.items[blockIndex]
          : undefined;
      if (!block) throw new HttpError(400, '未找到目标区域，请刷新后重试');
      // 同分类迁移：仅当所选卡片全部来自该区域时视为原地迁移并拒绝
      if (
        targetCategory === category &&
        items.every((item) => item.loc.kind === 'source' && item.loc.block === block)
      ) {
        throw new HttpError(400, '目标区域与当前区域相同');
      }
      targetBlockRef = block;
    } else if (target.mode === 'new') {
      const date = typeof target.date === 'string' ? target.date.trim() : '';
      if (!editorCore.isValidDate(date)) {
        throw new HttpError(400, '新建区域的日期需为 YYYY-MM-DD、YYYY-MM 或 YYYY 且真实存在');
      }
      newRegion = { date, title: normalizeTitle(target.title), sources: [] };
    } else {
      throw new HttpError(400, '区域目标模式需为 existing 或 new');
    }
  } else {
    targetEntries = loadEntries(targetCategory);
  }

  // 2) 构建并追加迁移后的来源（目标为区域 / 扁平；目标作品已在上方追加）
  if (targetCategory === 'works') {
    // 作品目标已在上方按原顺序追加花絮或海报 URL
  } else if (BLOCK_CATEGORIES.includes(targetCategory)) {
    const movedSources = items.map((item) => {
      const moved = {};
      if (item.src.sourceUrl !== undefined) moved.sourceUrl = clone(item.src.sourceUrl);
      if (Array.isArray(item.src.tags)) moved.tags = clone(item.src.tags);
      let description = item.src.description;
      // 扁平条目 / 作品花絮移入已有区域时，各自原标题并入描述首行
      if (
        target.mode === 'existing' &&
        (item.kind === 'flat' || item.kind === 'behind') &&
        item.title !== undefined
      ) {
        description = mergeTitleIntoDescription(description, item.title);
      }
      if (description !== undefined) moved.description = clone(description);
      moved.media = clone(item.media);
      return moved;
    });
    if (targetBlockRef) {
      if (!Array.isArray(targetBlockRef.sources)) targetBlockRef.sources = [];
      targetBlockRef.sources.push(...movedSources);
    } else {
      newRegion.sources.push(...movedSources);
      if (!targetEntries.length) targetEntries.push({ id: '', key: '', file: '', items: [] });
      targetEntries[targetEntries.length - 1].items.push(newRegion);
    }
  } else {
    // 扁平分类：每张卡片必须同时具备 date 与 title，否则整批拒绝
    const flatItems = items.map((item) => {
      if (
        item.date === undefined ||
        item.date === null ||
        item.date === '' ||
        item.title === undefined
      ) {
        throw new HttpError(400, '所选卡片中存在缺少日期或标题的项，无法移入扁平分类');
      }
      const flatItem = { date: clone(item.date), title: clone(item.title) };
      if (Array.isArray(item.src.tags)) flatItem.tags = clone(item.src.tags);
      if (item.src.description !== undefined) flatItem.description = clone(item.src.description);
      if (item.src.sourceUrl !== undefined) flatItem.sourceUrl = clone(item.src.sourceUrl);
      flatItem.media = clone(item.media);
      return flatItem;
    });
    if (!targetEntries.length) targetEntries.push({ id: '', key: '', file: '', items: [] });
    targetEntries[targetEntries.length - 1].items.push(...flatItems);
  }

  // 3) 按对象引用移除原位置（同一集合内追加克隆后再删原对象，下标变化不影响）
  for (const item of items) {
    const loc = item.loc;
    if (loc.kind === 'behind') {
      const arr = loc.work.behindSources;
      const at = Array.isArray(arr) ? arr.indexOf(item.src) : -1;
      if (at >= 0) arr.splice(at, 1);
    } else if (loc.kind === 'source') {
      const arr = loc.block.sources;
      const at = Array.isArray(arr) ? arr.indexOf(item.src) : -1;
      if (at >= 0) arr.splice(at, 1);
    } else {
      const at = loc.entry.items.indexOf(item.src);
      if (at >= 0) loc.entry.items.splice(at, 1);
    }
  }
  // 区域型来源删空后清理空区块（源分类与同分类目标共用 entries）
  if (BLOCK_CATEGORIES.includes(category)) {
    for (const entry of sourceEntries) {
      entry.items = entry.items.filter(
        (block) => !block || !Array.isArray(block.sources) || block.sources.length > 0,
      );
    }
  }

  // 4) 全部校验通过后再落盘
  if (targetCategory === 'works') {
    validateWorks(worksEntries);
    if (category !== 'works') {
      validateTimeline(category, sourceEntries);
      persistTimeline(category, sourceEntries);
    }
    persistWorks(worksEntries);
  } else if (category === 'works') {
    validateTimeline(targetCategory, targetEntries);
    validateWorks(sourceEntries);
    persistWorks(sourceEntries);
    persistTimeline(targetCategory, targetEntries);
  } else if (targetCategory === category) {
    validateTimeline(category, sourceEntries);
    persistTimeline(category, sourceEntries);
  } else {
    validateTimeline(targetCategory, targetEntries);
    validateTimeline(category, sourceEntries);
    persistTimeline(category, sourceEntries);
    persistTimeline(targetCategory, targetEntries);
  }
  return { ok: true, moved: items.length, from: category, to: targetCategory };
}

/**
 * 卡片拖拽合入（v4.34）：源卡 media 原顺序追加到目标卡 media 末尾并移除源卡（元数据全部丢弃）。
 * 仅允许同分类内合并（works 额外要求同一作品）；全部校验通过后再统一落盘，失败磁盘不变。
 * @param {{ category?: string, sourceId?: string, targetId?: string }} body 合并请求体
 * @returns {{ ok: true, added: number }} 追加的媒体项数量
 */
function handleEditMerge(body) {
  const { category, sourceId, targetId } = body ?? {};
  if (!TIMELINE_CATEGORIES.includes(category) && category !== 'works') {
    throw new HttpError(400, '仅六个时间线分类与作品花絮卡片支持拖拽合入');
  }
  if (typeof sourceId !== 'string' || !sourceId) throw new HttpError(400, '缺少 sourceId');
  if (typeof targetId !== 'string' || !targetId) throw new HttpError(400, '缺少 targetId');
  if (sourceId === targetId) throw new HttpError(400, '不能将卡片合并到自身');

  // 单次全量读入该分类所有年份分支，源卡与目标卡在同一份内存数据中定位
  const entries = loadEntries(category);
  const notFoundMessage = '未找到目标卡片（数据可能已更新，请刷新页面后重试）';
  const findInMemory = (id) => {
    try {
      return locateSourceIn(category, entries, id);
    } catch (error) {
      // 统一按契约返回 404 文案（含作品花絮未命中的情况）
      if (error instanceof HttpError && error.status === 404) {
        throw new HttpError(404, notFoundMessage);
      }
      throw error;
    }
  };
  const sourceLoc = findInMemory(sourceId);
  const targetLoc = findInMemory(targetId);

  if (category === 'works' && sourceLoc.work.slug !== targetLoc.work.slug) {
    throw new HttpError(400, '仅支持同一作品内的花絮卡片合并');
  }
  if (!Array.isArray(sourceLoc.source.media) || !sourceLoc.source.media.length) {
    throw new HttpError(400, '源卡片缺少可合并的媒体项（防御性校验）');
  }
  if (!Array.isArray(targetLoc.source.media)) {
    throw new HttpError(400, '目标卡片媒体字段非法');
  }

  // 1) 媒体按引用末尾追加（不去重、不转换），源卡元数据不写入目标
  const sourceMedia = sourceLoc.source.media;
  const added = sourceMedia.length;
  targetLoc.source.media.push(...sourceMedia);

  // 2) 按引用移除源卡；区域来源删空则移除区块，作品 behindSources 允许保留空数组
  if (sourceLoc.kind === 'behind') {
    const arr = sourceLoc.work.behindSources;
    const at = arr.indexOf(sourceLoc.source);
    if (at >= 0) arr.splice(at, 1);
  } else if (sourceLoc.kind === 'source') {
    const arr = sourceLoc.block.sources;
    const at = arr.indexOf(sourceLoc.source);
    if (at >= 0) arr.splice(at, 1);
    if (!arr.length) {
      const blockAt = sourceLoc.entry.items.indexOf(sourceLoc.block);
      if (blockAt >= 0) sourceLoc.entry.items.splice(blockAt, 1);
    }
  } else {
    const at = sourceLoc.entry.items.indexOf(sourceLoc.source);
    if (at >= 0) sourceLoc.entry.items.splice(at, 1);
  }

  // 3) 全量校验通过后才落盘（失败抛 400，磁盘保持原样）
  if (category === 'works') {
    validateWorks(entries);
    persistWorks(entries);
  } else {
    validateTimeline(category, entries);
    persistTimeline(category, entries);
  }
  return { ok: true, added };
}

/**
 * 修改扁平条目（路人照 / 日常照）标题与日期；其余字段保留。
 * 日期跨年时由 persistTimeline 按新日期重新分桶并清理空年份文件 / 空目录；
 * 扁平条目允许同标题同时间并存，不做同名冲突合并。
 */
function handleEditItem(body) {
  const { category, sourceId, date } = body ?? {};
  if (!FLAT_CATEGORIES.includes(category)) {
    throw new HttpError(400, '仅路人照 / 日常照的卡片支持修改标题与时间');
  }
  const loc = locateSource(category, sourceId);
  const nextDate = typeof date === 'string' ? date.trim() : '';
  if (!editorCore.isValidDate(nextDate)) {
    throw new HttpError(400, '日期需为 YYYY-MM-DD、YYYY-MM 或 YYYY 且真实存在');
  }
  const title = normalizeTitle(body?.title);
  loc.item.date = nextDate;
  loc.item.title = title;
  validateTimeline(category, loc.entries);
  persistTimeline(category, loc.entries);
  return { ok: true };
}

/**
 * 查找同分类内与当前编辑区块「同名（多语回退文本一致）且同日期」的其他区块。
 * 排除正在编辑的区块自身；返回首个匹配（按 entry 路径与文件内顺序）。
 */
function findRegionConflict(loc, date, title) {
  const signature = titleSignature(title);
  for (const entry of loc.entries) {
    for (let index = 0; index < entry.items.length; index += 1) {
      const block = entry.items[index];
      if (!block || (entry === loc.entry && index === loc.blockIndex)) continue;
      if (block.date === date && titleSignature(block.title) === signature) {
        return { entry, block, blockIndex: index };
      }
    }
  }
  return null;
}

/** 处理 /api/edit/* GET 查询 */
function handleEditGet(url) {
  const path = url.pathname;
  if (path === '/api/edit/health') return { ok: true, service: 'stargallery-editor', version: '4.34' };
  if (path === '/api/edit/works') {
    const rawLang = url.searchParams.get('lang') ?? 'zh';
    const lang = LANGUAGES.includes(rawLang) ? rawLang : 'zh';
    const works = loadEntries('works').flatMap((entry) => {
      const type = entry.id.split('/')[0];
      const kind = type === 'variety' ? 'variety' : 'film-tv';
      return entry.items.map((item) => ({
        slug: item.slug,
        title: textOf(item.title, lang),
        kind,
        date: item.date,
      }));
    });
    works.sort(
      (a, b) =>
        String(b.date).localeCompare(String(a.date)) || String(a.title).localeCompare(String(b.title)),
    );
    return { ok: true, works };
  }
  if (path === '/api/edit/blocks') {
    const category = url.searchParams.get('category') ?? '';
    if (!BLOCK_CATEGORIES.includes(category)) {
      throw new HttpError(400, '仅活动 / 杂志 / 粉丝见面会 / 机场照支持区域列表');
    }
    const blocks = loadEntries(category).flatMap((entry) =>
      entry.items.map((block, blockIndex) => ({
        entryId: entry.id,
        blockIndex,
        date: block.date,
        title: block.title,
      })),
    );
    return { ok: true, blocks };
  }
  if (path === '/api/edit/source') {
    const category = url.searchParams.get('category') ?? '';
    const sourceId = url.searchParams.get('sourceId') ?? '';
    const loc = locateSource(category, sourceId);
    const media = loc.source.media;
    return {
      ok: true,
      source: {
        kind: loc.kind,
        date: loc.date,
        title: loc.title,
        mediaCount: Array.isArray(media) ? media.length : 0,
        imageCount: countPosterImages(media),
        originBlock:
          loc.kind === 'source'
            ? { entryId: loc.entry.id, blockIndex: loc.blockIndex }
            : null,
      },
    };
  }
  if (path === '/api/edit/region') {
    const category = url.searchParams.get('category') ?? '';
    const entryId = url.searchParams.get('entryId') ?? '';
    const blockIndex = url.searchParams.get('blockIndex') ?? '';
    const loc = locateBlock(category, entryId, blockIndex);
    return { ok: true, region: { date: loc.block.date, title: loc.block.title } };
  }
  throw new HttpError(404, '未知接口');
}

/** 允许回写的 YouTube 封面地址形态（img.youtube.com / i.ytimg.com） */
const YT_POSTER_RE =
  /^https?:\/\/(?:img\.youtube\.com|i\.ytimg\.com)\/vi\/([^/?#]+)\/([a-z0-9]+)\.jpg$/i;

/**
 * 回写 YouTube 封面地址（v4.32，dev 模式自动调用）：
 * 把全部内容 JSON 中 `poster === from` 替换为 `to`（同一视频 ID、仅允许降级到
 * hqdefault / maxresdefault）。写前保留 .bak 备份并原子写回。
 * @param {{ from?: string, to?: string }} body 原封面与目标封面地址
 * @returns {{ ok: true, updated: number, files: string[] }}
 */
function handleEditPoster(body) {
  const { from, to } = body ?? {};
  if (typeof from !== 'string' || typeof to !== 'string') {
    throw new HttpError(400, '缺少 from / to');
  }
  const fromMatch = from.match(YT_POSTER_RE);
  const toMatch = to.match(YT_POSTER_RE);
  if (!fromMatch || !toMatch) throw new HttpError(400, '封面地址不是 YouTube 封面');
  if (fromMatch[1] !== toMatch[1]) throw new HttpError(400, '视频 ID 不一致');
  if (!['hqdefault', 'maxresdefault'].includes(toMatch[2].toLowerCase())) {
    throw new HttpError(400, '只允许回写 hqdefault 或 maxresdefault');
  }
  if (from === to) return { ok: true, updated: 0, files: [] };

  let updated = 0;
  const files = [];
  for (const file of CATEGORIES.flatMap((category) => listFiles(category))) {
    const raw = readFileSync(file, 'utf8');
    const updatedBefore = updated;
    let changed = false;
    let next = raw;
    try {
      const data = JSON.parse(raw);
      /** 递归替换对象中的 poster 字段 */
      const walk = (node) => {
        if (Array.isArray(node)) {
          node.forEach(walk);
          return;
        }
        if (!node || typeof node !== 'object') return;
        if (node.poster === from) {
          node.poster = to;
          changed = true;
          updated += 1;
        }
        Object.values(node).forEach(walk);
      };
      walk(data);
      if (!changed) continue;
      next = JSON.stringify(data, null, 2) + '\n';
      // 非标准格式文件退回纯文本替换，避免重写整份缩进
      if (JSON.stringify(JSON.parse(raw), null, 2) + '\n' !== raw) {
        const matches = raw.split(`"${from}"`).length - 1;
        if (!matches) {
          updated = updatedBefore;
          continue;
        }
        updated = updatedBefore + matches;
        next = raw.split(`"${from}"`).join(`"${to}"`);
      }
    } catch {
      updated = updatedBefore;
      continue;
    }
    if (!changed) continue;
    backup(file);
    atomicWrite(file, next);
    files.push(relative(root, file));
  }
  return { ok: true, updated, files };
}

const server = createServer(async (req, res) => {
  applyCors(req, res);
  const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`);

  // 预检请求：仅本机来源允许
  if (req.method === 'OPTIONS') {
    if (!isLocalOrigin(req.headers.origin)) {
      res.writeHead(403);
      return res.end();
    }
    res.writeHead(204);
    return res.end();
  }

  // 无 Origin 的本机工具请求（如 curl）允许；带了 Origin 则必须是本机来源
  const origin = req.headers.origin;
  if (origin !== undefined && !isLocalOrigin(origin)) {
    if (url.pathname.startsWith('/api/')) {
      return sendJson(res, 403, { ok: false, error: '来源不被允许' });
    }
  }

  if (req.method === 'GET' && url.pathname === '/') {
    return serveFile(res, join(root, 'tools/editor.html'), 'text/html; charset=utf-8');
  }
  if (req.method === 'GET' && url.pathname === '/editor-core.js') {
    return serveFile(res, join(root, 'tools/editor-core.js'), 'text/javascript; charset=utf-8');
  }
  if (req.method === 'GET' && url.pathname === '/api/tags') {
    return sendJson(res, 200, { tags, categories: CATEGORIES, workTypes: WORK_TYPES });
  }
  if (req.method === 'GET' && url.pathname === '/api/meta') {
    return sendJson(res, 200, meta());
  }
  if (req.method === 'GET' && url.pathname.startsWith('/api/edit/')) {
    try {
      return sendJson(res, 200, handleEditGet(url));
    } catch (error) {
      const { status, body } = errorBody(error);
      return sendJson(res, status, body);
    }
  }
  if (req.method === 'GET' && url.pathname.startsWith('/api/data/')) {
    const category = url.pathname.slice('/api/data/'.length);
    if (!CATEGORIES.includes(category)) {
      return sendJson(res, 400, { ok: false, error: '未知分类' });
    }
    const type = url.searchParams.get('type') ?? 'tv';
    if (category === 'works' && !WORK_TYPES.includes(type)) {
      return sendJson(res, 400, { ok: false, error: '未知作品类型' });
    }
    try {
      const { items } = loadCollection(category, category === 'works' ? { type } : {});
      return sendJson(res, 200, { ok: true, payload: { items } });
    } catch (error) {
      return sendJson(res, 500, { ok: false, error: error.message });
    }
  }

  if (req.method === 'POST' && url.pathname === '/api/save') {
    try {
      const { category, payload, type = 'tv' } = await readJsonBody(req);
      if (!CATEGORIES.includes(category)) throw new HttpError(400, '未知分类');
      if (category === 'works' && !WORK_TYPES.includes(type)) {
        throw new HttpError(400, '未知作品类型');
      }
      if (!payload) throw new HttpError(400, '缺少 payload');

      const result = editorCore.validatePayload(payload, category, tagRegistry, type);
      if (!result.valid) {
        return sendJson(res, 400, { ok: false, errors: result.errors });
      }

      let written;
      if (category === 'works') {
        // 只替换当前类型；其余类型按磁盘现状原样重写，避免误删
        const existingEntries = loadEntries('works');
        const otherEntries = existingEntries.filter((entry) => !entry.id.startsWith(`${type}/`));
        const selectedEntries = payload.items.length
          ? [{ id: `${type}/0000/works`, key: '', file: '', items: payload.items }]
          : [];
        written = persistWorks([...otherEntries, ...selectedEntries]);
      } else {
        written = writeCollection(category, groupBy(payload.items, (item) => yearOf(item.date)));
      }
      return sendJson(res, 200, {
        ok: true,
        saved: payload.items.length,
        files: written.size,
      });
    } catch (error) {
      const { status, body } = errorBody(error);
      return sendJson(res, status, body);
    }
  }

  if (req.method === 'POST' && url.pathname === '/api/edit/delete') {
    try {
      const body = await readJsonBody(req);
      return sendJson(res, 200, handleEditDelete(body));
    } catch (error) {
      const { status, body } = errorBody(error);
      return sendJson(res, status, body);
    }
  }
  if (req.method === 'POST' && url.pathname === '/api/edit/move') {
    try {
      const body = await readJsonBody(req);
      return sendJson(res, 200, handleEditMove(body));
    } catch (error) {
      const { status, body } = errorBody(error);
      return sendJson(res, status, body);
    }
  }
  if (req.method === 'POST' && url.pathname === '/api/edit/region') {
    try {
      const body = await readJsonBody(req);
      return sendJson(res, 200, handleEditRegion(body));
    } catch (error) {
      const { status, body } = errorBody(error);
      return sendJson(res, status, body);
    }
  }
  if (req.method === 'POST' && url.pathname === '/api/edit/item') {
    try {
      const body = await readJsonBody(req);
      return sendJson(res, 200, handleEditItem(body));
    } catch (error) {
      const { status, body } = errorBody(error);
      return sendJson(res, status, body);
    }
  }
  if (req.method === 'POST' && url.pathname === '/api/edit/batch-delete') {
    try {
      const body = await readJsonBody(req);
      return sendJson(res, 200, handleEditBatchDelete(body));
    } catch (error) {
      const { status, body } = errorBody(error);
      return sendJson(res, status, body);
    }
  }
  if (req.method === 'POST' && url.pathname === '/api/edit/batch-move') {
    try {
      const body = await readJsonBody(req);
      return sendJson(res, 200, handleEditBatchMove(body));
    } catch (error) {
      const { status, body } = errorBody(error);
      return sendJson(res, status, body);
    }
  }
  if (req.method === 'POST' && url.pathname === '/api/edit/poster') {
    try {
      const body = await readJsonBody(req);
      return sendJson(res, 200, handleEditPoster(body));
    } catch (error) {
      const { status, body } = errorBody(error);
      return sendJson(res, status, body);
    }
  }
  if (req.method === 'POST' && url.pathname === '/api/edit/merge') {
    try {
      const body = await readJsonBody(req);
      return sendJson(res, 200, handleEditMerge(body));
    } catch (error) {
      const { status, body } = errorBody(error);
      return sendJson(res, status, body);
    }
  }

  if (req.method === 'GET' || req.method === 'HEAD') {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Not found');
  }
  return sendJson(res, 404, { ok: false, error: '未知接口' });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`📝 本地编辑服务已启动：http://127.0.0.1:${PORT}（仅本机可访问）`);
  console.log(
    '   编辑器页面 /api/save 与页面编辑按钮共用本服务；写入 src/content（原子写回 + .bak 备份）。',
  );
});
