/**
 * 构建静态 JSON 分片（v6）：首批之外的条目切分为 ≤30KB 分片滚动 fetch 追加。
 *
 * 输出：
 *   public/data/<category>-<lang>-<n>.json   本地化后的 ClientItem 数组（n 从 1 开始）
 *   public/data/<category>-manifest.json     首批数量、分片数
 *
 * v6 结构：
 *   四类（block）：每个来源展开为一个 ClientItem，sourceId=`blockIndex-sourceIndex`，title/date 继承区块
 *   两类（flat）：每个条目自身即来源，sourceId=`f-index`
 * 序列化逻辑与 src/lib/data.ts 一致。
 */
import { mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const blockCategories = ['events', 'magazine', 'fanmeeting', 'airport'];
const flatCategories = ['candid', 'daily'];
const categories = [...blockCategories, ...flatCategories];
const LANGS = ['zh', 'en', 'ko'];
const OUT = join(root, 'public/data');
const MAX_BYTES = 30 * 1024;
const MAX_ITEMS = 12;
const BASE = '/Wiki/stargallery_geewonii';

if (existsSync(OUT)) {
  for (const file of readdirSync(OUT)) {
    if (file.endsWith('.json')) rmSync(join(OUT, file));
  }
} else {
  mkdirSync(OUT, { recursive: true });
}

function pickText(value, lang) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  return value[lang] || value.zh || Object.values(value).find(Boolean) || '';
}
function assetPath(path) {
  if (typeof path !== 'string') return path;
  if (!path.startsWith('/')) return path;
  if (path === BASE || path.startsWith(`${BASE}/`)) return path;
  return `${BASE}${path}`;
}
function normalizeDateKey(date) {
  return /^\d{4}-\d{2}$/.test(date) ? `${date}-01` : date;
}
function derivePlatform(url) {
  if (!url) return 'other';
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    if (/weibo\./.test(host)) return 'weibo';
    if (/bilibili\.|b23\.tv/.test(host)) return 'bilibili';
    if (/douyin\.|tiktok\./.test(host)) return 'douyin';
    if (/youtube\.|youtu\.be/.test(host)) return 'youtube';
  } catch {
    // noop
  }
  return 'other';
}
function serializeMedia(raw) {
  if (typeof raw === 'string') return { kind: 'image', url: assetPath(raw) };
  return {
    kind: 'video',
    url: raw.url,
    ...(raw.poster ? { poster: assetPath(raw.poster) } : {}),
    ...(raw.embed ? { embed: raw.embed } : {}),
    ...(raw.duration ? { duration: raw.duration } : {}),
  };
}

/** 来源 → 本地化 ClientItem（与 data.ts serializeSource 一致） */
function serializeSource(source, meta, lang) {
  const media = (source.media ?? []).map(serializeMedia);
  const sortKey = normalizeDateKey(meta.date);
  const first = media[0];
  const thumbnail = first
    ? first.kind === 'image'
      ? first.url
      : first.poster ?? ''
    : '';
  const firstVideo = media.find((m) => m.kind === 'video');
  const platformSource = source.sourceUrl ?? firstVideo?.url;
  return {
    sourceId: meta.sourceId,
    groupIndex: meta.groupIndex,
    title: meta.title,
    category: meta.category,
    date: meta.date,
    sortKey,
    year: Number(sortKey.slice(0, 4)),
    month: Number(sortKey.slice(5, 7)),
    tags: source.tags ?? [],
    ...(source.description ? { description: pickText(source.description, lang) } : {}),
    ...(source.sourceUrl ? { sourceUrl: source.sourceUrl } : {}),
    platform: derivePlatform(platformSource),
    media,
    thumbnail: thumbnail || assetPath('/images/placeholder-failed.webp'),
  };
}

/** 读取源数据 → 展平为 { source, meta } 列表，按排序键倒序 */
function loadOrdered(category) {
  const payload = JSON.parse(
    readFileSync(join(root, 'src/content', category, `${category}.json`), 'utf8'),
  );
  const rawItems = Array.isArray(payload) ? payload : payload.items ?? [];
  const entries = [];

  if (blockCategories.includes(category)) {
    rawItems.forEach((block, bIndex) => {
      block.sources.forEach((source, sIndex) => {
        entries.push({
          source,
          // 区块原始标题，按语言序列化时用
          rawTitle: block.title,
          meta: {
            sourceId: `${bIndex}-${sIndex}`,
            groupIndex: bIndex,
            title: pickText(block.title, 'zh'),
            date: block.date,
            category,
          },
        });
      });
    });
  } else {
    rawItems.forEach((item, index) => {
      entries.push({
        source: item,
        rawTitle: item.title,
        meta: {
          sourceId: `f-${index}`,
          groupIndex: index,
          title: pickText(item.title, 'zh'),
          date: item.date,
          category,
        },
      });
    });
  }

  return entries.sort((a, b) => {
    const ka = normalizeDateKey(a.meta.date);
    const kb = normalizeDateKey(b.meta.date);
    return kb.localeCompare(ka) || a.meta.sourceId.localeCompare(b.meta.sourceId, undefined, { numeric: true });
  });
}

let totalChunks = 0;
for (const category of categories) {
  const ordered = loadOrdered(category);
  const rest = ordered.slice(12); // 首批 12 条已内嵌 HTML
  const manifest = {
    category,
    total: ordered.length,
    initial: Math.min(12, ordered.length),
    chunkCount: {},
  };

  for (const lang of LANGS) {
    // 按当前语言重算 title
    const serialized = rest.map(({ source, meta, rawTitle }) =>
      serializeSource(source, { ...meta, title: pickText(rawTitle, lang) }, lang),
    );
    const chunks = [];
    let current = [];
    let bytes = 0;
    const flush = () => {
      if (!current.length) return;
      chunks.push(current);
      current = [];
      bytes = 0;
    };
    for (const entry of serialized) {
      const size = Buffer.byteLength(JSON.stringify(entry), 'utf8');
      if (current.length && (bytes + size > MAX_BYTES || current.length >= MAX_ITEMS)) flush();
      current.push(entry);
      bytes += size;
    }
    flush();
    chunks.forEach((chunk, i) => {
      writeFileSync(
        join(OUT, `${category}-${lang}-${i + 1}.json`),
        JSON.stringify({ items: chunk }),
        'utf8',
      );
      totalChunks += 1;
    });
    manifest.chunkCount[lang] = chunks.length;
  }

  writeFileSync(join(OUT, `${category}-manifest.json`), JSON.stringify(manifest), 'utf8');
  console.log(`📦 ${category}: ${ordered.length} 个来源（首批 ${manifest.initial}）→ 分片 ${JSON.stringify(manifest.chunkCount)}`);
}

console.log(`\n分片生成完成：共 ${totalChunks} 个分片，输出至 public/data/。`);
