/**
 * 本地填写服务（仅 Node 内置模块）：
 *   npm run editor 启动 → 浏览器打开 http://localhost:4329
 *   选择分类、填写表单、提交后校验并原子写回 src/content/<slug>/<slug>.json
 *
 * 与 tools/editor.html 共用 editor-core.js 的校验规则。
 */
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.EDITOR_PORT ?? 4329);
const CATEGORIES = ['works', 'events', 'magazine', 'fanmeeting', 'airport', 'candid', 'daily'];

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

/** 从 editor-core.js 读取校验函数并在 Node 中复用（用 import） */
async function getCore() {
  return import('./editor-core.js');
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);

  if (req.method === 'GET' && url.pathname === '/') {
    return serveFile(res, join(root, 'tools/editor.html'), 'text/html; charset=utf-8');
  }
  if (req.method === 'GET' && url.pathname === '/editor-core.js') {
    return serveFile(res, join(root, 'tools/editor-core.js'), 'text/javascript; charset=utf-8');
  }
  if (req.method === 'GET' && url.pathname === '/api/tags') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify({ tags, categories: CATEGORIES }));
  }
  if (req.method === 'GET' && url.pathname.startsWith('/api/data/')) {
    const category = url.pathname.slice('/api/data/'.length);
    if (!CATEGORIES.includes(category)) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: '未知分类' }));
    }
    const path = join(root, 'src/content', category, `${category}.json`);
    try {
      const payload = JSON.parse(readFileSync(path, 'utf8'));
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify({ ok: true, payload }));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: error.message }));
    }
  }
  if (req.method === 'POST' && url.pathname === '/api/save') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', async () => {
      try {
        const { category, payload } = JSON.parse(body);
        if (!CATEGORIES.includes(category)) {
          throw new Error('未知分类');
        }
        const core = await getCore();
        const result = core.validatePayload(payload, category, tagRegistry);
        if (!result.valid) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          return res.end(JSON.stringify({ ok: false, errors: result.errors }));
        }
        const path = join(root, 'src/content', category, `${category}.json`);
        const existing = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
        const out = { ...existing, items: payload.items };
        atomicWrite(path, `${JSON.stringify(out, null, 2)}\n`);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, saved: payload.items.length }));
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

server.listen(PORT, () => {
  console.log(`📝 填写工具已启动：http://localhost:${PORT}`);
  console.log('   按 Ctrl+C 停止。数据写入 src/content/<slug>/<slug>.json（原子写回）。');
});
