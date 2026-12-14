/**
 * 可选：外链图片本地化脚本（构建前一次性操作，产物仍为纯静态站）。
 *
 * 用法：
 *   npm run fetch-media -- --dry-run   # 仅输出预计改动量，不写文件
 *   npm run fetch-media                # 下载外链图片 → public/images/remote/<hash>.webp，改写为本地路径
 *
 * 行为（v4.20）：
 *   - 递归遍历 src/content/**\/*.json（年份目录 / 作品类型目录），跳过 .bak
 *   - 媒体字段：来源 media[] / 作品 poster[] / 作品 behindSources[].media[]（v4.13 起取代 behindScenes）
 *   - https 外链下载后转 webp，按 URL 的 sha256 前 16 位命名；失败保留外链并列入警告清单
 *   - 改写前为每个 JSON 生成 .bak 备份（已存在则不覆盖）
 *   - 结束时输出「本地化前后媒体计数对照」与「残留 https 外链清单」
 */
import { existsSync, readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const contentDir = join(root, 'src/content');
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

/** 递归列出 src/content 下全部数据 JSON（跳过 .bak） */
function listContentFiles() {
  const out = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name.endsWith('.json')) out.push(full);
    }
  };
  walk(contentDir);
  return out.sort();
}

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

/** 枚举 payload 中所有媒体数组（含作品 behindSources[].media） */
function eachMediaList(payload, visit) {
  eachSource(payload, (source) => {
    if (Array.isArray(source.media)) visit(source.media);
    if (Array.isArray(source.poster)) visit(source.poster); // 作品海报
    // 作品花絮：一条来源一个对象，媒体在 behindSources[].media
    if (Array.isArray(source.behindSources)) {
      source.behindSources.forEach((behind) => {
        if (Array.isArray(behind.media)) visit(behind.media);
      });
    }
  });
}

/** 统计媒体总数（本地化前后对照用） */
function countMedia(payload) {
  let count = 0;
  eachMediaList(payload, (list) => {
    count += list.length;
  });
  return count;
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
  eachMediaList(payload, (list) => list.forEach(scan));
}

/** 把已下载 URL 替换为本地路径（仅当下载成功） */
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
  eachMediaList(payload, (list) => {
    for (let i = 0; i < list.length; i += 1) list[i] = scan(list[i]);
  });
  return payload;
}

/** 统计残留的 https 图片外链（改写后仍有外链的清单） */
function residualRemoteUrls(payload) {
  const residuals = [];
  const scan = (entry) => {
    if (typeof entry === 'string') {
      if (entry.startsWith('https://')) residuals.push(entry);
      return;
    }
    if (isVideo(entry) && typeof entry.poster === 'string' && entry.poster.startsWith('https://')) {
      residuals.push(entry.poster);
    }
  };
  eachMediaList(payload, (list) => list.forEach(scan));
  return residuals;
}

const tasks = [];
const files = [];
for (const file of listContentFiles()) {
  const payload = JSON.parse(readFileSync(file, 'utf8'));
  const before = countMedia(payload);
  processPayload(payload, tasks);
  files.push({ path: file, payload, before });
}

// 去重
const unique = new Map();
for (const task of tasks) unique.set(task.url, task);
const all = [...unique.values()];
console.log(`发现 ${all.length} 个唯一外链图片任务${dryRun ? '（dry-run，不写盘）' : ''}。`);

if (dryRun) {
  console.log(
    `预计下载 ${all.length} 张图片到 public/images/remote/，并改写 ${files.length} 个 JSON 文件。`,
  );
  all.slice(0, 20).forEach((t) => console.log(`  - ${t.url.slice(0, 100)} → ${t.target}`));
  if (all.length > 20) console.log(`  - ……其余 ${all.length - 20} 项`);
  process.exit(0);
}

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
      const bytes = new Uint8Array(await res.arrayBuffer());
      await sharp(bytes).webp({ quality: 80 }).toFile(outPath);
    }
    downloaded.push(task);
    console.log(`✅ [${i + 1}/${all.length}] ${task.target}`);
  } catch (error) {
    failed.push({ url: task.url, reason: error.message });
    console.warn(
      `⚠️  [${i + 1}/${all.length}] 保留外链：${task.url.slice(0, 80)} (${error.message})`,
    );
  }
}

const countDiffs = [];
const residuals = [];
for (const file of files) {
  const { path, payload, before } = file;
  const bak = `${path}.bak`;
  if (!existsSync(bak)) writeFileSync(bak, readFileSync(path), 'utf8');
  const rewritten = rewritePayload(payload, downloaded);
  writeFileSync(path, `${JSON.stringify(rewritten, null, 2)}\n`, 'utf8');

  const after = countMedia(rewritten);
  if (after !== before) {
    const rel = relative(root, path).replaceAll('\\', '/');
    countDiffs.push(`${rel}：${before} → ${after}`);
  }
  residualRemoteUrls(rewritten).forEach((url) => {
    residuals.push({ file: relative(root, path).replaceAll('\\', '/'), url });
  });
}

console.log(
  `\n完成：下载 ${downloaded.length} 张，保留外链 ${failed.length} 张，改写 ${files.length} 个 JSON。`,
);

if (countDiffs.length) {
  console.error('❌ 媒体数量在本地化前后发生变化（疑似丢失，需人工核查）：');
  countDiffs.forEach((d) => console.error(`  - ${d}`));
} else {
  console.log(`✅ 媒体计数对照通过：${files.length} 个文件本地化前后数量一致。`);
}

if (residuals.length) {
  console.log(`⚠️  仍有 ${residuals.length} 处 https 外链（下载失败或未处理）：`);
  residuals.slice(0, 30).forEach((r) => console.log(`  - ${r.file} → ${r.url.slice(0, 100)}`));
  if (residuals.length > 30) console.log(`  - ……其余 ${residuals.length - 30} 项`);
}

if (failed.length) {
  console.log('下载失败清单：');
  failed.forEach((f) => console.log(`  - ${f.url}（${f.reason}）`));
}

if (countDiffs.length) process.exit(1);
