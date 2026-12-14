/**
 * 本地填写服务（仅 Node 内置模块，v4.20）：
 *   npm run editor → 浏览器打开 http://127.0.0.1:4329
 *
 * 路由：
 *   GET  /                 编辑器页面
 *   GET  /editor-core.js   共用校验模块
 *   GET  /api/tags         标签表 + 分类清单 + 作品类型
 *   GET  /api/meta         各分类已有年份 / 作品类型（供下拉）
 *   GET  /api/data/<cat>   递归读该分类全部年份目录并合并；works 需 ?type=
 *   POST /api/save         按「类型 + 年份」重写目录（写前 .bak，写完清理空目录）
 *
 * 安全（v4.20）：只监听 127.0.0.1；校验 Origin；请求体上限 5MB。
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

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const contentDir = join(root, 'src/content');
const PORT = Number(process.env.EDITOR_PORT ?? 4329);
const CATEGORIES = ['works', 'events', 'magazine', 'fanmeeting', 'airport', 'candid', 'daily'];
const WORK_TYPES = ['film', 'tv', 'variety'];
const MAX_BODY = 5 * 1024 * 1024;
const ALLOWED_HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);

const tags = JSON.parse(readFileSync(join(root, 'src/data/tags.json'), 'utf8'));
const tagRegistry = new Set(Object.keys(tags).filter((k) => !k.startsWith('_')));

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

/** 读取整集合：entries 保留 id，items 为合并后的条目（works 可按 type 过滤） */
function loadCollection(collection, { type } = {}) {
  const entries = listFiles(collection).map((file) => ({
    id: entryIdOf(collection, file),
    items: JSON.parse(readFileSync(file, 'utf8'))?.items ?? [],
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

/** 条目日期决定年份目录；非法日期直接抛出，避免写进错误目录 */
function yearOf(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}/.test(date)) {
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

/**
 * 重写分组对应的数据文件，并清理该分类下的空目录。
 * @param {string} collection 分类
 * @param {Map<string, any[]>} buckets key = `${year}` 或 `${type}/${year}`
 * @returns {Set<string>} 实际写出的文件路径
 */
function rewrite(collection, buckets) {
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
  // 清理空目录：删掉条目被移走的年份 / 类型目录
  const base = join(contentDir, collection);
  if (!existsSync(base)) return written;
  const prune = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const full = join(dir, entry.name);
      prune(full);
      if (readdirSync(full).length === 0) rmSync(full, { recursive: true, force: true });
    }
  };
  prune(base);
  return written;
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`);

  if (req.method === 'GET' && url.pathname === '/') {
    return serveFile(res, join(root, 'tools/editor.html'), 'text/html; charset=utf-8');
  }
  if (req.method === 'GET' && url.pathname === '/editor-core.js') {
    return serveFile(res, join(root, 'tools/editor-core.js'), 'text/javascript; charset=utf-8');
  }
  if (req.method === 'GET' && url.pathname === '/api/tags') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify({ tags, categories: CATEGORIES, workTypes: WORK_TYPES }));
  }
  if (req.method === 'GET' && url.pathname === '/api/meta') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify(meta()));
  }
  if (req.method === 'GET' && url.pathname.startsWith('/api/data/')) {
    const category = url.pathname.slice('/api/data/'.length);
    if (!CATEGORIES.includes(category)) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: '未知分类' }));
    }
    const type = url.searchParams.get('type') ?? 'tv';
    if (category === 'works' && !WORK_TYPES.includes(type)) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: '未知作品类型' }));
    }
    try {
      const { items } = loadCollection(category, category === 'works' ? { type } : {});
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify({ ok: true, payload: { items } }));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: error.message }));
    }
  }
  if (req.method === 'POST' && url.pathname === '/api/save') {
    // 来源校验：只接受本机编辑器页面发起的请求
    const origin = req.headers.origin;
    if (origin && !ALLOWED_HOSTS.has(origin.replace(/^https?:\/\//, ''))) {
      res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify({ ok: false, error: '来源不被允许' }));
    }

    let body = '';
    let tooLarge = false;
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > MAX_BODY) {
        tooLarge = true;
        req.destroy();
      }
    });
    req.on('end', async () => {
      if (tooLarge) {
        res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(JSON.stringify({ ok: false, error: '请求体超过 5MB' }));
      }
      try {
        const { category, payload, type = 'tv' } = JSON.parse(body);
        if (!CATEGORIES.includes(category)) throw new Error('未知分类');
        if (category === 'works' && !WORK_TYPES.includes(type)) throw new Error('未知作品类型');

        const core = await import('./editor-core.js');
        const result = core.validatePayload(payload, category, tagRegistry, type);
        if (!result.valid) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          return res.end(JSON.stringify({ ok: false, errors: result.errors }));
        }

        const written = new Set();
        if (category === 'works') {
          // 只替换当前类型；其余类型按磁盘现状原样重写，避免误删
          const { entries } = loadCollection('works');
          for (const workType of WORK_TYPES) {
            const items =
              workType === type
                ? payload.items
                : entries
                    .filter((entry) => entry.id.startsWith(`${workType}/`))
                    .flatMap((entry) => entry.items);
            if (!items.length) continue;
            const buckets = groupBy(items, (item) => `${workType}/${yearOf(item.date)}`);
            for (const file of rewrite('works', buckets)) written.add(file);
          }
        } else {
          const buckets = groupBy(payload.items, (item) => yearOf(item.date));
          for (const file of rewrite(category, buckets)) written.add(file);
        }

        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(
          JSON.stringify({ ok: true, saved: payload.items.length, files: written.size }),
        );
      } catch (error) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: error.message }));
      }
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`📝 填写工具已启动：http://127.0.0.1:${PORT}（仅本机可访问）`);
  console.log(
    '   按 Ctrl+C 停止。写入 src/content/<category>/<YYYY>/<category>.json（原子写回 + .bak 备份）。',
  );
});
