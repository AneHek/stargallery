/**
 * 可选：外链图片本地化脚本（构建前一次性操作，产物仍为纯静态站）。
 *
 * 用法：
 *   npm run fetch-media -- --dry-run   # 仅输出预计改动量，不写文件
 *   npm run fetch-media                # 下载外链图片 → public/images/remote/<hash>.webp，改写为本地路径
 *
 * 行为：
 *   - 遍历所有分类 JSON 的 media / poster / behindScenes / works.poster
 *   - https 外链下载后转 webp，按 URL 的 sha256 前 16 位命名
 *   - 403 / 防盗链 / 超时条目保留外链，输出警告清单
 *   - 改写前为每个 JSON 生成 .bak 备份（已存在则不覆盖）
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const categories = ['works', 'events', 'magazine', 'fanmeeting', 'airport', 'candid', 'daily'];
const remoteDir = join(root, 'public/images/remote');
const dryRun = process.argv.includes('--dry-run');

let sharp;
try {
  sharp = (await import('sharp')).default;
} catch {
  console.error('❌ 需要 sharp 依赖（Astro 自带）：npm install');
  process.exit(1);
}

const isVideo = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const hashUrl = (url) => createHash('sha256').update(url).digest('hex').slice(0, 16);

/** 枚举 payload 中所有「来源对象」（含 media 的最内层单元） */
function eachSource(payload, visit) {
  const items = Array.isArray(payload) ? payload : payload?.items ?? [];
  for (const item of items) {
    if (Array.isArray(item.sources)) {
      // 四类：区块 → sources[]
      item.sources.forEach(visit);
    } else {
      // 两类 / 作品：条目自身即来源
      visit(item);
    }
  }
}

/** 收集所有 https 图片 URL，返回下载任务列表 */
function processPayload(payload, tasks) {
  const check = (url) => {
    if (typeof url === 'string' && url.startsWith('https://')) {
      tasks.push({ url, target: `/images/remote/${hashUrl(url)}.webp` });
    }
  };
  const scan = (entry) => {
    if (typeof entry === 'string') return check(entry);
    if (isVideo(entry) && entry.poster) check(entry.poster);
  };
  eachSource(payload, (source) => {
    (source.media ?? []).forEach(scan);
    (source.poster ?? []).forEach(scan); // 作品海报
    (source.behindScenes ?? []).forEach(scan); // 作品花絮
  });
}

/** 把目标 URL 替换为本地路径（仅当下载成功） */
function rewritePayload(payload, downloaded) {
  const map = new Map(downloaded.map((d) => [d.url, d.target]));
  const rewrite = (url) => map.get(url) ?? url;
  const scan = (entry) => {
    if (typeof entry === 'string') return rewrite(entry);
    if (isVideo(entry)) {
      if (entry.poster) entry.poster = rewrite(entry.poster);
      return entry;
    }
    return entry;
  };
  eachSource(payload, (source) => {
    if (Array.isArray(source.media)) source.media = source.media.map(scan);
    if (Array.isArray(source.poster)) source.poster = source.poster.map(scan);
    if (Array.isArray(source.behindScenes)) source.behindScenes = source.behindScenes.map(scan);
  });
  return payload;
}

const tasks = [];
const files = [];
for (const category of categories) {
  const path = join(root, 'src/content', category, `${category}.json`);
  if (!existsSync(path)) continue;
  const payload = JSON.parse(readFileSync(path, 'utf8'));
  processPayload(payload, tasks);
  files.push({ path, payload });
}

// 去重
const unique = new Map();
for (const task of tasks) unique.set(task.url, task);
const all = [...unique.values()];
console.log(`发现 ${all.length} 个唯一外链图片任务${dryRun ? '（dry-run，不写盘）' : ''}。`);

if (dryRun) {
  console.log(`预计下载 ${all.length} 张图片到 public/images/remote/，并改写 ${files.length} 个 JSON 文件。`);
  all.slice(0, 20).forEach((t) => console.log(`  - ${t.url.slice(0, 100)} → ${t.target}`));
  if (all.length > 20) console.log(`  - ……其余 ${all.length - 20} 项`);
  process.exit(0);
}

const { mkdirSync } = await import('node:fs');
mkdirSync(remoteDir, { recursive: true });

const downloaded = [];
const failed = [];
for (let i = 0; i < all.length; i += 1) {
  const task = all[i];
  const outPath = join(root, 'public', task.target.replace(/^\//, ''));
  try {
    if (!existsSync(outPath)) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      const res = await fetch(task.url, {
        signal: controller.signal,
        headers: { 'User-Agent': 'Mozilla/5.0', Referer: '' },
      });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      // 直接用 Uint8Array，避免依赖 Buffer 全局类型（Node 运行时等价）
      const bytes = new Uint8Array(await res.arrayBuffer());
      await sharp(bytes).webp({ quality: 80 }).toFile(outPath);
    }
    downloaded.push(task);
    console.log(`✅ [${i + 1}/${all.length}] ${task.target}`);
  } catch (error) {
    failed.push({ url: task.url, reason: error.message });
    console.warn(`⚠️  [${i + 1}/${all.length}] 保留外链：${task.url.slice(0, 80)} (${error.message})`);
  }
}

for (const { path, payload } of files) {
  const bak = `${path}.bak`;
  if (!existsSync(bak)) writeFileSync(bak, readFileSync(path), 'utf8'); // 二进制安全备份
  const rewritten = rewritePayload(payload, downloaded);
  writeFileSync(path, `${JSON.stringify(rewritten, null, 2)}\n`, 'utf8');
}

console.log(`\n完成：下载 ${downloaded.length} 张，保留外链 ${failed.length} 张，改写 ${files.length} 个 JSON。`);
if (failed.length) {
  console.log('保留外链清单：');
  failed.forEach((f) => console.log(`  - ${f.url}（${f.reason}）`));
}
